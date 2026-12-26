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
.morph-defile { position: absolute; inset: 0; overflow: hidden; overscroll-behavior: none; border-radius: inherit; }
.morph-defile::-webkit-scrollbar { width: 5px; }
.morph-defile::-webkit-scrollbar-thumb { background: rgba(128,128,128,.35); border-radius: 999px; }
.morph-defile::-webkit-scrollbar-track { background: transparent; margin: 14px 0; }
.morph-dedans { position: relative; top: 0; box-sizing: border-box; display: flex; flex-direction: column; }
.morph-bouton { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; }
.morph-bouton > * { flex: none; margin: 0 !important; }
html .morph-libre a { -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; -webkit-user-drag: none; }
html .morph-libre a.morph-vise { background-color: #FC8FB0 !important; color: #fff !important; }
html .morph-libre a.morph-vise * { color: #fff !important; text-shadow: none !important; }
html .morph-libre a.morph-vise .icon { filter: brightness(100) invert(1) !important; }
html .morph-source { visibility: hidden !important; }
`;

export function transformer(btn, menu, { largeur, placer, style = {}, rayon = 28, tiroir = false, hauteurMax = 240 }) {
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
    menu.append(defile, copie);
    menu.classList.add("morph-libre");
    // Directement dans <body> : aucun parent ne peut fausser la position "fixed"
    document.body.appendChild(menu);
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

    // Étirement élastique (en px) : positif = tiré au-delà du bas, négatif = au-delà du haut
    let etire = 0;

    function dessiner() {
        const p = borne(s.p.x);
        const w = Math.max(20, s.w.x), h = Math.max(20, s.h.x);
        const a = Math.abs(etire);
        // s.y suit le BORD BAS : le menu reste ancré au bouton pendant qu'il grandit
        const bas = s.y.x + (etire < 0 ? a * 0.5 : 0);
        Object.assign(menu.style, {
            left: `${s.x.x + a * 0.15}px`, top: `${bas - h - a * 0.5}px`, right: "auto", bottom: "auto",
            width: `${w - a * 0.3}px`, height: `${h + a * 0.5}px`,
            borderRadius: `${Math.max(0, Math.min(s.r.x, w / 2, h / 2))}px`,
        });
        copie.style.opacity = borne(1 - p * 2.5);
        copie.style.filter = `blur(${p * 8}px)`;
        const t = borne((p - 0.3) / 0.7);
        dedans.style.opacity = t;
        dedans.style.filter = t < 1 ? `blur(${(1 - t) * 8}px)` : "none";
        dedans.style.transform = `translateY(${-etire * 0.6}px) scale(${0.8 + 0.2 * t})`;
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
        defile.style.overflowY = ouvert && dedans.offsetHeight > limiteH + 1 ? "auto" : "hidden";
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
        image = requestAnimationFrame(animer);
    }

    function viser() {
        const l = ouvert ? Math.min(largeur(), window.innerWidth - 16) : depart.width;
        let cible = { left: depart.left, top: depart.top, h: depart.height };
        if (ouvert && tiroir) {
            cible = { left: window.innerWidth - l, top: 0, h: window.innerHeight };
        } else if (ouvert) {
            const maxDispo = Math.min(hauteurMax, window.innerHeight - 16);
            const h = Math.min(dedans.offsetHeight, maxDispo);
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
            a.frein = etat ? a.freinOuverture : 2 * Math.sqrt(a.raideur);
        }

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

    /* ---------- Rebond élastique en bout de défilement ---------- */
    let tire = 0, vitesse = 0, boucle = null, attente = 0, dernierY = null;

    function arreterRebond() {
        cancelAnimationFrame(boucle);
        clearTimeout(attente);
        tire = etire = vitesse = 0;
    }

    function tirer(delta) {
        if (!ouvert || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
        const enHaut = defile.scrollTop <= 0;
        const enBas = defile.scrollTop + defile.clientHeight >= defile.scrollHeight - 1;
        if (!tire && !(delta < 0 && enHaut) && !(delta > 0 && enBas)) return false;
        cancelAnimationFrame(boucle);
        const avantTire = tire || etire;
        tire += delta;
        if (avantTire && Math.sign(tire) !== Math.sign(avantTire)) tire = 0;
        // Résistance progressive, comme sur iOS (48 px maximum)
        etire = Math.sign(tire) * 48 * (1 - 1 / (1 + Math.abs(tire) * 0.55 / 48));
        vitesse = 0;
        dessiner();
        return true;
    }

    function relacher() {
        tire = 0;
        dernierY = null;
        cancelAnimationFrame(boucle);
        let t0 = performance.now();
        const pas = t => {
            const dt = Math.max(0, Math.min((t - t0) / 1000, 0.032)) / 4;
            t0 = t;
            for (let i = 0; i < 4; i++) {
                vitesse += (-320 * etire - 20 * vitesse) * dt;
                etire += vitesse * dt;
            }
            const fini = Math.abs(etire) < 0.3 && Math.abs(vitesse) < 3;
            if (fini) etire = vitesse = 0;
            dessiner();
            if (!fini) boucle = requestAnimationFrame(pas);
        };
        boucle = requestAnimationFrame(pas);
    }

    // Après qu'on lève les doigts, le trackpad continue d'envoyer un "élan" qui décroît
    let dernierD = 0, dernierT = 0, baisses = 0, elan = false, rebondi = false;

    defile.addEventListener("wheel", e => {
        const d = e.deltaY * (e.deltaMode ? 16 : 1) * 0.6;
        const force = Math.abs(d), avantF = Math.abs(dernierD);
        const nouveau = e.timeStamp - dernierT > 150 || d * dernierD < 0 || force > avantF * 1.5 + 4;
        if (nouveau) { elan = rebondi = false; baisses = 0; }
        else if (force < avantF) baisses++;
        else if (force > avantF) baisses = 0;
        dernierD = d;
        dernierT = e.timeStamp;

        if (elan) {
            const auBout = d > 0 ? defile.scrollTop + defile.clientHeight >= defile.scrollHeight - 1 : defile.scrollTop <= 0;
            if (!auBout) return;
            e.preventDefault();
            // L'élan arrive en bout de liste : un seul petit rebond
            if (!rebondi) {
                rebondi = true;
                vitesse = Math.sign(d) * Math.min(force * 20, 500);
                relacher();
            }
            return;
        }
        if (!tirer(d)) return;
        e.preventDefault();
        clearTimeout(attente);
        if (baisses >= 3) {
            elan = rebondi = true;
            relacher();
        } else {
            attente = setTimeout(relacher, 80);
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

    /* ---------- Rester appuyé puis glisser vers un lien ---------- */
    let geste = null, ignorerClic = false;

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
        if (!annule) lien?.click();
        // Le clic que le navigateur envoie juste après ne doit pas refermer le menu
        ignorerClic = true;
        setTimeout(() => { ignorerClic = false; }, 60);
    }

    function appuyer(e, depuisBouton) {
        if (e.button !== 0 || !e.isPrimary) return;
        geste = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, depuisBouton, bouge: false, actif: false, lien: null };
        if (depuisBouton) {
            basculer(true);
            activer();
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
    menu.addEventListener("pointerdown", e => appuyer(e, false), options);
    menu.addEventListener("dragstart", e => e.preventDefault(), options);
    menu.addEventListener("contextmenu", e => e.preventDefault(), options);

    const fermerNet = () => { if (menu.classList.contains("morph-actif")) { basculer(false); terminer(); finir(); } };

    if (!tiroir) {
        btn.style.touchAction = "none";
        btn.style.userSelect = btn.style.webkitUserSelect = "none";
        btn.addEventListener("pointerdown", e => appuyer(e, true), options);
        btn.addEventListener("click", e => { e.stopPropagation(); basculer(true); }, options);
        document.addEventListener("click", e => {
            if (!ignorerClic && !menu.contains(e.target)) basculer(false);
        }, options);
    }
    document.addEventListener("keydown", e => { if (e.key === "Escape" && !tiroir) basculer(false); }, options);
    window.addEventListener("resize", fermerNet, options);

    // Des liens peuvent apparaître après coup : on ne relance que si la hauteur cible change vraiment
    let derniereHauteur = 0;
    const taille = new ResizeObserver(() => {
        if (!ouvert) return;
        const nouvelleH = Math.min(dedans.offsetHeight, Math.min(hauteurMax, window.innerHeight - 16));
        if (Math.abs(nouvelleH - derniereHauteur) < 2) return;
        derniereHauteur = nouvelleH;
        viser();
        lancer();
    });
    taille.observe(dedans);

    return {
        basculer,
        detruire() {
            cancelAnimationFrame(image);
            arreterRebond();
            ecoute.abort();
            taille.disconnect();
            btn.classList.remove("morph-source");
            menu.remove();
        },
    };
}