import { auth } from "/assets/js/firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { api } from "/assets/js/api.js";

function hasActiveSubscription(profile) {
    if (!profile) return false;

    const role = String(profile.role || "").trim().toLowerCase();
    if (role === "admin") return true;

    const status = String(
        profile.subscriptionStatus ||
        profile.subscription_status ||
        ""
    ).trim().toLowerCase();

    return ["active", "actif", "trialing", "paid", "paying", "valid"].includes(status);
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

onAuthStateChanged(auth, async (user) => {
    if (!user) return;

    try {
        const profile = await api.get(`/api/users/${user.uid}`);
        if (!hasActiveSubscription(profile)) {
            overlay.classList.add("show");
            overlay.setAttribute("aria-hidden", "false");
        }
    } catch (error) {
        console.warn("Impossible de vérifier l'abonnement :", error);
    }
});
