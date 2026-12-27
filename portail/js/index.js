import { auth } from "/assets/js/firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { api } from "/assets/js/api.js";

const DEFAULT_COVER = "/assets/img/icons/brouillon.png";
const DEFAULT_AVATAR = "/assets/img/icons/pdp-compte.png";
const FIRSTNAME_CACHE_KEY = "mmcp_user_firstname";
const DASHBOARD_CACHE_KEY = "mmcp_dashboard_text_cache";

let chartInstance = null;
let searchInitialized = false;

function getDashboardCache() {
    try {
        return JSON.parse(localStorage.getItem(DASHBOARD_CACHE_KEY)) || {};
    } catch {
        return {};
    }
}

function updateDashboardCache(partialData) {
    try {
        const current = getDashboardCache();
        localStorage.setItem(DASHBOARD_CACHE_KEY, JSON.stringify({ ...current, ...partialData }));
    } catch (e) {
        console.warn("Impossible de sauvegarder le cache :", e);
    }
}

function getCoverUrl(release) {
    let rawCover = release.coverUrl || release.cover || release.cover_url || release.pochetteUrl;
    if (!rawCover && release.data) {
        rawCover = release.data.coverUrl || release.data.cover || release.data.cover_url || release.data.pochetteUrl;
    }
    if (!rawCover) return DEFAULT_COVER;

    try {
        if (typeof api.fileUrl === "function") {
            return api.fileUrl(rawCover);
        }
    } catch (e) {
        console.warn("Erreur résolution pochette via api.fileUrl :", e);
    }

    if (rawCover.startsWith("http://") || rawCover.startsWith("https://") || rawCover.startsWith("data:")) {
        return rawCover;
    }
    return rawCover;
}

function getArtistAvatarUrl(artist) {
    let rawAvatar = artist.photo
        || artist.photoUrl
        || artist.photo_url
        || artist.imageUrl
        || artist.image;

    if (!rawAvatar && artist.data) {
        rawAvatar = artist.data.photo
            || artist.data.photoUrl
            || artist.data.photo_url
            || artist.data.imageUrl
            || artist.data.image;
    }

    if (!rawAvatar) return DEFAULT_AVATAR;

    try {
        if (typeof api.fileUrl === "function") {
            const resolved = api.fileUrl(rawAvatar);
            if (resolved) return resolved;
        }
    } catch (e) {
        console.warn("Erreur résolution photo artiste via api.fileUrl :", e);
    }

    if (/^(https?:\/\/|data:)/i.test(String(rawAvatar).trim())) {
        return String(rawAvatar).trim();
    }

    return rawAvatar;
}

function renderArtistsList(artists, container, useImages = true) {
    if (!container) return;
    container.innerHTML = "";

    if (!Array.isArray(artists) || artists.length === 0) {
        container.innerHTML = `<p class="empty-text">Aucun artiste disponible.</p>`;
        return;
    }

    const maxDisplay = 5;
    const itemsToDisplay = artists.slice(0, maxDisplay);

    itemsToDisplay.forEach(artist => {
        const avatar = useImages ? getArtistAvatarUrl(artist) : DEFAULT_AVATAR;
        const name = artist.name || "Sans nom";
        const html = `
            <a href="artistes.html" class="artist-card-item">
                <img src="${avatar}" alt="${name}" class="artist-avatar" onerror="this.onerror=null; this.src='${DEFAULT_AVATAR}';">
                <span class="artist-name">${name}</span>
            </a>
        `;
        container.insertAdjacentHTML("beforeend", html);
    });

    if (artists.length > maxDisplay) {
        const btnMore = `<a href="artistes.html" class="btn-more-horizontal" title="Voir tous les artistes"><img src="/assets/img/icon/plus.png" alt="plus" style="width: 18px; filter: invert(1)"></a>`;
        container.insertAdjacentHTML("beforeend", btnMore);
    }
}

function renderReleasesList(releases, container, useImages = true) {
    if (!container) return;
    container.innerHTML = "";

    if (!Array.isArray(releases) || releases.length === 0) {
        container.innerHTML = `<p class="empty-text">Aucune sortie enregistrée.</p>`;
        return;
    }

    const maxDisplay = 5;
    const itemsToDisplay = releases.slice(0, maxDisplay);

    itemsToDisplay.forEach(release => {
        const title = release.title || "Sans titre";
        const artist = release.artistName || "Artiste inconnu";
        const cover = useImages ? getCoverUrl(release) : DEFAULT_COVER;

        const html = `
            <a href="sortie.html?id=${release.id}" class="release-card-item">
                <img src="${cover}" alt="${title}" class="release-cover-img" onerror="this.onerror=null; this.src='${DEFAULT_COVER}';">
                <h3 class="release-card-title">${title}</h3>
                <p class="release-card-artist">${artist}</p>
            </a>
        `;
        container.insertAdjacentHTML("beforeend", html);
    });

    if (releases.length > maxDisplay) {
        const btnMore = `<a href="sorties.html" class="btn-more-horizontal" title="Voir toutes les sorties"><img src="/assets/img/icon/plus.png" alt="plus" style="width: 18px; filter: invert(1)"></a>`;
        container.insertAdjacentHTML("beforeend", btnMore);
    }
}

function renderNotificationsList(notifs, container) {
    if (!container) return;
    container.innerHTML = "";

    if (!Array.isArray(notifs) || notifs.length === 0) {
        container.innerHTML = `<p class="empty-text">Aucune notification pour le moment.</p>`;
        return;
    }

    const top5Notifs = notifs.slice(0, 5);
    top5Notifs.forEach(n => {
        const title = n.title || n.message || "Notification";
        const date = n.date || (n.createdAt ? new Date(n.createdAt).toLocaleDateString("fr-FR") : "");

        const html = `
            <div class="notif-item">
                <span class="notif-icon"><img src="/assets/img/icon/Notification-Application-1--Streamline-Flex.svg" alt="" style="width:18px;height:18px;"></span>
                <div class="notif-content">
                    <span class="notif-title">${title}</span>
                    <span class="notif-date">${date}</span>
                    ${n.type === "review_request" ? `<a class="btn-notif-reply-mini" href="${String(n.link || "").includes("avis.html?request=") ? String(n.link).replace("/portail/", "").replace(/"/g, "") : "avis.html"}">Donner mon avis</a>` : ""}
                </div>
            </div>
        `;
        container.insertAdjacentHTML("beforeend", html);
    });
}

function genererMiniGraphique(labels, data) {
    const canvas = document.getElementById("miniRevenueChart");
    if (!canvas || typeof Chart === "undefined") return;

    const existingChart = Chart.getChart(canvas);
    if (existingChart) {
        existingChart.destroy();
    }
    if (chartInstance) {
        chartInstance.destroy();
        chartInstance = null;
    }

    const ctx = canvas.getContext("2d");
    const safeLabels = Array.isArray(labels) && labels.length ? labels : ["Jan", "Fév", "Mar", "Avr", "Mai"];
    const safeData = Array.isArray(data) && data.length === safeLabels.length
        ? data.map(v => Number(v) || 0)
        : safeLabels.map(() => 0);

    chartInstance = new Chart(ctx, {
        type: "line",
        data: {
            labels: safeLabels,
            datasets: [{
                data: safeData,
                borderColor: "#FC8FB0",
                backgroundColor: "rgba(252, 143, 176, 0.2)",
                borderWidth: 2,
                tension: 0.4,
                fill: true,
                pointRadius: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            plugins: {
                legend: { display: false },
                tooltip: { enabled: true }
            },
            scales: {
                y: { display: false },
                x: { display: false }
            }
        }
    });
}

function initPortalSearch() {
    if (searchInitialized) return;
    const searchInput = document.getElementById("portal-search-input");
    const searchResults = document.getElementById("portal-search-results");
    if (!searchInput || !searchResults) return;

    searchInitialized = true;

    const portalPages = [
        { name: "Accueil", keywords: ["accueil", "home", "tableau de bord"], url: "index.html" },
        { name: "Mes Revenus / Portefeuille", keywords: ["revenu", "argent", "finance", "gain", "portefeuille"], url: "mes-revenus.html" },
        { name: "Mes Artistes", keywords: ["artiste", "groupe", "interprete"], url: "artistes.html" },
        { name: "Mes Sorties", keywords: ["sortie", "album", "single", "ep", "musique"], url: "sorties.html" },
        { name: "Créer une sortie", keywords: ["créer", "nouvelle", "sortir", "projet", "sortie"], url: "nouvelle.html" },
        { name: "Retraits", keywords: ["retrait", "virement", "payer"], url: "retraits.html" },
        { name: "Liens de sorties", keywords: ["lien", "smartlink", "partage"], url: "liens-sorties.html" },
        { name: "Notifications", keywords: ["notification", "alerte", "message"], url: "notifications.html" },
        { name: "Profil", keywords: ["profil", "compte", "paramètre"], url: "profil.html" },
        { name: "Litual AI", keywords: ["litual", "ia", "intelligence"], url: "litual.html" },
        { name: "Support", keywords: ["support", "aide", "contact"], url: "support/index.html" }
    ];

    searchInput.addEventListener("input", () => {
        const query = searchInput.value.toLowerCase().trim();
        searchResults.innerHTML = "";

        if (!query) {
            searchResults.style.display = "none";
            return;
        }

        const filteredPages = portalPages.filter(page =>
            page.name.toLowerCase().includes(query)
            || page.keywords.some(kw => kw.includes(query))
        );

        if (filteredPages.length > 0) {
            filteredPages.forEach(page => {
                const item = document.createElement("a");
                item.href = page.url;
                item.className = "search-result-item";
                item.innerText = page.name;
                searchResults.appendChild(item);
            });
            searchResults.style.display = "block";
        } else {
            const item = document.createElement("div");
            item.className = "search-result-item";
            item.style.color = "#888";
            item.innerText = "Aucun résultat trouvé";
            searchResults.appendChild(item);
            searchResults.style.display = "block";
        }
    });

    document.addEventListener("click", (e) => {
        if (!searchInput.contains(e.target) && !searchResults.contains(e.target)) {
            searchResults.style.display = "none";
        }
    });

    searchInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
            const query = searchInput.value.toLowerCase().trim();
            const found = portalPages.find(page =>
                page.name.toLowerCase().includes(query)
                || page.keywords.some(kw => kw.includes(query))
            );
            if (found) {
                window.location.href = found.url;
            }
        }
    });
}

function hydrateFromCache() {
    const initialCache = getDashboardCache();

    const cachedFirstName = initialCache.firstName || localStorage.getItem(FIRSTNAME_CACHE_KEY);
    if (cachedFirstName) {
        const firstNameSpan = document.getElementById("user-firstname");
        if (firstNameSpan) firstNameSpan.innerText = cachedFirstName;
    }

    if (initialCache.revenueTotal) {
        const revenueEl = document.getElementById("user-revenus-total");
        if (revenueEl) revenueEl.innerText = initialCache.revenueTotal;
    }

    if (initialCache.chartLabels && initialCache.chartData) {
        genererMiniGraphique(initialCache.chartLabels, initialCache.chartData);
    }

    if (Array.isArray(initialCache.artists)) {
        renderArtistsList(initialCache.artists, document.getElementById("artists-horizontal-list"), false);
    }

    if (Array.isArray(initialCache.releases)) {
        renderReleasesList(initialCache.releases, document.getElementById("releases-horizontal-list"), false);
    }

    if (Array.isArray(initialCache.notifications)) {
        renderNotificationsList(initialCache.notifications, document.getElementById("notifications-list"));
    }
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
        hydrateFromCache();
        initPortalSearch();
    });
} else {
    hydrateFromCache();
    initPortalSearch();
}

window.addEventListener("load", () => {
    const cache = getDashboardCache();
    if (!chartInstance && cache.chartLabels && cache.chartData) {
        genererMiniGraphique(cache.chartLabels, cache.chartData);
    }
});

onAuthStateChanged(auth, async (user) => {
    if (!user) {
        window.location.href = "/login.html";
        return;
    }

    initPortalSearch();

    const artistsListEl = document.getElementById("artists-horizontal-list");
    const releasesListEl = document.getElementById("releases-horizontal-list");
    const notificationsListEl = document.getElementById("notifications-list");
    const currentCache = getDashboardCache();

    if (artistsListEl && !Array.isArray(currentCache.artists)) {
        artistsListEl.innerHTML = Array.from({ length: 5 }, () => `
            <div class="artist-card-item mmcp-card-skeleton" aria-label="Chargement du profil artiste">
                <div class="artist-avatar mmcp-skeleton"></div>
                <div class="artist-name skeleton-loading" style="height:14px;width:78px;"></div>
            </div>`).join("");
    }
    if (releasesListEl && !Array.isArray(currentCache.releases)) {
        releasesListEl.innerHTML = Array.from({ length: 5 }, () => `
            <div class="release-card-item mmcp-card-skeleton" aria-label="Chargement de la sortie">
                <div class="release-cover-img mmcp-skeleton"></div>
                <div class="release-card-title skeleton-loading" style="height:14px;margin-top:10px;"></div>
                <div class="release-card-artist skeleton-loading" style="height:12px;width:65%;"></div>
            </div>`).join("");
    }
    if (notificationsListEl && !Array.isArray(currentCache.notifications)) {
        notificationsListEl.innerHTML = Array.from({ length: 3 }, () => `
            <div class="notif-item mmcp-card-skeleton" aria-label="Chargement de la notification">
                <span class="notif-icon mmcp-skeleton skeleton-loading" style="width:20px;height:20px;border-radius:50%;"></span>
                <div class="notif-content">
                    <div class="notif-title skeleton-loading" style="height:14px;width:55%;"></div>
                    <div class="notif-date skeleton-loading" style="height:11px;width:28%;margin-top:6px;"></div>
                </div>
            </div>`).join("");
    }

    try {
        const userData = await api.get(`/api/users/${user.uid}`);
        const firstName = userData.firstName || userData.name || user.displayName || "";
        const firstNameSpan = document.getElementById("user-firstname");
        if (firstNameSpan) firstNameSpan.innerText = firstName;
        if (firstName) {
            localStorage.setItem(FIRSTNAME_CACHE_KEY, firstName);
            updateDashboardCache({ firstName });
        }
    } catch (e) {
        console.warn("Impossible de récupérer le profil utilisateur pour le prénom :", e);
        const fallbackName = user.displayName || localStorage.getItem(FIRSTNAME_CACHE_KEY) || "";
        const firstNameSpan = document.getElementById("user-firstname");
        if (firstNameSpan) firstNameSpan.innerText = fallbackName;
        if (user.displayName) {
            localStorage.setItem(FIRSTNAME_CACHE_KEY, user.displayName);
            updateDashboardCache({ firstName: user.displayName });
        }
    }

    try {
        const finances = await api.get(`/api/users/${user.uid}/finances`);
        const financesList = Array.isArray(finances) ? finances : [];

        const total = financesList.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
        const formattedTotal = total.toLocaleString("fr-FR", {
            style: "currency",
            currency: "EUR"
        });
        const totalEl = document.getElementById("user-revenus-total");
        if (totalEl) totalEl.innerText = formattedTotal;

        const monthlyData = {};
        financesList.forEach(item => {
            const period = item.period || "Inconnu";
            monthlyData[period] = (monthlyData[period] || 0) + (Number(item.amount) || 0);
        });

        const labels = Object.keys(monthlyData);
        const dataValues = Object.values(monthlyData);

        genererMiniGraphique(labels, dataValues);
        updateDashboardCache({
            revenueTotal: formattedTotal,
            chartLabels: labels,
            chartData: dataValues
        });
    } catch (err) {
        console.error("Erreur finances :", err);
        if (!currentCache.revenueTotal) {
            const totalEl = document.getElementById("user-revenus-total");
            if (totalEl) totalEl.innerText = "0,00 €";
            genererMiniGraphique([], []);
        }
    }

    try {
        const artistsList = await api.get(`/api/users/${user.uid}/artists`);
        if (!Array.isArray(artistsList) || artistsList.length === 0) {
            document.getElementById("artist-popup-overlay")?.classList.add("show");
            if (artistsListEl) artistsListEl.innerHTML = `<p class="empty-text">Aucun artiste disponible.</p>`;
            updateDashboardCache({ artists: [] });
        } else {
            renderArtistsList(artistsList, artistsListEl, true);
            updateDashboardCache({
                artists: artistsList.slice(0, 6).map(a => ({ name: a.name || "Sans nom" }))
            });
        }
    } catch (error) {
        console.error("Erreur artistes :", error);
        if (artistsListEl && !Array.isArray(currentCache.artists)) {
            artistsListEl.innerHTML = `<p class="empty-text">Erreur de chargement.</p>`;
        }
    }

    try {
        const allReleases = await api.get(`/api/users/${user.uid}/releases`);
        const releasesList = Array.isArray(allReleases) ? allReleases : [];

        if (releasesList.length === 0) {
            if (releasesListEl) releasesListEl.innerHTML = `<p class="empty-text">Aucune sortie enregistrée.</p>`;
            updateDashboardCache({ releases: [] });
        } else {
            const latestReleases = [...releasesList]
                .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

            renderReleasesList(latestReleases, releasesListEl, true);
            updateDashboardCache({
                releases: latestReleases.slice(0, 6).map(r => ({
                    id: r.id,
                    title: r.title || "Sans titre",
                    artistName: r.artistName || "Artiste inconnu"
                }))
            });
        }
    } catch (error) {
        console.error("Erreur releases :", error);
        if (releasesListEl && !Array.isArray(currentCache.releases)) {
            releasesListEl.innerHTML = `<p class="empty-text">Erreur de chargement.</p>`;
        }
    }

    try {
        const notifs = await api.get(`/api/users/${user.uid}/notifications`);
        const notifsList = Array.isArray(notifs) ? notifs : [];

        if (notifsList.length === 0) {
            if (notificationsListEl) notificationsListEl.innerHTML = `<p class="empty-text">Aucune notification pour le moment.</p>`;
            updateDashboardCache({ notifications: [] });
        } else {
            const top5Notifs = notifsList
                .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
                .slice(0, 5);

            renderNotificationsList(top5Notifs, notificationsListEl);
            updateDashboardCache({
                notifications: top5Notifs.map(n => ({
                    type: n.type,
                    link: n.link,
                    title: n.title || n.message || "Notification",
                    date: n.createdAt ? new Date(n.createdAt).toLocaleDateString("fr-FR") : ""
                }))
            });
        }
    } catch (error) {
        console.error("Erreur notifications :", error);
        if (notificationsListEl && !Array.isArray(currentCache.notifications)) {
            notificationsListEl.innerHTML = `<p class="empty-text">Erreur de chargement.</p>`;
        }
    }
});