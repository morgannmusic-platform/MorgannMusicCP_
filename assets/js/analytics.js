(() => {
    const TRACK_ENDPOINT = "https://api.worker.mm-cp.uk/api/stats";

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
            const blob = new Blob([payload], { type: "text/plain;charset=UTF-8" });
            if (navigator.sendBeacon(TRACK_ENDPOINT, blob)) {
                return;
            }
        }

        fetch(TRACK_ENDPOINT, {
            method: "POST",
            headers: { "Content-Type": "text/plain;charset=UTF-8" },
            body: payload,
            credentials: "omit",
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