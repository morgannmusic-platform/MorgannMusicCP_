import {
    signInWithEmailAndPassword,
    signInWithPopup,
    GoogleAuthProvider,
    FacebookAuthProvider,
    GithubAuthProvider,
    TwitterAuthProvider,
    OAuthProvider,
    onAuthStateChanged,
    signOut,
    sendPasswordResetEmail,
    getAdditionalUserInfo,
    deleteUser
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { auth } from "/assets/js/firebase.js";
import { api } from "/assets/js/api.js";

const form = document.getElementById("login-form");
const feedback = document.getElementById("feedback");
const googleBtn = document.getElementById("google-login-btn");
const facebookBtn = document.getElementById("facebook-login-btn");
const githubBtn = document.getElementById("github-login-btn");
const twitterBtn = document.getElementById("twitter-login-btn");
const microsoftBtn = document.getElementById("microsoft-login-btn");
const credentialsGroup = document.getElementById("credentials-group");
const totpGroup = document.getElementById("totp-group");
const totpInput = document.getElementById("totp-code");
const submitBtn = document.getElementById("submit-btn");

let awaitingTotp = false;
let handlingLogin = false;

const getPostLoginRedirect = () => {
    const params = new URLSearchParams(window.location.search);
    const redirect = params.get("redirect");

    if (!redirect) {
        try {
            if (document.referrer) {
                const referrer = new URL(document.referrer);
                if (referrer.origin === window.location.origin
                    && !["/login.html", "/signin.html"].includes(referrer.pathname)) {
                    return `${referrer.pathname}${referrer.search}${referrer.hash}`;
                }
            }
        } catch (_) { }

        return "/account.html";
    }

    try {
        const target = new URL(redirect, window.location.origin);
        if (target.origin !== window.location.origin) return "/account.html";

        if (redirect === "paiement") {
            const plan = params.get("plan");
            return plan ? `/paiement.html?plan=${encodeURIComponent(plan)}` : "/tarifs.html";
        }

        return `${target.pathname}${target.search}${target.hash}`;
    } catch (_) {
        return "/account.html";
    }
};

const redirectAfterLogin = () => {
    window.location.replace(getPostLoginRedirect());
};

const getSessionSecurityKey = (uid) => `mmcp_security_login_${uid || "unknown"}`;

const sendSecurityAlertEmail = async (email, firstName = "Artiste", reason = "connexion") => {
    try {
        const securityHtml = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Alerte de sécurité | Morgann Music CP</title>
</head>
<body style="margin: 0; padding: 0; background-color: #EAFFC6; font-family: 'Segoe UI', Arial, sans-serif;">
  <table border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color: #EAFFC6; table-layout: fixed;">
    <tr>
      <td align="center" style="padding: 0 0 40px 0;">
        <table border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color: #FC8FB0; text-align: center;">
          <tr>
            <td style="padding: 16px 20px;">
              <a href="https://mm-cp.uk/portail/" style="color: #EAFFC6; text-decoration: none; font-weight: 700; font-size: 15px; margin-right: 25px;">Portail</a>
              <a href="https://mm-cp.uk/" style="color: #EAFFC6; text-decoration: none; font-weight: 700; font-size: 15px;">Accueil</a>
            </td>
          </tr>
        </table>
        <table border="0" cellpadding="0" cellspacing="0" width="90%" style="max-width: 580px; margin-top: 30px; background-color: #f8ffe7; border-radius: 36px; box-shadow: 0 12px 28px rgba(0, 0, 0, 0.15); border: 1px solid #e1f5be;">
          <tr>
            <td style="padding: 35px 30px; text-align: left;">
              <div style="text-align: center; margin-bottom: 20px;">
                <img src="https://mm-cp.uk/assets/img/icons/sombre.png" alt="Logo MMCP" width="90" height="auto" style="display: block; margin: 0 auto; border: 0; width: 90px; outline: none; text-decoration: none;">
              </div>
              <h1 style="color: #2c3e10; font-size: 24px; font-weight: 800; margin: 0 0 10px 0; text-align: center; font-family: sans-serif;">Alerte de sécurité 🔒</h1>
              <p style="color: #556b2f; font-size: 15px; margin: 0 0 25px 0; text-align: center; font-weight: 500; font-family: sans-serif;">Une nouvelle connexion a été détectée sur ton compte.</p>
              <table border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color: #ffffff; border-radius: 24px; border: 1px solid #e0f0c0; margin-bottom: 20px;">
                <tr>
                  <td style="padding: 25px;">
                    <h2 style="color: #FC8FB0; font-size: 17px; margin: 0 0 12px 0; font-weight: 800; font-family: sans-serif;">Est-ce bien toi ?</h2>
                    <p style="color: #3e2837; font-size: 14px; margin: 0 0 15px 0; line-height: 1.6; font-family: sans-serif;">
                      Si tu es à l'origine de cette connexion, tu peux ignorer cet e-mail. Dans le cas contraire, nous te conseillons de modifier ton mot de passe immédiatement depuis ton espace personnel.
                    </p>
                    <div style="text-align: center; margin-top: 25px;">
                      <a href="https://mm-cp.uk/account.html" style="display: inline-block; background-color: #FC8FB0; color: #EAFFC6; text-decoration: none; padding: 12px 30px; border-radius: 50px; font-weight: 700; font-size: 14px; font-family: sans-serif;">Gérer mon compte</a>
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
        <table border="0" cellpadding="0" cellspacing="0" width="90%" style="max-width: 580px; margin-top: 20px; text-align: center;">
          <tr>
            <td style="color: #789048; font-size: 12px; line-height: 1.6; padding: 10px; font-family: sans-serif;">
              <p style="margin: 0 0 4px 0;">© Morgann Music CP — Tous droits réservés.</p>
              <p style="margin: 0;">Ceci est un message automatique de sécurité.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

        const result = await api.post("/api/send-email", {
            toEmail: email,
            subject: "Alerte de sécurité : Nouvelle connexion détectée",
            htmlContent: securityHtml,
            senderEmail: "notifications@mm-cp.uk",
            replyToEmail: "support@mm-cp.uk"
        });

        console.log(`Sécurité ${reason} envoyée`, { email, result });
    } catch (error) {
        console.error("Échec de l'envoi de l'e-mail d'alerte de sécurité :", error);
    }
};

const maybeSendLoginSecurityAlert = async (user, reason = "connexion") => {
    if (!user || !user.email) return;

    const key = getSessionSecurityKey(user.uid);
    if (sessionStorage.getItem(key)) {
        return;
    }

    let firstName = "Artiste";
    try {
        const userData = await api.get(`/api/users/${user.uid}`);
        if (userData?.firstName) firstName = userData.firstName;
    } catch (err) {
        console.warn("Impossible de récupérer le prénom pour l'alerte sécurité:", err);
    }

    sessionStorage.setItem(key, "1");
    await sendSecurityAlertEmail(user.email, firstName, reason);
};

const getTotpKey = (uid) => `mmcp_totp_ok_${uid}`;

// Lève une erreur si le compte ne peut pas être lu : on ne saute jamais le 2FA par défaut.
const isTotpRequired = async (user) => {
    // Pas de code après une connexion Google, GitHub, Facebook, X ou Microsoft (même règle que dans le Worker).
    const { signInProvider } = await user.getIdTokenResult();
    if (["google.com", "github.com", "facebook.com", "twitter.com", "microsoft.com"].includes(signInProvider)) return false;

    const userData = await api.get(`/api/users/${user.uid}`);
    if (!userData || userData.error) throw new Error("Impossible de vérifier la sécurité du compte. Réessaie.");
    return userData.totpEnabled === true || userData.authMethod === "totp";
};

const showTotpStep = () => {
    awaitingTotp = true;
    credentialsGroup.classList.add("is-hidden");
    // Des champs masqués mais "required" bloqueraient l'envoi du formulaire.
    credentialsGroup.querySelectorAll("input").forEach((input) => input.removeAttribute("required"));
    totpGroup.classList.remove("is-hidden");
    totpInput.setAttribute("required", "required");
    submitBtn.textContent = "Vérifier le code";
    feedback.textContent = "Entrez le code de votre application d'authentification.";
    feedback.className = "feedback success";
    totpInput.focus();
};

const handleSocialLogin = async (provider, providerLabel) => {
    handlingLogin = true;
    feedback.textContent = "";
    feedback.className = "feedback";

    try {
        const result = await signInWithPopup(auth, provider);
        const user = result.user;
        const additionalInfo = getAdditionalUserInfo(result);

        if (additionalInfo?.isNewUser) {
            try {
                await deleteUser(user);
            } catch (_) {
                try {
                    await signOut(auth);
                } catch (_) { }
            }

            feedback.textContent = `Aucun compte Firebase n'est lié à ce profil ${providerLabel}. Crée d'abord un compte avec ton e-mail et un mot de passe. Si tu viens de changer ton mot de passe, connecte-toi par e-mail puis re-lie ${providerLabel} dans les paramètres de ton compte.`;
            feedback.classList.add("error");
            return;
        }

        sessionStorage.removeItem(getTotpKey(user.uid));
        if (await isTotpRequired(user)) {
            showTotpStep();
            return;
        }

        let firstName = "Artiste";
        try {
            const userData = await api.get(`/api/users/${user.uid}`);
            if (userData?.firstName) {
                firstName = userData.firstName;
            } else if (userData?.email) {
                firstName = userData.email.split("@")[0];
            }
        } catch (err) {
            console.error("Erreur récupération nom utilisateur:", err);
        }

        feedback.textContent = "Connexion réussie. Redirection...";
        feedback.classList.add("success");

        setTimeout(() => redirectAfterLogin(), 500);
        if (user.email) {
            await sendSecurityAlertEmail(user.email, firstName, `connexion ${providerLabel}`);
        }
    } catch (error) {
        if (error?.code === "auth/account-exists-with-different-credential") {
            feedback.textContent = `Un compte existe déjà avec cette adresse e-mail. Connecte-toi avec ton e-mail et ton mot de passe. Si tu viens de changer ton mot de passe, tu dois re-lier ${providerLabel} depuis ton espace compte.`;
        } else if (error?.code !== "auth/popup-closed-by-user") {
            feedback.textContent = `Échec de la connexion ${providerLabel}.`;
        }
        feedback.classList.add("error");
        if (auth.currentUser) await signOut(auth);
    } finally {
        handlingLogin = false;
    }
};

onAuthStateChanged(auth, async (user) => {
    if (user && !awaitingTotp && !handlingLogin) {
        const valid = await ensureValidSession(user);
        if (!valid) return;
        try {
            if (!sessionStorage.getItem(getTotpKey(user.uid)) && await isTotpRequired(user)) {
                showTotpStep();
                return;
            }
        } catch (error) {
            console.error("Vérification 2FA impossible :", error);
            feedback.textContent = "Impossible de vérifier la sécurité du compte. Recharge la page.";
            feedback.className = "feedback error";
            return;
        }
        await maybeSendLoginSecurityAlert(user, "connexion");
        redirectAfterLogin();
    }
});

form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    handlingLogin = true;

    feedback.textContent = "";
    feedback.className = "feedback";

    const email = form.email.value.trim();
    const password = form.password.value;
    const totpCode = totpInput?.value.trim();

    try {
        if (!awaitingTotp) {
            if (!email || !password) {
                throw new Error("Veuillez remplir tous les champs.");
            }

            const userCredential = await signInWithEmailAndPassword(auth, email, password);
            const user = userCredential.user;

            sessionStorage.removeItem(getTotpKey(user.uid));
            let totpRequired;
            try {
                totpRequired = await isTotpRequired(user);
            } catch (error) {
                await signOut(auth);
                throw error;
            }

            if (totpRequired) {
                showTotpStep();
                return;
            }

            await maybeSendLoginSecurityAlert(user, "connexion");

            feedback.textContent = "Connexion réussie. Redirection...";
            feedback.classList.add("success");
            redirectAfterLogin();

        } else {
            if (!/^\d{6}$/.test(totpCode || "")) {
                throw new Error("Veuillez entrer un code à 6 chiffres valide.");
            }

            const user = auth.currentUser;
            if (!user) throw new Error("Session expirée. Recharge la page et reconnecte-toi.");

            const result = await api.post("/api/me/totp/verify", { code: totpCode });
            if (result?.valid !== true) {
                throw new Error(result?.error || "Code invalide.");
            }

            sessionStorage.setItem(getTotpKey(user.uid), "1");
            await maybeSendLoginSecurityAlert(user, "connexion");

            feedback.textContent = "Connexion réussie. Redirection...";
            feedback.classList.add("success");
            redirectAfterLogin();
        }

    } catch (error) {
        feedback.textContent = error.message || "Email, mot de passe ou code invalide.";
        feedback.classList.add("error");
    } finally {
        handlingLogin = false;
    }
});

googleBtn?.addEventListener("click", () => {
    handleSocialLogin(new GoogleAuthProvider(), "Google");
});

githubBtn?.addEventListener("click", () => {
    const provider = new GithubAuthProvider();
    provider.addScope("user:email");
    handleSocialLogin(provider, "GitHub");
});

facebookBtn?.addEventListener("click", () => {
    handleSocialLogin(new FacebookAuthProvider(), "Facebook");
});

twitterBtn?.addEventListener("click", () => {
    handleSocialLogin(new TwitterAuthProvider(), "X");
});

microsoftBtn?.addEventListener("click", () => {
    handleSocialLogin(new OAuthProvider("microsoft.com"), "Microsoft");
});

async function ensureValidSession(user) {
    try {
        await user.getIdToken(false);
        return true;
    } catch (error) {
        console.warn("Session Firebase invalide:", error?.code || error?.message || error);
        try {
            await signOut(auth);
        } catch (_) { }
        return false;
    }
}

const forgotBtn = document.getElementById("forgot-password-btn");
let resetModal = null;

const openForgotPasswordModal = () => {
    if (!resetModal) {
        resetModal = document.createElement("div");
        resetModal.style.cssText = "position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,0.55);backdrop-filter:blur(8px);padding:1rem;";
        resetModal.innerHTML = `
          <div style="background:#fffaf0;border:1px solid rgba(116,84,35,0.22);border-radius:28px;padding:1.8rem;width:min(440px,100%);box-shadow:0 20px 50px rgba(0,0,0,0.25);display:grid;gap:0.8rem;">
            <h2 style="color:#d0a75a;margin:0;font-size:1.3rem;">Mot de passe oublié</h2>
            <p style="color:#5c4a2d;font-size:0.88rem;margin:0;">Saisis ton adresse e-mail pour recevoir un lien de réinitialisation Firebase.</p>
            <p style="color:#8a5a18;background:rgba(220,168,84,0.14);border:1px solid rgba(220,168,84,0.35);border-radius:14px;padding:0.65rem 0.85rem;font-size:0.8rem;line-height:1.45;margin:0;">
              Par sécurité, réinitialiser ton mot de passe dissocie Google, GitHub, Facebook, X et Microsoft de ton compte. Après t'être reconnecté par e-mail, pense à les re-lier dans ton espace compte.
            </p>
            <input type="email" id="fp-email" placeholder="ton@email.com" required>
            <p id="fp-feedback" class="feedback" style="margin:0;"></p>
            <div style="display:flex;gap:0.5rem;margin-top:0.3rem;">
              <button type="button" id="fp-cancel" style="flex:1;padding:0.7rem;border-radius:999px;border:1px solid rgba(116,84,35,0.25);background:#fff;cursor:pointer;font-weight:600;color:#2b2112;">Annuler</button>
              <button type="button" id="fp-submit" style="flex:1;padding:0.7rem;border-radius:999px;border:none;background:linear-gradient(135deg,#dca854,#bd8a36);color:#fff;cursor:pointer;font-weight:700;">Envoyer le lien</button>
            </div>
          </div>
        `;
        document.body.appendChild(resetModal);

        const fpEmail = resetModal.querySelector("#fp-email");
        const fpFeedback = resetModal.querySelector("#fp-feedback");
        const fpSubmit = resetModal.querySelector("#fp-submit");
        const fpCancel = resetModal.querySelector("#fp-cancel");

        fpCancel.addEventListener("click", () => resetModal.classList.add("is-hidden"));

        fpSubmit.addEventListener("click", async () => {
            fpFeedback.textContent = "";
            fpFeedback.className = "feedback";
            const email = fpEmail.value.trim();

            if (!email || !email.includes("@")) {
                fpFeedback.textContent = "Adresse e-mail invalide.";
                fpFeedback.classList.add("error");
                return;
            }

            fpSubmit.disabled = true;
            try {
                await sendPasswordResetEmail(auth, email);
                fpFeedback.textContent = "Lien envoyé ! Vérifie ta boîte mail (et les spams). Une fois ton mot de passe modifié, reconnecte-toi par e-mail et re-lie Google, GitHub, Facebook, X ou Microsoft dans ton compte.";
                fpFeedback.classList.add("success");
                setTimeout(() => resetModal.classList.add("is-hidden"), 4500);
            } catch (err) {
                if (err?.code === "auth/invalid-email") {
                    fpFeedback.textContent = "Adresse e-mail invalide.";
                } else if (err?.code === "auth/user-not-found") {
                    fpFeedback.textContent = "Aucun compte trouvé avec cet e-mail.";
                } else if (err?.code === "auth/too-many-requests") {
                    fpFeedback.textContent = "Trop de tentatives. Réessaie plus tard.";
                } else {
                    fpFeedback.textContent = "Impossible d'envoyer le lien de réinitialisation.";
                }
                fpFeedback.classList.add("error");
            } finally {
                fpSubmit.disabled = false;
            }
        });
    } else {
        const fpFeedback = resetModal.querySelector("#fp-feedback");
        if (fpFeedback) {
            fpFeedback.textContent = "";
            fpFeedback.className = "feedback";
        }
        resetModal.classList.remove("is-hidden");
    }
};

forgotBtn?.addEventListener("click", openForgotPasswordModal);