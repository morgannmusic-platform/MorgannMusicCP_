const BREVO_ENDPOINT = "https://api.brevo.com/v3/smtp/email";
const CRASH_TO_EMAIL = "plantage@mm-cp.uk";
const COOLDOWN_MS = 60_000;

const lastAlertByKey = new Map();

function escapeHtml(value) {
    if (value === null || value === undefined) return "";
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function formatError(err) {
    if (!err) return { message: "Unknown error", stack: "" };
    if (typeof err === "string") return { message: err, stack: "" };
    return {
        message: err.message || String(err),
        stack: err.stack || ""
    };
}

function buildCrashHtml({ source, dateIso, method, url, rayId, message, stack }) {
    return `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8"><title>Plantage Worker</title></head>
<body style="font-family: Arial, sans-serif; background: #141418; color: #f4f4f6; padding: 24px;">
  <div style="max-width: 680px; margin: 0 auto; background: #1e1e26; border: 1px solid #383846; border-radius: 14px; padding: 20px;">
    <h2 style="margin: 0 0 12px 0; color: #ff6b8b;">Plantage Worker (${escapeHtml(source)})</h2>
    <p style="margin: 4px 0;"><strong>Date :</strong> ${escapeHtml(dateIso)}</p>
    <p style="margin: 4px 0;"><strong>Méthode :</strong> ${escapeHtml(method)}</p>
    <p style="margin: 4px 0;"><strong>URL :</strong> ${escapeHtml(url)}</p>
    <p style="margin: 4px 0;"><strong>CF-Ray :</strong> ${escapeHtml(rayId)}</p>
    <p style="margin: 12px 0 6px 0;"><strong>Erreur :</strong></p>
    <pre style="background: #121216; padding: 12px; border-radius: 8px; overflow-x: auto; color: #ffd1dc;">${escapeHtml(message)}</pre>
    ${stack ? `<p style="margin: 12px 0 6px 0;"><strong>Stack :</strong></p><pre style="background: #121216; padding: 12px; border-radius: 8px; overflow-x: auto; font-size: 12px;">${escapeHtml(stack)}</pre>` : ""}
  </div>
</body>
</html>`;
}

export async function notifyWorkerCrash(err, { request, env, ctx, source = "fetch" } = {}) {
    const apiKey = env?.BREVO_API_KEY;
    if (!apiKey) {
        console.error("Clé BREVO_API_KEY non disponible dans le Worker.");
        return false;
    }

    const { message, stack } = formatError(err);
    const url = request ? request.url : "N/A";
    const method = request ? request.method : source;
    const dedupeKey = `${method}:${url}:${message}`;
    const now = Date.now();

    const previous = lastAlertByKey.get(dedupeKey) || 0;
    if (now - previous < COOLDOWN_MS) return false;
    lastAlertByKey.set(dedupeKey, now);

    const senderEmail = env?.SENDER_EMAIL || "notifications@mm-cp.uk";
    const senderName = env?.SENDER_NAME || "Morgann Music CP";
    const replyToEmail = env?.SUPPORT_EMAIL || "support@mm-cp.uk";
    const rayId = request?.headers?.get("cf-ray") || "N/A";
    const dateIso = new Date().toISOString();

    const htmlContent = buildCrashHtml({
        source,
        dateIso,
        method,
        url,
        rayId,
        message,
        stack
    });

    const sendPromise = (async () => {
        try {
            const res = await fetch(BREVO_ENDPOINT, {
                method: "POST",
                headers: {
                    "accept": "application/json",
                    "api-key": apiKey,
                    "content-type": "application/json"
                },
                body: JSON.stringify({
                    sender: { name: senderName, email: senderEmail },
                    replyTo: { email: replyToEmail, name: "Support Morgann Music CP" },
                    to: [{ email: CRASH_TO_EMAIL, name: "Plantage MMCP" }],
                    subject: `[CRASH] ${method} ${message.slice(0, 80)}`,
                    htmlContent,
                    trackingSettings: { clickTracking: false }
                })
            });

            if (!res.ok) {
                const errBody = await res.text();
                console.error(`Erreur HTTP Brevo crash (${res.status}):`, errBody);
                return false;
            }
            return true;
        } catch (sendErr) {
            console.error("Erreur d'exécution de la requête Brevo crash :", sendErr);
            return false;
        }
    })();

    if (ctx && typeof ctx.waitUntil === "function") {
        ctx.waitUntil(sendPromise);
        return true;
    }
    return await sendPromise;
}