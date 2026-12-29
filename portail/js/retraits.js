import { auth } from "/assets/js/firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { api } from "/assets/js/api.js";

let currentUser = null;
let soldeDisponible = 0;
const alertBox = document.getElementById('alert-box');

const escapeHtml = v => String(v).replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const frais = v => Number(v) > 0 ? `${Number(v).toFixed(2)} €` : "-";

function showAlert(msg, isError = false) {
    alertBox.textContent = msg;
    alertBox.className = `alert ${isError ? 'alert-error' : 'alert-success'}`;
    alertBox.style.display = 'block';
}

onAuthStateChanged(auth, async (user) => {
    if (user) {
        currentUser = user;

        try {
            const userData = await api.get(`/api/users/${user.uid}`);
            if (userData && userData.iban) {
                document.getElementById('iban').value = userData.iban;
            }

            await calculerSoldeEtHistorique(user.uid);
        } catch (err) {
            console.error("Erreur d'initialisation :", err);
        }
    } else {
        window.location.href = "/login.html?redirect=" + encodeURIComponent(window.location.pathname + window.location.search);
    }
});

async function calculerSoldeEtHistorique(userId) {
    const tbody = document.getElementById("user-history-body");
    try {
        const finances = await api.get(`/api/users/${userId}/finances`);
        let soldeTotal = 0;
        if (Array.isArray(finances)) {
            finances.forEach(f => {
                soldeTotal += Number(f.amount || 0);
            });
        }

        const withdrawals = await api.get(`/api/withdrawals`);
        let userWithdrawals = [];

        if (Array.isArray(withdrawals)) {
            userWithdrawals = withdrawals.filter(w => w.user_uid
                ? w.user_uid === userId
                : (w.userId === userId || w.userEmail === currentUser.email));
        }

        // Calcul en centimes. Les frais n'entrent jamais dans le solde.
        const cents = v => Math.round(Number(v || 0) * 100);
        const somme = list => list.reduce((total, w) => total + cents(w.amount), 0);
        const envoyes = somme(userWithdrawals.filter(w => w.status === "envoyé"));
        const enCours = somme(userWithdrawals.filter(w => w.status !== "envoyé" && w.status !== "refusé"));
        const gains = cents(soldeTotal);

        // Affiché : gains - retraits envoyés. Demandable : on réserve aussi les demandes en cours.
        const solde = Math.max(0, gains - envoyes) / 100;
        soldeDisponible = Math.max(0, gains - envoyes - enCours) / 100;

        document.getElementById("wallet-balance-display").textContent = `${solde.toFixed(2)} €`;

        tbody.innerHTML = "";
        if (userWithdrawals.length === 0) {
            tbody.innerHTML = `<tr><td colspan="6" class="table-message">Aucune demande effectuée pour le moment.</td></tr>`;
            return;
        }

        userWithdrawals.sort((a, b) => new Date(b.created_at || b.createdAt || 0) - new Date(a.created_at || a.createdAt || 0));

        userWithdrawals.forEach(r => {
            const tr = document.createElement("tr");
            let dateStr = r.created_at || r.createdAt ? new Date(r.created_at || r.createdAt).toLocaleDateString("fr-FR") : "-";

            let badgeClass = "badge-demande";
            if (r.status === "envoyé") badgeClass = "badge-envoye";
            if (r.status === "refusé") badgeClass = "badge-refuse";

            tr.innerHTML = `
                        <td>${dateStr}</td>
                        <td><strong>${Number(r.amount || 0).toFixed(2)} €</strong></td>
                        <td class="iban-cell">${escapeHtml(r.iban || "-")}</td>
                        <td>${frais(r.fee_amount)}</td>
                        <td>${frais(r.fee_refunded)}</td>
                        <td><span class="badge ${badgeClass}">${escapeHtml(r.status || "demandé")}</span></td>
                    `;
            tbody.appendChild(tr);
        });

    } catch (err) {
        console.error("Erreur chargement solde/historique :", err);
        tbody.innerHTML = `<tr><td colspan="6" style="color:red; text-align:center;">Erreur de chargement</td></tr>`;
    }
}

document.getElementById('withdraw-form').addEventListener('submit', async (e) => {
    e.preventDefault();

    const amount = parseFloat(document.getElementById('amount').value);
    const iban = document.getElementById('iban').value.trim();
    const saveIban = document.getElementById('save-iban').checked;

    if (amount < 3) {
        showAlert("Le montant minimum pour effectuer un retrait est de 3 €.", true);
        return;
    }

    if (amount > soldeDisponible) {
        showAlert(`Vous ne pouvez pas demander un montant supérieur à votre solde disponible, demandes en cours déduites (${soldeDisponible.toFixed(2)} €).`, true);
        return;
    }

    if (!iban) {
        showAlert("Veuillez renseigner un IBAN valide.", true);
        return;
    }

    try {
        if (saveIban) {
            await api.patch(`/api/users/${currentUser.uid}`, { iban: iban });
        }

        const response = await api.post('/api/withdrawals', {
            userId: currentUser.uid,
            userEmail: currentUser.email || "",
            amount: amount,
            iban: iban
        });

        if (response && response.error) {
            throw new Error(response.error);
        }

        showAlert("Votre demande de retrait a été enregistrée avec succès !");
        document.getElementById('amount').value = '';

        await calculerSoldeEtHistorique(currentUser.uid);

    } catch (err) {
        showAlert("Erreur lors de la demande : " + err.message, true);
    }
});