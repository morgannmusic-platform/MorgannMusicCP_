const API_BASE = "https://api.worker.mm-cp.uk";
const SITE_URL = "https://mm-cp.uk";

function resolveImageUrl(value) {
    if (!value) return "";
    const imageUrl = String(value).trim();
    if (!imageUrl) return "";
    if (imageUrl.startsWith("http://") || imageUrl.startsWith("https://")) return imageUrl;
    if (imageUrl.startsWith("/")) return `${API_BASE}${imageUrl}`;
    return `${API_BASE}/api/files/${encodeURIComponent(imageUrl)}`;
}

function escapeXml(value) {
    return String(value || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/\"/g, "&quot;")
        .replace(/'/g, "&apos;");
}

function formatDate(value) {
    const date = value ? new Date(value) : new Date();
    return isNaN(date.getTime()) ? new Date().toISOString().split("T")[0] : date.toISOString().split("T")[0];
}

function imageXml(image) {
    return `    <image:image>\n      <image:loc>${escapeXml(image.url)}</image:loc>\n      <image:caption>${escapeXml(image.caption)}</image:caption>\n    </image:image>\n`;
}

export async function onRequest() {
    try {
        const [releasesResponse, artistsResponse] = await Promise.all([
            fetch(`${API_BASE}/api/releases`),
            fetch(`${API_BASE}/api/artists`)
        ]);
        if (!releasesResponse.ok || !artistsResponse.ok) {
            throw new Error("Impossible de récupérer le catalogue pour le sitemap d'images");
        }

        const releasesData = await releasesResponse.json();
        const artistsData = await artistsResponse.json();
        const releases = (releasesData.releases || []).filter(release =>
            release.showOnMmcpCatalog !== false &&
            release.showOnMmcpCatalog !== 0 &&
            release.status === "direct"
        );
        const artists = artistsData.artists || [];
        let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
        xml += `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n`;

        for (const release of releases) {
            if (!release.id || !release.title) continue;
            const artistName = release.artistName || release.artist_name || "Artiste inconnu";
            const cover = resolveImageUrl(release.coverUrl || release.cover_url);
            const images = cover ? [{
                url: cover,
                caption: `Pochette de ${release.title} de ${artistName}`
            }] : [];
            xml += `  <url>\n`;
            xml += `    <loc>${SITE_URL}/catalogue/sortie.html?id=${encodeURIComponent(release.id)}</loc>\n`;
            xml += `    <lastmod>${formatDate(release.releaseDate || release.createdTime || release.updatedAt)}</lastmod>\n`;
            xml += `    <changefreq>weekly</changefreq>\n`;
            xml += `    <priority>0.8</priority>\n`;
            xml += images.map(imageXml).join("");
            xml += `  </url>\n`;
        }

        for (const artist of artists) {
            if (!artist.name) continue;
            const identifier = artist.id || artist._id || artist.name;
            const images = [
                { url: resolveImageUrl(artist.photo || artist.photoUrl || artist.photo_url), caption: `Photo de profil de ${artist.name}` },
                { url: resolveImageUrl(artist.logoUrl || artist.logo_url), caption: `Logo de ${artist.name}` },
                { url: resolveImageUrl(artist.bannerUrl || artist.banner_url || artist.banUrl), caption: `Bannière de ${artist.name}` }
            ].filter(image => image.url);
            xml += `  <url>\n`;
            xml += `    <loc>${SITE_URL}/catalogue/artiste.html?id=${encodeURIComponent(identifier)}</loc>\n`;
            xml += `    <lastmod>${formatDate(artist.updatedAt || artist.createdAt)}</lastmod>\n`;
            xml += `    <changefreq>weekly</changefreq>\n`;
            xml += `    <priority>0.7</priority>\n`;
            xml += images.map(imageXml).join("");
            xml += `  </url>\n`;
        }

        xml += `</urlset>`;
        return new Response(xml, {
            status: 200,
            headers: {
                "Content-Type": "application/xml; charset=utf-8",
                "Cache-Control": "public, max-age=3600",
                "Access-Control-Allow-Origin": "*"
            }
        });
    } catch (error) {
        return new Response(`<error>${escapeXml(error.message)}</error>`, {
            status: 500,
            headers: { "Content-Type": "application/xml; charset=utf-8" }
        });
    }
}
