import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { auth } from "/assets/js/firebase.js";
import { api } from "/assets/js/api.js";
import { initLiquidGlassForChromium } from "/portail/js/liquid-glass.js";
import { transformer } from "/portail/js/morph.js";

document.addEventListener("DOMContentLoaded", () => {
    const navbarContainer = document.getElementById("navbar");

    if (!navbarContainer) {
        console.warn("Element #navbar introuvable dans le DOM.");
        return;
    }

    const navbarPath = "/assets/navbars/accueil/navbar.html";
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

    const syncLiquidGlass = () => {
        requestAnimationFrame(() => initLiquidGlassForChromium());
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

            navbarEl?.setAttribute("data-lg", "accueil");
            mobileMenu?.classList.add("popup-content");

            const hasGsap = typeof gsap !== "undefined";
            const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            const canAnimate = hasGsap && !reducedMotion;

            const mobileNavLinksContainer = document.createElement("div");
            mobileNavLinksContainer.className = "mobile-nav-links";
            if (desktopNavLinks) {
                mobileNavLinksContainer.innerHTML = desktopNavLinks.innerHTML;
                mobileNavLinksContainer.querySelectorAll(".nav-item").forEach((link) => {
                    link.classList.remove("nav-item");
                });
            }
            mobileMenu.appendChild(mobileNavLinksContainer);

            const mobileAuthLinksDiv = document.createElement("div");
            mobileAuthLinksDiv.className = "mobile-auth-links";
            mobileMenu.appendChild(mobileAuthLinksDiv);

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
                            syncLiquidGlass();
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

            let isMobileOpen = false;
            let overlayTimeout;

            navbarContainer.appendChild(mobileMenu);
            mobileMenu.style.zIndex = "3050";
            mobileMenuOverlay.style.transition = "opacity .35s ease";

            const syncMobileMenuState = (open) => {
                isMobileOpen = open;
                menuToggle?.classList.toggle("is-active", open);
                menuToggle?.setAttribute("aria-expanded", String(open));
                menuToggle?.setAttribute("aria-label", open ? "Fermer le menu" : "Ouvrir le menu");
                mobileMenuOverlay.setAttribute("aria-hidden", String(!open));
                clearTimeout(overlayTimeout);

                if (open) {
                    mobileMenuOverlay.style.display = "block";
                    requestAnimationFrame(() => {
                        if (isMobileOpen) mobileMenuOverlay.style.opacity = "1";
                    });
                } else {
                    mobileMenuOverlay.style.opacity = "0";
                    overlayTimeout = setTimeout(() => {
                        if (!isMobileOpen) mobileMenuOverlay.style.display = "none";
                    }, 350);
                }
            };

            const morphMobile = menuToggle && transformer(menuToggle, mobileMenu, {
                largeur: () => Math.min(320, window.innerWidth * 0.75),
                style: { padding: "60px 20px 20px" },
                tiroir: true,
                surChange: syncMobileMenuState,
            });

            const openMobileMenu = () => {
                if (isMobileOpen) return;
                if (morphMobile) morphMobile.basculer(true);
                else syncMobileMenuState(true);
                syncLiquidGlass();
            };

            const closeMobileMenu = () => {
                if (!isMobileOpen) return;
                if (morphMobile) morphMobile.basculer(false);
                else syncMobileMenuState(false);
            };

            window.addEventListener("resize", () => {
                if (window.innerWidth > 768) closeMobileMenu();
            });

            const attachMobileMenuLinkListeners = () => {
                mobileMenu.querySelectorAll("a, button").forEach((link) => {
                    link.addEventListener("click", () => closeMobileMenu());
                });
            };

            let morphProfil = null;
            const retirerMorphProfil = () => {
                morphProfil?.detruire();
                morphProfil = null;
            };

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
                syncLiquidGlass();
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
                        <div class="profile-menu popup-content" id="profile-menu">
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
                        navbarContainer.appendChild(profileMenu);
                        profileMenu.style.zIndex = "3200";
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
                syncLiquidGlass();
            };

            const cachedUser = getUserCache();
            if (cachedUser) {
                renderConnected(cachedUser.user, cachedUser.isAdmin, cachedUser.customPhotoURL, cachedUser.planName);
            } else {
                renderDisconnected();
            }

            menuToggle?.addEventListener("click", () => {
                if (isMobileOpen) closeMobileMenu();
                else openMobileMenu();
            });

            mobileMenuOverlay?.addEventListener("click", (e) => {
                if (e.target === mobileMenuOverlay) closeMobileMenu();
            });

            if (logo && canAnimate) {
                logo.addEventListener("mouseenter", () => {
                    gsap.to(logo, { scale: 1.08, duration: 0.45, ease: "expo.out", overwrite: "auto" });
                });
                logo.addEventListener("mouseleave", () => {
                    gsap.to(logo, { scale: 1, duration: 0.45, ease: "power3.out", overwrite: "auto" });
                });
            }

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

            syncLiquidGlass();
            animateNavbar();
        })
        .catch((error) => console.error("Erreur Navbar:", error));
});
