import { auth } from "/assets/js/firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { api } from "/assets/js/api.js";
import { transformer } from "./js/morph.js";

const WORKER_URL = "https://api.worker.mm-cp.uk";
const PAGE_SIZE = 8;
const DUREE_TRANSITION_MS = 460;

const urlParams = new URLSearchParams(window.location.search);
const artistId = urlParams.get("id");
const targetUid = urlParams.get("uid");

let uidConnecte = null;
let toutesLesVideos = [];
let videosFiltrees = [];
let pageActuelle = 1;
let transitionEnCours = false;

// ---------- Le bouton "Changer d'artiste" se transforme comme "Ajouter un artiste" ----------
const voileArtist = document.createElement("div");
voileArtist.style.cssText = "position:fixed;inset:0;z-index:10009;background:#0006;opacity:0;pointer-events:none;transition:opacity .25s";
const modaleArtist = document.getElementById("select-artist-popup");
modaleArtist.appendChild(voileArtist);
const carteArtist = modaleArtist.querySelector(".popup-content");
const fondArtist = getComputedStyle(carteArtist);
const styleArtist = { padding: fondArtist.padding };
modaleArtist.style.display = "contents";
Object.assign(carteArtist.style, { position: "fixed", zIndex: "10010", margin: "0", maxWidth: "none", animation: "none" });

let canCloseArtistPopup = Boolean(artistId);

const morphArtist = transformer(document.getElementById("btn-change-artist"), carteArtist, {
    largeur: () => 460,
    placer: (depart, l, h) => ({ left: (window.innerWidth - l) / 2, top: (window.innerHeight - h) / 2 }),
    style: styleArtist,
    formulaire: true,
    hauteurMax: Infinity,
    peutOuvrir() {
        if (!uidConnecte) return false;
        chargerListeArtistes(uidConnecte, canCloseArtistPopup);
        return true;
    },
    surChange(ouvert) {
        voileArtist.style.opacity = ouvert ? "1" : "0";
        voileArtist.style.pointerEvents = ouvert ? "auto" : "none";
        document.body.style.overflow = ouvert ? "hidden" : "";
    },
});

voileArtist.addEventListener("click", () => {
    if (canCloseArtistPopup) morphArtist.basculer(false);
});

document.getElementById("close-artist-popup").addEventListener("click", () => {
    morphArtist.basculer(false);
});

onAuthStateChanged(auth, async (user) => {
    if (!user) {
        window.location.href = "/login.html?redirect=" + encodeURIComponent(window.location.pathname + window.location.search);
        return;
    }

    uidConnecte = user.uid;

    if (targetUid) {
        uidConnecte = targetUid;
    }

    document.getElementById("search-input").addEventListener("input", appliquerFiltresEtTri);
    document.getElementById("privacy-filter").addEventListener("change", appliquerFiltresEtTri);
    document.getElementById("sort-order").addEventListener("change", appliquerFiltresEtTri);

    document.getElementById("btn-open-upload").addEventListener("click", () => {
        if (envoiEnCours) {
            document.getElementById("upload-video-popup").classList.add("show");
            return;
        }
        document.getElementById("youtube-upload-form").reset();
        document.getElementById("upload-status-text").textContent = "";
        document.getElementById("upload-progress-bar").style.display = "none";
        document.getElementById("upload-progress-fill").style.width = "0%";
        document.getElementById("upload-video-popup").classList.add("show");
    });

    document.getElementById("close-upload-popup").addEventListener("click", () => {
        document.getElementById("upload-video-popup").classList.remove("show");
    });

    if (!artistId) {
        canCloseArtistPopup = false;
        chargerListeArtistes(uidConnecte, false);
        morphArtist.basculer(true);
    } else {
        canCloseArtistPopup = true;
        await chargerChaineEtVideos(uidConnecte, artistId);
    }
});

function hasLinkedYoutube(artist) {
    return Boolean(
        artist.youtubeChannelId ||
        artist.youtube_channel_id ||
        artist.youtubeChannelName ||
        artist.youtube_channel_name
    );
}

async function chargerListeArtistes(uid, canClose) {
    const closeBtn = document.getElementById("close-artist-popup");
    const containerList = document.getElementById("user-artists-list");

    closeBtn.style.display = canClose ? "flex" : "none";
    containerList.innerHTML = "<p>Chargement de vos artistes...</p>";

    try {
        const res = await api.get(`/api/users/${uid}/artists`);
        const artistsList = Array.isArray(res) ? res : (res.artists || res.data || []);
        const connectedArtists = artistsList.filter(hasLinkedYoutube);

        if (connectedArtists.length === 0) {
            containerList.innerHTML = `
                        <p style="margin-bottom: 16px;">Aucun artiste de votre compte n'a encore de chaîne YouTube reliée.</p>
                        <a href="artistes.html" class="btn btn-primary" style="width: 100%; box-sizing: border-box;">Associer une chaîne sur ma fiche artiste</a>
                    `;
            return;
        }

        containerList.innerHTML = "";
        connectedArtists.forEach((art) => {
            const artId = art.id || art._id;
            const item = document.createElement("div");
            item.className = "artist-select-item";
            item.onclick = () => {
                window.location.href = `youtube.html?id=${artId}`;
            };

            const photo = api.fileUrl(art.photo || art.avatarUrl) || "/assets/img/icons/pdp.png";
            const channelLabel = art.youtubeChannelName || art.youtube_channel_name || art.youtubeChannelId || "Chaîne reliée";

            const leftDiv = document.createElement("div");
            leftDiv.className = "artist-select-left";

            const img = document.createElement("img");
            img.src = photo;
            img.alt = art.name || "Artiste";

            const nameSpan = document.createElement("span");
            nameSpan.textContent = art.name || "Artiste sans nom";

            leftDiv.appendChild(img);
            leftDiv.appendChild(nameSpan);

            const ytSpan = document.createElement("span");
            ytSpan.className = "artist-yt-tag";
            ytSpan.textContent = channelLabel;

            item.appendChild(leftDiv);
            item.appendChild(ytSpan);
            containerList.appendChild(item);
        });
    } catch (err) {
        console.error("Erreur récupération artistes :", err);
        containerList.innerHTML = "<p>Erreur lors du chargement des artistes.</p>";
    }
}

async function chargerChaineEtVideos(uid, id) {
    const listContainer = document.getElementById("videos-list");
    listContainer.innerHTML = Array.from({ length: 4 }, () => `
                <div class="mmcp-card-skeleton">
                    <div class="skeleton-box" style="width: 100%; aspect-ratio: 16/9;"></div>
                    <div class="skeleton-box" style="height: 18px; width: 75%;"></div>
                    <div class="skeleton-box" style="height: 14px; width: 55%;"></div>
                </div>
            `).join("");

    try {
        const data = await api.get(`/api/users/${uid}/artists/${id}/youtube/videos`);

        if (data.error) {
            listContainer.innerHTML = `<p style="grid-column: 1/-1; text-align: center; color: #ef4444; padding: 30px;">${data.error}</p>`;
            return;
        }

        const channel = data.channel || {};
        document.getElementById("channel-header").style.display = "flex";
        document.getElementById("channel-title").textContent = channel.title || "Chaîne YouTube";
        document.getElementById("channel-subtitle").textContent = `${data.artistName || "Artiste"} • ${channel.id || ""}`;
        if (channel.thumbnail) {
            document.getElementById("channel-avatar").src = channel.thumbnail;
        }
        document.getElementById("stat-subscribers").textContent = `${Number(channel.subscriberCount || 0).toLocaleString("fr-FR")} abonnés`;
        document.getElementById("stat-videos").textContent = `${Number(channel.videoCount || 0).toLocaleString("fr-FR")} vidéos`;
        const externalUrl = channel.url || `https://www.youtube.com/channel/${channel.id}`;
        document.getElementById("channel-external-link").onclick = () => {
            window.open(externalUrl, "_blank", "noopener,noreferrer");
        };
        document.getElementById("btn-open-upload").disabled = false;

        toutesLesVideos = Array.isArray(data.videos) ? data.videos : [];
        appliquerFiltresEtTri();
    } catch (err) {
        console.error("Erreur chargement vidéos YouTube :", err);
        listContainer.innerHTML = `<p style="grid-column: 1/-1; text-align: center; color: #ef4444; padding: 30px;">Impossible de charger la chaîne YouTube : ${err.message}</p>`;
    }
}

function appliquerFiltresEtTri() {
    const recherche = document.getElementById("search-input").value.toLowerCase().trim();
    const filtreVisibilite = document.getElementById("privacy-filter").value.toLowerCase();
    const ordreTri = document.getElementById("sort-order").value;

    videosFiltrees = toutesLesVideos.filter((video) => {
        const titre = (video.title || "").toLowerCase();
        const visibilite = (video.privacyStatus || "public").toLowerCase();
        const matchRecherche = titre.includes(recherche);
        const matchVisibilite = filtreVisibilite === "all" || visibilite === filtreVisibilite;
        return matchRecherche && matchVisibilite;
    });

    videosFiltrees.sort((a, b) => {
        const dateA = new Date(a.publishedAt || 0);
        const dateB = new Date(b.publishedAt || 0);
        return ordreTri === "asc" ? dateA - dateB : dateB - dateA;
    });

    afficherPage(1);
}

function formatPrivacyBadge(status) {
    if (status === "unlisted") return { label: "Non répertoriée", cls: "badge-unlisted" };
    if (status === "private") return { label: "Privée", cls: "badge-private" };
    return { label: "Publique", cls: "badge-public" };
}

function creerCarteVideo(video) {
    const badgeInfo = formatPrivacyBadge(video.privacyStatus);
    const dateFormatted = video.publishedAt ? new Date(video.publishedAt).toLocaleDateString("fr-FR") : "-";

    const card = document.createElement("div");
    card.className = "video-card";

    const topDiv = document.createElement("div");

    const thumbWrap = document.createElement("div");
    thumbWrap.className = "thumb-wrapper";
    const thumbImg = document.createElement("img");
    thumbImg.className = "video-thumb";
    thumbImg.src = video.thumbnail || "/assets/img/icons/brouillon.png";
    thumbImg.alt = video.title || "Miniature";
    thumbWrap.appendChild(thumbImg);

    const titleEl = document.createElement("div");
    titleEl.className = "video-title";
    titleEl.textContent = video.title || "Sans titre";

    const descEl = document.createElement("div");
    descEl.className = "video-desc";
    descEl.textContent = video.description || "Aucune description";

    topDiv.appendChild(thumbWrap);
    topDiv.appendChild(titleEl);
    topDiv.appendChild(descEl);

    const bottomDiv = document.createElement("div");

    const metaRow = document.createElement("div");
    metaRow.className = "video-meta-row";

    const badgeSpan = document.createElement("span");
    badgeSpan.className = `badge ${badgeInfo.cls}`;
    badgeSpan.textContent = badgeInfo.label;

    const statsSpan = document.createElement("span");
    statsSpan.textContent = `${Number(video.viewCount || 0).toLocaleString("fr-FR")} vues • ${dateFormatted}`;

    metaRow.appendChild(badgeSpan);
    metaRow.appendChild(statsSpan);

    const actionsDiv = document.createElement("div");
    actionsDiv.className = "card-actions";

    const watchLink = document.createElement("a");
    watchLink.className = "btn btn-view";
    watchLink.href = video.url || `https://www.youtube.com/watch?v=${video.id}`;
    watchLink.target = "_blank";
    watchLink.rel = "noopener noreferrer";
    watchLink.textContent = "Voir sur YouTube";

    actionsDiv.appendChild(watchLink);
    bottomDiv.appendChild(metaRow);
    bottomDiv.appendChild(actionsDiv);

    card.appendChild(topDiv);
    card.appendChild(bottomDiv);
    return card;
}

function remplirGrille(container, numeroPage) {
    container.innerHTML = "";

    if (videosFiltrees.length === 0) {
        container.innerHTML = "<p style='grid-column: 1/-1; text-align: center; padding: 40px; color: var(--p); opacity: 0.8;'>Aucune vidéo trouvée sur cette chaîne.</p>";
        genererNumerosPage(0);
        return;
    }

    const debut = (numeroPage - 1) * PAGE_SIZE;
    const videosPage = videosFiltrees.slice(debut, debut + PAGE_SIZE);
    const fragment = document.createDocumentFragment();

    videosPage.forEach((video) => fragment.appendChild(creerCarteVideo(video)));
    container.appendChild(fragment);
}

function rendreCartesVideos(numeroPage) {
    pageActuelle = numeroPage;
    const listContainer = document.getElementById("videos-list");
    remplirGrille(listContainer, pageActuelle);
    genererNumerosPage(Math.ceil(videosFiltrees.length / PAGE_SIZE));
}

function afficherPage(numeroPage, direction = null) {
    if (numeroPage === pageActuelle && direction !== null) return;

    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const currentGrid = document.getElementById("videos-list");
    const viewport = currentGrid?.parentElement;

    if (!direction || reducedMotion || transitionEnCours || !viewport || !viewport.classList.contains("videos-viewport")) {
        rendreCartesVideos(numeroPage);
        return;
    }

    transitionEnCours = true;
    pageActuelle = numeroPage;

    const distancePx = Math.max(window.innerWidth, viewport.offsetWidth) + 120;
    const exitX = direction === "next" ? -distancePx : distancePx;
    const enterStartX = direction === "next" ? distancePx : -distancePx;

    const leavingGrid = currentGrid.cloneNode(true);
    leavingGrid.removeAttribute("id");
    leavingGrid.classList.add("is-leaving");
    leavingGrid.style.transform = "translateX(0px)";
    leavingGrid.style.transition = `transform ${DUREE_TRANSITION_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`;
    viewport.appendChild(leavingGrid);

    remplirGrille(currentGrid, pageActuelle);
    genererNumerosPage(Math.ceil(videosFiltrees.length / PAGE_SIZE));

    currentGrid.classList.add("is-entering");
    currentGrid.style.transition = "none";
    currentGrid.style.transform = `translateX(${enterStartX}px)`;
    void currentGrid.offsetWidth;

    requestAnimationFrame(() => {
        currentGrid.style.transition = `transform ${DUREE_TRANSITION_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`;
        leavingGrid.style.transform = `translateX(${exitX}px)`;
        currentGrid.style.transform = "translateX(0px)";

        setTimeout(() => {
            leavingGrid.remove();
            currentGrid.classList.remove("is-entering");
            currentGrid.style.transition = "";
            currentGrid.style.transform = "";
            transitionEnCours = false;
        }, DUREE_TRANSITION_MS + 30);
    });
}

function genererNumerosPage(totalPages) {
    const container = document.getElementById("page-numbers");
    container.innerHTML = "";

    document.getElementById("btn-prev").disabled = (pageActuelle === 1 || totalPages === 0);
    document.getElementById("btn-next").disabled = (pageActuelle === totalPages || totalPages === 0);

    for (let i = 1; i <= totalPages; i++) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `page-btn ${i === pageActuelle ? "active" : ""}`;
        btn.textContent = String(i);
        btn.addEventListener("click", () => {
            if (i === pageActuelle) return;
            afficherPage(i, i > pageActuelle ? "next" : "prev");
        });
        container.appendChild(btn);
    }
}

window.pageSuivante = function () {
    const totalPages = Math.ceil(videosFiltrees.length / PAGE_SIZE);
    if (pageActuelle < totalPages) afficherPage(pageActuelle + 1, "next");
};

window.pagePrecedente = function () {
    if (pageActuelle > 1) afficherPage(pageActuelle - 1, "prev");
};

let envoiEnCours = false;

window.addEventListener("beforeunload", (e) => {
    if (envoiEnCours) {
        e.preventDefault();
        e.returnValue = "";
    }
});

function envoyerVideo(uploadUrl, file, onProgress) {
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        let toutEnvoye = false;
        xhr.open("PUT", uploadUrl);
        xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
        xhr.upload.onprogress = (ev) => {
            if (ev.lengthComputable) onProgress(Math.floor((ev.loaded / ev.total) * 100));
        };
        xhr.upload.onload = () => { toutEnvoye = true; };
        xhr.onload = () => {
            let data = {};
            try { data = JSON.parse(xhr.responseText); } catch { }
            if (xhr.status >= 200 && xhr.status < 300 && data.id) resolve(data);
            else reject(new Error(data.error?.message || `Échec de l'envoi vers YouTube (${xhr.status})`));
        };
        xhr.onerror = () => reject(new Error(toutEnvoye
            ? "Pas de confirmation de YouTube. Vérifiez la liste de vos vidéos avant de réessayer."
            : "Connexion interrompue pendant l'envoi."));
        xhr.send(file);
    });
}

document.getElementById("youtube-upload-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!uidConnecte || !artistId) return;

    const fileInput = document.getElementById("yt-video-file");
    const titleInput = document.getElementById("yt-video-title");
    const descInput = document.getElementById("yt-video-description");
    const privacyInput = document.getElementById("yt-video-privacy");
    const submitBtn = document.getElementById("btn-submit-upload");
    const statusText = document.getElementById("upload-status-text");
    const progressBar = document.getElementById("upload-progress-bar");
    const progressFill = document.getElementById("upload-progress-fill");

    if (!fileInput.files || !fileInput.files[0]) {
        afficherToast("Veuillez sélectionner un fichier vidéo.");
        return;
    }

    const file = fileInput.files[0];

    submitBtn.disabled = true;
    submitBtn.textContent = "Envoi vers YouTube...";
    progressBar.style.display = "block";
    progressFill.style.width = "0%";
    statusText.textContent = "Préparation de l'envoi...";
    envoiEnCours = true;

    try {
        const token = await auth.currentUser.getIdToken();
        const response = await fetch(`${WORKER_URL}/api/users/${uidConnecte}/artists/${artistId}/youtube/upload-session`, {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${token}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                title: titleInput.value.trim(),
                description: descInput.value.trim(),
                privacyStatus: privacyInput.value,
                fileSize: file.size,
                mimeType: file.type
            })
        });

        const resData = await response.json().catch(() => ({}));

        if (!response.ok || !resData.uploadUrl) {
            throw new Error(resData.error || `Erreur serveur (${response.status})`);
        }

        await envoyerVideo(resData.uploadUrl, file, (pourcent) => {
            progressFill.style.width = `${pourcent}%`;
            statusText.textContent = pourcent < 100
                ? `Envoi vers YouTube : ${pourcent} %`
                : "Envoi terminé, en attente de la confirmation de YouTube...";
        });

        progressFill.style.width = "100%";
        document.getElementById("upload-video-popup").classList.remove("show");
        afficherToast("Vidéo publiée sur YouTube avec succès !");
        await chargerChaineEtVideos(uidConnecte, artistId);
    } catch (err) {
        console.error("Erreur upload YouTube :", err);
        statusText.textContent = "Erreur : " + err.message;
        afficherToast("Échec de l'import : " + err.message);
    } finally {
        envoiEnCours = false;
        submitBtn.disabled = false;
        submitBtn.textContent = "Publier sur YouTube";
    }
});

function afficherToast(message) {
    const container = document.getElementById("toast-container");
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3500);
}
