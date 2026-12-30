/* =====================================================================
   LIQUID GLASS : navbar, sidebar et menus
   Chromium (Chrome, Edge, Brave, Opera) : vraie réfraction (sans franges de couleur).
   Safari / Firefox : verre givré avec les mêmes reflets.
   ===================================================================== */

// ---------- Réglages ----------
const SELECTEUR = ".navbar-inner, .responsive-nav, .nav-dropdown, .more-menu, .navbar, .popup-content, .mm-player-controls, .mm-play-fab";
const REGLAGES = {
    // force = déformation, biseau = largeur de la lentille, flou = lisibilité
    // intensite ≤ courbe : l'image ne se replie jamais (pas de rayures)
    barre: { force: 60, biseau: 34, flou: 2, intensite: 1.25, courbe: 1.5 },
    accueil: { force: 55, biseau: 30, flou: 2 },
    // Même givre et réfraction que la navbar
    menu: { force: 60, biseau: 34, flou: 5 },
};

// Déformation : 1 = discrète, 1.6 = marquée, au-delà de 2 les petites rayures reviennent
const INTENSITE = 1.6;
// Reflets de couleur au bas des barres
const BARRES = ".navbar-inner, .responsive-nav";
const HAUTEUR_REFLET = 10;

const NS = "http://www.w3.org/2000/svg";
// Safari et Chrome sur iOS ("CriOS") ne gèrent pas url() dans backdrop-filter
const refraction = /Chrome\//.test(navigator.userAgent);
const suivis = new Set();
let compteur = 0;

// ---------- Style (suit le mode clair / sombre en direct) ----------
const CSS_VERRE = `
:root {
    --lg-teinte: rgba(255,255,255,.26);
    --lg-teinte-menu: rgba(255,255,255,.26);
    --lg-texte: #0b0b0d;
    --lg-halo: 0 0 6px rgba(255,255,255,.95), 0 1px 2px rgba(255,255,255,.9);
    --lg-ombre:
            inset 1.5px 1.5px 1px -0.5px rgba(255, 255, 255, 1),
            inset -1.5px -1.5px 1px -0.5px rgba(255, 255, 255, 0.85),
            inset 0 0 0 1px rgba(255, 255, 255, 0.35),
            inset 0 0 18px rgba(255, 255, 255, 0.40),
            0 0 0 0.5px rgba(216, 124, 152, 0.18),
            0 14px 36px #d87c9847,
            0 3px 8px #d87c973b;
}
@media (prefers-color-scheme: dark) {
    :root {
        --lg-teinte: rgba(14,14,18,.34);
        --lg-teinte-menu: rgba(14,14,18,.34);
        --lg-texte: #ffffff;
        --lg-halo: 0 1px 3px rgba(0,0,0,.9), 0 0 8px rgba(0,0,0,.7);
        --lg-ombre:
            inset 1.5px 1.5px 1px -0.5px rgba(255,255,255,.65),
            inset -1.5px -1.5px 1px -0.5px rgba(255,255,255,.40),
            inset 0 0 0 1px rgba(255,255,255,.10),
            inset 0 0 18px rgba(255,255,255,.10),
            0 14px 36px rgba(0,0,0,.55),
            0 3px 8px rgba(0,0,0,.35);
    }
}
html .navbar-inner, html .responsive-nav, html .nav-dropdown, html .more-menu, html .popup-content {
    background: var(--lg-teinte) !important;
    border: 1px solid transparent !important;
    box-shadow: var(--lg-ombre) !important;
    -webkit-backdrop-filter: blur(16px) saturate(130%);
    backdrop-filter: var(--lg-filtre, blur(16px) saturate(130%)) !important;
}
html .nav-dropdown, html .more-menu { background: var(--lg-teinte-menu) !important; }
/* Barre du portail moins floue (Safari / Firefox compris) */
html .navbar-inner {
    -webkit-backdrop-filter: blur(9px) saturate(130%);
    backdrop-filter: var(--lg-filtre, blur(9px) saturate(130%)) !important;
}
/* Menus animés (morph) : flou simple constant, pendant ET après l'animation.
   Le filtre SVG (feDisplacementMap) serait recalculé à chaque frame = saccades. */
html .nav-dropdown.morph, html .morph-libre {
    -webkit-backdrop-filter: blur(3px) saturate(130%) !important;
    backdrop-filter: blur(3px) saturate(130%) !important;
}
html .navbar[data-lg]:not(.login-page .navbar) {
    background: linear-gradient(180deg,
        color-mix(in srgb, var(--bg-nb) 80%, transparent),
        color-mix(in srgb, var(--bg-nb) 35%, transparent));
}

/* Reflets : couleurs de ce qui se trouve juste sous la barre */
.lg-reflet {
    position: fixed; pointer-events: none; z-index: 10000;
    opacity: .6;
    -webkit-mask-image: var(--lg-zones), linear-gradient(180deg, transparent, #000 50%, transparent 50%);
    -webkit-mask-composite: source-in;
    mask-image: var(--lg-zones), linear-gradient(180deg, transparent, #000 50%, transparent 50%);
    mask-composite: intersect;
}
body:has(.morph-actif) .lg-reflet { display: none; }
@media (prefers-reduced-transparency: reduce) { .lg-reflet { display: none; } }

/* Lisibilité */
html .nav-dropdown a:not(:hover), html .responsive-nav a:not(:hover):not(.active),
html .notif-title, html .notif-body, html .dropdown-header, html .notif-item-empty,
html .sidebar-footer, html .sidebar-footer a, html .site-version {
    color: var(--lg-texte) !important;
    text-shadow: var(--lg-halo);
}
html .nav-dropdown a, html .responsive-nav a { font-weight: 650; }
html .notif-body { opacity: .82; }
html .dropdown-btn-logout:not(:hover) { color: #c2185b !important; text-shadow: var(--lg-halo); }
@media (prefers-color-scheme: dark) {
    html .dropdown-btn-logout:not(:hover) { color: #ff9dbd !important; }
}

/* Accessibilité : "réduire la transparence" */
@media (prefers-reduced-transparency: reduce) {
    html .navbar-inner, html .responsive-nav, html .nav-dropdown, html .more-menu {
        background: Canvas !important;
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
    }
}`;

// ---------- Carte de déplacement (lentille aux coins arrondis) ----------
// Cache : la carte ne dépend que des dimensions, elle est coûteuse à générer
// (boucle pixel par pixel + toDataURL) et souvent demandée plusieurs fois
// pour la même taille (pré-génération puis finalize de l'animation).
const cacheCartes = new Map();
function creerCarte(w, h, rayon, biseau, courbe = 2) {
    const cle = `${w}x${h}x${Math.round(rayon)}x${Math.round(biseau)}x${courbe}`;
    const enCache = cacheCartes.get(cle);
    if (enCache) return enCache;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    const img = ctx.createImageData(w, h);

    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const px = x + 0.5 - w / 2;
            const py = y + 0.5 - h / 2;
            const qx = Math.abs(px) - (w / 2 - rayon);
            const qy = Math.abs(py) - (h / 2 - rayon);

            // Distance au bord et direction perpendiculaire au bord
            let dist, nx = 0, ny = 0;
            if (qx > 0 && qy > 0) {
                const l = Math.hypot(qx, qy);
                dist = rayon - l;
                nx = qx / l;
                ny = qy / l;
            } else {
                dist = rayon - Math.max(qx, qy);
                if (qx > qy) nx = 1; else ny = 1;
            }

            // Fort au bord, nul au centre
            const t = Math.max(0, Math.min(1, 1 - dist / biseau));
            const m = Math.pow(t, courbe);

            const i = (y * w + x) * 4;
            img.data[i] = 128 - Math.sign(px) * nx * m * 127;
            img.data[i + 1] = 128 - Math.sign(py) * ny * m * 127;
            img.data[i + 2] = 128;
            img.data[i + 3] = 255;
        }
    }
    ctx.putImageData(img, 0, 0);
    const url = canvas.toDataURL();
    if (cacheCartes.size >= 24) cacheCartes.delete(cacheCartes.keys().next().value);
    cacheCartes.set(cle, url);
    return url;
}

// ---------- Filtre SVG ----------
function noeud(nom, attributs, parent) {
    const el = document.createElementNS(NS, nom);
    for (const [cle, valeur] of Object.entries(attributs)) el.setAttribute(cle, valeur);
    parent.appendChild(el);
    return el;
}

async function dessiner(el, forceRedessin = false, tailleCible = null) {
    // Menus animés : flou simple constant géré en CSS, aucun filtre SVG à générer
    if (el.matches(".morph-libre, .nav-dropdown.morph")) return;
    // Menu fermé : rien à recalculer
    if (el.matches(".morph:not(.morph-actif), .morph-libre:not(.morph-actif)")) return;

    const w = Math.round(tailleCible?.w || el.offsetWidth);
    const h = Math.round(tailleCible?.h || el.offsetHeight);
    if (!w || !h) return;

    const r = REGLAGES[el.matches(".navbar") ? "accueil" : el.matches(".nav-dropdown, .more-menu") ? "menu" : "barre"];
    const rayon = Math.min(tailleCible?.r ?? (parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0), w / 2, h / 2);
    const cleTaille = `${w}x${h}x${Math.round(rayon)}`;

    // Si le filtre correspond déjà exactement à ces dimensions, on ne recalcule pas (évite le flash)
    if (!forceRedessin && el.dataset.lgTaille === cleTaille && el.dataset.lgFiltre) {
        if (el.classList.contains("morph-pret-retrait")) {
            el.classList.remove("morph-bouge", "morph-pret-retrait");
        }
        return;
    }

    const biseau = Math.min(r.biseau, Math.min(w, h) * 0.48);
    // Au-delà de la largeur du biseau, l'image se replie sur elle-même (petites rayures)
    const force = Math.min(r.force, biseau * (r.intensite ?? INTENSITE));

    let svg = document.getElementById("mm-liquid-svg");
    if (!svg) {
        svg = noeud("svg", { id: "mm-liquid-svg", width: 0, height: 0, "aria-hidden": "true" }, document.body);
        svg.style.position = "absolute";
    }

    // La carte est chargée AVANT de remplacer l'ancien filtre (sinon : flash)
    const carte = creerCarte(w, h, rayon, biseau, r.courbe);
    const id = `mm-liquid-${++compteur}`;
    el.dataset.lg = id;
    const image = new Image();
    image.src = carte;
    await image.decode().catch(() => { });
    if (el.dataset.lg !== id) return; // un calcul plus récent a pris le relais

    const ancien = el.dataset.lgFiltre;
    el.dataset.lgFiltre = id;
    el.dataset.lgTaille = cleTaille;

    const zone = { x: 0, y: 0, width: w, height: h };
    const filtre = noeud("filter", {
        id, ...zone,
        filterUnits: "userSpaceOnUse",
        "color-interpolation-filters": "sRGB",
    }, svg);

    noeud("feImage", { ...zone, href: carte, preserveAspectRatio: "none", result: "carte" }, filtre);
    noeud("feGaussianBlur", { in: "SourceGraphic", stdDeviation: r.flou, edgeMode: "duplicate", result: "flou" }, filtre);

    noeud("feDisplacementMap", {
        in: "flou", in2: "carte", scale: force,
        xChannelSelector: "R", yChannelSelector: "G", result: "deforme",
    }, filtre);
    // Lisse les marches d'escalier laissées par la déformation
    noeud("feGaussianBlur", { in: "deforme", stdDeviation: 0.8, edgeMode: "duplicate" }, filtre);

    el.style.setProperty("--lg-filtre", `url(#${id})`);

    // On retire le flou de transition une fois le nouveau filtre SVG appliqué
    if (el.classList.contains("morph-pret-retrait")) {
        requestAnimationFrame(() => {
            el.classList.remove("morph-bouge", "morph-pret-retrait");
        });
    }

    if (ancien) {
        // Laisse une frame au navigateur pour basculer sur le nouveau filtre avant de supprimer l'ancien
        requestAnimationFrame(() => document.getElementById(ancien)?.remove());
    }
}

// ---------- Reflets ----------
// Le calque dépasse sous la barre : il "voit" ce qui est dessous et le remonte sur le bord
const reflets = new Map();

// Un "objet" = image, vidéo, ou fond nettement coloré (pas le fond de page ni le texte)
function estColore(el) {
    if (el.matches("img, video, canvas")) return true;
    const st = getComputedStyle(el);
    if (st.backgroundImage.includes("url(")) return true;
    const [r, g, b, a = 1] = (st.backgroundColor.match(/[\d.]+/g) || [0, 0, 0, 0]).map(Number);
    return a > 0.4 && Math.max(r, g, b) - Math.min(r, g, b) > 60;
}

// Portions horizontales (en px dans le calque) où un objet passe juste sous la barre
function zonesColorees(barre, gauche, largeur, y) {
    const zones = [];
    for (let x = gauche + 4; x < gauche + largeur; x += 16) {
        const objet = document.elementsFromPoint(x, y).find(el =>
            !barre.contains(el) && !el.contains(barre) && el !== document.body && el !== document.documentElement && estColore(el));
        if (!objet) continue;
        const o = objet.getBoundingClientRect();
        const debut = Math.max(0, o.left - gauche), fin = Math.min(largeur, o.right - gauche);
        const derniere = zones[zones.length - 1];
        if (derniere && debut <= derniere[1] + 24) derniere[1] = Math.max(derniere[1], fin);
        else zones.push([debut, fin]);
    }
    return zones;
}

function placerReflets() {
    for (const [barre, calque] of reflets) {
        if (!barre.isConnected) {
            calque.remove();
            document.getElementById(calque.dataset.filtre)?.remove();
            reflets.delete(barre);
            continue;
        }
        const b = barre.getBoundingClientRect();
        const marge = Math.min(parseFloat(getComputedStyle(barre).borderBottomLeftRadius) || 0, b.height / 2) * 0.5;
        const w = Math.round(b.width - marge * 2), H = HAUTEUR_REFLET;
        const zones = w > 0 && b.height ? zonesColorees(barre, b.left + marge, w, b.bottom + 5) : [];
        // Rien de coloré dessous : aucun reflet
        calque.style.display = zones.length ? "" : "none";
        if (!zones.length) continue;
        calque.style.setProperty("--lg-zones", `linear-gradient(90deg, transparent, ${zones.map(([d, f]) =>
            `transparent ${d}px, #000 ${d + 14}px, #000 ${f - 14}px, transparent ${f}px`).join(", ")}, transparent)`);
        Object.assign(calque.style, {
            left: `${b.left + marge}px`, top: `${b.bottom - H}px`, width: `${w}px`, height: `${H * 2}px`,
        });
        if (calque.dataset.largeur === String(w)) continue;
        calque.dataset.largeur = w;

        let svg = document.getElementById("mm-reflet-svg");
        if (!svg) {
            svg = noeud("svg", { id: "mm-reflet-svg", width: 0, height: 0, "aria-hidden": "true" }, document.body);
            svg.style.position = "absolute";
        }
        document.getElementById(calque.dataset.filtre)?.remove();
        const id = `mm-reflet-${++compteur}`;
        calque.dataset.filtre = id;
        const zone = { x: 0, y: 0, width: w, height: H * 2 };
        const filtre = noeud("filter", { id, ...zone, filterUnits: "userSpaceOnUse", "color-interpolation-filters": "sRGB" }, svg);
        noeud("feOffset", { in: "SourceGraphic", dy: -H }, filtre);
        noeud("feGaussianBlur", { stdDeviation: 5, edgeMode: "duplicate" }, filtre);
        noeud("feColorMatrix", { type: "saturate", values: 1.15 }, filtre);
        calque.style.backdropFilter = `url(#${id})`;
    }
}

function ajouterReflets() {
    document.querySelectorAll(BARRES).forEach(barre => {
        // .navbar qui contient .navbar-inner : un seul reflet, sur la barre visible
        if (reflets.has(barre) || barre.querySelector(".navbar-inner")) return;
        const calque = document.createElement("div");
        calque.className = "lg-reflet";
        calque.setAttribute("aria-hidden", "true");
        document.body.appendChild(calque);
        reflets.set(barre, calque);
        tailles.observe(barre, { box: "border-box" });
        requestAnimationFrame(placerReflets);
    });
}
let prevu = 0;
function prevoirReflets() {
    prevu ||= requestAnimationFrame(() => { prevu = 0; placerReflets(); });
}
window.addEventListener("scroll", prevoirReflets, { passive: true, capture: true });
window.addEventListener("resize", prevoirReflets);
document.addEventListener("load", prevoirReflets, true); // images chargées après coup

// ---------- Démarrage ----------
// Envoyé par les menus une fois leur transformation terminée
document.addEventListener("lg:redessiner", e => {
    const el = e.target;
    if (refraction) {
        dessiner(el, true, e.detail);
    } else {
        el.classList.remove("morph-bouge", "morph-pret-retrait");
    }
});

const tailles = refraction && new ResizeObserver(entrees => {
    requestAnimationFrame(() => entrees.forEach(e => {
        if (!e.target.matches(".morph-bouge")) dessiner(e.target);
    }));
    // Pendant l'animation d'un menu, les reflets sont masqués (CSS) : n'y passe pas de temps
    if (!document.querySelector(".morph-bouge")) requestAnimationFrame(placerReflets);
});

export function initLiquidGlassForChromium() {
    if (!document.getElementById("mm-liquid-css")) {
        const style = document.createElement("style");
        style.id = "mm-liquid-css";
        style.textContent = CSS_VERRE;
        document.head.appendChild(style);
    }
    if (!refraction) return;

    document.querySelectorAll(SELECTEUR).forEach(el => {
        if (suivis.has(el)) return;
        suivis.add(el);
        tailles.observe(el, { box: "border-box" });
    });
    ajouterReflets();
    prevoirReflets();
}

// La navbar et la sidebar arrivent par fetch : on surveille leur arrivée
// en ignorant les nœuds SVG / reflets ajoutés par liquid-glass lui-même (évite les boucles)
function demarrer() {
    initLiquidGlassForChromium();
    new MutationObserver(mutations => {
        const pertinent = mutations.some(m =>
            [...m.addedNodes].some(n =>
                n.nodeType === 1 &&
                !n.matches?.("svg, filter, feImage, feGaussianBlur, feDisplacementMap, feOffset, feColorMatrix, .lg-reflet") &&
                (n.matches?.(SELECTEUR) || n.querySelector?.(SELECTEUR))
            )
        );
        if (pertinent) initLiquidGlassForChromium();
    }).observe(document.body, { childList: true, subtree: true });
}

if (document.body) demarrer();
else document.addEventListener("DOMContentLoaded", demarrer);