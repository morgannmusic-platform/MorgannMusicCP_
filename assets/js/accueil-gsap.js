document.addEventListener("DOMContentLoaded", () => {
    if (typeof gsap !== "undefined") {
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reducedMotion) {
            return;
        }

        const tl = gsap.timeline({ delay: 0.2 });

        tl.from(".hero-pill", { y: -15, opacity: 0, duration: 0.5 })
            .from(".banner-img", { y: 40, scale: 0.9, opacity: 0, duration: 0.9, ease: "power3.out" }, "-=0.3")
            .from(".banner-subtitle", { y: 15, opacity: 0, duration: 0.5 }, "-=0.4")
            .from(".hero-description", { y: 15, opacity: 0, duration: 0.5 }, "-=0.4")
            .from(".hero-actions a", { y: 15, opacity: 0, duration: 0.4, stagger: 0.08 }, "-=0.3")
            .from(".hero-stat-card", { y: 20, opacity: 0, duration: 0.5, stagger: 0.1 }, "-=0.3");

        const observerOptions = { threshold: 0.12 };
        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    const target = entry.target;
                    gsap.fromTo(target.children,
                        { opacity: 0, y: 30 },
                        { opacity: 1, y: 0, duration: 0.7, stagger: 0.1, ease: "power2.out" }
                    );
                    observer.unobserve(target);
                }
            });
        }, observerOptions);

        document.querySelectorAll('section').forEach(sec => observer.observe(sec));
    }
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
