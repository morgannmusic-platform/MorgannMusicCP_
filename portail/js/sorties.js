import { auth } from "/assets/js/firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { api } from "/assets/js/api.js";

const DEFAULT_COVER = "/assets/img/icons/brouillon.png";

const PAGE_SIZE = 8;
let pageActuelle = 1;
let uidConnecte = null;
let toutesLesSorties = [];
let sortiesFiltrees = [];
const sortiesParId = new Map();
let actionAConfirmer = null;

const STATUTS_BLOQUES_MODIF = new Set([
    "verification mmcp",
    "verification plate-formes",
    "verification plateformes",
    "retrait",
    "retiré",
    "retire"
]);

const STATUTS_AVERTISSEMENT_MODIF = new Set([
    "livrée",
    "livree",
    "direct"
]);

function getCoverUrl(release) {
    let rawCover = release.coverUrl || release.cover || release.cover_url || release.pochetteUrl;
    if (!rawCover && release.data) {
        rawCover = release.data.coverUrl || release.data.cover || release.data.cover_url || release.data.pochetteUrl;
    }
    if (!rawCover) return DEFAULT_COVER;

    try {
        if (typeof api.fileUrl === 'function') {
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

function getReleaseDateRaw(release) {
    return release?.releaseDate || release?.data?.releaseDate || release?.dateSortie || null;
}

function formaterDateSortie(release) {
    const rawDate = getReleaseDateRaw(release);
    if (!rawDate) return "date non précisée";

    const dateObj = new Date(rawDate);
    if (Number.isNaN(dateObj.getTime())) return String(rawDate);

    return dateObj.toLocaleDateString("fr-FR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric"
    });
}

function analyserStatutModification(statutBrut) {
    const s = (statutBrut || "verification mmcp").toLowerCase().trim();
    if (STATUTS_BLOQUES_MODIF.has(s)) return "bloque";
    if (STATUTS_AVERTISSEMENT_MODIF.has(s)) return "avertissement";
    return "libre";
}

onAuthStateChanged(auth, async (user) => {
    if (user) {
        uidConnecte = user.uid;
        await recupererToutesLesSorties();

        document.getElementById("search-input").addEventListener("input", appliquerFiltresEtTri);
        document.getElementById("status-filter").addEventListener("change", appliquerFiltresEtTri);
        document.getElementById("sort-order").addEventListener("change", appliquerFiltresEtTri);
    } else {
        window.location.href = "/login.html?redirect=" + encodeURIComponent(window.location.pathname + window.location.search);
    }
});

const configurationsBadges = {
    "brouillon": { texte: "Brouillon", classe: "status-brouillon" },
    "verification mmcp": { texte: "Vérification MMCP", classe: "status-verification-mmcp" },
    "verification plate-formes": { texte: "Vérification Plate-formes", classe: "status-verification-plateformes" },
    "verification plateformes": { texte: "Vérification Plate-formes", classe: "status-verification-plateformes" },
    "livrée": { texte: "Livrée", classe: "status-livree" },
    "livree": { texte: "Livrée", classe: "status-livree" },
    "direct": { texte: "Direct", classe: "status-direct" },
    "licence": { texte: "Licence", classe: "status-licence" },
    "retrait": { texte: "Retrait", classe: "status-retrait" },
    "retiré": { texte: "Retiré", classe: "status-retire" },
    "retire": { texte: "Retiré", classe: "status-retire" }
};

async function recupererToutesLesSorties() {
    const listContainer = document.getElementById("releases-list");
    listContainer.setAttribute("aria-busy", "true");
    listContainer.innerHTML = Array.from({ length: 8 }, () => `
                <div class="release-card mmcp-card-skeleton" aria-label="Chargement de la sortie">
                    <div class="cover-wrapper mmcp-skeleton"></div>
                    <div class="skeleton-loading" style="height:16px;width:70%;margin:10px auto 6px;"></div>
                    <div class="skeleton-loading" style="height:14px;width:45%;margin:0 auto 10px;"></div>
                    <div class="skeleton-loading" style="height:28px;width:55%;border-radius:50px;margin:0 auto;"></div>
                </div>`).join("");

    try {
        const res = await api.get(`/api/users/${uidConnecte}/releases`);
        toutesLesSorties = Array.isArray(res) ? res : [];
        sortiesParId.clear();
        toutesLesSorties.forEach((s) => {
            if (s && s.id !== undefined) sortiesParId.set(String(s.id), s);
        });
        listContainer.removeAttribute("aria-busy");

        const aujourdHui = new Date();
        aujourdHui.setHours(0, 0, 0, 0);
        for (const sortie of toutesLesSorties) {
            if ((sortie.status || "").toLowerCase() === "livrée" && sortie.releaseDate) {
                const dateSortie = new Date(sortie.releaseDate);
                dateSortie.setHours(0, 0, 0, 0);
                if (dateSortie <= aujourdHui) {
                    sortie.status = "direct";
                    try {
                        await api.patch(`/api/users/${uidConnecte}/releases/${sortie.id}`, { status: "direct" });
                    } catch (e) {
                        console.error("Erreur auto-promotion livrée→direct :", e);
                    }
                }
            }
        }

        appliquerFiltresEtTri();

    } catch (error) {
        console.error("Erreur initialisation :", error);
        listContainer.removeAttribute("aria-busy");
        listContainer.innerHTML = '<p style="grid-column: 1/-1; text-align: center; color: #ef4444;">Erreur lors du chargement : ' + error.message + '</p>';
    }
}

function appliquerFiltresEtTri() {
    const recherche = document.getElementById("search-input").value.toLowerCase().trim();
    const filtreStatut = document.getElementById("status-filter").value.toLowerCase();
    const ordreTri = document.getElementById("sort-order").value;

    sortiesFiltrees = toutesLesSorties.filter(sortie => {
        const titre = (sortie.title || "").toLowerCase();
        const artiste = (sortie.artistName || "").toLowerCase();
        const statut = (sortie.status || "verification mmcp").toLowerCase();

        const correspondRecherche = titre.includes(recherche) || artiste.includes(recherche);
        const correspondStatut = (filtreStatut === "all") || (statut === filtreStatut);

        return correspondRecherche && correspondStatut;
    });

    sortiesFiltrees.sort((a, b) => {
        const dateA = new Date(a.createdAt || 0);
        const dateB = new Date(b.createdAt || 0);
        return ordreTri === "asc" ? dateA - dateB : dateB - dateA;
    });

    afficherPage(1);
}

function afficherPage(numeroPage) {
    pageActuelle = numeroPage;
    const listContainer = document.getElementById("releases-list");
    listContainer.innerHTML = "";

    if (sortiesFiltrees.length === 0) {
        listContainer.innerHTML = "<p style='grid-column: 1/-1; text-align: center; padding: 40px; color: var(--text-muted);'>Aucune sortie ne correspond à vos critères de recherche.</p>";
        genererNumerosPage(0);
        return;
    }

    const indexDebut = (pageActuelle - 1) * PAGE_SIZE;
    const indexFin = indexDebut + PAGE_SIZE;
    const sortiesPage = sortiesFiltrees.slice(indexDebut, indexFin);

    sortiesPage.forEach((release) => {
        const id = String(release.id);
        const statutBrut = (release.status || "verification mmcp").toLowerCase();
        const configBadge = configurationsBadges[statutBrut] || { texte: release.status || "Statut inconnu", classe: "status-verification-mmcp" };

        const imageSrc = getCoverUrl(release);
        const modeModif = analyserStatutModification(statutBrut);
        const masquerModifier = modeModif === "bloque";

        const card = document.createElement("div");
        card.className = "release-card";
        card.style.cursor = "pointer";

        card.onclick = function (event) {
            if (event.target.tagName === 'BUTTON' || event.target.closest('.card-actions')) {
                return;
            }
            window.location.href = `sortie.html?id=${id}`;
        };

        card.innerHTML = `
                    <div>
                        <div class="cover-wrapper">
                            <img src="${imageSrc}" class="release-cover" alt="Pochette" onerror="this.onerror=null; this.src='${DEFAULT_COVER}';">
                        </div>
                        <div class="release-title">${release.title || 'Sans titre'}</div>
                        <div class="release-artist">${release.artistName || 'Artiste inconnu'}</div>
                    </div>
                    <div style="display: flex; flex-direction: column;" onclick="event.stopPropagation();">
                        <span class="badge ${configBadge.classe}">${configBadge.texte}</span>
                        <div class="card-actions">
                            <button class="btn btn-view" onclick="voirSortie('${id}')">
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z"/></svg>
                                Voir
                            </button>

                            ${!masquerModifier ? `
                            <button class="btn btn-secondary" onclick="modifierSortie('${id}')">
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                                Modifier
                            </button>
                            ` : ''}

                            <button class="btn btn-danger" onclick="demanderRetrait('${id}')" ${statutBrut === 'retrait' || statutBrut === 'retiré' || statutBrut === 'retire' ? 'disabled' : ''}>
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
                                Supprimer
                            </button>
                        </div>
                    </div>
                `;
        listContainer.appendChild(card);
    });

    const totalPages = Math.ceil(sortiesFiltrees.length / PAGE_SIZE);
    genererNumerosPage(totalPages);
}

function genererNumerosPage(totalPages) {
    const container = document.getElementById("page-numbers");
    container.innerHTML = "";

    document.getElementById("btn-prev").disabled = (pageActuelle === 1 || totalPages === 0);
    document.getElementById("btn-next").disabled = (pageActuelle === totalPages || totalPages === 0);

    for (let i = 1; i <= totalPages; i++) {
        const btn = document.createElement("button");
        btn.className = `page-btn ${i === pageActuelle ? 'active' : ''}`;
        btn.innerText = i;
        btn.onclick = () => afficherPage(i);
        container.appendChild(btn);
    }
}

window.pageSuivante = function () {
    const totalPages = Math.ceil(sortiesFiltrees.length / PAGE_SIZE);
    if (pageActuelle < totalPages) afficherPage(pageActuelle + 1);
}

window.pagePrecedente = function () {
    if (pageActuelle > 1) afficherPage(pageActuelle - 1);
}

window.voirSortie = function (id) { window.location.href = `sortie.html?id=${id}`; }

window.modifierSortie = function (id) {
    const release = sortiesParId.get(String(id));
    const statutBrut = (release?.status || "").toLowerCase().trim();
    const modeModif = analyserStatutModification(statutBrut);

    if (modeModif === "bloque") {
        afficherToast("Cette sortie ne peut pas être modifiée dans son statut actuel.");
        return;
    }

    if (modeModif === "avertissement") {
        const dateSortie = formaterDateSortie(release);
        const texteStatut = statutBrut === "direct" ? "en direct" : "livrée";
        ouvrirModal(
            "Modification d'une sortie " + texteStatut,
            `Une fois la sortie modifiée, elle repassera au statut Vérification MMCP, mais elle restera quand même livrée aux plateformes et sortira bien le ${dateSortie}.`,
            () => {
                window.location.href = `edition.html?sortie=${encodeURIComponent(id)}`;
            },
            {
                confirmText: "Modifier",
                confirmClass: "btn-primary"
            }
        );
        return;
    }

    window.location.href = `edition.html?sortie=${encodeURIComponent(id)}`;
}

window.demanderRetrait = function (id) {
    ouvrirModal(
        "Demander le retrait",
        "Êtes-vous sûr de vouloir demander le retrait de cette sortie ? Elle sera examinée avant suppression définitive.",
        async () => {
            try {
                await api.patch(`/api/users/${uidConnecte}/releases/${id}`, { status: "retrait" });
                afficherToast("Demande de retrait enregistrée avec succès.");
                await recupererToutesLesSorties();
            } catch (error) {
                afficherToast("Erreur lors de la demande : " + error.message);
            }
        },
        {
            confirmText: "Confirmer",
            confirmClass: "btn-danger"
        }
    );
}

function ouvrirModal(titre, description, callback, options = {}) {
    const confirmBtn = document.getElementById("modal-confirm-btn");
    document.getElementById("modal-title").innerText = titre;
    document.getElementById("modal-desc").innerText = description;

    confirmBtn.innerText = options.confirmText || "Confirmer";
    confirmBtn.className = `btn ${options.confirmClass || "btn-danger"}`;
    confirmBtn.style.display = options.hideConfirm ? "none" : "";

    actionAConfirmer = callback;
    document.getElementById("confirm-modal").classList.add("active");
}

window.fermerModal = function () {
    document.getElementById("confirm-modal").classList.remove("active");
    actionAConfirmer = null;
}

document.getElementById("modal-confirm-btn").onclick = async function () {
    if (actionAConfirmer) await actionAConfirmer();
    fermerModal();
};

function afficherToast(message) {
    const container = document.getElementById("toast-container");
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.innerText = message;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
}
