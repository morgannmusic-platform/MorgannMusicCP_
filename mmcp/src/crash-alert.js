const BREVO_ENDPOINT = "https://api.brevo.com/v3/smtp/email";
const CRASH_TO_EMAIL = "plantage@mm-cp.uk";
const COOLDOWN_MS = 10 * 60_000;   // un même problème n'est renvoyé qu'après 10 minutes
const MIN_GAP_MS = 10 * 60_000;    // 10 minutes minimum entre deux e-mails d'alerte
const MAX_MAILS_PER_DAY = 20;      // plafond sur 24 h, toutes instances du Worker confondues
const MAX_PENDING = 50;

const rawError = console.error.bind(console);
const rawWarn = console.warn.bind(console);

const pending = new Map();   // signature -> { level, message, stack, context, count }
const lastSent = new Map();  // signature -> date du dernier envoi
let nextTry = 0;
let deploymentChecked = false;
let flushInFlight = null;

// Quotas, limites de débit et saturations : conservés dans les logs, exclus des e-mails.
const NON_URGENT_QUOTA_PATTERNS = [
    /too many requests/i,
    /rate[\s_-]?limit/i,
    /quota[\s_-]?(exceeded|reached|limit)/i,
    /(?:request|read|write|row|operation|invocation|cpu|duration|storage)s?\s+(?:limit|quota)/i,
    /exceeded\s+(?:the\s+)?(?:daily|free|account|database|worker)?\s*(?:request|read|write|query|storage)?\s*(?:limit|quota)/i,
    /d1_error.*(?:too many|quota|limit|busy)/i,
    /sqlite_busy/i,
    /nombre de (?:requ[eê]tes?|[eé]critures?|lectures?|op[eé]rations?)\s+(?:atteint|d[eé]pass[eé])/i,
    /limite\s+(?:de\s+)?(?:requ[eê]tes?|[eé]critures?|d1|r2|workers?)\s+(?:atteinte|d[eé]pass[eé]e)/i,
    /\b(?:429|1015|1027|1042)\b/
];

function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

// Aucun jeton, mot de passe ou signature ne doit partir par e-mail.
function redact(text) {
    return String(text ?? "")
        .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, "[jeton masqué]")
        .replace(/(Bearer\s+)[\w.~+/=-]+/gi, "$1[masqué]")
        .replace(/xkeysib-[\w-]+/g, "[clé masquée]")
        .replace(/([?&](?:sig|token|code|state|email|password|key)=)[^&\s"']+/gi, "$1[masqué]")
        .replace(/("?(?:access_token|refresh_token|id_token|client_secret|password|totp_?secret|iban)"?\s*[:=]\s*"?)[^",}\s]+/gi, "$1[masqué]");
}

function describe(value) {
    if (value instanceof Error) return { text: value.message, stack: value.stack || "" };
    if (typeof value === "string") return { text: value, stack: "" };
    try {
        return { text: JSON.stringify(value), stack: "" };
    } catch {
        return { text: String(value), stack: "" };
    }
}

function isAbortOrDisconnect(err) {
    const msg = String(err?.message || err || "").toLowerCase();
    return err?.name === "AbortError" ||
        err?.name === "TimeoutError" ||
        msg.includes("abort") ||
        msg.includes("client disconnected") ||
        msg.includes("request has since ended");
}

function isNonUrgentQuotaError(text, status = 0) {
    if (status === 429) return true;
    const hay = String(text ?? "");
    return NON_URGENT_QUOTA_PATTERNS.some((re) => re.test(hay));
}

function record(level, message, { stack = "", context = "", signature, status = 0 } = {}) {
    const safeMessage = redact(message).slice(0, 2000);
    const safeContext = redact(context);
    if (isNonUrgentQuotaError(`${safeMessage} ${safeContext}`, status)) return;

    const key = signature || `${level}:${safeMessage.replace(/\d+/g, "#").slice(0, 200)}`;
    const existing = pending.get(key);
    if (existing) {
        existing.count++;
        return;
    }
    if (pending.size >= MAX_PENDING) pending.delete(pending.keys().next().value);
    pending.set(key, { level, message: safeMessage, stack: redact(stack).slice(0, 3000), context: safeContext, count: 1 });
}

function capture(level, args) {
    const parts = args.map(describe);
    record(level, parts.map(p => p.text).join(" "), { stack: parts.find(p => p.stack)?.stack || "" });
}

// Seuls les console.error urgents deviennent des alertes e-mail (sans boucle sur l'alerte elle-même).
let inAlertCapture = false;
console.error = (...args) => {
    rawError(...args);
    if (!inAlertCapture) {
        inAlertCapture = true;
        try { capture("ERREUR", args); } finally { inAlertCapture = false; }
    }
};
console.warn = (...args) => {
    rawWarn(...args);
};

async function sendMail(env, subject, bodyHtml) {
    if (!env?.BREVO_API_KEY) {
        rawError("Clé BREVO_API_KEY non disponible dans le Worker.");
        return false;
    }
    try {
        const res = await fetch(BREVO_ENDPOINT, {
            method: "POST",
            signal: AbortSignal.timeout(10_000),
            headers: { "accept": "application/json", "api-key": env.BREVO_API_KEY, "content-type": "application/json" },
            body: JSON.stringify({
                sender: { name: env.SENDER_NAME || "Morgann Music CP", email: env.SENDER_EMAIL || "notifications@mm-cp.uk" },
                to: [{ email: CRASH_TO_EMAIL, name: "Plantage MMCP" }],
                subject: subject.slice(0, 180),
                htmlContent: `<!DOCTYPE html><html lang="fr"><body style="font-family:Arial,sans-serif;background:#141418;color:#f4f4f6;padding:24px;">${bodyHtml}</body></html>`
            })
        });
        if (!res.ok) {
            rawError(`Erreur HTTP Brevo alerte (${res.status}):`, await res.text().catch(() => ""));
            return false;
        }
        return true;
    } catch (err) {
        rawError("Envoi de l'alerte impossible :", err);
        return false;
    }
}

// Le plafond est tenu dans D1 : la mémoire du Worker n'est pas partagée entre ses instances.
async function reserveMailSlot(env, now) {
    if (!env.DB) return true;
    try {
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS worker_alert_log (sent_at INTEGER NOT NULL)").run();
        await env.DB.prepare("DELETE FROM worker_alert_log WHERE sent_at <= ?").bind(now - 86400_000).run();
        const result = await env.DB.prepare(
            "INSERT INTO worker_alert_log (sent_at) SELECT ?1 WHERE NOT EXISTS (SELECT 1 FROM worker_alert_log WHERE sent_at > ?2) AND (SELECT COUNT(*) FROM worker_alert_log) < ?3"
        ).bind(now, now - MIN_GAP_MS, MAX_MAILS_PER_DAY).run();
        return Boolean(result.meta?.changes);
    } catch (err) {
        rawError("Limite d'alertes D1 indisponible :", err);
        nextTry = now + 3600_000;
        return true;
    }
}

async function flush(env) {
    if (flushInFlight) return flushInFlight;
    flushInFlight = (async () => {
        try {
            const now = Date.now();
            if (now < nextTry) return;

            const ready = [...pending].filter(([key, item]) => {
                if (isNonUrgentQuotaError(`${item.message} ${item.context}`)) {
                    pending.delete(key);
                    return false;
                }
                return now - (lastSent.get(key) || 0) >= COOLDOWN_MS;
            });
            if (!ready.length) return;

            nextTry = now + 60_000;
            if (!(await reserveMailSlot(env, now))) return;

            for (const [key] of ready) {
                pending.delete(key);
                lastSent.set(key, now);
            }
            if (lastSent.size > 500) lastSent.clear();

            const blocks = ready.map(([, item]) => `
                <div style="background:#1e1e26;border:1px solid #383846;border-radius:10px;padding:14px;margin-bottom:12px;">
                  <p style="margin:0 0 6px;color:#ff6b8b;"><strong>${escapeHtml(item.level)}</strong> × ${item.count}</p>
                  <p style="margin:0 0 6px;">${escapeHtml(item.context)}</p>
                  <pre style="white-space:pre-wrap;color:#ffd1dc;">${escapeHtml(item.message)}</pre>
                  ${item.stack ? `<pre style="white-space:pre-wrap;font-size:12px;">${escapeHtml(item.stack)}</pre>` : ""}
                </div>`).join("");

            const first = ready[0][1];
            await sendMail(
                env,
                `[WORKER] ${first.level} : ${first.message.slice(0, 90)}${ready.length > 1 ? ` (+${ready.length - 1})` : ""}`,
                `<p>${new Date(now).toISOString()}</p>${blocks}`
            );
        } finally {
            flushInFlight = null;
        }
    })();
    return flushInFlight;
}

// Un e-mail à la première requête qui suit chaque nouveau déploiement.
async function checkDeployment(env) {
    const version = env.CF_VERSION_METADATA;
    if (!version?.id || !env.DB) {
        rawWarn("Alerte de déploiement inactive : binding CF_VERSION_METADATA ou DB manquant.");
        return;
    }
    try {
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS worker_deploy (id INTEGER PRIMARY KEY, version_id TEXT NOT NULL)").run();
        const result = await env.DB.prepare(
            "INSERT INTO worker_deploy (id, version_id) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET version_id = excluded.version_id WHERE version_id != excluded.version_id"
        ).bind(version.id).run();
        if (!result.meta?.changes) return;

        await sendMail(
            env,
            "[WORKER] Nouveau déploiement",
            `<h2>Worker déployé</h2><p>Version : ${escapeHtml(version.id)}</p><p>Étiquette : ${escapeHtml(version.tag || "aucune")}</p><p>Créée le : ${escapeHtml(version.timestamp || "inconnu")}</p>`
        );
    } catch (err) {
        rawError("Vérification du déploiement impossible :", err);
    }
}

// Signale les réponses 5xx (hors 429), même sans console.error. Les 4xx seulement si ALERT_4XX = "1".
async function recordResponse(request, response, env) {
    const status = response.status;
    if (status < 400 || status === 429) return;
    if (status < 500 && String(env.ALERT_4XX || "0") !== "1") return;

    let detail = "";
    try {
        if ((response.headers.get("Content-Type") || "").includes("json")) {
            detail = (await response.clone().text()).slice(0, 500);
        }
    } catch { }

    const signature = `HTTP:${status}:${detail}`;
    record(`HTTP ${status}`, detail || response.statusText || "Réponse en erreur", {
        context: `${request.method} ${request.url} (CF-Ray : ${request.headers.get("cf-ray") || "N/A"})`,
        signature,
        status
    });
}

// Enveloppe le Worker : exceptions, réponses en erreur, tâches de fond et déploiements.
export function withAlerts(worker) {
    const run = async (label, env, ctx, handler) => {
        const tasks = [];
        const trackedCtx = {
            waitUntil(promise) {
                const task = Promise.resolve(promise)
                    .catch(err => {
                        if (!isAbortOrDisconnect(err)) {
                            rawError(`Tâche de fond en échec (${label}) :`, err);
                        }
                    });
                tasks.push(task);
                try { ctx?.waitUntil?.(task); } catch { }
            },
            passThroughOnException: () => ctx?.passThroughOnException?.()
        };

        if (!deploymentChecked) {
            deploymentChecked = true;
            trackedCtx.waitUntil(checkDeployment(env));
        }

        try {
            return await handler(trackedCtx);
        } finally {
            const flushLater = (async () => {
                await Promise.allSettled(tasks);
                await flush(env).catch(err => rawError("Flush alertes échoué :", err));
            })();
            try { ctx?.waitUntil?.(flushLater); } catch { }
        }
    };

    const wrapped = {
        fetch(request, env, ctx) {
            return run(`${request.method} ${new URL(request.url).pathname}`, env, ctx, async (trackedCtx) => {
                let response;
                try {
                    response = await worker.fetch(request, env, trackedCtx);
                } catch (err) {
                    if (isAbortOrDisconnect(err)) {
                        return new Response(null, { status: 499 });
                    }
                    rawError(`Plantage non intercepté sur ${request.method} ${request.url} :`, err);
                    record("ERREUR", `Plantage non intercepté sur ${request.url} : ${describe(err).text}`, {
                        stack: describe(err).stack,
                        context: `${request.method} ${request.url}`
                    });
                    response = new Response(JSON.stringify({ error: "Erreur interne" }), {
                        status: 500,
                        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }
                    });
                }
                await recordResponse(request, response, env);
                return response;
            });
        }
    };

    for (const name of ["scheduled", "queue", "email"]) {
        if (!worker[name]) continue;
        wrapped[name] = (event, env, ctx) => run(name, env, ctx, async (trackedCtx) => {
            try {
                return await worker[name](event, env, trackedCtx);
            } catch (err) {
                rawError(`Plantage dans ${name} :`, err);
                throw err;
            }
        });
    }

    return wrapped;
}
