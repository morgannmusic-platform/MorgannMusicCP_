// ==========================================================
// Morgann Music CP — Client API Centralisé
// Remplace tous les imports Firestore dans le frontend
// Utilise le Worker Cloudflare comme backend
// ==========================================================

import { auth } from "/assets/js/firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";

let resolveAuthReady;
const authReady = new Promise((resolve) => {
  resolveAuthReady = resolve;
});

onAuthStateChanged(auth, (user) => {
  resolveAuthReady(user);
});

/**
 * Attend que l'état d'authentification Firebase soit initialisé (avec délai max de 3s).
 */
async function waitForAuthUser() {
  if (auth.currentUser) return auth.currentUser;
  return Promise.race([
    authReady,
    new Promise((resolve) => setTimeout(() => resolve(auth.currentUser), 3000))
  ]);
}

/**
 * Récupère le jeton JWT Firebase de l'utilisateur courant.
 * @param {boolean} forceRefresh - Force le renouvellement auprès de Firebase si expiré
 */
async function getAuthToken(forceRefresh = false) {
  const user = await waitForAuthUser();
  if (!user) return null;

  try {
    return await user.getIdToken(forceRefresh);
  } catch (error) {
    console.warn("Impossible d'obtenir le token Firebase:", error?.code || error?.message || error);

    if (!forceRefresh) {
      try {
        return await user.getIdToken(false);
      } catch (_) {
        return null;
      }
    }

    return null;
  }
}

// URL de base du Worker API
const API_BASE = "https://api.worker.mm-cp.uk";

/**
 * Effectue une requête vers l'API Worker.
 * Ajoute automatiquement le token Firebase Auth si disponible et le renouvelle en cas de 401.
 */
async function apiFetch(path, options = {}) {
  const url = `${API_BASE}${path}`;
  const timeoutMs = path.startsWith("/api/upload/") ? 600000 : 30000;

  async function sendRequest(forceRefresh = false) {
    const headers = { ...(options.headers || {}) };
    const token = await getAuthToken(forceRefresh);
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }

    const requestOptions = { ...options, headers };
    if (requestOptions.body && typeof requestOptions.body === "object" && !(requestOptions.body instanceof FormData)) {
      headers["Content-Type"] = "application/json";
      requestOptions.body = JSON.stringify(requestOptions.body);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      return await fetch(url, { ...requestOptions, headers, signal: controller.signal });
    } finally {
      clearTimeout(timeout);
    }
  }

  try {
    let response = await sendRequest(false);

    if (response.status === 401) {
      response = await sendRequest(true);
    }

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ error: response.statusText }));
      // 2FA non validée pour cette connexion : retour à la page de connexion pour saisir le code
      if (errorData.code === "totp_required" && window.location.pathname !== "/login.html") {
        sessionStorage.removeItem(`mmcp_totp_ok_${auth.currentUser?.uid}`);
        const back = window.location.pathname + window.location.search;
        window.location.replace(`/login.html?redirect=${encodeURIComponent(back)}`);
      }
      const error = new Error(errorData?.error || `Erreur ${response.status}`);
      error.status = response.status;
      error.code = errorData?.code;
      throw error;
    }

    const contentType = response.headers.get("Content-Type") || "";
    if (contentType.includes("application/json")) {
      const text = await response.text();
      return text ? JSON.parse(text) : null;
    }
    return null;
  } catch (error) {
    if (error?.name === "AbortError") {
      console.error("API timeout:", url);
      throw new Error("Le serveur a mis trop de temps à répondre. Vérifie ta connexion et réessaie.");
    }
    console.error("API error:", { path, error });
    throw error;
  }
}

/**
 * Envoie un fichier ou un FormData via XMLHttpRequest avec suivi de progression
 * et renouvellement automatique du token en cas de 401.
 */
async function xhrUpload(path, payload, onProgress, forceRefresh = false) {
  const token = await getAuthToken(forceRefresh);

  return new Promise((resolve, reject) => {
    const url = `${API_BASE}${path}`;
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url, true);

    if (token) {
      xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    }

    xhr.timeout = 600000;
    xhr.withCredentials = false;

    xhr.upload.addEventListener("progress", (event) => {
      if (!event.lengthComputable) return;
      const percent = Math.round((event.loaded / event.total) * 100);
      if (typeof onProgress === "function") onProgress(percent);
    });

    xhr.addEventListener("load", async () => {
      // Si le jeton a expiré pendant l'envoi, on le rafraîchit et on retente une fois
      if (xhr.status === 401 && !forceRefresh) {
        try {
          const retryResult = await xhrUpload(path, payload, onProgress, true);
          resolve(retryResult);
        } catch (retryErr) {
          reject(retryErr);
        }
        return;
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const responseText = xhr.responseText || "";
          const json = responseText ? JSON.parse(responseText) : null;
          resolve(json);
        } catch (_) {
          resolve(null);
        }
        return;
      }

      let errorMessage = `Erreur ${xhr.status}`;
      try {
        const payloadJson = JSON.parse(xhr.responseText || "{}");
        if (payloadJson && payloadJson.error) errorMessage = payloadJson.error;
      } catch { }
      reject(new Error(errorMessage));
    });

    xhr.addEventListener("error", () => {
      reject(new Error("Erreur réseau pendant le téléversement."));
    });

    xhr.addEventListener("timeout", () => {
      reject(new Error("Le téléversement a dépassé la limite de 10 minutes."));
    });

    if (payload instanceof FormData) {
      xhr.send(payload);
      return;
    }

    const formData = new FormData();
    formData.append("file", payload);
    xhr.send(formData);
  });
}

/**
 * Découpe et envoie les fichiers volumineux (> 5 Mo) par morceaux avec reprise automatique.
 */
async function uploadChunkedFile(type, file, onProgress) {
  const chunkSize = 5 * 1024 * 1024;
  const totalChunks = Math.ceil(file.size / chunkSize);
  const uploadId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  for (let index = 0; index < totalChunks; index++) {
    const start = index * chunkSize;
    const end = Math.min(start + chunkSize, file.size);
    const chunk = file.slice(start, end, file.type || "application/octet-stream");

    let attempt = 0;
    const maxAttempts = 3;

    while (attempt < maxAttempts) {
      try {
        const formData = new FormData();
        formData.append("file", chunk, file.name);
        formData.append("chunkIndex", String(index));
        formData.append("totalChunks", String(totalChunks));
        formData.append("uploadId", uploadId);
        formData.append("type", type);
        formData.append("originalFileName", file.name);

        await xhrUpload("/api/upload/chunk", formData, (percent) => {
          if (typeof onProgress === "function") {
            const globalPercent = Math.round(((index / totalChunks) * 100) + (percent / totalChunks));
            onProgress(Math.min(100, globalPercent));
          }
        });
        break;
      } catch (err) {
        attempt++;
        if (attempt >= maxAttempts) throw err;
        await new Promise((r) => setTimeout(r, 1000 * attempt));
      }
    }
  }

  const completeFormData = new FormData();
  completeFormData.append("uploadId", uploadId);
  completeFormData.append("totalChunks", String(totalChunks));
  completeFormData.append("type", type);
  completeFormData.append("filename", file.name);
  completeFormData.append("originalFileName", file.name);

  return xhrUpload("/api/upload/chunk/complete", completeFormData, (percent) => {
    if (typeof onProgress === "function") onProgress(Math.min(100, percent));
  });
}

/**
 * API Client — méthodes principales
 */
export const api = {
  /**
   * GET request
   * @param {string} path - ex: "/api/users/abc123"
   */
  async get(path) {
    await waitForAuthUser();
    return apiFetch(path, { method: "GET" });
  },

  /**
   * POST request
   * @param {string} path
   * @param {Object} data
   */
  async post(path, data) {
    await waitForAuthUser();
    return apiFetch(path, { method: "POST", body: data });
  },

  /**
   * PUT request (create or full replace)
   * @param {string} path
   * @param {Object} data
   */
  async put(path, data) {
    await waitForAuthUser();
    return apiFetch(path, { method: "PUT", body: data });
  },

  /**
   * PATCH request (partial update)
   * @param {string} path
   * @param {Object} data
   */
  async patch(path, data) {
    await waitForAuthUser();
    return apiFetch(path, { method: "PATCH", body: data });
  },

  /**
   * DELETE request
   * @param {string} path
   * @param {Object} [data]
   */
  async delete(path, data) {
    await waitForAuthUser();
    return apiFetch(path, { method: "DELETE", body: data });
  },

  /**
   * Upload un fichier vers R2 via le Worker.
   * @param {string} type - "avatar", "pochette", "banner", "track", etc.
   * @param {File} file - L'objet File à uploader
   * @param {Function} [onProgress] - Callback de pourcentage (0-100)
   * @returns {Promise<{success: boolean, key: string, url: string}>}
   */
  async uploadFile(type, file, onProgress) {
    if (!file) {
      throw new Error("Aucun fichier sélectionné.");
    }

    if (file.size > 5 * 1024 * 1024) {
      return uploadChunkedFile(type, file, onProgress);
    }

    if (typeof XMLHttpRequest === "undefined") {
      const formData = new FormData();
      formData.append("file", file);
      return apiFetch(`/api/upload/${type}`, {
        method: "POST",
        body: formData,
      });
    }

    return xhrUpload(`/api/upload/${type}`, file, onProgress);
  },

  /**
   * Construit l'URL complète pour servir un fichier R2.
   * @param {string} key - Clé du fichier dans R2
   * @returns {string}
   */
  fileUrl(key) {
    if (!key || typeof key !== "string") return "";

    const value = key.trim();
    if (!value) return "";

    if (value.startsWith("http://") || value.startsWith("https://") || value.startsWith("data:")) return value;

    const normalized = value.replace(/^\/+/, "");
    if (!normalized) return "";
    if (normalized.startsWith("api/files/")) {
      return `${API_BASE}/${normalized}`;
    }

    return `${API_BASE}/api/files/${encodeURIComponent(normalized)}`;
  },

  /** L'URL de base, exposée pour usage externe si nécessaire */
  BASE_URL: API_BASE,
};