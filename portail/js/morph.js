/* Un bouton se transforme en son menu (ressorts "liquides") */
const CSS = `
html .morph-libre {
    position: fixed; display: block; margin: 0; padding: 0; min-width: 0; max-height: none;
    box-sizing: border-box; overflow: hidden; corner-shape: round; scrollbar-gutter: auto;
    opacity: 0; visibility: hidden; pointer-events: none;
    transform: none !important; transition: none !important;
}
html .morph-libre.morph-actif { opacity: 1; visibility: visible; pointer-events: auto; }
html .morph-libre.morph-bouge {
    backdrop-filter: blur(10px) saturate(130%) !important;
    -webkit-backdrop-filter: blur(10px) saturate(130%) !important;
}
.morph-dedans { position: absolute; top: 0; box-sizing: border-box; display: flex; flex-direction: column; }
.morph-bouton { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; }
.morph-bouton > * { flex: none; margin: 0 !important; }
html .morph-source { visibility: hidden !important; }
`;

export function transformer(btn, menu, { largeur, placer, style = {}, rayon = 28, tiroir = false }) {
    if (!document.getElementById("morph-libre-css")) {
        const feuille = document.createElement("style");
        feuille.id = "morph-libre-css";
        feuille.textContent = CSS;
        document.head.appendChild(feuille);
    }

    const dedans = document.createElement("div");
    dedans.className = "morph-dedans";
    Object.assign(dedans.style, style);
    dedans.append(...menu.childNodes);
    const copie = document.createElement("div");
    copie.className = "morph-bouton";
    menu.append(dedans, copie);
    menu.classList.add("morph-libre");
    btn.setAttribute("aria-expanded", "false");

    // [valeur, vitesse, cible, raideur, frein]
    const ressort = (raideur, frein) => ({ x: 0, v: 0, c: 0, raideur, frein });
    const s = {
        x: ressort(280, 26), y: ressort(260, 25),
        w: ressort(340, 23), h: ressort(210, 19),
        r: ressort(150, 22), p: ressort(230, 30),
    };
    const ecoute = new AbortController();
    const options = { signal: ecoute.signal };
    let ouvert = false, image = null, avant = 0, depart;

    const borne = v => Math.max(0, Math.min(1, v));

    function dessiner() {
        const p = borne(s.p.x);
        const w = Math.max(20, s.w.x), h = Math.max(20, s.h.x);
        Object.assign(menu.style, {
            left: `${s.x.x}px`, top: `${s.y.x}px`, right: "auto", bottom: "auto",
            width: `${w}px`, height: `${h}px`,
            borderRadius: `${Math.max(0, Math.min(s.r.x, w / 2, h / 2))}px`,
        });
        copie.style.opacity = borne(1 - p * 2.5);
        copie.style.filter = `blur(${p * 8}px)`;
        const t = borne((p - 0.3) / 0.7);
        dedans.style.opacity = t;
        dedans.style.filter = t < 1 ? `blur(${(1 - t) * 8}px)` : "none";
        dedans.style.transform = `scale(${0.8 + 0.2 * t})`;
    }

    let relais = null; // fondu entre le menu refermé et le vrai bouton

    function annulerRelais() {
        relais?.cancel();
        relais = null;
        menu.style.removeProperty("backdrop-filter");
        menu.style.removeProperty("-webkit-backdrop-filter");
    }

    function finir() {
        menu.classList.remove("morph-actif", "morph-bouge");
        annulerRelais();
    }

    function rendreLeBouton() {
        if (relais || !menu.classList.contains("morph-actif")) return;
        // Sans ça, le bouton apparaît flouté sous le menu
        menu.style.setProperty("backdrop-filter", "none", "important");
        menu.style.setProperty("-webkit-backdrop-filter", "none", "important");
        btn.classList.remove("morph-source");
        relais = menu.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: "ease-out", fill: "forwards" });
        relais.onfinish = finir;
    }

    function terminer() {
        cancelAnimationFrame(image);
        for (const a of Object.values(s)) { a.x = a.c; a.v = 0; }
        dessiner();
        menu.classList.remove("morph-bouge");
        menu.style.overflowY = ouvert && dedans.offsetHeight > s.h.x + 1 ? "auto" : "hidden";
        if (ouvert) menu.dispatchEvent(new CustomEvent("lg:redessiner", { bubbles: true }));
        else rendreLeBouton();
    }

    function animer(maintenant) {
        const dt = Math.max(0, Math.min((maintenant - avant) / 1000, 0.032)) / 4;
        avant = maintenant;
        let repos = true;
        for (const [nom, a] of Object.entries(s)) {
            for (let i = 0; i < 4; i++) {
                a.v += (a.raideur * (a.c - a.x) - a.frein * a.v) * dt;
                a.x += a.v * dt;
            }
            const seuil = nom === "p" ? 0.005 : 0.4;
            if (Math.abs(a.c - a.x) > seuil || Math.abs(a.v) > seuil * 10) repos = false;
        }
        if (repos) return terminer();
        dessiner();
        // Presque revenu à la taille du bouton : on commence déjà le fondu
        if (!ouvert && s.p.x < 0.08 && Math.abs(s.w.x - s.w.c) < 3 && Math.abs(s.h.x - s.h.c) < 3) rendreLeBouton();
        image = requestAnimationFrame(animer);
    }

    function viser() {
        const l = ouvert ? Math.min(largeur(), window.innerWidth - 16) : depart.width;
        let cible = { left: depart.left, top: depart.top, h: depart.height };
        if (ouvert && tiroir) {
            cible = { left: window.innerWidth - l, top: 0, h: window.innerHeight };
        } else if (ouvert) {
            const h = Math.min(dedans.offsetHeight, window.innerHeight - 16);
            cible = { ...placer(depart, l, h), h };
            cible.left = Math.max(8, Math.min(cible.left, window.innerWidth - l - 8));
            cible.top = Math.max(8, Math.min(cible.top, window.innerHeight - h - 8));
        }
        s.x.c = cible.left;
        s.y.c = cible.top;
        s.w.c = l;
        s.h.c = cible.h;
        s.r.c = ouvert ? (tiroir ? 0 : Math.min(rayon, l / 2)) : depart.height / 2;
        s.p.c = ouvert ? 1 : 0;
    }

    function lancer() {
        menu.classList.add("morph-bouge");
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return terminer();
        cancelAnimationFrame(image);
        avant = performance.now();
        image = requestAnimationFrame(animer);
    }

    function basculer(etat) {
        if (etat === ouvert) return;
        ouvert = etat;
        btn.setAttribute("aria-expanded", String(etat));
        annulerRelais();
        menu.style.pointerEvents = etat ? "" : "none";
        // Fermeture sans rebond ; l'ouverture garde l'effet "goutte"
        for (const a of Object.values(s)) {
            a.freinOuverture ??= a.frein;
            a.frein = etat ? a.freinOuverture : 2 * Math.sqrt(a.raideur);
        }

        if (!menu.classList.contains("morph-actif")) {
            depart = btn.getBoundingClientRect();
            Object.assign(s.x, { x: depart.left });
            Object.assign(s.y, { x: depart.top });
            s.w.x = depart.width;
            s.h.x = depart.height;
            s.r.x = depart.height / 2;
            s.p.x = 0;

            const clone = document.createElement("div");
            clone.className = btn.className;
            clone.innerHTML = btn.innerHTML;
            clone.querySelectorAll("[id]").forEach(el => el.removeAttribute("id"));
            clone.style.width = `${depart.width}px`;
            clone.style.height = `${depart.height}px`;
            if (!tiroir) copie.replaceChildren(clone);
        }
        const l = Math.min(largeur(), window.innerWidth - 16);
        dedans.style.width = `${l}px`;
        dedans.style.left = "0";
        menu.style.overflow = "hidden";
        viser();
        menu.classList.add("morph-actif");
        if (!tiroir) btn.classList.add("morph-source");
        dessiner();
        lancer();
    }

    const fermerNet = () => { if (menu.classList.contains("morph-actif")) { basculer(false); terminer(); finir(); } };

    if (!tiroir) {
        btn.addEventListener("click", e => { e.stopPropagation(); basculer(true); }, options);
        document.addEventListener("click", e => {
            if (!menu.contains(e.target)) basculer(false);
        }, options);
    }
    document.addEventListener("keydown", e => { if (e.key === "Escape" && !tiroir) basculer(false); }, options);
    window.addEventListener("resize", fermerNet, options);

    // Des liens peuvent apparaître après coup : le menu s'adapte
    const taille = new ResizeObserver(() => { if (ouvert) { viser(); lancer(); } });
    taille.observe(dedans);

    return {
        basculer,
        detruire() {
            cancelAnimationFrame(image);
            ecoute.abort();
            taille.disconnect();
            btn.classList.remove("morph-source");
            menu.remove();
        },
    };
}
