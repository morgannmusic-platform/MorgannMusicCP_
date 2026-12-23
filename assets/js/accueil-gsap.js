// Révélation des sections au scroll (sans GSAP, animation gérée par le CSS)
(function () {
    const root = document.documentElement;

    if (!("IntersectionObserver" in window)) {
        root.classList.remove("js-anim");
        return;
    }

    // Indique au <head> que le script a bien chargé
    window.mmcpReveal = true;

    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
        });
    }, { threshold: 0, rootMargin: "0px 0px -10% 0px" });

    document.querySelectorAll("section").forEach(sec => observer.observe(sec));
})();
