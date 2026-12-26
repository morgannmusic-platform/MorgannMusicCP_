import { auth } from "/assets/js/firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { api } from "/assets/js/api.js";

const DEFAULT_COVER = "/assets/img/icons/brouillon.png";
const PAGE_SIZE = 8;
const DUREE_TRANSITION_MS = 460;

let pageActuelle = 1;
let uidConnecte = null;
let toutesLesSorties = [];
let sortiesFiltrees = [];
const sortiesParId = new Map();
let actionAConfirmer = null;
let transitionEnCours = false;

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

const STATUTS_RETRAIT_DESACTIVES = new Set([
    "retrait",
    "retiré",
    "retire"
]);

const CONFIGURATIONS_BADGES = {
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

function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function getCoverUrl(release) {
    const rawCover =
        release?.coverUrl ||
        release?.cover ||
        release?.cover_url ||
        release?.pochetteUrl ||
        release?.data?.coverUrl ||
        release?.data?.cover ||
        release?.data?.cover_url ||
        release?.data?.pochetteUrl;

    if (!rawCover) return DEFAULT_COVER;

    try {
        if (typeof api.fileUrl === "function") {
            return api.fileUrl(rawCover);
        }
    } catch (e) {
        console.warn("Erreur résolution pochette via api.fileUrl :", e);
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

function mettreAJourCompteur() {
    const el = document.getElementById("releases-count");
    if (!el) return;

    const total = sortiesFiltrees.length;
    el.textContent = total === 0
        ? "Aucune sortie affichée"
        : `${total} sortie${total > 1 ? "s" : ""}`;
}

onAuthStateChanged(auth, async (user) => {
    if (!user) {
        window.location.href = "/login.html?redirect=" + encodeURIComponent(window.location.pathname + window.location.search);
        return;
    }

    uidConnecte = user.uid;
    document.getElementById("search-input").addEventListener("input", appliquerFiltresEtTri);
    document.getElementById("status-filter").addEventListener("change", appliquerFiltresEtTri);
    document.getElementById("sort-order").addEventListener("change", appliquerFiltresEtTri);

    await recupererToutesLesSorties();
});

async function recupererToutesLesSorties() {
    const listContainer = document.getElementById("releases-list");
    listContainer.setAttribute("aria-busy", "true");
    listContainer.innerHTML = Array.from({ length: PAGE_SIZE }, () => `
        <div class="mmcp-card-skeleton" aria-label="Chargement de la sortie">
            <div class="cover-wrapper"></div>
            <div class="skeleton-loading" style="width:70%;"></div>
            <div class="skeleton-loading" style="width:45%;"></div>
            <div class="skeleton-loading" style="width:55%;height:24px;border-radius:999px;"></div>
        </div>
    `).join("");

    try {
        const res = await api.get(`/api/users/${uidConnecte}/releases`);
        toutesLesSorties = Array.isArray(res) ? res : [];

        sortiesParId.clear();
        toutesLesSorties.forEach((s) => {
            if (s && s.id !== undefined) sortiesParId.set(String(s.id), s);
        });

        await promouvoirSortiesLivrees();
        listContainer.removeAttribute("aria-busy");
        appliquerFiltresEtTri();
    } catch (error) {
        console.error("Erreur initialisation :", error);
        listContainer.removeAttribute("aria-busy");
        listContainer.innerHTML = `<p style="grid-column:1/-1;text-align:center;color:#ef4444;">Erreur lors du chargement : ${escapeHtml(error.message)}</p>`;
    }
}

async function promouvoirSortiesLivrees() {
    const aujourdHui = new Date();
    aujourdHui.setHours(0, 0, 0, 0);

    for (const sortie of toutesLesSorties) {
        const dateRaw = getReleaseDateRaw(sortie);
        if ((sortie.status || "").toLowerCase() !== "livrée" || !dateRaw) continue;

        const dateSortie = new Date(dateRaw);
        dateSortie.setHours(0, 0, 0, 0);
        if (Number.isNaN(dateSortie.getTime()) || dateSortie > aujourdHui) continue;

        sortie.status = "direct";
        try {
            await api.patch(`/api/users/${uidConnecte}/releases/${sortie.id}`, { status: "direct" });
        } catch (e) {
            console.error("Erreur auto-promotion livrée→direct :", e);
        }
    }
}

function appliquerFiltresEtTri() {
    const recherche = document.getElementById("search-input").value.toLowerCase().trim();
    const filtreStatut = document.getElementById("status-filter").value.toLowerCase();
    const ordreTri = document.getElementById("sort-order").value;

    sortiesFiltrees = toutesLesSorties.filter((sortie) => {
        const titre = (sortie.title || "").toLowerCase();
        const artiste = (sortie.artistName || "").toLowerCase();
        const statut = (sortie.status || "verification mmcp").toLowerCase();

        const matchRecherche = titre.includes(recherche) || artiste.includes(recherche);
        const matchStatut = filtreStatut === "all" || statut === filtreStatut;
        return matchRecherche && matchStatut;
    });

    sortiesFiltrees.sort((a, b) => {
        const dateA = new Date(a.createdAt || 0);
        const dateB = new Date(b.createdAt || 0);
        return ordreTri === "asc" ? dateA - dateB : dateB - dateA;
    });

    mettreAJourCompteur();
    afficherPage(1);
}

function creerCarteSortie(release) {
    const id = String(release.id);
    const statutBrut = (release.status || "verification mmcp").toLowerCase().trim();
    const configBadge = CONFIGURATIONS_BADGES[statutBrut] || {
        texte: release.status || "Statut inconnu",
        classe: "status-verification-mmcp"
    };

    const imageSrc = escapeHtml(getCoverUrl(release));
    const titre = escapeHtml(release.title || "Sans titre");
    const artiste = escapeHtml(release.artistName || "Artiste inconnu");
    const afficherModifier = analyserStatutModification(statutBrut) !== "bloque";
    const retraitDesactive = STATUTS_RETRAIT_DESACTIVES.has(statutBrut);

    const card = document.createElement("article");
    card.className = "release-card";
    card.style.cursor = "pointer";

    card.addEventListener("click", (event) => {
        if (event.target.closest("button, a, .card-actions")) return;
        window.location.href = `sortie.html?id=${encodeURIComponent(id)}`;
    });

    card.innerHTML = `
    <div class="cover-wrapper">
        <img src="${imageSrc}" class="release-cover" alt="Pochette de ${titre}">
    </div>
    <div class="release-meta">
        <h3 class="release-title">${titre}</h3>
        <p class="release-artist">${artiste}</p>
    </div>
    <span class="badge ${configBadge.classe}">${escapeHtml(configBadge.texte)}</span>
    <div class="card-actions">
        <button type="button" class="btn btn-icon btn-view" data-action="view" aria-label="Voir ${titre}" title="Voir">
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 5.25c-5.15 0-8.92 3.38-10.37 6.01a1.55 1.55 0 0 0 0 1.48C3.08 15.37 6.85 18.75 12 18.75s8.92-3.38 10.37-6.01a1.55 1.55 0 0 0 0-1.48C20.92 8.63 17.15 5.25 12 5.25Zm0 10.25a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Z"/>
                <circle cx="12" cy="12" r="1.85"/>
            </svg>
        </button>
        ${afficherModifier ? `
        <button type="button" class="btn btn-icon btn-secondary" data-action="edit" aria-label="Modifier ${titre}" title="Modifier">
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M19.86 4.14a2.75 2.75 0 0 0-3.89 0L6.61 13.5a2.25 2.25 0 0 0-.59 1.07l-.74 2.97a1 1 0 0 0 1.21 1.21l2.97-.74a2.25 2.25 0 0 0 1.07-.59l9.36-9.36a2.75 2.75 0 0 0 0-3.89l-1.03-1.03ZM5.25 20a1 1 0 0 0 0 2h13.5a1 1 0 0 0 0-2H5.25Z"/>
            </svg>
        </button>
        ` : ""}
        <button type="button" class="btn btn-icon btn-danger" data-action="remove" aria-label="Supprimer ${titre}" title="Supprimer" ${retraitDesactive ? "disabled" : ""}>
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M9.5 3.25A2.25 2.25 0 0 0 7.25 5.5v.5H4.75a1 1 0 1 0 0 2h.56l.74 11.42A2.75 2.75 0 0 0 8.79 22h6.42a2.75 2.75 0 0 0 2.74-2.58L18.69 8h.56a1 1 0 1 0 0-2h-2.5v-.5a2.25 2.25 0 0 0-2.25-2.25h-5Zm4.75 2.75h-4.5v-.5a.25.25 0 0 1 .25-.25h4a.25.25 0 0 1 .25.25v.5Zm-3.75 5.5a1 1 0 0 1 1 1v5a1 1 0 1 1-2 0v-5a1 1 0 0 1 1-1Zm4 1a1 1 0 1 0-2 0v5a1 1 0 1 0 2 0v-5Z"/>
            </svg>
        </button>
    </div>
`;

    const img = card.querySelector(".release-cover");
    img.addEventListener("error", () => {
        if (img.src !== DEFAULT_COVER) img.src = DEFAULT_COVER;
    }, { once: true });

    card.querySelector('[data-action="view"]')?.addEventListener("click", () => voirSortie(id));
    card.querySelector('[data-action="edit"]')?.addEventListener("click", () => modifierSortie(id));
    card.querySelector('[data-action="remove"]')?.addEventListener("click", () => demanderRetrait(id));

    return card;
}

function remplirGrille(container, numeroPage) {
    container.innerHTML = "";

    if (sortiesFiltrees.length === 0) {
        container.innerHTML = "<p style='grid-column:1/-1;text-align:center;padding:40px;color:var(--text-muted);'>Aucune sortie ne correspond à vos critères de recherche.</p>";
        genererNumerosPage(0);
        return;
    }

    const indexDebut = (numeroPage - 1) * PAGE_SIZE;
    const sortiesPage = sortiesFiltrees.slice(indexDebut, indexDebut + PAGE_SIZE);
    const fragment = document.createDocumentFragment();

    sortiesPage.forEach((release) => fragment.appendChild(creerCarteSortie(release)));
    container.appendChild(fragment);
}

function rendreCartesSorties(numeroPage) {
    pageActuelle = numeroPage;
    const listContainer = document.getElementById("releases-list");
    remplirGrille(listContainer, pageActuelle);
    genererNumerosPage(Math.ceil(sortiesFiltrees.length / PAGE_SIZE));
}

function afficherPage(numeroPage, direction = null) {
    if (numeroPage === pageActuelle && direction !== null) return;

    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const currentGrid = document.getElementById("releases-list");
    const viewport = currentGrid?.parentElement;

    if (!direction || reducedMotion || transitionEnCours || !viewport || !viewport.classList.contains("releases-viewport")) {
        rendreCartesSorties(numeroPage);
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
    genererNumerosPage(Math.ceil(sortiesFiltrees.length / PAGE_SIZE));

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

    document.getElementById("btn-prev").disabled = pageActuelle === 1 || totalPages === 0;
    document.getElementById("btn-next").disabled = pageActuelle === totalPages || totalPages === 0;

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
    const totalPages = Math.ceil(sortiesFiltrees.length / PAGE_SIZE);
    if (pageActuelle < totalPages) afficherPage(pageActuelle + 1, "next");
};

window.pagePrecedente = function () {
    if (pageActuelle > 1) afficherPage(pageActuelle - 1, "prev");
};

window.voirSortie = function (id) {
    window.location.href = `sortie.html?id=${encodeURIComponent(id)}`;
};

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
            { confirmText: "Modifier", confirmClass: "btn-primary" }
        );
        return;
    }

    window.location.href = `edition.html?sortie=${encodeURIComponent(id)}`;
};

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
        { confirmText: "Confirmer", confirmClass: "btn-danger" }
    );
};

function ouvrirModal(titre, description, callback, options = {}) {
    const confirmBtn = document.getElementById("modal-confirm-btn");
    document.getElementById("modal-title").textContent = titre;
    document.getElementById("modal-desc").textContent = description;

    confirmBtn.textContent = options.confirmText || "Confirmer";
    confirmBtn.className = `btn ${options.confirmClass || "btn-danger"}`;
    confirmBtn.style.display = options.hideConfirm ? "none" : "";

    actionAConfirmer = callback;
    document.getElementById("confirm-modal").classList.add("active");
}

window.fermerModal = function () {
    document.getElementById("confirm-modal").classList.remove("active");
    actionAConfirmer = null;
};

document.getElementById("modal-confirm-btn").onclick = async function () {
    if (actionAConfirmer) await actionAConfirmer();
    fermerModal();
};

function afficherToast(message) {
    const container = document.getElementById("toast-container");
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
}

const btnHead = document.getElementById("btnhead")

btnHead.addEventListener('click', () => {
    window.location.href = "nouvelle.html"
})
