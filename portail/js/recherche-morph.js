/* La barre de recherche des sorties : un rond de verre qui se déplie (ressorts).
   C'est la barre elle-même qui change de taille : son ombre n'est jamais découpée. */
const barre = document.querySelector(".filter-bar");
const T = 46; // taille du rond

const css = document.createElement("style");
css.textContent = `
.rm-boite { position: relative; }
html .filter-bar.rm-barre {
    position: relative; display: block; box-sizing: border-box; margin: 0; padding: 0;
    background: var(--lg-teinte, var(--card)) !important;
    border: 1px solid transparent;
    box-shadow: var(--lg-ombre, var(--shadow)) !important;
    -webkit-backdrop-filter: blur(16px) saturate(130%);
    backdrop-filter: var(--lg-filtre, blur(16px) saturate(130%)) !important;
    transition: transform .3s !important;
}
.rm-dedans { display: flex; flex-wrap: wrap; gap: 15px; align-items: center; padding: 12px; box-sizing: border-box; }
.rm-rond { position: absolute; top: 0; left: 0; width: ${T - 2}px; height: ${T - 2}px; padding: 0; border: 0;
    border-radius: 50%; background: none; display: grid; place-items: center; cursor: pointer; }
.rm-rond svg { width: 19px; height: 19px; fill: var(--p); }
`;
document.head.appendChild(css);

const boite = document.createElement("div");
boite.className = "rm-boite";
boite.style.marginBottom = getComputedStyle(barre).marginBottom;
barre.before(boite);
boite.append(barre);

const dedans = document.createElement("div");
dedans.className = "rm-dedans";
dedans.append(...barre.childNodes);

const rond = document.createElement("button");
rond.type = "button";
rond.className = "rm-rond";
rond.setAttribute("aria-label", "Rechercher");
rond.setAttribute("aria-expanded", "false");
// même loupe que dans le champ de recherche
rond.innerHTML = `<svg viewBox="0 0 24 24"><path d="M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/></svg>`;
barre.append(dedans, rond);
barre.classList.add("rm-barre");

const ressort = (k) => ({ x: 0, v: 0, c: 0, k });
const s = { w: ressort(300), h: ressort(190) };
let ouvert = false, anime = false, image, avant;
let fermerMenu; // ferme le menu de filtre ouvert

// Demande à liquid-glass.js la réfraction à la taille actuelle
const verre = () => barre.dispatchEvent(new CustomEvent("lg:redessiner", { bubbles: true }));

function dessiner() {
    const W = boite.offsetWidth;
    dedans.style.width = `${W - 2}px`; // le contenu garde sa largeur : rien ne saute
    const H = dedans.offsetHeight + 2;
    const pw = s.w.x, ph = Math.max(0, s.h.x);
    const h = T + (H - T) * ph;
    Object.assign(barre.style, {
        width: `${T + (W - T) * pw}px`,
        height: `${h}px`,
        borderRadius: `${T / 2 + (50 - T / 2) * Math.max(0, Math.min(1, pw))}px`,
        overflow: "hidden",
    });
    boite.style.height = `${h}px`;
    const p = Math.max(0, Math.min(1, pw));
    dedans.style.opacity = Math.max(0, (p - 0.3) / 0.7);
    rond.style.opacity = Math.max(0, 1 - p * 2.5);
}

function terminer() {
    anime = false;
    s.w.x = s.w.c; s.h.x = s.h.c;
    s.w.v = s.h.v = 0;
    dessiner();
    if (ouvert) {
        for (const nom of ["width", "height", "border-radius", "overflow"]) barre.style.removeProperty(nom);
        dedans.style.width = dedans.style.opacity = boite.style.height = "";
    } else {
        dedans.style.visibility = "hidden";
    }
    verre();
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
    anime = true;
    if (!etat) fermerMenu?.(true);
    rond.setAttribute("aria-expanded", String(etat));
    rond.style.pointerEvents = etat ? "none" : "";
    rond.tabIndex = etat ? -1 : 0;
    dedans.style.visibility = "";
    barre.style.removeProperty("--lg-filtre"); // flou simple pendant le mouvement
    s.w.c = s.h.c = etat ? 1 : 0;
    cancelAnimationFrame(image);
    if (etat) document.getElementById("search-input").focus({ preventScroll: true });
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return terminer();
    dessiner();
    avant = performance.now();
    image = requestAnimationFrame(animer);
}

// On ne replie pas la barre tant qu'une recherche ou un filtre est actif
const vide = () => {
    const search = document.getElementById("search-input");
    const status = document.getElementById("status-filter");
    const privacy = document.getElementById("privacy-filter");
    const sort = document.getElementById("sort-order");
    return (!search || !search.value)
        && (!status || status.value === "all")
        && (!privacy || privacy.value === "all")
        && (!sort || sort.value === "desc");
};

rond.addEventListener("click", e => { e.stopPropagation(); basculer(true); });
// On regarde où l'appui a COMMENCÉ : le bouton de filtre devient un menu sous le doigt,
// donc le navigateur attribue ensuite le clic à la page et non à la barre
let appuiInterne = false;
const dansFiltres = el => barre.contains(el) || !!el.closest(".rm-menu");
document.addEventListener("pointerdown", e => {
    // Menu ouvert : un clic à côté ferme seulement le menu, pas la barre
    appuiInterne = dansFiltres(e.target) || !!barre.querySelector('[aria-expanded="true"].rm-choix');
}, true);
document.addEventListener("click", e => {
    const interne = dansFiltres(e.target) || (e.detail > 0 && appuiInterne);
    if (!interne && vide()) basculer(false);
});
document.addEventListener("keydown", e => {
    // Échap ferme d'abord un menu de filtre ouvert, puis la barre
    if (e.key === "Escape" && ouvert && vide() && !barre.querySelector('[aria-expanded="true"].rm-choix')) { basculer(false); rond.focus(); }
});
window.addEventListener("resize", () => {
    if (anime) return;
    if (!ouvert) dessiner();
    else verre();
});

terminer(); // fermée au chargement

// ---------- Filtres : menus en verre (Chromium ; ailleurs, liste d'origine) ----------
if (/Chrome\//.test(navigator.userAgent)) {
    const style = document.createElement("style");
    style.textContent = `
/* Champ et boutons : pastilles de verre au lieu d'aplats */
html .rm-barre .filter-input, html .rm-barre .rm-choix {
    background: linear-gradient(160deg, rgba(255,255,255,.45), rgba(255,255,255,.08) 55%, rgba(255,255,255,.25));
    border-color: transparent;
    box-shadow: inset 1px 1px 1px rgba(255,255,255,.95), inset -1px -1px 1px rgba(255,255,255,.6), 0 4px 12px #d87c9830; }
html .rm-barre .filter-input:focus, html .rm-barre .rm-choix:focus-visible { border-color: var(--primary); }
.rm-choix { display: inline-flex; align-items: center; gap: 8px; }
.rm-choix::after { content: ""; width: 6px; height: 6px; margin-top: -3px;
    border: solid currentColor; border-width: 0 2px 2px 0; transform: rotate(45deg); }
.rm-menu { position: fixed; z-index: 10005; box-sizing: border-box; padding: 0; overflow: hidden;
    overscroll-behavior: contain;
    background: linear-gradient(160deg, rgba(255,255,255,.28), rgba(255,255,255,0) 45%, rgba(255,255,255,.12)), var(--lg-teinte, var(--card));
    box-shadow: var(--lg-ombre, var(--shadow));
    -webkit-backdrop-filter: blur(10px) saturate(180%);
    backdrop-filter: var(--lg-filtre, blur(10px)) saturate(180%) brightness(1.06); }
.rm-menu[hidden] { display: none; }
.rm-liste { box-sizing: border-box; padding: 8px; }
.rm-label { position: absolute; top: 0; left: 0; display: flex; align-items: center; justify-content: center;
    gap: 8px; white-space: nowrap; pointer-events: none; }
.rm-label::after { content: ""; width: 6px; height: 6px; margin-top: -3px;
    border: solid currentColor; border-width: 0 2px 2px 0; transform: rotate(45deg); }
.rm-menu button { display: block; width: 100%; padding: 10px 14px; border: 0; border-radius: 20px;
    background: none; cursor: pointer; font-family: inherit; font-size: 14px; font-weight: 650; text-align: left;
    color: var(--lg-texte, var(--text-main)); text-shadow: var(--lg-halo, none); }
.rm-menu button:hover, .rm-menu button[aria-current="true"] { background: #FC8FB0; color: #fff; text-shadow: none; }
`;
    document.head.appendChild(style);

    let actif = null; // { bouton, menu } : un seul menu ouvert à la fois
    const reduit = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
    const boite2 = (left, top, width, height, rayon) => ({
        left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`, borderRadius: `${rayon}px`,
    });
    const fondu = (el, de, vers, duree, delai = 0) =>
        el.animate([{ opacity: de }, { opacity: vers }], { duration: duree, delay: delai, fill: "both" });
    const arreter = menu => menu.getAnimations({ subtree: true }).forEach(a => a.cancel());

    // Copie le texte du bouton dans le menu : c'est lui qui se transforme
    function habiller(bouton, menu) {
        const label = menu.querySelector(".rm-label"), st = getComputedStyle(bouton);
        label.textContent = bouton.textContent;
        Object.assign(label.style, {
            font: st.font, color: st.color,
            width: `${bouton.offsetWidth}px`, height: `${bouton.offsetHeight}px`
        });
        return label;
    }

    fermerMenu = (net = false) => {
        if (!actif) return;
        const { bouton, menu } = actif;
        actif = null;
        bouton.setAttribute("aria-expanded", "false");
        menu.style.pointerEvents = "none";
        const finir = () => {
            if (actif?.menu === menu) return;
            menu.hidden = true;
            bouton.style.visibility = "";
        };
        const de = menu.getBoundingClientRect();
        const rayon = getComputedStyle(menu).borderTopLeftRadius;
        arreter(menu);
        if (net || reduit()) return finir();
        // Retour exactement sur le bouton (taille relue : son texte a pu changer)
        const r = bouton.getBoundingClientRect();
        const label = habiller(bouton, menu);
        fondu(menu.querySelector(".rm-liste"), 1, 0, 110);
        fondu(label, 0, 1, 160, 80);
        const fin = boite2(r.left, r.top, r.width, r.height, r.height / 2);
        menu.animate([boite2(de.left, de.top, de.width, de.height, parseFloat(rayon)), fin],
            { duration: 260, easing: "cubic-bezier(.3, .8, .3, 1)", fill: "forwards" }).onfinish = finir;
    };

    function ouvrirMenu(bouton, menu) {
        fermerMenu(true);
        arreter(menu);
        const r = bouton.getBoundingClientRect();
        const liste = menu.querySelector(".rm-liste");
        const l = Math.min(Math.max(240, r.width), innerWidth - 16);
        menu.hidden = false;
        menu.style.pointerEvents = "";
        liste.style.width = `${l}px`;
        const h = Math.min(liste.offsetHeight, innerHeight - 16);
        const left = Math.max(8, Math.min(r.left + (r.width - l) / 2, innerWidth - l - 8));
        const top = Math.max(8, Math.min(r.top, innerHeight - h - 8));
        // Décalages par rapport au bouton, pour le suivre pendant le défilement
        actif = { bouton, menu, dx: left - r.left, dy: top - r.top };
        bouton.setAttribute("aria-expanded", "true");
        const label = habiller(bouton, menu);
        bouton.style.visibility = "hidden";
        menu.scrollTop = 0;
        const fin = boite2(left, top, l, h, 26);
        Object.assign(menu.style, fin, { overflowY: "hidden" });
        menu.dispatchEvent(new CustomEvent("lg:redessiner", { bubbles: true, detail: { w: l, h, r: 26 } }));
        const ouvert = () => { menu.style.overflowY = "auto"; };
        if (reduit()) { label.style.opacity = 0; return ouvert(); }
        label.style.opacity = "";
        fondu(label, 1, 0, 140);
        fondu(liste, 0, 1, 220, 100);
        menu.animate([boite2(r.left, r.top, r.width, r.height, r.height / 2), fin],
            { duration: 420, easing: "cubic-bezier(.3, 1.3, .5, 1)" }).onfinish = ouvert;
    }

    // Le menu suit son bouton ; il se ferme dès que celui-ci commence à sortir de l'écran
    function suivre(e) {
        if (!actif || e?.target === actif.menu) return;
        const { bouton, menu, dx, dy } = actif;
        const r = bouton.getBoundingClientRect();
        if (r.top < 0 || r.bottom > innerHeight) return fermerMenu();
        menu.style.left = `${r.left + dx}px`;
        menu.style.top = `${r.top + dy}px`;
    }

    barre.querySelectorAll("select.filter-select").forEach(select => {
        const bouton = document.createElement("button");
        bouton.type = "button";
        bouton.className = "filter-select rm-choix";
        bouton.textContent = select.selectedOptions[0].text;
        bouton.setAttribute("aria-expanded", "false");
        select.style.display = "none"; // reste la source de la valeur pour sorties.js
        select.after(bouton);

        const menu = document.createElement("div");
        menu.className = "rm-menu";
        menu.hidden = true;
        const liste = document.createElement("div");
        liste.className = "rm-liste";
        const label = document.createElement("span");
        label.className = "rm-label";
        label.setAttribute("aria-hidden", "true");
        menu.append(liste, label);
        for (const option of select.options) {
            const choix = document.createElement("button");
            choix.type = "button";
            choix.textContent = option.text;
            choix.setAttribute("aria-current", String(option.selected));
            choix.addEventListener("click", () => {
                select.value = option.value;
                bouton.textContent = option.text;
                menu.querySelectorAll(".rm-liste button").forEach(b => b.setAttribute("aria-current", String(b === choix)));
                select.dispatchEvent(new Event("change"));
                fermerMenu(); // après le filtrage, pour viser la place finale du bouton
            });
            liste.append(choix);
        }
        document.body.append(menu);
        bouton.addEventListener("click", () => actif?.menu === menu ? fermerMenu() : ouvrirMenu(bouton, menu));
    });

    document.addEventListener("click", e => {
        if (actif && !e.target.closest(".rm-menu, .rm-choix")) fermerMenu();
    });
    document.addEventListener("keydown", e => { if (e.key === "Escape") fermerMenu(); });
    window.addEventListener("scroll", suivre, { passive: true, capture: true });
    window.addEventListener("resize", () => suivre());
}
