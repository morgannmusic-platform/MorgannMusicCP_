import PostalMime from "postal-mime";

const FIREBASE_JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
let cachedJwksMap = null;
let cachedJwksExpiry = 0;
const importedPublicKeyCache = new Map();
const verifiedTokenCache = new Map();
const userRoleCache = new Map();
const ROLE_CACHE_TTL_MS = 30000;

function corsHeaders() {
    return {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Requested-With"
    };
}

function corsJson(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { ...corsHeaders(), "Content-Type": "application/json; charset=utf-8" }
    });
}

function escapeHtml(value) {
    if (value === null || value === undefined) return "";
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function base64UrlToUint8Array(base64Url) {
    const base64 = String(base64Url || "").replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

async function getFirebasePublicKeys() {
    const now = Date.now();
    if (cachedJwksMap && now < cachedJwksExpiry) {
        return cachedJwksMap;
    }

    const response = await fetch(FIREBASE_JWKS_URL, {
        cf: { cacheTtl: 3600, cacheEverything: true }
    });
    if (!response.ok) {
        throw new Error(`Impossible de recuperer les cles JWKS Firebase (${response.status})`);
    }

    const cacheControl = response.headers.get("cache-control") || "";
    const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
    const maxAgeSeconds = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;

    const data = await response.json();
    const keys = Array.isArray(data?.keys) ? data.keys : [];
    const jwksMap = {};
    for (const key of keys) {
        if (key && key.kid) {
            jwksMap[key.kid] = key;
        }
    }

    cachedJwksMap = jwksMap;
    cachedJwksExpiry = now + Math.max(60, maxAgeSeconds) * 1000;
    importedPublicKeyCache.clear();
    return cachedJwksMap;
}

async function getImportedFirebasePublicKey(kid, jwk) {
    const cacheKey = `${kid}:${jwk.n ? jwk.n.slice(0, 16) : ""}`;
    const cachedKey = importedPublicKeyCache.get(cacheKey);
    if (cachedKey) return cachedKey;

    const cryptoKey = await crypto.subtle.importKey(
        "jwk",
        jwk,
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
        false,
        ["verify"]
    );

    if (importedPublicKeyCache.size > 32) {
        importedPublicKeyCache.clear();
    }
    importedPublicKeyCache.set(cacheKey, cryptoKey);
    return cryptoKey;
}

async function extractUserId(request, env = {}) {
    const authHeader = request.headers.get("Authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) return null;

    try {
        const token = authHeader.slice(7).trim();
        if (!token) return null;

        const nowMs = Date.now();
        const cachedAuth = verifiedTokenCache.get(token);
        if (cachedAuth && nowMs < cachedAuth.cacheUntil && Math.floor(nowMs / 1000) < cachedAuth.exp) {
            return cachedAuth.uid;
        }

        const parts = token.split(".");
        if (parts.length !== 3) return null;

        const [encodedHeader, encodedPayload, encodedSignature] = parts;
        const header = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(encodedHeader)));
        const payload = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(encodedPayload)));

        if (!header || header.alg !== "RS256" || !header.kid) {
            return null;
        }

        const nowSec = Math.floor(nowMs / 1000);
        if (typeof payload.exp !== "number" || payload.exp <= nowSec) return null;
        if (typeof payload.iat !== "number" || payload.iat > nowSec + 60) return null;
        if (typeof payload.auth_time === "number" && payload.auth_time > nowSec + 60) return null;

        const uid = String(payload.sub || payload.user_id || payload.uid || "").trim();
        if (!uid) return null;

        const projectId = env.FIREBASE_PROJECT_ID || env.VITE_FIREBASE_PROJECT_ID || "";
        if (projectId) {
            if (payload.aud !== projectId) return null;
            if (payload.iss !== `https://securetoken.google.com/${projectId}`) return null;
        } else if (typeof payload.iss !== "string" || !payload.iss.startsWith("https://securetoken.google.com/")) {
            return null;
        }

        const jwks = await getFirebasePublicKeys();
        const jwk = jwks?.[header.kid];
        if (!jwk) return null;

        const cryptoKey = await getImportedFirebasePublicKey(header.kid, jwk).catch(() => null);
        if (!cryptoKey) return null;

        const signedData = new TextEncoder().encode(`${encodedHeader}.${encodedPayload}`);
        const signatureBytes = base64UrlToUint8Array(encodedSignature);
        const isValid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", cryptoKey, signatureBytes, signedData);
        if (!isValid) return null;

        if (verifiedTokenCache.size > 200) {
            verifiedTokenCache.clear();
        }
        verifiedTokenCache.set(token, {
            uid,
            exp: payload.exp,
            cacheUntil: Math.min(nowMs + 60000, payload.exp * 1000)
        });

        return uid;
    } catch (err) {
        console.error("Erreur verification JWT Firebase:", err);
        return null;
    }
}

async function isAdmin(env, uid) {
    if (!uid || !env?.DB) return false;
    const now = Date.now();
    const cached = userRoleCache.get(uid);
    if (cached && now < cached.expiresAt) {
        return cached.role === "admin";
    }

    const row = await env.DB.prepare("SELECT role FROM users WHERE uid = ?").bind(uid).first();
    const role = row?.role || "user";

    if (userRoleCache.size > 300) {
        userRoleCache.clear();
    }
    userRoleCache.set(uid, { role, expiresAt: now + ROLE_CACHE_TTL_MS });

    return role === "admin";
}

function buildAutoReplyEmail({ senderName, originalSubject, recipientAddress }) {
    const safeName = escapeHtml(senderName || "bonjour");
    const safeSubject = escapeHtml(originalSubject || "Votre message");
    const safeRecipient = escapeHtml(recipientAddress || "support@mm-cp.uk");

    return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Confirmation de reception | Morgann Music CP</title>
</head>
<body style="margin: 0; padding: 0; background-color: #EAFFC6; font-family: 'Segoe UI', Arial, sans-serif;">
  <table border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color: #EAFFC6; table-layout: fixed;">
    <tr>
      <td align="center" style="padding: 0 0 40px 0;">
        <table border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color: #FC8FB0; text-align: center;">
          <tr>
            <td style="padding: 16px 20px;">
              <a href="https://mm-cp.uk/portail/" style="color: #EAFFC6; text-decoration: none; font-weight: 700; font-size: 15px; margin-right: 25px;">Portail</a>
              <a href="https://mm-cp.uk/" style="color: #EAFFC6; text-decoration: none; font-weight: 700; font-size: 15px;">Accueil</a>
            </td>
          </tr>
        </table>
        <table border="0" cellpadding="0" cellspacing="0" width="90%" style="max-width: 580px; margin-top: 30px; background-color: #f8ffe7; border-radius: 36px; box-shadow: 0 12px 28px rgba(0, 0, 0, 0.15); border: 1px solid #e1f5be;">
          <tr>
            <td style="padding: 35px 25px; text-align: center;">
              <div style="margin-bottom: 20px;">
                <img src="https://mm-cp.uk/assets/img/icons/sombre.png" alt="Logo MMCP" width="90" height="auto" style="display: block; margin: 0 auto; border: 0; width: 90px; outline: none; text-decoration: none;">
              </div>
              <h1 style="color: #2c3e10; font-size: 22px; font-weight: 800; margin: 0 0 8px 0; font-family: sans-serif;">Bonjour ${safeName} !</h1>
              <h2 style="color: #556b2f; font-size: 15px; margin: 0 0 25px 0; font-weight: 400; line-height: 1.4; font-family: sans-serif;">Nous avons bien recu votre message et nous vous repondrons sous peu.</h2>
              <table border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color: #ffffff; border-radius: 24px; border: 1px solid #e0f0c0; text-align: left; margin-bottom: 20px;">
                <tr>
                  <td style="padding: 22px;">
                    <p style="color: #789048; font-size: 12px; font-weight: 700; margin: 0 0 10px 0;">Adresse contactee : ${safeRecipient}</p>
                    <h3 style="color: #FC8FB0; font-size: 18px; margin: 0 0 10px 0; font-weight: 800; font-family: sans-serif;">Message bien recu</h3>
                    <p style="color: #3e2837; font-size: 14px; margin: 0 0 16px 0; line-height: 1.5; font-family: sans-serif;">
                      Votre e-mail concernant <strong>${safeSubject}</strong> a bien ete pris en compte par l'equipe <strong>Morgann Music CP</strong>. Notre equipe va l'analyser et vous repondre dans les plus brefs delais.
                    </p>
                    <p style="color: #556b2f; font-size: 13px; margin: 0 0 20px 0; line-height: 1.5; font-family: sans-serif;">
                      Merci de ne pas multiplier les envois pour le meme sujet afin de faciliter le traitement de votre demande.
                    </p>
                    <div style="text-align: center; margin-top: 15px;">
                      <a href="https://mm-cp.uk/" style="display: inline-block; background-color: #FC8FB0; color: #EAFFC6; text-decoration: none; padding: 12px 28px; border-radius: 50px; font-weight: 700; font-size: 14px; font-family: sans-serif;">Visiter Morgann Music CP</a>
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
        <table border="0" cellpadding="0" cellspacing="0" width="90%" style="max-width: 580px; margin-top: 20px; text-align: center;">
          <tr>
            <td style="color: #789048; font-size: 12px; line-height: 1.6; padding: 10px; font-family: sans-serif;">
              <p style="margin: 0 0 4px 0;">© Morgann Music CP — Tous droits reserves.</p>
              <p style="margin: 0;">Confirmation automatique suite a votre message envoye a ${safeRecipient}.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildManualReplyEmail({ recipientName, subject, replyText, senderEmail }) {
    const safeName = escapeHtml(recipientName || "bonjour");
    const safeSubject = escapeHtml(subject || "Reponse de Morgann Music CP");
    const safeReply = escapeHtml(replyText || "");
    const safeSender = escapeHtml(senderEmail || "support@mm-cp.uk");

    return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Morgann Music CP</title>
</head>
<body style="margin: 0; padding: 0; background-color: #EAFFC6; font-family: 'Segoe UI', Arial, sans-serif;">
  <table border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color: #EAFFC6; table-layout: fixed;">
    <tr>
      <td align="center" style="padding: 0 0 40px 0;">
        <table border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color: #FC8FB0; text-align: center;">
          <tr>
            <td style="padding: 16px 20px;">
              <a href="https://mm-cp.uk/portail/" style="color: #EAFFC6; text-decoration: none; font-weight: 700; font-size: 15px; margin-right: 25px;">Portail</a>
              <a href="https://mm-cp.uk/" style="color: #EAFFC6; text-decoration: none; font-weight: 700; font-size: 15px;">Accueil</a>
            </td>
          </tr>
        </table>
        <table border="0" cellpadding="0" cellspacing="0" width="90%" style="max-width: 580px; margin-top: 30px; background-color: #f8ffe7; border-radius: 36px; box-shadow: 0 12px 28px rgba(0, 0, 0, 0.15); border: 1px solid #e1f5be;">
          <tr>
            <td style="padding: 35px 25px; text-align: center;">
              <div style="margin-bottom: 20px;">
                <img src="https://mm-cp.uk/assets/img/icons/sombre.png" alt="Logo MMCP" width="90" height="auto" style="display: block; margin: 0 auto; border: 0; width: 90px; outline: none; text-decoration: none;">
              </div>
              <h1 style="color: #2c3e10; font-size: 22px; font-weight: 800; margin: 0 0 8px 0; font-family: sans-serif;">Bonjour ${safeName} !</h1>
              <h2 style="color: #556b2f; font-size: 15px; margin: 0 0 25px 0; font-weight: 400; line-height: 1.4; font-family: sans-serif;">Vous avez recu une reponse de la part de Morgann Music CP.</h2>
              <table border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color: #ffffff; border-radius: 24px; border: 1px solid #e0f0c0; text-align: left; margin-bottom: 20px;">
                <tr>
                  <td style="padding: 22px;">
                    <p style="color: #789048; font-size: 12px; font-weight: 700; margin: 0 0 10px 0;">Expediteur : ${safeSender}</p>
                    <h3 style="color: #FC8FB0; font-size: 18px; margin: 0 0 10px 0; font-weight: 800; font-family: sans-serif;">${safeSubject}</h3>
                    <p style="color: #3e2837; font-size: 14px; margin: 0 0 20px 0; line-height: 1.5; white-space: pre-line; font-family: sans-serif;">${safeReply}</p>
                    <div style="text-align: center; margin-top: 15px;">
                      <a href="https://mm-cp.uk/" style="display: inline-block; background-color: #FC8FB0; color: #EAFFC6; text-decoration: none; padding: 12px 28px; border-radius: 50px; font-weight: 700; font-size: 14px; font-family: sans-serif;">Visiter le site</a>
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
        <table border="0" cellpadding="0" cellspacing="0" width="90%" style="max-width: 580px; margin-top: 20px; text-align: center;">
          <tr>
            <td style="color: #789048; font-size: 12px; line-height: 1.6; padding: 10px; font-family: sans-serif;">
              <p style="margin: 0 0 4px 0;">© Morgann Music CP — Tous droits reserves.</p>
              <p style="margin: 0;">Message envoye depuis ${safeSender}.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function sendBrevoEmail(env, { toEmail, toName, subject, htmlContent, senderEmail, senderName, replyToEmail }) {
    if (!env.BREVO_API_KEY) {
        console.error("Cle BREVO_API_KEY manquante.");
        return false;
    }

    try {
        const res = await fetch("https://api.brevo.com/v3/smtp/email", {
            method: "POST",
            headers: {
                "accept": "application/json",
                "api-key": env.BREVO_API_KEY,
                "content-type": "application/json"
            },
            body: JSON.stringify({
                sender: {
                    name: senderName || env.SENDER_NAME || "Morgann Music CP",
                    email: senderEmail || env.SENDER_EMAIL || "notifications@mm-cp.uk"
                },
                replyTo: {
                    email: replyToEmail || env.SUPPORT_EMAIL || "support@mm-cp.uk",
                    name: senderName || env.SENDER_NAME || "Morgann Music CP"
                },
                to: [{ email: toEmail, name: toName || toEmail }],
                subject,
                htmlContent,
                trackingSettings: {
                    clickTracking: false
                }
            })
        });

        if (!res.ok) {
            const errBody = await res.text();
            console.error(`Erreur Brevo (${res.status}):`, errBody);
            return false;
        }

        return true;
    } catch (err) {
        console.error("Erreur execution Brevo:", err);
        return false;
    }
}

function shouldSkipAutoReply(fromEmail, headers) {
    const addr = String(fromEmail || "").trim().toLowerCase();
    if (!addr || !addr.includes("@")) return true;

    const blockedPrefixes = ["noreply@", "no-reply@", "mailer-daemon@", "postmaster@", "bounce@", "notifications@", "donotreply@"];
    if (blockedPrefixes.some(p => addr.startsWith(p))) return true;
    if (addr.endsWith("@mm-cp.uk")) return true;

    const autoSubmitted = String(headers?.get("auto-submitted") || "").toLowerCase();
    if (autoSubmitted && autoSubmitted !== "no") return true;

    const xAutoReply = String(headers?.get("x-auto-reply") || headers?.get("x-autoreply") || "").toLowerCase();
    if (xAutoReply === "yes" || xAutoReply === "true" || xAutoReply === "1") return true;

    const precedence = String(headers?.get("precedence") || "").toLowerCase();
    if (["bulk", "junk", "auto_reply", "list"].includes(precedence)) return true;

    return false;
}

function formatEmailRow(row) {
    if (!row) return null;
    return {
        id: row.id,
        messageId: row.message_id || null,
        fromAddress: row.from_address,
        fromName: row.from_name || "",
        toAddress: row.to_address,
        subject: row.subject || "(Sans objet)",
        bodyText: row.body_text || "",
        bodyHtml: row.body_html || "",
        autoReplied: Boolean(row.auto_replied),
        forwardedToIcloud: Boolean(row.forwarded_to_icloud),
        isRead: Boolean(row.is_read),
        isArchived: Boolean(row.is_archived),
        adminReplyText: row.admin_reply_text || null,
        adminRepliedAt: row.admin_replied_at || null,
        receivedAt: row.received_at
    };
}

async function handleListEmails(env, url) {
    const address = String(url.searchParams.get("address") || "").trim().toLowerCase();
    const unreadOnly = url.searchParams.get("unread") === "1" || url.searchParams.get("unread") === "true";
    const includeArchived = url.searchParams.get("includeArchived") === "1" || url.searchParams.get("includeArchived") === "true";
    const onlyArchived = url.searchParams.get("archived") === "1" || url.searchParams.get("archived") === "true";
    const queryText = String(url.searchParams.get("q") || "").trim().toLowerCase();
    const limit = Math.max(1, Math.min(200, Number(url.searchParams.get("limit") || 100) || 100));

    const conditions = [];
    const binds = [];

    if (onlyArchived) {
        conditions.push("is_archived = 1");
    } else if (!includeArchived) {
        conditions.push("is_archived = 0");
    }

    if (unreadOnly) {
        conditions.push("is_read = 0");
    }

    if (address) {
        conditions.push("LOWER(to_address) = ?");
        binds.push(address);
    }

    if (queryText) {
        conditions.push("(LOWER(from_address) LIKE ? OR LOWER(from_name) LIKE ? OR LOWER(to_address) LIKE ? OR LOWER(subject) LIKE ? OR LOWER(body_text) LIKE ?)");
        const like = `%${queryText}%`;
        binds.push(like, like, like, like, like);
    }

    const whereSql = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const sql = `SELECT * FROM incoming_emails ${whereSql} ORDER BY received_at DESC, id DESC LIMIT ?`;
    binds.push(limit);

    const { results } = await env.DB.prepare(sql).bind(...binds).all();
    const emails = (results || []).map(formatEmailRow);

    const statsRow = await env.DB.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN is_read = 0 AND is_archived = 0 THEN 1 ELSE 0 END) AS unread,
      SUM(CASE WHEN is_archived = 1 THEN 1 ELSE 0 END) AS archived
    FROM incoming_emails
  `).first();

    return corsJson({
        emails,
        stats: {
            total: Number(statsRow?.total || 0),
            unread: Number(statsRow?.unread || 0),
            archived: Number(statsRow?.archived || 0)
        }
    });
}

async function handleGetEmail(env, emailId) {
    const row = await env.DB.prepare("SELECT * FROM incoming_emails WHERE id = ?").bind(emailId).first();
    if (!row) return corsJson({ error: "E-mail introuvable" }, 404);

    if (!row.is_read) {
        await env.DB.prepare("UPDATE incoming_emails SET is_read = 1 WHERE id = ?").bind(emailId).run();
        row.is_read = 1;
    }

    return corsJson({ email: formatEmailRow(row) });
}

async function handlePatchEmail(env, emailId, request) {
    const existing = await env.DB.prepare("SELECT id FROM incoming_emails WHERE id = ?").bind(emailId).first();
    if (!existing) return corsJson({ error: "E-mail introuvable" }, 404);

    const data = await request.json().catch(() => ({}));
    const sets = [];
    const binds = [];

    if (data.isRead !== undefined || data.is_read !== undefined) {
        const val = data.isRead !== undefined ? data.isRead : data.is_read;
        sets.push("is_read = ?");
        binds.push(val ? 1 : 0);
    }

    if (data.isArchived !== undefined || data.is_archived !== undefined) {
        const val = data.isArchived !== undefined ? data.isArchived : data.is_archived;
        sets.push("is_archived = ?");
        binds.push(val ? 1 : 0);
    }

    if (!sets.length) {
        return corsJson({ error: "Aucune modification fournie" }, 400);
    }

    binds.push(emailId);
    await env.DB.prepare(`UPDATE incoming_emails SET ${sets.join(", ")} WHERE id = ?`).bind(...binds).run();

    const updated = await env.DB.prepare("SELECT * FROM incoming_emails WHERE id = ?").bind(emailId).first();
    return corsJson({ success: true, email: formatEmailRow(updated) });
}

async function handleReplyEmail(env, emailId, request) {
    const row = await env.DB.prepare("SELECT * FROM incoming_emails WHERE id = ?").bind(emailId).first();
    if (!row) return corsJson({ error: "E-mail introuvable" }, 404);

    const data = await request.json().catch(() => ({}));
    const replyText = String(data.message || data.replyText || data.body || "").trim();
    if (!replyText) {
        return corsJson({ error: "Le message de reponse est requis" }, 400);
    }

    const baseSubject = String(row.subject || "Votre message").trim();
    const replySubject = String(data.subject || "").trim() || (baseSubject.toLowerCase().startsWith("re:") ? baseSubject : `Re: ${baseSubject}`);
    const senderEmail = String(row.to_address || env.SUPPORT_EMAIL || env.SENDER_EMAIL || "support@mm-cp.uk").trim().toLowerCase();
    const senderName = env.SENDER_NAME || "Morgann Music CP";

    const htmlContent = buildManualReplyEmail({
        recipientName: row.from_name || row.from_address,
        subject: replySubject,
        replyText,
        senderEmail
    });

    const sent = await sendBrevoEmail(env, {
        toEmail: row.from_address,
        toName: row.from_name || row.from_address,
        subject: replySubject,
        htmlContent,
        senderEmail,
        senderName,
        replyToEmail: senderEmail
    });

    if (!sent) {
        return corsJson({ error: "Echec de l'envoi de la reponse via Brevo" }, 500);
    }

    const now = new Date().toISOString();
    await env.DB.prepare(`
    UPDATE incoming_emails
    SET is_read = 1, admin_reply_text = ?, admin_replied_at = ?
    WHERE id = ?
  `).bind(replyText, now, emailId).run();

    const updated = await env.DB.prepare("SELECT * FROM incoming_emails WHERE id = ?").bind(emailId).first();
    return corsJson({ success: true, email: formatEmailRow(updated) });
}

async function handleDeleteEmail(env, emailId) {
    const existing = await env.DB.prepare("SELECT id FROM incoming_emails WHERE id = ?").bind(emailId).first();
    if (!existing) return corsJson({ error: "E-mail introuvable" }, 404);

    await env.DB.prepare("DELETE FROM incoming_emails WHERE id = ?").bind(emailId).run();
    return corsJson({ success: true, deletedId: Number(emailId) });
}

export default {
    async email(message, env, ctx) {
        const toAddr = String(message.to || "").trim().toLowerCase();
        const fromAddr = String(message.from || "").trim().toLowerCase();
        const now = new Date().toISOString();

        if (!toAddr.endsWith("@mm-cp.uk")) {
            if (env.ICLOUD_FORWARD_EMAIL) {
                await message.forward(env.ICLOUD_FORWARD_EMAIL);
            }
            return;
        }

        let parsed = null;
        try {
            const rawBuffer = await new Response(message.raw).arrayBuffer();
            const parser = new PostalMime();
            parsed = await parser.parse(rawBuffer);
        } catch (err) {
            console.error("Erreur parsing email entrant:", err);
        }

        const fromName = String(parsed?.from?.name || "").trim();
        const subject = String(parsed?.subject || message.headers.get("subject") || "(Sans objet)").trim();
        const messageId = String(parsed?.messageId || message.headers.get("message-id") || "").trim();
        const bodyText = String(parsed?.text || "").trim().slice(0, 100000);
        const bodyHtml = String(parsed?.html || "").trim().slice(0, 200000);

        let forwardedToIcloud = 0;
        if (env.ICLOUD_FORWARD_EMAIL) {
            try {
                await message.forward(env.ICLOUD_FORWARD_EMAIL);
                forwardedToIcloud = 1;
            } catch (err) {
                console.error("Erreur transfert vers iCloud:", err);
            }
        }

        let autoReplied = 0;
        if (!shouldSkipAutoReply(fromAddr, message.headers)) {
            const autoSubject = subject.toLowerCase().startsWith("re:") ? subject : `Re: ${subject}`;
            const autoHtml = buildAutoReplyEmail({
                senderName: fromName || fromAddr.split("@")[0],
                originalSubject: subject,
                recipientAddress: toAddr
            });

            const autoSenderEmail = env.SENDER_EMAIL || "notifications@mm-cp.uk";

            const ok = await sendBrevoEmail(env, {
                toEmail: fromAddr,
                toName: fromName || fromAddr,
                subject: autoSubject,
                htmlContent: autoHtml,
                senderEmail: autoSenderEmail,
                senderName: env.SENDER_NAME || "Morgann Music CP",
                replyToEmail: toAddr
            });

            if (ok) {
                autoReplied = 1;
            }
        }

        try {
            await env.DB.prepare(`
        INSERT INTO incoming_emails (
          message_id, from_address, from_name, to_address, subject,
          body_text, body_html, auto_replied, forwarded_to_icloud,
          is_read, is_archived, received_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)
      `).bind(
                messageId || null,
                fromAddr,
                fromName || null,
                toAddr,
                subject,
                bodyText || null,
                bodyHtml || null,
                autoReplied,
                forwardedToIcloud,
                now
            ).run();
        } catch (dbErr) {
            console.error("Erreur insertion incoming_emails:", dbErr);
        }
    },

    async fetch(request, env, ctx) {
        const url = new URL(request.url);
        const path = url.pathname.replace(/\/$/, "") || "/";
        const method = request.method;

        if (method === "OPTIONS") {
            return new Response(null, {
                status: 204,
                headers: {
                    ...corsHeaders(),
                    "Access-Control-Max-Age": "86400"
                }
            });
        }

        if (method === "GET" && path === "/health") {
            return corsJson({ ok: true, service: "mmcp-mail-worker" });
        }

        const userId = await extractUserId(request, env);
        if (!userId) {
            return corsJson({ error: "Authentification requise" }, 401);
        }

        const admin = await isAdmin(env, userId);
        if (!admin) {
            return corsJson({ error: "Acces administrateur requis" }, 403);
        }

        try {
            if (method === "GET" && path === "/api/emails") {
                return await handleListEmails(env, url);
            }

            const singleMatch = path.match(/^\/api\/emails\/(\d+)$/);
            if (singleMatch) {
                const emailId = singleMatch[1];
                if (method === "GET") return await handleGetEmail(env, emailId);
                if (method === "PATCH" || method === "PUT") return await handlePatchEmail(env, emailId, request);
                if (method === "DELETE") return await handleDeleteEmail(env, emailId);
            }

            const replyMatch = path.match(/^\/api\/emails\/(\d+)\/reply$/);
            if (replyMatch && method === "POST") {
                return await handleReplyEmail(env, replyMatch[1], request);
            }

            return corsJson({ error: "Route non trouvee" }, 404);
        } catch (err) {
            console.error("Erreur Worker mail:", err);
            return corsJson({ error: `Erreur interne: ${err.message}` }, 500);
        }
    }
};