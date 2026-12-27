const API_BASE = "https://api.worker.mm-cp.uk";
const AUTH_DOMAIN = "https://auth.mm-cp.uk";
const FIREBASE_API_KEY = "AIzaSyDSPUArpApBuK0Cn9VbeMtqk4JC-gqruJc";
const DEFAULT_COVER = "https://mm-cp.uk/assets/img/icons/brouillon.png";

const OAUTH_PROVIDERS = [
    { id: "google", label: "Google", elementId: "btn-oauth-google" },
    { id: "microsoft", label: "Microsoft", elementId: "btn-oauth-microsoft" },
    { id: "github", label: "GitHub", elementId: "btn-oauth-github" },
    { id: "facebook", label: "Facebook", elementId: "btn-oauth-facebook" }
];

let pendingTotpSession = null;

document.addEventListener("DOMContentLoaded", async () => {
    setTotpVisible(false);
    setupEvents();
    await loadAuthConfig();
    await checkSession();
});

function isTotpRequiredResponse(status, data) {
    if (
        data?.code === "totp_required" ||
        data?.totpRequired === true ||
        data?.requiresTotp === true ||
        data?.user?.totpRequired === true
    ) {
        return true;
    }

    if (status === 403) {
        const msg = String(
            data?.error || data?.message || ""
        ).toLowerCase();

        return (
            msg.includes("totp") ||
            msg.includes("double authentification") ||
            msg.includes("2fa")
        );
    }

    return false;
}

function setTotpVisible(visible) {
    const totpForm = document.getElementById("totp-form");
    const totpInput = document.getElementById("totp-code");
    if (!totpForm) return;

    totpForm.hidden = !visible;
    if (totpInput) {
        totpInput.required = Boolean(visible);
        if (!visible) {
            totpInput.value = "";
        } else {
            totpInput.focus();
        }
    }
}

function setAuthError(message = "") {
    const errorEl = document.getElementById("auth-error");
    if (!errorEl) return;
    if (!message) {
        errorEl.hidden = true;
        errorEl.textContent = "";
        return;
    }
    errorEl.textContent = message;
    errorEl.hidden = false;
}

function showAuthScreen(totpSession = null, errorMessage = "") {
    pendingTotpSession = totpSession;

    document.getElementById("auth-screen").hidden = false;
    document.getElementById("app-screen").hidden = true;

    const loginForm = document.getElementById("login-form");
    const isTotpStep = Boolean(totpSession);

    // Masquer la connexion classique pendant le TOTP
    loginForm.hidden = isTotpStep;

    loginForm.querySelectorAll("input").forEach((input) => {
        input.required = !isTotpStep;
    });

    // Masquer les connexions Google, Microsoft, etc.
    const oauthSection = document.getElementById("oauth-section");

    if (oauthSection) {
        if (isTotpStep) {
            oauthSection.hidden = true;
        } else {
            updateOauthVisibility();
        }
    }

    // Afficher le champ TOTP
    setTotpVisible(isTotpStep);

    setAuthError(errorMessage);
}
function showAppScreen(session) {
    pendingTotpSession = null;
    setTotpVisible(false);
    setAuthError("");
    document.getElementById("auth-screen").hidden = true;
    document.getElementById("app-screen").hidden = false;

    const name = session.displayName || session.email.split("@")[0];
    document.getElementById("user-display-name").textContent = name;
    document.getElementById("user-display-email").textContent = session.email;
    document.getElementById("user-avatar-initial").textContent = name.charAt(0).toUpperCase();

    loadReleases(session);
    loadNotifications(session);
}

function updateOauthVisibility() {
    const section = document.getElementById("oauth-section");

    if (!section) return;

    const anyEnabled = OAUTH_PROVIDERS.some((p) => {
        const btn = document.getElementById(p.elementId);
        return btn && !btn.hidden;
    });

    section.hidden = !anyEnabled;
}

async function loadAuthConfig() {
    let allowed = {
        google: true,
        microsoft: true,
        github: true,
        facebook: true
    };

    try {
        const res = await fetch(`${API_BASE}/api/config/auth`);
        if (res.ok) {
            const data = await res.json();
            if (data?.providers && typeof data.providers === "object") {
                allowed = {
                    google: Boolean(data.providers.google),
                    microsoft: Boolean(data.providers.microsoft),
                    github: Boolean(data.providers.github),
                    facebook: Boolean(data.providers.facebook)
                };
            }
        }
    } catch {
        // Garde les valeurs par défaut si indisponible
    }

    for (const provider of OAUTH_PROVIDERS) {
        const btn = document.getElementById(provider.elementId);
        if (!btn) continue;
        btn.hidden = !allowed[provider.id];
    }
    updateOauthVisibility();
}

async function finalizeSessionWithTotpCheck(session, { persistOnFailure = false } = {}) {
    try {
        const res = await fetch(`${API_BASE}/api/me`, {
            headers: { Authorization: `Bearer ${session.token}` }
        });

        const data = await res.json().catch(() => ({}));

        if (res.status === 401) {
            chrome.storage.local.remove(["userSession"], () => showAuthScreen(null));
            return;
        }

        if (isTotpRequiredResponse(res.status, data)) {
            const pending = { ...session, totpVerified: false };
            chrome.storage.local.set({ userSession: pending }, () => {
                showAuthScreen(pending, "Double authentification : entre ton code TOTP à 6 chiffres.");
            });
            return;
        }

        if (res.ok) {
            const profile = data?.user || {};
            const merged = {
                ...session,
                uid: profile.uid || session.uid,
                email: profile.email || session.email,
                displayName: profile.artistName || profile.fullName || profile.firstName || session.displayName,
                totpVerified: true
            };
            chrome.storage.local.set({ userSession: merged }, () => showAppScreen(merged));
            return;
        }

        if (persistOnFailure) {
            chrome.storage.local.set({ userSession: session }, () => showAppScreen(session));
        } else {
            showAuthScreen(null, data?.error || "Session expirée, reconnecte-toi.");
        }
    } catch {
        if (persistOnFailure) {
            chrome.storage.local.set({ userSession: session }, () => showAppScreen(session));
        } else {
            showAuthScreen(null);
        }
    }
}

function launchProviderAuth(providerId) {
    setAuthError("");
    const redirectUri = chrome.identity?.getRedirectURL
        ? chrome.identity.getRedirectURL("firebase")
        : "https://mm-cp.uk/portail/";

    const authUrl = new URL(`${AUTH_DOMAIN}/__/auth/handler`);
    authUrl.searchParams.set("provider", providerId);
    authUrl.searchParams.set("redirectUri", redirectUri);

    if (chrome.identity?.launchWebAuthFlow) {
        chrome.identity.launchWebAuthFlow(
            { url: authUrl.toString(), interactive: true },
            (responseUrl) => {
                if (chrome.runtime.lastError || !responseUrl) {
                    chrome.tabs.create({ url: `${AUTH_DOMAIN}/?provider=${encodeURIComponent(providerId)}` });
                    return;
                }

                try {
                    const parsed = new URL(responseUrl);
                    const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ""));
                    const idToken = hashParams.get("id_token") || parsed.searchParams.get("id_token");
                    const uid = hashParams.get("uid") || parsed.searchParams.get("uid");
                    const email = hashParams.get("email") || parsed.searchParams.get("email") || "";
                    const displayName = hashParams.get("name") || email.split("@")[0] || "Artiste";

                    if (!idToken || !uid) {
                        setAuthError("Authentification externe incomplète.");
                        return;
                    }

                    finalizeSessionWithTotpCheck(
                        { uid, email, displayName, token: idToken, provider: providerId, totpVerified: false },
                        { persistOnFailure: false }
                    );
                } catch {
                    setAuthError("Réponse d'authentification invalide.");
                }
            }
        );
        return;
    }

    chrome.tabs.create({ url: `${AUTH_DOMAIN}/?provider=${encodeURIComponent(providerId)}` });
}

function setupEvents() {
    document.querySelectorAll(".tab-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
            document.querySelectorAll(".tab-content").forEach((c) => c.classList.remove("active"));
            btn.classList.add("active");
            document.getElementById(`tab-${btn.dataset.tab}`).classList.add("active");
        });
    });

    document.getElementById("login-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        setAuthError("");
        setTotpVisible(false);

        const email = document.getElementById("email").value.trim();
        const password = document.getElementById("password").value;
        const submitBtn = document.getElementById("btn-login");
        submitBtn.disabled = true;

        try {
            const res = await fetch(
                `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${FIREBASE_API_KEY}`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ email, password, returnSecureToken: true })
                }
            );
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error?.message || "Identifiants incorrects");
            }

            const session = {
                uid: data.localId,
                email: data.email,
                displayName: data.displayName || email.split("@")[0],
                token: data.idToken,
                provider: "password",
                totpVerified: false
            };

            await finalizeSessionWithTotpCheck(session, { persistOnFailure: false });
        } catch (err) {
            const msg = String(err.message || "");
            setAuthError(
                msg.includes("INVALID_PASSWORD") || msg.includes("EMAIL_NOT_FOUND") || msg.includes("INVALID_LOGIN_CREDENTIALS")
                    ? "E-mail ou mot de passe incorrect."
                    : msg
            );
        } finally {
            submitBtn.disabled = false;
        }
    });

    for (const provider of OAUTH_PROVIDERS) {
        const btn = document.getElementById(provider.elementId);
        if (btn) {
            btn.addEventListener("click", () => launchProviderAuth(provider.id));
        }
    }

    document.getElementById("totp-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        setAuthError("");

        if (!pendingTotpSession?.token) {
            showAuthScreen(null);
            return;
        }

        const code = document.getElementById("totp-code").value.replace(/\s/g, "");
        if (!/^\d{6}$/.test(code)) {
            setAuthError("Entre un code TOTP à 6 chiffres.");
            return;
        }

        const verifyBtn = document.getElementById("btn-totp-verify");
        verifyBtn.disabled = true;

        try {
            const res = await fetch(`${API_BASE}/api/me/totp/verify`, {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${pendingTotpSession.token}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ code })
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.valid) {
                throw new Error(data.error || "Code TOTP invalide");
            }

            const session = {
                ...pendingTotpSession,
                token: data.token || pendingTotpSession.token,
                totpVerified: true
            };
            chrome.storage.local.set({ userSession: session }, () => showAppScreen(session));
        } catch (err) {
            setAuthError(err.message || "Code TOTP invalide.");
        } finally {
            verifyBtn.disabled = false;
        }
    });

    document.getElementById("btn-totp-cancel").addEventListener("click", () => {
        chrome.storage.local.remove(["userSession"], () => showAuthScreen(null));
    });

    document.getElementById("btn-logout").addEventListener("click", () => {
        chrome.storage.local.remove(["userSession"], () => showAuthScreen(null));
    });

    document.getElementById("btn-read-all").addEventListener("click", async () => {
        chrome.storage.local.get(["userSession"], async (res) => {
            const session = res.userSession;
            if (!session) return;
            await fetch(`${API_BASE}/api/users/${session.uid}/notifications/read-all`, {
                method: "POST",
                headers: { Authorization: `Bearer ${session.token}` }
            });
            loadNotifications(session);
        });
    });
}

function checkSession() {
    return new Promise((resolve) => {
        chrome.storage.local.get(["userSession"], async (res) => {
            const session = res.userSession;
            if (session && session.uid && session.token) {
                if (session.totpVerified !== true) {
                    await finalizeSessionWithTotpCheck(session, { persistOnFailure: false });
                } else {
                    await finalizeSessionWithTotpCheck(session, { persistOnFailure: false });
                }
            } else {
                showAuthScreen(null);
            }
            resolve();
        });
    });
}

function getFileUrl(key) {
    if (!key || typeof key !== "string") return DEFAULT_COVER;
    const value = key.trim();
    if (!value) return DEFAULT_COVER;
    if (value.startsWith("http://") || value.startsWith("https://") || value.startsWith("data:")) {
        return value;
    }
    const normalized = value.replace(/^\/+/, "");
    if (normalized.startsWith("api/files/")) {
        return `${API_BASE}/${normalized}`;
    }
    return `${API_BASE}/api/files/${encodeURIComponent(normalized)}`;
}

function escapeHtml(str) {
    return String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

async function loadReleases(session) {
    const listEl = document.getElementById("releases-list");
    try {
        const res = await fetch(`${API_BASE}/api/users/${session.uid}/releases`, {
            headers: { Authorization: `Bearer ${session.token}` }
        });
        const data = await res.json();
        if (isTotpRequiredResponse(res.status, data)) {
            showAuthScreen({ ...session, totpVerified: false }, "Double authentification : entre ton code TOTP à 6 chiffres.");
            return;
        }
        if (!res.ok) throw new Error(data.error || `Erreur HTTP ${res.status}`);

        const releasesArray = Array.isArray(data) ? data : (data.releases || []);
        const releases = releasesArray.slice(0, 5);
        if (!releases.length) {
            listEl.innerHTML = `<p class="empty-text">Aucune sortie dispo.</p>`;
            return;
        }

        listEl.innerHTML = releases.map((r) => {
            const cover = getFileUrl(r.coverUrl || r.cover_url);
            return `
<a class="release-card-item" href="https://mm-cp.uk/portail/sortie.html?id=${encodeURIComponent(r.id)}" target="_blank" rel="noopener noreferrer">
  <img class="release-cover-img" src="${escapeHtml(cover)}" alt="Cover">
  <p class="release-card-title">${escapeHtml(r.title || "Sans titre")}</p>
  <p class="release-card-artist">${escapeHtml(r.artistName || r.artist_name || "Artiste")}</p>
</a>`;
        }).join("");

        listEl.querySelectorAll(".release-cover-img").forEach((img) => {
            img.addEventListener("error", () => {
                if (img.src !== DEFAULT_COVER) img.src = DEFAULT_COVER;
            }, { once: true });
        });
    } catch (err) {
        listEl.innerHTML = `<p class="empty-text">Erreur : ${escapeHtml(err.message)}</p>`;
    }
}

async function uploadReplyAttachment(session, file) {
    const formData = new FormData();
    formData.append("file", file);

    const res = await fetch(`${API_BASE}/api/upload/document`, {
        method: "POST",
        headers: { Authorization: `Bearer ${session.token}` },
        body: formData
    });
    const data = await res.json();
    if (!res.ok || !data.url) {
        throw new Error(data.error || "Échec de l'envoi de la pièce jointe");
    }
    return { url: data.url, name: file.name };
}

function renderNotificationItem(n) {
    const senderHtml = n.senderName
        ? `<div class="notif-sender">De : ${escapeHtml(n.senderName)}</div>`
        : "";
    const attachmentHtml = n.attachmentUrl
        ? `<a class="notif-attachment-link" href="${escapeHtml(getFileUrl(n.attachmentUrl))}" target="_blank" rel="noopener noreferrer">📎 ${escapeHtml(n.attachmentName || "Pièce jointe")}</a>`
        : "";

    const alreadyReplied = Boolean(n.replyMessage || n.replyAttachmentUrl);
    let replySectionHtml = "";

    if (alreadyReplied) {
        const replyAttHtml = n.replyAttachmentUrl
            ? `<div><a class="notif-attachment-link" href="${escapeHtml(getFileUrl(n.replyAttachmentUrl))}" target="_blank" rel="noopener noreferrer">📎 ${escapeHtml(n.replyAttachmentName || "Pièce jointe")}</a></div>`
            : "";
        replySectionHtml = `
            <div class="notif-reply-sent">
                <strong>Votre réponse :</strong><br>
                <span>${escapeHtml(n.replyMessage || "")}</span>
                ${replyAttHtml}
            </div>`;
    } else if (n.canReply) {
        const attachInputHtml = n.canAttach
            ? `
                <div class="notif-file-row">
                    <label class="notif-file-label">
                        📎 ${n.requireAttach ? "Pièce jointe (obligatoire)" : "Joindre un fichier"}
                        <input type="file" class="notif-reply-file" data-notif-id="${escapeHtml(n.id)}" hidden>
                    </label>
                    <span class="notif-file-name" id="reply-file-name-${escapeHtml(n.id)}">Aucun fichier</span>
                </div>`
            : "";
        replySectionHtml = `
            <div class="notif-reply-box" data-notif-id="${escapeHtml(n.id)}" data-can-attach="${n.canAttach ? "1" : "0"}" data-require-attach="${n.requireAttach ? "1" : "0"}">
                <textarea class="notif-reply-textarea" id="reply-text-${escapeHtml(n.id)}" placeholder="Écrire une réponse..."></textarea>
                ${attachInputHtml}
                <div class="notif-reply-error" id="reply-error-${escapeHtml(n.id)}" hidden></div>
                <div class="notif-reply-actions">
                    <button type="button" class="btn-reply-send" data-notif-id="${escapeHtml(n.id)}">Répondre</button>
                </div>
            </div>`;
    }

    return `
      <div class="notif-item" data-id="${escapeHtml(n.id)}">
        ${senderHtml}
        <p class="notif-title">${escapeHtml(n.title || "Notification")}</p>
        <p class="notif-sub">${escapeHtml(n.message || "")}</p>
        ${attachmentHtml}
        ${replySectionHtml}
      </div>`;
}

function attachReplyListeners(session, listEl) {
    listEl.querySelectorAll(".notif-reply-file").forEach((input) => {
        input.addEventListener("change", () => {
            const nameEl = document.getElementById(`reply-file-name-${input.dataset.notifId}`);
            if (nameEl) {
                nameEl.textContent = input.files?.[0]?.name || "Aucun fichier";
            }
        });
    });

    listEl.querySelectorAll(".btn-reply-send").forEach((btn) => {
        btn.addEventListener("click", async () => {
            const notifId = btn.dataset.notifId;
            const box = listEl.querySelector(`.notif-reply-box[data-notif-id="${notifId}"]`);
            const textarea = document.getElementById(`reply-text-${notifId}`);
            const errorEl = document.getElementById(`reply-error-${notifId}`);
            const fileInput = box?.querySelector(".notif-reply-file");
            const canAttach = box?.dataset.canAttach === "1";
            const requireAttach = box?.dataset.requireAttach === "1";

            const replyMessage = textarea?.value.trim() || "";
            const selectedFile = canAttach ? fileInput?.files?.[0] || null : null;

            if (errorEl) {
                errorEl.hidden = true;
                errorEl.textContent = "";
            }

            if (!replyMessage) {
                if (errorEl) {
                    errorEl.textContent = "Veuillez écrire un message avant d'envoyer.";
                    errorEl.hidden = false;
                }
                return;
            }
            if (requireAttach && !selectedFile) {
                if (errorEl) {
                    errorEl.textContent = "Une pièce jointe est requise pour répondre.";
                    errorEl.hidden = false;
                }
                return;
            }

            btn.disabled = true;
            btn.textContent = "Envoi...";

            try {
                let attachmentPayload = {};
                if (selectedFile) {
                    const uploaded = await uploadReplyAttachment(session, selectedFile);
                    attachmentPayload = {
                        replyAttachmentUrl: uploaded.url,
                        replyAttachmentName: uploaded.name
                    };
                }

                const res = await fetch(`${API_BASE}/api/users/${session.uid}/notifications/${notifId}/reply`, {
                    method: "POST",
                    headers: {
                        Authorization: `Bearer ${session.token}`,
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({ replyMessage, ...attachmentPayload })
                });
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || "Erreur lors de l'envoi");

                await loadNotifications(session);
            } catch (err) {
                if (errorEl) {
                    errorEl.textContent = err.message;
                    errorEl.hidden = false;
                }
                btn.disabled = false;
                btn.textContent = "Répondre";
            }
        });
    });
}

async function loadNotifications(session) {
    const listEl = document.getElementById("notifs-list");
    try {
        const res = await fetch(`${API_BASE}/api/users/${session.uid}/notifications`, {
            headers: { Authorization: `Bearer ${session.token}` }
        });
        const data = await res.json();
        if (isTotpRequiredResponse(res.status, data)) {
            showAuthScreen({ ...session, totpVerified: false }, "Double authentification : entre ton code TOTP à 6 chiffres.");
            return;
        }
        if (!res.ok) throw new Error(data.error || `Erreur HTTP ${res.status}`);

        const notifsArray = Array.isArray(data) ? data : (data.notifications || []);
        const unread = notifsArray.filter((n) => !n.isRead && !n.read).length;
        const badge = document.getElementById("notif-badge");
        badge.textContent = String(unread);
        badge.hidden = unread <= 0;

        if (!notifsArray.length) {
            listEl.innerHTML = `<p class="empty-text">Aucune notif.</p>`;
            return;
        }

        listEl.innerHTML = notifsArray.slice(0, 6).map(renderNotificationItem).join("");
        attachReplyListeners(session, listEl);
    } catch (err) {
        listEl.innerHTML = `<p class="empty-text">Erreur : ${escapeHtml(err.message)}</p>`;
    }
}