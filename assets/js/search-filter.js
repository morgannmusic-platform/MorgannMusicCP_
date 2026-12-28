/* Barre de recherche avec animation morph (inspirée de recherche-morph.js)
   Un rond de verre qui se déplie en barre de recherche avec ressort. */
(function () {
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }

    function init() {
        // Détecter les cartes à filtrer
        let allCards = [];
        let insertAfter = null;

        if (document.querySelector(".platforms-grid")) {
            const grid = document.querySelector(".platforms-grid");
            allCards = Array.from(grid.querySelectorAll(".platform-item-card"));
            insertAfter = grid.closest(".platforms-list-section") || grid.parentElement;
        } else if (document.querySelector(".deliv-grid")) {
            const grids = document.querySelectorAll(".deliv-grid");
            grids.forEach(g => allCards.push(...g.querySelectorAll(".deliv-card")));
            insertAfter = document.querySelector(".deliv-hero");
        } else {
            return;
        }

        if (allCards.length === 0) return;

        const T = 46; // taille du rond fermé

        // Styles CSS pour l'animation morph
        const style = document.createElement("style");
        style.textContent = `
            .sf-boite { position: relative; max-width: 1200px; margin: 0 auto 2rem; padding: 0 1rem; }
            .sf-barre {
                position: relative; display: block; box-sizing: border-box; margin: 0; padding: 0;
                background: linear-gradient(140deg, var(--container1), var(--container3));
                border: 1px solid var(--border-subtle);
                border-radius: 28px;
                box-shadow: 0 10px 30px rgba(0, 0, 0, 0.04);
                corner-shape: superellipse(1.5);
                transition: border-color 0.3s ease;
            }
            .sf-barre:focus-within { border-color: var(--rose); }
            .sf-dedans {
                display: flex; align-items: center; gap: 12px;
                padding: 12px 20px; box-sizing: border-box;
            }
            .sf-rond {
                position: absolute; top: 0; left: 0; width: ${T - 2}px; height: ${T - 2}px;
                padding: 0; border: 0; border-radius: 50%;
                background: linear-gradient(140deg, var(--container1), var(--container3));
                border: 1px solid var(--border-subtle);
                display: grid; place-items: center; cursor: pointer;
                corner-shape: superellipse(1.5);
                transition: border-color 0.2s ease;
            }
            .sf-rond:hover { border-color: var(--rose); }
            .sf-rond svg { width: 19px; height: 19px; fill: var(--rose); }
            .sf-input {
                flex: 1; border: none; background: transparent; outline: none;
                color: var(--text-main, var(--rose)); font-size: 1rem; font-family: inherit;
            }
            .sf-input::placeholder { color: var(--text-muted, var(--text-secondary)); opacity: 0.7; }
            .sf-clear {
                display: none; align-items: center; justify-content: center;
                width: 28px; height: 28px; border: none; border-radius: 50%;
                background: var(--container2); cursor: pointer; flex-shrink: 0;
                corner-shape: superellipse(1.5);
            }
            .sf-clear:hover { background: var(--rose); }
            .sf-clear svg { width: 14px; height: 14px; fill: var(--text-secondary); }
            .sf-clear:hover svg { fill: white; }
            .sf-compteur {
                display: block; text-align: center; margin-top: 0.6rem;
                color: var(--text-secondary); font-size: 0.82rem;
            }
            .platform-item-card.hidden, .deliv-card.hidden { display: none !important; }
        `;
        document.head.appendChild(style);

        // Structure HTML
        const boite = document.createElement("div");
        boite.className = "sf-boite";

        const barre = document.createElement("div");
        barre.className = "sf-barre";

        const dedans = document.createElement("div");
        dedans.className = "sf-dedans";

        const input = document.createElement("input");
        input.type = "text";
        input.className = "sf-input";
        input.placeholder = "Rechercher...";

        const clearBtn = document.createElement("button");
        clearBtn.className = "sf-clear";
        clearBtn.type = "button";
        clearBtn.setAttribute("aria-label", "Effacer");
        clearBtn.innerHTML = `<svg viewBox="0 0 24 24"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>`;

        const compteur = document.createElement("span");
        compteur.className = "sf-compteur";

        const rond = document.createElement("button");
        rond.className = "sf-rond";
        rond.type = "button";
        rond.setAttribute("aria-label", "Rechercher");
        rond.setAttribute("aria-expanded", "false");
        rond.innerHTML = `<svg viewBox="0 0 24 24"><path d="M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/></svg>`;

        dedans.append(input, clearBtn);
        barre.append(dedans, rond);
        boite.append(barre, compteur);

        // Insertion
        if (insertAfter.classList.contains("deliv-hero")) {
            insertAfter.after(boite);
        } else if (insertAfter.classList.contains("platforms-list-section")) {
            insertAfter.insertBefore(boite, insertAfter.firstChild);
        } else {
            insertAfter.prepend(boite);
        }

        // ===== Animation ressort =====
        const ressort = (k) => ({ x: 0, v: 0, c: 0, k });
        const s = { w: ressort(300), h: ressort(190) };
        let ouvert = false, anime = false, rafId, avant;

        function dessiner() {
            const W = boite.offsetWidth - 32; // padding
            const H = dedans.offsetHeight + 2;
            const pw = s.w.x, ph = Math.max(0, s.h.x);
            const h = T + (H - T) * ph;

            Object.assign(barre.style, {
                width: `${T + (W - T) * pw}px`,
                height: `${h}px`,
                borderRadius: `${T / 2 + (28 - T / 2) * Math.max(0, Math.min(1, pw))}px`,
                overflow: "hidden",
                margin: `0 auto`,
            });
            boite.style.minHeight = `${h}px`;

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
                for (const nom of ["width", "height", "overflow"]) barre.style.removeProperty(nom);
                barre.style.borderRadius = "28px";
                barre.style.margin = "0";
                dedans.style.width = dedans.style.opacity = "";
                boite.style.minHeight = "";
            } else {
                dedans.style.visibility = "hidden";
                barre.style.width = `${T}px`;
                barre.style.height = `${T}px`;
                barre.style.borderRadius = "50%";
                barre.style.margin = "0 auto";
            }
        }

        function animer(t) {
            const dt = Math.max(0, Math.min((t - avant) / 1000, 0.032)) / 4;
            avant = t;
            let repos = true;
            for (const a of Object.values(s)) {
                const frein = 2 * Math.sqrt(a.k) * (ouvert ? 0.72 : 1);
                for (let i = 0; i < 4; i++) {
                    a.v += (a.k * (a.c - a.x) - frein * a.v) * dt;
                    a.x += a.v * dt;
                }
                if (Math.abs(a.c - a.x) > 0.003 || Math.abs(a.v) > 0.03) repos = false;
            }
            if (repos) return terminer();
            dessiner();
            rafId = requestAnimationFrame(animer);
        }

        function basculer(etat) {
            if (etat === ouvert) return;
            ouvert = etat;
            anime = true;
            rond.setAttribute("aria-expanded", String(etat));
            rond.style.pointerEvents = etat ? "none" : "";
            rond.tabIndex = etat ? -1 : 0;
            dedans.style.visibility = "";
            s.w.c = s.h.c = etat ? 1 : 0;
            cancelAnimationFrame(rafId);
            if (etat) input.focus({ preventScroll: true });
            if (matchMedia("(prefers-reduced-motion: reduce)").matches) return terminer();
            dessiner();
            avant = performance.now();
            rafId = requestAnimationFrame(animer);
        }

        // ===== Filtrage =====
        function filterCards() {
            const query = input.value.toLowerCase().trim();
            let visible = 0;

            allCards.forEach(card => {
                const text = card.textContent.toLowerCase();
                const match = !query || text.includes(query);
                card.classList.toggle("hidden", !match);
                if (match) visible++;
            });

            clearBtn.style.display = query ? "flex" : "none";
            compteur.textContent = query
                ? `${visible} résultat${visible > 1 ? "s" : ""} sur ${allCards.length}`
                : "";

            // Cacher les groupes vides (livraisons)
            document.querySelectorAll(".deliv-group").forEach(group => {
                const cardsInGroup = group.querySelectorAll(".deliv-card");
                const visibleInGroup = Array.from(cardsInGroup).filter(c => !c.classList.contains("hidden"));
                group.style.display = visibleInGroup.length === 0 ? "none" : "";
            });
        }

        // ===== Événements =====
        rond.addEventListener("click", e => { e.stopPropagation(); basculer(true); });
        input.addEventListener("input", filterCards);
        clearBtn.addEventListener("click", () => {
            input.value = "";
            filterCards();
            input.focus();
        });

        document.addEventListener("click", e => {
            if (!boite.contains(e.target) && !input.value) basculer(false);
        });
        document.addEventListener("keydown", e => {
            if (e.key === "Escape" && ouvert && !input.value) { basculer(false); rond.focus(); }
        });
        window.addEventListener("resize", () => { if (!anime) dessiner(); });

        // État initial : fermée
        terminer();
    }
})();
