/* Un bouton se transforme en son menu (ressorts "liquides") */
const CSS = `
html .morph-libre {
    position: fixed; display: block; margin: 0; padding: 0; min-width: 0; max-height: none;
    box-sizing: border-box; overflow: hidden; corner-shape: round; scrollbar-gutter: auto;
    opacity: 0; visibility: hidden; pointer-events: none;
    transform: none !important; transition: none !important;
}
html .morph-libre.morph-actif { opacity: 1; visibility: visible; pointer-events: auto; }
/* Le défilement est à l'intérieur : la copie du bouton ne bouge donc jamais */
.morph-defile { position: absolute; inset: 0; overflow: hidden; overscroll-behavior: none; border-radius: inherit; scrollbar-width: none; }
/* Scrollbar native masquée : le défilement reste possible mais ne décale jamais le contenu */
.morph-defile::-webkit-scrollbar { display: none; width: 0; height: 0; }
/* Curseur surcalque : discret, par-dessus les liens (qui restent visibles en dessous) */
.morph-piste { position: absolute; top: 6px; bottom: 6px; right: 4px; width: 4px; pointer-events: none; opacity: 0; }
.morph-piste-thumb { position: absolute; left: 0; right: 0; top: 0; border-radius: 999px; background: rgba(128,128,128,.35); }
.morph-dedans { position: relative; top: 0; box-sizing: border-box; display: flex; flex-direction: column; }
.morph-bouton { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; }
.morph-bouton > * { flex: none; margin: 0 !important; }
html .morph-libre a { -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; -webkit-user-drag: none; }
html .morph-libre a.morph-vise { background-color: #FC8FB0 !important; color: #fff !important; }
html .morph-libre a.morph-vise * { color: #fff !important; text-shadow: none !important; }
html .morph-libre a.morph-vise .icon { filter: brightness(100) invert(1) !important; }
html .morph-source { visibility: hidden !important; }
`;

export function transformer(btn, menu, { largeur, placer, style = {}, rayon = 28, tiroir = false, hauteurMax = 240,
    formulaire = false, peutOuvrir = () => true, surChange = () => { } }) {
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
    const defile = document.createElement("div");
    defile.className = "morph-defile";
    defile.append(dedans);
    // Curseur de défilement surcalque (le natif est masqué : aucun décalage du contenu)
    const piste = document.createElement("div");
    piste.className = "morph-piste";
    const curseur = document.createElement("div");
    curseur.className = "morph-piste-thumb";
    piste.append(curseur);
    menu.append(defile, copie, piste);
    menu.classList.add("morph-libre");
    // Directement dans <body> : aucun parent ne peut fausser la position "fixed"
    // Un formulaire reste à sa place pour garder ses styles CSS
    if (!formulaire) document.body.appendChild(menu);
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
    let peutDefiler = false;

    const borne = v => Math.max(0, Math.min(1, v));

    // Étirement élastique (en px) : positif = tiré au-delà du bas, négatif = au-delà du haut
    let etire = 0;

    function dessiner() {
        const p = borne(s.p.x);
        const w = Math.max(20, s.w.x), h = Math.max(20, s.h.x);
        // s.y suit le BORD BAS : le menu reste ancré au bouton pendant qu'il grandit
        Object.assign(menu.style, {
            left: `${s.x.x}px`, top: `${s.y.x - h}px`, right: "auto", bottom: "auto",
            width: `${w}px`, height: `${h}px`,
            borderRadius: `${Math.max(0, Math.min(s.r.x, w / 2, h / 2))}px`,
        });
        copie.style.opacity = borne(1 - p * 2.5);
        copie.style.filter = `blur(${p * 8}px)`;
        const t = borne((p - 0.3) / 0.7);
        // Pas de blur animé sur le contenu (coûteux à chaque frame) : fondu + échelle suffisent
        dedans.style.opacity = t;
        dedans.style.transform = `translateY(${-etire}px) scale(${0.8 + 0.2 * t})`;
        // Le curseur se forme avec le menu (même fondu que le contenu)
        piste.style.opacity = peutDefiler ? t : 0;
    }

    let relais = null; // fondu entre le menu refermé et le vrai bouton

    function annulerRelais() {
        relais?.cancel();
        relais = null;
        menu.style.removeProperty("backdrop-filter");
        menu.style.removeProperty("-webkit-backdrop-filter");
    }

    function finir() {
        menu.classList.remove("morph-actif", "morph-bouge", "morph-pret-retrait");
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
        image = null;
        for (const a of Object.values(s)) { a.x = a.c; a.v = 0; }
        dessiner();
        const limiteH = ouvert ? Math.min(hauteurMax, window.innerHeight - 16) : s.h.x;
        peutDefiler = ouvert && dedans.offsetHeight > limiteH + 1;
        defile.style.overflowY = peutDefiler ? "auto" : "hidden";
        majCurseur();
        menu.classList.remove("morph-bouge", "morph-pret-retrait");
        if (ouvert) {
            menu.dispatchEvent(new CustomEvent("lg:redessiner", { bubbles: true }));
        } else {
            rendreLeBouton();
        }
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
        // Comme la navbar : le fondu vers le vrai bouton commence avant la fin des ressorts
        if (!ouvert && s.p.x < 0.08 && ["x", "y", "w", "h"].every(k => Math.abs(s[k].c - s[k].x) < 3)) rendreLeBouton();
        image = requestAnimationFrame(animer);
    }

    function viser() {
        const l = ouvert ? Math.min(largeur(), window.innerWidth - 16) : depart.width;
        let cible = { left: depart.left, top: depart.top, h: depart.height };
        if (ouvert && tiroir) {
            cible = { left: window.innerWidth - l, top: 0, h: window.innerHeight };
        } else if (ouvert) {
            const maxDispo = Math.min(hauteurMax, window.innerHeight - 16);
            const h = Math.max(depart.height, Math.min(dedans.offsetHeight, maxDispo));
            cible = { ...placer(depart, l, h), h };
            cible.left = Math.max(8, Math.min(cible.left, window.innerWidth - l - 8));
            cible.top = Math.max(8, Math.min(cible.top, window.innerHeight - h - 8));
        }
        s.x.c = cible.left;
        s.y.c = cible.top + cible.h;
        s.w.c = l;
        s.h.c = cible.h;
        s.r.c = ouvert ? (tiroir ? 0 : Math.min(rayon, l / 2)) : depart.height / 2;
        s.p.c = ouvert ? 1 : 0;
    }

    function lancer() {
        menu.classList.remove("morph-pret-retrait");
        menu.classList.add("morph-bouge");
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return terminer();
        cancelAnimationFrame(image);
        avant = performance.now();
        image = requestAnimationFrame(animer);
    }

    function basculer(etat) {
        if (etat === ouvert) return;
        ouvert = etat;
        surChange(etat);
        btn.setAttribute("aria-expanded", String(etat));
        annulerRelais();
        arreterRebond();
        defile.style.overflowY = "hidden";
        if (etat) defile.scrollTop = 0;
        else defile.scrollTo({ top: 0, behavior: "smooth" });
        menu.style.pointerEvents = etat ? "" : "none";
        // Fermeture sans rebond ; l'ouverture garde l'effet "goutte"
        for (const a of Object.values(s)) {
            a.freinOuverture ??= a.frein;
            a.raideurOuverture ??= a.raideur;
            a.raideur = a.raideurOuverture;
        }
        // À la fermeture, position et taille avancent ensemble : plus de dépassement vers le haut
        if (!etat) { s.y.raideur = s.h.raideur; s.x.raideur = s.w.raideur; }
        for (const a of Object.values(s)) a.frein = etat ? a.freinOuverture : 2 * Math.sqrt(a.raideur);

        if (!menu.classList.contains("morph-actif")) {
            depart = btn.getBoundingClientRect();
            Object.assign(s.x, { x: depart.left });
            Object.assign(s.y, { x: depart.bottom });
            s.w.x = depart.width;
            s.h.x = depart.height;
            s.r.x = depart.height / 2;
            s.p.x = 0;

            const clone = document.createElement("div");
            clone.className = btn.className;
            clone.innerHTML = btn.innerHTML;
            clone.querySelectorAll("[id]").forEach(el => el.removeAttribute("id"));
            clone.style.cssText = btn.style.cssText; // garde la couleur du bouton (vert)
            clone.style.boxSizing = "border-box";
            clone.style.width = `${depart.width}px`;
            clone.style.height = `${depart.height}px`;
            if (!tiroir) copie.replaceChildren(clone);
        } else if (!etat) {
            // Relit la position exacte du bouton pour que la fermeture retombe pile dessus
            depart = btn.getBoundingClientRect();
        }
        const l = Math.min(largeur(), window.innerWidth - 16);
        dedans.style.width = `${l}px`;
        dedans.style.left = "0";
        // Synchronise la hauteur connue du ResizeObserver : évite de relancer
        // l'animation au premier redimensionnement qui suit l'ouverture
        derniereHauteur = Math.min(dedans.offsetHeight, Math.min(hauteurMax, window.innerHeight - 16));
        // Géométrie seule (indépendante de l'état) : le curseur fond avec le menu, à l'ouverture comme à la fermeture
        peutDefiler = dedans.offsetHeight > Math.min(hauteurMax, window.innerHeight - 16) + 1;
        majCurseur();
        viser();
        menu.classList.add("morph-actif");
        if (!tiroir) btn.classList.add("morph-source");
        dessiner();
        // Pré-génère le filtre SVG à la taille FINALE dès le tout début de l'ouverture
        if (etat) {
            menu.dispatchEvent(new CustomEvent("lg:redessiner", {
                bubbles: true,
                detail: { w: s.w.c, h: s.h.c, r: s.r.c }
            }));
        }
        lancer();
    }

    /* ---------- Rebond élastique simple en bout de défilement ---------- */
    let tire = 0, vitesse = 0, boucle = null, attente = 0, dernierY = null, bloqueJusqua = 0;

    function arreterRebond() {
        cancelAnimationFrame(boucle);
        boucle = null;
        clearTimeout(attente);
        tire = etire = vitesse = 0;
        bloqueJusqua = 0;
    }

    function tirer(delta) {
        if (!ouvert || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
        const enHaut = defile.scrollTop <= 0;
        const enBas = defile.scrollTop + defile.clientHeight >= defile.scrollHeight - 1;
        if (!tire && !(delta < 0 && enHaut) && !(delta > 0 && enBas)) return false;
        cancelAnimationFrame(boucle);
        boucle = null;
        const avantTire = tire || etire;
        tire += delta;
        if (avantTire && Math.sign(tire) !== Math.sign(avantTire)) tire = 0;
        // Résistance progressive (20 px maximum, uniquement sur la liste)
        etire = Math.sign(tire) * 20 * (1 - 1 / (1 + Math.abs(tire) * 0.35 / 20));
        vitesse = 0;
        dessiner();
        return true;
    }

    function relacher() {
        tire = 0;
        dernierY = null;
        clearTimeout(attente);
        if (Math.abs(etire) < 0.3) {
            etire = vitesse = 0;
            dessiner();
            return;
        }
        bloqueJusqua = performance.now() + 260;
        cancelAnimationFrame(boucle);
        let t0 = performance.now();
        const pas = t => {
            const dt = Math.max(0, Math.min((t - t0) / 1000, 0.032)) / 4;
            t0 = t;
            for (let i = 0; i < 4; i++) {
                // Ressort rapide à amortissement critique (retour sec et fluide façon iOS)
                vitesse += (-520 * etire - 45 * vitesse) * dt;
                etire += vitesse * dt;
            }
            const fini = Math.abs(etire) < 0.25 && Math.abs(vitesse) < 2;
            if (fini) {
                etire = vitesse = 0;
                boucle = null;
            }
            dessiner();
            if (!fini) boucle = requestAnimationFrame(pas);
        };
        boucle = requestAnimationFrame(pas);
    }

    defile.addEventListener("wheel", e => {
        const d = e.deltaY * (e.deltaMode ? 16 : 1) * 0.6;
        const enHaut = defile.scrollTop <= 0;
        const enBas = defile.scrollTop + defile.clientHeight >= defile.scrollHeight - 1;
        const auBout = (d > 0 && enBas) || (d < 0 && enHaut);

        if (!auBout) {
            bloqueJusqua = 0;
            return;
        }
        e.preventDefault();
        // Pendant le retour à 0 (ou juste après), on ignore les restes d'élan du trackpad
        if (performance.now() < bloqueJusqua) return;

        if (tirer(d)) {
            clearTimeout(attente);
            attente = setTimeout(relacher, 35);
        }
    }, { passive: false, signal: ecoute.signal });
    defile.addEventListener("touchstart", e => { dernierY = e.touches[0].clientY; tire = 0; }, options);
    defile.addEventListener("touchmove", e => {
        const y = e.touches[0].clientY;
        if (geste?.actif) { // on choisit un lien : la liste ne défile pas avec le doigt
            if (e.cancelable) e.preventDefault();
            dernierY = y;
            return;
        }
        if (dernierY !== null && tirer(dernierY - y) && e.cancelable) e.preventDefault();
        dernierY = y;
    }, { passive: false, signal: ecoute.signal });
    defile.addEventListener("touchend", relacher, options);
    defile.addEventListener("touchcancel", relacher, options);

    /* ---------- Curseur de défilement surcalque ---------- */
    function majCurseur() {
        if (!peutDefiler) return;
        const vue = defile.clientHeight;
        const total = defile.scrollHeight;
        const pisteH = piste.clientHeight;
        if (vue <= 0 || pisteH <= 0 || total <= vue) return;
        const h = Math.min(pisteH, Math.max(20, pisteH * (vue / total)));
        const top = (defile.scrollTop / (total - vue)) * (pisteH - h);
        curseur.style.height = `${h}px`;
        curseur.style.transform = `translateY(${top}px)`;
    }
    defile.addEventListener("scroll", majCurseur, { passive: true, signal: ecoute.signal });

    /* ---------- Rester appuyé puis glisser vers un lien ---------- */
    let geste = null, ignorerClic = false, timerIgnorer = null;

    function bloquerClicTemporairement() {
        ignorerClic = true;
        clearTimeout(timerIgnorer);
        timerIgnorer = setTimeout(() => { ignorerClic = false; }, 250);
    }

    function viserLien(lien) {
        if (lien === geste.lien) return;
        geste.lien?.classList.remove("morph-vise");
        lien?.classList.add("morph-vise");
        geste.lien = lien;
        if (lien) navigator.vibrate?.(5);
    }

    function suivre() {
        if (!geste?.actif) return;
        const r = menu.getBoundingClientRect();
        const dansX = geste.x >= r.left && geste.x <= r.right;
        // Près du bord haut ou bas, la liste défile toute seule
        if (dansX && geste.bouge) {
            if (geste.y > r.bottom - 28) defile.scrollTop += 3;
            else if (geste.y < r.top + 28) defile.scrollTop -= 3;
        }
        const lien = document.elementFromPoint(geste.x, geste.y)?.closest("a");
        viserLien(geste.bouge && lien && menu.contains(lien) ? lien : null);
        geste.image = requestAnimationFrame(suivre);
    }

    function activer() {
        if (!geste || geste.actif) return;
        geste.actif = true;
        suivre();
    }

    function lacher(annule) {
        if (!geste) return;
        const { lien, actif, depuisBouton, minuteur, image: boucleGeste } = geste;
        clearTimeout(minuteur);
        cancelAnimationFrame(boucleGeste);
        lien?.classList.remove("morph-vise");
        geste = null;
        if (!actif && !depuisBouton) return; // simple tap : comportement normal
        if (!annule && lien) lien.click();
        // Le clic que le navigateur envoie juste après ne doit pas refermer le menu
        bloquerClicTemporairement();
    }

    function appuyer(e, depuisBouton) {
        if (e.button !== 0 || !e.isPrimary) return;
        geste = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, depuisBouton, bouge: false, actif: false, lien: null };
        if (depuisBouton) {
            if (ouvert || peutOuvrir()) {
                basculer(true);
                activer();
                bloquerClicTemporairement();
            }
        } else if (e.pointerType !== "mouse") {
            geste.minuteur = setTimeout(() => { geste.bouge = true; activer(); }, 220);
        }
    }

    window.addEventListener("pointermove", e => {
        if (!geste || !e.isPrimary) return;
        geste.x = e.clientX;
        geste.y = e.clientY;
        if (Math.hypot(geste.x - geste.x0, geste.y - geste.y0) > 10) {
            geste.bouge = true;
            if (e.pointerType === "mouse") activer();
            else if (!geste.actif) { clearTimeout(geste.minuteur); geste = null; } // c'est un défilement
        }
    }, options);
    window.addEventListener("pointerup", () => lacher(false), options);
    window.addEventListener("pointercancel", () => lacher(true), options);
    if (!formulaire) {
        menu.addEventListener("pointerdown", e => appuyer(e, false), options);
        menu.addEventListener("dragstart", e => e.preventDefault(), options);
        menu.addEventListener("contextmenu", e => e.preventDefault(), options);
    }

    const fermerNet = () => { if (menu.classList.contains("morph-actif")) { basculer(false); terminer(); finir(); } };

    if (!tiroir) {
        if (!formulaire) {
            btn.style.touchAction = "none";
            btn.style.userSelect = btn.style.webkitUserSelect = "none";
            btn.addEventListener("pointerdown", e => appuyer(e, true), options);
        }
        btn.addEventListener("click", e => {
            e.stopPropagation();
            if (ignorerClic) return;
            if (ouvert) basculer(false);
            else if (peutOuvrir()) basculer(true);
        }, options);
        document.addEventListener("click", e => {
            if (!ignorerClic && !menu.contains(e.target) && !btn.contains(e.target)) {
                basculer(false);
            }
        }, options);
    }
    document.addEventListener("keydown", e => { if (e.key === "Escape" && !tiroir) basculer(false); }, options);
    // Le clavier du téléphone redimensionne la page : un formulaire reste ouvert
    window.addEventListener("resize", formulaire
        ? () => { if (ouvert) { dedans.style.width = `${Math.min(largeur(), window.innerWidth - 16)}px`; viser(); terminer(); } }
        : fermerNet, options);

    // Des liens peuvent apparaître après coup : on ne relance que si la hauteur cible change vraiment
    let derniereHauteur = 0;
    const taille = new ResizeObserver(() => {
        if (!ouvert) return;
        const nouvelleH = Math.min(dedans.offsetHeight, Math.min(hauteurMax, window.innerHeight - 16));
        if (Math.abs(nouvelleH - derniereHauteur) < 8) return;
        derniereHauteur = nouvelleH;
        peutDefiler = dedans.offsetHeight > Math.min(hauteurMax, window.innerHeight - 16) + 1;
        majCurseur();
        viser();
        lancer();
    });
    taille.observe(dedans);

    return {
        basculer,
        detruire() {
            cancelAnimationFrame(image);
            clearTimeout(timerIgnorer);
            arreterRebond();
            ecoute.abort();
            taille.disconnect();
            btn.classList.remove("morph-source");
            menu.remove();
        },
    };
}