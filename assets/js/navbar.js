import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { auth } from "/assets/js/firebase.js";
import { api } from "/assets/js/api.js";
import "/portail/js/liquid-glass.js";
import { transformer } from "/portail/js/morph.js";

document.addEventListener("DOMContentLoaded", () => {
    const navbarContainer = document.getElementById("navbar");

    if (!navbarContainer) {
        console.warn("Element #navbar introuvable dans le DOM.");
        return;
    }

    const navbarPath = "/assets/navbars/accueil/navbar.html";

    // --- GESTION DU CACHE LOCALSTORAGE ---
    const CACHE_KEY = "mm_user_cache";

    const saveUserCache = (data) => {
        try {
            localStorage.setItem(CACHE_KEY, JSON.stringify(data));
        } catch (e) {
            console.error("Erreur sauvegarde cache:", e);
        }
    };

    const getUserCache = () => {
        try {
            const cached = localStorage.getItem(CACHE_KEY);
            return cached ? JSON.parse(cached) : null;
        } catch (e) {
            return null;
        }
    };

    const clearUserCache = () => {
        localStorage.removeItem(CACHE_KEY);
    };

    fetch(navbarPath)
        .then((response) => {
            if (!response.ok) {
                throw new Error(`Erreur ${response.status}: Impossible de charger le fichier ${navbarPath}`);
            }
            return response.text();
        })
        .then((data) => {
            navbarContainer.innerHTML = data;

            const desktopNavLinks = navbarContainer.querySelector("#desktop-nav-links");
            const mobileMenuOverlay = navbarContainer.querySelector("#mobile-menu-overlay");
            const mobileMenu = navbarContainer.querySelector("#mobile-menu");
            const menuToggle = navbarContainer.querySelector("#menu-toggle");
            const navAuth = navbarContainer.querySelector("#nav-auth");
            const navbarEl = navbarContainer.querySelector(".navbar");
            const logo = navbarContainer.querySelector(".nav-logo");

            if (!navAuth) return;

            const hasGsap = typeof gsap !== "undefined";
            const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            const canAnimate = hasGsap && !reducedMotion;

            // Création des conteneurs mobiles
            const mobileNavLinksContainer = document.createElement("div");
            mobileNavLinksContainer.className = "mobile-nav-links";
            if (desktopNavLinks) mobileNavLinksContainer.innerHTML = desktopNavLinks.innerHTML;
            mobileMenu.appendChild(mobileNavLinksContainer);

            const mobileAuthLinksDiv = document.createElement("div");
            mobileAuthLinksDiv.className = "mobile-auth-links";
            mobileMenu.appendChild(mobileAuthLinksDiv);

            // --- ANIMATION D'ENTRÉE NAVBAR ---
            const animateNavbar = () => {
                if (!canAnimate) {
                    if (navbarEl) navbarEl.style.opacity = "1";
                    navbarContainer.querySelectorAll(".nav-logo, .nav-auth, .nav-item").forEach((el) => {
                        el.style.opacity = "1";
                    });
                    return;
                }

                gsap.context(() => {
                    const tl = gsap.timeline({
                        defaults: { ease: "expo.out" },
                        onComplete: () => {
                            gsap.set([navbarEl, ".nav-item", ".nav-logo", ".nav-auth"], {
                                clearProps: "transform"
                            });
                        }
                    });

                    tl.fromTo(
                        navbarEl,
                        { y: -32, opacity: 0 },
                        { y: 0, opacity: 1, duration: 0.9 }
                    )
                        .fromTo(
                            [".nav-logo", ".nav-auth"],
                            { y: -14, opacity: 0 },
                            { y: 0, opacity: 1, duration: 0.75, stagger: 0.12 },
                            "-=0.6"
                        )
                        .fromTo(
                            ".nav-item",
                            { y: -12, opacity: 0 },
                            { y: 0, opacity: 1, duration: 0.65, stagger: 0.08 },
                            "-=0.58"
                        );
                }, navbarContainer);
            };

            // --- MENU MOBILE (le hamburger se transforme en panneau) ---
            let isMobileOpen = false;

            // Sous la navbar, pour que le hamburger devenu croix reste cliquable
            navbarContainer.appendChild(mobileMenu);
            mobileMenu.style.zIndex = "3050";
            mobileMenuOverlay.style.transition = "opacity .35s ease";

            const morphMobile = menuToggle && transformer(menuToggle, mobileMenu, {
                largeur: () => Math.min(320, window.innerWidth * 0.75),
                style: { padding: "60px 20px 20px" },
                tiroir: true,
            });

            const openMobileMenu = () => {
                if (isMobileOpen) return;
                isMobileOpen = true;
                menuToggle?.classList.add("is-active");
                mobileMenuOverlay.style.display = "block";
                requestAnimationFrame(() => {
                    if (isMobileOpen) mobileMenuOverlay.style.opacity = "1";
                });
                morphMobile?.basculer(true);
            };

            const closeMobileMenu = () => {
                if (!isMobileOpen) return;
                isMobileOpen = false;
                menuToggle?.classList.remove("is-active");
                mobileMenuOverlay.style.opacity = "0";
                setTimeout(() => {
                    if (!isMobileOpen) mobileMenuOverlay.style.display = "none";
                }, 350);
                morphMobile?.basculer(false);
            };

            window.addEventListener("resize", () => {
                if (window.innerWidth > 768) closeMobileMenu();
            });

            const attachMobileMenuLinkListeners = () => {
                mobileMenu.querySelectorAll("a, button").forEach((link) => {
                    link.addEventListener("click", () => closeMobileMenu());
                });
            };

            // --- MENU PROFIL (le bouton se transforme en menu) ---
            let morphProfil = null;
            const retirerMorphProfil = () => {
                morphProfil?.detruire();
                morphProfil = null;
            };

            // --- RENDU AUTH ---
            const renderDisconnected = () => {
                retirerMorphProfil();
                clearUserCache();
                const authHtml = `
                    <a class="auth-link" href="/login.html">Se connecter</a>
                    <a class="auth-link" href="/signin.html">S'inscrire</a>
                `;
                navAuth.innerHTML = authHtml;
                mobileAuthLinksDiv.innerHTML = authHtml;
                attachMobileMenuLinkListeners();
            };

            const renderConnected = (user, isAdmin, customPhotoURL, planName) => {
                const photo = customPhotoURL
                    ? api.fileUrl(customPhotoURL)
                    : (user.photoURL || "/assets/img/icons/pdp-compte.png");

                const adminItem = isAdmin
                    ? `<a href="/portail/admin/index.html">Tableau de bord admin</a>`
                    : "";

                const isLabel = planName && planName.toLowerCase() === "label";
                const portalHref = isLabel ? "/portail/label/index.html" : "/portail/index.html";
                const portalText = isLabel ? "Portail Label" : "Portail Utilisateur";

                const profileHtml = `
                    <div class="profile-wrap">
                        <button class="profile-button" id="profile-button" aria-label="Ouvrir le menu profil">
                            <img src="${photo}" alt="Photo de profil">
                        </button>
                        <div class="profile-menu" id="profile-menu">
                            <a href="${portalHref}">${portalText}</a>
                            <a href="/account.html">Espace compte</a>
                            ${adminItem}
                            <button type="button" class="danger" id="logout-button">Se déconnecter</button>
                        </div>
                    </div>
                `;

                const mobileProfileHtml = `
                    <div class="profile-wrap mobile-profile-wrap">
                        <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 12px; padding-bottom: 12px; border-bottom: 1px solid rgba(255,255,255,0.1);">
                            <img src="${photo}" alt="Photo de profil" style="width: 42px; height: 42px; border-radius: 50%; object-fit: cover; border: 2px solid var(--text-nb);">
                            <span style="color: var(--text-nb); font-weight: 600; font-size: 0.95rem;">Mon Compte</span>
                        </div>
                        <a href="${portalHref}">${portalText}</a>
                        <a href="/account.html">Espace compte</a>
                        ${adminItem}
                        <button type="button" class="danger" id="mobile-logout-button" style="background:none; border:none; color:#ffdde8; text-align:left; padding:8px 0; font-size:1rem; cursor:pointer;">Se déconnecter</button>
                    </div>
                `;

                retirerMorphProfil();
                navAuth.innerHTML = profileHtml;
                mobileAuthLinksDiv.innerHTML = mobileProfileHtml;

                const setupProfileMenu = (container) => {
                    const profileButton = container.querySelector("#profile-button");
                    const profileMenu = container.querySelector("#profile-menu");
                    const logoutButton = container.querySelector("#logout-button");

                    if (profileButton && profileMenu) {
                        // Sorti de .navbar pour que le verre floute bien la page
                        navbarContainer.appendChild(profileMenu);
                        profileMenu.style.zIndex = "3200"; // au-dessus de la navbar
                        morphProfil = transformer(profileButton, profileMenu, {
                            largeur: () => 230,
                            placer: (bouton, l) => ({ left: bouton.right - l, top: bouton.top }),
                            style: { padding: "0.45rem" },
                            rayon: 16,
                        });
                    }

                    logoutButton?.addEventListener("click", async () => {
                        clearUserCache();
                        await signOut(auth);
                        window.location.href = "/login.html";
                    });
                };

                const mobileLogoutBtn = mobileAuthLinksDiv.querySelector("#mobile-logout-button");
                mobileLogoutBtn?.addEventListener("click", async () => {
                    clearUserCache();
                    await signOut(auth);
                    window.location.href = "/login.html";
                });

                setupProfileMenu(navAuth);
                attachMobileMenuLinkListeners();
            };

            // Chargement immédiat depuis le cache localStorage
            const cachedUser = getUserCache();
            if (cachedUser) {
                renderConnected(cachedUser.user, cachedUser.isAdmin, cachedUser.customPhotoURL, cachedUser.planName);
            }

            // Events menu mobile
            menuToggle?.addEventListener("click", () => {
                if (isMobileOpen) closeMobileMenu();
                else openMobileMenu();
            });

            mobileMenuOverlay?.addEventListener("click", (e) => {
                if (e.target === mobileMenuOverlay) closeMobileMenu();
            });

            // Micro-interaction logo
            if (logo && canAnimate) {
                logo.addEventListener("mouseenter", () => {
                    gsap.to(logo, { scale: 1.08, duration: 0.45, ease: "expo.out", overwrite: "auto" });
                });
                logo.addEventListener("mouseleave", () => {
                    gsap.to(logo, { scale: 1, duration: 0.45, ease: "power3.out", overwrite: "auto" });
                });
            }

            // Vérification Firebase en arrière-plan
            onAuthStateChanged(auth, async (user) => {
                if (!user) {
                    renderDisconnected();
                    return;
                }

                let isAdmin = false;
                let customPhotoURL = null;
                let planName = null;

                try {
                    const userData = await api.get(`/api/users/${user.uid}`);
                    if (userData) {
                        isAdmin = userData.role === "admin";
                        customPhotoURL = userData.photoURL || null;
                        planName = userData.planName || null;
                    }
                } catch (error) {
                    console.error("Erreur récupération profil D1:", error);
                }

                const userDataToCache = {
                    user: { uid: user.uid, photoURL: user.photoURL },
                    isAdmin,
                    customPhotoURL,
                    planName
                };

                saveUserCache(userDataToCache);
                renderConnected(userDataToCache.user, isAdmin, customPhotoURL, planName);
            });

            animateNavbar();
        })
        .catch((error) => console.error("Erreur Navbar:", error));
});