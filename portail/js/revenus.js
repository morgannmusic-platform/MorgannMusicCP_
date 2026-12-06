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

onAuthStateChanged(auth, async (user) => {
    if (user) {
        if (typeof chargerProfilNavbar === 'function') {
            chargerProfilNavbar(null, user);
        }
        await chargerDonneesFinancieresArtiste(user.uid);
    } else {
        window.location.href = "/login.html?redirect=" + encodeURIComponent(window.location.pathname + window.location.search);
    }
});

async function chargerDonneesFinancieresArtiste(uid) {
    const tbody = document.getElementById("client-history-body");

    try {
        const finances = await api.get(`/api/users/${uid}/finances`);
        toutesLesFinances = Array.isArray(finances) ? finances : [];

        if (toutesLesFinances.length === 0) {
            tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; color:#94a3b8;">Aucun relevé financier n'a encore été publié pour votre compte.</td></tr>`;
            document.getElementById("select-year").innerHTML = `<option value="">Aucune donnée</option>`;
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

        const selectYear = document.getElementById("select-year");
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
