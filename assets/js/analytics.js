(() => {
    const TRACK_ENDPOINT = "https://api.worker.mm-cp.uk/api/track";

    let sessionId = sessionStorage.getItem("mm_sid");
    if (!sessionId) {
        sessionId = typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
        sessionStorage.setItem("mm_sid", sessionId);
    }

    const stepOrder = Number(sessionStorage.getItem("mm_step") || 0) + 1;
    sessionStorage.setItem("mm_step", String(stepOrder));

    const pagePath = window.location.pathname || "/";
    const startTime = Date.now();
    let sent = false;

    function sendMetrics() {
        if (sent) return;
        sent = true;

        const durationSeconds = Math.max(0, Math.round((Date.now() - startTime) / 1000));
        const payload = JSON.stringify({
            sessionId,
            pagePath,
            stepOrder,
            durationSeconds
        });

        if (navigator.sendBeacon) {
            const blob = new Blob([payload], { type: "application/json" });
            const ok = navigator.sendBeacon(TRACK_ENDPOINT, blob);
            if (ok) return;
        }

        fetch(TRACK_ENDPOINT, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: payload,
            keepalive: true
        }).catch(() => { });
    }

    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") {
            sendMetrics();
        }
    });

    window.addEventListener("pagehide", sendMetrics);
})();