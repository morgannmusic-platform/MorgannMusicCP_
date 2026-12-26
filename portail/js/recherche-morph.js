/* La barre de recherche des sorties : un rond loupe qui se déplie (ressorts) */
const barre = document.querySelector(".filter-bar");
const T = 46; // taille du rond

const css = document.createElement("style");
css.textContent = `
.rm-boite { position: relative; }
.rm-boite > .filter-bar { margin: 0 !important; }
.rm-rond { position: absolute; top: 0; left: 0; width: ${T}px; height: ${T}px; padding: 0; border-radius: 50%;
    display: grid; place-items: center; cursor: pointer; color: #c2185b; background: #fff;
    border: 1px solid #f6c9d8; box-shadow: 0 6px 18px #d87c9840; z-index: 2; }
@media (prefers-color-scheme: dark) { .rm-rond { color: #ff9dbd; background: #1c1418; border-color: #4a2a36; } }
`;
document.head.appendChild(css);

const boite = document.createElement("div");
boite.className = "rm-boite";
boite.style.marginBottom = getComputedStyle(barre).marginBottom;
barre.before(boite);
const rond = document.createElement("button");
rond.type = "button";
rond.className = "rm-rond";
rond.setAttribute("aria-label", "Rechercher");
rond.setAttribute("aria-expanded", "false");
rond.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>`;
boite.append(barre, rond);

const ressort = (k) => ({ x: 0, v: 0, c: 0, k });
const s = { w: ressort(300), h: ressort(190) };
let ouvert = false, image, avant;

function dessiner() {
    const W = boite.offsetWidth, H = barre.offsetHeight;
    const pw = s.w.x, ph = Math.max(0, s.h.x);
    const w = T + (W - T) * pw, h = T + (H - T) * ph;
    const r = Math.max(14, (T / 2) * (1 - pw));
    barre.style.clipPath = `inset(0 ${Math.max(0, W - w)}px ${Math.max(0, H - h)}px 0 round ${r}px)`;
    boite.style.height = `${h}px`;
    const p = Math.max(0, Math.min(1, pw));
    barre.style.opacity = Math.min(1, p * 2);
    rond.style.opacity = Math.max(0, 1 - p * 2.5);
}

function terminer() {
    s.w.x = s.w.c; s.h.x = s.h.c;
    s.w.v = s.h.v = 0;
    dessiner();
    if (ouvert) {
        barre.style.clipPath = barre.style.opacity = boite.style.height = "";
    } else {
        barre.style.visibility = "hidden";
    }
}

function animer(t) {
    const dt = Math.max(0, Math.min((t - avant) / 1000, 0.032)) / 4;
    avant = t;
    let repos = true;
    for (const a of Object.values(s)) {
        // petit rebond à l'ouverture, aucun à la fermeture
        const frein = 2 * Math.sqrt(a.k) * (ouvert ? 0.72 : 1);
        for (let i = 0; i < 4; i++) {
            a.v += (a.k * (a.c - a.x) - frein * a.v) * dt;
            a.x += a.v * dt;
        }
        if (Math.abs(a.c - a.x) > 0.003 || Math.abs(a.v) > 0.03) repos = false;
    }
    if (repos) return terminer();
    dessiner();
    image = requestAnimationFrame(animer);
}

function basculer(etat) {
    if (etat === ouvert) return;
    ouvert = etat;
    rond.setAttribute("aria-expanded", String(etat));
    rond.style.pointerEvents = etat ? "none" : "";
    rond.tabIndex = etat ? -1 : 0;
    barre.style.visibility = "";
    s.w.c = s.h.c = etat ? 1 : 0;
    cancelAnimationFrame(image);
    if (etat) document.getElementById("search-input").focus({ preventScroll: true });
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return terminer();
    dessiner();
    avant = performance.now();
    image = requestAnimationFrame(animer);
}

// On ne replie pas la barre tant qu'une recherche ou un filtre est actif
const vide = () => !document.getElementById("search-input").value
    && document.getElementById("status-filter").value === "all"
    && document.getElementById("sort-order").value === "desc";

rond.addEventListener("click", e => { e.stopPropagation(); basculer(true); });
document.addEventListener("click", e => { if (!barre.contains(e.target) && vide()) basculer(false); });
document.addEventListener("keydown", e => {
    if (e.key === "Escape" && ouvert && vide()) { basculer(false); rond.focus(); }
});
window.addEventListener("resize", () => { if (!ouvert) dessiner(); });

terminer(); // fermée au chargement
