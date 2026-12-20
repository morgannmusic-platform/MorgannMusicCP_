import { auth } from "/assets/js/firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { api } from "/assets/js/api.js";

// Statuts Stripe/D1 qui donnent accès au portail
const ACTIVE_STATUSES = ["active", "actif", "trialing", "paid", "paying", "valid"];

// Valeurs de plan considérées comme « pas d'abonnement »
const NO_PLAN_VALUES = ["", "gratuit", "free", "none", "null", "undefined"];

// Pages où le popup ne doit jamais s'afficher
const EXCLUDED_PATHS = ["/tarifs.html", "/success.html", "/cancel.html", "/login.html"];

function normalize(value) {
    return String(value ?? "").trim().toLowerCase();
}

/**
 * Renvoie { hasAccess, reason, role, status, plan }.
 * hasAccess = true uniquement si : admin, OU (statut actif ET plan réel).
 */
function evaluateSubscription(profile) {
    const role = normalize(profile.role);
    const status = normalize(profile.subscriptionStatus ?? profile.subscription_status);
    const plan = normalize(profile.planName ?? profile.plan_name);

    const base = { role, status, plan };

    if (role === "admin") {
        return { ...base, hasAccess: true, reason: "admin" };
    }
    if (!ACTIVE_STATUSES.includes(status)) {
        return { ...base, hasAccess: false, reason: status ? `statut non actif (${status})` : "aucun statut d'abonnement" };
    }
    if (NO_PLAN_VALUES.includes(plan)) {
        return { ...base, hasAccess: false, reason: "statut actif mais aucun plan associé" };
    }
    return { ...base, hasAccess: true, reason: "abonnement actif" };
}

function isExcludedPage() {
    const path = window.location.pathname.toLowerCase();
    return EXCLUDED_PATHS.some((p) => path === p || path.endsWith(p));
}

function isForced() {
    return new URLSearchParams(window.location.search).get("subpopup") === "force";
}

function ensureStyles() {
    if (document.getElementById("subscription-popup-styles")) return;

    const styles = document.createElement("style");
    styles.id = "subscription-popup-styles";
    styles.textContent = `
        .popup-overlay.subscription-popup {
            position: fixed;
            inset: 0;
            z-index: 10000;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 20px;
            background: rgba(0, 0, 0, 0.5);
            backdrop-filter: blur(8px);
            opacity: 0;
            pointer-events: none;
            transition: opacity 0.3s ease;
            box-sizing: border-box;
        }
        .popup-overlay.subscription-popup.show {
            opacity: 1;
            pointer-events: auto;
        }
        .subscription-popup .popup-content {
            max-width: 400px;
            width: 90%;
            padding: 30px;
            border-radius: 34px;
            background: #fff;
            box-shadow: 0 10px 30px rgba(0, 0, 0, 0.25);
            text-align: center;
            box-sizing: border-box;
        }
        .subscription-popup .popup-content h2,
        .subscription-popup .popup-content p { color: #1f2937; }
        .subscription-popup .btn-popup {
            display: inline-block;
            margin-top: 12px;
            padding: 12px 24px;
            border-radius: 40px;
            background: #FC8FB0;
            color: #fff;
            font-weight: 600;
            text-decoration: none;
        }
    `;
    document.head.appendChild(styles);
}

function ensurePopup() {
    ensureStyles();

    let overlay = document.getElementById("subscription-popup-overlay");
    if (!overlay) {
        overlay = document.createElement("div");
        overlay.id = "subscription-popup-overlay";
        overlay.className = "popup-overlay subscription-popup";
        overlay.setAttribute("aria-hidden", "true");
        overlay.innerHTML = `
            <div class="popup-content" role="dialog" aria-modal="true" aria-labelledby="subscription-popup-title">
                <h2 id="subscription-popup-title">Aucun abonnement actif</h2>
                <p>Vous ne disposez pas actuellement d'un abonnement actif. Choisissez une formule pour accéder pleinement au portail.</p>
                <a href="/tarifs.html" class="btn-popup">Voir les tarifs</a>
            </div>
        `;
        document.body.appendChild(overlay);
    }

    return overlay;
}

const overlay = ensurePopup();

function showPopup() {
    overlay.classList.add("show");
    overlay.setAttribute("aria-hidden", "false");
}

function hidePopup() {
    overlay.classList.remove("show");
    overlay.setAttribute("aria-hidden", "true");
}

onAuthStateChanged(auth, async (user) => {
    if (!user) {
        hidePopup();
        return;
    }

    if (isForced()) {
        console.info("[subscription-popup] affichage forcé (?subpopup=force)");
        showPopup();
        return;
    }

    if (isExcludedPage()) {
        hidePopup();
        return;
    }

    try {
        const profile = await api.get(`/api/users/${user.uid}`);

        if (!profile || profile.error) {
            console.warn("[subscription-popup] profil illisible, vérification impossible :", profile?.error || "réponse vide");
            return;
        }

        const result = evaluateSubscription(profile);
        console.info(
            `[subscription-popup] ${result.hasAccess ? "accès OK" : "popup affiché"} — ${result.reason}`,
            { role: result.role, status: result.status, plan: result.plan }
        );

        if (result.hasAccess) {
            hidePopup();
        } else {
            showPopup();
        }
    } catch (error) {
        console.warn("[subscription-popup] impossible de vérifier l'abonnement :", error);
    }
});