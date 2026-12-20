document.addEventListener("DOMContentLoaded", () => {
    const root = document.documentElement;

    // GSAP absent ou mouvement réduit : on affiche tout normalement
    if (typeof gsap === "undefined") {
        root.classList.remove("js-anim");
        return;
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        root.classList.remove("js-anim");
        return;
    }

    // Pendant l'animation on coupe les transitions CSS (sinon elles se battent avec GSAP
    // sur "transform" et créent des saccades), puis on rend la main au CSS (hover, etc.)
    const start = function () {
        gsap.set(this.targets(), { transition: "none" });
    };
    const done = function () {
        // On laisse l'opacité inline à 1 (le CSS la met à 0 tant que .js-anim est là)
        gsap.set(this.targets(), { clearProps: "transform,transition" });
    };
    const hooks = { onStart: start, onComplete: done };

    const tl = gsap.timeline();

    tl.fromTo(".hero-pill", { y: -15, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, ...hooks })
        .fromTo(".banner-img", { y: 40, scale: 0.9, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 0.9, ease: "power3.out", ...hooks }, "-=0.3")
        .fromTo(".banner-subtitle", { y: 15, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, ...hooks }, "-=0.4")
        .fromTo(".hero-description", { y: 15, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, ...hooks }, "-=0.4")
        .fromTo(".hero-actions a", { y: 15, opacity: 0 }, { y: 0, opacity: 1, duration: 0.4, stagger: 0.08, ...hooks }, "-=0.3")
        .fromTo(".hero-stat-card", { y: 20, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, stagger: 0.1, ...hooks }, "-=0.3");

    // Révélation des sections au scroll
    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            const target = entry.target;
            gsap.fromTo(target.children,
                { opacity: 0, y: 30 },
                { opacity: 1, y: 0, duration: 0.7, stagger: 0.1, ease: "power2.out", ...hooks }
            );
            observer.unobserve(target);
        });
    }, { threshold: 0, rootMargin: "0px 0px -10% 0px" });

    document.querySelectorAll("section").forEach(sec => observer.observe(sec));
});

document.addEventListener("DOMContentLoaded", () => {
    const overlay = document.getElementById("closed-notice-overlay");
    const closeBtn = document.getElementById("close-notice-btn");

    if (closeBtn && overlay) {
        closeBtn.addEventListener("click", () => {
            overlay.style.display = "none";
        });
    }
});
