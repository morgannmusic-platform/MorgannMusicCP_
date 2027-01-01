// ============================================================================
// UTILITAIRES DE SÉCURITÉ, FORMATAGE & RÉPONSES HTTP
// ============================================================================
import { handleFeedbackRoutes } from "./routes/feedback.js";
import { handleContractRoutes } from "./routes/contracts.js";
import { withAlerts } from "./crash-alert.js";

/**
 * Échappe les caractères spéciaux HTML pour prévenir les failles XSS dans les pages OG et emails.
 * @param {any} value
 * @returns {string}
 */
function escapeHtml(value) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Parse un JSON en toute sécurité sans jamais lever d'exception.
 * @param {string|any} raw
 * @param {any} fallback
 * @returns {any}
 */
function safeJsonParse(raw, fallback = null) {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === "object") return raw;
  try {
    return JSON.parse(String(raw));
  } catch {
    return fallback;
  }
}

/**
 * Lit et parse le corps JSON d'une requête HTTP en toute sécurité.
 * @param {Request} request
 * @returns {Promise<object>}
 */
async function readRequestJson(request) {
  try {
    const text = await request.text();
    if (!text) return {};
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Retourne le nom du site selon le nom d'hôte.
 * @param {string} hostname
 * @returns {string}
 */
function getSiteName(hostname) {
  const host = (hostname || "").toLowerCase();
  if (host === "play.morgannmusic.uk" || host.startsWith("play.")) return "Morgann Music Play";
  if (host === "link.morgannmusic.uk" || host.startsWith("link.")) return "Morgann Music Link";
  return "Morgann Music CP";
}

/**
 * Convertit une URL relative ou clé de fichier en URL absolue.
 * @param {string} url
 * @param {string} domain
 * @returns {string}
 */
function absoluteMediaUrl(url, domain) {
  if (!url) return "";
  const value = String(url).trim();
  if (!value) return "";

  if (value.startsWith("http://") || value.startsWith("https://")) {
    return value;
  }

  if (value.startsWith("/")) {
    return `https://api.worker.mm-cp.uk${value}`;
  }

  return `https://api.worker.mm-cp.uk/api/files/${encodeURIComponent(value)}`;
}

/**
 * Nettoie et valide un JSON-LD Schema.org et empêche toute sortie prématurée de balise </script>.
 * @param {string} rawSchema
 * @returns {string}
 */
function sanitizeSchemaJson(rawSchema) {
  if (!rawSchema) return "";
  let clean = String(rawSchema).trim();
  if (!clean) return "";

  clean = clean.replace(/^<script[^>]*>/i, "").replace(/<\/script>$/i, "").trim();

  try {
    const parsed = JSON.parse(clean);
    return JSON.stringify(parsed).replace(/<\/script/gi, "<\\/script");
  } catch {
    return "";
  }
}

function schemaWithStaticImages(rawSchema, images, fallbackSchema) {
  let schema = fallbackSchema;
  const cleanSchema = sanitizeSchemaJson(rawSchema);
  if (cleanSchema) {
    try {
      const parsed = JSON.parse(cleanSchema);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        schema = { ...fallbackSchema, ...parsed };
      } else if (parsed && typeof parsed === "object") {
        schema = parsed;
      }
    } catch { }
  }

  const imageObjects = images
    .filter(image => image?.url)
    .map(image => ({
      "@type": "ImageObject",
      "url": image.url,
      "caption": image.caption
    }));

  const applyImages = node => {
    if (Array.isArray(node)) {
      node.forEach(applyImages);
      return;
    }
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node["@graph"])) {
      node["@graph"].forEach(applyImages);
      return;
    }
    if (imageObjects.length > 0) {
      node.image = imageObjects.length === 1 ? imageObjects[0] : imageObjects;
    }
  };
  applyImages(schema);

  return JSON.stringify(schema).replace(/<\/script/gi, "<\\\\/script");
}

/**
 * Génère la page HTML OpenGraph pour les bots sur une sortie musicale.
 */
function generateReleaseOgHtml(release, currentUrl, domain, artistUser = null) {
  const siteName = getSiteName(domain);
  const releaseTitle = release?.title || "Sortie musicale";
  const artistName = release?.artist_name || release?.artistName || "Artiste";

  const firstName = artistUser?.first_name || "";
  const lastName = artistUser?.last_name || "";
  const fullName = (firstName || lastName) ? `${firstName} ${lastName}`.trim() : artistName;

  const title = `${releaseTitle} de ${artistName} sur ${siteName}`;
  const description = `Ecoutez ${releaseTitle}, la sortie de ${artistName} sur ${siteName}`;

  const coverCaption = `Pochette de ${releaseTitle} de ${artistName}`;
  let coverUrl = absoluteMediaUrl(release?.cover_url || release?.coverUrl || release?.cover, domain);
  if (!coverUrl) {
    coverUrl = "https://mm-cp.uk/assets/img/icons/sombre.png";
  }

  const schemaContent = schemaWithStaticImages(release?.schema_json, [
    { url: coverUrl, caption: coverCaption }
  ], {
    "@context": "https://schema.org",
    "@type": "MusicAlbum",
    "name": releaseTitle,
    "byArtist": {
      "@type": "MusicGroup",
      "name": artistName
    },
    "image": coverUrl,
    "url": currentUrl,
    "description": description
  });

  const safeTitle = escapeHtml(title);
  const safeDescription = escapeHtml(description);
  const safeCoverUrl = escapeHtml(coverUrl);
  const safeCoverCaption = escapeHtml(coverCaption);
  const safeCurrentUrl = escapeHtml(currentUrl);
  const safeSiteName = escapeHtml(siteName);
  const safeArtistName = escapeHtml(artistName);
  const safeFullName = escapeHtml(fullName);

  return `<!DOCTYPE html>
<html lang="fr">
<head>
    <meta charset="UTF-8">
    <title>${safeTitle}</title>
    <meta name="description" content="${safeDescription}">
    <meta name="robots" content="index, follow, max-image-preview:large">

    <meta property="og:type" content="music.album">
    <meta property="og:title" content="${safeTitle}">
    <meta property="og:description" content="${safeDescription}">
    <meta property="og:image" content="${safeCoverUrl}">
    <meta property="og:image:secure_url" content="${safeCoverUrl}">
    <meta property="og:image:alt" content="${safeCoverCaption}">
    <meta property="og:url" content="${safeCurrentUrl}">
    <meta property="og:site_name" content="${safeSiteName}">
    <meta property="og:locale" content="fr_FR">

    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${safeTitle}">
    <meta name="twitter:description" content="${safeDescription}">
    <meta name="twitter:image" content="${safeCoverUrl}">
    <meta name="twitter:image:alt" content="${safeCoverCaption}">

    <script type="application/ld+json">
${schemaContent}
    </script>
</head>
<body>
    <h1>${safeTitle}</h1>
    <p>${safeDescription}</p>
    <div>
      <img src="${safeCoverUrl}" alt="${safeCoverCaption}" style="max-width:300px; display:block; margin-bottom:15px;">
      <h2>Nom d'artiste : ${safeArtistName}</h2>
    </div>
</body>
</html>`;
}

/**
 * Génère la page HTML OpenGraph pour les bots sur une fiche artiste.
 */
function generateArtistOgHtml(artist, currentUrl, domain, latestRelease = null, artistUser = null) {
  const siteName = getSiteName(domain);
  const name = artist?.name || "Artiste";
  const firstName = artistUser?.first_name || "";
  const lastName = artistUser?.last_name || "";
  const fullName = (firstName || lastName) ? `${firstName} ${lastName}`.trim() : name;
  const title = `${name} sur ${siteName}`;
  const description = `Découvrez ${name}, artiste du label Morgann Music CP, regardez ça de plus près sur ${siteName}`;

  const photoRaw = artist?.photo || artist?.photo_url || artist?.photoUrl || artist?.avatarUrl || artist?.avatar_url || "";
  const logoRaw = artist?.logo_url || artist?.logoUrl || artist?.logo || "";
  const bannerRaw = artist?.banner_url || artist?.bannerUrl || artist?.banUrl || artist?.banner || "";
  const photoUrl = absoluteMediaUrl(photoRaw, domain);
  const logoUrl = absoluteMediaUrl(logoRaw, domain);
  const bannerUrl = absoluteMediaUrl(bannerRaw, domain);
  const primaryImageUrl = photoUrl || logoUrl || bannerUrl || "https://mm-cp.uk/assets/img/icons/sombre.png";
  const primaryImageCaption = photoUrl ? `Photo de profil de ${name}` : logoUrl ? `Logo de ${name}` : bannerUrl ? `Bannière de ${name}` : `Image de ${name}`;
  const latestReleaseTitle = latestRelease?.title || "Aucune sortie récente";
  const latestReleaseCover = absoluteMediaUrl(latestRelease?.cover_url || latestRelease?.coverUrl || latestRelease?.cover, domain);
  const latestCoverCaption = `Pochette de ${latestReleaseTitle} de ${name}`;
  const artistImages = [
    { url: photoUrl, caption: `Photo de profil de ${name}` },
    { url: logoUrl, caption: `Logo de ${name}` },
    { url: bannerUrl, caption: `Bannière de ${name}` }
  ];
  const defaultSchema = {
    "@context": "https://schema.org",
    "@type": "MusicGroup",
    "name": name,
    "image": primaryImageUrl,
    "url": currentUrl,
    "description": description
  };
  if (logoUrl) defaultSchema.logo = logoUrl;
  const schemaContent = schemaWithStaticImages(artist?.schema_json, artistImages, defaultSchema);

  const safeTitle = escapeHtml(title);
  const safeDescription = escapeHtml(description);
  const safePhotoUrl = escapeHtml(photoUrl || primaryImageUrl);
  const safePrimaryImageCaption = escapeHtml(primaryImageCaption);
  const safeCurrentUrl = escapeHtml(currentUrl);
  const safeSiteName = escapeHtml(siteName);
  const safeName = escapeHtml(name);
  const safeFullName = escapeHtml(fullName);
  const safePhotoCaption = escapeHtml(`Photo de profil de ${name}`);
  const safeLogoUrl = escapeHtml(logoUrl);
  const safeLogoCaption = escapeHtml(`Logo de ${name}`);
  const safeBannerUrl = escapeHtml(bannerUrl);
  const safeBannerCaption = escapeHtml(`Bannière de ${name}`);
  const safeLatestReleaseTitle = escapeHtml(latestReleaseTitle);
  const safeLatestReleaseCover = escapeHtml(latestReleaseCover);
  const safeLatestCoverCaption = escapeHtml(latestCoverCaption);

  return `<!DOCTYPE html>
<html lang="fr">
<head>
    <meta charset="UTF-8">
    <title>${safeTitle}</title>
    <meta name="description" content="${safeDescription}">
    <meta name="robots" content="index, follow, max-image-preview:large">
    <meta property="og:type" content="profile">
    <meta property="og:title" content="${safeTitle}">
    <meta property="og:description" content="${safeDescription}">
    <meta property="og:image" content="${safePhotoUrl}">
    <meta property="og:image:secure_url" content="${safePhotoUrl}">
    <meta property="og:image:alt" content="${safePrimaryImageCaption}">
    ${safeLogoUrl ? `<meta property="og:image" content="${safeLogoUrl}"><meta property="og:image:alt" content="${safeLogoCaption}">` : ""}
    ${safeBannerUrl ? `<meta property="og:image" content="${safeBannerUrl}"><meta property="og:image:alt" content="${safeBannerCaption}">` : ""}
    <meta property="og:url" content="${safeCurrentUrl}">
    <meta property="og:site_name" content="${safeSiteName}">
    <meta property="og:locale" content="fr_FR">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${safeTitle}">
    <meta name="twitter:description" content="${safeDescription}">
    <meta name="twitter:image" content="${safePhotoUrl}">
    <meta name="twitter:image:alt" content="${safePrimaryImageCaption}">
    <script type="application/ld+json">
${schemaContent}
    </script>
</head>
<body>
    <h1>${safeTitle}</h1>
    <p>${safeDescription}</p>
    <div>
      ${safeBannerUrl ? `<img src="${safeBannerUrl}" alt="${safeBannerCaption}" style="max-width:100%; display:block; margin-bottom:15px;">` : ""}
      ${safeLogoUrl ? `<img src="${safeLogoUrl}" alt="${safeLogoCaption}" style="max-width:200px; display:block; margin-bottom:15px;">` : ""}
      ${safePhotoUrl && (photoUrl || (!logoUrl && !bannerUrl)) ? `<img src="${safePhotoUrl}" alt="${photoUrl ? safePhotoCaption : safePrimaryImageCaption}" style="max-width:200px; display:block; margin-bottom:15px;">` : ""}
      <h2>Nom d'artiste : ${safeName}</h2>
      <div style="margin-top:20px; border-top:1px solid #ccc; padding-top:10px;">
        <h4>Dernière sortie : ${safeLatestReleaseTitle}</h4>
        ${safeLatestReleaseCover ? `<img src="${safeLatestReleaseCover}" alt="${safeLatestCoverCaption}" style="max-width:150px; display:block; margin-top:5px;">` : ""}
      </div>
    </div>
</body>
</html>`;
}

// ============================================================================
// VÉRIFICATION CRYPTOGRAPHIQUE DES TOKENS FIREBASE (RS256 + JWKS WEB CRYPTO)
// ============================================================================

const FIREBASE_JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const DEFAULT_FIREBASE_PROJECT_ID = "morgannmusiccp";
let cachedJwksMap = null;
let cachedJwksExpiry = 0;
const importedPublicKeyCache = new Map();
const verifiedTokenCache = new Map();
const userRoleCache = new Map();
const ROLE_CACHE_TTL_MS = 30000;

function base64UrlToUint8Array(base64Url) {
  const base64 = String(base64Url || "").replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function getFirebasePublicKeys(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedJwksMap && now < cachedJwksExpiry) {
    return cachedJwksMap;
  }

  const response = await fetch(FIREBASE_JWKS_URL, {
    signal: AbortSignal.timeout(10000),
    cf: forceRefresh ? { cacheTtl: 0 } : { cacheTtl: 3600, cacheEverything: true }
  });
  if (!response.ok) {
    throw new Error(`Impossible de récupérer les clés JWKS Firebase (${response.status})`);
  }

  const cacheControl = response.headers.get("cache-control") || "";
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSeconds = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;

  const data = await response.json();
  const keys = Array.isArray(data?.keys) ? data.keys : [];
  const jwksMap = {};
  for (const key of keys) {
    if (key && key.kid) {
      jwksMap[key.kid] = key;
    }
  }

  cachedJwksMap = jwksMap;
  cachedJwksExpiry = now + Math.max(60, maxAgeSeconds) * 1000;
  importedPublicKeyCache.clear();
  return cachedJwksMap;
}

async function getImportedFirebasePublicKey(kid, jwk) {
  const cacheKey = `${kid}:${jwk.n ? jwk.n.slice(0, 16) : ""}`;
  const cachedKey = importedPublicKeyCache.get(cacheKey);
  if (cachedKey) return cachedKey;

  const cryptoKey = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"]
  );

  if (importedPublicKeyCache.size > 32) {
    importedPublicKeyCache.clear();
  }
  importedPublicKeyCache.set(cacheKey, cryptoKey);
  return cryptoKey;
}

/**
 * Extrait et vérifie cryptographiquement le token Bearer Firebase (RS256).
 */
async function extractUserId(request, env = {}) {
  const authHeader = request.headers.get("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;

  try {
    const token = authHeader.slice(7).trim();
    if (!token) return null;

    const nowMs = Date.now();
    const cachedAuth = verifiedTokenCache.get(token);
    if (cachedAuth && nowMs < cachedAuth.cacheUntil && Math.floor(nowMs / 1000) < cachedAuth.exp) {
      return cachedAuth.uid;
    }

    const parts = token.split(".");
    if (parts.length !== 3) return null;

    const [encodedHeader, encodedPayload, encodedSignature] = parts;
    const header = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(encodedHeader)));
    const payload = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(encodedPayload)));

    if (!header || header.alg !== "RS256" || !header.kid) {
      return null;
    }

    const nowSec = Math.floor(nowMs / 1000);
    if (typeof payload.exp !== "number" || payload.exp <= nowSec) {
      return null;
    }
    if (typeof payload.iat !== "number" || payload.iat > nowSec + 60) {
      return null;
    }
    if (typeof payload.auth_time === "number" && payload.auth_time > nowSec + 60) {
      return null;
    }

    const uid = String(payload.sub || payload.user_id || payload.uid || "").trim();
    if (!uid || uid.length > 128) return null;

    const projectId = String(env.FIREBASE_PROJECT_ID || env.VITE_FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_PROJECT_ID).trim();
    if (payload.aud !== projectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) return null;

    let jwks = await getFirebasePublicKeys(false);
    let jwk = jwks?.[header.kid];
    if (!jwk) {
      jwks = await getFirebasePublicKeys(true);
      jwk = jwks?.[header.kid];
    }
    if (!jwk) return null;

    const cryptoKey = await getImportedFirebasePublicKey(header.kid, jwk).catch(() => null);
    if (!cryptoKey) return null;

    const signedData = new TextEncoder().encode(`${encodedHeader}.${encodedPayload}`);
    const signatureBytes = base64UrlToUint8Array(encodedSignature);

    const isValid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      cryptoKey,
      signatureBytes,
      signedData
    );

    if (!isValid) return null;

    if (verifiedTokenCache.size > 200) {
      verifiedTokenCache.clear();
    }
    verifiedTokenCache.set(token, {
      uid,
      exp: payload.exp,
      cacheUntil: Math.min(nowMs + 60000, payload.exp * 1000)
    });

    return uid;
  } catch (err) {
    console.error("Erreur vérification JWT Firebase:", err);
    return null;
  }
}

async function isAdmin(env, uid) {
  if (!uid || !env?.DB) return false;
  const now = Date.now();
  const cached = userRoleCache.get(uid);
  if (cached && now < cached.expiresAt) {
    return cached.role === "admin";
  }

  const row = await env.DB.prepare("SELECT role FROM users WHERE uid = ?").bind(uid).first();
  const role = row?.role || "user";

  if (userRoleCache.size > 300) {
    userRoleCache.clear();
  }
  userRoleCache.set(uid, { role, expiresAt: now + ROLE_CACHE_TTL_MS });

  return role === "admin";
}

function isAllowedProxyUrl(targetUrlStr) {
  try {
    const parsed = new URL(targetUrlStr);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    const allowedHosts = [
      "mm-cp.uk",
      "www.mm-cp.uk",
      "api.worker.mm-cp.uk",
      "play.morgannmusic.uk",
      "link.morgannmusic.uk",
      "morgannmusic.uk"
    ];
    if (allowedHosts.includes(host) || host.endsWith(".morgannmusic.uk") || host.endsWith(".r2.dev")) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

// ============================================================================
// CONTEXTE COMPLET D1 POUR LITUAL AI
// ============================================================================

async function getUserLitualFullContext(env, uid) {
  const safeAll = async (sql, ...binds) => {
    try {
      const stmt = env.DB.prepare(sql);
      const bound = binds.length ? stmt.bind(...binds) : stmt;
      const res = await bound.all();
      return res?.results || [];
    } catch (err) {
      console.error("[getUserLitualFullContext] erreur D1 :", err);
      return [];
    }
  };

  const safeFirst = async (sql, ...binds) => {
    try {
      const stmt = env.DB.prepare(sql);
      const bound = binds.length ? stmt.bind(...binds) : stmt;
      return await bound.first();
    } catch (err) {
      console.error("[getUserLitualFullContext] erreur D1 :", err);
      return null;
    }
  };

  await ensureSupportArticlesTable(env.DB);

  const schemaRows = await safeAll(
    "SELECT name, type, sql FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name != '_schema_meta' ORDER BY name ASC"
  );

  const rawUserRow = await safeFirst("SELECT * FROM users WHERE uid = ?", uid);
  const formattedUser = rawUserRow ? formatUserRow(rawUserRow, { includeTotpSecret: false }) : { uid };
  const mergedUser = rawUserRow ? { ...rawUserRow, ...formattedUser } : formattedUser;
  if (mergedUser) {
    delete mergedUser.totp_secret;
    delete mergedUser.totpSecret;
  }

  const [
    artistsRows,
    editorRows,
    releasesRows,
    tracksRows,
    playsRows,
    financesRows,
    withdrawalsRows,
    argentRows,
    documentsRows,
    driveFoldersRows,
    driveFilesRows,
    greenlistRows,
    blacklistRows,
    notificationsRows,
    toolsRow,
    supportTicketsRows,
    reviewsRows
  ] = await Promise.all([
    safeAll("SELECT * FROM artists WHERE user_uid = ? ORDER BY name ASC", uid),
    safeAll("SELECT * FROM editeur WHERE user_uid = ? ORDER BY created_at DESC", uid),
    safeAll("SELECT * FROM releases WHERE user_uid = ? ORDER BY created_at DESC", uid),
    safeAll("SELECT * FROM user_tracks WHERE user_uid = ? ORDER BY created_at DESC", uid),
    safeAll("SELECT * FROM user_plays WHERE user_uid = ? ORDER BY updated_at DESC", uid),
    safeAll("SELECT * FROM finances WHERE user_uid = ? ORDER BY created_at DESC", uid),
    safeAll("SELECT * FROM withdrawals WHERE user_uid = ? ORDER BY created_at DESC", uid),
    safeAll("SELECT * FROM argent WHERE user_uid = ? ORDER BY date DESC, id DESC", uid),
    safeAll("SELECT * FROM user_documents WHERE user_uid = ? ORDER BY created_at DESC", uid),
    safeAll("SELECT * FROM user_drive_folders WHERE user_uid = ? ORDER BY created_at ASC", uid),
    safeAll("SELECT * FROM user_drive_files WHERE user_uid = ? ORDER BY created_at DESC", uid),
    safeAll("SELECT * FROM greenlist WHERE user_uid = ? ORDER BY created_at DESC", uid),
    safeAll("SELECT * FROM blacklist WHERE user_uid = ? ORDER BY created_at DESC", uid),
    safeAll("SELECT * FROM notifications WHERE user_uid = ? ORDER BY created_at DESC LIMIT 30", uid),
    safeFirst("SELECT * FROM user_tools_data WHERE user_uid = ?", uid),
    safeAll("SELECT * FROM support_tickets WHERE uid = ? ORDER BY created_at DESC", uid),
    safeAll("SELECT * FROM reviews WHERE user_uid = ? ORDER BY created_at DESC", uid)
  ]);

  const [
    appVersionsRows,
    publicReviewsRows,
    supportArticlesRows
  ] = await Promise.all([
    safeAll("SELECT * FROM app_versions ORDER BY id DESC LIMIT 20"),
    safeAll("SELECT id, artist_name, rating, comment, created_at FROM reviews ORDER BY created_at DESC LIMIT 20"),
    safeAll("SELECT id, slug, title, category, summary, content, tags, is_published, updated_at FROM support_articles WHERE is_published = 1 ORDER BY sort_order ASC, id DESC LIMIT 50")
  ]);

  const knownTables = new Set([
    "users", "artists", "editeur", "releases", "user_tracks", "user_plays",
    "finances", "withdrawals", "argent", "user_documents", "user_drive_folders",
    "user_drive_files", "greenlist", "blacklist", "notifications", "user_tools_data",
    "support_tickets", "support_articles", "reviews", "app_versions", "litual_conversations",
    "litual_conversation_messages", "messages", "newsletter", "storage_folders",
    "storage_files", "analytics_sessions", "analytics_events", "contracts", "contract_signing_tokens"
  ]);

  const extraEntries = await Promise.all(
    schemaRows
      .map((tbl) => ({ name: String(tbl.name || ""), sql: String(tbl.sql || "").toLowerCase() }))
      .filter(({ name }) => name && !knownTables.has(name) && /^[A-Za-z0-9_]+$/.test(name))
      .map(async ({ name, sql }) => {
        if (sql.includes("user_uid")) {
          return [name, await safeAll(`SELECT * FROM "${name}" WHERE user_uid = ? LIMIT 30`, uid)];
        }
        if (/\buid\b/.test(sql)) {
          return [name, await safeAll(`SELECT * FROM "${name}" WHERE uid = ? LIMIT 30`, uid)];
        }
        return null; // table non rattachée à un utilisateur : jamais exposée
      })
  );
  const extraTables = Object.fromEntries(extraEntries.filter(Boolean));
  for (const artist of artistsRows) delete artist.youtube_refresh_token;

  let parsedTracklists = [];
  let parsedEvents = [];
  let parsedFreeboard = [];
  if (toolsRow) {
    parsedTracklists = safeJsonParse(toolsRow.tracklists, []);
    parsedEvents = safeJsonParse(toolsRow.events, []);
    parsedFreeboard = safeJsonParse(toolsRow.freeboard, []);
  }

  const formattedArtists = artistsRows.map((a) => {
    const clean = { ...a, ...formatArtistRow(a) };
    delete clean.youtube_refresh_token;
    return clean;
  });

  const formattedReleases = releasesRows.map((r) => ({
    ...r,
    ...formatReleaseRow(r, { includePremierePassword: true })
  }));

  return corsJson({
    user: mergedUser,
    artists: formattedArtists,
    editors: editorRows.map(formatEditorRow),
    releases: formattedReleases,
    tracks: tracksRows,
    plays: playsRows,
    finances: financesRows,
    withdrawals: withdrawalsRows,
    argent: argentRows.map(formatArgentRow),
    documents: documentsRows,
    drive: {
      folders: driveFoldersRows,
      files: driveFilesRows
    },
    greenlist: greenlistRows.map(formatGreenlistRow),
    blacklist: blacklistRows.map(formatBlacklistRow),
    notifications: notificationsRows.map(formatNotificationRow),
    tracklists: parsedTracklists,
    events: parsedEvents,
    freeboard: parsedFreeboard,
    supportTickets: supportTicketsRows.map((row) => ({
      ...row,
      payload: safeJsonParse(row.payload, {}),
      messages: safeJsonParse(row.messages, [])
    })),
    reviews: reviewsRows,
    systemTables: {
      app_versions: appVersionsRows,
      approved_reviews: publicReviewsRows,
      support_articles: supportArticlesRows.map(formatSupportArticleRow),
      platforms_count: LISTE_PLATFORMES.length,
      countries_count: LISTE_PAYS.length,
      ...extraTables
    },
    d1Schema: schemaRows.map((s) => ({
      table: s.name,
      definition: s.sql
    }))
  });
}

// ============================================================================
// CONVERSATIONS LITUAL AI
// ============================================================================

function makeConversationTitle(input) {
  const raw = String(input || "").replace(/\s+/g, " ").trim();
  if (!raw) return "Nouvelle conversation";

  const cleaned = raw.replace(/[^\p{L}\p{N}\s-]/gu, "").trim();
  const words = cleaned.split(/\s+/).filter(Boolean).slice(0, 5);
  if (!words.length) return "Nouvelle conversation";

  const title = words.join(" ");
  return title.length > 42 ? `${title.slice(0, 39).trim()}…` : title;
}

let litualStorageReady = false;

async function ensureLitualStorage(db) {
  if (!db) throw new Error("Base D1 indisponible");
  if (litualStorageReady) return;
  await db.batch([
      db.prepare(`
        CREATE TABLE IF NOT EXISTS litual_conversations (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_uid TEXT NOT NULL,
          title TEXT,
          created_at TEXT,
          updated_at TEXT
        )
      `),
      db.prepare(`
        CREATE TABLE IF NOT EXISTS litual_conversation_messages (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          conversation_id INTEGER NOT NULL,
          role TEXT NOT NULL,
          content TEXT NOT NULL,
          created_at TEXT,
          FOREIGN KEY (conversation_id) REFERENCES litual_conversations(id)
        )
      `),
      db.prepare("CREATE INDEX IF NOT EXISTS idx_litual_conversations_user_updated ON litual_conversations(user_uid, updated_at DESC)"),
      db.prepare("CREATE INDEX IF NOT EXISTS idx_litual_messages_conversation ON litual_conversation_messages(conversation_id, id)")
    ]);
  litualStorageReady = true;
}

async function isLitualBlockedForUser(env, uid) {
  if (!uid) return false;
  await ensureLitualStorage(env.DB);
  const row = await env.DB.prepare("SELECT block_litual_ai FROM users WHERE uid = ?").bind(uid).first();
  return Boolean(row && row.block_litual_ai === 1);
}

async function listUserLitualConversations(env, uid) {
  await ensureLitualStorage(env.DB);
  const { results: convRows = [] } = await env.DB.prepare(`
    SELECT * FROM litual_conversations
    WHERE user_uid = ?
    ORDER BY updated_at DESC, id DESC
  `).bind(uid).all();

  if (!convRows.length) {
    return corsJson([]);
  }

  const { results: msgRows = [] } = await env.DB.prepare(`
    SELECT m.id, m.conversation_id, m.role, m.content, m.created_at
    FROM litual_conversation_messages m
    INNER JOIN litual_conversations c ON c.id = m.conversation_id
    WHERE c.user_uid = ?
    ORDER BY m.id ASC
  `).bind(uid).all();

  const messagesByConv = new Map();
  for (const msg of msgRows) {
    const list = messagesByConv.get(msg.conversation_id) || [];
    list.push({
      id: msg.id,
      role: msg.role,
      content: msg.content,
      created_at: msg.created_at
    });
    messagesByConv.set(msg.conversation_id, list);
  }

  const conversations = convRows.map((conversation) => ({
    ...conversation,
    messages: messagesByConv.get(conversation.id) || []
  }));

  return corsJson(conversations);
}

async function createUserLitualConversation(env, uid, payload = {}) {
  await ensureLitualStorage(env.DB);
  const now = new Date().toISOString();
  const title = String(payload.title || makeConversationTitle(payload.first_message || payload.initial_message || "Nouvelle conversation")).trim();
  const firstMessage = String(payload.first_message || payload.initial_message || "").trim();

  const insert = await env.DB.prepare(`
    INSERT INTO litual_conversations (user_uid, title, created_at, updated_at)
    VALUES (?, ?, ?, ?)
  `).bind(uid, title || "Nouvelle conversation", now, now).run();

  const conversationId = insert.meta.last_row_id;

  if (firstMessage) {
    await env.DB.prepare(`
      INSERT INTO litual_conversation_messages (conversation_id, role, content, created_at)
      VALUES (?, 'user', ?, ?)
    `).bind(conversationId, firstMessage, now).run();
  }

  return corsJson({
    id: conversationId,
    user_uid: uid,
    title: title || "Nouvelle conversation",
    created_at: now,
    updated_at: now,
    messages: firstMessage ? [{ role: "user", content: firstMessage, created_at: now }] : []
  }, 201);
}

async function getUserLitualConversation(env, uid, conversationId) {
  await ensureLitualStorage(env.DB);
  const conversation = await env.DB.prepare(`
    SELECT * FROM litual_conversations
    WHERE id = ? AND user_uid = ?
  `).bind(conversationId, uid).first();

  if (!conversation) {
    return corsJson({ error: "Conversation introuvable" }, 404);
  }

  const { results: messages = [] } = await env.DB.prepare(`
    SELECT id, role, content, created_at
    FROM litual_conversation_messages
    WHERE conversation_id = ?
    ORDER BY id ASC
  `).bind(conversationId).all();

  return corsJson({
    ...conversation,
    messages
  });
}

async function renameUserLitualConversation(env, uid, conversationId, payload = {}) {
  await ensureLitualStorage(env.DB);
  const title = String(payload.title || "").trim();
  if (!title) return corsJson({ error: "Titre invalide" }, 400);

  const conversation = await env.DB.prepare(`
    SELECT id FROM litual_conversations WHERE id = ? AND user_uid = ?
  `).bind(conversationId, uid).first();

  if (!conversation) {
    return corsJson({ error: "Conversation introuvable" }, 404);
  }

  const now = new Date().toISOString();
  await env.DB.prepare(`
    UPDATE litual_conversations
    SET title = ?, updated_at = ?
    WHERE id = ? AND user_uid = ?
  `).bind(title, now, conversationId, uid).run();

  return corsJson({ success: true, title, updated_at: now });
}

async function deleteUserLitualConversation(env, uid, conversationId) {
  await ensureLitualStorage(env.DB);
  const conversation = await env.DB.prepare(`
    SELECT id FROM litual_conversations WHERE id = ? AND user_uid = ?
  `).bind(conversationId, uid).first();

  if (!conversation) {
    return corsJson({ error: "Conversation introuvable" }, 404);
  }

  await env.DB.batch([
    env.DB.prepare("DELETE FROM litual_conversation_messages WHERE conversation_id = ?").bind(conversationId),
    env.DB.prepare("DELETE FROM litual_conversations WHERE id = ? AND user_uid = ?").bind(conversationId, uid)
  ]);

  return corsJson({ success: true, deleted_id: Number(conversationId) });
}

async function addUserLitualMessage(env, uid, conversationId, payload = {}) {
  await ensureLitualStorage(env.DB);
  const conversation = await env.DB.prepare(`
    SELECT id FROM litual_conversations WHERE id = ? AND user_uid = ?
  `).bind(conversationId, uid).first();

  if (!conversation) {
    return corsJson({ error: "Conversation introuvable" }, 404);
  }

  const role = ["user", "assistant", "system"].includes(String(payload.role || "user"))
    ? String(payload.role || "user")
    : "user";
  const content = String(payload.content || "").trim();
  if (!content) {
    return corsJson({ error: "Contenu vide" }, 400);
  }

  const now = new Date().toISOString();
  const [insertResult] = await env.DB.batch([
    env.DB.prepare(`
      INSERT INTO litual_conversation_messages (conversation_id, role, content, created_at)
      VALUES (?, ?, ?, ?)
    `).bind(conversationId, role, content, now),
    env.DB.prepare(`
      UPDATE litual_conversations
      SET updated_at = ?
      WHERE id = ? AND user_uid = ?
    `).bind(now, conversationId, uid)
  ]);

  return corsJson({
    id: insertResult.meta.last_row_id,
    conversation_id: conversationId,
    role,
    content,
    created_at: now
  }, 201);
}

// ============================================================================
// ANALYTICS VISITEURS
// ============================================================================

// Une colonne déjà présente est normale ; toute autre erreur doit apparaître dans les logs.
function logAlterError(sql, err) {
  if (!/duplicate column/i.test(String(err?.message || err))) console.error("Migration D1 échouée :", sql, err);
}

// [motif, entreprise, rôle] : d'après le User-Agent déclaré par le robot
const BOT_RULES = [
  [/ClaudeBot|anthropic-ai/i, "Anthropic", "Entraînement IA"],
  [/Claude-User/i, "Anthropic", "Demande d'un utilisateur"],
  [/Claude-SearchBot/i, "Anthropic", "Recherche IA"],
  [/GPTBot/i, "OpenAI", "Entraînement IA"],
  [/ChatGPT-User/i, "OpenAI", "Demande d'un utilisateur"],
  [/OAI-SearchBot/i, "OpenAI", "Recherche IA"],
  [/Google-InspectionTool|Googlebot|AdsBot-Google|Mediapartners-Google|GoogleOther|Storebot-Google|APIs-Google|FeedFetcher-Google/i, "Google", "Recherche / services"],
  [/Chrome-Lighthouse/i, "Google", "Test de performance"],
  [/bingbot|BingPreview/i, "Microsoft", "Recherche"],
  [/Perplexity-User|PerplexityBot/i, "Perplexity", "IA / recherche"],
  [/meta-externalagent|meta-externalfetcher|facebookexternalhit|facebookcatalog/i, "Meta", "IA / aperçu de lien"],
  [/WhatsApp\//i, "Meta (WhatsApp)", "Aperçu de lien"],
  [/Applebot/i, "Apple", "Recherche"],
  [/Amazonbot/i, "Amazon", "Exploration"],
  [/Bytespider|TikTokSpider/i, "ByteDance", "Exploration"],
  [/CCBot/i, "Common Crawl", "Archive web"],
  [/MistralAI/i, "Mistral", "IA"],
  [/DuckDuckBot|DuckAssistBot/i, "DuckDuckGo", "Recherche"],
  [/YandexBot/i, "Yandex", "Recherche"],
  [/Baiduspider/i, "Baidu", "Recherche"],
  [/Twitterbot/i, "X", "Aperçu de lien"],
  [/Discordbot/i, "Discord", "Aperçu de lien"],
  [/TelegramBot/i, "Telegram", "Aperçu de lien"],
  [/LinkedInBot/i, "LinkedIn", "Aperçu de lien"],
  [/Slackbot/i, "Slack", "Aperçu de lien"],
  [/Pinterestbot/i, "Pinterest", "Exploration"],
  [/AhrefsBot|SemrushBot|MJ12bot|DotBot/i, "Outil SEO", "Analyse SEO"],
  [/bot\b|bot\/|crawler|spider|scraper|headless|curl\/|wget|python-requests|axios|node-fetch/i, "Autre robot", "Inconnu"]
];

function classifyBot(request) {
  const ua = request.headers.get("User-Agent") || "";
  const rule = BOT_RULES.find(([re]) => re.test(ua));
  const verified = request.cf?.verifiedBotCategory || "";
  if (!rule && !verified) return null;
  return {
    company: rule ? rule[1] : "Autre robot",
    name: (rule && ua.match(rule[0])?.[0]) || verified || "Robot",
    purpose: rule ? rule[2] : verified,
    ua: ua.slice(0, 300),
    verified
  };
}

async function logBotVisit(env, request, bot, page) {
  try {
    if (!env.DB) return;
    await ensureAnalyticsTables(env.DB);
    await env.DB.prepare(`INSERT INTO analytics_bots
      (company, bot_name, purpose, verified, page_path, ip_address, country, network, user_agent, created_at)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`)
      .bind(bot.company, bot.name, bot.purpose, bot.verified, String(page).slice(0, 512), extractClientIp(request),
        String(request.cf?.country || "UNKNOWN"), String(request.cf?.asOrganization || ""), bot.ua, new Date().toISOString())
      .run();
  } catch (err) {
    console.error("Erreur log robot:", err);
  }
}

// Durées annoncées dans la politique de confidentialité : statistiques 25 mois, robots 12 mois
async function purgeOldAnalytics(db) {
  const before = (months) => { const d = new Date(); d.setMonth(d.getMonth() - months); return d.toISOString(); };
  try {
    await db.batch([
      db.prepare("DELETE FROM analytics_events WHERE created_at < ?1").bind(before(25)),
      db.prepare("DELETE FROM analytics_sessions WHERE started_at < ?1").bind(before(25)),
      db.prepare("DELETE FROM analytics_bots WHERE created_at < ?1").bind(before(12))
    ]);
  } catch (err) {
    console.error("Erreur purge analytics:", err);
  }
}

let analyticsTablesChecked = false;
async function ensureAnalyticsTables(db) {
  if (analyticsTablesChecked || !db) return;
  try {
    await db.batch([
      db.prepare(`
        CREATE TABLE IF NOT EXISTS analytics_sessions (
          session_id TEXT PRIMARY KEY,
          ip_address TEXT,
          city TEXT,
          country TEXT NOT NULL,
          device_model TEXT,
          started_at TEXT NOT NULL,
          ended_at TEXT,
          page_count INTEGER NOT NULL DEFAULT 1,
          entry_page TEXT,
          exit_page TEXT
        )
      `),
      db.prepare(`
        CREATE TABLE IF NOT EXISTS analytics_events (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          session_id TEXT NOT NULL,
          page_path TEXT NOT NULL,
          step_order INTEGER NOT NULL,
          duration_seconds INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL
        )
      `),
      db.prepare(`
        CREATE TABLE IF NOT EXISTS analytics_bots (
          id INTEGER PRIMARY KEY AUTOINCREMENT, company TEXT, bot_name TEXT, purpose TEXT, verified TEXT,
          page_path TEXT, ip_address TEXT, country TEXT, network TEXT, user_agent TEXT, created_at TEXT NOT NULL
        )
      `),
      db.prepare(`CREATE INDEX IF NOT EXISTS idx_analytics_events_session ON analytics_events(session_id)`),
      db.prepare(`CREATE INDEX IF NOT EXISTS idx_analytics_sessions_started ON analytics_sessions(started_at)`),
      db.prepare(`CREATE INDEX IF NOT EXISTS idx_analytics_sessions_ended ON analytics_sessions(ended_at)`),
      db.prepare(`CREATE INDEX IF NOT EXISTS idx_analytics_events_created ON analytics_events(created_at)`)
    ]);

    const alterStatements = [
      "ALTER TABLE analytics_sessions ADD COLUMN entry_page TEXT",
      "ALTER TABLE analytics_sessions ADD COLUMN ip_address TEXT",
      "ALTER TABLE analytics_sessions ADD COLUMN city TEXT",
      "ALTER TABLE analytics_sessions ADD COLUMN device_model TEXT",
      "ALTER TABLE analytics_sessions ADD COLUMN details TEXT"
    ];
    for (const sql of alterStatements) {
      try {
        await db.prepare(sql).run();
      } catch (err) { logAlterError(sql, err); }
    }

    try {
      await db.prepare(`CREATE INDEX IF NOT EXISTS idx_analytics_sessions_ip ON analytics_sessions(ip_address)`).run();
    } catch { }

    analyticsTablesChecked = true;
    await purgeOldAnalytics(db);
  } catch (err) {
    console.error("Erreur initialisation tables analytics:", err);
  }
}

function extractClientIp(request) {
  const cfIp = request.headers.get("CF-Connecting-IP");
  if (cfIp) return String(cfIp).trim().slice(0, 64);

  const forwarded = request.headers.get("X-Forwarded-For");
  if (forwarded) {
    const firstIp = forwarded.split(",")[0];
    if (firstIp) return String(firstIp).trim().slice(0, 64);
  }

  return "UNKNOWN";
}

async function handlePublicTrackVisit(env, request) {
  try {
    if (!env.DB) {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }

    let payload = {};
    try {
      const rawText = await request.text();
      if (rawText) {
        payload = JSON.parse(rawText);
      }
    } catch {
      return corsJson({ error: "Payload JSON invalide" }, 400);
    }

    const sessionId = String(payload.sessionId || payload.session_id || "").trim().slice(0, 128);
    const pagePath = String(payload.pagePath || payload.page_path || "").trim().slice(0, 512);

    if (!sessionId || !pagePath) {
      return corsJson({ error: "sessionId et pagePath requis" }, 400);
    }

    const bot = classifyBot(request);
    if (bot) {
      await logBotVisit(env, request, bot, pagePath);
      return new Response(null, { status: 204, headers: corsHeaders() });
    }

    const stepOrder = Math.max(1, Math.min(500, Math.round(Number(payload.stepOrder ?? payload.step_order) || 1)));
    const durationSeconds = Math.max(0, Math.min(86400, Math.round(Number(payload.durationSeconds ?? payload.duration_seconds) || 0)));
    const deviceModel = String(payload.deviceModel || payload.device_model || "").trim().slice(0, 128) || "Non détecté";
    const ipAddress = extractClientIp(request);
    const country = String(request.cf?.country || request.headers.get("CF-IPCountry") || "UNKNOWN").toUpperCase().slice(0, 16);
    const city = String(request.cf?.city || request.headers.get("CF-IPCity") || "").trim().slice(0, 128) || "UNKNOWN";
    const now = new Date().toISOString();

    await ensureAnalyticsTables(env.DB);

    const existingEventForStep = await env.DB.prepare(`
      SELECT id, duration_seconds
      FROM analytics_events
      WHERE session_id = ?1 AND page_path = ?2 AND step_order = ?3
      ORDER BY id DESC
      LIMIT 1
    `).bind(sessionId, pagePath, stepOrder).first();

    let targetEventId = existingEventForStep?.id || null;

    if (!targetEventId && ipAddress !== "UNKNOWN") {
      const thirtyMinsAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();
      const duplicateSameIpDevice = await env.DB.prepare(`
        SELECT e.id, e.duration_seconds, s.session_id
        FROM analytics_events e
        INNER JOIN analytics_sessions s ON s.session_id = e.session_id
        WHERE s.ip_address = ?1
          AND COALESCE(s.device_model, '') = ?2
          AND e.page_path = ?3
          AND e.created_at >= ?4
        ORDER BY e.id DESC
        LIMIT 1
      `).bind(ipAddress, deviceModel, pagePath, thirtyMinsAgo).first();

      if (duplicateSameIpDevice) {
        targetEventId = duplicateSameIpDevice.id;
      }
    }

    const statements = [
      env.DB.prepare(`
        INSERT INTO analytics_sessions (
          session_id, ip_address, city, country, device_model,
          started_at, ended_at, page_count, entry_page, exit_page
        )
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6, ?7, ?8, ?8)
        ON CONFLICT(session_id) DO UPDATE SET
          ip_address = CASE WHEN ?2 != 'UNKNOWN' THEN ?2 ELSE COALESCE(ip_address, ?2) END,
          city = CASE WHEN ?3 != 'UNKNOWN' THEN ?3 ELSE COALESCE(city, ?3) END,
          country = CASE WHEN ?4 != 'UNKNOWN' THEN ?4 ELSE COALESCE(country, ?4) END,
          device_model = CASE WHEN ?5 != 'Non détecté' THEN ?5 ELSE COALESCE(device_model, ?5) END,
          ended_at = ?6,
          page_count = MAX(page_count, ?7),
          exit_page = ?8
      `).bind(sessionId, ipAddress, city, country, deviceModel, now, stepOrder, pagePath)
    ];

    if (targetEventId) {
      statements.push(
        env.DB.prepare(`
          UPDATE analytics_events
          SET duration_seconds = CASE
            WHEN ?1 > 0 THEN MAX(duration_seconds, ?1)
            ELSE duration_seconds
          END
          WHERE id = ?2
        `).bind(durationSeconds, targetEventId)
      );
    } else {
      statements.push(
        env.DB.prepare(`
          INSERT INTO analytics_events (session_id, page_path, step_order, duration_seconds, created_at)
          VALUES (?1, ?2, ?3, ?4, ?5)
        `).bind(sessionId, pagePath, stepOrder, durationSeconds, now)
      );
    }

    if (payload.details && typeof payload.details === "object") {
      const details = Object.fromEntries(Object.entries(payload.details).slice(0, 24)
        .map(([k, v]) => [String(k).slice(0, 40), String(v ?? "").slice(0, 200)]));
      details["Région"] = String(request.cf?.region || "");
      details["Code postal (approx. IP)"] = String(request.cf?.postalCode || "");
      details["Opérateur / réseau"] = String(request.cf?.asOrganization || "");
      statements.push(env.DB.prepare("UPDATE analytics_sessions SET details = ?1 WHERE session_id = ?2")
        .bind(JSON.stringify(details), sessionId));
    }

    await env.DB.batch(statements);

    return new Response(null, { status: 204, headers: corsHeaders() });
  } catch (err) {
    console.error("Erreur handlePublicTrackVisit:", err);
    return corsJson({ error: err.message }, 500);
  }
}

async function getAdminAnalytics(env, url) {
  try {
    await ensureAnalyticsTables(env.DB);
    const daysParam = Number(url.searchParams.get("days") || 30);
    const days = Number.isFinite(daysParam) && daysParam > 0 ? Math.min(365, Math.round(daysParam)) : 30;
    const sinceIso = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

    const [
      totalsRes,
      countriesRes,
      pagesRes,
      exitPagesRes,
      ipGroupsRes,
      sessionsRes
    ] = await Promise.all([
      env.DB.prepare(`
        SELECT
          COUNT(*) AS total_sessions,
          COALESCE(SUM(page_count), 0) AS total_pages
        FROM analytics_sessions
        WHERE started_at >= ?
      `).bind(sinceIso).first(),

      env.DB.prepare(`
        SELECT
          country,
          COUNT(*) AS sessions,
          ROUND(AVG(page_count), 1) AS avg_pages
        FROM analytics_sessions
        WHERE started_at >= ?
        GROUP BY country
        ORDER BY sessions DESC
        LIMIT 50
      `).bind(sinceIso).all(),

      env.DB.prepare(`
        SELECT
          page_path,
          COUNT(*) AS views,
          ROUND(AVG(duration_seconds), 1) AS avg_seconds,
          SUM(duration_seconds) AS total_seconds
        FROM analytics_events
        WHERE created_at >= ?
        GROUP BY page_path
        ORDER BY views DESC
        LIMIT 50
      `).bind(sinceIso).all(),

      env.DB.prepare(`
        SELECT
          exit_page,
          COUNT(*) AS exits
        FROM analytics_sessions
        WHERE started_at >= ? AND exit_page IS NOT NULL AND exit_page != ''
        GROUP BY exit_page
        ORDER BY exits DESC
        LIMIT 20
      `).bind(sinceIso).all(),

      env.DB.prepare(`
        SELECT
          COALESCE(NULLIF(ip_address, ''), 'UNKNOWN') AS ip_address,
          MAX(NULLIF(city, 'UNKNOWN')) AS city,
          MAX(country) AS country,
          COUNT(*) AS sessions_count,
          GROUP_CONCAT(DISTINCT COALESCE(NULLIF(device_model, ''), 'Non détecté')) AS devices_concat
        FROM analytics_sessions
        WHERE started_at >= ?
        GROUP BY COALESCE(NULLIF(ip_address, ''), 'UNKNOWN')
        ORDER BY sessions_count DESC
        LIMIT 30
      `).bind(sinceIso).all(),

      env.DB.prepare(`
        SELECT
          session_id,
          ip_address,
          city,
          country,
          device_model,
          details,
          started_at,
          ended_at,
          page_count,
          entry_page,
          exit_page
        FROM analytics_sessions
        WHERE started_at >= ?
        ORDER BY ended_at DESC
        LIMIT 500
      `).bind(sinceIso).all()
    ]);

    const recentSessions = sessionsRes.results || [];
    let journeys = [];

    if (recentSessions.length > 0) {
      const { results: eventRows = [] } = await env.DB.prepare(`
        SELECT session_id, step_order, page_path, duration_seconds, created_at
        FROM analytics_events
        WHERE session_id IN (
          SELECT session_id FROM analytics_sessions WHERE started_at >= ?1 ORDER BY ended_at DESC LIMIT 500
        )
        ORDER BY step_order ASC, id ASC
      `).bind(sinceIso).all();

      const stepsBySession = new Map();
      for (const ev of eventRows) {
        const list = stepsBySession.get(ev.session_id) || [];
        list.push({
          stepOrder: ev.step_order,
          pagePath: ev.page_path,
          durationSeconds: ev.duration_seconds,
          createdAt: ev.created_at
        });
        stepsBySession.set(ev.session_id, list);
      }

      journeys = recentSessions.map(s => {
        const steps = stepsBySession.get(s.session_id) || [];
        const totalDurationSeconds = steps.reduce((acc, item) => acc + (Number(item.durationSeconds) || 0), 0);
        return {
          sessionId: s.session_id,
          ipAddress: s.ip_address && s.ip_address !== "UNKNOWN" ? s.ip_address : "Inconnue",
          city: s.city && s.city !== "UNKNOWN" ? s.city : "",
          country: s.country || "UNKNOWN",
          deviceModel: s.device_model || "Non détecté",
          details: safeJsonParse(s.details, null),
          startedAt: s.started_at,
          endedAt: s.ended_at,
          pageCount: s.page_count,
          entryPage: s.entry_page || (steps[0]?.pagePath ?? null),
          exitPage: s.exit_page,
          totalDurationSeconds,
          steps
        };
      });
    }

    const ipGroups = (ipGroupsRes.results || []).map(row => ({
      ipAddress: row.ip_address && row.ip_address !== "UNKNOWN" ? row.ip_address : "Inconnue",
      city: row.city || "",
      country: row.country || "UNKNOWN",
      sessionsCount: Number(row.sessions_count || 1),
      devices: row.devices_concat
        ? String(row.devices_concat).split(",").map(d => d.trim()).filter(Boolean)
        : []
    }));

    const { results: botRows = [] } = await env.DB.prepare(`
      SELECT company, bot_name, purpose, COUNT(*) AS hits, COUNT(DISTINCT page_path) AS pages,
        MAX(NULLIF(verified, '')) AS verified, MAX(network) AS network, MAX(created_at) AS last_seen
      FROM analytics_bots WHERE created_at >= ?
      GROUP BY company, bot_name, purpose ORDER BY company, hits DESC LIMIT 200
    `).bind(sinceIso).all();

    return corsJson({
      bots: botRows,
      periodDays: days,
      summary: {
        totalSessions: Number(totalsRes?.total_sessions || 0),
        totalPageViews: Number(totalsRes?.total_pages || 0)
      },
      countries: countriesRes.results || [],
      pages: pagesRes.results || [],
      exitPages: exitPagesRes.results || [],
      ipGroups,
      recentJourneys: journeys
    });
  } catch (err) {
    console.error("Erreur getAdminAnalytics:", err);
    return corsJson({ error: err.message }, 500);
  }
}

async function clearAdminAnalytics(env) {
  try {
    await ensureAnalyticsTables(env.DB);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM analytics_events"),
      env.DB.prepare("DELETE FROM analytics_sessions"),
      env.DB.prepare("DELETE FROM analytics_bots")
    ]);
    return corsJson({ success: true });
  } catch (err) {
    console.error("Erreur clearAdminAnalytics:", err);
    return corsJson({ error: err.message }, 500);
  }
}

// Supprime les visites liées à l'IP de la personne qui appelle la route
async function clearAdminAnalyticsForMyIp(env, request) {
  try {
    const ip = extractClientIp(request);
    if (ip === "UNKNOWN") {
      return corsJson({ error: "Adresse IP introuvable" }, 400);
    }

    await ensureAnalyticsTables(env.DB);
    // Les événements d'abord : ils sont retrouvés grâce aux sessions
    const [, sessionsResult] = await env.DB.batch([
      env.DB.prepare(`
        DELETE FROM analytics_events
        WHERE session_id IN (SELECT session_id FROM analytics_sessions WHERE ip_address = ?1)
      `).bind(ip),
      env.DB.prepare("DELETE FROM analytics_sessions WHERE ip_address = ?1").bind(ip)
    ]);

    return corsJson({ success: true, ip, deleted: Number(sessionsResult?.meta?.changes || 0) });
  } catch (err) {
    console.error("Erreur clearAdminAnalyticsForMyIp:", err);
    return corsJson({ error: err.message }, 500);
  }
}

// ============================================================================
// CALLBACK YOUTUBE OAUTH
// ============================================================================

// Le state est signé par le Worker et valable 10 minutes : on ne peut plus le fabriquer à la main.
async function createYoutubeState(env, userId, request, isAdminUser) {
  const data = await readRequestJson(request);
  const artist = await env.DB.prepare("SELECT id, user_uid FROM artists WHERE id = ?").bind(Number(data.artistId)).first();
  if (!artist || (artist.user_uid !== userId && !isAdminUser)) return corsJson({ error: "Artiste non trouvé" }, 404);

  const secret = fileSigningSecret(env);
  if (!secret) return corsJson({ error: "Secret de signature manquant sur le Worker" }, 500);

  const payload = encodeURIComponent(JSON.stringify({
    artistId: artist.id,
    userUid: artist.user_uid,
    returnUrl: String(data.returnUrl || ""),
    exp: Date.now() + 10 * 60 * 1000
  }));
  return corsJson({ state: `${payload}~${await hmacHex(secret, `youtube:${payload}`)}` });
}

async function parseYoutubeState(env, rawState) {
  const invalid = { artistId: null, userUid: null, returnUrl: null };
  const secret = fileSigningSecret(env);
  const [payload, signature] = String(rawState || "").split("~");
  if (!secret || !payload || signature !== await hmacHex(secret, `youtube:${payload}`)) return invalid;

  const parsed = safeJsonParse(decodeURIComponent(payload), null);
  return parsed && parsed.exp > Date.now() && parsed.userUid ? parsed : invalid;
}

function resolveSafeReturnUrl(rawReturnUrl) {
  const defaultUrl = new URL("/portail/artiste.html", "https://mm-cp.uk");
  if (!rawReturnUrl) return defaultUrl;

  try {
    const parsed = new URL(String(rawReturnUrl), "https://mm-cp.uk");
    const allowedHosts = ["mm-cp.uk", "www.mm-cp.uk"];
    if (!allowedHosts.includes(parsed.hostname.toLowerCase())) {
      return defaultUrl;
    }
    return parsed;
  } catch {
    return defaultUrl;
  }
}

function buildYoutubeRedirectUrl(baseUrl, artistId, status, reason = null) {
  const target = new URL(baseUrl.toString());
  if (artistId) {
    target.searchParams.set("id", String(artistId));
  }
  target.searchParams.set("youtube", status);
  if (reason) {
    target.searchParams.set("reason", reason);
  } else {
    target.searchParams.delete("reason");
  }
  return target.toString();
}

async function disconnectArtistYoutube(env, uid, artistId, isAdminUser = false) {
  const existing = isAdminUser
    ? await env.DB.prepare("SELECT id FROM artists WHERE id = ?").bind(artistId).first()
    : await env.DB.prepare("SELECT id FROM artists WHERE id = ? AND user_uid = ?").bind(artistId, uid).first();

  if (!existing) {
    return corsJson({ error: "Artiste non trouvé" }, 404);
  }

  await env.DB.prepare(`
    UPDATE artists
    SET youtube_refresh_token = NULL,
        youtube_channel_id = NULL,
        youtube_channel_name = NULL,
        youtube_connected_at = NULL
    WHERE id = ?
  `).bind(artistId).run();

  return corsJson({ success: true });
}

async function handleYoutubeOAuthCallback(request, env, url) {
  const oauthError = url.searchParams.get("error");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const parsedState = await parseYoutubeState(env, state);
  const safeBaseUrl = resolveSafeReturnUrl(parsedState.returnUrl);

  if (oauthError) {
    console.error("Erreur OAuth renvoyée par Google:", oauthError);
    return Response.redirect(
      buildYoutubeRedirectUrl(safeBaseUrl, parsedState.artistId, "error", oauthError),
      302
    );
  }

  if (!code) {
    console.error("Code d'autorisation YouTube absent dans les paramètres.");
    return Response.redirect(
      buildYoutubeRedirectUrl(safeBaseUrl, parsedState.artistId, "error", "missing_code"),
      302
    );
  }

  const clientId = env.YOUTUBE_CLIENT_ID || "666812685196-hgqruqvtlfgb5b5ac8c8fma96aag5trr.apps.googleusercontent.com";
  const redirectUri = env.YOUTUBE_REDIRECT_URI || "https://api.worker.mm-cp.uk/auth/youtube/callback";
  const clientSecret = env.YOUTUBE_CLIENT_SECRET;

  if (!clientSecret) {
    console.error("YOUTUBE_CLIENT_SECRET manquant dans les secrets du Worker.");
    return Response.redirect(
      buildYoutubeRedirectUrl(safeBaseUrl, parsedState.artistId, "error", "missing_secret"),
      302
    );
  }

  if (!parsedState.artistId) {
    console.error("Identifiant artiste absent du state OAuth YouTube.");
    return Response.redirect(
      buildYoutubeRedirectUrl(safeBaseUrl, null, "error", "missing_artist_id"),
      302
    );
  }

  try {
    const connectedArtist = await env.DB.prepare("SELECT * FROM artists WHERE id = ? AND user_uid = ?")
      .bind(Number(parsedState.artistId), String(parsedState.userUid)).first();

    if (!connectedArtist) {
      console.error("Artiste introuvable ou non autorisé pour le state:", parsedState);
      return Response.redirect(
        buildYoutubeRedirectUrl(safeBaseUrl, parsedState.artistId, "error", "artist_not_found"),
        302
      );
    }

    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      signal: AbortSignal.timeout(15000),
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code"
      }).toString()
    });

    const tokenData = await tokenResponse.json().catch(() => ({}));
    if (!tokenResponse.ok || !tokenData.access_token) {
      console.error("Erreur réponse Google Token:", tokenData);
      return Response.redirect(
        buildYoutubeRedirectUrl(safeBaseUrl, connectedArtist.id, "error", tokenData.error || "token_exchange_failed"),
        302
      );
    }

    const channelResponse = await fetch(
      "https://www.googleapis.com/youtube/v3/channels?mine=true&part=snippet,id",
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`
        },
        signal: AbortSignal.timeout(15000)
      }
    );

    const channelData = await channelResponse.json().catch(() => ({}));
    if (!channelResponse.ok || !Array.isArray(channelData.items) || !channelData.items.length) {
      console.error("Erreur récupération chaîne YouTube:", channelData);
      return Response.redirect(
        buildYoutubeRedirectUrl(safeBaseUrl, connectedArtist.id, "error", "no_channel"),
        302
      );
    }

    const channelId = channelData.items[0].id;
    const channelName = channelData.items[0].snippet?.title || "Chaîne YouTube";
    const channelUrl = channelId ? `https://www.youtube.com/channel/${channelId}` : null;
    const finalRefreshToken = tokenData.refresh_token || connectedArtist.youtube_refresh_token || null;
    const now = new Date().toISOString();

    await env.DB.prepare(`
      UPDATE artists
      SET youtube_refresh_token = ?,
          youtube_channel_id = ?,
          youtube_channel_name = ?,
          youtube_url = COALESCE(?, youtube_url),
          youtube_connected_at = ?
      WHERE id = ?
    `).bind(
      finalRefreshToken,
      channelId,
      channelName,
      channelUrl,
      now,
      connectedArtist.id
    ).run();

    return Response.redirect(
      buildYoutubeRedirectUrl(safeBaseUrl, connectedArtist.id, "success"),
      302
    );
  } catch (error) {
    console.error("Exception callback YouTube:", error);
    return Response.redirect(
      buildYoutubeRedirectUrl(safeBaseUrl, parsedState.artistId, "error", "server_error"),
      302
    );
  }
}

// ============================================================================
// PAGES AVIS ET VERSION : RENDU SERVEUR POUR LES IA ET LES ROBOTS
// Les navigateurs reçoivent la page d'origine, sans aucune modification.
// Les robots reçoivent une page HTML complète construite depuis D1.
// ============================================================================

const AI_AGENTS_RE = /ChatGPT-User|OAI-SearchBot|GPTBot|ClaudeBot|Claude-User|Claude-SearchBot|anthropic|Perplexity|Gemini|Google-Extended|MistralAI|DuckAssist|cohere|meta-external|Bytespider/i;

function wantsSsr(request, url) {
  if (url.searchParams.has("ssr")) return true; // pour tester : ?ssr=1
  const ua = request.headers.get("User-Agent") || "";
  // Tous les navigateurs s'annoncent "Mozilla/..." : le reste est un outil ou un script
  return !ua.startsWith("Mozilla/") || AI_AGENTS_RE.test(ua) || !!classifyBot(request);
}

function ssrDate(value) {
  if (!value) return { iso: "", text: "" };
  const d = new Date(value);
  if (isNaN(d)) return { iso: "", text: String(value) };
  return {
    iso: d.toISOString().slice(0, 10),
    text: d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" })
  };
}

function ssrResponse({ title, description, canonical, body, jsonLd }) {
  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<link rel="canonical" href="${escapeHtml(canonical)}">
<meta property="og:type" content="website">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${escapeHtml(canonical)}">
<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, "\\u003c")}</script>
</head>
<body>
<main>
${body}
</main>
</body>
</html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Vary": "User-Agent"
    }
  });
}

async function renderAvisSsr(env) {
  const { results } = await env.DB.prepare(
    "SELECT artist_name, rating, comment, category, title, created_at FROM reviews ORDER BY created_at DESC LIMIT 2000"
  ).all();
  const reviews = (results || []).filter(r => String(r.artist_name || "").trim());
  const clamp = v => Math.min(5, Math.max(0, Number(v) || 0));
  const count = reviews.length;
  const average = count ? reviews.reduce((sum, r) => sum + clamp(r.rating), 0) / count : 0;

  const description = count
    ? `${count} avis d'artistes sur Morgann Music CP, note moyenne de ${average.toFixed(1)}/5.`
    : "Avis des artistes sur Morgann Music CP.";

  const cards = reviews.map(r => {
    const date = ssrDate(r.created_at);
    return `<article>
<h2>${escapeHtml(r.title || `Avis de ${r.artist_name}`)}</h2>
<p>Par ${escapeHtml(r.artist_name)} — note : ${clamp(r.rating)}/5${r.category ? ` — ${escapeHtml(r.category)}` : ""}${date.text ? ` — <time datetime="${date.iso}">${escapeHtml(date.text)}</time>` : ""}</p>
<p>${escapeHtml(r.comment || "")}</p>
</article>`;
  }).join("\n");

  return ssrResponse({
    title: "Avis des artistes | Morgann Music CP",
    description,
    canonical: "https://mm-cp.uk/avis",
    body: `<h1>Avis des artistes</h1>
<p>${escapeHtml(description)}</p>
${cards || "<p>Aucun avis publié pour le moment.</p>"}
<p><a href="https://fr.trustpilot.com/review/mm-cp.uk">Voir aussi nos avis sur Trustpilot</a></p>`,
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "Morgann Music CP",
      url: "https://mm-cp.uk",
      ...(count ? {
        aggregateRating: { "@type": "AggregateRating", ratingValue: Number(average.toFixed(1)), reviewCount: count, bestRating: 5, worstRating: 1 },
        review: reviews.map(r => ({
          "@type": "Review",
          author: { "@type": "Person", name: String(r.artist_name).trim() },
          reviewRating: { "@type": "Rating", ratingValue: Math.max(1, clamp(r.rating)), bestRating: 5, worstRating: 1 },
          reviewBody: String(r.comment || ""),
          ...(r.title ? { name: r.title } : {}),
          ...(ssrDate(r.created_at).iso ? { datePublished: ssrDate(r.created_at).iso } : {})
        }))
      } : {})
    }
  });
}

async function renderVersionSsr(env) {
  const { results } = await env.DB.prepare("SELECT * FROM app_versions ORDER BY id DESC").all();
  const versions = results || [];
  const latest = versions[0];
  const description = latest
    ? `Historique des versions de Morgann Music CP. Version actuelle : ${latest.version || "v1.0.0"}.`
    : "Historique des versions et mises à jour - Morgann Music CP";

  const items = versions.map(v => {
    const date = ssrDate(v.created_at || v.date);
    return `<article>
<h3>${escapeHtml(v.version || "v1.0.0")}${v.title ? ` — ${escapeHtml(v.title)}` : ""}</h3>
${date.text ? `<p><time datetime="${date.iso}">${escapeHtml(date.text)}</time>${v.type ? ` — ${escapeHtml(v.type)}` : ""}</p>` : ""}
<p style="white-space:pre-line">${escapeHtml(v.description || "")}</p>
</article>`;
  }).join("\n");

  return ssrResponse({
    title: "Versions et mises à jour du site | Morgann Music CP",
    description,
    canonical: "https://mm-cp.uk/version.html",
    body: `<h1>Versions &amp; Mises à jour</h1>
<p>${escapeHtml(description)}</p>
<h2>Historique des versions</h2>
${items || "<p>Aucune version enregistrée pour le moment.</p>"}`,
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "WebPage",
      name: "Versions et mises à jour",
      url: "https://mm-cp.uk/version.html",
      ...(latest && ssrDate(latest.created_at).iso ? { dateModified: ssrDate(latest.created_at).iso } : {})
    }
  });
}

// ============================================================================
// POINT D'ENTRÉE PRINCIPAL DU WORKER
// ============================================================================

// ============================================================================
// AUTO-RÉPARATION DU SCHÉMA D1
// Crée les tables manquantes et ajoute les colonnes manquantes (PRAGMA table_info)
// pour que toutes les routes publiques, auth et admin fonctionnent même si la
// base D1 est vide, partielle ou plus ancienne que le code.
// ============================================================================

const T = "TEXT";
const I = "INTEGER";
const I0 = "INTEGER DEFAULT 0";
const R0 = "REAL DEFAULT 0";

const DB_SCHEMA = {
  users: {
    pk: "uid TEXT PRIMARY KEY",
    cols: {
      first_name: T, last_name: T, full_name: T, artist_name: T, email: T,
      address: T, city: T, postal_code: T, iban: T, photo_url: T,
      role: "TEXT DEFAULT 'user'", plan_name: T, subscription_status: T,
      bio: T, links: T, block_litual_ai: I0, totp_secret: T, totp_enabled: I0, newsletter_enabled: I0,
      created_at: T, updated_at: T
    },
    unique: [["uid"]]
  },
  artists: {
    cols: {
      user_uid: T, name: T, bio: T, photo: T, banner_url: T, logo_url: T,
      instagram_url: T, spotify_url: T, apple_music_url: T, deezer_url: T,
      youtube_url: T, tidal_url: T, amazon_music_url: T, tiktok_url: T,
      links: T, schema_json: T, is_label: I0,
      youtube_channel_id: T, youtube_channel_name: T, youtube_connected_at: T,
      youtube_refresh_token: T, created_at: T
    }
  },
  editeur: {
    cols: { artist_id: I, user_uid: T, theme: T, custom_css: T, layout_json: T, created_at: T, updated_at: T }
  },
  releases: {
    cols: {
      // NB : la table releases a atteint la limite D1 de 100 colonnes. Les champs
      // release_type, genre, subgenre, label, copyright, explicit et links sont donc
      // mappés sur des colonnes existantes (type, primary_genre, secondary_genre,
      // label_name, copyright_line_c, extra_json, streaming_links).
      user_uid: T, title: T, artist_name: T,
      release_date: T, status: "TEXT DEFAULT 'en attente'",
      cover_url: T, animated_cover_url: T, tracks: T, platforms: T, countries: T,
      upc: T, language: T, type: T, primary_genre: T, secondary_genre: T,
      label_name: T, copyright_line_c: T, extra_json: T, streaming_links: T,
      schema_json: T, premiere_slug: T, premiere_is_active: I0, premiere_password: T,
      show_on_mmcp_catalog: "INTEGER DEFAULT 1", created_at: T, updated_at: T
    }
  },
  user_tracks: {
    cols: { user_uid: T, track_id: T, title: T, artist: T, cover: T, duration: T, is_liked: I0, created_at: T },
    unique: [["user_uid", "track_id"]]
  },
  user_plays: {
    cols: { user_uid: T, track_id: T, title: T, artist: T, cover: T, play_count: "INTEGER DEFAULT 1", updated_at: T },
    unique: [["user_uid", "track_id"]]
  },
  finances: {
    cols: { user_uid: T, release_id: I, release_title: T, artist_name: T, amount: R0, period: T, created_at: T }
  },
  withdrawals: {
    cols: { user_uid: T, user_email: T, amount: R0, iban: T, status: "TEXT DEFAULT 'en attente'", created_at: T, fee_amount: R0, fee_refunded: R0 }
  },
  argent: {
    cols: { user_uid: T, titre: T, description: T, montant: R0, type: T, date: T, created_at: T }
  },
  user_documents: {
    cols: { user_uid: T, title: T, description: T, file_url: T, created_at: T }
  },
  user_drive_folders: {
    cols: { user_uid: T, name: T, path: T, color: T, created_at: T }
  },
  user_drive_files: {
    cols: { user_uid: T, name: T, ext: T, size: I0, file_url: T, folder_path: T, created_at: T }
  },
  greenlist: {
    cols: { user_uid: T, release_id: I, release_title: T, platform: T, status: T, links: T, created_at: T, updated_at: T }
  },
  blacklist: {
    cols: { user_uid: T, release_id: I, release_title: T, track: T, platform: T, status: T, start_date: T, end_date: T, created_at: T, updated_at: T }
  },
  notifications: {
    cols: {
      user_uid: T, title: T, message: T, type: "TEXT DEFAULT 'info'", link: T,
      is_read: I0, created_at: T, sender_name: T, attachment_url: T, attachment_name: T,
      can_reply: I0, can_attach: I0, require_attach: I0, reply_message: T,
      reply_attachment_url: T, reply_attachment_name: T, replied_at: T
    }
  },
  user_tools_data: {
    cols: { user_uid: T, tracklists: T, events: T, freeboard: T, updated_at: T },
    unique: [["user_uid"]]
  },
  support_tickets: {
    cols: { uid: T, user_name: T, section: T, payload: T, messages: T, status: "TEXT DEFAULT 'ouvert'", created_at: T }
  },
  support_articles: {
    cols: {
      slug: T, title: T, category: "TEXT DEFAULT 'Général'", summary: T, content: T, tags: T,
      sort_order: I0, is_published: "INTEGER DEFAULT 1", created_at: T, updated_at: T
    }
  },
  reviews: {
    cols: { user_uid: T, artist_name: T, rating: I0, comment: T, category: T, title: T, request_id: I, artist_id: I, created_at: T, updated_at: T }
  },
  review_requests: {
    cols: { user_uid: T, category: T, status: T, created_at: T, done_at: T }
  },
  app_versions: {
    cols: { version: T, title: T, description: T, type: T, created_at: T }
  },
  litual_conversations: {
    cols: { user_uid: T, title: T, created_at: T, updated_at: T }
  },
  litual_conversation_messages: {
    cols: { conversation_id: I, role: T, content: T, created_at: T }
  },
  totp_sessions: {
    cols: { user_uid: T, auth_time: I },
    unique: [["user_uid", "auth_time"]]
  },
  analytics_sessions: {
    pk: "session_id TEXT PRIMARY KEY",
    cols: {
      ip_address: T, city: T, country: T, device_model: T, started_at: T, ended_at: T,
      page_count: "INTEGER DEFAULT 1", entry_page: T, exit_page: T
    }
  },
  analytics_events: {
    cols: { session_id: T, page_path: T, step_order: I0, duration_seconds: I0, created_at: T }
  },
  newsletter: {
    cols: { email: T, name: T, created_at: T },
    unique: [["email"]]
  },
  storage_folders: {
    cols: { name: T, path: T, color: T, created_at: T }
  },
  storage_files: {
    cols: { name: T, ext: T, size: I0, file_url: T, folder_path: T, created_at: T }
  },
  feats: {
    cols: { user_uid: T, name: T, spotify_url: T, apple_music_url: T, created_at: T }
  },
  clips: {
    cols: {
      release_id: I, track_number: I, credits: T, category: T,
      url_video: T, thumbnail: T, statut: T, created_at: T, updated_at: T
    }
  },
  messages: {
    cols: { name: T, email: T, subject: T, message: T, created_at: T }
  },
  contracts: {
    cols: {
      user_uid: T, created_by: T, title: T, original_pdf_key: T, original_pdf_name: T,
      is_public: I0, status: "TEXT DEFAULT 'draft'",
      user_signature_key: T, user_signature_placement: T, user_signed_at: T,
      admin_signature_key: T, admin_signature_placement: T, admin_signed_at: T,
      text_annotations: T,
      signed_pdf_key: T, signed_pdf_name: T, completed_at: T, created_at: T, updated_at: T
    }
  },
  contract_signing_tokens: {
    cols: { contract_id: I, token_hash: T, created_at: T, expires_at: T, used_at: T },
    unique: [["token_hash"]]
  }
};

let schemaReady = false;

async function runSchemaEnsure(db) {
  const report = { createdTables: [], addedColumns: [], errors: [], warnings: [] };

  for (const [table, def] of Object.entries(DB_SCHEMA)) {
    try {
      const pk = def.pk || "id INTEGER PRIMARY KEY AUTOINCREMENT";
      await db.prepare(`CREATE TABLE IF NOT EXISTS ${table} (${pk})`).run();

      const info = await db.prepare(`PRAGMA table_info(${table})`).all();
      const existing = new Set((info.results || []).map(c => String(c.name).toLowerCase()));

      for (const [col, type] of Object.entries(def.cols)) {
        if (existing.has(col.toLowerCase())) continue;
        try {
          await db.prepare(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`).run();
          report.addedColumns.push(`${table}.${col}`);
        } catch (err) {
          const msg = String(err?.message || err);
          // Table pleine (100 colonnes) : réessayer ne servirait à rien, on ne bloque pas l'empreinte.
          if (/too many columns/i.test(msg)) report.warnings.push(`${table}.${col}: ${msg}`);
          else if (!/duplicate column/i.test(msg)) report.errors.push(`${table}.${col}: ${msg}`);
        }
      }

      for (const cols of def.unique || []) {
        try {
          await db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS ux_${table}_${cols.join("_")} ON ${table}(${cols.join(", ")})`).run();
        } catch (err) {
          report.errors.push(`index ${table}(${cols.join(",")}): ${String(err?.message || err)}`);
        }
      }
    } catch (err) {
      report.errors.push(`${table}: ${String(err?.message || err)}`);
    }
  }

  if (report.addedColumns.length) console.log("Schéma D1 réparé, colonnes ajoutées :", report.addedColumns.join(", "));
  if (report.warnings.length) console.warn("Schéma D1, colonnes impossibles à ajouter :", report.warnings.join(" | "));
  if (report.errors.length) console.error("Schéma D1, erreurs :", report.errors.join(" | "));
  return report;
}

// Empreinte de DB_SCHEMA : si la base est déjà à jour, une seule requête suffit au démarrage à froid.
// Toute modification de DB_SCHEMA change l'empreinte et relance la réparation complète.
async function runSchemaEnsureIfNeeded(db, force = false) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(DB_SCHEMA)));
  const signature = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");

  if (!force) {
    try {
      const row = await db.prepare("SELECT signature FROM _schema_meta WHERE id = 1").first();
      if (row?.signature === signature) return { createdTables: [], addedColumns: [], errors: [], skipped: true };
    } catch {
      // table absente : premier lancement
    }
  }

  const report = await runSchemaEnsure(db);
  if (!report.errors.length) {
    try {
      await db.prepare("CREATE TABLE IF NOT EXISTS _schema_meta (id INTEGER PRIMARY KEY, signature TEXT NOT NULL)").run();
      await db.prepare("INSERT OR REPLACE INTO _schema_meta (id, signature) VALUES (1, ?)").bind(signature).run();
    } catch (err) {
      console.error("Écriture de l'empreinte du schéma impossible :", err);
    }
  }
  return report;
}

// Exécuté une seule fois par isolate. En cas d'échec complet, on retentera à la requête suivante.
async function ensureDatabaseSchema(env, ctx) {
  if (!env?.DB || schemaReady) return;
  // Chaque requête attend sa propre promesse : on ne partage entre requêtes qu'un booléen.
  const task = runSchemaEnsureIfNeeded(env.DB)
    .then(() => { schemaReady = true; })
    .catch(err => console.error("ensureDatabaseSchema a échoué :", err));
  ctx?.waitUntil?.(task);
  await task;
}

// Passe en « direct » les sorties « livrée » dont la date de sortie est arrivée (heure de Paris).
// Vérifié au plus une fois par minute et par isolate, au fil des requêtes.
let lastDeliveredCheck = 0;
async function publishDeliveredReleases(env, ctx) {
  if (!env?.DB || Date.now() - lastDeliveredCheck < 60000) return;
  lastDeliveredCheck = Date.now();
  try {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
    const { results } = await env.DB.prepare(
      "SELECT id, user_uid, title, status, release_date FROM releases WHERE LOWER(TRIM(status)) LIKE 'livr%'"
    ).all();

    // Filtre en JS : LOWER() de SQLite ne gère pas les majuscules accentuées (« LIVRÉE »)
    const due = (results || []).filter(r => {
      const date = String(r.release_date || "").trim().slice(0, 10);
      return normalizeStatus(r.status) === "livree" && /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= today;
    }).slice(0, 20); // lots de 20 pour ne pas envoyer toutes les notifications d'un coup

    for (const r of due) {
      // La condition sur l'ancien statut évite les doubles notifications entre isolates
      const res = await env.DB.prepare("UPDATE releases SET status = 'direct', updated_at = ? WHERE id = ? AND status = ?")
        .bind(new Date().toISOString(), r.id, r.status).run();
      if (res.meta?.changes) {
        ctx.waitUntil(
          triggerReleaseStatusNotification(env, ctx, r.user_uid, r.title, r.id, r.status, "direct")
            .catch(err => console.error("Notification mise en direct :", err))
        );
      }
    }
  } catch (err) {
    console.error("publishDeliveredReleases a échoué :", err);
  }
}

const worker = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // Le domaine API n'a pas de site derrière lui : les scans (.env, .git, etc.) reçoivent un 404 immédiat
    if (url.hostname === "api.worker.mm-cp.uk" && !/^\/(api|auth)(\/|$)/.test(url.pathname)) {
      return new Response("Not found", { status: 404 });
    }
    // Garantit que le schéma D1 est complet avant toute route (publique, auth, admin)
    const isStaticAsset = !url.pathname.startsWith("/api/") &&
      /\.(css|js|mjs|map|png|jpe?g|webp|avif|gif|svg|ico|woff2?|ttf|mp4|webm)$/i.test(url.pathname);
    if (request.method !== "OPTIONS" && !isStaticAsset) {
      await ensureDatabaseSchema(env, ctx);
      await publishDeliveredReleases(env, ctx);
    }
    // La lecture des feedbacks (noms et e-mails) est réservée aux administrateurs
    if (url.pathname.startsWith("/api/feedback") && !["OPTIONS", "POST"].includes(request.method)) {
      const viewer = await extractUserId(request, env);
      if (!viewer) return corsJson({ error: "Authentification requise" }, 401);
      if (await isTotpPending(env, viewer, request)) return corsJson({ error: "Code de double authentification requis", code: "totp_required" }, 403);
      if (!(await isAdmin(env, viewer))) return corsJson({ error: "Accès administrateur requis" }, 403);
    }
    const feedbackRes = await handleFeedbackRoutes(request, env, ctx, url);
    if (feedbackRes) return feedbackRes;
    const contractRes = await handleContractRoutes(request, env, ctx, url, {
      extractUserId,
      isAdmin,
      isTotpPending,
      notifyAdmins,
      sendNotification,
    });
    if (contractRes) return contractRes;
    const path = url.pathname.replace(/\.html$/i, "").replace(/\/$/, "");
    const hostname = url.hostname.toLowerCase();
    const method = request.method;

    // Réponse immédiate aux requêtes preflight CORS (OPTIONS)
    if (method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          ...corsHeaders(),
          "Access-Control-Max-Age": "86400",
        },
      });
    }

    // Les robots n'exécutent généralement pas le JavaScript : on les compte ici
    if (method === "GET" && !isStaticAsset && !url.pathname.startsWith("/api/")) {
      const bot = classifyBot(request);
      if (bot) ctx.waitUntil(logBotVisit(env, request, bot, hostname + url.pathname));
    }

    if (method === "GET" && path === "/auth/youtube/callback") {
      return await handleYoutubeOAuthCallback(request, env, url);
    }

    const isLinkDomain = hostname === "link.morgannmusic.uk";
    const isPlayDomain = hostname === "play.morgannmusic.uk";
    const isMmCpDomain = hostname === "mm-cp.uk" || hostname === "www.mm-cp.uk";

    const isReleasePage =
      (isLinkDomain && path === "/sortie") ||
      (isPlayDomain && path === "/sortie") ||
      (isMmCpDomain && path === "/catalogue/sortie");

    const isArtistPage =
      (isLinkDomain && path === "/artiste") ||
      (isPlayDomain && path === "/artiste") ||
      (isMmCpDomain && path === "/catalogue/artiste");

    // SSR réservé aux IA / robots ; sinon la requête continue normalement (page d'origine)
    const ssrRender =
      !isMmCpDomain ? null :
      (path === "/avis" || path === "/catalogue/avis") ? renderAvisSsr :
      path === "/version" ? renderVersionSsr : null;
    if (method === "GET" && ssrRender && env.DB && wantsSsr(request, url)) {
      try {
        return await ssrRender(env);
      } catch (e) {
        console.error("Erreur SSR:", e);
      }
    }

    // Invalidation du cache sur les pages publiques & assets statiques
    if (!url.pathname.startsWith("/api/") && !isReleasePage && !isArtistPage) {
      const originResponse = await fetch(request);
      const acceptHeader = request.headers.get("Accept") || "";
      const isHtmlPage = acceptHeader.includes("text/html") || url.pathname.endsWith(".html") || !url.pathname.includes(".");

      if (isHtmlPage && originResponse.ok) {
        const resHeaders = new Headers(originResponse.headers);
        resHeaders.set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
        resHeaders.set("Pragma", "no-cache");
        resHeaders.set("Expires", "0");
        return new Response(originResponse.body, {
          status: originResponse.status,
          statusText: originResponse.statusText,
          headers: resHeaders
        });
      }
      return originResponse;
    }

    if (isReleasePage || isArtistPage) {
      const userAgent = (request.headers.get("User-Agent") || "").toLowerCase();
      const isBot = /bot|facebookexternalhit|whatsapp|twitterbot|pinterest|telegram|discordbot|opengraph|linkedinbot|slackbot|embedly|outbrain|vkshare|craftpro|lighthouse|google|checker|inspector|fetch|curl|debug|axios|node|preview|scraper|pinger/i.test(userAgent) || url.searchParams.has("debug_og");

      if (isBot) {
        const entityId = url.searchParams.get("id") || url.searchParams.get("name") || url.searchParams.get("artiste");

        if (env.DB && entityId) {
          if (isReleasePage) {
            try {
              const release = await env.DB.prepare("SELECT * FROM releases WHERE id = ?").bind(entityId).first();
              if (release) {
                let artistUser = null;
                if (release.user_uid) {
                  artistUser = await env.DB.prepare("SELECT first_name, last_name, full_name FROM users WHERE uid = ?").bind(release.user_uid).first();
                }
                const ogHtml = generateReleaseOgHtml(release, request.url, url.hostname, artistUser);
                return new Response(ogHtml, {
                  status: 200,
                  headers: {
                    ...corsHeaders(),
                    "Content-Type": "text/html; charset=utf-8",
                    "Cache-Control": "public, max-age=3600"
                  }
                });
              }
            } catch (e) {
              console.error("Erreur génération HTML OG Release Bot:", e);
            }
          }

          if (isArtistPage) {
            try {
              const artist = await env.DB.prepare("SELECT * FROM artists WHERE id = ? OR LOWER(name) = LOWER(?)").bind(entityId, entityId).first();
              if (artist) {
                let artistUser = null;
                if (artist.user_uid) {
                  artistUser = await env.DB.prepare("SELECT first_name, last_name, full_name FROM users WHERE uid = ?").bind(artist.user_uid).first();
                }
                const latestRelease = await env.DB.prepare("SELECT title, cover_url, animated_cover_url FROM releases WHERE user_uid = ? OR LOWER(artist_name) = LOWER(?) ORDER BY created_at DESC LIMIT 1").bind(artist.user_uid || "", artist.name).first();

                const ogHtml = generateArtistOgHtml(artist, request.url, url.hostname, latestRelease, artistUser);
                return new Response(ogHtml, {
                  status: 200,
                  headers: {
                    ...corsHeaders(),
                    "Content-Type": "text/html; charset=utf-8",
                    "Cache-Control": "public, max-age=3600"
                  }
                });
              }
            } catch (e) {
              console.error("Erreur génération HTML OG Artist Bot:", e);
            }
          }
        }

        const dynamicSiteName = escapeHtml(getSiteName(url.hostname));
        const safeCurrentUrl = escapeHtml(request.url);
        return new Response(`<!DOCTYPE html>
<html lang="fr">
<head>
    <meta charset="UTF-8">
    <title>${dynamicSiteName}</title>
    <meta name="description" content="Plateforme musicale ${dynamicSiteName}">
    <meta property="og:type" content="website">
    <meta property="og:title" content="${dynamicSiteName}">
    <meta property="og:description" content="Plateforme musicale ${dynamicSiteName}">
    <meta property="og:image" content="https://mm-cp.uk/assets/img/icons/sombre.png">
    <meta property="og:url" content="${safeCurrentUrl}">
    <meta property="og:site_name" content="${dynamicSiteName}">
    <meta property="og:locale" content="fr_FR">
</head>
<body>
    <h1>${dynamicSiteName}</h1>
</body>
</html>`, {
          status: 200,
          headers: { ...corsHeaders(), "Content-Type": "text/html; charset=utf-8" }
        });
      }

      const pageRes = await fetch(request);
      if (pageRes.ok) {
        const resHeaders = new Headers(pageRes.headers);
        resHeaders.set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
        return new Response(pageRes.body, {
          status: pageRes.status,
          statusText: pageRes.statusText,
          headers: resHeaders
        });
      }
      return pageRes;
    }

    try {
      // ======================================================================
      // ROUTES PUBLIQUES EN LECTURE SEULE (AUCUNE VÉRIFICATION JWT REQUISE)
      // ======================================================================
      if (method === "GET" || (method === "HEAD" && path.startsWith("/api/files/"))) {
        if (path === "/api/version") {
          return await getLatestAppVersion(env);
        }
        if (path === "/api/platforms") {
          return corsJson(LISTE_PLATFORMES);
        }
        if (path === "/api/countries") {
          return corsJson(LISTE_PAYS);
        }
        if (path === "/api/artists") {
          return await getAllArtists(env);
        }
        if (path === "/api/feats") {
          return await getAllFeats(env);
        }
        if (path === "/api/releases") {
          return await getAllReleases(env, url, false);
        }
        if (path === "/api/clips") {
          return await listClips(env, { releaseId: url.searchParams.get("release_id") });
        }
        const publicClipMatch = path.match(/^\/api\/clips\/(\d+)$/);
        if (publicClipMatch) {
          return await getClip(env, publicClipMatch[1]);
        }
        if (path === "/api/reviews") {
          return await getAllReviews(env);
        }
        if (path === "/api/premiere") {
          return await getPublicPremiere(env, url);
        }
        if (path === "/api/versions") {
          return await getAllVersions(env);
        }
        if (path === "/api/support/articles") {
          return await getPublicSupportArticles(env, url);
        }
        if (path.match(/^\/api\/support\/articles\/([^/]+)$/)) {
          const slugOrId = decodeURIComponent(path.split("/").pop());
          return await getPublicSupportArticleDetail(env, slugOrId);
        }
        if (path.startsWith("/api/files/")) {
          const rawKey = path.replace("/api/files/", "");
          return await serveFile(env, rawKey, request);
        }
        if (path === "/api/config/youtube") {
          return corsJson({
            clientId: env.YOUTUBE_CLIENT_ID || "666812685196-hgqruqvtlfgb5b5ac8c8fma96aag5trr.apps.googleusercontent.com",
            redirectUri: env.YOUTUBE_REDIRECT_URI || "https://api.worker.mm-cp.uk/auth/youtube/callback"
          });
        }
        if (path === "/api/config/auth") {
          const isEnabled = (val) => val !== "0" && String(val || "").toLowerCase() !== "false";
          return corsJson({
            authDomain: env.FIREBASE_AUTH_DOMAIN || "auth.mm-cp.uk",
            providers: {
              google: isEnabled(env.AUTH_PROVIDER_GOOGLE),
              microsoft: isEnabled(env.AUTH_PROVIDER_MICROSOFT),
              github: isEnabled(env.AUTH_PROVIDER_GITHUB),
              facebook: isEnabled(env.AUTH_PROVIDER_FACEBOOK)
            }
          });
        }
        if (path.match(/^\/api\/artists\/(.+)$/)) {
          const param = decodeURIComponent(path.split("/").pop());
          const artist = await env.DB.prepare(
            "SELECT * FROM artists WHERE id = ? OR LOWER(name) = LOWER(?)"
          ).bind(param, param).first();
          if (!artist) return corsJson({ error: "Artiste non trouvé" }, 404);
          return corsJson(formatArtistRow(artist, { includeYoutubeDetails: false }));
        }
        if (path.match(/^\/api\/releases\/\d+$/)) {
          const releaseId = path.split("/").pop();
          return await getPublicRelease(env, releaseId, request);
        }
      }

      // ======================================================================
      // ROUTES PUBLIQUES EN ÉCRITURE (ANALYTICS, NEWSLETTER & CONTACT)
      // ======================================================================
      if (method === "POST" && path === "/api/stats") {
        return await handlePublicTrackVisit(env, request);
      }

      if ((method === "GET" || method === "POST") && path === "/api/unsubscribe") {
        return await handleUnsubscribe(env, request, url);
      }

      if (method === "POST" && path === "/api/newsletter/subscribe") {
        return await handlePublicNewsletterSubscribe(env, request, ctx);
      }

      if (method === "POST" && (path === "/api/messages" || path === "/api/admin/messages")) {
        return await createMessage(env, request, ctx);
      }

      // ROUTES PUBLIQUES MOT DE PASSE OUBLIÉ
      if (method === "POST" && path === "/api/auth/forgot-password") {
        return await handleForgotPassword(env, request, ctx);
      }
      if (method === "POST" && path === "/api/auth/verify-reset-code") {
        return await handleVerifyResetCode(env, request);
      }
      if (method === "POST" && path === "/api/auth/reset-password") {
        return await handleResetPassword(env, request);
      }

      // ======================================================================
      // AUTHENTIFICATION OBLIGATOIRE POUR TOUTES LES ROUTES SUIVANTES
      // ======================================================================
      const userId = await extractUserId(request, env);
      if (!userId) {
        return corsJson({ error: "Authentification requise" }, 401);
      }

      // 2FA activée et pas encore validée pour cette connexion : seules ces routes restent ouvertes
      if (await isTotpPending(env, userId, request)) {
        if (method === "POST" && path === "/api/me/totp/verify") {
          return await verifyTotp(env, userId, request);
        }
        const isOwnProfile = path === "/api/me" || (path.startsWith("/api/users/") && decodeURIComponent(path.slice(11)) === userId);
        if (method === "GET" && isOwnProfile) {
          const row = await env.DB.prepare("SELECT first_name, email FROM users WHERE uid = ?").bind(userId).first();
          const profile = { uid: userId, firstName: row?.first_name || "", email: row?.email || "", totpEnabled: true, totpRequired: true };
          return corsJson(path === "/api/me" ? { user: profile } : profile);
        }
        return corsJson({ error: "Code de double authentification requis", code: "totp_required" }, 403);
      }

      const isAdminUser = await isAdmin(env, userId);

      // ======================================================================
      // ROUTES STRICTEMENT RÉSERVÉES AUX ADMINISTRATEURS
      // ======================================================================
      if (path.startsWith("/api/admin/")) {
        if (!isAdminUser) {
          return corsJson({ error: "Accès administrateur requis" }, 403);
        }

        if (path === "/api/admin/analytics") {
          if (method === "GET") return await getAdminAnalytics(env, url);
          if (method === "DELETE") return await clearAdminAnalytics(env);
        }

        if (method === "DELETE" && path === "/api/admin/analytics/my-ip") {
          return await clearAdminAnalyticsForMyIp(env, request);
        }

        if (method === "GET" && path === "/api/admin/releases") {
          return await getAllReleases(env, url, true);
        }
        if (method === "DELETE" && (path === "/api/admin/feedback" || path.startsWith("/api/admin/feedback/"))) {
          return await deleteAdminFeedback(env, path, url);
        }
        if (method === "GET" && path === "/api/admin/greenlist") {
          return await getAllGreenlist(env);
        }
        if (method === "GET" && path === "/api/admin/blacklist") {
          return await getAllBlacklist(env);
        }
        if (method === "POST" && path === "/api/admin/send-email") {
          return await handleAdminSendEmail(env, request, ctx);
        }
        if (method === "GET" && path === "/api/admin/db-repair") {
          if (!isAdminUser) return corsJson({ error: "Accès administrateur requis" }, 403);
          // Réparation forcée : ignore l'empreinte
          const report = await runSchemaEnsureIfNeeded(env.DB, true);
          const master = await env.DB.prepare("SELECT name, type, sql FROM sqlite_master WHERE name IN ('releases','artists') OR tbl_name IN ('releases','artists')").all();
          const info = await env.DB.prepare("PRAGMA table_info(releases)").all();
          return corsJson({
            report,
            releasesColumns: (info.results || []).map(c => c.name),
            sqliteMaster: master.results || []
          });
        }
        if (method === "GET" && (path === "/api/admin/newsletter-recipients" || path === "/api/admin/newsletter")) {
          return await handleGetNewsletterRecipients(env);
        }
        if (method === "POST" && path === "/api/admin/notifications/broadcast") {
          return await broadcastNotification(env, request, isAdminUser, ctx);
        }
        if (method === "GET" && path === "/api/admin/messages") {
          return await getAllMessages(env, userId, isAdminUser);
        }
        const adminMessageItemMatch = path.match(/^\/api\/admin\/messages\/(\d+)$/);
        if (adminMessageItemMatch && method === "DELETE") {
          return await deleteMessage(env, adminMessageItemMatch[1], isAdminUser);
        }
        if (method === "GET" && path === "/api/admin/users") {
          return await listUsers(env, userId, isAdminUser);
        }
        if (method === "GET" && path === "/api/admin/withdrawals") {
          return await getAllWithdrawals(env, userId, isAdminUser);
        }
        if (method === "PATCH" && path.match(/^\/api\/admin\/withdrawals\/\d+$/)) {
          return await patchWithdrawal(env, userId, path, request, isAdminUser, ctx);
        }
        if (method === "POST" && path === "/api/admin/versions") {
          return await createVersionSafe(env, request, ctx);
        }
        if (method === "PATCH" && path.match(/^\/api\/admin\/versions\/\d+$/)) {
          const versionId = path.split("/").pop();
          return await patchVersionSafe(env, versionId, request, ctx);
        }
        if (method === "GET" && path.match(/^\/api\/admin\/releases\/\d+$/)) {
          return await getAdminRelease(env, path, isAdminUser);
        }
        if ((method === "PATCH" || method === "PUT") && path.match(/^\/api\/admin\/releases\/\d+$/)) {
          return await adminPatchRelease(env, userId, request, path, ctx);
        }

        // ROUTES ADMIN CLIPS
        if (path === "/api/admin/clips") {
          if (method === "GET") return await listClips(env, { releaseId: url.searchParams.get("release_id"), includeOrphans: true });
          if (method === "POST") return await createClip(env, userId, null, request, true);
        }
        const adminClipMatch = path.match(/^\/api\/admin\/clips\/(\d+)$/);
        if (adminClipMatch) {
          const clipId = adminClipMatch[1];
          if (method === "GET") return await getClip(env, clipId, { includeOrphans: true });
          if (method === "PATCH" || method === "PUT") return await patchClip(env, userId, null, clipId, request, true);
          if (method === "DELETE") return await deleteClip(env, clipId);
        }

        // ROUTES ADMIN ARTICLES DE SUPPORT
        if (path === "/api/admin/support/articles") {
          if (method === "GET") return await getAdminSupportArticles(env);
          if (method === "POST") return await createSupportArticle(env, request);
        }
        const adminSupportArticleMatch = path.match(/^\/api\/admin\/support\/articles\/(\d+)$/);
        if (adminSupportArticleMatch) {
          const articleId = adminSupportArticleMatch[1];
          if (method === "PATCH" || method === "PUT") return await patchSupportArticle(env, articleId, request);
          if (method === "DELETE") return await deleteSupportArticle(env, articleId);
        }

        // ROUTES ADMIN ARGENT
        if (path === "/api/admin/argent") {
          if (method === "GET") return await getAllArgent(env, userId, isAdminUser);
          if (method === "POST") return await createArgent(env, userId, request, isAdminUser);
        }
        const adminArgentItemMatch = path.match(/^\/api\/admin\/argent\/(\d+)$/);
        if (adminArgentItemMatch) {
          const argentId = adminArgentItemMatch[1];
          if (method === "PATCH" || method === "PUT") return await patchArgent(env, userId, argentId, request, isAdminUser);
          if (method === "DELETE") return await deleteArgent(env, userId, argentId, isAdminUser);
        }

        // ROUTES ADMIN STOCKAGE & FINDER
        if (path === "/api/admin/storage/folders") {
          if (method === "GET") return await listStorageFolders(env);
          if (method === "POST") return await createStorageFolder(env, request);
        }
        const adminFolderItemMatch = path.match(/^\/api\/admin\/storage\/folders\/([^/]+)$/);
        if (adminFolderItemMatch) {
          const folderId = adminFolderItemMatch[1];
          if (method === "PATCH" || method === "PUT") return await updateStorageFolder(env, folderId, request);
          if (method === "DELETE") return await deleteStorageFolder(env, folderId);
        }
        if (path === "/api/admin/storage/files") {
          if (method === "GET") return await listStorageFiles(env, url);
          if (method === "POST") return await uploadStorageFile(env, request);
        }
        const adminFileItemMatch = path.match(/^\/api\/admin\/storage\/files\/([^/]+)$/);
        if (adminFileItemMatch) {
          const fileId = adminFileItemMatch[1];
          if (method === "DELETE") return await deleteStorageFile(env, fileId);
        }
        if (path === "/api/admin/storage" && method === "GET") {
          return await listAdminStorage(env);
        }
        if (path === "/api/admin/storage/folder" && method === "POST") {
          return await createStorageFolder(env, request);
        }
        if (path === "/api/admin/storage/upload" && method === "POST") {
          return await uploadStorageFile(env, request);
        }
        const storageItemMatch = path.match(/^\/api\/admin\/storage\/([^/]+)$/);
        if (storageItemMatch) {
          const itemId = storageItemMatch[1];
          if (method === "PATCH" || method === "PUT") return await updateStorageItem(env, itemId, request);
          if (method === "DELETE") return await deleteStorageItem(env, itemId);
        }

        if (path === "/api/admin/review-requests") {
          if (method === "GET") return await listReviewRequests(env);
          if (method === "POST") return await createReviewRequests(env, request, ctx);
        }

        // ROUTES ADMIN MESSAGES DIRECTS
        if (path === "/api/admin/direct-messages") {
          if (method === "GET") return await getAdminDirectMessages(env);
          if (method === "POST") return await createAdminDirectMessage(env, request, ctx);
        }

        return corsJson({ error: "Route admin non trouvée" }, 404);
      }

      // ======================================================================
      // ROUTES UTILISATEURS AUTHENTIFIÉS
      // ======================================================================
      if (method === "POST" && (path === "/api/upload" || path.startsWith("/api/upload/"))) {
        if (path === "/api/upload/chunk") {
          return await uploadChunk(env, userId, request);
        }
        if (path === "/api/upload/chunk/complete") {
          return await completeChunkUpload(env, userId, request);
        }
        const type = path.startsWith("/api/upload/") ? path.replace("/api/upload/", "") : "file";
        return await uploadFile(env, userId, type, request);
      }

      if (path === "/api/proxy-download") {
        const targetUrl = url.searchParams.get("url");
        if (!targetUrl) {
          return corsJson({ error: "URL cible manquante" }, 400);
        }
        if (!isAllowedProxyUrl(targetUrl)) {
          return corsJson({ error: "Domaine cible non autorisé par le proxy" }, 403);
        }
        try {
          // Le délai ne porte que sur l'arrivée de la réponse : un gros téléchargement n'est pas coupé
          const abort = new AbortController();
          const timer = setTimeout(() => abort.abort(), 20000);
          let resp;
          try {
            resp = await fetch(targetUrl, { signal: abort.signal });
          } finally {
            clearTimeout(timer);
          }
          if (!resp.ok) {
            return corsJson({ error: `Erreur HTTP distante: ${resp.status}` }, resp.status);
          }
          const contentType = resp.headers.get("content-type") || "application/octet-stream";
          return new Response(resp.body, {
            headers: {
              ...corsHeaders(),
              "Content-Type": contentType,
              "Cache-Control": "public, max-age=86400",
              "Cross-Origin-Resource-Policy": "cross-origin"
            },
          });
        } catch (err) {
          return corsJson({ error: `Erreur proxy: ${err.message}` }, 500);
        }
      }
      if (method === "POST" && path === "/api/send-email") {
        if (!isAdminUser) {
          return corsJson({ error: "Accès non autorisé" }, 403);
        }
        return await handleSendTransactionalEmail(env, request);
      }

      if (method === "GET" && path === "/api/greenlist") {
        if (isAdminUser) return await getAllGreenlist(env);
        return await getUserGreenlist(env, userId);
      }
      if (method === "GET" && path === "/api/blacklist") {
        if (isAdminUser) return await getAllBlacklist(env);
        return await getUserBlacklist(env, userId);
      }

      if (method === "POST" && path === "/api/versions") {
        if (!isAdminUser) return corsJson({ error: "Accès administrateur requis" }, 403);
        return await createVersionSafe(env, request, ctx);
      }

      const versionMatch = path.match(/^\/api\/versions\/(\d+)$/);
      if (versionMatch) {
        if (!isAdminUser) return corsJson({ error: "Accès administrateur requis" }, 403);
        const versionId = versionMatch[1];
        if (method === "PUT" || method === "PATCH") {
          return await patchVersionSafe(env, versionId, request, ctx);
        }
      }

      if (path === "/api/support/tickets") {
        if (method === "POST") return await createSupportTicket(env, request, ctx, userId);
        if (method === "GET") return await getSupportTickets(env, userId, isAdminUser);
      }

      const ticketMessagesMatch = path.match(/^\/api\/support\/tickets\/(\d+)\/messages$/);
      if (ticketMessagesMatch) {
        const ticketId = ticketMessagesMatch[1];
        if (method === "POST") return await addTicketMessage(env, ticketId, request, ctx, userId, isAdminUser);
      }

      const ticketUpdateMatch = path.match(/^\/api\/support\/tickets\/(\d+)$/);
      if (ticketUpdateMatch) {
        const ticketId = ticketUpdateMatch[1];
        if (method === "PUT" || method === "PATCH") return await updateTicketStatus(env, ticketId, request, ctx, userId, isAdminUser);
      }

      if (method === "GET" && path === "/api/review-requests") {
        if (!userId) return corsJson({ error: "Connexion requise" }, 401);
        return await listReviewRequests(env, userId);
      }

      if (method === "POST" && path === "/api/reviews") {
        return await upsertReview(env, request, userId);
      }

      const reviewMatch = path.match(/^\/api\/reviews\/(\d+)$/);
      if (reviewMatch) {
        const reviewId = reviewMatch[1];
        if (method === "PUT" || method === "PATCH") {
          return await updateReview(env, reviewId, request, userId, isAdminUser);
        }
      }

      if (path === "/api/withdrawals") {
        if (method === "GET") {
          if (isAdminUser) return await getAllWithdrawals(env, userId, isAdminUser);
          return await getUserPayoutsSafe(env, userId);
        }
        if (method === "POST") return await createWithdrawalSafe(env, request, userId);
      }

      const userPayoutsMatch = path.match(/^\/api\/users\/([^/]+)\/payouts$/);
      if (userPayoutsMatch) {
        const uid = decodeURIComponent(userPayoutsMatch[1]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (method === "GET") return await getUserPayoutsSafe(env, uid);
        if (method === "POST") return await createUserPayoutSafe(env, uid, request);
      }

      const userFinancesMatch = path.match(/^\/api\/users\/([^/]+)\/finances$/);
      if (userFinancesMatch) {
        const uid = decodeURIComponent(userFinancesMatch[1]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (method === "GET") return await getUserFinancesSafe(env, uid);
        if (method === "POST") {
          return await createUserFinance(env, uid, request, isAdminUser, ctx);
        }
      }

      // ROUTES ARGENT
      if (path === "/api/argent") {
        if (method === "GET") return await getAllArgent(env, userId, isAdminUser);
        if (method === "POST") {
          if (!isAdminUser) return corsJson({ error: "Accès administrateur requis" }, 403);
          return await createArgent(env, userId, request, isAdminUser);
        }
      }

      const argentItemMatch = path.match(/^\/api\/argent\/(\d+)$/);
      if (argentItemMatch) {
        if (!isAdminUser) return corsJson({ error: "Accès administrateur requis" }, 403);
        const argentId = argentItemMatch[1];
        if (method === "PATCH" || method === "PUT") return await patchArgent(env, userId, argentId, request, isAdminUser);
        if (method === "DELETE") return await deleteArgent(env, userId, argentId, isAdminUser);
      }

      // DRIVE UTILISATEUR
      const userDriveRootMatch = path.match(/^\/api\/users\/([^/]+)\/drive$/);
      if (userDriveRootMatch) {
        const uid = decodeURIComponent(userDriveRootMatch[1]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (!(await userHasDriveAccess(env, uid))) return corsJson({ error: "Le Drive est réservé aux abonnés Pro et Future Légende." }, 403);
        if (method === "GET") return await listUserDrive(env, uid);
      }

      const userDriveFolderCreateMatch = path.match(/^\/api\/users\/([^/]+)\/drive\/folder$/);
      if (userDriveFolderCreateMatch) {
        const uid = decodeURIComponent(userDriveFolderCreateMatch[1]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (!(await userHasDriveAccess(env, uid))) return corsJson({ error: "Le Drive est réservé aux abonnés Pro et Future Légende." }, 403);
        if (method === "POST") return await createUserDriveFolder(env, uid, request);
      }

      const userDriveUploadMatch = path.match(/^\/api\/users\/([^/]+)\/drive\/upload$/);
      if (userDriveUploadMatch) {
        const uid = decodeURIComponent(userDriveUploadMatch[1]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (!(await userHasDriveAccess(env, uid))) return corsJson({ error: "Le Drive est réservé aux abonnés Pro et Future Légende." }, 403);
        if (method === "POST") return await uploadUserDriveFile(env, uid, request);
      }

      const userDriveItemMatch = path.match(/^\/api\/users\/([^/]+)\/drive\/([^/]+)$/);
      if (userDriveItemMatch) {
        const uid = decodeURIComponent(userDriveItemMatch[1]);
        const itemId = decodeURIComponent(userDriveItemMatch[2]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (!(await userHasDriveAccess(env, uid))) return corsJson({ error: "Le Drive est réservé aux abonnés Pro et Future Légende." }, 403);
        const driveTypeHint = new URL(request.url).searchParams.get("type");
        if (method === "PATCH" || method === "PUT") return await updateUserDriveItem(env, uid, itemId, request, driveTypeHint);
        if (method === "DELETE") return await deleteUserDriveItem(env, uid, itemId, driveTypeHint);
      }

      // GREENLIST & BLACKLIST UTILISATEUR
      const userGreenlistMatch = path.match(/^\/api\/users\/([^/]+)\/greenlist$/);
      if (userGreenlistMatch) {
        const uid = decodeURIComponent(userGreenlistMatch[1]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (method === "GET") return await getUserGreenlist(env, uid);
        if (method === "POST") return await createUserGreenlist(env, uid, request, ctx);
      }

      const userGreenlistItemMatch = path.match(/^\/api\/users\/([^/]+)\/greenlist\/(\d+)$/);
      if (userGreenlistItemMatch) {
        const uid = decodeURIComponent(userGreenlistItemMatch[1]);
        const itemId = userGreenlistItemMatch[2];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (method === "PATCH" || method === "PUT") return await patchUserGreenlist(env, uid, itemId, request, isAdminUser, ctx);
        if (method === "DELETE") return await deleteUserGreenlist(env, uid, itemId, isAdminUser);
      }

      const userBlacklistMatch = path.match(/^\/api\/users\/([^/]+)\/blacklist$/);
      if (userBlacklistMatch) {
        const uid = decodeURIComponent(userBlacklistMatch[1]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (method === "GET") return await getUserBlacklist(env, uid);
        if (method === "POST") return await createUserBlacklist(env, uid, request, ctx);
      }

      const userBlacklistItemMatch = path.match(/^\/api\/users\/([^/]+)\/blacklist\/(\d+)$/);
      if (userBlacklistItemMatch) {
        const uid = decodeURIComponent(userBlacklistItemMatch[1]);
        const itemId = userBlacklistItemMatch[2];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (method === "PATCH" || method === "PUT") return await patchUserBlacklist(env, uid, itemId, request, isAdminUser, ctx);
        if (method === "DELETE") return await deleteUserBlacklist(env, uid, itemId, isAdminUser);
      }

      // NOTIFICATIONS UTILISATEUR
      const userNotificationReplyMatch = path.match(/^\/api\/users\/([^/]+)\/notifications\/(\d+)\/reply$/);
      if (userNotificationReplyMatch) {
        const uid = decodeURIComponent(userNotificationReplyMatch[1]);
        const notifId = userNotificationReplyMatch[2];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (method === "POST") return await replyToUserNotification(env, uid, notifId, request, ctx);
      }

      const userNotificationsReadAllMatch = path.match(/^\/api\/users\/([^/]+)\/notifications\/read-all$/);
      if (userNotificationsReadAllMatch) {
        const uid = decodeURIComponent(userNotificationsReadAllMatch[1]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (method === "POST" || method === "PATCH" || method === "PUT") {
          return await markAllNotificationsRead(env, uid);
        }
      }

      const userNotificationsMatch = path.match(/^\/api\/users\/([^/]+)\/notifications$/);
      if (userNotificationsMatch) {
        const uid = decodeURIComponent(userNotificationsMatch[1]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (method === "GET") return await getUserNotifications(env, uid);
        if (method === "POST") {
          if (!isAdminUser) return corsJson({ error: "Accès administrateur requis" }, 403);
          return await createUserNotification(env, uid, request, ctx);
        }
      }

      const userNotificationItemMatch = path.match(/^\/api\/users\/([^/]+)\/notifications\/(\d+)$/);
      if (userNotificationItemMatch) {
        const uid = decodeURIComponent(userNotificationItemMatch[1]);
        const notifId = userNotificationItemMatch[2];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (method === "PATCH" || method === "PUT") return await patchUserNotification(env, uid, notifId, request);
        if (method === "DELETE") return await deleteUserNotification(env, uid, notifId);
      }

      if (method === "GET" && path === "/api/messages") {
        return await getAllMessages(env, userId, isAdminUser);
      }

      if (method === "POST" && path === "/api/me/totp/verify") {
        return await verifyTotp(env, userId, request);
      }

      if (method === "POST" && path === "/api/youtube/state") {
        return await createYoutubeState(env, userId, request, isAdminUser);
      }

      if (method === "GET" && path === "/api/me") {
        return await getMe(env, userId);
      }

      if (path === "/api/me") {
        const totpEnabled = Boolean(user.totpEnabled || user.totp_enabled);
        const totpVerified = Boolean(authContext?.totpVerified);
        const totpRequired = totpEnabled && !totpVerified;

        return corsJson({
          user,
          totpEnabled,
          totpVerified,
          totpRequired
        });
      }

      const userDocumentsMatch = path.match(/^\/api\/users\/([^/]+)\/documents(\/([^/]+))?$/);
      if (userDocumentsMatch) {
        const uid = decodeURIComponent(userDocumentsMatch[1]);
        const docId = userDocumentsMatch[3] ? decodeURIComponent(userDocumentsMatch[3]) : null;
        const isSelf = uid === userId;

        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);

        if (method === "GET") return await getUserDocuments(env, uid);
        if (method === "POST") {
          if (!isAdminUser) return corsJson({ error: "Accès administrateur requis" }, 403);
          return await createUserDocument(env, uid, request, isAdminUser, ctx);
        }
        if (method === "DELETE" && docId) {
          if (!isAdminUser) return corsJson({ error: "Accès administrateur requis" }, 403);
          return await deleteUserDocument(env, uid, docId);
        }
      }

      // LITUAL AI - CONTEXTE D1 COMPLET DU COMPTE & SYSTÈME
      const userLitualContextMatch = path.match(/^\/api\/users\/([^/]+)\/litual-context$/);
      if (userLitualContextMatch) {
        const uid = decodeURIComponent(userLitualContextMatch[1]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (!isAdminUser && await isLitualBlockedForUser(env, uid)) {
          return corsJson({ error: "L'accès à Litual AI est bloqué sur ce compte." }, 403);
        }
        if (method === "GET") return await getUserLitualFullContext(env, uid);
      }

      // LITUAL AI
      const userLitualListMatch = path.match(/^\/api\/users\/([^/]+)\/litual-conversations$/);
      if (userLitualListMatch) {
        const uid = decodeURIComponent(userLitualListMatch[1]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (!isAdminUser && await isLitualBlockedForUser(env, uid)) {
          return corsJson({ error: "L'accès à Litual AI est bloqué sur ce compte." }, 403);
        }
        if (method === "GET") return await listUserLitualConversations(env, uid);
        if (method === "POST") return await createUserLitualConversation(env, uid, await readRequestJson(request));
      }

      const userLitualItemMatch = path.match(/^\/api\/users\/([^/]+)\/litual-conversations\/([0-9]+)$/);
      if (userLitualItemMatch) {
        const uid = decodeURIComponent(userLitualItemMatch[1]);
        const conversationId = userLitualItemMatch[2];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (!isAdminUser && await isLitualBlockedForUser(env, uid)) {
          return corsJson({ error: "L'accès à Litual AI est bloqué sur ce compte." }, 403);
        }
        if (method === "GET") return await getUserLitualConversation(env, uid, conversationId);
        if (method === "PATCH" || method === "PUT") return await renameUserLitualConversation(env, uid, conversationId, await readRequestJson(request));
        if (method === "DELETE") return await deleteUserLitualConversation(env, uid, conversationId);
      }

      const userLitualMessagesMatch = path.match(/^\/api\/users\/([^/]+)\/litual-conversations\/([0-9]+)\/messages$/);
      if (userLitualMessagesMatch) {
        const uid = decodeURIComponent(userLitualMessagesMatch[1]);
        const conversationId = userLitualMessagesMatch[2];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (!isAdminUser && await isLitualBlockedForUser(env, uid)) {
          return corsJson({ error: "L'accès à Litual AI est bloqué sur ce compte." }, 403);
        }
        if (method === "POST") return await addUserLitualMessage(env, uid, conversationId, await readRequestJson(request));
      }

      if (method === "GET" && path === "/api/users") {
        return await listUsers(env, userId, isAdminUser);
      }

      if (method === "POST" && path === "/api/feats") {
        return await createFeat(env, userId, request);
      }

      const userMatch = path.match(/^\/api\/users\/([^/]+)$/);
      if (userMatch) {
        const uid = decodeURIComponent(userMatch[1]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) {
          return corsJson({ error: "Accès non autorisé" }, 403);
        }
        if (method === "GET") return await getUser(env, uid);
        if (method === "PUT") return await upsertUser(env, uid, request, isAdminUser);
        if (method === "PATCH") return await patchUser(env, uid, request, isAdminUser, isSelf);
      }

      const userFinanceItemMatch = path.match(/^\/api\/users\/([^/]+)\/finances\/([^/]+)$/);
      if (userFinanceItemMatch) {
        const uid = decodeURIComponent(userFinanceItemMatch[1]);
        const financeId = decodeURIComponent(userFinanceItemMatch[2]);
        if (!isAdminUser && uid !== userId) return corsJson({ error: "Accès non autorisé" }, 403);
        if (method === "PATCH" || method === "PUT") return await patchUserFinance(env, uid, financeId, request, isAdminUser);
        if (method === "DELETE") return await deleteUserFinance(env, uid, financeId, isAdminUser);
      }

      const userTracksMatch = path.match(/^\/api\/users\/([^/]+)\/tracks$/);
      if (userTracksMatch) {
        const uid = decodeURIComponent(userTracksMatch[1]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (method === "GET") return await getUserTracks(env, uid);
        if (method === "POST") return await createOrUpdateUserTrack(env, uid, request);
      }

      const userTrackMatch = path.match(/^\/api\/users\/([^/]+)\/tracks\/(.+)$/);
      if (userTrackMatch) {
        const uid = decodeURIComponent(userTrackMatch[1]);
        const trackId = decodeURIComponent(userTrackMatch[2]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (method === "DELETE") return await deleteUserTrack(env, uid, trackId);
      }

      const userPlaysMatch = path.match(/^\/api\/users\/([^/]+)\/plays$/);
      if (userPlaysMatch) {
        const uid = decodeURIComponent(userPlaysMatch[1]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (method === "GET") return await getUserPlays(env, uid);
        if (method === "POST") return await recordUserPlay(env, uid, request);
      }

      const userArtistYoutubeMatch = path.match(/^\/api\/users\/([^/]+)\/artists\/([^/]+)\/youtube$/);
      if (userArtistYoutubeMatch) {
        const uid = decodeURIComponent(userArtistYoutubeMatch[1]);
        const artistId = decodeURIComponent(userArtistYoutubeMatch[2]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (method === "DELETE") return await disconnectArtistYoutube(env, uid, artistId, isAdminUser);
      }

      const userArtistYoutubeVideosMatch = path.match(/^\/api\/users\/([^/]+)\/artists\/([^/]+)\/youtube\/videos$/);
      if (userArtistYoutubeVideosMatch) {
        const uid = decodeURIComponent(userArtistYoutubeVideosMatch[1]);
        const artistId = decodeURIComponent(userArtistYoutubeVideosMatch[2]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (method === "GET") return await getArtistYoutubeVideos(env, uid, artistId, isAdminUser);
      }

      const userArtistYoutubeSessionMatch = path.match(/^\/api\/users\/([^/]+)\/artists\/([^/]+)\/youtube\/upload-session$/);
      if (userArtistYoutubeSessionMatch) {
        const uid = decodeURIComponent(userArtistYoutubeSessionMatch[1]);
        const artistId = decodeURIComponent(userArtistYoutubeSessionMatch[2]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (method === "POST") return await createYoutubeUploadSession(request, env, uid, artistId, isAdminUser);
      }

      const userArtistYoutubeUploadMatch = path.match(/^\/api\/users\/([^/]+)\/artists\/([^/]+)\/youtube\/upload$/);
      if (userArtistYoutubeUploadMatch) {
        const uid = decodeURIComponent(userArtistYoutubeUploadMatch[1]);
        const artistId = decodeURIComponent(userArtistYoutubeUploadMatch[2]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (method === "POST") return await uploadArtistYoutubeVideo(request, env, uid, artistId, isAdminUser);
      }

      const userArtistsMatch = path.match(/^\/api\/users\/([^/]+)\/artists$/);
      if (userArtistsMatch) {
        const uid = decodeURIComponent(userArtistsMatch[1]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (method === "GET") return await getUserArtists(env, uid);
        if (method === "POST") return await createArtist(env, uid, request);
      }

      const userArtistEditorMatch = path.match(/^\/api\/users\/([^/]+)\/artists\/([^/]+)\/editor$/);
      if (userArtistEditorMatch) {
        const uid = decodeURIComponent(userArtistEditorMatch[1]);
        const artistId = decodeURIComponent(userArtistEditorMatch[2]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (method === "PUT" || method === "PATCH") return await upsertArtistEditor(env, uid, artistId, request, isAdminUser);
      }

      const userArtistMatch = path.match(/^\/api\/users\/([^/]+)\/artists\/([^/]+)$/);
      if (userArtistMatch) {
        const uid = decodeURIComponent(userArtistMatch[1]);
        const artistId = decodeURIComponent(userArtistMatch[2]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (method === "GET") return await getArtist(env, uid, artistId, isAdminUser);
        if (method === "PATCH" || method === "PUT") return await patchArtist(env, uid, artistId, request, isAdminUser);
        if (method === "DELETE") return await deleteArtist(env, uid, artistId, isAdminUser);
      }

      const userClipsMatch = path.match(/^\/api\/users\/([^/]+)\/clips(?:\/(\d+))?$/);
      if (userClipsMatch) {
        const uid = decodeURIComponent(userClipsMatch[1]);
        const clipId = userClipsMatch[2];
        if (uid !== userId && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (!clipId) {
          if (method === "GET") return await listClips(env, { ownerUid: uid, releaseId: url.searchParams.get("release_id") });
          if (method === "POST") return await createClip(env, userId, uid, request, isAdminUser);
        } else {
          if (method === "GET") return await getClip(env, clipId, { ownerUid: uid });
          if (method === "PATCH" || method === "PUT") return await patchClip(env, userId, uid, clipId, request, isAdminUser);
        }
      }

      const userReleasesMatch = path.match(/^\/api\/users\/([^/]+)\/releases$/);
      if (userReleasesMatch) {
        const uid = decodeURIComponent(userReleasesMatch[1]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (method === "GET") return await getUserReleases(env, uid);
        if (method === "POST") return await createRelease(env, uid, request, ctx, isAdminUser);
      }

      const userReleaseMatch = path.match(/^\/api\/users\/([^/]+)\/releases\/(\d+)$/);
      if (userReleaseMatch) {
        const uid = decodeURIComponent(userReleaseMatch[1]);
        const releaseId = userReleaseMatch[2];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (method === "PATCH" || method === "PUT") return await patchRelease(env, uid, releaseId, request, ctx, isAdminUser);
        if (method === "GET") return await getRelease(env, uid, releaseId, isAdminUser);
        if (method === "DELETE") return await deleteRelease(env, uid, releaseId, isAdminUser);
      }

      const generalReleaseMatch = path.match(/^\/api\/releases\/(\d+)$/);
      if (generalReleaseMatch) {
        const releaseId = generalReleaseMatch[1];
        if (method === "PATCH" || method === "PUT") {
          return await patchRelease(env, userId, releaseId, request, ctx, isAdminUser);
        }
      }

      const userTracklistsMatch = path.match(/^\/api\/users\/([^/]+)\/tracklists$/);
      if (userTracklistsMatch) {
        const uid = decodeURIComponent(userTracklistsMatch[1]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (method === "GET") return await getUserTracklists(env, uid);
        if (method === "POST") return await saveUserTracklists(env, uid, request);
      }

      const userEventsMatch = path.match(/^\/api\/users\/([^/]+)\/events$/);
      if (userEventsMatch) {
        const uid = decodeURIComponent(userEventsMatch[1]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (method === "GET") return await getUserEvents(env, uid);
        if (method === "POST") return await saveUserEvents(env, uid, request);
      }

      const userFreeboardMatch = path.match(/^\/api\/users\/([^/]+)\/freeboard$/);
      if (userFreeboardMatch) {
        const uid = decodeURIComponent(userFreeboardMatch[1]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
        if (method === "GET") return await getUserFreeboard(env, uid);
        if (method === "POST") return await saveUserFreeboard(env, uid, request);
      }

      return corsJson({ error: "Route non trouvée" }, 404);
    } catch (err) {
      console.error("Worker error:", err);
      return corsJson({ error: `Erreur interne: ${err.message}` }, 500);
    }
  }
};

export default withAlerts(worker);


// ============================================================================
// CONSTANTES & HELPERS MÉTIER
// ============================================================================

const LISTE_PLATFORMES = [
  "7Digital", "ACRCloud", "Alibaba", "AliGenie", "Amazon Music", "Anghami", "AGEDI", "Akazoo", "Apple Music", "ITunes",
  "AMI Entertainment", "Audible Magic - Fulfillment360", "Audible Magic - Rights360", "Audiomack", "Ambients App", "AWA", "Boomplay", "Beatsource", "BMAT", "Claro Música",
  "ClickNClear", "Deezer", "Dubset", "DISCO", "Google Play", "Curve", "Gaana", "Gracenote", "FLO", "Hungama",
  "IHeart", "IMI Mobile", "Jaxsta", "JioSaavn", "Discogs", "JOOX", "Kanjian", "KDigital Media", "KKBOX", "LINE Music",
  "Mixcloud", "Medianet", "MoodAgent", "MusicToday", "MELON", "NetEase Cloud Music", "Pandora", "Peloton", "PEX", "Play Network",
  "Pretzel Rocks", "Qobuz", "Qub Musique", "Rebelation", "Rockbot", "Roxi", "Resso", "Rhapsody", "Napster", "Rakuten",
  "Shazam", "Rakuten Music", "Slacker Radio", "Snapchat", "Spinlet", "Soundtrack Your Brand", "Sirius XM", "Soundtrack By Twitch", "Twitch", "Spotify",
  "Tencent", "Tidal", "Styngr", "Tesla Music", "TouchTunes", "Jazzed", "MyMelo", "Fan Label", "Soundhound", "Soundmouse",
  "Kuaishou", "Supernatural", "Grandpad", "Traxsource", "Triller", "TikTok", "Trackdrip", "United Media Agency (UMA)", "Yandex", "VEVO",
  "YouTube Music", "Zvooq", "EMusic", "Beat.no", "Clone Digital", "Music Reports", "Mythical Games", "JPay", "Adaptr", "Pinterest",
  "Samsung Music", "Bandcamp", "VKontakte", "Qishui Music", "Kwai", "Canva", "Musixmatch", "Soda Music"
];

const LISTE_PAYS = [
  "Afghanistan", "Aland Islands", "Albania", "Algeria", "American Samoa", "Andorra", "Angola", "Anguilla", "Antarctica", "Antigua And Barbuda",
  "Argentina", "Armenia", "Aruba", "Australia", "Austria", "Azerbaijan", "Bahamas", "Bahrain", "Bangladesh", "Barbados", "Belarus", "Belgium",
  "Belize", "Benin", "Bermuda", "Bhutan", "Bolivia", "Bosnia And Herzegovina", "Botswana", "Brazil", "Brunei Darussalam", "Bulgaria", "Burkina Faso",
  "Burundi", "Cambodia", "Cameroon", "Canada", "Cape Verde", "Cayman Islands", "Central African Republic", "Chad", "Chile", "China", "Colombia",
  "Comoros", "Congo", "Costa Rica", "Cote D'Ivoire", "Croatia", "Cuba", "Cyprus", "Czech Republic", "Denmark", "Djibouti", "Dominica", "Dominican Republic",
  "Ecuador", "Egypt", "El Salvador", "Equatorial Guinea", "Eritrea", "Estonia", "Ethiopia", "Fiji", "Finland", "France", "French Guiana", "French Polynesia",
  "Gabon", "Gambia", "Georgia", "Germany", "Ghana", "Gibraltar", "Greece", "Greenland", "Grenada", "Guadeloupe", "Guatemala", "Guinea", "Haiti",
  "Holy See (Vatican City State)", "Honduras", "Hong Kong", "Hungary", "Iceland", "India", "Indonesia", "Iran", "Iraq", "Ireland", "Israel", "Italy",
  "Jamaica", "Japan", "Jordan", "Kazakhstan", "Kenya", "Korea", "Kuwait", "Kyrgyzstan", "Latvia", "Lebanon", "Lesotho", "Liberia", "Libya",
  "Liechtenstein", "Lithuania", "Luxembourg", "Macao", "Macedonia", "Madagascar", "Malawi", "Malaysia", "Maldives", "Mali", "Malta", "Martinique",
  "Mauritania", "Mauritius", "Mayotte", "Mexico", "Moldova", "Monaco", "Mongolia", "Montenegro", "Morocco", "Mozambique", "Myanmar", "Namibia",
  "Nepal", "Netherlands", "New Caledonia", "New Zealand", "Nicaragua", "Niger", "Nigeria", "Norway", "Oman", "Pakistan", "Panama", "Papua New Guinea",
  "Paraguay", "Peru", "Philippines", "Poland", "Portugal", "Puerto Rico", "Qatar", "Reunion", "Romania", "Russian Federation", "Rwanda", "Saint Barthelemy",
  "Saint Lucia", "Samoa", "San Marino", "Saudi Arabia", "Senegal", "Serbia", "Seychelles", "Sierra Leone", "Singapore", "Slovakia", "Slovenia",
  "South Africa", "Spain", "Sri Lanka", "Sudan", "Suriname", "Sweden", "Switzerland", "Syrian Arab Republic", "Taiwan", "Tajikistan", "Tanzania",
  "Thailand", "Togo", "Trinidad And Tobago", "Tunisia", "Turkey", "Turkmenistan", "Uganda", "Ukraine", "United Arab Emirates", "United Kingdom",
  "United States", "Uruguay", "Uzbekistan", "Vanuatu", "Venezuela", "Viet Nam", "Yemen", "Zambia", "Zimbabwe"
];

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Requested-With, X-HTTP-Method-Override, Range",
    "Access-Control-Expose-Headers": "Content-Length, Content-Range, Accept-Ranges",
  };
}

function corsResponse(body, status = 200) {
  return new Response(body, { status, headers: corsHeaders() });
}

function corsJson(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders(), "Content-Type": "application/json" },
  });
}

function getBucket(env, type = "file") {
  const isMediaUpload = ["track", "atmos", "inst", "acap", "motion", "cover", "pochette", "lrics", "lyrics", "document", "logo", "storage", "clips"].includes(type);
  if (isMediaUpload) {
    return env.STORAGE || env.BUCKET || env.MEDIA_BUCKET || env.R2 || null;
  }
  return env.BUCKET || env.MEDIA_BUCKET || env.STORAGE || env.R2 || null;
}

function getContentType(ext) {
  const map = {
    wav: "audio/wav",
    mp3: "audio/mpeg",
    flac: "audio/flac",
    m4a: "audio/mp4",
    caf: "audio/x-caf",
    ogg: "audio/ogg",
    aac: "audio/aac",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
    gif: "image/gif",
    svg: "image/svg+xml",
    mp4: "video/mp4",
    mov: "video/quicktime",
    webm: "video/webm",
    lrc: "text/plain; charset=utf-8",
    srt: "text/plain; charset=utf-8",
    txt: "text/plain; charset=utf-8",
    pdf: "application/pdf",
    doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    zip: "application/zip",
    json: "application/json"
  };
  return map[String(ext || "").toLowerCase()] || "application/octet-stream";
}

function sanitizeFilenameExt(filename, fallbackExt = "bin") {
  const raw = String(filename || "").trim();
  const parts = raw.split(".");
  if (parts.length < 2) return fallbackExt;
  const clean = parts.pop().toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10);
  return clean || fallbackExt;
}

function buildHtmlEmail({ firstName, title, message, actionUrl, senderLabel, attachmentUrl, attachmentName, canReply, requireAttach }) {
  const safeFirstName = escapeHtml(firstName);
  const safeTitle = escapeHtml(title);
  const safeMessage = escapeHtml(message);
  const safeActionUrl = escapeHtml(actionUrl);
  const fullAttachmentUrl = attachmentUrl ? escapeHtml(absoluteMediaUrl(attachmentUrl)) : "";
  const extraBadges = [];

  if (senderLabel) {
    extraBadges.push(`<p style="color: #789048; font-size: 12px; font-weight: 700; margin: 0 0 10px 0;">Expéditeur : ${escapeHtml(senderLabel)}</p>`);
  }
  if (fullAttachmentUrl) {
    extraBadges.push(`
      <div style="margin: 12px 0; padding: 10px 14px; background-color: #f4fce3; border: 1px solid #d8f5a2; border-radius: 14px;">
        <a href="${fullAttachmentUrl}" style="color: #2c3e10; font-weight: 700; font-size: 13px; text-decoration: none;">
          📎 Pièce jointe : ${escapeHtml(attachmentName || "Télécharger le fichier")}
        </a>
      </div>
    `);
  }
  if (canReply) {
    extraBadges.push(`
      <p style="color: #c2416c; font-size: 12px; font-weight: 700; margin: 10px 0 0 0;">
        ↩ Vous pouvez répondre directement à ce message depuis votre portail${requireAttach ? " (pièce jointe requise)" : ""}.
      </p>
    `);
  }

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Morgann Music CP</title>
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
            <td style="padding: 35px 25px; text-align: center;">
              <div style="margin-bottom: 20px;">
                <img src="https://mm-cp.uk/assets/img/icons/sombre.png" alt="Logo MMCP" width="90" height="auto" style="display: block; margin: 0 auto; border: 0; width: 90px; outline: none; text-decoration: none;">
              </div>
              <h1 style="color: #2c3e10; font-size: 22px; font-weight: 800; margin: 0 0 8px 0; font-family: sans-serif;">Bonjour ${safeFirstName} !</h1>
              <h2 style="color: #556b2f; font-size: 15px; margin: 0 0 25px 0; font-weight: 400; line-height: 1.4; font-family: sans-serif;">Vous avez reçu un nouveau message ou une notification sur votre portail.</h2>
              <table border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color: #ffffff; border-radius: 24px; border: 1px solid #e0f0c0; text-align: left; margin-bottom: 20px;">
                <tr>
                  <td style="padding: 22px;">
                    ${extraBadges.join("")}
                    <h3 style="color: #FC8FB0; font-size: 18px; margin: 0 0 10px 0; font-weight: 800; font-family: sans-serif;">${safeTitle}</h3>
                    <p style="color: #3e2837; font-size: 14px; margin: 0 0 20px 0; line-height: 1.5; white-space: pre-line; font-family: sans-serif;">${safeMessage}</p>
                    <div style="text-align: center; margin-top: 15px;">
                      <a href="${safeActionUrl}" style="display: inline-block; background-color: #FC8FB0; color: #EAFFC6; text-decoration: none; padding: 12px 28px; border-radius: 50px; font-weight: 700; font-size: 14px; font-family: sans-serif;">${canReply ? "Voir et répondre sur le portail" : "Voir en détail"}</a>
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
              <p style="margin: 0;">Cet e-mail automatique a été envoyé suite à une activité sur votre compte.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildNewsletterWelcomeEmail({ name, unsubUrl }) {
  const safeName = escapeHtml(name);
  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Bienvenue | Newsletter Morgann Music CP</title>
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
              <h1 style="color: #2c3e10; font-size: 24px; font-weight: 800; margin: 0 0 10px 0; text-align: center; font-family: sans-serif;">Bienvenue ${safeName} ! 🎵</h1>
              <p style="color: #556b2f; font-size: 15px; margin: 0 0 25px 0; text-align: center; font-weight: 500; font-family: sans-serif;">Merci de rejoindre la communauté Morgann Music CP.</p>
              <table border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color: #ffffff; border-radius: 24px; border: 1px solid #e0f0c0; margin-bottom: 20px;">
                <tr>
                  <td style="padding: 25px;">
                    <h2 style="color: #FC8FB0; font-size: 17px; margin: 0 0 12px 0; font-weight: 800; font-family: sans-serif;">Que allez-vous recevoir ?</h2>
                    <p style="color: #3e2837; font-size: 14px; margin: 0 0 15px 0; line-height: 1.6; font-family: sans-serif;">
                      Vous recevrez désormais directement dans votre boîte mail :
                    </p>
                    <ul style="color: #3e2837; font-size: 14px; margin: 0 0 20px 0; padding-left: 20px; line-height: 1.6; font-family: sans-serif;">
                      <li style="margin-bottom: 8px;">Les dernières actualités et annonces de sorties du label.</li>
                      <li style="margin-bottom: 8px;">Des conseils exclusifs pour propulser votre carrière artistique.</li>
                      <li>Des avant-premières et des surprises réservées à nos abonnés.</li>
                    </ul>
                    <div style="text-align: center; margin-top: 25px;">
                      <a href="https://mm-cp.uk/" style="display: inline-block; background-color: #FC8FB0; color: #EAFFC6; text-decoration: none; padding: 12px 30px; border-radius: 50px; font-weight: 700; font-size: 14px; font-family: sans-serif;">Visiter notre site</a>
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
              <p style="margin: 0;">Vous recevez cet e-mail suite à votre inscription sur notre site.</p>
              ${unsubUrl ? `<p style="margin: 8px 0 0 0;"><a href="${unsubUrl}" style="color: #789048;">Se désabonner</a></p>` : ""}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildContactEmailShell({ title, bodyHtml, footerText }) {
  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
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
              ${bodyHtml}
            </td>
          </tr>
        </table>
        <table border="0" cellpadding="0" cellspacing="0" width="90%" style="max-width: 580px; margin-top: 20px; text-align: center;">
          <tr>
            <td style="color: #789048; font-size: 12px; line-height: 1.6; padding: 10px; font-family: sans-serif;">
              <p style="margin: 0 0 4px 0;">© Morgann Music CP — Tous droits réservés.</p>
              <p style="margin: 0;">${escapeHtml(footerText)}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildContactConfirmationEmail({ name, subject, message }) {
  const safeName = escapeHtml(name || "");
  const safeSubject = escapeHtml(subject || "");
  const safeMessage = escapeHtml(message || "");
  const bodyHtml = `
              <h1 style="color: #2c3e10; font-size: 24px; font-weight: 800; margin: 0 0 10px 0; text-align: center; font-family: sans-serif;">Message bien reçu ! ✉️</h1>
              <p style="color: #556b2f; font-size: 15px; margin: 0 0 25px 0; text-align: center; font-weight: 500; line-height: 1.5; font-family: sans-serif;">Bonjour ${safeName || "et merci"}, nous avons bien reçu votre message et nous vous répondrons sous peu.</p>
              <table border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color: #ffffff; border-radius: 24px; border: 1px solid #e0f0c0; margin-bottom: 20px;">
                <tr>
                  <td style="padding: 22px;">
                    <h2 style="color: #FC8FB0; font-size: 15px; margin: 0 0 10px 0; font-weight: 800; font-family: sans-serif;">Récapitulatif de votre message</h2>
                    <p style="color: #3e2837; font-size: 13px; margin: 0 0 6px 0; font-family: sans-serif;"><strong>Objet :</strong> ${safeSubject}</p>
                    <p style="color: #3e2837; font-size: 14px; margin: 10px 0 0 0; line-height: 1.5; white-space: pre-line; font-family: sans-serif;">${safeMessage}</p>
                  </td>
                </tr>
              </table>
              <p style="color: #556b2f; font-size: 13px; margin: 0 0 20px 0; text-align: center; line-height: 1.5; font-family: sans-serif;">Inutile de renvoyer votre message : notre équipe l'a bien en main.</p>
              <div style="text-align: center; margin-top: 10px;">
                <a href="https://mm-cp.uk/" style="display: inline-block; background-color: #FC8FB0; color: #EAFFC6; text-decoration: none; padding: 12px 30px; border-radius: 50px; font-weight: 700; font-size: 14px; font-family: sans-serif;">Retour au site</a>
              </div>`;
  return buildContactEmailShell({
    title: "Message bien reçu | Morgann Music CP",
    bodyHtml,
    footerText: "Cet e-mail automatique a été envoyé suite à votre message sur notre site."
  });
}

function buildContactAdminEmail({ name, email, subject, message, messageId }) {
  const safeName = escapeHtml(name || "Visiteur");
  const safeEmail = escapeHtml(email || "non renseigné");
  const safeSubject = escapeHtml(subject || "");
  const safeMessage = escapeHtml(message || "");
  const bodyHtml = `
              <h1 style="color: #2c3e10; font-size: 22px; font-weight: 800; margin: 0 0 8px 0; text-align: center; font-family: sans-serif;">Nouveau message de l'accueil 📬</h1>
              <p style="color: #556b2f; font-size: 15px; margin: 0 0 25px 0; text-align: center; line-height: 1.4; font-family: sans-serif;">Un visiteur vient d'envoyer un message via le formulaire de la page d'accueil.</p>
              <table border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color: #ffffff; border-radius: 24px; border: 1px solid #e0f0c0; margin-bottom: 20px;">
                <tr>
                  <td style="padding: 22px;">
                    <p style="color: #3e2837; font-size: 13px; margin: 0 0 6px 0; font-family: sans-serif;"><strong>De :</strong> ${safeName}</p>
                    <p style="color: #3e2837; font-size: 13px; margin: 0 0 6px 0; font-family: sans-serif;"><strong>E-mail :</strong> ${safeEmail}</p>
                    <p style="color: #3e2837; font-size: 13px; margin: 0 0 12px 0; font-family: sans-serif;"><strong>Objet :</strong> ${safeSubject}</p>
                    <p style="color: #3e2837; font-size: 14px; margin: 0; line-height: 1.5; white-space: pre-line; font-family: sans-serif;">${safeMessage}</p>
                  </td>
                </tr>
              </table>
              <div style="text-align: center; margin-top: 10px;">
                <a href="https://mm-cp.uk/portail/admin/messages.html${messageId ? `?id=${encodeURIComponent(messageId)}` : ""}" style="display: inline-block; background-color: #FC8FB0; color: #EAFFC6; text-decoration: none; padding: 12px 28px; border-radius: 50px; font-weight: 700; font-size: 14px; font-family: sans-serif;">Ouvrir les messages</a>
              </div>`;
  return buildContactEmailShell({
    title: "Nouveau message de l'accueil | Morgann Music CP",
    bodyHtml,
    footerText: "Notification automatique réservée à l'équipe d'administration."
  });
}

async function sendContactEmails(env, { id, name, email, subject, message }) {
  const payloads = [];
  const isValidEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  const fromEmail = env.SENDER_EMAIL || "notifications@mm-cp.uk";
  const supportEmail = env.SUPPORT_EMAIL || "support@mm-cp.uk";

  if (email && isValidEmail(email)) {
    payloads.push({
      toEmail: email.toLowerCase(),
      toName: name || email,
      subject: "Nous avons bien reçu votre message — Morgann Music CP",
      htmlContent: buildContactConfirmationEmail({ name, subject, message }),
      senderEmail: fromEmail,
      replyToEmail: supportEmail
    });
  }

  const adminEmails = await getAdminRecipientEmails(env);
  if (adminEmails.length) {
    const adminHtml = buildContactAdminEmail({ name, email, subject, message, messageId: id });
    const adminSubject = `Nouveau message de l'accueil : ${subject}`;
    for (const adminEmail of adminEmails) {
      payloads.push({
        toEmail: adminEmail,
        toName: "Admin MMCP",
        subject: adminSubject,
        htmlContent: adminHtml,
        senderEmail: fromEmail,
        replyToEmail: email && isValidEmail(email) ? email : supportEmail,
        replyToName: email && isValidEmail(email) ? (name || email) : undefined
      });
    }
  }

  if (!payloads.length) return 0;
  return await sendEmailsInBatches(env, payloads, 6);
}

// ============================================================================
// DÉSABONNEMENT NEWSLETTER (lien signé HMAC-SHA256, secret env.UNSUB_SECRET)
// ============================================================================

async function signEmail(email, secret) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(email));
  return btoa(String.fromCharCode(...new Uint8Array(sig)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function buildUnsubscribeUrl(env, email) {
  const clean = String(email || "").trim().toLowerCase();
  const token = await signEmail(clean, env.UNSUB_SECRET);
  return `https://api.worker.mm-cp.uk/api/unsubscribe?email=${encodeURIComponent(clean)}&token=${token}`;
}

// Remplace {{UNSUB_URL}} ; si le HTML n'a pas le mot-clé, ajoute un pied de page
function addUnsubscribeLink(html, unsubUrl) {
  const source = String(html || "");
  if (source.includes("{{UNSUB_URL}}")) {
    return source.replaceAll("{{UNSUB_URL}}", unsubUrl);
  }
  const footer = `<p style="font-size: 12px; color: #888; text-align: center; font-family: sans-serif;">Vous ne voulez plus recevoir la newsletter ? <a href="${unsubUrl}">Se désabonner</a></p>`;
  const end = source.toLowerCase().lastIndexOf("</body>");
  return end === -1 ? source + footer : source.slice(0, end) + footer + source.slice(end);
}

function unsubscribePage(title, bodyHtml, status = 200) {
  return new Response(`<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex">
  <title>${title} | Morgann Music CP</title>
</head>
<body style="margin: 0; padding: 60px 20px; background-color: #EAFFC6; font-family: 'Segoe UI', Arial, sans-serif; text-align: center; color: #2c3e10;">
  <h1 style="font-size: 24px;">${title}</h1>
  ${bodyHtml}
</body>
</html>`, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }
  });
}

// GET : page de confirmation (les antivirus mail ouvrent les liens tout seuls)
// POST : désabonnement réel (bouton de la page ou bouton natif Gmail/Yahoo)
async function handleUnsubscribe(env, request, url) {
  const email = String(url.searchParams.get("email") || "").trim().toLowerCase();
  const token = url.searchParams.get("token") || "";

  if (!email || !token || !env.UNSUB_SECRET) {
    return unsubscribePage("Lien invalide", "<p>Ce lien de désabonnement ne fonctionne pas. Écrivez à support@mm-cp.uk.</p>", 400);
  }
  if (token !== await signEmail(email, env.UNSUB_SECRET)) {
    return unsubscribePage("Lien invalide", "<p>La signature de ce lien est incorrecte.</p>", 403);
  }

  if (request.method !== "POST") {
    return unsubscribePage("Se désabonner de la newsletter", `
  <p>${escapeHtml(email)}</p>
  <form method="POST">
    <button type="submit" style="background-color: #FC8FB0; color: #2c3e10; border: 0; border-radius: 50px; padding: 14px 32px; font-size: 15px; font-weight: 700; cursor: pointer;">Confirmer le désabonnement</button>
  </form>`);
  }

  try {
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET newsletter_enabled = 0 WHERE LOWER(TRIM(email)) = ?").bind(email),
      env.DB.prepare("DELETE FROM newsletter WHERE LOWER(TRIM(email)) = ?").bind(email)
    ]);
  } catch (err) {
    console.error("Erreur désabonnement newsletter:", err);
    return unsubscribePage("Erreur", "<p>Le désabonnement a échoué, réessayez dans un instant.</p>", 500);
  }

  return unsubscribePage("C'est fait !", "<p>Vous êtes désabonné de la newsletter Morgann Music CP.</p>");
}

async function sendBrevoEmail(env, { toEmail, toName, subject, htmlContent, senderEmail, senderName, replyToEmail, replyToName, unsubUrl }) {
  if (!env.BREVO_API_KEY) {
    console.error("Clé BREVO_API_KEY non disponible dans le Worker.");
    return false;
  }

  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      signal: AbortSignal.timeout(15000),
      method: "POST",
      headers: {
        "accept": "application/json",
        "api-key": env.BREVO_API_KEY,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        sender: {
          name: senderName || env.SENDER_NAME || "Morgann Music CP",
          email: senderEmail || env.SENDER_EMAIL || "notifications@mm-cp.uk"
        },
        replyTo: {
          email: replyToEmail || "support@mm-cp.uk",
          name: replyToName || (!replyToEmail || replyToEmail === "support@mm-cp.uk" ? "Support Morgann Music CP" : "Morgann Music CP")
        },
        to: [{ email: toEmail, name: toName || toEmail }],
        subject: subject,
        htmlContent: htmlContent,
        ...(unsubUrl ? {
          headers: {
            "List-Unsubscribe": `<${unsubUrl}>`,
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click"
          }
        } : {}),
        trackingSettings: {
          clickTracking: false
        }
      })
    });

    if (!res.ok) {
      const errBody = await res.text();
      console.error(`Erreur HTTP Brevo (${res.status}):`, errBody);
      return false;
    }

    return true;
  } catch (err) {
    console.error("Erreur d'exécution de la requête Brevo :", err);
    return false;
  }
}

async function sendEmailsInBatches(env, payloads, batchSize = 8) {
  let successCount = 0;
  for (let i = 0; i < payloads.length; i += batchSize) {
    const chunk = payloads.slice(i, i + batchSize);
    const results = await Promise.all(chunk.map(item => sendBrevoEmail(env, item)));
    for (const ok of results) {
      if (ok) successCount++;
    }
  }
  return successCount;
}

function scheduleBackgroundTask(ctx, promise) {
  if (ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil(promise.catch(err => console.error("Background task error:", err)));
    return true;
  }
  return false;
}

async function handlePublicNewsletterSubscribe(env, request, ctx) {
  try {
    const data = await readRequestJson(request);
    const name = String(data.name || "").trim();
    const email = String(data.email || "").trim().toLowerCase();

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return corsJson({ error: "Adresse e-mail invalide" }, 400);
    }

    const now = new Date().toISOString();

    try {
      await env.DB.prepare(`
        INSERT INTO newsletter (email, name, created_at)
        VALUES (?, ?, ?)
        ON CONFLICT(email) DO UPDATE SET name = COALESCE(?, name)
      `).bind(email, name || "Abonné", now, name || null).run();
    } catch (dbErr) {
      console.error("Erreur insertion table newsletter:", dbErr);
    }

    const unsubUrl = env.UNSUB_SECRET ? await buildUnsubscribeUrl(env, email) : null;
    const htmlContent = buildNewsletterWelcomeEmail({ name: name || "cher abonné", unsubUrl });
    const subject = "Bienvenue dans la newsletter de Morgann Music CP ! 🎵";

    const emailPromise = sendBrevoEmail(env, {
      toEmail: email,
      toName: name || email,
      subject,
      htmlContent,
      unsubUrl
    });

    if (!scheduleBackgroundTask(ctx, emailPromise)) {
      await emailPromise;
    }

    return corsJson({ success: true, message: "Inscription réussie et e-mail de bienvenue envoyé." }, 201);
  } catch (err) {
    console.error("Erreur handlePublicNewsletterSubscribe:", err);
    return corsJson({ error: `Erreur interne: ${err.message}` }, 500);
  }
}

async function handleSendTransactionalEmail(env, request) {
  try {
    let data = {};
    try {
      const rawText = await request.text();
      if (rawText) {
        data = JSON.parse(rawText);
      }
    } catch (jsonErr) {
      return corsJson({ success: false, error: `JSON invalide: ${jsonErr.message}` }, 400);
    }

    const toEmail = String(data.toEmail || data.email || "").trim().toLowerCase();
    const subject = String(data.subject || "").trim();
    const htmlContent = data.htmlContent || data.html || "";
    const senderEmail = data.senderEmail || env.SENDER_EMAIL || "notifications@mm-cp.uk";
    const replyToEmail = data.replyToEmail || "support@mm-cp.uk";
    const senderName = String(data.senderName || "").trim();
    const replyToName = String(data.replyToName || "").trim();

    if (!toEmail || !subject || !htmlContent) {
      return corsJson({ success: false, error: "toEmail, subject ou htmlContent manquants" }, 400);
    }

    const unsubUrl = env.UNSUB_SECRET && htmlContent.includes("{{UNSUB_URL}}")
      ? await buildUnsubscribeUrl(env, toEmail)
      : null;

    const sent = await sendBrevoEmail(env, {
      toEmail,
      toName: toEmail,
      subject,
      htmlContent: unsubUrl ? addUnsubscribeLink(htmlContent, unsubUrl) : htmlContent,
      unsubUrl,
      senderEmail,
      senderName,
      replyToEmail,
      replyToName
    });

    if (!sent) {
      return corsJson({ success: false, error: "Échec de l'envoi Brevo, vérifie la configuration de l'email" }, 500);
    }

    return corsJson({ success: true, message: "E-mail transactionnel envoyé." }, 200);
  } catch (err) {
    console.error("Erreur handleSendTransactionalEmail:", err);
    return corsJson({ success: false, error: err.message }, 500);
  }
}

async function handleAdminSendEmail(env, request, ctx) {
  try {
    const data = await readRequestJson(request);
    const type = data.type;
    const subject = String(data.subject || "").trim();
    const senderEmail = data.senderEmail || "notifications@mm-cp.uk";
    const replyToEmail = data.replyToEmail || "support@mm-cp.uk";
    const senderName = String(data.senderName || "").trim();
    const replyToName = String(data.replyToName || "").trim();
    const htmlContent = data.htmlContent;
    const recipients = data.recipients;

    if (!subject || !htmlContent) {
      return corsJson({ error: "Sujet ou contenu manquant" }, 400);
    }

    let targetEmails = [];

    if (type === "transactional") {
      if (Array.isArray(recipients)) {
        targetEmails = recipients;
      } else if (recipients === "all" || recipients === "all_users") {
        const { results } = await env.DB.prepare("SELECT email FROM users WHERE email IS NOT NULL AND email != ''").all();
        targetEmails = (results || []).map(u => u.email);
      } else if (typeof recipients === "string" && recipients.includes("@")) {
        targetEmails = [recipients];
      }
    } else if (type === "newsletter") {
      const { results: userRows } = await env.DB.prepare(
        "SELECT email FROM users WHERE newsletter_enabled = 1 AND email IS NOT NULL AND email != ''"
      ).all();

      const { results: subRows } = await env.DB.prepare(
        "SELECT email FROM newsletter WHERE email IS NOT NULL AND email != ''"
      ).all();

      const combined = new Set([
        ...(userRows || []).map(r => r.email),
        ...(subRows || []).map(r => r.email)
      ]);
      targetEmails = Array.from(combined);
    }

    const cleanedEmails = Array.from(new Set(
      targetEmails.map(e => String(e || "").trim().toLowerCase()).filter(e => e && e.includes("@"))
    ));

    if (cleanedEmails.length === 0) {
      return corsJson({ error: "Aucun destinataire valide trouvé pour cet envoi." }, 400);
    }

    const needsUnsub = type === "newsletter" || htmlContent.includes("{{UNSUB_URL}}");
    if (needsUnsub && !env.UNSUB_SECRET) {
      return corsJson({ error: "Secret UNSUB_SECRET manquant sur le Worker : envoi annulé." }, 500);
    }

    const payloads = await Promise.all(cleanedEmails.map(async email => {
      const unsubUrl = needsUnsub ? await buildUnsubscribeUrl(env, email) : null;
      return {
        toEmail: email,
        toName: email,
        subject,
        htmlContent: unsubUrl ? addUnsubscribeLink(htmlContent, unsubUrl) : htmlContent,
        senderEmail,
        senderName,
        replyToEmail,
        replyToName,
        unsubUrl
      };
    }));

    if (payloads.length > 5 && ctx && typeof ctx.waitUntil === "function") {
      scheduleBackgroundTask(ctx, sendEmailsInBatches(env, payloads, 8));
      return corsJson({ success: true, queuedCount: payloads.length, total: payloads.length });
    }

    const successCount = await sendEmailsInBatches(env, payloads, 8);
    if (successCount === 0) {
      return corsJson({ error: "Brevo a refusé l'envoi : vérifiez l'adresse d'expédition et les logs du Worker." }, 502);
    }
    return corsJson({ success: true, sentCount: successCount, total: payloads.length });
  } catch (err) {
    console.error("Erreur handleAdminSendEmail:", err);
    return corsJson({ error: err.message }, 500);
  }
}

async function handleGetNewsletterRecipients(env) {
  try {
    const { results: userRows } = await env.DB.prepare(
      "SELECT email, first_name, full_name, artist_name FROM users WHERE newsletter_enabled = 1 AND email IS NOT NULL AND email != ''"
    ).all();

    const { results: subRows } = await env.DB.prepare(
      "SELECT email, name FROM newsletter WHERE email IS NOT NULL AND email != ''"
    ).all();

    return corsJson({
      users: userRows || [],
      subscribers: subRows || []
    });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

// ============================================================================
// GESTION ARGENT, GREENLIST, BLACKLIST, NOTIFICATIONS & STOCKAGE
// ============================================================================

function formatArgentRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    userUid: row.user_uid || null,
    type: row.type || "gain",
    montant: Number(row.montant) || 0,
    titre: row.titre || "",
    description: row.description || "",
    date: row.date || "",
    createdAt: row.created_at
  };
}

async function getAllArgent(env, userId, isAdminUser) {
  try {
    const { results } = isAdminUser
      ? await env.DB.prepare("SELECT * FROM argent ORDER BY date DESC, id DESC").all()
      : await env.DB.prepare("SELECT * FROM argent WHERE user_uid = ? ORDER BY date DESC, id DESC").bind(userId).all();
    return corsJson((results || []).map(formatArgentRow));
  } catch (err) {
    console.error("Erreur getAllArgent:", err);
    return corsJson([], 200);
  }
}

async function createArgent(env, userId, request, isAdminUser) {
  try {
    const data = await readRequestJson(request);
    const now = new Date().toISOString();

    const type = data.type === "perte" ? "perte" : "gain";
    const montant = Math.abs(Number(data.montant || 0));
    const titre = String(data.titre || "").trim();
    const description = String(data.description || "").trim();
    const date = String(data.date || now.split("T")[0]).trim();
    const targetUid = isAdminUser && data.userUid ? String(data.userUid).trim() : userId;

    if (!titre || !Number.isFinite(montant) || montant <= 0 || !date) {
      return corsJson({ error: "Type, montant valide, titre et date requis" }, 400);
    }

    const res = await env.DB.prepare(`
      INSERT INTO argent (user_uid, type, montant, titre, description, date, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).bind(targetUid, type, montant, titre, description, date, now).run();

    return corsJson({
      id: res.meta.last_row_id,
      type,
      montant,
      titre,
      description,
      date,
      createdAt: now,
      success: true
    }, 201);
  } catch (err) {
    console.error("Erreur createArgent:", err);
    return corsJson({ error: err.message }, 500);
  }
}

async function patchArgent(env, userId, argentId, request, isAdminUser) {
  try {
    const data = await readRequestJson(request);
    const type = data.type !== undefined ? (data.type === "perte" ? "perte" : "gain") : null;
    const montant = data.montant !== undefined && Number.isFinite(Number(data.montant)) ? Math.abs(Number(data.montant)) : null;
    const titre = data.titre !== undefined ? String(data.titre).trim() : null;
    const description = data.description !== undefined ? String(data.description).trim() : null;
    const date = data.date !== undefined ? String(data.date).trim() : null;

    await env.DB.prepare(`
      UPDATE argent
      SET type = COALESCE(?, type),
          montant = COALESCE(?, montant),
          titre = COALESCE(?, titre),
          description = COALESCE(?, description),
          date = COALESCE(?, date)
      WHERE id = ?
    `).bind(type, montant, titre, description, date, argentId).run();

    return corsJson({ success: true });
  } catch (err) {
    console.error("Erreur patchArgent:", err);
    return corsJson({ error: err.message }, 500);
  }
}

async function deleteArgent(env, userId, argentId, isAdminUser) {
  try {
    await env.DB.prepare("DELETE FROM argent WHERE id = ?").bind(argentId).run();
    return corsJson({ success: true });
  } catch (err) {
    console.error("Erreur deleteArgent:", err);
    return corsJson({ error: err.message }, 500);
  }
}

function formatGreenlistRow(row) {
  if (!row) return null;
  let links = [];
  try {
    links = JSON.parse(row.links || "[]");
    if (!Array.isArray(links)) links = row.links ? [row.links] : [];
  } catch {
    links = row.links ? [row.links] : [];
  }
  return {
    id: row.id,
    userUid: row.user_uid,
    platform: row.platform,
    releaseId: row.release_id,
    releaseTitle: row.release_title,
    links,
    status: row.status || "Demandé",
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

async function getUserGreenlist(env, uid) {
  try {
    const { results } = await env.DB.prepare(
      "SELECT * FROM greenlist WHERE user_uid = ? ORDER BY created_at DESC"
    ).bind(uid).all();

    return corsJson((results || []).map(formatGreenlistRow));
  } catch (err) {
    console.error("[getUserGreenlist] erreur D1 :", err);
    return corsJson([], 200);
  }
}

async function getAllGreenlist(env) {
  try {
    const { results } = await env.DB.prepare("SELECT * FROM greenlist ORDER BY created_at DESC").all();
    return corsJson((results || []).map(formatGreenlistRow));
  } catch (err) {
    console.error("[getAllGreenlist] erreur D1 :", err);
    return corsJson([], 200);
  }
}

async function createUserGreenlist(env, uid, request, ctx) {
  try {
    const data = await readRequestJson(request);
    const now = new Date().toISOString();
    const platform = String(data.platform || "").trim();
    const releaseId = String(data.releaseId || "").trim();
    const releaseTitle = String(data.releaseTitle || "").trim();
    const links = JSON.stringify(Array.isArray(data.links) ? data.links : (data.link ? [data.link] : []));
    const status = String(data.status || "Demandé").trim();

    const res = await env.DB.prepare(`
      INSERT INTO greenlist (user_uid, platform, release_id, release_title, links, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(uid, platform, releaseId, releaseTitle, links, status, now, now).run();

    await sendNotification(
      env,
      ctx,
      uid,
      "Demande GreenList enregistrée",
      `Votre demande GreenList pour "${releaseTitle || platform}" a été enregistrée avec le statut "${status}".`,
      "greenlist",
      "/liste.html"
    );

    return corsJson({ id: res.meta.last_row_id, success: true }, 201);
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function patchUserGreenlist(env, uid, itemId, request, isAdminUser, ctx) {
  try {
    const data = await readRequestJson(request);
    const now = new Date().toISOString();
    const safeStatus = isAdminUser ? (data.status || null) : null;

    await env.DB.prepare(`
      UPDATE greenlist
      SET status = COALESCE(?, status),
          links = COALESCE(?, links),
          platform = COALESCE(?, platform),
          updated_at = ?
      WHERE id = ? AND (user_uid = ? OR ? = 1)
    `).bind(
      safeStatus,
      data.links ? JSON.stringify(data.links) : null,
      data.platform || null,
      now,
      itemId,
      uid,
      isAdminUser ? 1 : 0
    ).run();

    return corsJson({ success: true });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function deleteUserGreenlist(env, uid, itemId, isAdminUser) {
  try {
    await env.DB.prepare(`
      DELETE FROM greenlist WHERE id = ? AND (user_uid = ? OR ? = 1)
    `).bind(itemId, uid, isAdminUser ? 1 : 0).run();
    return corsJson({ success: true });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

function formatBlacklistRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    userUid: row.user_uid,
    platform: row.platform,
    releaseId: row.release_id,
    releaseTitle: row.release_title,
    track: row.track,
    startDate: row.start_date,
    endDate: row.end_date,
    status: row.status || "Demandé",
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

async function getUserBlacklist(env, uid) {
  try {
    const { results } = await env.DB.prepare(
      "SELECT * FROM blacklist WHERE user_uid = ? ORDER BY created_at DESC"
    ).bind(uid).all();

    return corsJson((results || []).map(formatBlacklistRow));
  } catch (err) {
    console.error("[getUserBlacklist] erreur D1 :", err);
    return corsJson([], 200);
  }
}

async function getAllBlacklist(env) {
  try {
    const { results } = await env.DB.prepare("SELECT * FROM blacklist ORDER BY created_at DESC").all();
    return corsJson((results || []).map(formatBlacklistRow));
  } catch (err) {
    console.error("[getAllBlacklist] erreur D1 :", err);
    return corsJson([], 200);
  }
}

async function createUserBlacklist(env, uid, request, ctx) {
  try {
    const data = await readRequestJson(request);
    const now = new Date().toISOString();
    const platform = String(data.platform || "").trim();
    const releaseId = String(data.releaseId || "").trim();
    const releaseTitle = String(data.releaseTitle || "").trim();
    const track = String(data.track || "").trim();
    const startDate = data.startDate || null;
    const endDate = data.endDate || null;
    const status = String(data.status || "Demandé").trim();

    const res = await env.DB.prepare(`
      INSERT INTO blacklist (user_uid, platform, release_id, release_title, track, start_date, end_date, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(uid, platform, releaseId, releaseTitle, track, startDate, endDate, status, now, now).run();

    await sendNotification(
      env,
      ctx,
      uid,
      "Demande BlackList enregistrée",
      `Votre demande BlackList pour "${releaseTitle || platform}" (piste: ${track}) a été enregistrée avec le statut "${status}".`,
      "blacklist",
      "/liste.html"
    );

    return corsJson({ id: res.meta.last_row_id, success: true }, 201);
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function patchUserBlacklist(env, uid, itemId, request, isAdminUser, ctx) {
  try {
    const data = await readRequestJson(request);
    const now = new Date().toISOString();
    const safeStatus = isAdminUser ? (data.status || null) : null;

    await env.DB.prepare(`
      UPDATE blacklist
      SET status = COALESCE(?, status),
          track = COALESCE(?, track),
          start_date = COALESCE(?, start_date),
          end_date = COALESCE(?, end_date),
          updated_at = ?
      WHERE id = ? AND (user_uid = ? OR ? = 1)
    `).bind(
      safeStatus,
      data.track || null,
      data.startDate !== undefined ? data.startDate : null,
      data.endDate !== undefined ? data.endDate : null,
      now,
      itemId,
      uid,
      isAdminUser ? 1 : 0
    ).run();

    return corsJson({ success: true });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function deleteUserBlacklist(env, uid, itemId, isAdminUser) {
  try {
    await env.DB.prepare(`
      DELETE FROM blacklist WHERE id = ? AND (user_uid = ? OR ? = 1)
    `).bind(itemId, uid, isAdminUser ? 1 : 0).run();
    return corsJson({ success: true });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

function isMmcpVerificationStatus(status) {
  const value = String(status || "").trim().toLowerCase();
  return value.includes("verification") && (value.includes("mmcp") || value.includes("mm-cp"));
}

async function getAdminRecipientEmails(env) {
  const adminEmails = new Set();

  try {
    const { results } = await env.DB.prepare(`
      SELECT email
      FROM users
      WHERE role = 'admin' AND email IS NOT NULL AND email != ''
    `).all();

    for (const row of results || []) {
      const email = String(row.email || "").trim();
      if (email && email.includes("@")) adminEmails.add(email.toLowerCase());
    }
  } catch (err) {
    console.error("Erreur getAdminRecipientEmails:", err);
  }

  const configured = String(env.ADMIN_EMAILS || env.ADMIN_EMAIL || "").split(/[;,]/);
  for (const item of configured) {
    const email = String(item || "").trim();
    if (email && email.includes("@")) adminEmails.add(email.toLowerCase());
  }

  const supportEmail = String(env.SUPPORT_EMAIL || "support@mm-cp.uk").trim();
  if (supportEmail && supportEmail.includes("@")) adminEmails.add(supportEmail.toLowerCase());

  return Array.from(adminEmails);
}

async function notifyAdmins(env, ctx, { title, message, type = "system", link = null }) {
  const emails = await getAdminRecipientEmails(env);
  if (!emails.length) return 0;

  const actionUrl = link ? (link.startsWith("http") ? link : `https://mm-cp.uk${link}`) : "https://mm-cp.uk/portail/";
  const htmlContent = buildHtmlEmail({
    firstName: "Admin",
    title,
    message,
    actionUrl
  });

  const payloads = emails.map(email => ({
    toEmail: email,
    toName: "Admin MMCP",
    subject: title,
    htmlContent,
    senderEmail: env.SENDER_EMAIL || "notifications@mm-cp.uk",
    replyToEmail: env.SUPPORT_EMAIL || "support@mm-cp.uk"
  }));

  const taskPromise = sendEmailsInBatches(env, payloads, 6);
  if (!scheduleBackgroundTask(ctx, taskPromise)) {
    await taskPromise;
  }

  return emails.length;
}

async function triggerReleaseStatusNotification(env, ctx, userUid, releaseTitle, releaseId, oldStatus, newStatus) {
  if (!userUid || !newStatus || oldStatus === newStatus) return;

  const notifTitle = `Sortie "${releaseTitle}" : statut mis à jour`;
  const notifMessage = `Votre projet "${releaseTitle}" est passé du statut "${oldStatus || "brouillon"}" au statut : ${newStatus.toUpperCase()}.`;
  const notifLink = `/portail/sortie.html?id=${releaseId}`;

  await sendNotification(env, ctx, userUid, notifTitle, notifMessage, "release", notifLink);

  if (isMmcpVerificationStatus(newStatus)) {
    await notifyAdmins(env, ctx, {
      title: `Nouvelle sortie en vérification MMCP`,
      message: `La sortie "${releaseTitle}" est maintenant en statut "${newStatus}" et nécessite une vérification côté MMCP.`,
      type: "release",
      link: `/portail/admin/sorties.html?release=${releaseId}`
    });
  }
}

let notificationColumnsChecked = false;
async function ensureNotificationColumns(db) {
  if (notificationColumnsChecked || !db) return;
  const notifAlters = [
    "ALTER TABLE notifications ADD COLUMN sender_name TEXT",
    "ALTER TABLE notifications ADD COLUMN attachment_url TEXT",
    "ALTER TABLE notifications ADD COLUMN attachment_name TEXT",
    "ALTER TABLE notifications ADD COLUMN can_reply INTEGER DEFAULT 0",
    "ALTER TABLE notifications ADD COLUMN can_attach INTEGER DEFAULT 0",
    "ALTER TABLE notifications ADD COLUMN require_attach INTEGER DEFAULT 0",
    "ALTER TABLE notifications ADD COLUMN reply_message TEXT",
    "ALTER TABLE notifications ADD COLUMN reply_attachment_url TEXT",
    "ALTER TABLE notifications ADD COLUMN reply_attachment_name TEXT",
    "ALTER TABLE notifications ADD COLUMN replied_at TEXT"
  ];
  for (const sql of notifAlters) {
    try { await db.prepare(sql).run(); } catch (err) { logAlterError(sql, err); }
  }
  notificationColumnsChecked = true;
}

async function sendNotification(env, ctx, uid, title, message, type = "info", link = null, options = {}) {
  try {
    if (!uid) return null;
    await ensureNotificationColumns(env.DB);
    const now = new Date().toISOString();

    const senderName = options.senderName || null;
    const attachmentUrl = options.attachmentUrl || null;
    const attachmentName = options.attachmentName || null;
    const canReply = options.canReply ? 1 : 0;
    const canAttach = options.canAttach ? 1 : 0;
    const requireAttach = options.requireAttach ? 1 : 0;

    const insertRes = await env.DB.prepare(`
      INSERT INTO notifications (
        user_uid, title, message, type, is_read, link,
        sender_name, attachment_url, attachment_name,
        can_reply, can_attach, require_attach, created_at
      )
      VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      uid,
      title || "Notification",
      message || "",
      type,
      link || null,
      senderName,
      attachmentUrl,
      attachmentName,
      canReply,
      canAttach,
      requireAttach,
      now
    ).run();

    const notifId = insertRes.meta?.last_row_id || null;

    const user = await env.DB.prepare(
      "SELECT email, first_name, full_name FROM users WHERE uid = ?"
    ).bind(uid).first();

    if (user && user.email) {
      const firstName = user.first_name || user.full_name || "Artiste";
      const defaultPortalLink = canReply && notifId
        ? `https://mm-cp.uk/portail/notifications.html?reply=${notifId}`
        : "https://mm-cp.uk/portail/notifications.html";

      const actionUrl = link
        ? (link.startsWith("http") ? link : `https://mm-cp.uk${link}`)
        : defaultPortalLink;

      const htmlContent = buildHtmlEmail({
        firstName,
        title,
        message,
        actionUrl,
        senderLabel: senderName,
        attachmentUrl,
        attachmentName,
        canReply: Boolean(canReply),
        requireAttach: Boolean(requireAttach)
      });

      const emailPayload = {
        toEmail: user.email,
        toName: firstName,
        subject: senderName ? `[${senderName}] ${title}` : title,
        htmlContent,
        senderName: senderName || env.SENDER_NAME || "Morgann Music CP"
      };

      const emailPromise = sendBrevoEmail(env, emailPayload);
      if (options.onMail) {
        options.onMail(await emailPromise);
      } else if (!scheduleBackgroundTask(ctx, emailPromise)) {
        await emailPromise;
      }
    }

    return notifId;
  } catch (err) {
    console.error("Erreur d'envoi de notification et d'e-mail:", err);
    return null;
  }
}

function formatNotificationRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    userUid: row.user_uid,
    title: row.title,
    message: row.message,
    type: row.type || "info",
    isRead: Boolean(row.is_read),
    read: Boolean(row.is_read),
    link: row.link || null,
    senderName: row.sender_name || null,
    sender_name: row.sender_name || null,
    attachmentUrl: row.attachment_url || null,
    attachment_url: row.attachment_url || null,
    attachmentName: row.attachment_name || null,
    attachment_name: row.attachment_name || null,
    canReply: Boolean(row.can_reply),
    can_reply: Boolean(row.can_reply),
    canAttach: Boolean(row.can_attach),
    can_attach: Boolean(row.can_attach),
    requireAttach: Boolean(row.require_attach),
    require_attach: Boolean(row.require_attach),
    replyMessage: row.reply_message || null,
    reply_message: row.reply_message || null,
    replyAttachmentUrl: row.reply_attachment_url || null,
    reply_attachment_url: row.reply_attachment_url || null,
    replyAttachmentName: row.reply_attachment_name || null,
    reply_attachment_name: row.reply_attachment_name || null,
    repliedAt: row.replied_at || null,
    replied_at: row.replied_at || null,
    createdAt: row.created_at,
    created_at: row.created_at
  };
}

async function getUserNotifications(env, uid) {
  try {
    await ensureNotificationColumns(env.DB);
    const { results } = await env.DB.prepare(`
      SELECT * FROM notifications 
      WHERE user_uid = ? 
      ORDER BY created_at DESC
    `).bind(uid).all();

    return corsJson((results || []).map(formatNotificationRow));
  } catch (err) {
    console.error("[getUserNotifications] erreur D1 :", err);
    return corsJson([], 200);
  }
}

async function createUserNotification(env, uid, request, ctx) {
  try {
    const data = await readRequestJson(request);
    const title = data.title || data.titre || "Notification";
    const message = data.message || data.body || data.text || "";
    const type = data.type || "info";
    const link = data.link || null;

    const tenSecondsAgo = new Date(Date.now() - 10000).toISOString();
    const existingNotif = await env.DB.prepare(`
      SELECT id FROM notifications
      WHERE user_uid = ? AND title = ? AND created_at >= ?
    `).bind(uid, title, tenSecondsAgo).first();

    if (existingNotif) {
      return corsJson({
        success: true,
        duplicate: true,
        id: existingNotif.id
      }, 200);
    }

    const notifId = await sendNotification(env, ctx, uid, title, message, type, link, {
      senderName: data.senderName || null,
      attachmentUrl: data.attachmentUrl || null,
      attachmentName: data.attachmentName || null,
      canReply: Boolean(data.canReply),
      canAttach: Boolean(data.canAttach),
      requireAttach: Boolean(data.requireAttach)
    });

    return corsJson({ success: true, id: notifId }, 201);
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

// Exécute des requêtes D1 par paquets et renvoie les résultats dans le même ordre
async function runInBatches(db, statements, size = 50) {
  const results = [];
  for (let i = 0; i < statements.length; i += size) {
    results.push(...await db.batch(statements.slice(i, i + size)));
  }
  return results;
}

async function createAdminDirectMessage(env, request, ctx) {
  try {
    const data = await readRequestJson(request);
    const senderName = String(data.senderName || data.sender_name || "Équipe Morgann Music CP").trim();
    const subject = String(data.subject || data.title || "").trim();
    const message = String(data.message || data.body || "").trim();
    const attachmentUrl = data.attachmentUrl || data.attachment_url || null;
    const attachmentName = data.attachmentName || data.attachment_name || null;
    const canReply = Boolean(data.canReply ?? data.can_reply);
    const canAttach = canReply && Boolean(data.canAttach ?? data.can_attach);
    const requireAttach = canAttach && Boolean(data.requireAttach ?? data.require_attach);

    if (!subject || !message) {
      return corsJson({ error: "Objet et message requis" }, 400);
    }

    let rawRecipients = [];
    if (Array.isArray(data.recipients)) {
      rawRecipients = data.recipients;
    } else if (data.userUid || data.user_uid) {
      rawRecipients = [data.userUid || data.user_uid];
    }

    let targetUsers = [];
    if (rawRecipients.includes("ALL")) {
      const { results } = await env.DB.prepare(
        "SELECT uid, email, first_name, full_name FROM users WHERE uid IS NOT NULL AND uid != ''"
      ).all();
      targetUsers = results || [];
    } else {
      const uniqueUids = Array.from(new Set(rawRecipients.map(r => String(r).trim()).filter(Boolean)));
      if (uniqueUids.length) {
        for (let i = 0; i < uniqueUids.length; i += 90) {
          const part = uniqueUids.slice(i, i + 90);
          const placeholders = part.map(() => "?").join(",");
          const { results } = await env.DB.prepare(
            `SELECT uid, email, first_name, full_name FROM users WHERE uid IN (${placeholders})`
          ).bind(...part).all();
          targetUsers.push(...(results || []));
        }
      }
    }

    if (!targetUsers.length) {
      return corsJson({ error: "Aucun destinataire sélectionné" }, 400);
    }

    await ensureNotificationColumns(env.DB);
    const now = new Date().toISOString();
    const emailPayloads = [];
    let firstId = null;

    const insertStmt = env.DB.prepare(`
        INSERT INTO notifications (
          user_uid, title, message, type, is_read, link,
          sender_name, attachment_url, attachment_name,
          can_reply, can_attach, require_attach, created_at
        )
        VALUES (?, ?, ?, 'message', 0, NULL, ?, ?, ?, ?, ?, ?, ?)
      `);
    const insertResults = await runInBatches(env.DB, targetUsers.map((targetUser) => insertStmt.bind(
      targetUser.uid,
      subject,
      message,
      senderName,
      attachmentUrl,
      attachmentName,
      canReply ? 1 : 0,
      canAttach ? 1 : 0,
      requireAttach ? 1 : 0,
      now
    )));

    for (let index = 0; index < targetUsers.length; index++) {
      const targetUser = targetUsers[index];
      const notifId = insertResults[index]?.meta?.last_row_id || null;
      if (firstId === null && notifId !== null) firstId = notifId;

      if (targetUser.email) {
        const firstName = targetUser.first_name || targetUser.full_name || "Artiste";
        const actionUrl = canReply && notifId
          ? `https://mm-cp.uk/portail/notifications.html?reply=${notifId}`
          : "https://mm-cp.uk/portail/notifications.html";

        emailPayloads.push({
          toEmail: targetUser.email,
          toName: firstName,
          subject: `[${senderName}] ${subject}`,
          htmlContent: buildHtmlEmail({
            firstName,
            title: subject,
            message,
            actionUrl,
            senderLabel: senderName,
            attachmentUrl,
            attachmentName,
            canReply,
            requireAttach
          }),
          senderName
        });
      }
    }

    if (emailPayloads.length > 0) {
      const batchPromise = sendEmailsInBatches(env, emailPayloads, 8);
      if (!scheduleBackgroundTask(ctx, batchPromise)) {
        await batchPromise;
      }
    }

    return corsJson({ id: firstId, success: true, sentCount: targetUsers.length, total: targetUsers.length }, 201);
  } catch (err) {
    console.error("Erreur createAdminDirectMessage:", err);
    return corsJson({ error: err.message }, 500);
  }
}

async function getAdminDirectMessages(env) {
  try {
    await ensureNotificationColumns(env.DB);
    const { results } = await env.DB.prepare(`
      SELECT 
        n.*,
        u.email AS user_email,
        u.first_name AS user_first_name,
        u.last_name AS user_last_name,
        u.full_name AS user_full_name,
        u.artist_name AS user_artist_name
      FROM notifications n
      LEFT JOIN users u ON u.uid = n.user_uid
      WHERE n.type = 'message'
      ORDER BY n.created_at DESC
    `).all();

    const formatted = (results || []).map(row => {
      const base = formatNotificationRow(row);
      const displayUser = row.user_artist_name || row.user_full_name || `${row.user_first_name || ""} ${row.user_last_name || ""}`.trim() || row.user_email || row.user_uid;
      return {
        ...base,
        subject: base.title,
        userEmail: row.user_email || null,
        userDisplayName: displayUser,
        recipientName: displayUser,
        recipientEmail: row.user_email || null
      };
    });

    return corsJson(formatted);
  } catch (err) {
    console.error("Erreur getAdminDirectMessages:", err);
    return corsJson([], 200);
  }
}

async function replyToUserNotification(env, uid, notifId, request, ctx) {
  try {
    await ensureNotificationColumns(env.DB);
    const notif = await env.DB.prepare(`
      SELECT * FROM notifications WHERE id = ? AND user_uid = ?
    `).bind(notifId, uid).first();

    if (!notif) {
      return corsJson({ error: "Notification introuvable" }, 404);
    }

    if (!notif.can_reply) {
      return corsJson({ error: "La réponse n'est pas autorisée pour ce message." }, 403);
    }

    if (notif.reply_message || notif.reply_attachment_url) {
      return corsJson({ error: "Vous avez déjà répondu à ce message." }, 400);
    }

    const data = await readRequestJson(request);
    const replyMessage = String(data.replyMessage || data.reply_message || data.message || "").trim();
    const replyAttachmentUrl = notif.can_attach ? (data.replyAttachmentUrl || data.reply_attachment_url || null) : null;
    const replyAttachmentName = notif.can_attach ? (data.replyAttachmentName || data.reply_attachment_name || null) : null;

    if (!replyMessage) {
      return corsJson({ error: "Le message de réponse est vide." }, 400);
    }

    if (notif.require_attach && !replyAttachmentUrl) {
      return corsJson({ error: "Une pièce jointe est obligatoire pour ce message." }, 400);
    }

    const now = new Date().toISOString();

    await env.DB.prepare(`
      UPDATE notifications
      SET reply_message = ?,
          reply_attachment_url = ?,
          reply_attachment_name = ?,
          replied_at = ?,
          is_read = 1
      WHERE id = ? AND user_uid = ?
    `).bind(
      replyMessage,
      replyAttachmentUrl,
      replyAttachmentName,
      now,
      notifId,
      uid
    ).run();

    const user = await env.DB.prepare(
      "SELECT email, first_name, full_name, artist_name FROM users WHERE uid = ?"
    ).bind(uid).first();

    const userLabel = user?.artist_name || user?.full_name || user?.first_name || user?.email || uid;
    const attNote = replyAttachmentUrl ? `\nPièce jointe : ${replyAttachmentName || "Fichier joint"} (${absoluteMediaUrl(replyAttachmentUrl)})` : "";

    await notifyAdmins(env, ctx, {
      title: `Réponse de ${userLabel} – ${notif.title}`,
      message: `${userLabel} a répondu au message "${notif.title}" :\n\n"${replyMessage}"${attNote}`,
      type: "message",
      link: "/portail/admin/envoie.html"
    });

    return corsJson({
      success: true,
      replyMessage,
      replyAttachmentUrl,
      replyAttachmentName,
      repliedAt: now
    });
  } catch (err) {
    console.error("Erreur replyToUserNotification:", err);
    return corsJson({ error: err.message }, 500);
  }
}

async function patchUserNotification(env, uid, notifId, request) {
  try {
    const data = await readRequestJson(request);
    const isRead = data.isRead !== undefined ? (data.isRead ? 1 : 0) : (data.read !== undefined ? (data.read ? 1 : 0) : null);

    await env.DB.prepare(`
      UPDATE notifications 
      SET is_read = COALESCE(?, is_read),
          title = COALESCE(?, title),
          message = COALESCE(?, message)
      WHERE id = ? AND user_uid = ?
    `).bind(
      isRead,
      data.title !== undefined ? data.title : null,
      data.message !== undefined ? data.message : null,
      notifId,
      uid
    ).run();

    return corsJson({ success: true });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function markAllNotificationsRead(env, uid) {
  try {
    await env.DB.prepare(`
      UPDATE notifications SET is_read = 1 WHERE user_uid = ?
    `).bind(uid).run();
    return corsJson({ success: true });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function deleteUserNotification(env, uid, notifId) {
  try {
    await env.DB.prepare(`
      DELETE FROM notifications WHERE id = ? AND user_uid = ?
    `).bind(notifId, uid).run();
    return corsJson({ success: true });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function broadcastNotification(env, request, isAdminUser, ctx) {
  if (!isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
  try {
    const data = await readRequestJson(request);
    const title = data.title || "Information";
    const message = data.message || "";
    const type = data.type || "system";
    const link = data.link || null;

    const { results } = await env.DB.prepare(
      "SELECT uid, email, first_name, full_name FROM users WHERE role != 'admin' AND uid IS NOT NULL AND uid != ''"
    ).all();

    const usersList = results || [];
    if (usersList.length > 0) {
      await ensureNotificationColumns(env.DB);
      const now = new Date().toISOString();
      const actionUrl = link ? (link.startsWith("http") ? link : `https://mm-cp.uk${link}`) : "https://mm-cp.uk/portail/notifications.html";
      const emailPayloads = [];

      const insertStmt = env.DB.prepare(`
        INSERT INTO notifications (user_uid, title, message, type, is_read, link, created_at)
        VALUES (?, ?, ?, ?, 0, ?, ?)
      `);
      await runInBatches(env.DB, usersList.map(u => insertStmt.bind(u.uid, title, message, type, link || null, now)));

      for (const u of usersList) {
        if (u.email) {
          const firstName = u.first_name || u.full_name || "Artiste";
          emailPayloads.push({
            toEmail: u.email,
            toName: firstName,
            subject: title,
            htmlContent: buildHtmlEmail({ firstName, title, message, actionUrl })
          });
        }
      }

      if (emailPayloads.length > 0) {
        const broadcastPromise = sendEmailsInBatches(env, emailPayloads, 8);
        if (!scheduleBackgroundTask(ctx, broadcastPromise)) {
          await broadcastPromise;
        }
      }
    }

    await notifyAdmins(env, ctx, { title, message, type, link });

    return corsJson({ success: true, count: usersList.length });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

// ============================================================================
// FONCTIONS DE GESTION STOCKAGE & FINDER (ADMIN)
// ============================================================================

async function listStorageFolders(env) {
  try {
    const { results } = await env.DB.prepare("SELECT *, 'folder' AS type FROM storage_folders ORDER BY created_at ASC").all();
    return corsJson(results || []);
  } catch (err) {
    console.error("[listStorageFolders] erreur D1 :", err);
    return corsJson([], 200);
  }
}

async function listAdminStorage(env) {
  try {
    const [foldersResult, filesResult] = await Promise.all([
      env.DB.prepare("SELECT *, 'folder' AS type FROM storage_folders ORDER BY created_at ASC").all(),
      env.DB.prepare("SELECT *, 'file' AS type FROM storage_files ORDER BY created_at DESC").all()
    ]);

    const folders = (foldersResult.results || []).map(folder => ({
      ...folder,
      type: "folder",
      source: "storage_folders",
      path: folder.path || "",
      color: folder.color || "#3b82f6",
      url: null,
      file_url: null
    }));

    const signedFiles = await signRows(env, filesResult.results, ["storage/"]);
    const files = signedFiles.map(file => ({
      ...file,
      type: "file",
      source: "storage_files",
      folder_path: file.folder_path || "",
      path: file.folder_path || "",
      url: file.file_url || null,
      file_url: file.file_url || null
    }));

    return corsJson([...folders, ...files]);
  } catch (err) {
    console.error("[listAdminStorage] erreur D1 :", err);
    return corsJson([], 200);
  }
}

async function createStorageFolder(env, request) {
  try {
    const data = await readRequestJson(request);
    const name = String(data.name || "").trim();
    const color = String(data.color || "#3b82f6").trim();
    const path = String(data.path || "").trim();
    const now = new Date().toISOString();

    if (!name) return corsJson({ error: "Nom de dossier requis" }, 400);

    const res = await env.DB.prepare(`
      INSERT INTO storage_folders (name, color, path, created_at)
      VALUES (?, ?, ?, ?)
    `).bind(name, color, path, now).run();

    return corsJson({ id: res.meta.last_row_id, name, color, path, success: true, type: "folder" }, 201);
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function updateStorageFolder(env, folderId, request) {
  try {
    const data = await readRequestJson(request);
    const name = data.name !== undefined ? String(data.name).trim() : null;
    const color = data.color !== undefined ? String(data.color).trim() : null;

    await env.DB.prepare(`
      UPDATE storage_folders 
      SET name = COALESCE(?, name),
          color = COALESCE(?, color)
      WHERE id = ?
    `).bind(name, color, folderId).run();

    return corsJson({ success: true, type: "folder" });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function deleteStorageFolder(env, folderId) {
  try {
    await env.DB.prepare("DELETE FROM storage_folders WHERE id = ?").bind(folderId).run();
    return corsJson({ success: true });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function updateStorageFile(env, fileId, request) {
  try {
    const data = await readRequestJson(request);
    const name = data.name !== undefined ? String(data.name).trim() : null;
    const folderPath = data.path !== undefined ? String(data.path).trim() : null;

    await env.DB.prepare(`
      UPDATE storage_files
      SET name = COALESCE(?, name),
          folder_path = COALESCE(?, folder_path)
      WHERE id = ?
    `).bind(name, folderPath, fileId).run();

    return corsJson({ success: true, type: "file" });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function updateStorageItem(env, itemId, request) {
  const folder = await env.DB.prepare("SELECT id FROM storage_folders WHERE id = ?").bind(itemId).first();
  if (folder) return await updateStorageFolder(env, itemId, request);

  const file = await env.DB.prepare("SELECT id FROM storage_files WHERE id = ?").bind(itemId).first();
  if (file) return await updateStorageFile(env, itemId, request);

  return corsJson({ error: "Élément introuvable" }, 404);
}

async function deleteStorageFile(env, fileId) {
  try {
    const file = await env.DB.prepare("SELECT file_url FROM storage_files WHERE id = ?").bind(fileId).first();
    await env.DB.prepare("DELETE FROM storage_files WHERE id = ?").bind(fileId).run();
    if (file?.file_url) {
      const marker = "/api/files/";
      const idx = file.file_url.indexOf(marker);
      if (idx !== -1) {
        const key = decodeURIComponent(file.file_url.slice(idx + marker.length));
        const bucket = getBucket(env, "storage");
        if (bucket && key.startsWith("storage/")) {
          await bucket.delete(key).catch(() => { });
        }
      }
    }
    return corsJson({ success: true });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function deleteStorageItem(env, itemId) {
  const folder = await env.DB.prepare("SELECT id FROM storage_folders WHERE id = ?").bind(itemId).first();
  if (folder) return await deleteStorageFolder(env, itemId);

  const file = await env.DB.prepare("SELECT id FROM storage_files WHERE id = ?").bind(itemId).first();
  if (file) return await deleteStorageFile(env, itemId);

  return corsJson({ error: "Élément introuvable" }, 404);
}

async function listStorageFiles(env, url) {
  try {
    const { results } = await env.DB.prepare("SELECT *, 'file' AS type FROM storage_files ORDER BY created_at DESC").all();
    return corsJson(await signRows(env, results, ["storage/"]));
  } catch (err) {
    console.error("[listStorageFiles] erreur D1 :", err);
    return corsJson([], 200);
  }
}

async function uploadStorageFile(env, request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const folderPath = String(formData.get("folderPath") || "").trim();

    if (!file || typeof file === "string") return corsJson({ error: "Aucun fichier fourni" }, 400);

    const filename = file.name || "fichier";
    const ext = sanitizeFilenameExt(filename, "bin");
    const key = `storage/${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${ext}`;
    const sizeBytes = file.size || 0;
    const sizeMo = sizeBytes > 1024 * 1024
      ? (sizeBytes / (1024 * 1024)).toFixed(1) + " Mo"
      : (sizeBytes / 1024).toFixed(0) + " Ko";

    const bucket = getBucket(env, "storage");
    if (bucket) {
      await bucket.put(key, file.stream(), {
        httpMetadata: { contentType: file.type || getContentType(ext) },
      });
    } else {
      return corsJson({ error: "Stockage R2 non configuré" }, 500);
    }

    const fileUrl = `/api/files/${encodeURIComponent(key)}`;
    const now = new Date().toISOString();
    const formattedDate = new Date().toLocaleDateString("fr-FR");

    const res = await env.DB.prepare(`
      INSERT INTO storage_files (name, ext, size, file_url, folder_path, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).bind(filename, ext, sizeMo, fileUrl, folderPath, now).run();

    return corsJson({
      id: res.meta.last_row_id,
      name: filename,
      type: "file",
      ext,
      size: sizeMo,
      url: await signFileUrl(env, fileUrl, ["storage/"]),
      path: folderPath ? folderPath.split("/") : [],
      date: formattedDate,
      success: true
    }, 201);
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

// ============================================================================
// DOCUMENTS, DRIVE, OUTILS, PREMIÈRE, SUPPORT, RETRAITS & FINANCES
// ============================================================================

async function deleteUserDocument(env, uid, docId) {
  try {
    const doc = await env.DB.prepare("SELECT * FROM user_documents WHERE id = ? AND user_uid = ?")
      .bind(docId, uid)
      .first();

    if (!doc) {
      return corsJson({ error: "Document non trouvé" }, 404);
    }

    await env.DB.prepare("DELETE FROM user_documents WHERE id = ?").bind(docId).run();

    return corsJson({ success: true, message: "Document supprimé avec succès" });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function userHasDriveAccess(env, uid) {
  if (!uid) return false;
  const row = await env.DB.prepare("SELECT role, plan_name FROM users WHERE uid = ?").bind(uid).first();
  if (!row) return false;

  if (row.role === "admin") return true;

  const normalizedPlan = String(row.plan_name || "").trim().toLowerCase();
  return ["pro", "future legende", "future légende", "future-legende"].includes(normalizedPlan);
}

async function getUserDocuments(env, uid) {
  try {
    const { results } = await env.DB.prepare(
      "SELECT * FROM user_documents WHERE user_uid = ? ORDER BY created_at DESC"
    ).bind(uid).all();
    return corsJson(await signRows(env, results, ["document/"]));
  } catch (err) {
    console.error("[getUserDocuments] erreur D1 :", err);
    return corsJson([], 200);
  }
}

function normalizeDrivePath(value) {
  if (Array.isArray(value)) value = value.join("/");
  return String(value || "").split("/").map(part => part.trim()).filter(Boolean).join("/");
}

function joinDrivePath(base, name) {
  return base ? `${base}/${name}` : name;
}

function formatDriveSize(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + " Mo";
  if (n >= 1024) return Math.round(n / 1024) + " Ko";
  return n + " o";
}

function getDriveFileExt(filename) {
  const name = String(filename || "");
  if (!name.includes(".")) return "";
  return name.split(".").pop().toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10);
}

function driveKeyFromUrl(fileUrl, uid) {
  const raw = String(fileUrl || "");
  const marker = "/api/files/";
  const i = raw.indexOf(marker);
  if (i === -1) return null;
  let key = raw.slice(i + marker.length).split(/[?#]/)[0];
  try { key = decodeURIComponent(key); } catch { }
  return key.startsWith(`drive/${uid}/`) ? key : null;
}

async function deleteDriveR2Keys(env, keys) {
  const bucket = getBucket(env, "storage");
  if (!bucket) return;
  for (const key of keys.filter(Boolean)) {
    try { await bucket.delete(key); } catch (e) { console.error("Drive R2 delete:", key, e); }
  }
}

async function driveFolderExists(env, uid, fullPath) {
  if (!fullPath) return true;
  const parts = fullPath.split("/");
  const name = parts.pop();
  const parent = parts.join("/");
  const row = await env.DB.prepare(
    "SELECT id FROM user_drive_folders WHERE user_uid = ? AND name = ? AND COALESCE(path, '') = ?"
  ).bind(uid, name, parent).first();
  return !!row;
}

async function listUserDrive(env, uid) {
  try {
    const [foldersResult, filesResult] = await Promise.all([
      env.DB.prepare("SELECT * FROM user_drive_folders WHERE user_uid = ? ORDER BY created_at ASC").bind(uid).all(),
      env.DB.prepare("SELECT * FROM user_drive_files WHERE user_uid = ? ORDER BY created_at DESC").bind(uid).all()
    ]);

    const folders = (foldersResult.results || []).map(folder => ({
      ...folder,
      type: "folder",
      source: "user_drive_folders",
      path: normalizeDrivePath(folder.path).split("/").filter(Boolean),
      color: folder.color || "#3b82f6",
      url: null,
      file_url: null
    }));

    const signedFiles = await signRows(env, filesResult.results, [`drive/${uid}/`, `drive/${uid}_`]);
    const files = signedFiles.map(file => ({
      ...file,
      type: "file",
      source: "user_drive_files",
      folder_path: file.folder_path || "",
      path: normalizeDrivePath(file.folder_path).split("/").filter(Boolean),
      url: file.file_url || null,
      file_url: file.file_url || null
    }));

    return corsJson([...folders, ...files]);
  } catch (err) {
    console.error("listUserDrive:", err);
    return corsJson({ error: err.message }, 500);
  }
}

async function createUserDriveFolder(env, uid, request) {
  try {
    const data = await readRequestJson(request);
    const name = String(data.name || "").trim();
    const color = String(data.color || "#3b82f6").trim();
    const path = normalizeDrivePath(data.path);
    const now = new Date().toISOString();

    if (!name) return corsJson({ error: "Nom de dossier requis" }, 400);
    if (name.includes("/")) return corsJson({ error: "Le nom ne peut pas contenir « / »" }, 400);
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) return corsJson({ error: "Couleur invalide" }, 400);
    if (!(await driveFolderExists(env, uid, path))) return corsJson({ error: "Dossier parent introuvable" }, 400);

    const dup = await env.DB.prepare(
      "SELECT id FROM user_drive_folders WHERE user_uid = ? AND name = ? AND COALESCE(path, '') = ?"
    ).bind(uid, name, path).first();
    if (dup) return corsJson({ error: "Un dossier portant ce nom existe déjà ici" }, 409);

    const res = await env.DB.prepare(`
      INSERT INTO user_drive_folders (user_uid, name, color, path, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).bind(uid, name, color, path, now).run();

    return corsJson({ id: res.meta.last_row_id, name, color, path, success: true, type: "folder" }, 201);
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function updateUserDriveFolder(env, uid, folderId, request) {
  try {
    const data = await readRequestJson(request);
    const name = data.name !== undefined ? String(data.name).trim() : null;
    const color = data.color !== undefined ? String(data.color).trim() : null;
    const newParentInput = data.path !== undefined ? normalizeDrivePath(data.path) : null;

    const folder = await env.DB.prepare("SELECT id, name, path FROM user_drive_folders WHERE id = ? AND user_uid = ?").bind(folderId, uid).first();
    if (!folder) return corsJson({ error: "Dossier introuvable" }, 404);

    if (name !== null) {
      if (!name) return corsJson({ error: "Nom de dossier requis" }, 400);
      if (name.includes("/")) return corsJson({ error: "Le nom ne peut pas contenir « / »" }, 400);
    }
    if (color !== null && !/^#[0-9a-fA-F]{6}$/.test(color)) return corsJson({ error: "Couleur invalide" }, 400);

    const oldParent = normalizeDrivePath(folder.path);
    const finalName = name !== null ? name : folder.name;
    const finalParent = newParentInput !== null ? newParentInput : oldParent;
    const oldFull = joinDrivePath(oldParent, folder.name);
    const newFull = joinDrivePath(finalParent, finalName);
    const statements = [];

    if (newFull !== oldFull) {
      if (finalParent === oldFull || finalParent.startsWith(oldFull + "/")) {
        return corsJson({ error: "Impossible de déplacer un dossier dans lui-même" }, 400);
      }
      if (finalParent !== oldParent && !(await driveFolderExists(env, uid, finalParent))) {
        return corsJson({ error: "Dossier de destination introuvable" }, 400);
      }

      const dup = await env.DB.prepare(
        "SELECT id FROM user_drive_folders WHERE user_uid = ? AND name = ? AND COALESCE(path, '') = ? AND id != ?"
      ).bind(uid, finalName, finalParent, folderId).first();
      if (dup) return corsJson({ error: "Un dossier portant ce nom existe déjà ici" }, 409);

      const cut = oldFull.length + 1;
      const prefix = oldFull + "/";
      statements.push(
        env.DB.prepare(`UPDATE user_drive_folders SET path = ? || substr(path, ?) WHERE user_uid = ? AND (path = ? OR substr(path, 1, ?) = ?)`)
          .bind(newFull, cut, uid, oldFull, cut, prefix),
        env.DB.prepare(`UPDATE user_drive_files SET folder_path = ? || substr(folder_path, ?) WHERE user_uid = ? AND (folder_path = ? OR substr(folder_path, 1, ?) = ?)`)
          .bind(newFull, cut, uid, oldFull, cut, prefix)
      );
    }

    statements.push(
      env.DB.prepare(`
        UPDATE user_drive_folders
        SET name = COALESCE(?, name),
            color = COALESCE(?, color),
            path = COALESCE(?, path)
        WHERE id = ? AND user_uid = ?
      `).bind(name, color, newParentInput, folderId, uid)
    );

    await env.DB.batch(statements);
    return corsJson({ success: true, type: "folder" });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function deleteUserDriveFolder(env, uid, folderId) {
  try {
    const folder = await env.DB.prepare("SELECT id, name, path FROM user_drive_folders WHERE id = ? AND user_uid = ?").bind(folderId, uid).first();
    if (!folder) return corsJson({ error: "Dossier introuvable" }, 404);

    const fullPath = joinDrivePath(normalizeDrivePath(folder.path), folder.name);
    const cut = fullPath.length + 1;
    const prefix = fullPath + "/";

    const { results: files } = await env.DB.prepare(
      "SELECT file_url FROM user_drive_files WHERE user_uid = ? AND (folder_path = ? OR substr(folder_path, 1, ?) = ?)"
    ).bind(uid, fullPath, cut, prefix).all();

    await env.DB.batch([
      env.DB.prepare("DELETE FROM user_drive_files WHERE user_uid = ? AND (folder_path = ? OR substr(folder_path, 1, ?) = ?)").bind(uid, fullPath, cut, prefix),
      env.DB.prepare("DELETE FROM user_drive_folders WHERE user_uid = ? AND (path = ? OR substr(path, 1, ?) = ?)").bind(uid, fullPath, cut, prefix),
      env.DB.prepare("DELETE FROM user_drive_folders WHERE id = ? AND user_uid = ?").bind(folderId, uid)
    ]);

    await deleteDriveR2Keys(env, (files || []).map(f => driveKeyFromUrl(f.file_url, uid)));
    return corsJson({ success: true });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function uploadUserDriveFile(env, uid, request) {
  let key = null;
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const folderPath = normalizeDrivePath(formData.get("folderPath"));

    if (!file || typeof file === "string") return corsJson({ error: "Aucun fichier fourni" }, 400);
    if (!(await driveFolderExists(env, uid, folderPath))) return corsJson({ error: "Dossier de destination introuvable" }, 400);

    const filename = file.name || "fichier";
    const ext = getDriveFileExt(filename);
    key = `drive/${uid}/${Date.now()}_${Math.random().toString(36).substring(2, 7)}${ext ? "." + ext : ""}`;
    const sizeText = formatDriveSize(file.size);

    const bucket = getBucket(env, "storage");
    if (!bucket) return corsJson({ error: "Stockage R2 non configuré" }, 500);

    await bucket.put(key, file.stream(), {
      httpMetadata: { contentType: file.type || getContentType(ext) },
    });

    const fileUrl = `https://api.worker.mm-cp.uk/api/files/${encodeURIComponent(key)}`;
    const now = new Date().toISOString();

    let res;
    try {
      res = await env.DB.prepare(`
        INSERT INTO user_drive_files (user_uid, name, ext, size, file_url, folder_path, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).bind(uid, filename, ext, sizeText, fileUrl, folderPath, now).run();
    } catch (dbErr) {
      await deleteDriveR2Keys(env, [key]);
      throw dbErr;
    }

    return corsJson({
      id: res.meta.last_row_id,
      name: filename,
      type: "file",
      ext,
      size: sizeText,
      url: await signFileUrl(env, fileUrl, [`drive/${uid}/`]),
      path: folderPath ? folderPath.split("/") : [],
      date: now.split("T")[0],
      success: true
    }, 201);
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function updateUserDriveFile(env, uid, fileId, request) {
  try {
    const data = await readRequestJson(request);
    const name = data.name !== undefined ? String(data.name).trim() : null;
    const folderPath = data.path !== undefined ? normalizeDrivePath(data.path) : null;

    if (name !== null && !name) return corsJson({ error: "Nom de fichier requis" }, 400);

    const exists = await env.DB.prepare("SELECT id FROM user_drive_files WHERE id = ? AND user_uid = ?").bind(fileId, uid).first();
    if (!exists) return corsJson({ error: "Fichier introuvable" }, 404);

    if (folderPath !== null && !(await driveFolderExists(env, uid, folderPath))) {
      return corsJson({ error: "Dossier de destination introuvable" }, 400);
    }

    await env.DB.prepare(`
      UPDATE user_drive_files
      SET name = COALESCE(?, name),
          ext = COALESCE(?, ext),
          folder_path = COALESCE(?, folder_path)
      WHERE id = ? AND user_uid = ?
    `).bind(name, name !== null ? getDriveFileExt(name) : null, folderPath, fileId, uid).run();

    return corsJson({ success: true, type: "file" });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function deleteUserDriveFile(env, uid, fileId) {
  try {
    const file = await env.DB.prepare("SELECT id, file_url FROM user_drive_files WHERE id = ? AND user_uid = ?").bind(fileId, uid).first();
    if (!file) return corsJson({ error: "Fichier introuvable" }, 404);

    await env.DB.prepare("DELETE FROM user_drive_files WHERE id = ? AND user_uid = ?").bind(fileId, uid).run();
    await deleteDriveR2Keys(env, [driveKeyFromUrl(file.file_url, uid)]);
    return corsJson({ success: true });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function updateUserDriveItem(env, uid, itemId, request, typeHint = null) {
  const hint = String(typeHint || "").toLowerCase();
  if (hint === "folder") return await updateUserDriveFolder(env, uid, itemId, request);
  if (hint === "file") return await updateUserDriveFile(env, uid, itemId, request);

  const folder = await env.DB.prepare("SELECT id FROM user_drive_folders WHERE id = ? AND user_uid = ?").bind(itemId, uid).first();
  if (folder) return await updateUserDriveFolder(env, uid, itemId, request);

  const file = await env.DB.prepare("SELECT id FROM user_drive_files WHERE id = ? AND user_uid = ?").bind(itemId, uid).first();
  if (file) return await updateUserDriveFile(env, uid, itemId, request);

  return corsJson({ error: "Élément introuvable" }, 404);
}

async function deleteUserDriveItem(env, uid, itemId, typeHint = null) {
  const hint = String(typeHint || "").toLowerCase();
  if (hint === "folder") return await deleteUserDriveFolder(env, uid, itemId);
  if (hint === "file") return await deleteUserDriveFile(env, uid, itemId);

  const folder = await env.DB.prepare("SELECT id FROM user_drive_folders WHERE id = ? AND user_uid = ?").bind(itemId, uid).first();
  if (folder) return await deleteUserDriveFolder(env, uid, itemId);

  const file = await env.DB.prepare("SELECT id FROM user_drive_files WHERE id = ? AND user_uid = ?").bind(itemId, uid).first();
  if (file) return await deleteUserDriveFile(env, uid, itemId);

  return corsJson({ error: "Élément introuvable" }, 404);
}

async function createUserDocument(env, uid, request, isAdminUser, ctx) {
  try {
    const formData = await request.formData();
    const title = String(formData.get("title") || "").trim();
    const description = String(formData.get("description") || "").trim();
    const file = formData.get("file");

    if (!title || !file || typeof file === "string") {
      return corsJson({ error: "Titre et fichier requis" }, 400);
    }

    const filename = file.name || "document";
    const ext = sanitizeFilenameExt(filename, "pdf");
    const key = `document/${uid}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${ext}`;

    const bucket = getBucket(env, "document");
    if (bucket) {
      await bucket.put(key, file.stream(), {
        httpMetadata: { contentType: file.type || getContentType(ext) },
      });
    } else {
      return corsJson({ error: "Stockage non configuré" }, 500);
    }

    const fileUrl = `/api/files/${encodeURIComponent(key)}`;
    const now = new Date().toISOString();

    const res = await env.DB.prepare(`
      INSERT INTO user_documents (user_uid, title, description, file_url, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).bind(uid, title, description, fileUrl, now).run();

    await sendNotification(
      env,
      ctx,
      uid,
      "Nouveau document disponible",
      `Un nouveau document "${title}" a été ajouté à votre compte.`,
      "document",
      "/portail/"
    );

    return corsJson({ id: res.meta.last_row_id, fileUrl, success: true }, 201);
  } catch (err) {
    console.error("Erreur createUserDocument:", err);
    return corsJson({ error: err.message }, 500);
  }
}

async function getUserTracklists(env, uid) {
  try {
    const row = await env.DB.prepare("SELECT tracklists FROM user_tools_data WHERE user_uid = ?").bind(uid).first();
    if (!row || !row.tracklists) return corsJson([]);
    return corsJson(safeJsonParse(row.tracklists, []));
  } catch (err) {
    console.error("[getUserTracklists] erreur D1 :", err);
    return corsJson([]);
  }
}

async function saveUserTracklists(env, uid, request) {
  try {
    const data = await readRequestJson(request);
    const tracklistsStr = JSON.stringify(Array.isArray(data) ? data : (data || []));
    const now = new Date().toISOString();

    await env.DB.prepare(`
      INSERT INTO user_tools_data (user_uid, tracklists, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(user_uid) DO UPDATE SET tracklists = excluded.tracklists, updated_at = excluded.updated_at
    `).bind(uid, tracklistsStr, now).run();

    return corsJson({ success: true });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function getUserEvents(env, uid) {
  try {
    const row = await env.DB.prepare("SELECT events FROM user_tools_data WHERE user_uid = ?").bind(uid).first();
    if (!row || !row.events) return corsJson([]);
    return corsJson(safeJsonParse(row.events, []));
  } catch (err) {
    console.error("[getUserEvents] erreur D1 :", err);
    return corsJson([]);
  }
}

async function saveUserEvents(env, uid, request) {
  try {
    const data = await readRequestJson(request);
    const eventsStr = JSON.stringify(Array.isArray(data) ? data : (data || []));
    const now = new Date().toISOString();

    await env.DB.prepare(`
      INSERT INTO user_tools_data (user_uid, events, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(user_uid) DO UPDATE SET events = excluded.events, updated_at = excluded.updated_at
    `).bind(uid, eventsStr, now).run();

    return corsJson({ success: true });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function getUserFreeboard(env, uid) {
  try {
    const row = await env.DB.prepare("SELECT freeboard FROM user_tools_data WHERE user_uid = ?").bind(uid).first();
    if (!row || !row.freeboard) return corsJson([]);
    return corsJson(safeJsonParse(row.freeboard, []));
  } catch (err) {
    console.error("[getUserFreeboard] erreur D1 :", err);
    return corsJson([]);
  }
}

async function saveUserFreeboard(env, uid, request) {
  try {
    const data = await readRequestJson(request);
    const freeboardStr = JSON.stringify(Array.isArray(data) ? data : (data || []));
    const now = new Date().toISOString();

    await env.DB.prepare(`
      INSERT INTO user_tools_data (user_uid, freeboard, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(user_uid) DO UPDATE SET freeboard = excluded.freeboard, updated_at = excluded.updated_at
    `).bind(uid, freeboardStr, now).run();

    return corsJson({ success: true });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function getPublicPremiere(env, url) {
  await ensureReleasesColumns(env.DB);
  const slug = url.searchParams.get("slug");
  const artiste = url.searchParams.get("artiste");

  if (!slug) {
    return corsJson({ error: "Slug manquant" }, 400);
  }

  const row = await env.DB.prepare("SELECT * FROM releases WHERE premiere_slug = ?").bind(slug).first();
  if (!row) {
    return corsJson({ error: "Première introuvable" }, 404);
  }

  if (row.premiere_is_active === 0 || row.premiere_is_active === false) {
    return corsJson({ error: "Première désactivée" }, 403);
  }

  if (artiste) {
    const artistSlug = (row.artist_name || "").toLowerCase().replace(/[^a-z0-9-_]/g, "-");
    if (artistSlug !== artiste.toLowerCase()) {
      return corsJson({ error: "Nom d'artiste non concordant" }, 403);
    }
  }

  return corsJson(formatReleaseRow(row, { includePremierePassword: false }));
}

async function createSupportTicket(env, request, ctx, authenticatedUid) {
  try {
    const data = await readRequestJson(request);
    const now = new Date().toISOString();
    const uid = authenticatedUid;
    const userName = String(data.userName || "Artiste").trim();
    const section = String(data.section || "general").trim();
    const payload = JSON.stringify(data.payload || data || {});
    const initialMessages = JSON.stringify([]);

    const res = await env.DB.prepare(`
      INSERT INTO support_tickets (uid, user_name, section, payload, messages, status, created_at)
      VALUES (?, ?, ?, ?, ?, 'ouvert', ?)
    `).bind(uid, userName, section, payload, initialMessages, now).run();

    const ticketId = res.meta.last_row_id;

    await sendNotification(
      env,
      ctx,
      uid,
      "Ticket de support créé",
      `Votre ticket #${ticketId} (${section}) a bien été ouvert.`,
      "support",
      "/support.html"
    );

    await notifyAdmins(env, ctx, {
      title: `Nouveau ticket de support #${ticketId}`,
      message: `${userName} a ouvert un nouveau ticket dans la section "${section}".`,
      type: "support",
      link: `/portail/admin/support.html?ticket=${ticketId}`
    });

    return corsJson({ id: ticketId, success: true }, 201);
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function getSupportTickets(env, userId, isAdminUser) {
  try {
    const { results } = isAdminUser
      ? await env.DB.prepare("SELECT * FROM support_tickets ORDER BY created_at DESC").all()
      : await env.DB.prepare("SELECT * FROM support_tickets WHERE uid = ? ORDER BY created_at DESC").bind(userId).all();

    return corsJson((results || []).map(row => ({
      ...row,
      payload: safeJsonParse(row.payload, {}),
      messages: safeJsonParse(row.messages, [])
    })));
  } catch (err) {
    console.error("[getSupportTickets] erreur D1 :", err);
    return corsJson([], 200);
  }
}

async function addTicketMessage(env, ticketId, request, ctx, userId, isAdminUser) {
  try {
    const data = await readRequestJson(request);
    const text = String(data.text || data.message || "").trim();
    if (!text) return corsJson({ error: "Message vide" }, 400);

    const sender = isAdminUser ? (data.sender || "admin") : "user";
    const createdAt = new Date().toISOString();

    const row = await env.DB.prepare("SELECT uid, user_name, messages FROM support_tickets WHERE id = ?").bind(ticketId).first();
    if (!row) return corsJson({ error: "Ticket non trouvé" }, 404);
    if (!isAdminUser && row.uid !== userId) {
      return corsJson({ error: "Accès non autorisé" }, 403);
    }

    const messages = safeJsonParse(row.messages, []);
    messages.push({ text, sender, created_at: createdAt });

    await env.DB.prepare("UPDATE support_tickets SET messages = ? WHERE id = ?").bind(JSON.stringify(messages), ticketId).run();

    if (row.uid && sender === "admin") {
      await sendNotification(
        env,
        ctx,
        row.uid,
        "Nouveau message support",
        `Vous avez reçu une réponse sur votre ticket de support #${ticketId}.`,
        "support",
        "/support.html"
      );
    }

    if (row.uid && sender === "user") {
      await notifyAdmins(env, ctx, {
        title: `Nouveau message sur le ticket #${ticketId}`,
        message: `${row.user_name || "Un artiste"} a ajouté un nouveau message sur le ticket de support #${ticketId}.`,
        type: "support",
        link: `/portail/admin/support.html?ticket=${ticketId}`
      });
    }

    return corsJson({ success: true, messages });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function updateTicketStatus(env, ticketId, request, ctx, userId, isAdminUser) {
  try {
    const data = await readRequestJson(request);
    const status = String(data.status || "").trim();
    if (!status) return corsJson({ error: "Statut manquant" }, 400);

    const ticketRow = await env.DB.prepare("SELECT uid, user_name FROM support_tickets WHERE id = ?").bind(ticketId).first();
    if (!ticketRow) return corsJson({ error: "Ticket non trouvé" }, 404);
    if (!isAdminUser && ticketRow.uid !== userId) {
      return corsJson({ error: "Accès non autorisé" }, 403);
    }

    await env.DB.prepare("UPDATE support_tickets SET status = ? WHERE id = ?").bind(status, ticketId).run();

    if (ticketRow.uid) {
      await sendNotification(
        env,
        ctx,
        ticketRow.uid,
        "Mise à jour du ticket support",
        `Le statut de votre ticket #${ticketId} est désormais : ${status}.`,
        "support",
        "/support.html"
      );
    }

    await notifyAdmins(env, ctx, {
      title: `Ticket support #${ticketId} mis à jour`,
      message: `${ticketRow.user_name || "Un artiste"} a mis à jour le statut du ticket #${ticketId} : ${status}.`,
      type: "support",
      link: `/portail/admin/support.html?ticket=${ticketId}`
    });

    return corsJson({ success: true });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

// ============================================================================
// ARTICLES DE SUPPORT
// ============================================================================

let supportArticlesTableChecked = false;
async function ensureSupportArticlesTable(db) {
  if (supportArticlesTableChecked || !db) return;
  try {
    await db.prepare(`
      CREATE TABLE IF NOT EXISTS support_articles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slug TEXT UNIQUE NOT NULL,
        title TEXT NOT NULL,
        category TEXT DEFAULT 'Général',
        summary TEXT,
        content TEXT NOT NULL,
        tags TEXT,
        sort_order INTEGER DEFAULT 0,
        is_published INTEGER DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `).run();
    await db.prepare(`CREATE INDEX IF NOT EXISTS idx_support_articles_published ON support_articles(is_published, sort_order)`).run();
    supportArticlesTableChecked = true;
  } catch (err) {
    console.error("Erreur initialisation table support_articles:", err);
  }
}

function makeSupportArticleSlug(input) {
  const base = String(input || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return base || `article-${Date.now()}`;
}

function formatSupportArticleRow(row) {
  if (!row) return null;
  let tags = [];
  if (Array.isArray(row.tags)) {
    tags = row.tags;
  } else if (typeof row.tags === "string" && row.tags.trim()) {
    try {
      const parsed = JSON.parse(row.tags);
      tags = Array.isArray(parsed) ? parsed : String(row.tags).split(",").map(t => t.trim()).filter(Boolean);
    } catch {
      tags = String(row.tags).split(",").map(t => t.trim()).filter(Boolean);
    }
  }

  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    category: row.category || "Général",
    summary: row.summary || "",
    content: row.content || "",
    tags,
    sortOrder: Number(row.sort_order || 0),
    sort_order: Number(row.sort_order || 0),
    isPublished: Boolean(row.is_published),
    is_published: row.is_published ? 1 : 0,
    createdAt: row.created_at,
    created_at: row.created_at,
    updatedAt: row.updated_at,
    updated_at: row.updated_at
  };
}

async function getPublicSupportArticles(env, url) {
  try {
    await ensureSupportArticlesTable(env.DB);
    const category = String(url?.searchParams?.get("category") || "").trim();
    const query = String(url?.searchParams?.get("q") || "").trim().toLowerCase();

    let sql = "SELECT * FROM support_articles WHERE is_published = 1";
    const binds = [];

    if (category && category.toLowerCase() !== "all" && category.toLowerCase() !== "tous") {
      sql += " AND LOWER(category) = LOWER(?)";
      binds.push(category);
    }

    sql += " ORDER BY sort_order ASC, id DESC";

    const stmt = env.DB.prepare(sql);
    const { results } = binds.length ? await stmt.bind(...binds).all() : await stmt.all();

    let articles = (results || []).map(formatSupportArticleRow);

    if (query) {
      articles = articles.filter((art) => {
        const haystack = [
          art.title,
          art.category,
          art.summary,
          art.content,
          ...(art.tags || [])
        ].join(" ").toLowerCase();
        return haystack.includes(query);
      });
    }

    return corsJson(articles);
  } catch (err) {
    console.error("Erreur getPublicSupportArticles:", err);
    return corsJson([], 200);
  }
}

async function getPublicSupportArticleDetail(env, slugOrId) {
  try {
    await ensureSupportArticlesTable(env.DB);
    const isNumeric = /^\d+$/.test(String(slugOrId));
    const row = isNumeric
      ? await env.DB.prepare("SELECT * FROM support_articles WHERE (id = ? OR slug = ?) AND is_published = 1").bind(Number(slugOrId), String(slugOrId)).first()
      : await env.DB.prepare("SELECT * FROM support_articles WHERE slug = ? AND is_published = 1").bind(String(slugOrId)).first();

    if (!row) {
      return corsJson({ error: "Article de support introuvable" }, 404);
    }

    return corsJson(formatSupportArticleRow(row));
  } catch (err) {
    console.error("Erreur getPublicSupportArticleDetail:", err);
    return corsJson({ error: err.message }, 500);
  }
}

async function getAdminSupportArticles(env) {
  try {
    await ensureSupportArticlesTable(env.DB);
    const { results } = await env.DB.prepare(
      "SELECT * FROM support_articles ORDER BY sort_order ASC, id DESC"
    ).all();
    return corsJson((results || []).map(formatSupportArticleRow));
  } catch (err) {
    console.error("Erreur getAdminSupportArticles:", err);
    return corsJson([], 200);
  }
}

async function createSupportArticle(env, request) {
  try {
    await ensureSupportArticlesTable(env.DB);
    const data = await readRequestJson(request);
    const title = String(data.title || "").trim();
    const content = String(data.content || "").trim();
    const category = String(data.category || "Général").trim() || "Général";
    const summary = String(data.summary || "").trim();
    const sortOrder = Number.isFinite(Number(data.sortOrder ?? data.sort_order))
      ? Math.round(Number(data.sortOrder ?? data.sort_order))
      : 0;
    const isPublished = (data.isPublished !== undefined ? data.isPublished : (data.is_published !== undefined ? data.is_published : 1)) ? 1 : 0;

    if (!title || !content) {
      return corsJson({ error: "Le titre et le contenu de l'article sont obligatoires" }, 400);
    }

    let slug = makeSupportArticleSlug(data.slug || title);
    const existingSlug = await env.DB.prepare("SELECT id FROM support_articles WHERE slug = ?").bind(slug).first();
    if (existingSlug) {
      slug = `${slug}-${Date.now().toString(36)}`;
    }

    let tagsJson = "[]";
    if (Array.isArray(data.tags)) {
      tagsJson = JSON.stringify(data.tags.map(t => String(t).trim()).filter(Boolean));
    } else if (typeof data.tags === "string" && data.tags.trim()) {
      tagsJson = JSON.stringify(data.tags.split(",").map(t => t.trim()).filter(Boolean));
    }

    const now = new Date().toISOString();
    const res = await env.DB.prepare(`
      INSERT INTO support_articles (
        slug, title, category, summary, content, tags,
        sort_order, is_published, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      slug,
      title,
      category,
      summary,
      content,
      tagsJson,
      sortOrder,
      isPublished,
      now,
      now
    ).run();

    const created = await env.DB.prepare("SELECT * FROM support_articles WHERE id = ?").bind(res.meta.last_row_id).first();
    return corsJson({ success: true, article: formatSupportArticleRow(created), id: res.meta.last_row_id }, 201);
  } catch (err) {
    console.error("Erreur createSupportArticle:", err);
    return corsJson({ error: err.message }, 500);
  }
}

async function patchSupportArticle(env, articleId, request) {
  try {
    await ensureSupportArticlesTable(env.DB);
    const existing = await env.DB.prepare("SELECT * FROM support_articles WHERE id = ?").bind(articleId).first();
    if (!existing) {
      return corsJson({ error: "Article introuvable" }, 404);
    }

    const data = await readRequestJson(request);
    const now = new Date().toISOString();

    let nextSlug = null;
    if (data.slug !== undefined) {
      const candidate = makeSupportArticleSlug(data.slug);
      const conflict = await env.DB.prepare("SELECT id FROM support_articles WHERE slug = ? AND id != ?").bind(candidate, articleId).first();
      nextSlug = conflict ? `${candidate}-${Date.now().toString(36)}` : candidate;
    }

    let nextTags = null;
    if (data.tags !== undefined) {
      if (Array.isArray(data.tags)) {
        nextTags = JSON.stringify(data.tags.map(t => String(t).trim()).filter(Boolean));
      } else if (typeof data.tags === "string") {
        nextTags = JSON.stringify(data.tags.split(",").map(t => t.trim()).filter(Boolean));
      } else {
        nextTags = "[]";
      }
    }

    const rawSort = data.sortOrder !== undefined ? data.sortOrder : data.sort_order;
    const nextSort = rawSort !== undefined && Number.isFinite(Number(rawSort)) ? Math.round(Number(rawSort)) : null;

    const rawPub = data.isPublished !== undefined ? data.isPublished : data.is_published;
    const nextPub = rawPub !== undefined ? (rawPub ? 1 : 0) : null;

    await env.DB.prepare(`
      UPDATE support_articles
      SET slug = COALESCE(?, slug),
          title = COALESCE(?, title),
          category = COALESCE(?, category),
          summary = COALESCE(?, summary),
          content = COALESCE(?, content),
          tags = COALESCE(?, tags),
          sort_order = COALESCE(?, sort_order),
          is_published = COALESCE(?, is_published),
          updated_at = ?
      WHERE id = ?
    `).bind(
      nextSlug,
      data.title !== undefined ? String(data.title).trim() : null,
      data.category !== undefined ? String(data.category).trim() : null,
      data.summary !== undefined ? String(data.summary).trim() : null,
      data.content !== undefined ? String(data.content).trim() : null,
      nextTags,
      nextSort,
      nextPub,
      now,
      articleId
    ).run();

    const updated = await env.DB.prepare("SELECT * FROM support_articles WHERE id = ?").bind(articleId).first();
    return corsJson({ success: true, article: formatSupportArticleRow(updated) });
  } catch (err) {
    console.error("Erreur patchSupportArticle:", err);
    return corsJson({ error: err.message }, 500);
  }
}

async function deleteSupportArticle(env, articleId) {
  try {
    await ensureSupportArticlesTable(env.DB);
    await env.DB.prepare("DELETE FROM support_articles WHERE id = ?").bind(articleId).run();
    return corsJson({ success: true });
  } catch (err) {
    console.error("Erreur deleteSupportArticle:", err);
    return corsJson({ error: err.message }, 500);
  }
}

async function getUserPayoutsSafe(env, uid) {
  try {
    const { results } = await env.DB.prepare("SELECT * FROM withdrawals WHERE user_uid = ? ORDER BY created_at DESC").bind(uid).all();
    return corsJson((results || []).map(r => ({ id: String(r.id), title: `Versement #${r.id} - ${r.amount} € (${String(r.created_at || "").split("T")[0]})`, ...r })));
  } catch (err) {
    console.error("[getUserPayoutsSafe] erreur D1 :", err);
    return corsJson([], 200);
  }
}

// Insère le retrait seulement si le solde le permet : gains - retraits non refusés (demandés + envoyés).
// Tout tient dans une requête, deux demandes simultanées ne peuvent donc pas dépasser le solde.
// Les frais (fee_amount, fee_refunded) n'entrent pas dans le calcul.
async function insertWithdrawalIfFunded(env, uid, userEmail, amount, iban) {
  if (!Number.isFinite(amount) || amount < 3) {
    return corsJson({ error: "Le montant minimum pour un retrait est de 3 €." }, 400);
  }
  const rounded = Math.round(amount * 100) / 100;
  const res = await env.DB.prepare(`
    INSERT INTO withdrawals (user_uid, user_email, amount, iban, status, created_at)
    SELECT ?1, ?2, ?3, ?4, 'demandé', ?5
    WHERE ROUND(
      COALESCE((SELECT SUM(amount) FROM finances WHERE user_uid = ?1), 0)
      - COALESCE((SELECT SUM(amount) FROM withdrawals WHERE user_uid = ?1 AND COALESCE(status, '') <> 'refusé'), 0)
    , 2) >= ?3
  `).bind(uid, userEmail, rounded, iban, new Date().toISOString()).run();

  if (!res.meta.changes) {
    return corsJson({ error: "Montant supérieur à votre solde disponible (demandes en cours comprises)." }, 400);
  }
  return corsJson({ id: res.meta.last_row_id, success: true }, 201);
}

async function createUserPayoutSafe(env, uid, request) {
  try {
    const data = await readRequestJson(request);
    return await insertWithdrawalIfFunded(env, uid, "", Number(data.amount || 0), String(data.iban || "").trim());
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

// Vérification TOTP côté serveur (RFC 6238 : SHA-1, 6 chiffres, pas de 30 s, secret en base32)
function base32Decode(input) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bytes = [];
  let bits = 0;
  let value = 0;
  for (const char of String(input).toUpperCase().replace(/[\s=-]/g, "")) {
    const index = alphabet.indexOf(char);
    if (index === -1) return null;
    value = ((value << 5) | index) & 0xfff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((value >>> bits) & 0xff);
    }
  }
  return new Uint8Array(bytes);
}

async function generateTotp(keyBytes, counter) {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const message = new DataView(new ArrayBuffer(8));
  message.setUint32(4, counter);
  const hmac = new Uint8Array(await crypto.subtle.sign("HMAC", key, message.buffer));
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary = ((hmac[offset] & 0x7f) << 24) | (hmac[offset + 1] << 16) | (hmac[offset + 2] << 8) | hmac[offset + 3];
  return String(binary % 1000000).padStart(6, "0");
}

// Limite par isolate (au mieux) : 5 essais par tranche de 5 minutes et par utilisateur.
const totpAttempts = new Map();

// Contenu du token. À n'appeler qu'après extractUserId, qui a déjà vérifié sa signature.
function getTokenPayload(request) {
  try {
    const part = request.headers.get("Authorization").slice(7).trim().split(".")[1];
    return JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(part)));
  } catch {
    return {};
  }
}

// Identifie la connexion Firebase (auth_time reste stable quand le token est renouvelé).
function getAuthTime(request) {
  return Number(getTokenPayload(request).auth_time) || 0;
}

// Connexions dispensées du code : la sécurité est alors celle du compte Google, GitHub ou Facebook.
const TOTP_EXEMPT_PROVIDERS = ["google.com", "github.com", "facebook.com", "microsoft.com"];

async function isTotpPending(env, uid, request) {
  if (TOTP_EXEMPT_PROVIDERS.includes(getTokenPayload(request).firebase?.sign_in_provider)) return false;
  const user = await env.DB.prepare("SELECT totp_enabled FROM users WHERE uid = ?").bind(uid).first();
  if (!user?.totp_enabled) return false;
  const session = await env.DB.prepare("SELECT 1 AS ok FROM totp_sessions WHERE user_uid = ? AND auth_time = ?")
    .bind(uid, getAuthTime(request)).first();
  return !session;
}

async function markTotpSession(env, uid, request) {
  await env.DB.prepare("INSERT OR IGNORE INTO totp_sessions (user_uid, auth_time) VALUES (?, ?)")
    .bind(uid, getAuthTime(request)).run();
}

async function checkTotpCode(env, uid, rawCode) {
  const now = Date.now();
  let entry = totpAttempts.get(uid);
  if (!entry || now > entry.resetAt) entry = { count: 0, resetAt: now + 5 * 60 * 1000 };
  if (entry.count >= 5) return { valid: false, status: 429, error: "Trop d'essais, réessayez dans quelques minutes." };
  entry.count++;
  totpAttempts.set(uid, entry);

  const code = String(rawCode || "").replace(/\s/g, "");
  const row = await env.DB.prepare("SELECT totp_secret FROM users WHERE uid = ?").bind(uid).first();
  const keyBytes = row?.totp_secret ? base32Decode(row.totp_secret) : null;
  if (!keyBytes?.length) return { valid: false, status: 400, error: "2FA non configurée" };

  const counter = Math.floor(now / 30000);
  for (const drift of [0, -1, 1]) {
    if (code === await generateTotp(keyBytes, counter + drift)) {
      totpAttempts.delete(uid);
      return { valid: true, status: 200 };
    }
  }
  return { valid: false, status: 400, error: "Code invalide" };
}

async function verifyTotp(env, uid, request) {
  const data = await readRequestJson(request);
  const result = await checkTotpCode(env, uid, data.code);
  if (!result.valid) return corsJson({ valid: false, error: result.error }, result.status);
  await markTotpSession(env, uid, request);
  return corsJson({ valid: true });
}

async function getUser(env, uid) {
  const row = await env.DB.prepare("SELECT * FROM users WHERE uid = ?").bind(uid).first();
  if (!row) return corsJson({ uid, planName: null, role: "user", blockLitualAI: false });
  return corsJson(formatUserRow(row, { includeTotpSecret: false }));
}

async function getMe(env, uid) {
  let row = await env.DB.prepare("SELECT * FROM users WHERE uid = ?").bind(uid).first();
  if (!row) {
    const now = new Date().toISOString();
    await env.DB.prepare(`INSERT INTO users (uid, role, plan_name, block_litual_ai, created_at, updated_at) VALUES (?, 'user', NULL, 0, ?, ?)`).bind(uid, now, now).run();
    row = await env.DB.prepare("SELECT * FROM users WHERE uid = ?").bind(uid).first();
  }
  return corsJson({ user: formatUserRow(row, { includeTotpSecret: false }) });
}

async function listUsers(env, userId, isAdminUser) {
  if (!isAdminUser) return corsJson({ error: "Accès administrateur requis" }, 403);
  const { results } = await env.DB.prepare("SELECT * FROM users ORDER BY created_at DESC").all();
  return corsJson((results || []).map(r => formatUserRow(r, { includeTotpSecret: false })));
}

async function getUserFinancesSafe(env, uid) {
  try {
    const { results } = await env.DB.prepare("SELECT * FROM finances WHERE user_uid = ? ORDER BY created_at DESC").bind(uid).all();
    return corsJson(results || []);
  } catch (err) {
    console.error("[getUserFinancesSafe] erreur D1 :", err);
    return corsJson([], 200);
  }
}

async function getFreshYoutubeAccessToken(env, refreshToken) {
  const clientId = env.YOUTUBE_CLIENT_ID || "666812685196-hgqruqvtlfgb5b5ac8c8fma96aag5trr.apps.googleusercontent.com";
  const clientSecret = env.YOUTUBE_CLIENT_SECRET;

  if (!clientSecret) {
    throw new Error("YOUTUBE_CLIENT_SECRET manquant dans la configuration du serveur.");
  }

  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    signal: AbortSignal.timeout(15000),
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token"
    }).toString()
  });

  const tokenData = await tokenResponse.json().catch(() => ({}));
  if (!tokenResponse.ok || !tokenData.access_token) {
    throw new Error(tokenData.error_description || tokenData.error || "Impossible de renouveler le jeton YouTube.");
  }

  return tokenData.access_token;
}

async function getArtistYoutubeVideos(env, uid, artistId, isAdminUser = false) {
  const artist = isAdminUser
    ? await env.DB.prepare("SELECT * FROM artists WHERE id = ?").bind(artistId).first()
    : await env.DB.prepare("SELECT * FROM artists WHERE id = ? AND user_uid = ?").bind(artistId, uid).first();

  if (!artist) {
    return corsJson({ error: "Artiste introuvable." }, 404);
  }

  if (!artist.youtube_refresh_token) {
    return corsJson({ error: "Aucune chaîne YouTube connectée avec un jeton valide pour cet artiste." }, 400);
  }

  try {
    const accessToken = await getFreshYoutubeAccessToken(env, artist.youtube_refresh_token);

    const channelRes = await fetch(
      "https://www.googleapis.com/youtube/v3/channels?mine=true&part=snippet,contentDetails,statistics",
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(15000)
      }
    );
    const channelData = await channelRes.json().catch(() => ({}));

    if (!channelRes.ok || !Array.isArray(channelData.items) || !channelData.items.length) {
      return corsJson({ error: "Impossible de récupérer les informations de la chaîne YouTube." }, 400);
    }

    const ch = channelData.items[0];
    const uploadsPlaylistId = ch.contentDetails?.relatedPlaylists?.uploads;
    let videos = [];

    if (uploadsPlaylistId) {
      const playlistRes = await fetch(
        `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails,status&maxResults=50&playlistId=${encodeURIComponent(uploadsPlaylistId)}`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(15000)
        }
      );
      const playlistData = await playlistRes.json().catch(() => ({}));
      const items = Array.isArray(playlistData.items) ? playlistData.items : [];

      const videoIds = items
        .map((it) => it.contentDetails?.videoId || it.snippet?.resourceId?.videoId)
        .filter(Boolean);

      const statsMap = {};
      if (videoIds.length > 0) {
        const statsRes = await fetch(
          `https://www.googleapis.com/youtube/v3/videos?part=statistics,status&id=${encodeURIComponent(videoIds.join(","))}`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
            signal: AbortSignal.timeout(15000)
          }
        );
        const statsData = await statsRes.json().catch(() => ({}));
        if (Array.isArray(statsData.items)) {
          statsData.items.forEach((v) => {
            statsMap[v.id] = {
              viewCount: v.statistics?.viewCount || "0",
              privacyStatus: v.status?.privacyStatus || "public"
            };
          });
        }
      }

      videos = items.map((it) => {
        const vid = it.contentDetails?.videoId || it.snippet?.resourceId?.videoId;
        const thumbs = it.snippet?.thumbnails || {};
        const thumbUrl = thumbs.maxres?.url || thumbs.high?.url || thumbs.medium?.url || thumbs.default?.url || "";
        const extra = statsMap[vid] || {};
        return {
          id: vid,
          title: it.snippet?.title || "Sans titre",
          description: it.snippet?.description || "",
          publishedAt: it.contentDetails?.videoPublishedAt || it.snippet?.publishedAt || null,
          thumbnail: thumbUrl,
          viewCount: extra.viewCount || "0",
          privacyStatus: extra.privacyStatus || it.status?.privacyStatus || "public",
          url: `https://www.youtube.com/watch?v=${vid}`
        };
      });
    }

    return corsJson({
      artistName: artist.name,
      channel: {
        id: ch.id,
        title: ch.snippet?.title || artist.youtube_channel_name || "Chaîne YouTube",
        thumbnail: ch.snippet?.thumbnails?.high?.url || ch.snippet?.thumbnails?.default?.url || "",
        subscriberCount: ch.statistics?.subscriberCount || "0",
        videoCount: ch.statistics?.videoCount || String(videos.length),
        url: `https://www.youtube.com/channel/${ch.id}`
      },
      videos
    });
  } catch (error) {
    console.error("Erreur getArtistYoutubeVideos:", error);
    return corsJson({ error: error.message || "Erreur lors de la récupération des vidéos YouTube." }, 500);
  }
}

// Ouvre une session d'envoi "resumable" chez YouTube : le navigateur envoie ensuite la vidéo
// directement à Google, sans passer par la mémoire ni la limite de taille du Worker.
async function createYoutubeUploadSession(request, env, uid, artistId, isAdminUser = false) {
  const artist = isAdminUser
    ? await env.DB.prepare("SELECT * FROM artists WHERE id = ?").bind(artistId).first()
    : await env.DB.prepare("SELECT * FROM artists WHERE id = ? AND user_uid = ?").bind(artistId, uid).first();

  if (!artist) {
    return corsJson({ error: "Artiste introuvable." }, 404);
  }

  if (!artist.youtube_refresh_token) {
    return corsJson({ error: "Aucune chaîne YouTube connectée pour cet artiste." }, 400);
  }

  try {
    const data = await readRequestJson(request);
    const title = String(data.title || "").trim();
    const description = String(data.description || "").trim();
    const privacyStatus = ["public", "unlisted", "private"].includes(data.privacyStatus) ? data.privacyStatus : "unlisted";
    const fileSize = Number(data.fileSize);
    const mimeType = String(data.mimeType || "");

    if (!title) {
      return corsJson({ error: "Le titre de la vidéo est obligatoire." }, 400);
    }

    if (!Number.isSafeInteger(fileSize) || fileSize <= 0) {
      return corsJson({ error: "Aucun fichier vidéo fourni." }, 400);
    }

    const accessToken = await getFreshYoutubeAccessToken(env, artist.youtube_refresh_token);

    const sessionRes = await fetch(
      "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json; charset=UTF-8",
          "X-Upload-Content-Length": String(fileSize),
          "X-Upload-Content-Type": mimeType.startsWith("video/") ? mimeType : "application/octet-stream",
          // Indispensable pour que Google autorise le navigateur à envoyer le fichier (CORS)
          Origin: request.headers.get("Origin") || "https://mm-cp.uk"
        },
        body: JSON.stringify({
          snippet: { title, description, categoryId: "10" },
          status: { privacyStatus }
        }),
        signal: AbortSignal.timeout(15000)
      }
    );

    const uploadUrl = sessionRes.headers.get("Location");
    if (!sessionRes.ok || !uploadUrl) {
      const errData = await sessionRes.json().catch(() => ({}));
      const apiMsg = errData.error?.message || "Impossible d'ouvrir l'envoi vers YouTube.";
      return corsJson({ error: apiMsg }, sessionRes.ok ? 502 : sessionRes.status);
    }

    return corsJson({ uploadUrl });
  } catch (error) {
    console.error("Erreur createYoutubeUploadSession:", error);
    return corsJson({ error: error.message || "Erreur serveur lors de l'import vidéo." }, 500);
  }
}

async function uploadArtistYoutubeVideo(request, env, uid, artistId, isAdminUser = false) {
  const artist = isAdminUser
    ? await env.DB.prepare("SELECT * FROM artists WHERE id = ?").bind(artistId).first()
    : await env.DB.prepare("SELECT * FROM artists WHERE id = ? AND user_uid = ?").bind(artistId, uid).first();

  if (!artist) {
    return corsJson({ error: "Artiste introuvable." }, 404);
  }

  if (!artist.youtube_refresh_token) {
    return corsJson({ error: "Aucune chaîne YouTube connectée pour cet artiste." }, 400);
  }

  try {
    const incomingForm = await request.formData();
    const videoFile = incomingForm.get("video");
    const title = String(incomingForm.get("title") || "").trim();
    const description = String(incomingForm.get("description") || "").trim();
    const privacyStatusRaw = String(incomingForm.get("privacyStatus") || "unlisted").trim();
    const privacyStatus = ["public", "unlisted", "private"].includes(privacyStatusRaw) ? privacyStatusRaw : "unlisted";

    if (!videoFile || typeof videoFile === "string") {
      return corsJson({ error: "Aucun fichier vidéo fourni." }, 400);
    }

    if (!title) {
      return corsJson({ error: "Le titre de la vidéo est obligatoire." }, 400);
    }

    const accessToken = await getFreshYoutubeAccessToken(env, artist.youtube_refresh_token);

    const metadata = {
      snippet: {
        title,
        description,
        categoryId: "10"
      },
      status: {
        privacyStatus
      }
    };

    const ytForm = new FormData();
    ytForm.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json; charset=UTF-8" }));
    ytForm.append("media", videoFile, videoFile.name || "video.mp4");

    const uploadRes = await fetch(
      "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=multipart&part=snippet,status",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`
        },
        body: ytForm
      }
    );

    const uploadData = await uploadRes.json().catch(() => ({}));
    if (!uploadRes.ok || !uploadData.id) {
      const apiMsg = uploadData.error?.message || "Échec de l'envoi vers YouTube.";
      return corsJson({ error: apiMsg }, uploadRes.status || 500);
    }

    return corsJson({
      success: true,
      videoId: uploadData.id,
      url: `https://www.youtube.com/watch?v=${uploadData.id}`
    });
  } catch (error) {
    console.error("Erreur uploadArtistYoutubeVideo:", error);
    return corsJson({ error: error.message || "Erreur serveur lors de l'import vidéo." }, 500);
  }
}

async function createUserFinance(env, uid, request, isAdminUser, ctx) {
  if (!isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
  const data = await readRequestJson(request);
  const now = data.createdAt || new Date().toISOString();

  const res = await env.DB.prepare(`
    INSERT INTO finances (user_uid, amount, period, release_id, release_title, artist_name, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).bind(
    uid,
    Number(data.amount || 0),
    data.period || "",
    data.releaseId || "",
    data.releaseTitle || "",
    data.artistName || "",
    now
  ).run();

  await sendNotification(
    env,
    ctx,
    uid,
    "Nouveaux revenus ajoutés",
    `Un montant de ${Number(data.amount || 0).toLocaleString("fr-FR", { style: "currency", currency: "EUR" })} a été ajouté à vos revenus (${data.period || "Période en cours"}).`,
    "finance",
    "/mes-revenus.html"
  );

  return corsJson({ id: res.meta.last_row_id, success: true }, 201);
}

async function createWithdrawalSafe(env, request, authenticatedUid) {
  try {
    const data = await readRequestJson(request);
    const userEmail = String(data.userEmail || data.user_email || "").trim();
    return await insertWithdrawalIfFunded(env, authenticatedUid, userEmail, Number(data.amount || 0), String(data.iban || "").trim());
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function patchUserFinance(env, uid, financeId, request, isAdminUser) {
  if (!isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
  const data = await readRequestJson(request);

  await env.DB.prepare(`
    UPDATE finances 
    SET amount = COALESCE(?, amount),
        period = COALESCE(?, period),
        release_id = COALESCE(?, release_id),
        release_title = COALESCE(?, release_title),
        artist_name = COALESCE(?, artist_name)
    WHERE id = ? AND user_uid = ?
  `).bind(
    data.amount !== undefined ? Number(data.amount) : null,
    data.period !== undefined ? data.period : null,
    data.releaseId !== undefined ? data.releaseId : null,
    data.releaseTitle !== undefined ? data.releaseTitle : null,
    data.artistName !== undefined ? data.artistName : null,
    financeId,
    uid
  ).run();

  return corsJson({ success: true });
}

async function deleteUserFinance(env, uid, financeId, isAdminUser) {
  if (!isAdminUser) return corsJson({ error: "Accès non autorisé" }, 403);
  await env.DB.prepare("DELETE FROM finances WHERE id = ? AND user_uid = ?").bind(financeId, uid).run();
  return corsJson({ success: true });
}

async function upsertUser(env, uid, request, isAdminUser = false) {
  const data = await readRequestJson(request);
  const now = new Date().toISOString();

  const existingUser = await env.DB.prepare("SELECT role, plan_name, subscription_status, block_litual_ai FROM users WHERE uid = ?").bind(uid).first();
  const safeRole = isAdminUser && data.role ? data.role : (existingUser?.role || "user");
  const safePlanName = isAdminUser && data.planName !== undefined ? (data.planName || null) : (existingUser ? existingUser.plan_name : null);
  const safeSubStatus = isAdminUser && data.subscriptionStatus !== undefined ? (data.subscriptionStatus || null) : (existingUser ? existingUser.subscription_status : null);

  const rawBlockLitual = data.blockLitualAI !== undefined
    ? data.blockLitualAI
    : (data.block_litual_ai !== undefined ? data.block_litual_ai : data.litualAiBlocked);

  const safeBlockLitual = isAdminUser && rawBlockLitual !== undefined
    ? (rawBlockLitual ? 1 : 0)
    : (existingUser ? (existingUser.block_litual_ai ? 1 : 0) : 0);

  const rawPhotoUrl = data.photoURL !== undefined ? data.photoURL : data.photoUrl;

  await env.DB.prepare(`INSERT INTO users (uid, first_name, last_name, full_name, artist_name, email, address, city, postal_code, iban, photo_url, role, plan_name, subscription_status, bio, links, block_litual_ai, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(uid) DO UPDATE SET first_name = COALESCE(excluded.first_name, first_name), last_name = COALESCE(excluded.last_name, last_name), full_name = COALESCE(excluded.full_name, full_name), artist_name = COALESCE(excluded.artist_name, artist_name), email = COALESCE(excluded.email, email), address = COALESCE(excluded.address, address), city = COALESCE(excluded.city, city), postal_code = COALESCE(excluded.postal_code, postal_code), iban = COALESCE(excluded.iban, iban), photo_url = COALESCE(excluded.photo_url, photo_url), role = excluded.role, plan_name = excluded.plan_name, subscription_status = excluded.subscription_status, bio = COALESCE(excluded.bio, bio), links = COALESCE(excluded.links, links), block_litual_ai = excluded.block_litual_ai, updated_at = excluded.updated_at`).bind(
    uid, data.firstName || null, data.lastName || null, data.fullName || null, data.artistName || null, data.email || null, data.address || null, data.city || null, data.postalCode || null, data.iban || null, rawPhotoUrl || null, safeRole, safePlanName, safeSubStatus, data.bio || null, data.links ? JSON.stringify(data.links) : null, safeBlockLitual, now, now
  ).run();

  userRoleCache.delete(uid);
  return corsJson({ success: true, uid });
}

async function patchUser(env, uid, request, isAdminUser = false, isSelf = false) {
  const data = await readRequestJson(request);
  const now = new Date().toISOString();
  const safePlanName = isAdminUser ? (data.planName !== undefined ? (data.planName || null) : undefined) : undefined;
  const safeRole = isAdminUser ? (data.role !== undefined ? (data.role || null) : undefined) : undefined;
  const safeSubStatus = isAdminUser ? (data.subscriptionStatus !== undefined ? (data.subscriptionStatus || null) : undefined) : undefined;

  const rawBlockLitual = data.blockLitualAI !== undefined
    ? data.blockLitualAI
    : (data.block_litual_ai !== undefined ? data.block_litual_ai : data.litualAiBlocked);
  const safeBlockLitual = isAdminUser && rawBlockLitual !== undefined
    ? (rawBlockLitual ? 1 : 0)
    : null;

  const rawTotpSecret = data.totpSecret !== undefined ? data.totpSecret : data.totp_secret;
  const totpEnabled = data.totpEnabled !== undefined ? (data.totpEnabled ? 1 : 0) : (data.totp_enabled !== undefined ? (data.totp_enabled ? 1 : 0) : null);

  const touchesTotp = rawTotpSecret !== undefined || totpEnabled !== null;
  if (touchesTotp && isSelf) {
    const current = await env.DB.prepare("SELECT totp_enabled FROM users WHERE uid = ?").bind(uid).first();
    if (current?.totp_enabled) {
      const check = await checkTotpCode(env, uid, data.totpCode);
      if (!check.valid) return corsJson({ error: check.error }, check.status);
    }
  }

  await env.DB.prepare(`UPDATE users SET first_name = COALESCE(?, first_name), last_name = COALESCE(?, last_name), full_name = COALESCE(?, full_name), artist_name = COALESCE(?, artist_name), address = COALESCE(?, address), city = COALESCE(?, city), postal_code = COALESCE(?, postal_code), iban = COALESCE(?, iban), photo_url = COALESCE(?, photo_url), plan_name = CASE WHEN ? = 1 THEN ? ELSE plan_name END, role = CASE WHEN ? = 1 THEN COALESCE(?, role) ELSE role END, subscription_status = CASE WHEN ? = 1 THEN ? ELSE subscription_status END, bio = COALESCE(?, bio), links = COALESCE(?, links), block_litual_ai = COALESCE(?, block_litual_ai), totp_secret = CASE WHEN ? = 1 THEN ? ELSE totp_secret END, totp_enabled = COALESCE(?, totp_enabled), updated_at = ? WHERE uid = ?`).bind(
    data.firstName !== undefined ? data.firstName : null,
    data.lastName !== undefined ? data.lastName : null,
    data.fullName !== undefined ? data.fullName : null,
    data.artistName !== undefined ? data.artistName : null,
    data.address !== undefined ? data.address : null,
    data.city !== undefined ? data.city : null,
    data.postalCode !== undefined ? data.postalCode : null,
    data.iban !== undefined ? data.iban : null,
    (data.photoURL !== undefined ? data.photoURL : (data.photoUrl !== undefined ? data.photoUrl : null)),
    (safePlanName !== undefined ? 1 : 0),
    (safePlanName !== undefined ? safePlanName : null),
    (safeRole !== undefined ? 1 : 0),
    (safeRole !== undefined ? safeRole : null),
    (safeSubStatus !== undefined ? 1 : 0),
    (safeSubStatus !== undefined ? safeSubStatus : null),
    data.bio !== undefined ? data.bio : null,
    data.links !== undefined ? JSON.stringify(data.links) : null,
    safeBlockLitual,
    (rawTotpSecret !== undefined ? 1 : 0),
    (rawTotpSecret !== undefined ? (rawTotpSecret || null) : null),
    totpEnabled,
    now,
    uid
  ).run();

  // Activation : la session en cours reste valide. Désactivation : on oublie les sessions validées.
  if (isSelf && totpEnabled === 1) await markTotpSession(env, uid, request);
  if (totpEnabled === 0) await env.DB.prepare("DELETE FROM totp_sessions WHERE user_uid = ?").bind(uid).run();

  if (safeRole !== undefined) {
    userRoleCache.delete(uid);
  }
  return corsJson({ success: true });
}

async function getUserTracks(env, uid) {
  try {
    const { results } = await env.DB.prepare("SELECT * FROM user_tracks WHERE user_uid = ? ORDER BY created_at DESC").bind(uid).all();
    return corsJson(results || []);
  } catch (err) {
    console.error("[getUserTracks] erreur D1 :", err);
    return corsJson([], 200);
  }
}

async function createOrUpdateUserTrack(env, uid, request) {
  try {
    const data = await readRequestJson(request);
    const now = new Date().toISOString();
    const trackId = data.trackId || data.id || `track_${Date.now()}`;
    const title = data.title || "Titre sans nom";
    const artist = data.artist || "Artiste inconnu";
    const cover = data.cover || "";
    const duration = Number(data.duration || 0);
    const isLiked = data.isLiked ? 1 : 0;

    await env.DB.prepare(`
      INSERT INTO user_tracks (user_uid, track_id, title, artist, cover, duration, is_liked, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_uid, track_id) DO UPDATE SET
        title = excluded.title,
        artist = excluded.artist,
        cover = excluded.cover,
        duration = excluded.duration,
        is_liked = excluded.is_liked
    `).bind(uid, trackId, title, artist, cover, duration, isLiked, now).run();

    return corsJson({ success: true, trackId });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function deleteUserTrack(env, uid, trackId) {
  try {
    await env.DB.prepare("DELETE FROM user_tracks WHERE user_uid = ? AND track_id = ?").bind(uid, trackId).run();
    return corsJson({ success: true });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function getUserPlays(env, uid) {
  try {
    const { results } = await env.DB.prepare("SELECT * FROM user_plays WHERE user_uid = ? ORDER BY updated_at DESC").bind(uid).all();
    return corsJson(results || []);
  } catch (err) {
    console.error("[getUserPlays] erreur D1 :", err);
    return corsJson([], 200);
  }
}

async function recordUserPlay(env, uid, request) {
  try {
    const data = await readRequestJson(request);
    const now = new Date().toISOString();
    const trackId = data.trackId || data.id;
    if (!trackId) return corsJson({ error: "trackId requis" }, 400);

    const existing = await env.DB.prepare("SELECT play_count FROM user_plays WHERE user_uid = ? AND track_id = ?").bind(uid, trackId).first();

    if (existing) {
      await env.DB.prepare(`
        UPDATE user_plays 
        SET play_count = play_count + 1, updated_at = ?
        WHERE user_uid = ? AND track_id = ?
      `).bind(now, uid, trackId).run();
    } else {
      await env.DB.prepare(`
        INSERT INTO user_plays (user_uid, track_id, title, artist, cover, play_count, updated_at)
        VALUES (?, ?, ?, ?, ?, 1, ?)
      `).bind(uid, trackId, data.title || "", data.artist || "", data.cover || "", now).run();
    }

    return corsJson({ success: true });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

const REVIEW_CATEGORIES = ['Support', 'Distribution', 'Paiements & royalties', 'Portail artiste', 'Smartlinks', 'Litual AI', 'Accompagnement label', 'Communication', 'Promotion', 'Outils & Drive', 'Green & BlackList', 'Abonnement & tarifs', 'Avis général'];

async function createReviewRequests(env, request, ctx) {
  const { userUid, category } = await readRequestJson(request);
  if (!userUid || !REVIEW_CATEGORIES.includes(category)) return corsJson({ error: "Destinataire ou catégorie invalide" }, 400);
  const uids = userUid === "all"
    ? ((await env.DB.prepare("SELECT uid FROM users").all()).results || []).map(u => u.uid)
    : [userUid];
  let sent = 0, mails = 0;
  for (const uid of uids) {
    const pending = await env.DB.prepare("SELECT id FROM review_requests WHERE user_uid = ? AND category = ? AND status = 'demandé'").bind(uid, category).first();
    // Demande déjà en attente : on renvoie la notif et le mail en rappel, sans doublon en base.
    const res = pending ? null : await env.DB.prepare("INSERT INTO review_requests (user_uid, category, status, created_at) VALUES (?, ?, 'demandé', ?)")
      .bind(uid, category, new Date().toISOString()).run();
    await sendNotification(env, ctx, uid, `Votre avis : ${category}`,
      "Donnez-nous votre avis sincère. Il n'est pas là pour nous faire plaisir.",
      "review_request", `/portail/avis.html?request=${pending ? pending.id : res.meta.last_row_id}`,
      { onMail: ok => { if (ok) mails++; } });
    sent++;
  }
  return corsJson({ success: true, sent, mails });
}

async function listReviewRequests(env, uid = null) {
  const sql = `SELECT q.id, q.category, q.status, q.created_at, q.done_at, u.email, r.title, r.rating, r.comment, r.artist_name
    FROM review_requests q LEFT JOIN users u ON u.uid = q.user_uid LEFT JOIN reviews r ON r.request_id = q.id
    ${uid ? "WHERE q.user_uid = ?" : ""} ORDER BY q.id DESC LIMIT 500`;
  const stmt = env.DB.prepare(sql);
  const { results } = await (uid ? stmt.bind(uid) : stmt).all();
  return corsJson(results || []);
}

async function upsertReview(env, request, authenticatedUid) {
  try {
    const data = await readRequestJson(request);
    const title = String(data.title || "").trim().slice(0, 120);
    const comment = String(data.comment || "").trim().slice(0, 3000);
    const rating = Math.round(Number(data.rating));
    if (!title || !comment || !(rating >= 1 && rating <= 5)) return corsJson({ error: "Titre, note et avis obligatoires" }, 400);
    const req = await env.DB.prepare("SELECT id, category FROM review_requests WHERE id = ? AND user_uid = ? AND status = 'demandé'")
      .bind(Number(data.requestId), authenticatedUid).first();
    if (!req) return corsJson({ error: "Aucune demande d'avis en attente" }, 403);
    const artist = await env.DB.prepare("SELECT id, name FROM artists WHERE id = ? AND user_uid = ?")
      .bind(Number(data.artistId), authenticatedUid).first();
    if (!artist) return corsJson({ error: "Choisissez un de vos artistes" }, 400);
    const now = new Date().toISOString();
    // Le changement de statut réserve la demande : un double envoi est refusé.
    const lock = await env.DB.prepare("UPDATE review_requests SET status = 'fait', done_at = ? WHERE id = ? AND status = 'demandé'").bind(now, req.id).run();
    if (!lock.meta.changes) return corsJson({ error: "Avis déjà envoyé" }, 409);
    await env.DB.prepare("INSERT INTO reviews (user_uid, artist_name, rating, comment, category, title, request_id, artist_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(authenticatedUid, artist.name, rating, comment, req.category, title, req.id, artist.id, now, now).run();
    return corsJson({ success: true }, 201);
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function updateReview(env, reviewId, request, userId, isAdminUser) {
  try {
    const data = await readRequestJson(request);
    const now = new Date().toISOString();
    const rating = data.rating !== undefined ? Math.min(5, Math.max(1, Number(data.rating))) : null;
    const comment = data.comment !== undefined ? String(data.comment).trim() : null;

    const existing = await env.DB.prepare("SELECT user_uid FROM reviews WHERE id = ?").bind(reviewId).first();
    if (!existing) return corsJson({ error: "Avis introuvable" }, 404);
    if (!isAdminUser && existing.user_uid !== userId) {
      return corsJson({ error: "Accès non autorisé" }, 403);
    }

    await env.DB.prepare(`
      UPDATE reviews 
      SET rating = COALESCE(?, rating),
          comment = COALESCE(?, comment),
          updated_at = ?
      WHERE id = ?
    `).bind(rating, comment, now, reviewId).run();

    return corsJson({ success: true });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function getAllReviews(env) {
  try {
    const { results } = await env.DB.prepare(`SELECT r.id, r.artist_name, r.rating, r.comment, r.category, r.title, r.created_at,
      COALESCE((SELECT photo FROM artists a WHERE a.id = r.artist_id),
        (SELECT photo FROM artists a WHERE a.user_uid = r.user_uid AND lower(a.name) = lower(r.artist_name) LIMIT 1)) AS artist_photo
      FROM reviews r ORDER BY r.created_at DESC`).all();
    return corsJson(results || []);
  } catch (err) {
    console.error("[getAllReviews] erreur D1 :", err);
    return corsJson([], 200);
  }
}

async function getAllFeats(env) {
  try {
    const { results } = await env.DB.prepare("SELECT * FROM feats ORDER BY name ASC").all();
    return corsJson(results || []);
  } catch (err) {
    console.error("[getAllFeats] erreur D1 :", err);
    return corsJson([], 200);
  }
}

async function createFeat(env, userId, request) {
  try {
    const data = await readRequestJson(request);
    const name = String(data.name || "").trim();
    if (!name) return corsJson({ error: "Nom du featuring requis" }, 400);

    const spotifyUrl = String(data.spotify_url || data.spotifyUrl || "").trim() || null;
    const appleMusicUrl = String(data.apple_music_url || data.appleMusicUrl || "").trim() || null;
    const now = new Date().toISOString();

    const existing = await env.DB.prepare("SELECT * FROM feats WHERE LOWER(name) = LOWER(?)").bind(name).first();
    if (existing) {
      return corsJson(existing, 200);
    }

    const res = await env.DB.prepare(`
      INSERT INTO feats (user_uid, name, spotify_url, apple_music_url, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).bind(userId, name, spotifyUrl, appleMusicUrl, now).run();

    return corsJson({
      id: res.meta.last_row_id,
      user_uid: userId,
      name,
      spotify_url: spotifyUrl,
      apple_music_url: appleMusicUrl,
      created_at: now
    }, 201);
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function getAllArtists(env) {
  const { results } = await env.DB.prepare("SELECT * FROM artists ORDER BY name ASC").all();
  const artists = (results || []).map(a => formatArtistRow(a, { includeYoutubeDetails: false }));
  return corsJson({ artists });
}

async function getUserArtists(env, uid) {
  const { results } = await env.DB.prepare("SELECT * FROM artists WHERE user_uid = ? ORDER BY name ASC").bind(uid).all();
  return corsJson((results || []).map(a => formatArtistRow(a, { includeYoutubeDetails: true })));
}

async function getArtist(env, uid, artistId, isAdminUser = false) {
  const row = isAdminUser
    ? await env.DB.prepare("SELECT * FROM artists WHERE id = ?").bind(artistId).first()
    : await env.DB.prepare("SELECT * FROM artists WHERE id = ? AND user_uid = ?").bind(artistId, uid).first();
  if (!row) return corsJson({ error: "Artiste non trouvé" }, 404);
  return corsJson(formatArtistRow(row, { includeYoutubeDetails: true }));
}

async function createArtist(env, uid, request) {
  const data = await readRequestJson(request);
  const now = new Date().toISOString();

  const { cols, values } = collectFieldWrites(ARTIST_FIELD_DEFS, data);
  const written = new Set(cols);
  const addDefault = (col, value) => { if (!written.has(col)) { cols.push(col); values.push(value); written.add(col); } };
  addDefault("name", "");
  addDefault("links", "[]");
  addDefault("is_label", 0);
  cols.push("user_uid", "created_at");
  values.push(uid, now);

  const result = await env.DB.prepare(
    `INSERT INTO artists (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`
  ).bind(...values).run();

  return corsJson({ id: result.meta.last_row_id, success: true }, 201);
}

async function patchArtist(env, uid, artistId, request, isAdminUser = false) {
  const data = await readRequestJson(request);
  const existing = isAdminUser
    ? await env.DB.prepare("SELECT id, user_uid FROM artists WHERE id = ?").bind(artistId).first()
    : await env.DB.prepare("SELECT id, user_uid FROM artists WHERE id = ? AND user_uid = ?").bind(artistId, uid).first();
  if (!existing) return corsJson({ error: "Artiste non trouvé" }, 404);

  const { cols, values } = collectFieldWrites(ARTIST_FIELD_DEFS, data);
  const sets = cols.map(c => `${c} = ?`);
  const binds = [...values];

  // Changement de propriétaire (admin uniquement)
  const wantedUid = data.userUid || data.user_uid || null;
  if (isAdminUser && wantedUid && wantedUid !== existing.user_uid) {
    const target = await env.DB.prepare("SELECT uid FROM users WHERE uid = ?").bind(wantedUid).first();
    if (!target) return corsJson({ error: "Compte cible introuvable" }, 404);
    sets.push("user_uid = ?");
    binds.push(target.uid);
  }

  if (sets.length) {
    binds.push(artistId);
    await env.DB.prepare(`UPDATE artists SET ${sets.join(", ")} WHERE id = ?`).bind(...binds).run();
  }

  return corsJson({ success: true });
}

async function deleteArtist(env, uid, artistId, isAdminUser = false) {
  const existing = isAdminUser
    ? await env.DB.prepare("SELECT id FROM artists WHERE id = ?").bind(artistId).first()
    : await env.DB.prepare("SELECT id FROM artists WHERE id = ? AND user_uid = ?").bind(artistId, uid).first();
  if (!existing) return corsJson({ error: "Artiste non trouvé" }, 404);
  await env.DB.prepare("DELETE FROM artists WHERE id = ?").bind(artistId).run();
  return corsJson({ success: true });
}

async function upsertArtistEditor(env, uid, artistId, request, isAdminUser = false) {
  const data = await readRequestJson(request);
  const existing = isAdminUser
    ? await env.DB.prepare("SELECT id, user_uid FROM artists WHERE id = ?").bind(artistId).first()
    : await env.DB.prepare("SELECT id, user_uid FROM artists WHERE id = ? AND user_uid = ?").bind(artistId, uid).first();
  if (!existing) return corsJson({ error: "Artiste non trouvé" }, 404);

  const now = new Date().toISOString();
  const payload = typeof data === "object" ? data : {};
  const existingEditor = await env.DB.prepare("SELECT id FROM editeur WHERE artist_id = ?").bind(artistId).first();

  if (existingEditor) {
    await env.DB.prepare(`
      UPDATE editeur
      SET theme = COALESCE(?, theme),
          custom_css = COALESCE(?, custom_css),
          layout_json = COALESCE(?, layout_json),
          updated_at = ?
      WHERE artist_id = ?
    `).bind(
      payload.theme !== undefined ? payload.theme : null,
      payload.customCss !== undefined ? payload.customCss : (payload.custom_css !== undefined ? payload.custom_css : null),
      payload.layout !== undefined ? JSON.stringify(payload.layout) : (payload.layout_json !== undefined ? JSON.stringify(payload.layout_json) : null),
      now,
      artistId
    ).run();
  } else {
    await env.DB.prepare(`
      INSERT INTO editeur (artist_id, user_uid, theme, custom_css, layout_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).bind(
      artistId,
      existing.user_uid,
      payload.theme || null,
      payload.customCss || payload.custom_css || null,
      payload.layout ? JSON.stringify(payload.layout) : (payload.layout_json ? JSON.stringify(payload.layout_json) : null),
      now,
      now
    ).run();
  }

  return corsJson({ success: true });
}

// ============================================================================
// SORTIES (RELEASES) — COLONNES & FILTRES CORRIGÉS
// ============================================================================

// ============================================================================
// CHAMPS DES SORTIES ET DES ARTISTES — correspondance API (camelCase) <-> colonnes D1
// La table releases est pleine (100 colonnes) : on s'appuie sur ses colonnes réelles.
// ============================================================================

function camelToSnake(name) {
  return String(name).replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/([a-zA-Z])(\d)/g, "$1_$2").toLowerCase();
}

// def(kind, apiName, column?, aliases?) — kind : text | bool | json | int
function fieldDef(kind, api, col, aliases = []) {
  const column = col || camelToSnake(api);
  return { kind, api, col: column, keys: [api, column, ...aliases] };
}

function fieldToDb(kind, value) {
  if (kind === "bool") return (value === true || value === 1 || value === "1" || value === "true") ? 1 : 0;
  if (kind === "int") return (value === null || value === undefined || value === "") ? null : Number(value);
  if (kind === "json") {
    if (value === null || value === undefined) return null;
    if (typeof value === "string") return value;
    return JSON.stringify(value);
  }
  return value === null || value === undefined ? null : String(value);
}

function fieldFromDb(def, raw) {
  if (def.kind === "bool") return raw === true || raw === 1 || raw === "1" || raw === "true";
  if (def.kind === "int") return raw === null || raw === undefined ? null : Number(raw);
  if (def.kind === "json") {
    const fallback = def.api === "territories" ? (raw ?? "") : (def.fallback !== undefined ? def.fallback : []);
    const parsed = safeJsonParse(raw, fallback);
    return parsed === null ? fallback : parsed;
  }
  return raw === null || raw === undefined ? "" : raw;
}

const RELEASE_FIELD_DEFS = [
  fieldDef("text", "title"),
  fieldDef("text", "artistName"),
  fieldDef("text", "type", "type", ["releaseType"]),
  fieldDef("text", "versionLine"),
  fieldDef("text", "upc"),
  fieldDef("text", "isrc"),
  fieldDef("text", "catalogNumber"),
  fieldDef("text", "label", "label_name", ["labelName"]),
  fieldDef("text", "primaryGenre", "primary_genre", ["genre"]),
  fieldDef("text", "secondaryGenre", "secondary_genre", ["subgenre"]),
  fieldDef("text", "language"),
  fieldDef("text", "licenceType"),
  fieldDef("text", "copyrightLineC", "copyright_line_c", ["copyright"]),
  fieldDef("text", "copyrightLineP"),
  fieldDef("text", "stdCopyright"),
  fieldDef("text", "releaseDate"),
  fieldDef("text", "originalReleaseDate"),
  fieldDef("text", "preorderDate"),
  fieldDef("text", "exactTime"),
  fieldDef("text", "timezone"),
  fieldDef("text", "coverUrl"),
  fieldDef("text", "pochetteHauteDefinition"),
  fieldDef("text", "animatedCoverUrl"),
  fieldDef("text", "appleMotion11"),
  fieldDef("text", "appleMotion34"),
  fieldDef("text", "releaseUrl"),
  ...["spotifyUrl", "appleUrl", "deezerUrl", "amazonUrl", "youtubeMusicUrl", "tidalUrl", "qobuzUrl",
    "soundcloudUrl", "bandcampUrl", "napsterUrl", "pandoraUrl", "beatportUrl", "traxsourceUrl",
    "tiktokUrl", "instagramUrl", "shazamUrl", "tencentUrl", "neteaseUrl", "boomplayUrl",
    "anghamiUrl", "vkUrl", "yandexUrl"].map(k => fieldDef("text", k)),
  fieldDef("text", "premiereSlug"),
  fieldDef("text", "premierePassword"),
  fieldDef("text", "premiereStartDate"),
  fieldDef("text", "premiereEndDate"),
  fieldDef("text", "premiereDate"),
  fieldDef("text", "premiereTitle"),
  fieldDef("text", "premiereSubtitle"),
  fieldDef("text", "premiereBgColor"),
  fieldDef("text", "premiereYoutubeUrl"),
  fieldDef("text", "premiereDescription"),
  fieldDef("text", "premiereCtaText"),
  fieldDef("text", "premiereCtaUrl"),
  fieldDef("text", "premiereLyricsText"),
  fieldDef("text", "lyricsUrl"),
  fieldDef("text", "primaryColor"),
  fieldDef("text", "secondaryColor"),
  fieldDef("text", "rejectedReason"),
  fieldDef("text", "status"),
  fieldDef("text", "schemaJson"),
  fieldDef("int", "premiereLyricsTrackIndex"),
  fieldDef("bool", "dolbyAtmos", "dolby_atmos", ["hasDolbyAtmos"]),
  fieldDef("bool", "isInstrumental"),
  fieldDef("bool", "manualPlatforms"),
  fieldDef("bool", "premiereIsActive"),
  fieldDef("bool", "showOnMmcpCatalog"),
  fieldDef("bool", "composerRoleEnabled"),
  fieldDef("bool", "producerRoleEnabled"),
  fieldDef("bool", "hasPremiere"),
  fieldDef("bool", "premiereYoutubeChat"),
  fieldDef("bool", "premiereCountdown"),
  fieldDef("bool", "premiereCustomChat"),
  fieldDef("bool", "premiereShowTracklist"),
  fieldDef("bool", "premiereShowArtist"),
  fieldDef("json", "tracks"),
  fieldDef("json", "platforms"),
  fieldDef("json", "countries"),
  fieldDef("json", "feats"),
  fieldDef("json", "selectedPlatforms"),
  fieldDef("json", "additionalDeliveries"),
  fieldDef("json", "selectedArtists"),
  fieldDef("json", "featArtists"),
  fieldDef("json", "artistIds"),
  fieldDef("json", "featArtistIds"),
  fieldDef("json", "territories"),
  Object.assign(fieldDef("json", "streamingLinks", "streaming_links", ["links"]), { fallback: {} })
];

const ARTIST_FIELD_DEFS = [
  fieldDef("text", "name"),
  fieldDef("text", "bio"),
  fieldDef("text", "description"),
  fieldDef("text", "primaryGenre"),
  fieldDef("text", "secondaryGenre"),
  fieldDef("text", "contactEmail"),
  fieldDef("text", "birthdate"),
  fieldDef("text", "birthplace"),
  fieldDef("text", "photo"),
  fieldDef("text", "logoUrl"),
  fieldDef("text", "bannerUrl"),
  fieldDef("text", "linkYtChan"),
  fieldDef("text", "linkYtMusic"),
  fieldDef("text", "linkApple"),
  fieldDef("text", "linkSpotify"),
  fieldDef("text", "linkAmazon"),
  fieldDef("text", "linkSoundcloud"),
  fieldDef("text", "linkWebsite"),
  fieldDef("text", "linkFb"),
  fieldDef("text", "linkInsta"),
  fieldDef("text", "linkX"),
  fieldDef("text", "tiktokUrl"),
  fieldDef("text", "threadsUrl"),
  fieldDef("text", "instagramUrl"),
  fieldDef("text", "spotifyUrl"),
  fieldDef("text", "appleMusicUrl"),
  fieldDef("text", "deezerUrl"),
  fieldDef("text", "youtubeUrl"),
  fieldDef("text", "tidalUrl"),
  fieldDef("text", "amazonMusicUrl"),
  fieldDef("text", "facebookUrl"),
  fieldDef("text", "schemaJson"),
  fieldDef("bool", "isLabel"),
  Object.assign(fieldDef("json", "links"), { fallback: [] })
];

// Construit les fragments "col = ?" et les valeurs à partir du corps de requête.
function collectFieldWrites(defs, data) {
  const cols = [];
  const values = [];
  for (const def of defs) {
    const key = def.keys.find(k => data[k] !== undefined);
    if (key === undefined) continue;
    let value = data[key];
    if (def.api === "schemaJson" && value && typeof value === "object") value = JSON.stringify(value);
    cols.push(def.col);
    values.push(fieldToDb(def.kind, value));
  }
  return { cols, values };
}

// Ajoute aux sorties de formatXxxRow tous les champs mappés qui n'y figurent pas déjà.
function applyFieldDefs(result, row, defs) {
  for (const def of defs) {
    if (!(def.col in row)) continue;
    const val = fieldFromDb(def, row[def.col]);
    if (!(def.api in result)) result[def.api] = val;
    if (!(def.col in result)) result[def.col] = val;
  }
  return result;
}

let releasesColumnsChecked = false;
async function ensureReleasesColumns(db) {
  if (releasesColumnsChecked || !db) return;
  const wanted = {
    premiere_slug: "TEXT",
    premiere_is_active: "INTEGER DEFAULT 0",
    premiere_password: "TEXT",
    show_on_mmcp_catalog: "INTEGER DEFAULT 1"
  };
  try {
    // La table est pleine : SQLite refuse tout ALTER, même pour une colonne déjà présente.
    const info = await db.prepare("PRAGMA table_info(releases)").all();
    const existing = new Set((info.results || []).map(c => String(c.name).toLowerCase()));
    for (const [column, type] of Object.entries(wanted)) {
      if (existing.has(column)) continue;
      const sql = `ALTER TABLE releases ADD COLUMN ${column} ${type}`;
      try { await db.prepare(sql).run(); } catch (err) { logAlterError(sql, err); }
    }
    releasesColumnsChecked = true;
  } catch (err) {
    console.error("[ensureReleasesColumns] erreur D1 :", err);
  }
}

async function getAllReleases(env, url, isAdminView = false) {
  await ensureReleasesColumns(env.DB);
  const statusFilter = url?.searchParams?.get("status");
  const artistFilter = url?.searchParams?.get("artist");
  const includeAdminFields = isAdminView;

  let query = "SELECT * FROM releases";
  const conditions = [];
  const binds = [];

  if (!isAdminView) {
    conditions.push(
      "(LOWER(status) = 'direct' OR LOWER(status) = 'livrée' OR LOWER(status) = 'livree' OR LOWER(status) = 'en ligne' OR LOWER(status) = 'online' OR LOWER(status) = 'publié' OR LOWER(status) = 'publie')"
    );
  } else if (statusFilter) {
    conditions.push("LOWER(status) = LOWER(?)");
    binds.push(statusFilter);
  }

  if (artistFilter) {
    conditions.push("LOWER(artist_name) LIKE LOWER(?)");
    binds.push(`%${artistFilter}%`);
  }

  if (conditions.length > 0) {
    query += " WHERE " + conditions.join(" AND ");
  }

  query += " ORDER BY created_at DESC";

  const stmt = env.DB.prepare(query);
  const { results } = binds.length ? await stmt.bind(...binds).all() : await stmt.all();

  const releases = (results || []).map(row => formatReleaseRow(row, { includePremierePassword: includeAdminFields }));
  return corsJson({ releases });
}

async function getUserReleases(env, uid) {
  await ensureReleasesColumns(env.DB);
  const { results } = await env.DB.prepare("SELECT * FROM releases WHERE user_uid = ? ORDER BY created_at DESC").bind(uid).all();
  return corsJson((results || []).map(row => formatReleaseRow(row, { includePremierePassword: true })));
}

async function getPublicRelease(env, releaseId, request) {
  await ensureReleasesColumns(env.DB);
  const row = await env.DB.prepare("SELECT * FROM releases WHERE id = ?").bind(releaseId).first();
  if (!row) return corsJson({ error: "Sortie non trouvée" }, 404);
  const published = ["direct", "livree", "en ligne", "online", "publie"].includes(normalizeStatus(row.status));
  if (!published) {
    const viewer = await extractUserId(request, env);
    const allowed = viewer && !(await isTotpPending(env, viewer, request)) &&
      (viewer === row.user_uid || await isAdmin(env, viewer));
    if (!allowed) return corsJson({ error: "Sortie non trouvée" }, 404);
  }
  return corsJson(formatReleaseRow(row, { includePremierePassword: false }));
}

async function getRelease(env, uid, releaseId, isAdminUser = false) {
  await ensureReleasesColumns(env.DB);
  const row = isAdminUser
    ? await env.DB.prepare("SELECT * FROM releases WHERE id = ?").bind(releaseId).first()
    : await env.DB.prepare("SELECT * FROM releases WHERE id = ? AND user_uid = ?").bind(releaseId, uid).first();
  if (!row) return corsJson({ error: "Sortie non trouvée" }, 404);
  return corsJson(formatReleaseRow(row, { includePremierePassword: true }));
}

async function getAdminRelease(env, path, isAdminUser) {
  if (!isAdminUser) return corsJson({ error: "Accès administrateur requis" }, 403);
  await ensureReleasesColumns(env.DB);
  const releaseId = path.split("/").pop();
  const row = await env.DB.prepare("SELECT * FROM releases WHERE id = ?").bind(releaseId).first();
  if (!row) return corsJson({ error: "Sortie non trouvée" }, 404);
  return corsJson(formatReleaseRow(row, { includePremierePassword: true }));
}

// Statuts : un artiste peut garder le statut, enregistrer un brouillon, soumettre ou demander un retrait.
// La validation et la mise en ligne restent réservées à MMCP.
function normalizeStatus(status) {
  return String(status || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function canArtistSetStatus(current, next) {
  const from = normalizeStatus(current);
  const to = normalizeStatus(next);
  if (from === to) return true;
  if (["retire", "licence"].includes(from)) return false;
  if (to === "verification mmcp" || to === "verification mm-cp") return true;
  if (to === "brouillon") return !["direct", "livree", "en ligne", "verification plate-formes", "verification plateformes"].includes(from);
  if (["retrait", "retrait en cours", "demande de retrait"].includes(to)) return ["direct", "livree", "en ligne"].includes(from);
  return false;
}

async function createRelease(env, uid, request, ctx, isAdminUser = false) {
  await ensureReleasesColumns(env.DB);
  const data = await readRequestJson(request);
  const now = new Date().toISOString();
  const status = data.status || "en attente";
  if (!isAdminUser && !["brouillon", "en attente", "verification mmcp", "verification mm-cp"].includes(normalizeStatus(status))) {
    return corsJson({ error: "Seul MMCP peut attribuer ce statut." }, 403);
  }
  if (!data.status) delete data.status;

  const { cols, values } = collectFieldWrites(RELEASE_FIELD_DEFS, data);
  const fixed = {
    user_uid: uid,
    created_at: now,
    updated_at: now
  };
  const written = new Set(cols);
  const addDefault = (col, value) => { if (!written.has(col)) { cols.push(col); values.push(value); written.add(col); } };

  addDefault("title", "");
  addDefault("artist_name", "");
  addDefault("type", "Single");
  addDefault("status", status);
  addDefault("show_on_mmcp_catalog", 1);
  addDefault("tracks", "[]");
  addDefault("platforms", "[]");
  addDefault("countries", "[]");

  const extra = {};
  if (data.explicit !== undefined) extra.explicit = data.explicit ? 1 : 0;
  if (data.format !== undefined) extra.format = String(data.format);
  if (Object.keys(extra).length) { cols.push("extra_json"); values.push(JSON.stringify(extra)); }

  for (const [col, value] of Object.entries(fixed)) { cols.push(col); values.push(value); }

  const placeholders = cols.map(() => "?").join(", ");
  const result = await env.DB.prepare(
    `INSERT INTO releases (${cols.join(", ")}) VALUES (${placeholders})`
  ).bind(...values).run();

  const releaseId = result.meta.last_row_id;
  const titleForNotif = data.title || "Sans titre";

  if (isMmcpVerificationStatus(status)) {
    await notifyAdmins(env, ctx, {
      title: `Nouvelle sortie soumise (${titleForNotif})`,
      message: `La sortie "${titleForNotif}" de ${data.artistName || data.artist_name || "Artiste"} est en attente de vérification MMCP.`,
      type: "release",
      link: `/portail/admin/sorties.html?release=${releaseId}`
    });
  }

  return corsJson({ id: releaseId, success: true }, 201);
}

async function patchRelease(env, uid, releaseId, request, ctx, isAdminUser = false) {
  await ensureReleasesColumns(env.DB);
  const existing = isAdminUser
    ? await env.DB.prepare("SELECT * FROM releases WHERE id = ?").bind(releaseId).first()
    : await env.DB.prepare("SELECT * FROM releases WHERE id = ? AND user_uid = ?").bind(releaseId, uid).first();

  if (!existing) return corsJson({ error: "Sortie non trouvée" }, 404);

  const data = await readRequestJson(request);
  const now = new Date().toISOString();
  if (!data.status) delete data.status;
  const nextStatus = data.status !== undefined ? data.status : null;
  if (!isAdminUser && nextStatus !== null && !canArtistSetStatus(existing.status, nextStatus)) {
    return corsJson({ error: "Seul MMCP peut attribuer ce statut." }, 403);
  }

  const { cols, values } = collectFieldWrites(RELEASE_FIELD_DEFS, data);
  const sets = cols.map(c => `${c} = ?`);
  const binds = [...values];

  // explicit et format n'ont pas de colonne dédiée : ils vivent dans extra_json
  if (data.explicit !== undefined || data.format !== undefined) {
    let extra = safeJsonParse(existing.extra_json, {});
    if (!extra || typeof extra !== "object" || Array.isArray(extra)) extra = {};
    if (data.explicit !== undefined) extra.explicit = data.explicit ? 1 : 0;
    if (data.format !== undefined) extra.format = String(data.format);
    sets.push("extra_json = ?");
    binds.push(JSON.stringify(extra));
  }

  // Transfert de propriétaire (admin uniquement) : userUid ou targetEmail
  let finalUid = existing.user_uid;
  const wantedUid = data.userUid || data.user_uid || null;
  const wantedEmail = data.targetEmail || null;
  if (isAdminUser && (wantedUid || wantedEmail)) {
    const target = wantedUid
      ? await env.DB.prepare("SELECT uid FROM users WHERE uid = ?").bind(wantedUid).first()
      : await env.DB.prepare("SELECT uid FROM users WHERE LOWER(email) = LOWER(?)").bind(String(wantedEmail).trim()).first();
    if (!target) return corsJson({ error: "Compte cible introuvable" }, 404);
    if (target.uid !== existing.user_uid) {
      sets.push("user_uid = ?");
      binds.push(target.uid);
      finalUid = target.uid;
    }
  }

  sets.push("updated_at = ?");
  binds.push(now);
  binds.push(releaseId);

  await env.DB.prepare(`UPDATE releases SET ${sets.join(", ")} WHERE id = ?`).bind(...binds).run();

  if (nextStatus && nextStatus !== existing.status) {
    await triggerReleaseStatusNotification(env, ctx, finalUid, data.title || existing.title, releaseId, existing.status, nextStatus);
  }

  return corsJson({ success: true, userUid: finalUid });
}

async function adminPatchRelease(env, userId, request, path, ctx) {
  const releaseId = path.split("/").pop();
  return await patchRelease(env, userId, releaseId, request, ctx, true);
}

async function deleteRelease(env, uid, releaseId, isAdminUser = false) {
  const existing = isAdminUser
    ? await env.DB.prepare("SELECT id FROM releases WHERE id = ?").bind(releaseId).first()
    : await env.DB.prepare("SELECT id FROM releases WHERE id = ? AND user_uid = ?").bind(releaseId, uid).first();
  if (!existing) return corsJson({ error: "Sortie non trouvée" }, 404);
  await env.DB.prepare("DELETE FROM releases WHERE id = ?").bind(releaseId).run();
  return corsJson({ success: true });
}

// ============================================================================
// RETRAITS, VERSIONS, MESSAGES, UPLOAD & SERVEUR DE FICHIERS R2
// ============================================================================

async function getAllWithdrawals(env, userId, isAdminUser) {
  if (!isAdminUser) return corsJson({ error: "Accès administrateur requis" }, 403);
  const { results } = await env.DB.prepare("SELECT * FROM withdrawals ORDER BY created_at DESC").all();
  return corsJson(results || []);
}

async function patchWithdrawal(env, userId, path, request, isAdminUser, ctx) {
  if (!isAdminUser) return corsJson({ error: "Accès administrateur requis" }, 403);
  const withdrawalId = path.split("/").pop();
  const data = await readRequestJson(request);
  const existing = await env.DB.prepare("SELECT * FROM withdrawals WHERE id = ?").bind(withdrawalId).first();
  if (!existing) return corsJson({ error: "Retrait non trouvé" }, 404);

  const newStatus = data.status !== undefined ? String(data.status).trim() : existing.status;

  // Frais d'envoi et frais remboursés : suivi admin uniquement, "amount" n'est jamais modifié.
  const fees = {};
  for (const field of ["fee_amount", "fee_refunded"]) {
    if (data[field] === undefined) continue;
    const value = Number(data[field]);
    if (!Number.isFinite(value) || value < 0) {
      return corsJson({ error: "Montant de frais invalide" }, 400);
    }
    fees[field] = Math.round(value * 100) / 100;
  }

  await env.DB.prepare("UPDATE withdrawals SET status = ?, fee_amount = COALESCE(?, fee_amount), fee_refunded = COALESCE(?, fee_refunded) WHERE id = ?")
    .bind(newStatus, fees.fee_amount ?? null, fees.fee_refunded ?? null, withdrawalId).run();

  if (existing.user_uid && newStatus !== existing.status) {
    await sendNotification(
      env,
      ctx,
      existing.user_uid,
      "Mise à jour de votre retrait",
      `Votre demande de retrait de ${existing.amount} € est désormais au statut : ${newStatus}.`,
      "finance",
      "/mes-revenus.html"
    );
  }

  return corsJson({ success: true });
}

async function getLatestAppVersion(env) {
  try {
    const row = await env.DB.prepare("SELECT * FROM app_versions ORDER BY id DESC LIMIT 1").first();
    return corsJson(row || { version: "1.0.0" });
  } catch (err) {
    console.error("[getLatestAppVersion] erreur D1 :", err);
    return corsJson({ version: "1.0.0" });
  }
}

async function getAllVersions(env) {
  try {
    const { results } = await env.DB.prepare("SELECT * FROM app_versions ORDER BY id DESC").all();
    return corsJson(results || []);
  } catch (err) {
    console.error("[getAllVersions] erreur D1 :", err);
    return corsJson([], 200);
  }
}

async function createVersionSafe(env, request, ctx) {
  try {
    const data = await readRequestJson(request);
    const now = new Date().toISOString();
    const res = await env.DB.prepare(`
      INSERT INTO app_versions (version, title, description, type, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).bind(
      data.version || "",
      data.title || "",
      data.description || "",
      data.type || "release",
      now
    ).run();
    return corsJson({ id: res.meta.last_row_id, success: true }, 201);
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function patchVersionSafe(env, versionId, request, ctx) {
  try {
    const data = await readRequestJson(request);
    await env.DB.prepare(`
      UPDATE app_versions
      SET version = COALESCE(?, version),
          title = COALESCE(?, title),
          description = COALESCE(?, description),
          type = COALESCE(?, type)
      WHERE id = ?
    `).bind(
      data.version !== undefined ? data.version : null,
      data.title !== undefined ? data.title : null,
      data.description !== undefined ? data.description : null,
      data.type !== undefined ? data.type : null,
      versionId
    ).run();
    return corsJson({ success: true });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function createMessage(env, request, ctx) {
  try {
    const data = await readRequestJson(request);
    const name = String(data.name || data.nom || "").trim();
    const email = String(data.email || "").trim().toLowerCase();
    const subject = String(data.subject || data.objet || "Message depuis le site").trim();
    const message = String(data.message || "").trim();

    if (!message) return corsJson({ error: "Message vide" }, 400);

    // Vérification Turnstile (active dès que le secret est configuré)
    if (env.TURNSTILE_SECRET_KEY) {
      const form = new FormData();
      form.append("secret", env.TURNSTILE_SECRET_KEY);
      form.append("response", String(data.turnstileToken || ""));
      form.append("remoteip", request.headers.get("CF-Connecting-IP") || "");
      const check = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        body: form
      });
      const outcome = await check.json();
      if (!outcome.success) return corsJson({ error: "Vérification anti-robot échouée" }, 403);
    }

    const now = new Date().toISOString();
    const res = await env.DB.prepare(`
      INSERT INTO messages (name, email, subject, message, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).bind(name, email, subject, message, now).run();

    const messageId = res.meta.last_row_id;
    const emailPromise = sendContactEmails(env, { id: messageId, name, email, subject, message });
    if (!scheduleBackgroundTask(ctx, emailPromise)) {
      await emailPromise;
    }

    return corsJson({ id: messageId, success: true }, 201);
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function getAllMessages(env, userId, isAdminUser) {
  if (!isAdminUser) return corsJson({ error: "Accès administrateur requis" }, 403);
  const { results } = await env.DB.prepare("SELECT * FROM messages ORDER BY created_at DESC").all();
  return corsJson(results || []);
}

async function deleteMessage(env, messageId, isAdminUser) {
  if (!isAdminUser) return corsJson({ error: "Accès administrateur requis" }, 403);
  await env.DB.prepare("DELETE FROM messages WHERE id = ?").bind(messageId).run();
  return corsJson({ success: true });
}

// ============================================================================
// MOT DE PASSE OUBLIÉ (PLACEHOLDERS SÉCURISÉS COMPATIBLES)
// ============================================================================

async function handleForgotPassword(env, request, ctx) {
  return corsJson({ error: "Fonctionnalité de réinitialisation gérée par Firebase Auth." }, 400);
}

async function handleVerifyResetCode(env, request) {
  return corsJson({ error: "Fonctionnalité de réinitialisation gérée par Firebase Auth." }, 400);
}

async function handleResetPassword(env, request) {
  return corsJson({ error: "Fonctionnalité de réinitialisation gérée par Firebase Auth." }, 400);
}

// ============================================================================
// CLIPS
// ============================================================================

const CLIP_STATUTS = ["en attente", "en ligne", "refusé"];
const CLIP_VIDEO_EXTS = ["mp4", "mov", "webm"];
const CLIP_THUMBNAIL_EXTS = ["jpg", "jpeg", "png", "webp"];
const CLIP_THUMBNAIL_MAX_SIZE = 10 * 1024 * 1024;

function formatClipRow(row) {
  return {
    id: row.id,
    release_id: row.release_id,
    track_number: row.track_number,
    credits: row.credits || "",
    category: row.category || "",
    url_video: row.url_video ? absoluteMediaUrl(row.url_video) : "",
    thumbnail: row.thumbnail ? absoluteMediaUrl(row.thumbnail) : "",
    statut: row.statut || "en attente",
    created_at: row.created_at || null,
    updated_at: row.updated_at || null
  };
}

// Les clips d'une sortie supprimée ne sont visibles que par l'admin (includeOrphans).
async function listClips(env, { ownerUid = null, releaseId = null, includeOrphans = false } = {}) {
  const join = includeOrphans ? "LEFT JOIN" : "JOIN";
  const conditions = [];
  const binds = [];
  if (ownerUid) { conditions.push("r.user_uid = ?"); binds.push(ownerUid); }
  if (releaseId) { conditions.push("c.release_id = ?"); binds.push(Number(releaseId)); }
  const where = conditions.length ? ` WHERE ${conditions.join(" AND ")}` : "";
  const stmt = env.DB.prepare(`SELECT c.* FROM clips c ${join} releases r ON r.id = c.release_id${where} ORDER BY c.id DESC`);
  const { results } = binds.length ? await stmt.bind(...binds).all() : await stmt.all();
  return corsJson({ clips: (results || []).map(formatClipRow) });
}

async function findClip(env, clipId, { ownerUid = null, includeOrphans = false } = {}) {
  const join = includeOrphans ? "LEFT JOIN" : "JOIN";
  const owner = ownerUid ? " AND r.user_uid = ?" : "";
  const binds = ownerUid ? [clipId, ownerUid] : [clipId];
  return await env.DB.prepare(`SELECT c.* FROM clips c ${join} releases r ON r.id = c.release_id WHERE c.id = ?${owner}`)
    .bind(...binds).first();
}

async function getClip(env, clipId, options = {}) {
  const row = await findClip(env, clipId, options);
  if (!row) return corsJson({ error: "Clip non trouvé" }, 404);
  return corsJson(formatClipRow(row));
}

// Accepte du JSON ou du multipart/form-data (fichier vidéo "file" et miniature "thumbnailFile").
async function readClipPayload(request) {
  if (!(request.headers.get("Content-Type") || "").includes("multipart/form-data")) {
    return { data: await readRequestJson(request), file: null, thumbnailFile: null };
  }
  const form = await request.formData();
  const data = {};
  for (const [key, value] of form.entries()) {
    if (typeof value === "string") data[key] = value;
  }
  const file = form.get("file");
  const thumbnailFile = form.get("thumbnailFile") || form.get("thumbnail");
  return {
    data,
    file: file && typeof file !== "string" ? file : null,
    thumbnailFile: thumbnailFile && typeof thumbnailFile !== "string" ? thumbnailFile : null
  };
}

// Clé R2 d'un média de clip à partir de son URL, ou "" si l'URL n'en est pas une.
function clipMediaKeyFromUrl(value, prefix, extensions) {
  const match = String(value || "").match(/^(?:https:\/\/api\.worker\.mm-cp\.uk)?\/api\/files\/([^?#]+)$/);
  if (!match) return "";
  let key = match[1];
  try { key = decodeURIComponent(key); } catch { return ""; }
  const ext = sanitizeFilenameExt(key, "");
  return key.startsWith(prefix) && !key.includes("..") && extensions.includes(ext) ? key : "";
}

function clipKeyFromUrl(value) {
  return clipMediaKeyFromUrl(value, "clips/", CLIP_VIDEO_EXTS);
}

function clipThumbnailKeyFromUrl(value) {
  return clipMediaKeyFromUrl(value, "clips/", CLIP_THUMBNAIL_EXTS);
}

// Valide les métadonnées fournies, sans rien écrire.
async function checkClipFields(env, data, { current = null, ownerUid = null, actorUid, isAdminUser }) {
  const fields = {};
  const releaseId = Number(data.release_id ?? current?.release_id);
  const trackNumber = Number(data.track_number ?? current?.track_number);

  if (data.release_id !== undefined || data.track_number !== undefined || !current) {
    if (!Number.isInteger(releaseId) || releaseId < 1) return { error: "release_id invalide" };
    if (!Number.isInteger(trackNumber) || trackNumber < 1) return { error: "track_number invalide" };
    const release = await env.DB.prepare("SELECT user_uid, tracks FROM releases WHERE id = ?").bind(releaseId).first();
    if (!release || (ownerUid && release.user_uid !== ownerUid)) return { error: "Sortie non trouvée", status: 404 };
    const tracks = safeJsonParse(release.tracks, []);
    if (Array.isArray(tracks) && tracks.length && trackNumber > tracks.length) {
      return { error: `Cette sortie n'a que ${tracks.length} piste(s)` };
    }
    fields.release_id = releaseId;
    fields.track_number = trackNumber;
  }

  if (data.credits !== undefined) fields.credits = String(data.credits).trim().slice(0, 5000);
  if (data.category !== undefined) fields.category = String(data.category).trim().slice(0, 100);

  if (data.statut !== undefined) {
    const statut = String(data.statut).trim().toLowerCase();
    if (!CLIP_STATUTS.includes(statut)) return { error: `statut invalide (${CLIP_STATUTS.join(", ")})` };
    if (!isAdminUser && statut !== (current?.statut || "en attente")) {
      return { error: "Seul MMCP peut changer le statut.", status: 403 };
    }
    fields.statut = statut;
  }

  // Vidéo déjà envoyée via /api/upload/chunk (type=clips)
  if (data.url_video !== undefined) {
    const key = clipKeyFromUrl(data.url_video);
    const unchanged = current && key && key === clipKeyFromUrl(current.url_video);
    if (!key || (!isAdminUser && !unchanged && !key.startsWith(`clips/${actorUid}_`))) {
      return { error: "url_video invalide" };
    }
    fields.url_video = `/api/files/${encodeURIComponent(key)}`;
  }

  const thumbnailValue = data.thumbnail !== undefined ? data.thumbnail
    : data.thumbnail_url !== undefined ? data.thumbnail_url : data.thumbnailUrl;
  if (thumbnailValue !== undefined) {
    if (thumbnailValue === null || String(thumbnailValue).trim() === "") {
      fields.thumbnail = "";
    } else {
      const key = clipThumbnailKeyFromUrl(thumbnailValue);
      const unchanged = current && key && key === clipThumbnailKeyFromUrl(current.thumbnail);
      if (!key || (!isAdminUser && !unchanged && !key.startsWith(`clips/${actorUid}_`))) {
        return { error: "thumbnail invalide (jpg, jpeg, png ou webp)" };
      }
      fields.thumbnail = `/api/files/${encodeURIComponent(key)}`;
    }
  }
  return { fields };
}

// Envoi direct : limité par la taille maximale d'une requête Cloudflare (100 Mo en offre Free/Pro).
async function storeClipVideo(env, actorUid, file) {
  const ext = sanitizeFilenameExt(file.name, "");
  if (!CLIP_VIDEO_EXTS.includes(ext)) return { error: "Format vidéo accepté : mp4, mov ou webm" };
  const bucket = getBucket(env, "clips");
  if (!bucket) return { error: "Stockage R2 non configuré", status: 500 };
  const key = `clips/${actorUid}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${ext}`;
  await bucket.put(key, file.stream(), { httpMetadata: { contentType: getContentType(ext) } });
  return { url: `/api/files/${encodeURIComponent(key)}` };
}

async function storeClipThumbnail(env, actorUid, file) {
  const ext = sanitizeFilenameExt(file.name, "");
  if (!CLIP_THUMBNAIL_EXTS.includes(ext)) return { error: "Format miniature accepté : jpg, jpeg, png ou webp" };
  if (file.type && !String(file.type).startsWith("image/")) return { error: "La miniature doit être une image" };
  if (file.size > CLIP_THUMBNAIL_MAX_SIZE) return { error: "Miniature trop volumineuse (10 Mo maximum)", status: 413 };
  const bucket = getBucket(env, "clips");
  if (!bucket) return { error: "Stockage R2 non configuré", status: 500 };
  const key = `clips/${actorUid}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${ext}`;
  await bucket.put(key, file.stream(), { httpMetadata: { contentType: getContentType(ext) } });
  return { url: `/api/files/${encodeURIComponent(key)}` };
}

// Supprime la vidéo de R2 seulement si plus aucun clip ne l'utilise.
async function deleteClipVideoIfUnused(env, urlVideo) {
  const key = clipKeyFromUrl(urlVideo);
  if (!key) return;
  const used = await env.DB.prepare("SELECT 1 AS ok FROM clips WHERE url_video = ?").bind(urlVideo).first();
  const bucket = getBucket(env, "clips");
  if (!used && bucket) await bucket.delete(key).catch(err => console.error("Clip R2 delete:", key, err));
}

async function deleteClipThumbnailIfUnused(env, urlThumbnail) {
  const key = clipThumbnailKeyFromUrl(urlThumbnail);
  if (!key) return;
  const used = await env.DB.prepare("SELECT 1 AS ok FROM clips WHERE thumbnail = ?").bind(urlThumbnail).first();
  const bucket = getBucket(env, "clips");
  if (!used && bucket) await bucket.delete(key).catch(err => console.error("Miniature R2 delete:", key, err));
}

async function createClip(env, actorUid, ownerUid, request, isAdminUser = false) {
  const { data, file, thumbnailFile } = await readClipPayload(request);
  if (!file && !data.url_video) return corsJson({ error: "Vidéo manquante (file ou url_video)" }, 400);

  const { fields, error, status } = await checkClipFields(env, data, { ownerUid, actorUid, isAdminUser });
  if (error) return corsJson({ error }, status || 400);

  if (file) {
    const stored = await storeClipVideo(env, actorUid, file);
    if (stored.error) return corsJson({ error: stored.error }, stored.status || 400);
    fields.url_video = stored.url;
  }
  if (thumbnailFile) {
    const stored = await storeClipThumbnail(env, actorUid, thumbnailFile);
    if (stored.error) return corsJson({ error: stored.error }, stored.status || 400);
    fields.thumbnail = stored.url;
  }
  const now = new Date().toISOString();
  fields.statut = fields.statut || "en attente";
  fields.created_at = now;
  fields.updated_at = now;

  const cols = Object.keys(fields);
  const result = await env.DB.prepare(`INSERT INTO clips (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`)
    .bind(...cols.map(c => fields[c])).run();
  return corsJson({ success: true, id: result.meta.last_row_id }, 201);
}

async function patchClip(env, actorUid, ownerUid, clipId, request, isAdminUser = false) {
  const current = await findClip(env, clipId, { ownerUid, includeOrphans: !ownerUid });
  if (!current) return corsJson({ error: "Clip non trouvé" }, 404);

  const { data, file, thumbnailFile } = await readClipPayload(request);
  const { fields, error, status } = await checkClipFields(env, data, { current, ownerUid, actorUid, isAdminUser });
  if (error) return corsJson({ error }, status || 400);

  if (file) {
    const stored = await storeClipVideo(env, actorUid, file);
    if (stored.error) return corsJson({ error: stored.error }, stored.status || 400);
    fields.url_video = stored.url;
  }
  if (thumbnailFile) {
    const stored = await storeClipThumbnail(env, actorUid, thumbnailFile);
    if (stored.error) return corsJson({ error: stored.error }, stored.status || 400);
    fields.thumbnail = stored.url;
  }

  // Une nouvelle vidéo envoyée par l'artiste repasse en vérification
  const newVideo = fields.url_video && fields.url_video !== current.url_video;
  const newThumbnail = fields.thumbnail !== undefined &&
    clipThumbnailKeyFromUrl(fields.thumbnail) !== clipThumbnailKeyFromUrl(current.thumbnail);
  if (!isAdminUser && newVideo) fields.statut = "en attente";

  if (!Object.keys(fields).length) return corsJson({ error: "Rien à modifier" }, 400);
  fields.updated_at = new Date().toISOString();
  const cols = Object.keys(fields);
  await env.DB.prepare(`UPDATE clips SET ${cols.map(c => `${c} = ?`).join(", ")} WHERE id = ?`)
    .bind(...cols.map(c => fields[c]), clipId).run();
  if (newVideo) await deleteClipVideoIfUnused(env, current.url_video);
  if (newThumbnail) await deleteClipThumbnailIfUnused(env, current.thumbnail);
  return corsJson({ success: true });
}

async function deleteClip(env, clipId) {
  const row = await env.DB.prepare("SELECT url_video, thumbnail FROM clips WHERE id = ?").bind(clipId).first();
  if (!row) return corsJson({ error: "Clip non trouvé" }, 404);
  await env.DB.prepare("DELETE FROM clips WHERE id = ?").bind(clipId).run();
  await deleteClipVideoIfUnused(env, row.url_video);
  await deleteClipThumbnailIfUnused(env, row.thumbnail);
  return corsJson({ success: true });
}

// ============================================================================
// UPLOAD & SERVEUR DE FICHIERS R2
// ============================================================================

async function uploadFile(env, userId, type, request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!file || typeof file === "string") {
      return corsJson({ error: "Aucun fichier fourni" }, 400);
    }

    const filename = file.name || "fichier";
    const ext = sanitizeFilenameExt(filename, "bin");
    const safeType = String(type || "file").replace(/[^a-z0-9_-]/gi, "").toLowerCase() || "file";
    const key = `${safeType}/${userId}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${ext}`;

    const bucket = getBucket(env, safeType);
    if (!bucket) {
      return corsJson({ error: "Stockage R2 non configuré" }, 500);
    }

    await bucket.put(key, file.stream(), {
      httpMetadata: { contentType: file.type || getContentType(ext) },
    });

    const url = `/api/files/${encodeURIComponent(key)}`;
    return corsJson({
      success: true,
      key,
      url,
      fileUrl: url,
      name: filename,
      size: file.size || 0
    }, 201);
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function uploadChunk(env, userId, request) {
  try {
    const formData = await request.formData();
    const chunk = formData.get("chunk");
    const uploadId = String(formData.get("uploadId") || "").replace(/[^a-z0-9_-]/gi, "");
    const chunkIndex = Number(formData.get("chunkIndex"));
    const type = String(formData.get("type") || "track").replace(/[^a-z0-9_-]/gi, "").toLowerCase();

    if (!chunk || !uploadId || !Number.isFinite(chunkIndex)) {
      return corsJson({ error: "Paramètres de chunk invalides" }, 400);
    }

    const bucket = getBucket(env, type);
    if (!bucket) return corsJson({ error: "Stockage R2 non configuré" }, 500);

    const chunkKey = `chunks/${userId}/${uploadId}/${String(chunkIndex).padStart(6, "0")}`;
    await bucket.put(chunkKey, chunk.stream());
    return corsJson({ success: true, chunkIndex });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function completeChunkUpload(env, userId, request) {
  try {
    const data = await readRequestJson(request);
    const uploadId = String(data.uploadId || "").replace(/[^a-z0-9_-]/gi, "");
    const totalChunks = Number(data.totalChunks || 0);
    const filename = String(data.filename || "file.bin");
    const type = String(data.type || "track").replace(/[^a-z0-9_-]/gi, "").toLowerCase();

    if (!uploadId || totalChunks <= 0) {
      return corsJson({ error: "Paramètres d'assemblage invalides" }, 400);
    }

    const bucket = getBucket(env, type);
    if (!bucket) return corsJson({ error: "Stockage R2 non configuré" }, 500);

    const ext = sanitizeFilenameExt(filename, "bin");
    const finalKey = `${type}/${userId}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${ext}`;
    const chunkKeys = [];
    let totalLen = 0;

    // 1) Vérifie que tous les chunks existent et calcule la taille totale (sans rien charger en mémoire)
    for (let start = 0; start < totalChunks; start += 6) {
      const keys = [];
      for (let i = start; i < Math.min(start + 6, totalChunks); i++) {
        keys.push(`chunks/${userId}/${uploadId}/${String(i).padStart(6, "0")}`);
      }
      const heads = await Promise.all(keys.map((key) => bucket.head(key)));
      for (let j = 0; j < heads.length; j++) {
        if (!heads[j]) {
          return corsJson({ error: `Chunk manquant : ${start + j}` }, 400);
        }
        chunkKeys.push(keys[j]);
        totalLen += heads[j].size;
      }
    }

    // 2) Assemble en streaming : les chunks sont enchaînés directement vers R2
    //    (l'ancienne version chargeait tout le fichier en RAM, ce qui dépassait la limite du Worker sur les gros fichiers audio)
    const { readable, writable } = new FixedLengthStream(totalLen);

    const pipePromise = (async () => {
      try {
        for (const chunkKey of chunkKeys) {
          const obj = await bucket.get(chunkKey);
          if (!obj) throw new Error(`Chunk manquant : ${chunkKey}`);
          await obj.body.pipeTo(writable, { preventClose: true });
        }
        await writable.close();
      } catch (err) {
        await writable.abort(err).catch(() => { });
        throw err;
      }
    })();

    const putPromise = bucket.put(finalKey, readable, {
      httpMetadata: { contentType: data.contentType || getContentType(ext) }
    });

    await Promise.all([putPromise, pipePromise]);

    // 3) Nettoyage des chunks (suppression groupée, 1000 clés max par appel)
    for (let i = 0; i < chunkKeys.length; i += 1000) {
      await bucket.delete(chunkKeys.slice(i, i + 1000)).catch(() => { });
    }

    const url = `/api/files/${encodeURIComponent(finalKey)}`;
    return corsJson({ success: true, key: finalKey, url, fileUrl: url, name: filename, size: totalLen });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

async function deleteAdminFeedback(env, path, url) {
  try {
    // Retrouve la table des feedbacks (gérée dans routes/feedback.js)
    const tableRow = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('feedback', 'feedbacks') ORDER BY name LIMIT 1"
    ).first();
    if (!tableRow?.name) return corsJson({ error: "Table de feedback introuvable" }, 404);
    const table = tableRow.name; // valeur issue de sqlite_master, pas de l'utilisateur

    const id = decodeURIComponent(path.replace(/^\/api\/admin\/feedback\/?/, ""));

    // DELETE /api/admin/feedback?all=true -> supprime tous les feedbacks
    if (!id) {
      if (url?.searchParams?.get("all") !== "true") {
        return corsJson({ error: "Identifiant du feedback manquant (ou ?all=true pour tout supprimer)" }, 400);
      }
      const res = await env.DB.prepare(`DELETE FROM ${table}`).run();
      return corsJson({ success: true, deleted: res?.meta?.changes ?? 0 });
    }

    const res = await env.DB.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(id).run();
    if (!res?.meta?.changes) return corsJson({ error: "Feedback non trouvé" }, 404);
    return corsJson({ success: true, deleted: res.meta.changes });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}

// drive/, document/ et storage/ ne sont servis qu'avec une URL signée et temporaire.
function isPrivateFileKey(key) {
  return /^(drive|document|storage|contracts?|contract-signature)\//.test(key);
}

async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(signature), b => b.toString(16).padStart(2, "0")).join("");
}

function fileSigningSecret(env) {
  return env.FILE_URL_SECRET || env.UNSUB_SECRET || "";
}

// Ajoute ?exp&sig (valable 1 à 2 h) si la clé commence par l'un des préfixes autorisés pour cette liste.
async function signFileUrl(env, fileUrl, prefixes) {
  const marker = "/api/files/";
  const index = String(fileUrl || "").indexOf(marker);
  const secret = fileSigningSecret(env);
  if (index === -1 || !secret) return fileUrl;

  const base = String(fileUrl).split(/[?#]/)[0];
  let key = base.slice(index + marker.length);
  try { key = decodeURIComponent(key); } catch { }
  if (!prefixes.some(prefix => key.startsWith(prefix))) return fileUrl;

  const exp = (Math.ceil(Date.now() / 3600000) + 1) * 3600;
  return `${base}?exp=${exp}&sig=${await hmacHex(secret, `file:${key}:${exp}`)}`;
}

async function signRows(env, rows, prefixes) {
  return Promise.all((rows || []).map(async row => ({ ...row, file_url: await signFileUrl(env, row.file_url, prefixes) })));
}

async function hasValidFileSignature(env, key, request) {
  const secret = fileSigningSecret(env);
  const params = new URL(request.url).searchParams;
  const exp = Number(params.get("exp"));
  if (!secret || !exp || exp * 1000 < Date.now()) return false;
  return params.get("sig") === await hmacHex(secret, `file:${key}:${exp}`);
}

async function serveFile(env, rawKey, request) {
  const candidates = new Set();
  const raw = String(rawKey || "").replace(/^\/+/, "");
  if (raw) candidates.add(raw);

  try {
    const decodedOnce = decodeURIComponent(raw).replace(/^\/+/, "");
    if (decodedOnce) candidates.add(decodedOnce);
    try {
      const decodedTwice = decodeURIComponent(decodedOnce).replace(/^\/+/, "");
      if (decodedTwice) candidates.add(decodedTwice);
    } catch { }
  } catch { }

  const buckets = [env.STORAGE, env.BUCKET, env.MEDIA_BUCKET, env.R2].filter(Boolean);
  let object = null;
  let matchedKey = raw;
  let matchedBucket = null;

  for (const candidate of candidates) {
    for (const bucket of buckets) {
      object = await bucket.get(candidate);
      if (object) {
        matchedKey = candidate;
        matchedBucket = bucket;
        break;
      }
    }
    if (object) break;
  }

  if (!object) {
    return corsJson({ error: "Fichier introuvable", key: raw }, 404);
  }

  const isPrivate = isPrivateFileKey(matchedKey);
  if (isPrivate && !(await hasValidFileSignature(env, matchedKey, request))) {
    return corsJson({ error: "Lien expiré ou accès non autorisé" }, 403);
  }

  const headers = new Headers(corsHeaders());
  if (isPrivate) headers.set("Referrer-Policy", "no-referrer");
  const ext = sanitizeFilenameExt(matchedKey, "bin");
  headers.set("Content-Type", object.httpMetadata?.contentType || getContentType(ext));
  if (matchedKey.startsWith("motion/")) {
    headers.set("X-Robots-Tag", "noindex");
  }
  headers.set("Cache-Control", isPrivate ? "private, max-age=3600" : "public, max-age=31536000");
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cross-Origin-Resource-Policy", "cross-origin");

  if (request.method === "HEAD") {
    headers.set("Content-Length", String(object.size || 0));
    return new Response(null, { status: 200, headers });
  }

  // Safari/iOS ne lit une vidéo que si le serveur répond aux requêtes partielles
  const range = matchedKey.startsWith("clips/") && /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("Range") || "");
  if (range && (range[1] || range[2])) {
    const size = object.size;
    const start = range[1] ? Number(range[1]) : Math.max(size - Number(range[2]), 0);
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end) {
      headers.set("Content-Range", `bytes */${size}`);
      return new Response(null, { status: 416, headers });
    }
    const part = await matchedBucket.get(matchedKey, { range: { offset: start, length: end - start + 1 } });
    headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
    headers.set("Content-Length", String(end - start + 1));
    return new Response(part.body, { status: 206, headers });
  }

  return new Response(object.body, { status: 200, headers });
}

// ============================================================================
// FORMATEURS D1 -> JSON FRONT-END
// ============================================================================

function formatUserRow(row, options = {}) {
  if (!row) return null;
  const result = {
    uid: row.uid,
    firstName: row.first_name || "",
    lastName: row.last_name || "",
    fullName: row.full_name || "",
    artistName: row.artist_name || "",
    email: row.email || "",
    address: row.address || "",
    city: row.city || "",
    postalCode: row.postal_code || "",
    iban: row.iban || "",
    photoURL: row.photo_url || null,
    photoUrl: row.photo_url || null,
    role: row.role || "user",
    planName: row.plan_name || null,
    subscriptionStatus: row.subscription_status || null,
    bio: row.bio || "",
    links: safeJsonParse(row.links, []),
    blockLitualAI: Boolean(row.block_litual_ai),
    block_litual_ai: row.block_litual_ai ? 1 : 0,
    totpEnabled: Boolean(row.totp_enabled),
    newsletterEnabled: Boolean(row.newsletter_enabled),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };

  if (options.includeTotpSecret) {
    result.totpSecret = row.totp_secret || null;
  }
  return result;
}

function formatEditorRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    artistId: row.artist_id,
    userUid: row.user_uid,
    theme: row.theme || null,
    customCss: row.custom_css || null,
    layout: safeJsonParse(row.layout_json, null),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function formatArtistRow(row, options = {}) {
  if (!row) return null;
  const result = {
    id: row.id,
    userUid: row.user_uid,
    name: row.name || "",
    bio: row.bio || "",
    photo: row.photo || null,
    bannerUrl: row.banner_url || null,
    banner_url: row.banner_url || null,
    logoUrl: row.logo_url || null,
    logo_url: row.logo_url || null,
    instagramUrl: row.instagram_url || null,
    spotifyUrl: row.spotify_url || null,
    appleMusicUrl: row.apple_music_url || null,
    deezerUrl: row.deezer_url || null,
    youtubeUrl: row.youtube_url || null,
    tidalUrl: row.tidal_url || null,
    amazonMusicUrl: row.amazon_music_url || null,
    tiktokUrl: row.tiktok_url || null,
    links: safeJsonParse(row.links, []),
    schemaJson: row.schema_json || null,
    isLabel: Boolean(row.is_label),
    createdAt: row.created_at
  };

  result.bio = row.bio || row.description || row.biographie || "";
  applyFieldDefs(result, row, ARTIST_FIELD_DEFS);
  // le champ `links` historique reste une liste ; schemaJson reste tel que stocké
  result.links = safeJsonParse(row.links, []);
  result.schemaJson = row.schema_json || null;

  if (options.includeYoutubeDetails) {
    result.youtubeConnected = Boolean(row.youtube_refresh_token || row.youtube_channel_id);
    result.youtubeChannelId = row.youtube_channel_id || null;
    result.youtubeChannelName = row.youtube_channel_name || null;
    result.youtubeConnectedAt = row.youtube_connected_at || null;
  }
  return result;
}

/**
 * Formate une ligne D1 de la table `releases`.
 * FIX: Expose désormais `showOnMmcpCatalog` (vrai par défaut si la colonne est absente/null)
 * pour ne plus bloquer l'affichage dans `new.html`.
 */
function formatReleaseRow(row, options = {}) {
  if (!row) return null;
  const rawShowCatalog = row.show_on_mmcp_catalog !== undefined ? row.show_on_mmcp_catalog : row.showOnMmcpCatalog;
  const showOnMmcpCatalog = rawShowCatalog === undefined || rawShowCatalog === null
    ? true
    : Boolean(Number(rawShowCatalog));

  const coverUrl = row.cover_url ? absoluteMediaUrl(row.cover_url) : null;
  const animatedCoverUrl = row.animated_cover_url ? absoluteMediaUrl(row.animated_cover_url) : null;

  const result = {
    id: row.id,
    userUid: row.user_uid,
    title: row.title || "",
    artistName: row.artist_name || "",
    artist_name: row.artist_name || "",
    releaseType: row.release_type || row.type || "Single",
    release_type: row.release_type || row.type || "Single",
    genre: row.genre || row.primary_genre || "",
    subgenre: row.subgenre || row.secondary_genre || "",
    releaseDate: row.release_date || null,
    release_date: row.release_date || null,
    status: row.status || "en attente",
    coverUrl,
    cover_url: coverUrl,
    animatedCoverUrl,
    animated_cover_url: animatedCoverUrl,
    tracks: safeJsonParse(row.tracks, []),
    platforms: safeJsonParse(row.platforms, []),
    countries: safeJsonParse(row.countries, []),
    upc: row.upc || "",
    label: row.label || row.label_name || "",
    copyright: row.copyright || row.copyright_line_c || "",
    language: row.language || "",
    explicit: Boolean(row.explicit !== undefined ? row.explicit : (safeJsonParse(row.extra_json, {}) || {}).explicit),
    links: safeJsonParse(row.links || row.streaming_links, {}),
    schemaJson: row.schema_json || null,
    premiereSlug: row.premiere_slug || null,
    premiereIsActive: Boolean(row.premiere_is_active),
    showOnMmcpCatalog,
    show_on_mmcp_catalog: showOnMmcpCatalog ? 1 : 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };

  const extra = safeJsonParse(row.extra_json, {}) || {};
  if (extra && typeof extra === "object" && !Array.isArray(extra)) {
    if (extra.format !== undefined) result.format = extra.format;
  }
  result.type = row.type || row.release_type || "Single";

  applyFieldDefs(result, row, RELEASE_FIELD_DEFS);

  if (!options.includePremierePassword) {
    delete result.premierePassword;
    delete result.premiere_password;
    delete result.rejectedReason;
    delete result.rejected_reason;
  } else {
    result.premierePassword = row.premiere_password || null;
  }

  return result;
}