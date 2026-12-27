import { auth } from "/assets/js/firebase.js";
import { onAuthStateChanged, signOut, getIdTokenResult } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { api } from "/assets/js/api.js";
import { initLiquidGlassForChromium } from "/portail/js/liquid-glass.js";

// Gardé pour sidebar.js, qui importe cette fonction depuis navbar.js
export { initLiquidGlassForChromium };

const fermetures = [];

function fermerTousLesDropdowns() {
    fermetures.forEach(fermer => fermer());
}

function initNavbar() {
    fetch("/portail/js/navbar.html")
        .then(response => {
            if (!response.ok) {
                throw new Error("Erreur lors du chargement de la navbar");
            }
            return response.text();
        })
        .then(data => {
            const container = document.getElementById("navbar-container");
            if (container) {
                container.innerHTML = data;
                configurerDropdowns();
                activerLienNavbar();
                chargerProfilEtAuth();
                configurerDeconnexion();
            }
        })
        .catch(error => console.error("Détails de l'erreur :", error));
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initNavbar);
} else {
    initNavbar();
}

/* =====================================================================
   Chaque bouton de la navbar se transforme en son menu (ressorts)
   ===================================================================== */
const CSS_MORPH = `
html .nav-dropdown.morph {
    padding: 0; overflow: hidden; corner-shape: round;
    transform: none !important; transition: none !important;
}
html .nav-dropdown.morph-actif { opacity: 1; visibility: visible; pointer-events: auto; }
.morph-rose, .morph-label { position: absolute; inset: 0; pointer-events: none; }
.morph-rose { background: #FC8FB0; }
.morph-label > * { flex: none; margin: 0 !important; }
.morph-label {
    display: flex; align-items: center; justify-content: center; gap: .3em;
    color: #fff; font-weight: 700; font-size: 13px; white-space: nowrap;
}
.morph-contenu { position: absolute; top: 0; padding: 10px 0; box-sizing: border-box; }
html .morph-cache { visibility: hidden; }
`;

function configurerDropdowns() {
    if (!document.getElementById("morph-css")) {
        const style = document.createElement("style");
        style.id = "morph-css";
        style.textContent = CSS_MORPH;
        document.head.appendChild(style);
    }

    transformer(".profile-trigger", "dropdown-profile", { largeur: 230, ancre: "gauche" });
    transformer(".btn-create-trigger", "dropdown-create", { largeur: 250, ancre: "centre", rose: true });
    transformer(".notification-trigger", "dropdown-notifications", { largeur: 310, ancre: "droite" });

    // Un clic à l'intérieur d'un menu ne le ferme pas
    window.addEventListener("click", e => {
        if (!e.target.closest(".nav-dropdown")) fermerTousLesDropdowns();
    });
}

function transformer(selecteur, idMenu, { largeur, ancre, rose: estRose = false }) {
    const btn = document.querySelector(selecteur);
    const menu = document.getElementById(idMenu);
    if (!btn || !menu) return;

    const creer = classe => Object.assign(document.createElement("div"), { className: classe });
    const contenu = creer("morph-contenu");
    contenu.append(...menu.childNodes);
    const rose = creer("morph-rose");
    const label = creer("morph-label");
    if (estRose) menu.append(rose);
    menu.append(contenu, label);
    menu.classList.remove("dropdown-center", "dropdown-right");
    menu.classList.add("morph");

    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-controls", idMenu);
    if (btn.tagName !== "BUTTON") {
        btn.setAttribute("role", "button");
        btn.tabIndex = 0;
        btn.addEventListener("keydown", e => {
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); btn.click(); }
        });
    }

    // Copie du bouton (photo et pastille à jour) qui se fond dans le menu
    function copierBouton() {
        if (btn.tagName === "BUTTON") {
            label.innerHTML = btn.innerHTML;
            const st = getComputedStyle(btn);
            Object.assign(label.style, { font: st.font, color: st.color, gap: st.gap, letterSpacing: st.letterSpacing });
            return;
        }
        const copie = btn.cloneNode(true);
        copie.querySelectorAll("[id]").forEach(el => el.removeAttribute("id"));
        copie.removeAttribute("tabindex");
        copie.setAttribute("aria-hidden", "true");
        Object.assign(copie.style, { width: `${depart.width}px`, height: `${depart.height}px` });
        label.replaceChildren(copie);
    }

    // Chaque propriété a son ressort : la largeur part vite, la hauteur et
    // les coins suivent avec du retard, ce qui donne l'effet "goutte"
    const ressort = (raideur, frein) => ({ x: 0, v: 0, cible: 0, raideur, frein });
    const s = {
        w: ressort(340, 23),
        h: ressort(210, 19),
        r: ressort(150, 22),
        p: ressort(230, 30), // fondu entre bouton et menu
    };
    let ouvert = false;
    let image = null;
    let avant = 0;
    let depart; // position et taille du bouton

    const borne = v => Math.max(0, Math.min(1, v));

    function dessiner() {
        const p = borne(s.p.x);
        const w = Math.max(20, s.w.x);
        const h = Math.max(20, s.h.x);
        // Le menu grandit depuis le bouton, sans sortir de l'écran
        const voulu = ancre === "gauche" ? depart.left
            : ancre === "droite" ? depart.right - w
                : depart.left + (depart.width - w) / 2;
        const gauche = Math.max(8, Math.min(voulu, window.innerWidth - w - 8));

        Object.assign(menu.style, {
            top: `${depart.top}px`,
            left: `${gauche}px`,
            right: "auto",
            width: `${w}px`,
            height: `${h}px`,
            borderRadius: `${Math.max(0, Math.min(s.r.x, w / 2, h / 2))}px`,
        });
        rose.style.opacity = 1 - p;
        label.style.opacity = borne(1 - p * 2.5);
        label.style.filter = `blur(${p * 8}px)`;
        const texte = borne((p - 0.3) / 0.7);
        // Pas de blur animé sur le contenu (coûteux à chaque frame) : fondu + échelle suffisent
        contenu.style.opacity = texte;
        contenu.style.transform = `scale(${0.8 + 0.2 * texte})`;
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
        btn.classList.remove("morph-cache");
        relais = menu.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: "ease-out", fill: "forwards" });
        relais.onfinish = finir;
    }

    function terminer() {
        cancelAnimationFrame(image);
        image = null;
        for (const k in s) { s[k].x = s[k].cible; s[k].v = 0; }
        dessiner();
        // Défilement seulement si le menu dépasse l'écran
        menu.style.overflowY = ouvert && contenu.offsetHeight > s.h.x + 1 ? "auto" : "hidden";
        menu.classList.remove("morph-bouge", "morph-pret-retrait");
        if (ouvert) {
            menu.dispatchEvent(new CustomEvent("lg:redessiner", { bubbles: true }));
        } else {
            rendreLeBouton();
        }
    }

    function animer(maintenant) {
        const ecoule = Math.min((maintenant - avant) / 1000, 0.032);
        avant = maintenant;
        let repos = true;

        for (const k in s) {
            const a = s[k];
            for (let i = 0; i < 4; i++) {
                const dt = ecoule / 4;
                a.v += (a.raideur * (a.cible - a.x) - a.frein * a.v) * dt;
                a.x += a.v * dt;
            }
            const seuil = k === "p" ? 0.005 : 0.4;
            if (Math.abs(a.cible - a.x) > seuil || Math.abs(a.v) > seuil * 10) repos = false;
        }

        if (repos) return terminer();
        dessiner();
        // Presque revenu à la taille du bouton : on commence déjà le fondu
        if (!ouvert && s.p.x < 0.08 && Math.abs(s.w.x - s.w.cible) < 3 && Math.abs(s.h.x - s.h.cible) < 3) rendreLeBouton();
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
            s.w.x = depart.width;
            s.h.x = depart.height;
            s.r.x = depart.height / 2;
            s.p.x = 0;
            copierBouton();
        }
        const l = Math.min(largeur, window.innerWidth - 16);
        Object.assign(contenu.style, {
            width: `${l}px`,
            left: ancre === "gauche" ? "0" : ancre === "centre" ? `calc(50% - ${l / 2}px)` : "auto",
            right: ancre === "droite" ? "0" : "auto",
            transformOrigin: ancre === "gauche" ? "top left" : ancre === "droite" ? "top right" : "top center",
        });
        menu.style.zIndex = etat ? "10002" : "10001";
        menu.style.overflowY = "hidden";
        menu.scrollTop = 0;
        s.w.cible = etat ? l : depart.width;
        s.h.cible = etat ? hauteur() : depart.height;
        s.r.cible = etat ? 28 : depart.height / 2;
        s.p.cible = etat ? 1 : 0;

        menu.classList.remove("morph-pret-retrait");
        menu.classList.add("morph-actif", "morph-bouge");
        btn.classList.add("morph-cache");
        dessiner();
        // Pré-génère le filtre SVG à la taille FINALE dès le tout début de l'ouverture
        if (etat) {
            menu.dispatchEvent(new CustomEvent("lg:redessiner", {
                bubbles: true,
                detail: { w: s.w.cible, h: s.h.cible, r: s.r.cible }
            }));
        }
        lancer();
    }

    function lancer() {
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return terminer();
        cancelAnimationFrame(image);
        avant = performance.now();
        image = requestAnimationFrame(animer);
    }

    function hauteur() {
        return Math.min(contenu.offsetHeight, window.innerHeight - depart.top - 8);
    }

    // Les notifications arrivent après coup : le menu s'adapte
    new ResizeObserver(() => {
        if (!ouvert) return;
        s.h.cible = hauteur();
        menu.classList.remove("morph-pret-retrait");
        menu.classList.add("morph-bouge");
        lancer();
    }).observe(contenu);

    btn.addEventListener("click", e => {
        e.stopPropagation();
        fermerTousLesDropdowns();
        basculer(true);
    });
    document.addEventListener("keydown", e => {
        if (e.key === "Escape" && ouvert) { basculer(false); terminer(); finir(); btn.focus(); }
    });
    window.addEventListener("resize", () => {
        if (menu.classList.contains("morph-actif")) { basculer(false); terminer(); finir(); }
    });

    fermetures.push(() => basculer(false));
}

function activerLienNavbar() {
    const currentPage = window.location.pathname.split("/").pop();
    const pageName = currentPage === "" ? "index.html" : currentPage;
    const navLinks = document.querySelectorAll(".nav-dropdown a");

    navLinks.forEach(link => {
        const linkPage = link.getAttribute("href");
        if (pageName === linkPage) {
            link.classList.add("active");
        }
    });
}

function chargerProfilEtAuth() {
    onAuthStateChanged(auth, async (user) => {
        if (!user) {
            const navAvatar = document.getElementById("nav-avatar");
            if (navAvatar) navAvatar.src = "/assets/img/icons/pdp-compte.png";
            return;
        }

        chargerNotifications(user.uid);

        let isAdmin = false;

        try {
            const userData = await api.get(`/api/users/${user.uid}`);

            if (userData && !userData.error) {
                const customPhoto = userData.photoURL;
                const navAvatar = document.getElementById("nav-avatar");
                if (customPhoto && navAvatar) {
                    navAvatar.src = api.fileUrl(customPhoto);
                }

                if (userData.role === "admin" || userData.role === "Admin") {
                    isAdmin = true;
                }
            }

            if (!isAdmin) {
                const tokenResult = await getIdTokenResult(user);
                isAdmin = tokenResult?.claims?.role === "admin" || tokenResult?.claims?.admin === true;
            }

            const dropdownProfile = document.getElementById("dropdown-profile");
            if (dropdownProfile) {
                const existingAdminLink = dropdownProfile.querySelector(".admin-link-item");

                if (isAdmin && !existingAdminLink) {
                    const adminLink = document.createElement("a");
                    adminLink.href = "admin/index.html";
                    adminLink.className = "admin-link-item";
                    adminLink.innerHTML = `<i class="fa-solid fa-user-shield"></i> Administration`;

                    const logoutBtn = dropdownProfile.querySelector("#logout-button") || dropdownProfile.querySelector("#btn-logout");
                    if (logoutBtn) {
                        logoutBtn.before(adminLink);
                    } else {
                        (dropdownProfile.querySelector(".morph-contenu") || dropdownProfile).appendChild(adminLink);
                    }
                }
            }

        } catch (error) {
            console.error("Erreur récupération profil D1:", error);
        }
    });
}

async function chargerNotifications(uid) {
    const listEl = document.getElementById("nav-notif-list");
    const badgeEl = document.getElementById("nav-notif-badge");

    if (!listEl) return;

    try {
        const notifications = await api.get(`/api/users/${uid}/notifications`);

        if (!Array.isArray(notifications) || notifications.length === 0) {
            listEl.innerHTML = `<div class="notif-item-empty">Aucune notification</div>`;
            if (badgeEl) badgeEl.style.display = "none";
            return;
        }

        const unreadCount = notifications.filter(n => !n.isRead && !n.read).length;

        if (badgeEl) {
            if (unreadCount > 0) {
                badgeEl.textContent = unreadCount > 99 ? "99+" : unreadCount;
                badgeEl.style.display = "inline-block";
            } else {
                badgeEl.style.display = "none";
            }
        }

        const recentNotifs = notifications.slice(0, 5);
        listEl.innerHTML = recentNotifs.map(n => {
            const isUnread = !n.isRead && !n.read;
            const targetUrl = n.link || "notification.html";
            return `
                <a href="${targetUrl}" class="notif-item ${isUnread ? 'unread' : ''}">
                    <div class="notif-title">${escapeHtml(n.title || 'Notification')}</div>
                    <div class="notif-body">${escapeHtml(n.message || '')}</div>
                </a>
            `;
        }).join("");

    } catch (error) {
        console.error("Erreur lors du chargement des notifications:", error);
        listEl.innerHTML = `<div class="notif-item-empty">Erreur de chargement</div>`;
    }
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function configurerDeconnexion() {
    document.addEventListener("click", (e) => {
        if (e.target && (e.target.id === "btn-logout" || e.target.id === "logout-button")) {
            e.preventDefault();
            signOut(auth).then(() => {
                window.location.href = "/login.html";
            }).catch(error => {
                console.error("Erreur déconnexion:", error);
            });
        }
    });
}