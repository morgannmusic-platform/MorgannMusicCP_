// ============================================================================
// WORKER LITUAL AI : mm-cp-ai-worker
// - Reçoit { messages, instruction } du client (litual.js)
// - Appelle Workers AI avec un vrai message "system"
// - Répond en streaming SSE (le texte s'affiche dès les premiers mots)
// - Vérifie le token Firebase (anti-abus) + petite limite de débit par compte
//
// Binding requis : AI  (Workers & Pages > ton Worker > Settings > Bindings > Workers AI)
// Variable optionnelle (recommandée) : FIREBASE_PROJECT_ID = l'ID du projet Firebase
// ============================================================================

const CORS_HEADERS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    "Access-Control-Expose-Headers": "X-Litual-Model",
};

// Modèles essayés dans l'ordre. Si le premier est indisponible, on passe au suivant.
// 1. Gemma 4 26B (MoE, ~4B actifs) : très bon en français, le moins cher de la liste
// 2. Mistral Small 3.1 24B : excellent en français, un peu plus cher
// 3. Llama 3.1 8B fp8 : filet de sécurité très économique
const MODEL_CANDIDATES = [
    "@cf/google/gemma-4-26b-a4b-it",
    "@cf/mistralai/mistral-small-3.1-24b-instruct",
    "@cf/meta/llama-3.1-8b-instruct-fp8",
];

const MAX_OUTPUT_TOKENS = 700;
const STREAM_START_TIMEOUT_MS = 15000; // un modèle qui ne démarre pas en 15 s est abandonné
const MAX_HISTORY_MESSAGES = 14;
const MAX_MESSAGE_CHARS = 9000;
const MAX_SYSTEM_CHARS = 7000;
const RATE_LIMIT_PER_MINUTE = 20;

function jsonResponse(payload, status = 200) {
    return new Response(JSON.stringify(payload), {
        status,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8" },
    });
}

function truncateText(text, maxChars) {
    const str = String(text || "");
    if (str.length <= maxChars) return str;
    return `${str.slice(0, maxChars)}\n[…tronqué]`;
}

// ----------------------------------------------------------------------------
// Authentification Firebase
// ----------------------------------------------------------------------------

let jwksCache = { keys: null, fetchedAt: 0 };

function b64urlToBytes(value) {
    const b64 = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
}

function b64urlToJson(value) {
    return JSON.parse(new TextDecoder().decode(b64urlToBytes(value)));
}

async function getFirebaseKeys() {
    const now = Date.now();
    if (jwksCache.keys && now - jwksCache.fetchedAt < 60 * 60 * 1000) return jwksCache.keys;
    const res = await fetch(
        "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"
    );
    if (!res.ok) throw new Error("Clés Firebase indisponibles");
    const data = await res.json();
    jwksCache = { keys: data.keys || [], fetchedAt: now };
    return jwksCache.keys;
}

/**
 * Vérifie le token Firebase. Retourne l'uid ou lance une erreur.
 * Si FIREBASE_PROJECT_ID est défini : signature + audience vérifiées (recommandé).
 * Sinon : contrôle de forme + expiration uniquement.
 */
async function verifyFirebaseToken(token, env) {
    const parts = String(token || "").split(".");
    if (parts.length !== 3) throw new Error("Token invalide");

    const header = b64urlToJson(parts[0]);
    const payload = b64urlToJson(parts[1]);
    const nowSec = Math.floor(Date.now() / 1000);

    if (!payload.sub) throw new Error("Token invalide");
    if (!payload.exp || payload.exp < nowSec - 30) throw new Error("Session expirée");
    if (!String(payload.iss || "").startsWith("https://securetoken.google.com/")) {
        throw new Error("Token invalide");
    }

    const projectId = env && env.FIREBASE_PROJECT_ID;
    if (projectId) {
        if (payload.aud !== projectId || payload.iss !== `https://securetoken.google.com/${projectId}`) {
            throw new Error("Token invalide");
        }
        if (header.alg !== "RS256") throw new Error("Token invalide");

        const keys = await getFirebaseKeys();
        const jwk = keys.find((k) => k.kid === header.kid);
        if (!jwk) throw new Error("Token invalide");

        const key = await crypto.subtle.importKey(
            "jwk",
            jwk,
            { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
            false,
            ["verify"]
        );
        const valid = await crypto.subtle.verify(
            "RSASSA-PKCS1-v1_5",
            key,
            b64urlToBytes(parts[2]),
            new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
        );
        if (!valid) throw new Error("Token invalide");
    }

    return payload.sub;
}

// Limite de débit simple (par instance du Worker, suffisant contre les boucles/abus)
const rateBuckets = new Map();
function isRateLimited(uid) {
    const now = Date.now();
    const bucket = rateBuckets.get(uid);
    if (!bucket || bucket.resetAt < now) {
        rateBuckets.set(uid, { count: 1, resetAt: now + 60 * 1000 });
        if (rateBuckets.size > 2000) {
            for (const [k, v] of rateBuckets) if (v.resetAt < now) rateBuckets.delete(k);
        }
        return false;
    }
    bucket.count += 1;
    return bucket.count > RATE_LIMIT_PER_MINUTE;
}

// ----------------------------------------------------------------------------
// Messages & appel du modèle
// ----------------------------------------------------------------------------

function contentToString(content) {
    if (typeof content === "string") return content;
    if (Array.isArray(content)) {
        return content
            .map((part) => (typeof part === "string" ? part : part && typeof part.text === "string" ? part.text : ""))
            .filter(Boolean)
            .join("\n");
    }
    return "";
}

/**
 * Nettoie l'historique : rôles valides, pas de message vide, alternance user/assistant,
 * commence et finit par "user".
 */
function normalizeChatMessages(rawMessages) {
    if (!Array.isArray(rawMessages)) return [];
    const cleaned = [];

    for (const msg of rawMessages.slice(-MAX_HISTORY_MESSAGES)) {
        if (!msg || typeof msg !== "object") continue;
        const role = msg.role === "assistant" ? "assistant" : "user";
        const text = truncateText(contentToString(msg.content).trim(), MAX_MESSAGE_CHARS);
        if (!text) continue;

        const prev = cleaned[cleaned.length - 1];
        if (prev && prev.role === role) {
            prev.content = truncateText(`${prev.content}\n\n${text}`, MAX_MESSAGE_CHARS);
        } else {
            cleaned.push({ role, content: text });
        }
    }

    while (cleaned.length && cleaned[0].role !== "user") cleaned.shift();
    while (cleaned.length && cleaned[cleaned.length - 1].role !== "user") cleaned.pop();
    return cleaned;
}

function extractModelText(result) {
    if (!result) return "";
    if (typeof result === "string") return result;
    if (typeof result.response === "string") return result.response;
    if (result.result && typeof result.result.response === "string") return result.result.response;
    const choice = result.choices && result.choices[0];
    if (choice) {
        if (choice.message && typeof choice.message.content === "string") return choice.message.content;
        if (typeof choice.text === "string") return choice.text;
    }
    return "";
}

function withTimeout(promise, ms) {
    let timer;
    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Délai dépassé (${ms} ms)`)), ms);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Démarre la génération en streaming avec le premier modèle disponible. */
async function startModelStream(ai, messages) {
    let lastError = null;
    for (const model of MODEL_CANDIDATES) {
        try {
            const result = await withTimeout(
                ai.run(model, { messages, max_tokens: MAX_OUTPUT_TOKENS, temperature: 0.5, stream: true }),
                STREAM_START_TIMEOUT_MS
            );
            if (!result) throw new Error("Réponse vide");
            return { result, model };
        } catch (err) {
            lastError = err;
            console.warn(`[Litual Worker] Échec ${model} :`, err && err.message ? err.message : err);
        }
    }
    throw lastError || new Error("Aucun modèle disponible");
}

// ----------------------------------------------------------------------------
// Point d'entrée
// ----------------------------------------------------------------------------

export default {
    async fetch(request, env) {
        if (request.method === "OPTIONS") {
            return new Response(null, { status: 204, headers: CORS_HEADERS });
        }
        if (request.method !== "POST") {
            return jsonResponse({ error: "Méthode non autorisée" }, 405);
        }
        if (!env || !env.AI || typeof env.AI.run !== "function") {
            return jsonResponse({ error: "Le binding Workers AI (AI) n'est pas configuré sur ce Worker." }, 503);
        }

        // Authentification
        const authHeader = request.headers.get("Authorization") || "";
        const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
        if (!token) return jsonResponse({ error: "Connexion requise." }, 401);

        let uid;
        try {
            uid = await verifyFirebaseToken(token, env);
        } catch (err) {
            return jsonResponse({ error: "Session invalide, reconnectez-vous." }, 401);
        }

        if (isRateLimited(uid)) {
            return jsonResponse({ error: "Trop de messages en peu de temps, patientez quelques secondes." }, 429);
        }

        let body;
        try {
            body = await request.json();
        } catch {
            return jsonResponse({ error: "Corps JSON invalide." }, 400);
        }

        const history = normalizeChatMessages(body && body.messages);
        if (!history.length) {
            return jsonResponse({ error: "Aucun message valide." }, 400);
        }

        const system = truncateText(String((body && body.instruction) || "").trim(), MAX_SYSTEM_CHARS);
        const messages = system ? [{ role: "system", content: system }, ...history] : history;

        try {
            const { result, model } = await startModelStream(env.AI, messages);

            if (typeof ReadableStream !== "undefined" && result instanceof ReadableStream) {
                return new Response(result, {
                    status: 200,
                    headers: {
                        ...CORS_HEADERS,
                        "Content-Type": "text/event-stream; charset=utf-8",
                        "Cache-Control": "no-cache, no-transform",
                        "X-Litual-Model": model,
                    },
                });
            }

            // Modèle qui n'a pas streamé : on renvoie le texte complet en JSON
            const text = extractModelText(result).trim();
            if (!text) throw new Error("Réponse vide");
            return jsonResponse({ response: text, model });
        } catch (err) {
            console.error("[Litual Worker] Erreur IA :", err);
            return jsonResponse({ error: "Litual est momentanément indisponible, réessayez dans un instant." }, 502);
        }
    },
};
