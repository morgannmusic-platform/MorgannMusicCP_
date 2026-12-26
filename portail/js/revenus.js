import { auth } from "/assets/js/firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { api } from "/assets/js/api.js";

let chartInstance = null;
let toutesLesFinances = [];

const ORDRE_MOIS = {
    "Janvier": 1, "Février": 2, "Mars": 3, "Avril": 4,
    "Mai": 5, "Juin": 6, "Juillet": 7, "Août": 8,
    "Septembre": 9, "Octobre": 10, "Novembre": 11, "Décembre": 12
};

// ==========================================================================
// MENU EN VERRE POUR LE SÉLECTEUR D'ANNÉE (même comportement que recherche-morph.js)
// ==========================================================================
let menuVerreAnnee = null;

function initMenuVerreSelect(select) {
    if (!select || !/Chrome\//.test(navigator.userAgent)) return;

    if (!document.getElementById("rm-select-glass-css")) {
        const style = document.createElement("style");
        style.id = "rm-select-glass-css";
        style.textContent = `
.rm-choix {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 8px 16px;
    border-radius: 999px;
    font-family: inherit;
    font-size: 13.5px;
    font-weight: 600;
    color: var(--p);
    cursor: pointer;
    background: linear-gradient(160deg, rgba(255,255,255,.45), rgba(255,255,255,.08) 55%, rgba(255,255,255,.25));
    border: 1px solid transparent;
    box-shadow: inset 1px 1px 1px rgba(255,255,255,.95), inset -1px -1px 1px rgba(255,255,255,.6), 0 4px 12px #d87c9830;
    outline: none;
    transition: border-color .2s ease, box-shadow .2s ease;
}
.rm-choix:focus-visible { border-color: var(--primary); }
.rm-choix::after {
    content: "";
    width: 6px;
    height: 6px;
    margin-top: -3px;
    border: solid currentColor;
    border-width: 0 2px 2px 0;
    transform: rotate(45deg);
}
@media (prefers-color-scheme: dark) {
    .rm-choix {
        color: #ffffff;
        background: linear-gradient(160deg, rgba(255,255,255,.16), rgba(255,255,255,.04) 55%, rgba(255,255,255,.1));
        box-shadow: inset 1px 1px 1px rgba(255,255,255,.35), inset -1px -1px 1px rgba(255,255,255,.18), 0 4px 12px rgba(0,0,0,.35);
    }
}
.rm-menu {
    position: fixed;
    z-index: 10005;
    box-sizing: border-box;
    padding: 0;
    overflow: hidden;
    overscroll-behavior: contain;
    background: linear-gradient(160deg, rgba(255,255,255,.28), rgba(255,255,255,0) 45%, rgba(255,255,255,.12)), var(--lg-teinte, var(--card));
    box-shadow: var(--lg-ombre, var(--shadow));
    -webkit-backdrop-filter: blur(10px) saturate(180%);
    backdrop-filter: var(--lg-filtre, blur(10px)) saturate(180%) brightness(1.06);
}
.rm-menu[hidden] { display: none; }
.rm-liste {
    box-sizing: border-box;
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 6px;
}.rm-label {
    position: absolute;
    top: 0;
    left: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    white-space: nowrap;
    pointer-events: none;
}
.rm-label::after {
    content: "";
    width: 6px;
    height: 6px;
    margin-top: -3px;
    border: solid currentColor;
    border-width: 0 2px 2px 0;
    transform: rotate(45deg);
}
.rm-menu button {
    display: block;
    width: 100%;
    padding: 10px 14px;
    border: 0;
    border-radius: 20px;
    background: none;
    cursor: pointer;
    font-family: inherit;
    font-size: 14px;
    font-weight: 650;
    text-align: left;
    color: var(--lg-texte, var(--text-main));
    text-shadow: var(--lg-halo, none);
}
.rm-menu button:hover,
.rm-menu button[aria-current="true"] {
    background: #FC8FB0;
    color: #fff;
    text-shadow: none;
}
`;
        document.head.appendChild(style);
    }

    // Nettoyage si on régénère après le fetch
    if (menuVerreAnnee) {
        menuVerreAnnee.detruire();
        menuVerreAnnee = null;
    }

    let actif = null;
    const reduit = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
    const boite2 = (left, top, width, height, rayon) => ({
        left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`, borderRadius: `${rayon}px`,
    });
    const fondu = (el, de, vers, duree, delai = 0) =>
        el.animate([{ opacity: de }, { opacity: vers }], { duration: duree, delay: delai, fill: "both" });
    const arreter = menu => menu.getAnimations({ subtree: true }).forEach(a => a.cancel());

    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.className = "year-select rm-choix";
    bouton.textContent = select.selectedOptions[0]?.text || "Chargement...";
    bouton.setAttribute("aria-expanded", "false");
    select.style.display = "none";
    select.after(bouton);

    const menu = document.createElement("div");
    menu.className = "rm-menu";
    menu.hidden = true;
    const liste = document.createElement("div");
    liste.className = "rm-liste";
    const label = document.createElement("span");
    label.className = "rm-label";
    label.setAttribute("aria-hidden", "true");
    menu.append(liste, label);
    document.body.append(menu);

    function habiller() {
        const st = getComputedStyle(bouton);
        label.textContent = bouton.textContent;
        Object.assign(label.style, {
            font: st.font,
            color: st.color,
            width: `${bouton.offsetWidth}px`,
            height: `${bouton.offsetHeight}px`,
        });
        return label;
    }

    function fermerMenu(net = false) {
        if (!actif) return;
        actif = null;
        bouton.setAttribute("aria-expanded", "false");
        menu.style.pointerEvents = "none";
        const finir = () => {
            if (actif) return;
            menu.hidden = true;
            bouton.style.visibility = "";
        };
        const de = menu.getBoundingClientRect();
        const rayon = getComputedStyle(menu).borderTopLeftRadius;
        arreter(menu);
        if (net || reduit()) return finir();
        const r = bouton.getBoundingClientRect();
        habiller();
        fondu(liste, 1, 0, 110);
        fondu(label, 0, 1, 160, 80);
        const fin = boite2(r.left, r.top, r.width, r.height, r.height / 2);
        menu.animate([boite2(de.left, de.top, de.width, de.height, parseFloat(rayon)), fin],
            { duration: 260, easing: "cubic-bezier(.3, .8, .3, 1)", fill: "forwards" }).onfinish = finir;
    }

    function ouvrirMenu() {
        if (select.options.length === 0) return;
        fermerMenu(true);
        arreter(menu);
        const r = bouton.getBoundingClientRect();
        const l = Math.min(Math.max(200, r.width), innerWidth - 16);
        menu.hidden = false;
        menu.style.pointerEvents = "";
        liste.style.width = `${l}px`;
        const h = Math.min(liste.offsetHeight, innerHeight - 16);
        const left = Math.max(8, Math.min(r.left + (r.width - l) / 2, innerWidth - l - 8));
        const top = Math.max(8, Math.min(r.top, innerHeight - h - 8));
        actif = { dx: left - r.left, dy: top - r.top };
        bouton.setAttribute("aria-expanded", "true");
        habiller();
        bouton.style.visibility = "hidden";
        menu.scrollTop = 0;
        const fin = boite2(left, top, l, h, 26);
        Object.assign(menu.style, fin, { overflowY: "hidden" });
        menu.dispatchEvent(new CustomEvent("lg:redessiner", { bubbles: true, detail: { w: l, h, r: 26 } }));
        const ouvert = () => { menu.style.overflowY = "auto"; };
        if (reduit()) { label.style.opacity = 0; return ouvert(); }
        label.style.opacity = "";
        fondu(label, 1, 0, 140);
        fondu(liste, 0, 1, 220, 100);
        menu.animate([boite2(r.left, r.top, r.width, r.height, r.height / 2), fin],
            { duration: 420, easing: "cubic-bezier(.3, 1.3, .5, 1)" }).onfinish = ouvert;
    }

    function remplirOptions() {
        liste.innerHTML = "";
        bouton.textContent = select.selectedOptions[0]?.text || "";
        for (const option of select.options) {
            const choix = document.createElement("button");
            choix.type = "button";
            choix.textContent = option.text;
            choix.setAttribute("aria-current", String(option.selected));
            choix.addEventListener("click", () => {
                select.value = option.value;
                bouton.textContent = option.text;
                liste.querySelectorAll("button").forEach(b => b.setAttribute("aria-current", String(b === choix)));
                select.dispatchEvent(new Event("change"));
                fermerMenu();
            });
            liste.append(choix);
        }
    }

    function suivre(e) {
        if (!actif || e?.target === menu) return;
        const r = bouton.getBoundingClientRect();
        if (r.top < 0 || r.bottom > innerHeight) return fermerMenu();
        menu.style.left = `${r.left + actif.dx}px`;
        menu.style.top = `${r.top + actif.dy}px`;
    }

    const onClickDoc = e => { if (actif && !e.target.closest(".rm-menu, .rm-choix")) fermerMenu(); };
    const onKeyDoc = e => { if (e.key === "Escape") fermerMenu(); };
    const onResize = () => suivre();

    bouton.addEventListener("click", () => actif ? fermerMenu() : ouvrirMenu());
    document.addEventListener("click", onClickDoc);
    document.addEventListener("keydown", onKeyDoc);
    window.addEventListener("scroll", suivre, { passive: true, capture: true });
    window.addEventListener("resize", onResize);

    remplirOptions();

    menuVerreAnnee = {
        maj: remplirOptions,
        detruire() {
            document.removeEventListener("click", onClickDoc);
            document.removeEventListener("keydown", onKeyDoc);
            window.removeEventListener("scroll", suivre, { capture: true });
            window.removeEventListener("resize", onResize);
            bouton.remove();
            menu.remove();
            select.style.display = "";
        }
    };
}

// ==========================================================================
// LOGIQUE FINANCIÈRE
// ==========================================================================
onAuthStateChanged(auth, async (user) => {
    if (user) {
        if (typeof chargerProfilNavbar === 'function') {
            chargerProfilNavbar(null, user);
        }
        initMenuVerreSelect(document.getElementById("select-year"));
        await chargerDonneesFinancieresArtiste(user.uid);
    } else {
        window.location.href = "/login.html?redirect=" + encodeURIComponent(window.location.pathname + window.location.search);
    }
});

async function chargerDonneesFinancieresArtiste(uid) {
    const tbody = document.getElementById("client-history-body");
    const selectYear = document.getElementById("select-year");

    try {
        const finances = await api.get(`/api/users/${uid}/finances`);
        toutesLesFinances = Array.isArray(finances) ? finances : [];

        if (toutesLesFinances.length === 0) {
            tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; color:#94a3b8;">Aucun relevé financier n'a encore été publié pour votre compte.</td></tr>`;
            selectYear.innerHTML = `<option value="">Aucune donnée</option>`;
            menuVerreAnnee?.maj();
            genererGraphique([], []);
            return;
        }

        const anneesTrouvees = new Set();
        toutesLesFinances.forEach((f) => {
            const periodStr = f.period || "";
            const parts = periodStr.trim().split(" ");
            const mois = parts[0] || "Inconnu";
            const annee = parts[1] || "Inconnue";

            if (parts[1]) anneesTrouvees.add(annee);

            f.mois = mois;
            f.annee = annee;
            f.moisIndex = ORDRE_MOIS[mois] || 99;
        });

        selectYear.innerHTML = "";

        const anneesTriees = Array.from(anneesTrouvees).sort((a, b) => b - a);

        if (anneesTriees.length === 0) {
            selectYear.innerHTML = `<option value="all">Toutes</option>`;
        } else {
            anneesTriees.forEach(annee => {
                const opt = document.createElement("option");
                opt.value = annee;
                opt.textContent = annee;
                selectYear.appendChild(opt);
            });
        }

        selectYear.onchange = () => afficherDonneesPourAnnee(selectYear.value);
        menuVerreAnnee?.maj();

        afficherDonneesPourAnnee(anneesTriees[0] || "all");

    } catch (err) {
        tbody.innerHTML = `<tr><td colspan="4" style="color:#f43f5e; text-align:center;">Erreur de lecture : ${err.message}</td></tr>`;
    }
}

function afficherDonneesPourAnnee(anneeCible) {
    const tbody = document.getElementById("client-history-body");
    tbody.innerHTML = "";

    let financesFiltrees = toutesLesFinances.filter(item => anneeCible === "all" || item.annee === anneeCible);

    financesFiltrees.sort((a, b) => a.moisIndex - b.moisIndex);

    if (financesFiltrees.length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; color:#94a3b8;">Aucune donnée pour l'année ${anneeCible}.</td></tr>`;
        genererGraphique([], []);
        return;
    }

    let donneesGraphique = {};

    financesFiltrees.forEach((f) => {
        const totalMoisKey = `${f.mois}`;
        const amount = Number(f.amount || 0);

        donneesGraphique[totalMoisKey] = (donneesGraphique[totalMoisKey] || 0) + amount;

        const isNegative = amount < 0;
        const formattedAmount = isNegative
            ? `- ${Math.abs(amount).toFixed(2)} €`
            : `+ ${amount.toFixed(2)} €`;
        const amountClass = isNegative ? 'text-red' : 'text-green';

        const tr = document.createElement("tr");
        tr.innerHTML = `
                <td style="font-weight:600;">${f.period}</td>
                <td>${f.releaseTitle || "Vente directe catalogue"}</td>
                <td>${f.artistName || "-"}</td>
                <td class="${amountClass}">${formattedAmount}</td>
            `;
        tbody.appendChild(tr);
    });

    const labelsGraphique = Object.keys(donneesGraphique).sort((a, b) => (ORDRE_MOIS[a] || 99) - (ORDRE_MOIS[b] || 99));
    const valeursGraphique = labelsGraphique.map(m => donneesGraphique[m]);

    genererGraphique(labelsGraphique, valeursGraphique);
}

function genererGraphique(labels, data) {
    const ctx = document.getElementById('analyticsChart').getContext('2d');
    const isDarkMode = window.matchMedia('(prefers-color-scheme: dark)').matches;

    if (chartInstance) {
        chartInstance.destroy();
    }

    chartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: 'Royalties Net (€)',
                data: data,
                borderColor: '#FC8FB0',
                backgroundColor: '#fc8fb052',
                borderWidth: 3,
                tension: 0.3,
                fill: true
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false }
            },
            scales: {
                y: {
                    grid: { color: isDarkMode ? 'rgba(252, 143, 176, 0.1)' : 'rgba(0,0,0,0.05)' },
                    ticks: { color: isDarkMode ? '#ffccd9' : '#666' }
                },
                x: {
                    grid: { display: false },
                    ticks: { color: isDarkMode ? '#ffccd9' : '#666' }
                }
            }
        }
    });
}