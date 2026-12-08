(function initMmcpCacheAutoCleaner() {
    const VERSION_STORAGE_KEY = "mmcp_app_version_id";
    const API_VERSION_URL = "https://api.worker.mm-cp.uk/api/version";

    async function checkVersionAndPurge() {
        try {
            const res = await fetch(`${API_VERSION_URL}?t=${Date.now()}`, {
                cache: "no-store"
            });
            if (!res.ok) return;

            const data = await res.json();
            const remoteVersion = String(data.version || "");
            if (!remoteVersion) return;

            const localVersion = localStorage.getItem(VERSION_STORAGE_KEY);

            // Première visite : on enregistre la version courante
            if (!localVersion) {
                localStorage.setItem(VERSION_STORAGE_KEY, remoteVersion);
                return;
            }

            // Nouvelle version détectée dans app_versions !
            if (localVersion !== remoteVersion) {
                // 1. Vide le Cache Storage (PWA / Service Worker caches)
                if ("caches" in window) {
                    const keys = await caches.keys();
                    await Promise.all(keys.map((key) => caches.delete(key)));
                }

                // 2. Désinscrit d'éventuels Service Workers
                if ("serviceWorker" in navigator) {
                    const registrations = await navigator.serviceWorker.getRegistrations();
                    await Promise.all(registrations.map((reg) => reg.unregister()));
                }

                // 3. Vide le sessionStorage (sans toucher à la session Firebase dans localStorage/IndexedDB)
                sessionStorage.clear();

                // 4. Enregistre le nouveau numéro de version et force le rechargement
                localStorage.setItem(VERSION_STORAGE_KEY, remoteVersion);
                window.location.reload();
            }
        } catch (e) {
            // Échec silencieux si hors-ligne
        }
    }

    // Vérification immédiate au chargement de la page
    checkVersionAndPurge();

    // Vérification toutes les 2 minutes pour les utilisateurs qui laissent l'onglet ouvert
    setInterval(checkVersionAndPurge, 120000);
})();