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
            applySidebarLiquidGlass();
        })
        .catch(error => console.error("Détails de l'erreur sidebar :", error));
});

async function applySidebarLiquidGlass() {
    try {
        const { initLiquidGlassForChromium } = await import("/portail/js/liquid-glass.js");
        if (initLiquidGlassForChromium) initLiquidGlassForChromium();
    } catch (e) {
        // Ignore si liquid-glass.js est absent
    }
}

let moreMenuMorph = null;
let moreMenuOpen = false;

function syncMoreMenuState(open) {
    moreMenuOpen = open;
    const menu = document.getElementById("more-links-menu");
    const wrapper = document.querySelector(".more-dropdown-wrapper");
    menu?.classList.toggle("open", open);
    menu?.classList.toggle("is-open", open);
    wrapper?.classList.toggle("open", open);
}

window.MMCPMoreMenu = {
    setOpen(open) {
        const next = Boolean(open);
        if (moreMenuMorph) moreMenuMorph.basculer(next);
        else syncMoreMenuState(next);
    },
};

initPexalRuntime();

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

                const rawPlan = String(profile?.planName || profile?.plan_name || "starter").trim().toLowerCase();
                const hasDriveAccess = ["pro", "future legende", "future légende", "future-legende"].includes(rawPlan);
                driveLinks.forEach(link => {
                    link.style.display = hasDriveAccess ? "flex" : "none";
                });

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
                        link.remove();
                    } else {
                        link.style.display = "flex";
                    }
                });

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
            // Silencieux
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
        btnMore.classList.toggle("active", isMoreChildActive);
    }
}

async function initNavbarMoreMenu() {
    const btnMore = document.getElementById("btn-more");
    const menu = document.getElementById("more-links-menu");
    if (!btnMore || !menu) return;

    const { transformer } = await import("/portail/js/morph.js");
    const mobile = () => window.innerWidth < 768;

    moreMenuMorph = transformer(btnMore, menu, {
        largeur: () => (mobile() ? Math.min(220, window.innerWidth - 16) : 200),
        hauteurMax: 230,
        // Le menu naît du bouton et grandit vers le haut (son bas reste sur celui du bouton)
        placer: (bouton, l, h) => ({
            left: mobile() ? bouton.left + bouton.width / 2 - l / 2 : bouton.left,
            top: bouton.bottom - h,
        }),
        style: { gap: "2px", padding: "6px" },
        surChange: syncMoreMenuState,
    });
    if (moreMenuOpen) moreMenuMorph.basculer(true);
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

async function initPexalRuntime() {
    const loadScript = (src) => new Promise((resolve) => {
        if (document.querySelector(`script[src="${src}"]`)) return resolve(true);
        const s = document.createElement("script");
        s.src = src;
        s.onload = () => resolve(true);
        s.onerror = () => resolve(false);
        document.body.appendChild(s);
    });

    const okCore = await loadScript("/assets/js/pexal/pexal.js");
    const okUi = await loadScript("/assets/js/pexal/pexal-ui.js");

    if (okCore && okUi && typeof window.initPexalProd === "function") {
        window.initPexalProd();
    }
}