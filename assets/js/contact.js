import { api } from "/assets/js/api.js";

const contactForm = document.getElementById("contact-form");
const formStatus = document.getElementById("form-status");
const submitBtn = document.getElementById("submit-button");

if (contactForm) {
    contactForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const email = document.getElementById("contact-email").value.trim();
        const message = document.getElementById("contact-message").value.trim();

        if (!email || !message) return;

        // Jeton ajouté par le widget Turnstile dans le formulaire
        const turnstileToken = new FormData(contactForm).get("cf-turnstile-response");
        if (!turnstileToken) {
            formStatus.style.color = "#f87171";
            formStatus.textContent = "Veuillez valider la vérification anti-robot.";
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = "Envoi en cours...";
        formStatus.style.color = "var(--text-secondary, #64748b)";
        formStatus.textContent = "Envoi du message...";

        try {
            await api.post("/api/messages", {
                email: email,
                message: message,
                turnstileToken: turnstileToken
            });

            formStatus.style.color = "#4ade80";
            formStatus.textContent = "Message envoyé ! Nous vous répondrons rapidement.";
            contactForm.reset();
        } catch (error) {
            console.error("Erreur lors de l'envoi :", error);
            formStatus.style.color = "#f87171";
            formStatus.textContent = "Une erreur est survenue. Veuillez réessayer.";
        } finally {
            // Un jeton ne sert qu'une fois : on en demande un nouveau
            window.turnstile?.reset();
            submitBtn.disabled = false;
            submitBtn.textContent = "Envoyer le message";
        }
    });
}