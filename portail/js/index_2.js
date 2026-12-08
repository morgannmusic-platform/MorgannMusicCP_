import { auth } from "/assets/js/firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { api } from "/assets/js/api.js";

function normalizePlanName(value) {
    return String(value || "starter").trim().toLowerCase();
}

function formatPlanLabel(value) {
    const norm = normalizePlanName(value);
    if (norm === "pro") return "Pro";
    if (["future legende", "future légende", "future-legende"].includes(norm)) return "Future Légende";
    if (["label", "white-label"].includes(norm)) return "Label";
    if (norm === "admin") return "Admin";
    return "Starter";
}

function hasDriveAccess(planName) {
    const normalized = normalizePlanName(planName);
    return ["pro", "future legende", "future légende", "future-legende", "label", "white-label", "admin"].includes(normalized);
}

function injectReplyButtonsOnDashboardNotifs(notifs) {
    const listEl = document.getElementById("notifications-list");
    if (!listEl || !Array.isArray(notifs) || notifs.length === 0) return;

    const latestFive = notifs.slice(0, 5);
    const items = Array.from(listEl.children);
    if (items.length === 0) return;

    items.forEach((itemEl, idx) => {
        if (itemEl.querySelector(".btn-notif-reply-mini")) return;

        const itemText = (itemEl.textContent || "").toLowerCase();
        const notif = latestFive.find(n => n.title && itemText.includes(String(n.title).toLowerCase())) || latestFive[idx];
        if (!notif) return;

        const canReply = Boolean(notif.canReply ?? notif.can_reply);
        const requireAttach = Boolean(notif.requireAttach ?? notif.require_attach);
        const hasReplied = Boolean(notif.replyMessage || notif.reply_message || notif.replyAttachmentUrl || notif.reply_attachment_url);

        if (canReply && !hasReplied) {
            const replyBtn = document.createElement("a");
            replyBtn.href = `notifications.html?reply=${encodeURIComponent(notif.id)}`;
            replyBtn.className = "btn-notif-reply-mini";
            replyBtn.innerHTML = `↩ Répondre${requireAttach ? " (+ fichier requis)" : ""}`;
            itemEl.appendChild(replyBtn);
        }
    });
}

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

function showSubscriptionPopup() {
    const overlay = document.getElementById("subscription-popup-overlay");
    if (!overlay) return;

    overlay.classList.add("show");
    overlay.setAttribute("aria-hidden", "false");
}

onAuthStateChanged(auth, async (user) => {
    if (!user) return;

    try {
        const [profile, artistsRes, releasesRes, notifsRes] = await Promise.all([
            api.get(`/api/users/${user.uid}`).catch(() => null),
            api.get(`/api/users/${user.uid}/artists`).catch(() => []),
            api.get(`/api/users/${user.uid}/releases`).catch(() => []),
            api.get(`/api/users/${user.uid}/notifications`).catch(() => [])
        ]);

        const userNotifs = Array.isArray(notifsRes) ? notifsRes : [];
        const notifListContainer = document.getElementById("notifications-list");
        if (notifListContainer) {
            injectReplyButtonsOnDashboardNotifs(userNotifs);
            const observer = new MutationObserver(() => {
                injectReplyButtonsOnDashboardNotifs(userNotifs);
            });
            observer.observe(notifListContainer, { childList: true });
        }

        if (profile) {
            if (!hasActiveSubscription(profile)) {
                showSubscriptionPopup();
            }

            const planName = profile.planName || profile.plan_name || "starter";
            const planBadge = document.getElementById("overview-plan-badge");
            if (planBadge) planBadge.textContent = formatPlanLabel(planName);

            const driveBtn = document.getElementById("quick-action-drive");
            if (driveBtn && hasDriveAccess(planName)) {
                driveBtn.style.display = "flex";
            }

            const isLitualBlocked = Boolean(
                profile.blockLitualAI === true ||
                profile.blockLitualAI === 1 ||
                profile.blockLitualAI === "true" ||
                profile.block_litual_ai === 1 ||
                profile.block_litual_ai === true ||
                profile.litualAiBlocked === true
            );
            const litualBtn = document.getElementById("quick-action-litual");
            if (litualBtn && isLitualBlocked) {
                litualBtn.style.display = "none";
            }
        }

        const artists = Array.isArray(artistsRes) ? artistsRes : (artistsRes?.artists || []);
        const artistsCountEl = document.getElementById("overview-artists-count");
        if (artistsCountEl) {
            artistsCountEl.textContent = `${artists.length} artiste${artists.length > 1 ? "s" : ""}`;
        }

        const releases = Array.isArray(releasesRes) ? releasesRes : (releasesRes?.releases || []);
        const liveReleases = releases.filter(r => ["direct", "livrée", "livree"].includes(String(r.status || "").toLowerCase().trim()));
        const smartlinks = releases.filter(r => r.releaseUrl && String(r.releaseUrl).trim() !== "");

        const releasesCountEl = document.getElementById("overview-releases-count");
        const liveCountEl = document.getElementById("overview-live-count");
        const linksCountEl = document.getElementById("overview-links-count");
        const linksStatusEl = document.getElementById("overview-links-status");
        const listsCountEl = document.getElementById("overview-lists-count");
        const listsSummaryEl = document.getElementById("overview-lists-summary");

        if (releasesCountEl) releasesCountEl.textContent = `${releases.length} sortie${releases.length > 1 ? "s" : ""}`;
        if (liveCountEl) liveCountEl.textContent = `${liveReleases.length} en ligne`;
        if (linksCountEl) linksCountEl.textContent = `${smartlinks.length} lien${smartlinks.length > 1 ? "s" : ""}`;
        if (linksStatusEl) {
            linksStatusEl.textContent = smartlinks.length > 0 ? `${smartlinks.length} actif${smartlinks.length > 1 ? "s" : ""}` : "Aucun lien actif";
        }
        if (listsCountEl) listsCountEl.textContent = "Listes";
        if (listsSummaryEl) listsSummaryEl.textContent = "Green & BlackList";
    } catch (err) {
        console.warn("Erreur chargement compléments accueil :", err);
    }
});
