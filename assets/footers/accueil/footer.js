document.addEventListener("DOMContentLoaded", () => {
    const footerContainer = document.getElementById("footer");

    if (!footerContainer) {
        console.warn("Element #footer introuvable dans le DOM.");
        return;
    }

    const footerPath = "/assets/footers/accueil/footer.html";
    const LONG_COLUMN_THRESHOLD = 7; // au-delà, la colonne passe sur 2 sous-colonnes de liens

    fetch(`${footerPath}?v=${Date.now()}`, { cache: "no-store" })
        .then((response) => {
            if (!response.ok) {
                throw new Error(`Erreur ${response.status}: Impossible de charger ${footerPath}`);
            }
            return response.text();
        })
        .then((data) => {
            footerContainer.innerHTML = data;

            const footer = footerContainer.querySelector(".main-footer");
            if (!footer) return;

            setupColumns(footer);
            setupSearch(footer);
            setupBackToTop(footer);
            setupYear(footer);
            setupReveal(footer);
        })
        .catch((error) => console.error("Erreur Footer:", error));

    /* ------------------------------------------------------------------
       Colonnes : compteur de liens, colonnes longues, accordéon mobile
       ------------------------------------------------------------------ */
    function setupColumns(footer) {
        const desktop = window.matchMedia("(min-width: 769px)");
        const columns = footer.querySelectorAll(".footer-nav-col");

        columns.forEach((col) => {
            const links = col.querySelectorAll(".footer-links li");
            const summary = col.querySelector("summary");

            // Colonne longue => 2 sous-colonnes de liens sur desktop
            if (links.length > LONG_COLUMN_THRESHOLD) {
                col.classList.add("is-long");
            }

            // Compteur de liens à côté du titre
            if (summary && !summary.querySelector(".footer-col-count")) {
                const count = document.createElement("span");
                count.className = "footer-col-count";
                count.textContent = links.length;
                count.setAttribute("aria-label", `${links.length} liens`);
                summary.appendChild(count);
            }

            // Sur desktop, impossible de replier une colonne
            if (summary) {
                summary.addEventListener("click", (event) => {
                    if (desktop.matches) event.preventDefault();
                });
            }
        });

        // Desktop : tout ouvert. Mobile : tout replié (accordéon).
        const syncOpenState = () => {
            columns.forEach((col) => {
                col.open = desktop.matches;
            });
        };

        syncOpenState();

        if (desktop.addEventListener) {
            desktop.addEventListener("change", syncOpenState);
        } else {
            desktop.addListener(syncOpenState); // anciens navigateurs
        }

        // Utilisé par la recherche pour restaurer l'état normal
        footer._syncOpenState = syncOpenState;
    }

    /* ------------------------------------------------------------------
       Recherche : filtre les liens en direct
       ------------------------------------------------------------------ */
    function setupSearch(footer) {
        const input = footer.querySelector("#footer-search-input");
        const emptyMessage = footer.querySelector("#footer-empty");
        const columns = footer.querySelectorAll(".footer-nav-col");

        if (!input) return;

        const normalize = (text) =>
            text
                .toLowerCase()
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "")
                .trim();

        input.addEventListener("input", () => {
            const query = normalize(input.value);
            let totalVisible = 0;

            columns.forEach((col) => {
                const items = col.querySelectorAll(".footer-links li");
                let visibleInCol = 0;

                items.forEach((li) => {
                    const match = !query || normalize(li.textContent).includes(query);
                    li.hidden = !match;
                    if (match) visibleInCol++;
                });

                col.hidden = visibleInCol === 0;
                totalVisible += visibleInCol;

                // Pendant une recherche, on déplie tout pour voir les résultats
                if (query && visibleInCol > 0) col.open = true;
            });

            if (emptyMessage) emptyMessage.hidden = totalVisible > 0;

            // Recherche vidée : on retrouve l'état normal (desktop ouvert / mobile replié)
            if (!query && typeof footer._syncOpenState === "function") {
                footer._syncOpenState();
            }
        });

        // Échap vide la recherche
        input.addEventListener("keydown", (event) => {
            if (event.key === "Escape" && input.value) {
                input.value = "";
                input.dispatchEvent(new Event("input"));
            }
        });
    }

    /* ------------------------------------------------------------------
       Bouton « Haut de page »
       ------------------------------------------------------------------ */
    function setupBackToTop(footer) {
        const button = footer.querySelector("#footer-top");
        if (!button) return;

        button.addEventListener("click", () => {
            const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
        });
    }

    /* ------------------------------------------------------------------
       Année du copyright automatique
       ------------------------------------------------------------------ */
    function setupYear(footer) {
        const year = footer.querySelector("[data-footer-year]");
        if (year) year.textContent = new Date().getFullYear();
    }

    /* ------------------------------------------------------------------
       Apparition du footer quand il entre dans l'écran
       (sans dépendance : plus besoin de GSAP)
       ------------------------------------------------------------------ */
    function setupReveal(footer) {
        if (!("IntersectionObserver" in window)) return;

        footer.classList.add("is-pending");

        const observer = new IntersectionObserver(
            (entries) => {
                entries.forEach((entry) => {
                    if (!entry.isIntersecting) return;
                    footer.classList.remove("is-pending");
                    footer.classList.add("is-visible");
                    observer.disconnect();
                });
            },
            { threshold: 0.05 }
        );

        observer.observe(footer);
    }
});