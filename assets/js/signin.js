import {
    createUserWithEmailAndPassword,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { auth } from "/assets/js/firebase.js";
import { api } from "/assets/js/api.js";

// ============================================================================
// VALIDATION & CHECKLIST ANIMÉE DU MOT DE PASSE
// ============================================================================
const PASSWORD_RULES = [
    { id: "length", label: "Au moins 8 caractères", test: (v) => v.length >= 8 },
    { id: "upper", label: "Une majuscule (A-Z)", test: (v) => /[A-Z]/.test(v) },
    { id: "lower", label: "Une minuscule (a-z)", test: (v) => /[a-z]/.test(v) },
    { id: "number", label: "Un chiffre (0-9)", test: (v) => /[0-9]/.test(v) },
    { id: "special", label: "Un caractère spécial (!@#$...)", test: (v) => /[^A-Za-z0-9]/.test(v) }
];

const isStrongPassword = (value = "") => PASSWORD_RULES.every((rule) => rule.test(value));

const attachPasswordChecklist = (inputEl, containerAfterEl = inputEl) => {
    if (!inputEl || !containerAfterEl) return;

    const list = document.createElement("ul");
    list.className = "pwd-checklist";
    list.innerHTML = PASSWORD_RULES.map(
        (rule) => `<li class="pwd-rule" data-rule="${rule.id}"><span class="pwd-icon">✓</span><span>${rule.label}</span></li>`
    ).join("");

    containerAfterEl.insertAdjacentElement("afterend", list);

    const update = () => {
        const val = inputEl.value || "";
        PASSWORD_RULES.forEach((rule) => {
            const item = list.querySelector(`[data-rule="${rule.id}"]`);
            if (!item) return;
            item.classList.toggle("is-valid", rule.test(val));
        });
    };

    inputEl.addEventListener("input", update);
    update();
};

const form = document.getElementById("signin-form");
const feedback = document.getElementById("feedback");
const steps = Array.from(document.querySelectorAll(".form-step"));
const stepIndicator = document.getElementById("step-indicator");
const prevButton = document.getElementById("prev-step");
const nextButton = document.getElementById("next-step");
const submitButton = document.getElementById("submit-step");

const addressInput = document.getElementById("address");
const cityInput = document.getElementById("city");
const postalCodeInput = document.getElementById("postal-code");
const addressSuggestions = document.getElementById("address-suggestions");

// Attache la checklist animée au champ mot de passe
attachPasswordChecklist(document.getElementById("password"));

let currentStep = 0;
let addressFeatures = [];
let addressSearchTimer = null;
let addressAbortController = null;
const addressCache = new Map();

let isCreatingAccount = false;

const setFeedback = (message = "", type = "") => {
    feedback.textContent = message;
    feedback.className = "feedback";
    if (type) feedback.classList.add(type);
};

const updateStepUI = () => {
    steps.forEach((step, index) => {
        step.classList.toggle("is-hidden", index !== currentStep);
    });

    stepIndicator.textContent = `Étape ${currentStep + 1} sur ${steps.length}`;
    prevButton.disabled = currentStep === 0;

    const lastStep = currentStep === steps.length - 1;
    nextButton.classList.toggle("is-hidden", lastStep);
    submitButton.classList.toggle("is-hidden", !lastStep);

    if (typeof gsap !== "undefined") {
        gsap.fromTo(steps[currentStep], { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.35, ease: "power2.out" });
    }
};

const validateCurrentStep = () => {
    const activeStep = steps[currentStep];
    const inputs = Array.from(activeStep.querySelectorAll("input"));
    for (const input of inputs) {
        if (input.hasAttribute("required") && !input.checkValidity()) {
            input.reportValidity();
            return false;
        }
    }
    return true;
};

const clearAddressSuggestions = () => {
    if (!addressSuggestions) return;
    addressSuggestions.innerHTML = "";
    addressSuggestions.classList.add("is-hidden");
};

const getStreetOnly = (props) => {
    if (!props) return "";
    if (props.name) return props.name;
    if (props.label) return props.label.split(",")[0].trim();
    return "";
};

const selectAddressFeature = (feature) => {
    const props = feature?.properties || {};
    const street = getStreetOnly(props);
    if (addressInput && street) addressInput.value = street;
    if (cityInput && props.city) cityInput.value = props.city;
    if (postalCodeInput && props.postcode) postalCodeInput.value = props.postcode;
    clearAddressSuggestions();
};

const renderAddressSuggestions = (features) => {
    if (!addressSuggestions) return;
    addressSuggestions.innerHTML = "";

    const limited = features.slice(0, 6);
    if (limited.length === 0) {
        addressSuggestions.classList.add("is-hidden");
        return;
    }

    limited.forEach((feature, index) => {
        const props = feature.properties || {};
        const item = document.createElement("li");
        item.className = "address-item";
        item.setAttribute("role", "option");
        item.dataset.index = String(index);
        const street = getStreetOnly(props);
        const cityLine = [props.postcode, props.city].filter(Boolean).join(" ");
        item.textContent = cityLine ? `${street} — ${cityLine}` : (street || props.label || "Adresse");
        item.addEventListener("mousedown", (event) => {
            event.preventDefault();
            selectAddressFeature(feature);
        });
        addressSuggestions.appendChild(item);
    });

    addressSuggestions.classList.remove("is-hidden");
};

const fetchAddressSuggestions = async (query) => {
    if (currentStep !== 1) return;

    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery || normalizedQuery.length < 3) {
        addressFeatures = [];
        clearAddressSuggestions();
        return;
    }

    if (addressCache.has(normalizedQuery)) {
        addressFeatures = addressCache.get(normalizedQuery);
        renderAddressSuggestions(addressFeatures);
        return;
    }

    if (addressAbortController) {
        addressAbortController.abort();
    }
    addressAbortController = new AbortController();

    try {
        const url = `https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(normalizedQuery)}&limit=6`;
        const response = await fetch(url, { signal: addressAbortController.signal });
        if (!response.ok) return;

        const data = await response.json();
        addressFeatures = Array.isArray(data.features) ? data.features : [];
        addressCache.set(normalizedQuery, addressFeatures);
        renderAddressSuggestions(addressFeatures);
    } catch (error) {
        if (error.name === "AbortError") return;
        addressFeatures = [];
        clearAddressSuggestions();
    }
};

addressInput?.addEventListener("input", () => {
    const value = addressInput.value.trim();
    clearTimeout(addressSearchTimer);
    addressSearchTimer = setTimeout(() => {
        fetchAddressSuggestions(value);
    }, 300);
});

addressInput?.addEventListener("blur", () => {
    setTimeout(() => clearAddressSuggestions(), 120);
});

addressInput?.addEventListener("focus", () => {
    if (addressFeatures.length > 0 && addressInput.value.trim().length >= 3) {
        renderAddressSuggestions(addressFeatures);
    }
});

onAuthStateChanged(auth, (user) => {
    if (user && !isCreatingAccount) {
        window.location.href = "/account.html";
    }
});

nextButton?.addEventListener("click", () => {
    setFeedback();
    if (!validateCurrentStep()) return;
    if (currentStep < steps.length - 1) {
        currentStep += 1;
        updateStepUI();
    }
});

prevButton?.addEventListener("click", () => {
    setFeedback();
    if (currentStep > 0) {
        currentStep -= 1;
        updateStepUI();
    }
});

form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    setFeedback();

    if (!validateCurrentStep()) return;

    const authMethod = "password";
    const email = document.getElementById("email").value.trim();
    const firstName = document.getElementById("first-name").value.trim();
    const lastName = document.getElementById("last-name").value.trim();
    const address = document.getElementById("address").value.trim();
    const city = document.getElementById("city").value.trim();
    const postalCode = document.getElementById("postal-code").value.trim();
    const iban = document.getElementById("iban").value.trim() || null;
    const roleCode = document.getElementById("role-code")?.value.trim() || null;

    let user = auth.currentUser;

    const originalSubmitText = submitButton.textContent;
    isCreatingAccount = true;
    submitButton.disabled = true;
    submitButton.textContent = "Création du compte...";

    try {
        if (!user) {
            const password = document.getElementById("password").value;
            const passwordConfirm = document.getElementById("password-confirm").value;

            if (password !== passwordConfirm) {
                throw new Error("Les mots de passe ne correspondent pas.");
            }
            if (!isStrongPassword(password)) {
                throw new Error("Le mot de passe doit contenir min. 8 caractères, 1 majuscule, 1 minuscule, 1 chiffre et 1 caractère spécial.");
            }

            const credential = await createUserWithEmailAndPassword(auth, email, password);
            user = credential.user;
        }

        submitButton.textContent = "Enregistrement du profil...";

        await api.put(`/api/users/${user.uid}`, {
            firstName,
            lastName,
            fullName: `${firstName} ${lastName}`.trim(),
            email,
            address,
            city,
            postalCode,
            iban,
            roleCode,
            role: "user",
            planName: null,
            authMethod,
            photoURL: user.photoURL || null
        });

        try {
            const welcomeHtml = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <title>Bienvenue | Morgann Music CP</title>
</head>
<body style="margin: 0; padding: 0; background-color: #EAFFC6; font-family: 'Segoe UI', Arial, sans-serif;">
  <table border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color: #EAFFC6;">
    <tr>
      <td align="center" style="padding: 40px 0;">
        <table border="0" cellpadding="0" cellspacing="0" width="90%" style="max-width: 580px; background-color: #f8ffe7; border-radius: 36px; padding: 35px 30px;">
          <tr>
            <td style="text-align: center;">
              <h1 style="color: #2c3e10;">Bienvenue ${firstName} ! 🎵</h1>
              <p style="color: #556b2f;">Ton compte sur Morgann Music CP a bien été créé avec succès.</p>
              <a href="https://mm-cp.uk/account.html" style="display: inline-block; background-color: #FC8FB0; color: #EAFFC6; text-decoration: none; padding: 12px 30px; border-radius: 50px; font-weight: 700;">Accéder à mon compte</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

            await api.post("/api/send-email", {
                toEmail: email,
                subject: "Bienvenue chez Morgann Music CP !",
                htmlContent: welcomeHtml
            });
        } catch (emailError) {
            console.error("Erreur e-mail de bienvenue:", emailError);
        }

        setFeedback("Profil enregistré dans D1 avec succès !", "success");
        setTimeout(() => {
            window.location.href = "/account.html";
        }, 1200);

    } catch (error) {
        console.error("Erreur création profil D1:", error);
        setFeedback(`Erreur : ${error?.message || "Échec de l'enregistrement."}`, "error");
        isCreatingAccount = false;
        submitButton.disabled = false;
        submitButton.textContent = originalSubmitText;
    }
});

updateStepUI();