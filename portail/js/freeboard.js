/* Tableau blanc : déplacement, zoom, dessin, post-it, texte, images, annuler/rétablir */
const CSS = `
.fbx-barre{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:12px}
.fbx-barre button[aria-pressed="true"]{background:var(--primary);border-color:var(--primary);color:#2c000d}
.fbx-sep{width:1px;height:20px;background:rgba(128,128,128,.35)}
#freeboard-canvas{touch-action:none;background-image:radial-gradient(rgba(128,128,128,.28) 1px,transparent 1px);user-select:none}
#freeboard-canvas[data-outil="main"]{cursor:grab}
#freeboard-canvas[data-outil="stylo"],#freeboard-canvas[data-outil="gomme"]{cursor:crosshair}
.fbx-monde{position:absolute;left:0;top:0;transform-origin:0 0}
.fbx-monde svg{position:absolute;overflow:visible;width:1px;height:1px;z-index:2;pointer-events:none}
.fbx-el{position:absolute;box-sizing:border-box;padding:14px;border-radius:14px;color:var(--p);cursor:move;overflow-wrap:break-word;white-space:pre-wrap;line-height:1.4}
.fbx-el.postit{background:#fef08a;color:#1e293b;min-height:140px;box-shadow:0 6px 18px rgba(0,0,0,.14)}
.fbx-el.h1{font-size:28px;font-weight:800}.fbx-el.h2{font-size:20px;font-weight:700}
.fbx-el.choisi{outline:2px solid var(--primary);outline-offset:2px}
.fbx-el[contenteditable="true"]{cursor:text;user-select:text}
.fbx-el img{width:100%;display:block;border-radius:8px;pointer-events:none}
.fbx-poignee{position:absolute;right:-7px;bottom:-7px;width:14px;height:14px;border-radius:50%;background:var(--primary);cursor:nwse-resize}
`;

const propre = html => {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const nettoyer = n => [...n.childNodes].map(c => {
        if (c.nodeType === 3) return c.textContent.replace(/&/g, "&amp;").replace(/</g, "&lt;");
        if (c.nodeName === "BR") return "<br>";
        const t = { B: "b", STRONG: "b", I: "i", EM: "i", DIV: "div" }[c.nodeName];
        return t ? `<${t}>${nettoyer(c)}</${t}>` : nettoyer(c);
    }).join("");
    return nettoyer(doc.body);
};

export function initFreeboard({ lire, ecrire }) {
    const zone = document.getElementById("freeboard-canvas");
    const barre = document.querySelector("#tab-freeboard .fbx-barre");
    document.head.append(Object.assign(document.createElement("style"), { textContent: CSS }));
    const monde = Object.assign(document.createElement("div"), { className: "fbx-monde" });
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    monde.append(svg);
    zone.replaceChildren(monde);

    let items = [], outil = "choisir", choisi = null, pret = false;
    let vue = { x: 0, y: 0, z: 1 }, passe = [], futur = [], minuteur = null, file = Promise.resolve();
    const couleur = () => barre.querySelector(".fbx-couleur").value;
    const trouver = id => items.find(i => i.id === id);
    const nouvelId = t => `${t}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    // Sauvegarde groupée (et jamais avant d'avoir bien chargé le tableau)
    function envoyer() {
        clearTimeout(minuteur);
        minuteur = null;
        const copie = structuredClone(items);
        file = file.then(() => ecrire(copie)).catch(e => console.error("Sauvegarde du tableau :", e));
    }
    const sauver = () => { if (pret) { clearTimeout(minuteur); minuteur = setTimeout(envoyer, 600); } };
    window.addEventListener("pagehide", () => { if (minuteur) envoyer(); });
    const memoriser = (etat = JSON.stringify(items)) => { passe.push(etat); if (passe.length > 60) passe.shift(); futur = []; };

    function placerVue() {
        monde.style.transform = `translate(${vue.x}px,${vue.y}px) scale(${vue.z})`;
        zone.style.backgroundSize = `${24 * vue.z}px ${24 * vue.z}px`;
        zone.style.backgroundPosition = `${vue.x}px ${vue.y}px`;
        barre.querySelector('[data-action="centrer"]').textContent = `${Math.round(vue.z * 100)} %`;
    }
    function zoomer(f, cx = zone.clientWidth / 2, cy = zone.clientHeight / 2) {
        const z = Math.min(3, Math.max(0.25, vue.z * f));
        vue = { x: cx - (cx - vue.x) * z / vue.z, y: cy - (cy - vue.y) * z / vue.z, z };
        placerVue();
    }
    const point = e => {
        const r = zone.getBoundingClientRect();
        return { x: (e.clientX - r.left - vue.x) / vue.z, y: (e.clientY - r.top - vue.y) / vue.z };
    };
    const chemin = p => "M" + p.map(q => q.join(" ")).join(" L") + (p.length === 1 ? " l0.1 0" : "");

    function tracer(item) {
        const t = document.createElementNS(NS, "path");
        Object.entries({ d: chemin(item.points), fill: "none", stroke: item.color, "stroke-width": 4,
            "stroke-linecap": "round", "stroke-linejoin": "round" }).forEach(([k, v]) => t.setAttribute(k, v));
        t.dataset.id = item.id;
        t.style.pointerEvents = "stroke";
        svg.append(t);
        return t;
    }

    function choisir(id) {
        choisi = id;
        monde.querySelectorAll(".fbx-el").forEach(el => {
            el.classList.toggle("choisi", el.dataset.id === id);
            el.querySelector(".fbx-poignee")?.remove();
            if (el.dataset.id === id) el.append(Object.assign(document.createElement("span"), { className: "fbx-poignee" }));
        });
    }

    function afficher() {
        monde.querySelectorAll(".fbx-el").forEach(el => el.remove());
        svg.replaceChildren();
        for (const item of items) {
            if (item.type === "trait") { tracer(item); continue; }
            const el = document.createElement("div");
            el.className = `fbx-el ${item.type} ${item.size || ""}`;
            el.dataset.id = item.id;
            Object.assign(el.style, { left: `${item.x ?? 50}px`, top: `${item.y ?? 50}px`, width: `${item.w ?? (item.type === "image" ? 280 : 200)}px` });
            if (item.type === "image") {
                el.append(Object.assign(document.createElement("img"), { src: item.url, alt: "Image du tableau" }));
            } else {
                if (item.color && item.type === "postit") el.style.background = item.color;
                if (item.html != null) el.innerHTML = propre(item.html);
                else el.textContent = item.text || "";
            }
            monde.append(el);
        }
        choisir(choisi);
    }

    function editer(el) {
        if (!el || el.classList.contains("image") || el.isContentEditable) return;
        const avant = JSON.stringify(items);
        el.querySelector(".fbx-poignee")?.remove();
        el.contentEditable = "true";
        el.focus();
        getSelection().selectAllChildren(el);
        const noter = () => {
            const item = trouver(el.dataset.id);
            if (!item) return;
            item.html = propre(el.innerHTML);
            item.text = el.innerText;
            sauver();
        };
        el.oninput = noter;
        el.onblur = () => {
            el.contentEditable = "false";
            el.oninput = el.onblur = null;
            noter();
            if (JSON.stringify(items) !== avant) memoriser(avant);
            if (choisi === el.dataset.id) choisir(choisi);
        };
    }

    function ajouter(type, extra = {}, pos) {
        const r = zone.getBoundingClientRect();
        const p = pos || point({ clientX: r.left + r.width / 2 - 100 + Math.random() * 60, clientY: r.top + r.height / 2 - 70 + Math.random() * 60 });
        memoriser();
        const item = { id: nouvelId(type), type, x: p.x, y: p.y, ...extra };
        items.push(item);
        choisi = item.id;
        regler("choisir");
        afficher();
        sauver();
        editer(monde.querySelector(`[data-id="${item.id}"]`));
    }

    function supprimer(id) {
        if (!trouver(id)) return;
        memoriser();
        items = items.filter(i => i.id !== id);
        if (choisi === id) choisi = null;
        afficher();
        sauver();
    }

    function voyager(de, vers) {
        if (!de.length) return;
        vers.push(JSON.stringify(items));
        items = JSON.parse(de.pop());
        afficher();
        sauver();
    }

    function regler(nom) {
        outil = zone.dataset.outil = nom;
        barre.querySelectorAll("[data-outil]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.outil === nom)));
    }

    zone.addEventListener("pointerdown", e => {
        if (e.button > 1) return;
        const el = e.target.closest(".fbx-el");
        if (el?.isContentEditable && outil === "choisir") return;
        e.preventDefault();
        document.activeElement?.blur();
        zone.focus({ preventScroll: true });
        const x0 = e.clientX, y0 = e.clientY, avant = JSON.stringify(items);
        let bouger = () => { };

        if (outil === "main" || e.button === 1) {
            const v = { ...vue };
            bouger = m => { vue.x = v.x + m.clientX - x0; vue.y = v.y + m.clientY - y0; placerVue(); };
        } else if (outil === "stylo") {
            const p = point(e);
            const item = { id: nouvelId("trait"), type: "trait", color: couleur(), points: [[Math.round(p.x), Math.round(p.y)]] };
            items.push(item);
            const t = tracer(item);
            bouger = m => { const q = point(m); item.points.push([Math.round(q.x), Math.round(q.y)]); t.setAttribute("d", chemin(item.points)); };
        } else if (outil === "gomme") {
            bouger = m => {
                const id = document.elementFromPoint(m.clientX, m.clientY)?.closest("path")?.dataset.id;
                if (!id) return;
                items = items.filter(i => i.id !== id);
                svg.querySelector(`[data-id="${id}"]`)?.remove();
            };
            bouger(e);
        } else if (el) {
            const item = trouver(el.dataset.id), redim = e.target.closest(".fbx-poignee");
            choisir(item.id);
            const { x = 50, y = 50 } = item, w = el.offsetWidth;
            bouger = m => {
                const dx = (m.clientX - x0) / vue.z, dy = (m.clientY - y0) / vue.z;
                if (Math.hypot(dx, dy) < 3) return;
                if (redim) { item.w = Math.max(90, w + dx); el.style.width = `${item.w}px`; }
                else { item.x = x + dx; item.y = y + dy; el.style.left = `${item.x}px`; el.style.top = `${item.y}px`; }
            };
        } else {
            choisir(null);
            const v = { ...vue };
            bouger = m => { vue.x = v.x + m.clientX - x0; vue.y = v.y + m.clientY - y0; placerVue(); };
        }

        const fin = new AbortController();
        const lacher = () => {
            fin.abort();
            if (JSON.stringify(items) !== avant) { memoriser(avant); sauver(); }
        };
        window.addEventListener("pointermove", bouger, { signal: fin.signal });
        window.addEventListener("pointerup", lacher, { signal: fin.signal });
        window.addEventListener("pointercancel", lacher, { signal: fin.signal });
    });

    zone.addEventListener("dblclick", e => {
        if (outil !== "choisir") return;
        const el = e.target.closest(".fbx-el");
        if (el) editer(el);
        else ajouter("postit", { text: "Nouveau post-it", color: "#fef08a" }, point(e));
    });

    zone.addEventListener("wheel", e => {
        e.preventDefault();
        const r = zone.getBoundingClientRect();
        if (e.ctrlKey || e.metaKey) zoomer(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
        else { vue.x -= e.deltaX; vue.y -= e.deltaY; placerVue(); }
    }, { passive: false });

    zone.tabIndex = 0;
    zone.addEventListener("keydown", e => {
        if (e.target.isContentEditable) { if (e.key === "Escape") e.target.blur(); return; }
        const cmd = e.ctrlKey || e.metaKey;
        if (cmd && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? voyager(futur, passe) : voyager(passe, futur); }
        else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); supprimer(choisi); }
    });

    const actions = {
        postit: () => ajouter("postit", { text: "Nouveau post-it", color: "#fef08a" }),
        texte: () => ajouter("text", { text: "Ton texte" }),
        image: () => {
            const url = prompt("Adresse de l'image (https://…) :")?.trim();
            if (url && /^https?:\/\//i.test(url)) ajouter("image", { url });
        },
        gras: () => document.execCommand("bold"),
        italique: () => document.execCommand("italic"),
        titre: () => taille("h1"),
        soustitre: () => taille("h2"),
        annuler: () => voyager(passe, futur),
        retablir: () => voyager(futur, passe),
        supprimer: () => supprimer(choisi),
        moins: () => zoomer(1 / 1.2),
        plus: () => zoomer(1.2),
        centrer: () => { vue = { x: 0, y: 0, z: 1 }; placerVue(); },
    };
    function taille(t) {
        const item = trouver(choisi);
        if (!item || item.type === "image") return;
        memoriser();
        item.size = item.size === t ? "" : t;
        const el = monde.querySelector(`[data-id="${choisi}"]`);
        el.classList.remove("h1", "h2");
        if (item.size) el.classList.add(item.size);
        sauver();
    }

    // Garde le texte sélectionné quand on clique sur la barre
    barre.addEventListener("mousedown", e => { if (e.target.closest("button")) e.preventDefault(); });
    barre.addEventListener("click", e => {
        const b = e.target.closest("button");
        if (!b) return;
        if (b.dataset.outil) { document.activeElement?.blur(); regler(b.dataset.outil); }
        else actions[b.dataset.action]?.();
    });
    barre.querySelector(".fbx-couleur").addEventListener("change", () => {
        const item = trouver(choisi);
        if (item?.type !== "postit") return;
        memoriser();
        item.color = couleur();
        afficher();
        sauver();
    });

    regler("choisir");
    placerVue();

    return {
        async charger() {
            pret = false;
            try {
                const data = await lire();
                items = Array.isArray(data) ? data : [];
                passe = []; futur = []; choisi = null; pret = true;
                zone.inert = false;
                afficher();
            } catch (e) {
                console.error("Lecture du tableau :", e);
                zone.inert = true; // évite d'écraser un tableau qu'on n'a pas pu lire
                alert("Impossible de charger le tableau blanc. Recharge la page.");
            }
        },
    };
}
