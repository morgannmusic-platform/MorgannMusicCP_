document.addEventListener("DOMContentLoaded", () => {
    fetch("/portail/js/sidebar.html")
        .then(response => {
            if (!response.ok) {
                throw new Error("Erreur lors du chargement de la sidebar");
            }
            return response.text();
        })
        .then(data => {
            const container = document.getElementById("sidebar-container");
            if (container) {
                container.innerHTML = data;
            }

            checkAccompagnementAccess();
            activerLienSidebar();
            initNavbarMoreMenu();
            initCopyrightYear();
            initSiteVersion();
            updateUserFeaturesAccess();
            initSubscriptionPopup();
        })
        .catch(error => console.error("Détails de l'erreur sidebar :", error));
});

async function initSubscriptionPopup() {
    try {
        await import("/portail/js/subscription-popup.js");
    } catch (error) {
        console.warn("Impossible d'initialiser la popup d'abonnement :", error);
    }
}

async function updateUserFeaturesAccess() {
    const driveLinks = [...document.querySelectorAll('a[href="/portail/drive.html"], a[href="drive.html"]')];
    const litualLinks = [...document.querySelectorAll('#link-litual-ai, a[href="/portail/litual.html"], a[href="litual.html"]')];

    if (!driveLinks.length && !litualLinks.length) return;

    try {
        const { auth } = await import("/assets/js/firebase.js");
        const { onAuthStateChanged } = await import("https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js");
        const { api } = await import("/assets/js/api.js");

        onAuthStateChanged(auth, async (user) => {
            if (!user) {
                driveLinks.forEach(link => link.style.display = "none");
                litualLinks.forEach(link => link.style.display = "none");
                return;
            }

            try {
                const profile = await api.get(`/api/users/${user.uid}`);

                // Gestion de l'accès au Drive
                const rawPlan = String(profile?.planName || profile?.plan_name || "starter").trim().toLowerCase();
                const hasDriveAccess = ["pro", "future legende", "future légende", "future-legende"].includes(rawPlan);
                driveLinks.forEach(link => {
                    link.style.display = hasDriveAccess ? "flex" : "none";
                });

                // Gestion du blocage Litual AI
                const isLitualBlocked = Boolean(
                    profile?.blockLitualAI === true ||
                    profile?.blockLitualAI === 1 ||
                    profile?.blockLitualAI === "true" ||
                    profile?.block_litual_ai === 1 ||
                    profile?.block_litual_ai === true ||
                    profile?.litualAiBlocked === true
                );

                litualLinks.forEach(link => {
                    if (isLitualBlocked) {
                        link.remove(); // Supprime complètement le lien du DOM s'il est bloqué
                    } else {
                        link.style.display = "flex";
                    }
                });

                // Redirection de sécurité si l'utilisateur tente d'accéder directement à litual.html par l'URL
                if (isLitualBlocked && window.location.pathname.includes("litual.html")) {
                    window.location.href = "/portail/index.html";
                }

            } catch (error) {
                driveLinks.forEach(link => link.style.display = "none");
                litualLinks.forEach(link => link.style.display = "none");
            }
        });
    } catch (error) {
        driveLinks.forEach(link => link.style.display = "none");
        litualLinks.forEach(link => link.style.display = "none");
    }
}

async function checkAccompagnementAccess() {
    const lienAccompagnement = document.getElementById("link-accompagnement");
    if (!lienAccompagnement) return;

    let userRole = localStorage.getItem("user_role");

    if (userRole === "admin" || userRole === "artist") {
        lienAccompagnement.style.display = "flex";
        return;
    }

    const hasToken = localStorage.getItem("token") || sessionStorage.getItem("token");

    if (hasToken) {
        try {
            const { api } = await import("/assets/js/api.js");
            const response = await api.get("/api/me");
            const user = response.user || response;
            userRole = user ? user.role : null;

            if (userRole) {
                localStorage.setItem("user_role", userRole);
            }
        } catch (error) {
            // Silencieux pour ne pas polluer la console
        }
    }

    if (!userRole) {
        const pageText = document.body.innerText.toLowerCase();
        if (pageText.includes("admin") || pageText.includes("artist")) {
            userRole = pageText.includes("admin") ? "admin" : "artist";
        }
    }

    if (userRole === "admin" || userRole === "artist") {
        lienAccompagnement.style.display = "flex";
    } else {
        lienAccompagnement.style.display = "none";
    }
}

function activerLienSidebar() {
    const normalizePath = (p) => {
        if (!p) return "";
        let path = p.split("?")[0].split("#")[0];
        if (path.length > 1 && path.endsWith("/")) {
            path = path.slice(0, -1);
        }
        if (path === "/portail/index.html" || path === "/portail") {
            return "/portail/index.html";
        }
        return path;
    };

    const currentPath = normalizePath(window.location.pathname);
    const sidebarLinks = document.querySelectorAll("#sidebar-container a, .responsive-nav a");

    let isMoreChildActive = false;

    sidebarLinks.forEach(link => {
        link.classList.remove("active");
        const href = link.getAttribute("href");
        if (!href) return;

        const absolutePath = normalizePath(new URL(href, window.location.origin).pathname);

        if (currentPath === absolutePath) {
            link.classList.add("active");

            if (link.closest(".more-menu")) {
                isMoreChildActive = true;
            }
        }
    });

    const btnMore = document.getElementById("btn-more");
    if (btnMore) {
        if (isMoreChildActive) {
            btnMore.classList.add("active");
        } else {
            btnMore.classList.remove("active");
        }
    }
}

function initNavbarMoreMenu() {
    const moreWrapper = document.querySelector(".more-dropdown-wrapper");
    const btnMore = document.getElementById("btn-more");

    if (btnMore && moreWrapper) {
        btnMore.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            moreWrapper.classList.toggle("open");
        });

        window.addEventListener("click", () => {
            moreWrapper.classList.remove("open");
        });
    }
}

function initCopyrightYear() {
    const copyrightElem = document.getElementById("copyright-year");
    if (copyrightElem) {
        const currentYear = new Date().getFullYear();
        copyrightElem.textContent = `Morgann Music CP © Tout droit réserver ${currentYear}`;
    }
}

async function initSiteVersion() {
    const versionElem = document.getElementById("sidebar-site-version");
    if (!versionElem) return;

    try {
        const { api } = await import("/assets/js/api.js");
        const versions = await api.get("/api/versions");

        if (Array.isArray(versions) && versions.length > 0) {
            versionElem.textContent = versions[0].version ? `${versions[0].version}` : "";
        } else {
            versionElem.textContent = "";
        }
    } catch (error) {
        versionElem.textContent = "";
    }
}