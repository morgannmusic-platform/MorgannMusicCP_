(() => {
    const TRACK_ENDPOINT = "https://api.worker.mm-cp.uk/api/stats";
    const CONSENT_KEY = "mm_analytics_consent_v2";
    const GITHUB_URL = "https://github.com/MorgannMusic";
    const PRIVACY_URL = "/politique-confidentialite.html";
    const CLARITY_ID = "zy3al1pjx8";
    const CONSENT_TTL_MS = 180 * 24 * 60 * 60 * 1000; // 6 mois

    function getConsent() {
        try {
            const raw = localStorage.getItem(CONSENT_KEY);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== "object") return null;
            if (parsed.expiresAt && Date.now() > parsed.expiresAt) {
                localStorage.removeItem(CONSENT_KEY);
                return null;
            }
            return {
                internal: Boolean(parsed.internal),
                clarity: Boolean(parsed.clarity)
            };
        } catch {
            return null;
        }
    }

    function setConsent(internal, clarity) {
        try {
            localStorage.setItem(
                CONSENT_KEY,
                JSON.stringify({
                    internal: Boolean(internal),
                    clarity: Boolean(clarity),
                    expiresAt: Date.now() + CONSENT_TTL_MS
                })
            );
        } catch { }
    }

    let clarityLoaded = false;
    function loadClarity() {
        if (clarityLoaded) return;
        clarityLoaded = true;
        (function (c, l, a, r, i, t, y) {
            c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); };
            t = l.createElement(r);
            t.async = 1;
            t.src = "https://www.clarity.ms/tag/" + i;
            y = l.getElementsByTagName(r)[0];
            y.parentNode.insertBefore(t, y);
        })(window, document, "clarity", "script", CLARITY_ID);
    }

    async function detectExactDevice() {
        const ua = navigator.userAgent || "";
        let model = "";
        let os = "";

        if (navigator.userAgentData && typeof navigator.userAgentData.getHighEntropyValues === "function") {
            try {
                const hints = await navigator.userAgentData.getHighEntropyValues([
                    "model",
                    "platform",
                    "platformVersion",
                    "architecture"
                ]);
                if (hints.model) model = hints.model.trim();
                if (hints.platform) {
                    const majorVer = hints.platformVersion ? String(hints.platformVersion).split(".")[0] : "";
                    os = majorVer ? `${hints.platform} ${majorVer}` : hints.platform;
                }
            } catch { }
        }

        if (!model) {
            if (/iPhone/.test(ua)) {
                const w = Math.min(window.screen.width, window.screen.height);
                const h = Math.max(window.screen.width, window.screen.height);
                const dpr = window.devicePixelRatio || 1;
                const key = `${w}x${h}@${dpr}`;
                const iphoneMap = {
                    "375x667@2": "iPhone SE / 8",
                    "414x736@3": "iPhone 8 Plus",
                    "375x812@3": "iPhone X / XS / 11 Pro / 12 mini / 13 mini",
                    "414x896@2": "iPhone XR / 11",
                    "414x896@3": "iPhone XS Max / 11 Pro Max",
                    "390x844@3": "iPhone 12 / 12 Pro / 13 / 13 Pro / 14",
                    "428x926@3": "iPhone 12 Pro Max / 13 Pro Max / 14 Plus",
                    "393x852@3": "iPhone 14 Pro / 15 / 15 Pro / 16",
                    "430x932@3": "iPhone 14 Pro Max / 15 Plus / 15 Pro Max / 16 Plus",
                    "402x874@3": "iPhone 16 Pro",
                    "440x956@3": "iPhone 16 Pro Max"
                };
                model = iphoneMap[key] || "Apple iPhone";
            } else if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) {
                model = "Apple iPad";
            } else if (/Macintosh|Mac OS X/.test(ua)) {
                model = "Apple Mac";
            } else if (/Android/.test(ua)) {
                const androidMatch = ua.match(/Android\s[\d.]+;\s([^;)]+?)(?:\sBuild\/|\))/i);
                model = androidMatch && androidMatch[1] ? androidMatch[1].trim() : "Appareil Android";
            } else if (/Windows NT 10\.0/.test(ua)) {
                model = "PC Windows 10/11";
            } else if (/Windows/.test(ua)) {
                model = "PC Windows";
            } else if (/CrOS/.test(ua)) {
                model = "Chromebook";
            } else if (/Linux/.test(ua)) {
                model = "PC Linux";
            } else {
                model = "Navigateur Web";
            }
        }

        const browser = /Edg\//.test(ua) ? "Edge"
            : /OPR\/|Opera/.test(ua) ? "Opera"
                : /Chrome\//.test(ua) ? "Chrome"
                    : /Safari\//.test(ua) && !/Chrome\//.test(ua) ? "Safari"
                        : /Firefox\//.test(ua) ? "Firefox"
                            : "";

        const parts = [model, os, browser].filter(Boolean);
        return parts.join(" · ").slice(0, 120);
    }

    function injectConsentStyles() {
        if (document.getElementById("mm-analytics-consent-style")) return;
        const style = document.createElement("style");
        style.id = "mm-analytics-consent-style";
        style.textContent = `
            .mm-consent-banner {
                --mm-bg: #eaffc6;
                --mm-rose: #FC8FB0;
                --mm-text-sec: #c76785;
                --mm-border: rgba(252, 143, 176, 0.28);
                --mm-c1: #f4fae1;
                --mm-c2: #e2f2c3;
                --mm-c3: #d7ebac;
                position: fixed;
                bottom: 20px;
                right: 20px;
                left: 20px;
                max-width: 540px;
                margin-left: auto;
                z-index: 99999;
                background: linear-gradient(145deg, var(--mm-c1), var(--mm-c3));
                border: 1px solid var(--mm-border);
                border-radius: 32px;
                padding: 1.5rem 1.6rem;
                box-shadow: 0 20px 50px rgba(0, 0, 0, 0.14);
                font-family: 'Poppins', -apple-system, BlinkMacSystemFont, sans-serif;
                color: var(--mm-rose);
                animation: mmSlideUp 0.35s cubic-bezier(0.16, 1, 0.3, 1);
            }
            @media (prefers-color-scheme: dark) {
                .mm-consent-banner {
                    --mm-bg: #52303c;
                    --mm-rose: #FC8FB0;
                    --mm-text-sec: #fbb4cb;
                    --mm-border: rgba(252, 143, 176, 0.3);
                    --mm-c1: #6a4c57;
                    --mm-c2: #4d5942;
                    --mm-c3: #3f4a34;
                    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
                }
            }
            @keyframes mmSlideUp {
                from { opacity: 0; transform: translateY(24px); }
                to { opacity: 1; transform: translateY(0); }
            }
            .mm-consent-pill {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                border-radius: 999px;
                border: 1px solid var(--mm-border);
                background: var(--mm-c2);
                padding: 0.3rem 0.85rem;
                font-size: 0.75rem;
                font-weight: 700;
                color: var(--mm-text-sec);
                margin-bottom: 0.7rem;
            }
            .mm-consent-title {
                font-size: 1.15rem;
                font-weight: 700;
                color: var(--mm-rose);
                margin: 0 0 0.45rem 0;
                line-height: 1.25;
            }
            .mm-consent-desc {
                font-size: 0.85rem;
                line-height: 1.55;
                color: var(--mm-text-sec);
                margin: 0 0 0.7rem 0;
            }
            .mm-consent-desc strong {
                color: var(--mm-rose);
                font-weight: 700;
            }
            .mm-consent-links {
                display: flex;
                flex-wrap: wrap;
                gap: 0.9rem;
                margin-bottom: 1rem;
            }
            .mm-consent-link {
                font-size: 0.78rem;
                font-weight: 600;
                color: var(--mm-rose);
                text-decoration: underline;
            }
            .mm-consent-options {
                background: var(--mm-c2);
                border: 1px solid var(--mm-border);
                border-radius: 22px;
                padding: 0.85rem 1rem;
                margin-bottom: 1rem;
                display: flex;
                flex-direction: column;
                gap: 0.75rem;
            }
            .mm-consent-option-row {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 12px;
                font-size: 0.82rem;
                font-weight: 600;
                color: var(--mm-text-sec);
            }
            .mm-consent-option-row small {
                display: block;
                font-size: 0.73rem;
                font-weight: 400;
                opacity: 0.92;
                line-height: 1.35;
                margin-top: 2px;
            }
            .mm-consent-switch {
                accent-color: #FC8FB0;
                width: 18px;
                height: 18px;
                cursor: pointer;
                flex-shrink: 0;
            }
            .mm-consent-actions {
                display: flex;
                flex-wrap: wrap;
                gap: 0.55rem;
                align-items: center;
            }
            .mm-btn-accept {
                flex: 1;
                min-width: 120px;
                padding: 0.75rem 1rem;
                background-color: var(--mm-rose);
                color: var(--mm-bg);
                border: 1px solid rgba(255, 255, 255, 0.35);
                border-radius: 999px;
                font-weight: 700;
                font-size: 0.84rem;
                cursor: pointer;
                transition: transform 0.2s ease, box-shadow 0.2s ease;
            }
            .mm-btn-accept:hover {
                transform: translateY(-2px);
                box-shadow: 0 8px 20px rgba(252, 143, 176, 0.35);
            }
            .mm-btn-secondary {
                flex: 1;
                min-width: 120px;
                padding: 0.75rem 1rem;
                background: var(--mm-c2);
                color: var(--mm-rose);
                border: 1px solid var(--mm-border);
                border-radius: 999px;
                font-weight: 600;
                font-size: 0.82rem;
                cursor: pointer;
                transition: transform 0.2s ease, background 0.2s ease;
            }
            .mm-btn-secondary:hover {
                transform: translateY(-2px);
                background: var(--mm-c1);
            }
            .mm-btn-refuse {
                flex: 1;
                min-width: 120px;
                padding: 0.75rem 1rem;
                background: transparent;
                color: var(--mm-text-sec);
                border: 1px solid var(--mm-border);
                border-radius: 999px;
                font-weight: 600;
                font-size: 0.84rem;
                cursor: pointer;
                transition: background 0.2s ease;
            }
            .mm-btn-refuse:hover {
                background: rgba(252, 143, 176, 0.12);
            }
            .mm-consent-reopen {
                position: fixed;
                bottom: 14px;
                left: 14px;
                z-index: 99990;
                background: rgba(244, 250, 225, 0.88);
                color: #c76785;
                border: 1px solid rgba(252, 143, 176, 0.3);
                border-radius: 999px;
                padding: 0.38rem 0.85rem;
                font-size: 0.73rem;
                font-weight: 600;
                cursor: pointer;
                backdrop-filter: blur(12px);
                font-family: 'Poppins', sans-serif;
            }
            @media (prefers-color-scheme: dark) {
                .mm-consent-reopen {
                    background: rgba(106, 76, 87, 0.88);
                    color: #fbb4cb;
                }
            }
        `;
        document.head.appendChild(style);
    }

    function applyConsent(consent) {
        if (consent.internal) startTracking();
        if (consent.clarity) loadClarity();
    }

    function showConsentPopup() {
        injectConsentStyles();
        const existing = document.getElementById("mm-consent-banner");
        if (existing) existing.remove();

        const current = getConsent() || { internal: false, clarity: false };

        const banner = document.createElement("aside");
        banner.id = "mm-consent-banner";
        banner.className = "mm-consent-banner";
        banner.setAttribute("role", "dialog");
        banner.setAttribute("aria-label", "Préférences de confidentialité");

        banner.innerHTML = `
            <div class="mm-consent-pill">🔒 Confidentialité & Transparence</div>
            <h3 class="mm-consent-title">Vos choix pour améliorer Morgann Music CP</h3>
            <p class="mm-consent-desc">
                Nous utilisons nos propres <strong>statistiques internes anonymes</strong> (sans revente ni pub) et, si vous l'acceptez, <strong>Microsoft Clarity</strong> pour comprendre comment le site est utilisé. Votre choix est conservé 6 mois.
            </p>
            <div class="mm-consent-links">
                <a class="mm-consent-link" href="${GITHUB_URL}" target="_blank" rel="noopener noreferrer">
                    Code source sur GitHub ↗
                </a>
                <a class="mm-consent-link" href="${PRIVACY_URL}">
                    Politique de confidentialité
                </a>
            </div>
            <div id="mm-consent-menu" class="mm-consent-options" style="display:none;">
                <div class="mm-consent-option-row">
                    <div>
                        Fonctionnement essentiel
                        <small>Indispensable à la navigation et à la sécurité du site</small>
                    </div>
                    <input type="checkbox" class="mm-consent-switch" checked disabled>
                </div>
                <div class="mm-consent-option-row">
                    <div>
                        Statistiques internes anonymes (recommandé)
                        <small>100 % maison, zéro revente, zéro pub : pages vues, modèle d'appareil et ville approx.</small>
                    </div>
                    <input type="checkbox" id="mm-opt-internal" class="mm-consent-switch" ${current.internal ? "checked" : ""}>
                </div>
                <div class="mm-consent-option-row">
                    <div>
                        Microsoft Clarity (externe)
                        <small>Cartes de chaleur et enregistrement de sessions anonymisés par Microsoft</small>
                    </div>
                    <input type="checkbox" id="mm-opt-clarity" class="mm-consent-switch" ${current.clarity ? "checked" : ""}>
                </div>
                <div class="mm-consent-actions" style="margin-top:4px;">
                    <button type="button" id="mm-btn-save-choices" class="mm-btn-accept">Enregistrer mes choix</button>
                    <button type="button" id="mm-btn-refuse-menu" class="mm-btn-refuse">Tout refuser</button>
                </div>
            </div>
            <div id="mm-consent-main-actions" class="mm-consent-actions">
                <button type="button" id="mm-btn-accept-all" class="mm-btn-accept">Tout accepter</button>
                <button type="button" id="mm-btn-refuse-all" class="mm-btn-refuse">Tout refuser</button>
                <button type="button" id="mm-btn-customize" class="mm-btn-secondary">Personnaliser</button>
            </div>
        `;

        document.body.appendChild(banner);

        const menu = banner.querySelector("#mm-consent-menu");
        const mainActions = banner.querySelector("#mm-consent-main-actions");

        const finish = (internal, clarity) => {
            setConsent(internal, clarity);
            banner.remove();
            renderReopenButton();
            applyConsent({ internal, clarity });
        };

        banner.querySelector("#mm-btn-accept-all").addEventListener("click", () => finish(true, true));
        banner.querySelector("#mm-btn-refuse-all").addEventListener("click", () => finish(false, false));
        banner.querySelector("#mm-btn-refuse-menu").addEventListener("click", () => finish(false, false));

        banner.querySelector("#mm-btn-customize").addEventListener("click", () => {
            menu.style.display = "flex";
            mainActions.style.display = "none";
        });

        banner.querySelector("#mm-btn-save-choices").addEventListener("click", () => {
            const internal = banner.querySelector("#mm-opt-internal").checked;
            const clarity = banner.querySelector("#mm-opt-clarity").checked;
            finish(internal, clarity);
        });
    }

    function renderReopenButton() {
        if (document.getElementById("mm-consent-reopen")) return;
        injectConsentStyles();
        const btn = document.createElement("button");
        btn.id = "mm-consent-reopen";
        btn.type = "button";
        btn.className = "mm-consent-reopen";
        btn.textContent = "Confidentialité";
        btn.addEventListener("click", showConsentPopup);
        document.body.appendChild(btn);
    }

    let trackingStarted = false;

    async function startTracking() {
        if (trackingStarted) return;
        trackingStarted = true;

        let sessionId = sessionStorage.getItem("mm_sid");
        if (!sessionId) {
            sessionId = typeof crypto.randomUUID === "function"
                ? crypto.randomUUID()
                : `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
            sessionStorage.setItem("mm_sid", sessionId);
        }

        const pagePath = window.location.pathname || "/";
        const lastPage = sessionStorage.getItem("mm_last_page");
        const navEntry = performance.getEntriesByType && performance.getEntriesByType("navigation")[0];
        const isReload = (navEntry && navEntry.type === "reload") || (lastPage === pagePath);

        let stepOrder = Number(sessionStorage.getItem("mm_step") || 0);
        if (!isReload || stepOrder === 0) {
            stepOrder += 1;
            sessionStorage.setItem("mm_step", String(stepOrder));
        }
        sessionStorage.setItem("mm_last_page", pagePath);

        const deviceModel = await detectExactDevice();
        const startTime = Date.now();
        let finalSent = false;

        function dispatchPayload(durationSeconds, isFinal) {
            const payload = JSON.stringify({
                sessionId,
                pagePath,
                stepOrder,
                durationSeconds,
                deviceModel,
                isReload: Boolean(isReload && isFinal === false),
                updateOnly: Boolean(isReload)
            });

            if (isFinal && navigator.sendBeacon) {
                const blob = new Blob([payload], { type: "text/plain;charset=UTF-8" });
                if (navigator.sendBeacon(TRACK_ENDPOINT, blob)) {
                    return;
                }
            }

            fetch(TRACK_ENDPOINT, {
                method: "POST",
                headers: { "Content-Type": "text/plain;charset=UTF-8" },
                body: payload,
                credentials: "omit",
                keepalive: true
            }).catch(() => { });
        }

        if (!isReload) {
            dispatchPayload(0, false);
        }

        function sendFinalMetrics() {
            if (finalSent) return;
            finalSent = true;
            const durationSeconds = Math.max(1, Math.round((Date.now() - startTime) / 1000));
            dispatchPayload(durationSeconds, true);
        }

        document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "hidden") {
                sendFinalMetrics();
            }
        });

        window.addEventListener("pagehide", sendFinalMetrics);
    }

    function init() {
        const consent = getConsent();
        if (consent) {
            renderReopenButton();
            applyConsent(consent);
        } else {
            showConsentPopup();
        }
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();