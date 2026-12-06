var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/index.js
function escapeHtml(value) {
  if (value === null || value === void 0) return "";
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
__name(escapeHtml, "escapeHtml");
function getSiteName(hostname) {
  const host = (hostname || "").toLowerCase();
  if (host === "play.morgannmusic.uk" || host.startsWith("play.")) return "Morgann Music Play";
  if (host === "link.morgannmusic.uk" || host.startsWith("link.")) return "Morgann Music Link";
  return "Morgann Music CP";
}
__name(getSiteName, "getSiteName");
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
__name(absoluteMediaUrl, "absoluteMediaUrl");
function sanitizeSchemaJson(rawSchema) {
  if (!rawSchema) return "";
  let clean = String(rawSchema).trim();
  if (!clean) return "";
  clean = clean.replace(/^<script[^>]*>/i, "").replace(/<\/script>$/i, "").trim();
  try {
    const parsed = JSON.parse(clean);
    return JSON.stringify(parsed);
  } catch (e) {
    return clean;
  }
}
__name(sanitizeSchemaJson, "sanitizeSchemaJson");
function generateReleaseOgHtml(release, currentUrl, domain, artistUser = null) {
  const siteName = getSiteName(domain);
  const releaseTitle = release?.title || "Sortie musicale";
  const artistName = release?.artist_name || "Artiste";
  const firstName = artistUser?.first_name || "";
  const lastName = artistUser?.last_name || "";
  const fullName = firstName || lastName ? `${firstName} ${lastName}`.trim() : artistName;
  const title = `${releaseTitle} de ${artistName} sur ${siteName}`;
  const description = `Ecoutez ${releaseTitle}, la sortie de ${artistName} sur ${siteName}`;
  let coverUrl = absoluteMediaUrl(release?.cover_url || release?.animated_cover_url, domain);
  if (!coverUrl) {
    coverUrl = "https://mm-cp.uk/assets/img/icons/sombre.png";
  }
  let schemaContent = sanitizeSchemaJson(release?.schema_json);
  if (!schemaContent) {
    const defaultSchema = {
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
    };
    schemaContent = JSON.stringify(defaultSchema);
  }
  const safeTitle = escapeHtml(title);
  const safeDescription = escapeHtml(description);
  const safeCoverUrl = escapeHtml(coverUrl);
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

    <meta property="og:type" content="music.album">
    <meta property="og:title" content="${safeTitle}">
    <meta property="og:description" content="${safeDescription}">
    <meta property="og:image" content="${safeCoverUrl}">
    <meta property="og:image:secure_url" content="${safeCoverUrl}">
    <meta property="og:url" content="${safeCurrentUrl}">
    <meta property="og:site_name" content="${safeSiteName}">
    <meta property="og:locale" content="fr_FR">

    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${safeTitle}">
    <meta name="twitter:description" content="${safeDescription}">
    <meta name="twitter:image" content="${safeCoverUrl}">

    <script type="application/ld+json">
${schemaContent}
    <\/script>
</head>
<body>
    <h1>${safeTitle}</h1>
    <p>${safeDescription}</p>
    <div>
      <img src="${safeCoverUrl}" alt="${safeTitle}" style="max-width:300px; display:block; margin-bottom:15px;">
      <h2>Nom d'artiste : ${safeArtistName}</h2>
      <h3>Artiste (Nom et Pr\xE9nom) : ${safeFullName}</h3>
    </div>
</body>
</html>`;
}
__name(generateReleaseOgHtml, "generateReleaseOgHtml");
function generateArtistOgHtml(artist, currentUrl, domain, latestRelease = null, artistUser = null) {
  const siteName = getSiteName(domain);
  const name = artist?.name || "Artiste";
  const firstName = artistUser?.first_name || "";
  const lastName = artistUser?.last_name || "";
  const fullName = firstName || lastName ? `${firstName} ${lastName}`.trim() : name;
  const title = `${name} sur ${siteName}`;
  const description = `D\xE9couvrez ${name}, artiste du label Morgann Music CP, regardez ca de plus pr\xE8s sur ${siteName}`;
  let photoUrl = absoluteMediaUrl(artist?.photo || artist?.logo_url || artist?.banner_url, domain);
  if (!photoUrl) {
    photoUrl = "https://mm-cp.uk/assets/img/icons/sombre.png";
  }
  const bannerUrl = absoluteMediaUrl(artist?.banner_url, domain);
  const latestReleaseTitle = latestRelease?.title || "Aucune sortie r\xE9cente";
  const latestReleaseCover = absoluteMediaUrl(latestRelease?.cover_url || latestRelease?.animated_cover_url, domain);
  let schemaContent = sanitizeSchemaJson(artist?.schema_json);
  if (!schemaContent) {
    const defaultSchema = {
      "@context": "https://schema.org",
      "@type": "MusicGroup",
      "name": name,
      "image": photoUrl,
      "url": currentUrl,
      "description": description
    };
    schemaContent = JSON.stringify(defaultSchema);
  }
  const safeTitle = escapeHtml(title);
  const safeDescription = escapeHtml(description);
  const safePhotoUrl = escapeHtml(photoUrl);
  const safeCurrentUrl = escapeHtml(currentUrl);
  const safeSiteName = escapeHtml(siteName);
  const safeName = escapeHtml(name);
  const safeFullName = escapeHtml(fullName);
  const safeBannerUrl = escapeHtml(bannerUrl);
  const safeLatestReleaseTitle = escapeHtml(latestReleaseTitle);
  const safeLatestReleaseCover = escapeHtml(latestReleaseCover);
  return `<!DOCTYPE html>
<html lang="fr">
<head>
    <meta charset="UTF-8">
    <title>${safeTitle}</title>
    <meta name="description" content="${safeDescription}">

    <meta property="og:type" content="profile">
    <meta property="og:title" content="${safeTitle}">
    <meta property="og:description" content="${safeDescription}">
    <meta property="og:image" content="${safePhotoUrl}">
    <meta property="og:image:secure_url" content="${safePhotoUrl}">
    <meta property="og:url" content="${safeCurrentUrl}">
    <meta property="og:site_name" content="${safeSiteName}">
    <meta property="og:locale" content="fr_FR">

    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${safeTitle}">
    <meta name="twitter:description" content="${safeDescription}">
    <meta name="twitter:image" content="${safePhotoUrl}">

    <script type="application/ld+json">
${schemaContent}
    <\/script>
</head>
<body>
    <h1>${safeTitle}</h1>
    <p>${safeDescription}</p>
    <div>
      ${safeBannerUrl ? `<img src="${safeBannerUrl}" alt="Banni\xE8re ${safeName}" style="max-width:100%; display:block; margin-bottom:15px;">` : ""}
      <img src="${safePhotoUrl}" alt="${safeName}" style="max-width:200px; display:block; margin-bottom:15px;">
      <h2>Nom d'artiste : ${safeName}</h2>
      <h3>Artiste (Nom et Pr\xE9nom) : ${safeFullName}</h3>
      <div style="margin-top:20px; border-top:1px solid #ccc; padding-top:10px;">
        <h4>Derni\xE8re sortie : ${safeLatestReleaseTitle}</h4>
        ${safeLatestReleaseCover ? `<img src="${safeLatestReleaseCover}" alt="${safeLatestReleaseTitle}" style="max-width:150px; display:block; margin-top:5px;">` : ""}
      </div>
    </div>
</body>
</html>`;
}
__name(generateArtistOgHtml, "generateArtistOgHtml");
var FIREBASE_JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
var cachedJwksMap = null;
var cachedJwksExpiry = 0;
var importedPublicKeyCache = /* @__PURE__ */ new Map();
var verifiedTokenCache = /* @__PURE__ */ new Map();
var userRoleCache = /* @__PURE__ */ new Map();
var ROLE_CACHE_TTL_MS = 3e4;
function base64UrlToUint8Array(base64Url) {
  const base64 = String(base64Url || "").replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(base64.length + (4 - base64.length % 4) % 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
__name(base64UrlToUint8Array, "base64UrlToUint8Array");
async function getFirebasePublicKeys() {
  const now = Date.now();
  if (cachedJwksMap && now < cachedJwksExpiry) {
    return cachedJwksMap;
  }
  const response = await fetch(FIREBASE_JWKS_URL, {
    cf: { cacheTtl: 3600, cacheEverything: true }
  });
  if (!response.ok) {
    throw new Error(`Impossible de r\xE9cup\xE9rer les cl\xE9s JWKS Firebase (${response.status})`);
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
  cachedJwksExpiry = now + Math.max(60, maxAgeSeconds) * 1e3;
  importedPublicKeyCache.clear();
  return cachedJwksMap;
}
__name(getFirebasePublicKeys, "getFirebasePublicKeys");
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
__name(getImportedFirebasePublicKey, "getImportedFirebasePublicKey");
async function extractUserId(request, env = {}) {
  const authHeader = request.headers.get("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  try {
    const token = authHeader.slice(7).trim();
    if (!token) return null;
    const nowMs = Date.now();
    const cachedAuth = verifiedTokenCache.get(token);
    if (cachedAuth && nowMs < cachedAuth.cacheUntil && Math.floor(nowMs / 1e3) < cachedAuth.exp) {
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
    const nowSec = Math.floor(nowMs / 1e3);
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
    if (!uid) return null;
    const projectId = env.FIREBASE_PROJECT_ID || env.VITE_FIREBASE_PROJECT_ID || "";
    if (projectId) {
      if (payload.aud !== projectId) return null;
      if (payload.iss !== `https://securetoken.google.com/${projectId}`) return null;
    } else if (typeof payload.iss !== "string" || !payload.iss.startsWith("https://securetoken.google.com/")) {
      return null;
    }
    const jwks = await getFirebasePublicKeys();
    const jwk = jwks?.[header.kid];
    if (!jwk) return null;
    const cryptoKey = await getImportedFirebasePublicKey(header.kid, jwk).catch(() => null);
    if (!cryptoKey) {
      return null;
    }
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
      cacheUntil: Math.min(nowMs + 6e4, payload.exp * 1e3)
    });
    return uid;
  } catch (err) {
    console.error("Erreur v\xE9rification JWT Firebase:", err);
    return null;
  }
}
__name(extractUserId, "extractUserId");
async function isAdmin(env, uid) {
  if (!uid || !env?.DB) return false;
  const now = Date.now();
  const cached = userRoleCache.get(uid);
  if (cached && now < cached.expiresAt) {
    return cached.role === "admin";
  }
  const row = await env.DB.prepare("SELECT role FROM users WHERE uid = ?").bind(uid).first();
  const role = row?.role || "artist";
  if (userRoleCache.size > 300) {
    userRoleCache.clear();
  }
  userRoleCache.set(uid, { role, expiresAt: now + ROLE_CACHE_TTL_MS });
  return role === "admin";
}
__name(isAdmin, "isAdmin");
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
__name(isAllowedProxyUrl, "isAllowedProxyUrl");
function makeConversationTitle(input) {
  const raw = String(input || "").replace(/\s+/g, " ").trim();
  if (!raw) return "Nouvelle conversation";
  const cleaned = raw.replace(/[^\p{L}\p{N}\s-]/gu, "").trim();
  const words = cleaned.split(/\s+/).filter(Boolean).slice(0, 5);
  if (!words.length) return "Nouvelle conversation";
  const title = words.join(" ");
  return title.length > 42 ? `${title.slice(0, 39).trim()}\u2026` : title;
}
__name(makeConversationTitle, "makeConversationTitle");
async function isLitualBlockedForUser(env, uid) {
  if (!uid) return false;
  const row = await env.DB.prepare("SELECT block_litual_ai FROM users WHERE uid = ?").bind(uid).first();
  return Boolean(row && row.block_litual_ai === 1);
}
__name(isLitualBlockedForUser, "isLitualBlockedForUser");
async function listUserLitualConversations(env, uid) {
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
  const messagesByConv = /* @__PURE__ */ new Map();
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
__name(listUserLitualConversations, "listUserLitualConversations");
async function createUserLitualConversation(env, uid, payload = {}) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const title = String(payload.title || makeConversationTitle(payload.first_message || payload.initial_message || "Nouvelle conversation")).trim();
  const firstMessage = payload.first_message || payload.initial_message || "";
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
__name(createUserLitualConversation, "createUserLitualConversation");
async function getUserLitualConversation(env, uid, conversationId) {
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
__name(getUserLitualConversation, "getUserLitualConversation");
async function renameUserLitualConversation(env, uid, conversationId, payload = {}) {
  const title = String(payload.title || "").trim();
  if (!title) return corsJson({ error: "Titre invalide" }, 400);
  const conversation = await env.DB.prepare(`
    SELECT id FROM litual_conversations WHERE id = ? AND user_uid = ?
  `).bind(conversationId, uid).first();
  if (!conversation) {
    return corsJson({ error: "Conversation introuvable" }, 404);
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  await env.DB.prepare(`
    UPDATE litual_conversations
    SET title = ?, updated_at = ?
    WHERE id = ? AND user_uid = ?
  `).bind(title, now, conversationId, uid).run();
  return corsJson({ success: true, title, updated_at: now });
}
__name(renameUserLitualConversation, "renameUserLitualConversation");
async function addUserLitualMessage(env, uid, conversationId, payload = {}) {
  const conversation = await env.DB.prepare(`
    SELECT id FROM litual_conversations WHERE id = ? AND user_uid = ?
  `).bind(conversationId, uid).first();
  if (!conversation) {
    return corsJson({ error: "Conversation introuvable" }, 404);
  }
  const role = String(payload.role || "user");
  const content = String(payload.content || "").trim();
  if (!content) {
    return corsJson({ error: "Contenu vide" }, 400);
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const result = await env.DB.prepare(`
    INSERT INTO litual_conversation_messages (conversation_id, role, content, created_at)
    VALUES (?, ?, ?, ?)
  `).bind(conversationId, role, content, now).run();
  await env.DB.prepare(`
    UPDATE litual_conversations
    SET updated_at = ?
    WHERE id = ?
  `).bind(now, conversationId).run();
  return corsJson({
    id: result.meta.last_row_id,
    conversation_id: conversationId,
    role,
    content,
    created_at: now
  }, 201);
}
__name(addUserLitualMessage, "addUserLitualMessage");
var analyticsTablesChecked = false;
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
      db.prepare(`CREATE INDEX IF NOT EXISTS idx_analytics_events_session ON analytics_events(session_id)`),
      db.prepare(`CREATE INDEX IF NOT EXISTS idx_analytics_sessions_started ON analytics_sessions(started_at)`),
      db.prepare(`CREATE INDEX IF NOT EXISTS idx_analytics_sessions_ended ON analytics_sessions(ended_at)`)
    ]);
    const alterStatements = [
      "ALTER TABLE analytics_sessions ADD COLUMN entry_page TEXT",
      "ALTER TABLE analytics_sessions ADD COLUMN ip_address TEXT",
      "ALTER TABLE analytics_sessions ADD COLUMN city TEXT",
      "ALTER TABLE analytics_sessions ADD COLUMN device_model TEXT"
    ];
    for (const sql of alterStatements) {
      try {
        await db.prepare(sql).run();
      } catch (e) {
      }
    }
    try {
      await db.prepare(`CREATE INDEX IF NOT EXISTS idx_analytics_sessions_ip ON analytics_sessions(ip_address)`).run();
    } catch (e) {
    }
    analyticsTablesChecked = true;
  } catch (err) {
    console.error("Erreur initialisation tables analytics:", err);
  }
}
__name(ensureAnalyticsTables, "ensureAnalyticsTables");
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
__name(extractClientIp, "extractClientIp");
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
    const stepOrder = Math.max(1, Math.min(500, Math.round(Number(payload.stepOrder ?? payload.step_order) || 1)));
    const durationSeconds = Math.max(0, Math.min(86400, Math.round(Number(payload.durationSeconds ?? payload.duration_seconds) || 0)));
    const deviceModel = String(payload.deviceModel || payload.device_model || "").trim().slice(0, 128) || "Non d\xE9tect\xE9";
    const ipAddress = extractClientIp(request);
    const country = String(request.cf?.country || request.headers.get("CF-IPCountry") || "UNKNOWN").toUpperCase().slice(0, 16);
    const city = String(request.cf?.city || request.headers.get("CF-IPCity") || "").trim().slice(0, 128) || "UNKNOWN";
    const now = (/* @__PURE__ */ new Date()).toISOString();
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
      const thirtyMinsAgo = new Date(Date.now() - 30 * 60 * 1e3).toISOString();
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
          device_model = CASE WHEN ?5 != 'Non d\xE9tect\xE9' THEN ?5 ELSE COALESCE(device_model, ?5) END,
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
    await env.DB.batch(statements);
    return new Response(null, { status: 204, headers: corsHeaders() });
  } catch (err) {
    console.error("Erreur handlePublicTrackVisit:", err);
    return corsJson({ error: err.message }, 500);
  }
}
__name(handlePublicTrackVisit, "handlePublicTrackVisit");
async function getAdminAnalytics(env, url) {
  try {
    await ensureAnalyticsTables(env.DB);
    const daysParam = Number(url.searchParams.get("days") || 30);
    const days = Number.isFinite(daysParam) && daysParam > 0 ? Math.min(365, Math.round(daysParam)) : 30;
    const sinceIso = new Date(Date.now() - days * 24 * 60 * 60 * 1e3).toISOString();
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
          GROUP_CONCAT(DISTINCT COALESCE(NULLIF(device_model, ''), 'Non d\xE9tect\xE9')) AS devices_concat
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
          started_at,
          ended_at,
          page_count,
          entry_page,
          exit_page
        FROM analytics_sessions
        WHERE started_at >= ?
        ORDER BY ended_at DESC
        LIMIT 60
      `).bind(sinceIso).all()
    ]);
    const recentSessions = sessionsRes.results || [];
    let journeys = [];
    if (recentSessions.length > 0) {
      const sessionIds = recentSessions.map((s) => s.session_id);
      const placeholders = sessionIds.map(() => "?").join(",");
      const { results: eventRows = [] } = await env.DB.prepare(`
        SELECT session_id, step_order, page_path, duration_seconds, created_at
        FROM analytics_events
        WHERE session_id IN (${placeholders})
        ORDER BY step_order ASC, id ASC
      `).bind(...sessionIds).all();
      const stepsBySession = /* @__PURE__ */ new Map();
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
      journeys = recentSessions.map((s) => {
        const steps = stepsBySession.get(s.session_id) || [];
        const totalDurationSeconds = steps.reduce((acc, item) => acc + (Number(item.durationSeconds) || 0), 0);
        return {
          sessionId: s.session_id,
          ipAddress: s.ip_address && s.ip_address !== "UNKNOWN" ? s.ip_address : "Inconnue",
          city: s.city && s.city !== "UNKNOWN" ? s.city : "",
          country: s.country || "UNKNOWN",
          deviceModel: s.device_model || "Non d\xE9tect\xE9",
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
    const ipGroups = (ipGroupsRes.results || []).map((row) => ({
      ipAddress: row.ip_address && row.ip_address !== "UNKNOWN" ? row.ip_address : "Inconnue",
      city: row.city || "",
      country: row.country || "UNKNOWN",
      sessionsCount: Number(row.sessions_count || 1),
      devices: row.devices_concat ? String(row.devices_concat).split(",").map((d) => d.trim()).filter(Boolean) : []
    }));
    return corsJson({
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
__name(getAdminAnalytics, "getAdminAnalytics");
async function clearAdminAnalytics(env) {
  try {
    await ensureAnalyticsTables(env.DB);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM analytics_events"),
      env.DB.prepare("DELETE FROM analytics_sessions")
    ]);
    return corsJson({ success: true });
  } catch (err) {
    console.error("Erreur clearAdminAnalytics:", err);
    return corsJson({ error: err.message }, 500);
  }
}
__name(clearAdminAnalytics, "clearAdminAnalytics");
function parseYoutubeState(rawState) {
  if (!rawState) return { artistId: null, userUid: null, returnUrl: null };
  try {
    const parsed = JSON.parse(rawState);
    if (parsed && typeof parsed === "object") {
      return {
        artistId: parsed.artistId || parsed.artist_id || null,
        userUid: parsed.userUid || parsed.user_uid || parsed.uid || null,
        returnUrl: parsed.returnUrl || parsed.return_url || null
      };
    }
  } catch (e) {
  }
  const stateValue = String(rawState).trim();
  return {
    artistId: /^\d+$/.test(stateValue) ? Number(stateValue) : null,
    userUid: !/^\d+$/.test(stateValue) && stateValue ? stateValue : null,
    returnUrl: null
  };
}
__name(parseYoutubeState, "parseYoutubeState");
async function handleYoutubeOAuthCallback(request, env, url) {
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const parsedState = parseYoutubeState(state);
  const fallbackBase = parsedState.returnUrl ? new URL(parsedState.returnUrl, "https://mm-cp.uk") : new URL("/portail/artiste.html", "https://mm-cp.uk");
  const redirectError = new URL(fallbackBase);
  redirectError.searchParams.set("youtube", "error");
  if (!code) {
    console.error("Code d'autorisation YouTube absent dans les param\xE8tres.");
    return Response.redirect(redirectError.toString(), 302);
  }
  const clientId = "666812685196-hgqruqvtlfgb5b5ac8c8fma96aag5trr.apps.googleusercontent.com";
  const redirectUri = "https://api.worker.mm-cp.uk/auth/youtube/callback";
  const clientSecret = env.YOUTUBE_CLIENT_SECRET;
  if (!clientSecret) {
    console.error("YOUTUBE_CLIENT_SECRET manquant dans les secrets du Worker.");
    return Response.redirect(redirectError.toString(), 302);
  }
  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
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
      console.error("Erreur r\xE9ponse Google Token:", tokenData);
      return Response.redirect(redirectError.toString(), 302);
    }
    const channelResponse = await fetch(
      "https://www.googleapis.com/youtube/v3/channels?mine=true&part=snippet,id",
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`
        }
      }
    );
    const channelData = await channelResponse.json().catch(() => ({}));
    if (!channelResponse.ok || !channelData.items || !channelData.items.length) {
      console.error("Erreur r\xE9cup\xE9ration cha\xEEne YouTube:", channelData);
      return Response.redirect(redirectError.toString(), 302);
    }
    const channelId = channelData.items[0].id;
    const channelName = channelData.items[0].snippet?.title || "Cha\xEEne YouTube";
    const channelUrl = channelId ? `https://www.youtube.com/channel/${channelId}` : null;
    const refreshToken = tokenData.refresh_token || null;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    let connectedArtist = null;
    if (parsedState.artistId) {
      connectedArtist = await env.DB.prepare("SELECT * FROM artists WHERE id = ?").bind(Number(parsedState.artistId)).first();
    }
    if (!connectedArtist && parsedState.userUid) {
      connectedArtist = await env.DB.prepare("SELECT * FROM artists WHERE user_uid = ? ORDER BY id ASC LIMIT 1").bind(parsedState.userUid).first();
    }
    if (!connectedArtist && !state) {
      connectedArtist = await env.DB.prepare("SELECT * FROM artists ORDER BY id ASC LIMIT 1").first();
    }
    if (connectedArtist) {
      const finalRefreshToken = refreshToken || connectedArtist.youtube_refresh_token || null;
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
      const successUrl = parsedState.returnUrl ? new URL(parsedState.returnUrl, "https://mm-cp.uk") : new URL("/portail/artiste.html", "https://mm-cp.uk");
      successUrl.searchParams.set("id", String(connectedArtist.id));
      successUrl.searchParams.set("youtube", "success");
      return Response.redirect(successUrl.toString(), 302);
    } else {
      const ownerUid = parsedState.userUid || "anonymous";
      const insertRes = await env.DB.prepare(`
        INSERT INTO artists (user_uid, name, youtube_refresh_token, youtube_channel_id, youtube_channel_name, youtube_url, youtube_connected_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(
        ownerUid,
        channelName,
        refreshToken,
        channelId,
        channelName,
        channelUrl,
        now,
        now
      ).run();
      const newId = insertRes.meta.last_row_id;
      const successUrl = parsedState.returnUrl ? new URL(parsedState.returnUrl, "https://mm-cp.uk") : new URL("/portail/artiste.html", "https://mm-cp.uk");
      successUrl.searchParams.set("id", String(newId));
      successUrl.searchParams.set("youtube", "success");
      return Response.redirect(successUrl.toString(), 302);
    }
  } catch (error) {
    console.error("Exception callback YouTube:", error);
    return Response.redirect(redirectError.toString(), 302);
  }
}
__name(handleYoutubeOAuthCallback, "handleYoutubeOAuthCallback");
var index_default = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\.html$/i, "").replace(/\/$/, "");
    const hostname = url.hostname.toLowerCase();
    const method = request.method;
    if (method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          ...corsHeaders(),
          "Access-Control-Max-Age": "86400"
        }
      });
    }
    if (method === "GET" && path === "/auth/youtube/callback") {
      return await handleYoutubeOAuthCallback(request, env, url);
    }
    const isLinkDomain = hostname === "link.morgannmusic.uk";
    const isPlayDomain = hostname === "play.morgannmusic.uk";
    const isMmCpDomain = hostname === "mm-cp.uk" || hostname === "www.mm-cp.uk";
    const isReleasePage = isLinkDomain && path === "/sortie" || isPlayDomain && path === "/sortie" || isMmCpDomain && path === "/catalogue/sortie";
    const isArtistPage = isLinkDomain && path === "/artiste" || isPlayDomain && path === "/artiste" || isMmCpDomain && path === "/catalogue/artiste";
    if (!url.pathname.startsWith("/api/") && !isReleasePage && !isArtistPage) {
      return fetch(request);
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
              console.error("Erreur g\xE9n\xE9ration HTML OG Release Bot:", e);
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
              console.error("Erreur g\xE9n\xE9ration HTML OG Artist Bot:", e);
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
      return fetch(request);
    }
    try {
      if (method === "GET") {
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
          return await getAllReleases(env, url);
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
        if (path.startsWith("/api/files/")) {
          const rawKey = path.replace("/api/files/", "");
          return await serveFile(env, rawKey);
        }
        if (path.match(/^\/api\/artists\/(.+)$/)) {
          const param = decodeURIComponent(path.split("/").pop());
          const artist = await env.DB.prepare(
            "SELECT * FROM artists WHERE id = ? OR LOWER(name) = LOWER(?)"
          ).bind(param, param).first();
          if (!artist) return corsJson({ error: "Artiste non trouv\xE9" }, 404);
          return corsJson(formatArtistRow(artist));
        }
        if (path.match(/^\/api\/releases\/\d+$/)) {
          const releaseId = path.split("/").pop();
          return await getPublicRelease(env, releaseId);
        }
      }
      if (method === "POST" && path === "/api/stats") {
        return await handlePublicTrackVisit(env, request);
      }
      if (method === "POST" && path === "/api/newsletter/subscribe") {
        return await handlePublicNewsletterSubscribe(env, request, ctx);
      }
      if (method === "POST" && (path === "/api/messages" || path === "/api/admin/messages")) {
        return await createMessage(env, request, ctx);
      }
      const userId = await extractUserId(request, env);
      if (!userId) {
        return corsJson({ error: "Authentification requise" }, 401);
      }
      const isAdminUser = await isAdmin(env, userId);
      if (path.startsWith("/api/admin/")) {
        if (!isAdminUser) {
          return corsJson({ error: "Acc\xE8s administrateur requis" }, 403);
        }
        if (path === "/api/admin/analytics") {
          if (method === "GET") return await getAdminAnalytics(env, url);
          if (method === "DELETE") return await clearAdminAnalytics(env);
        }
        if (method === "GET" && path === "/api/admin/releases") {
          return await getAllReleases(env, url);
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
        if (method === "GET" && (path === "/api/admin/newsletter-recipients" || path === "/api/admin/newsletter")) {
          return await handleGetNewsletterRecipients(env);
        }
        if (method === "POST" && path === "/api/admin/notifications/broadcast") {
          return await broadcastNotification(env, request, isAdminUser, ctx);
        }
        if (method === "GET" && path === "/api/admin/messages") {
          return await getAllMessages(env, userId, isAdminUser);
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
          return await createVersionSafe(env, request);
        }
        if (method === "PATCH" && path.match(/^\/api\/admin\/versions\/\d+$/)) {
          const versionId = path.split("/").pop();
          return await patchVersionSafe(env, versionId, request);
        }
        if (method === "GET" && path.match(/^\/api\/admin\/releases\/\d+$/)) {
          return await getAdminRelease(env, path, isAdminUser);
        }
        if ((method === "PATCH" || method === "PUT") && path.match(/^\/api\/admin\/releases\/\d+$/)) {
          return await adminPatchRelease(env, userId, request, path, ctx);
        }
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
        if (path === "/api/admin/direct-messages") {
          if (method === "GET") return await getAdminDirectMessages(env);
          if (method === "POST") return await createAdminDirectMessage(env, request, ctx);
        }
        return corsJson({ error: "Route admin non trouv\xE9e" }, 404);
      }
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
      if (method === "GET" && path === "/api/proxy-download") {
        const targetUrl = url.searchParams.get("url");
        if (!targetUrl) {
          return corsJson({ error: "URL cible manquante" }, 400);
        }
        if (!isAllowedProxyUrl(targetUrl)) {
          return corsJson({ error: "Domaine cible non autoris\xE9 par le proxy" }, 403);
        }
        try {
          const resp = await fetch(targetUrl);
          if (!resp.ok) {
            return corsJson({ error: `Erreur HTTP distante: ${resp.status}` }, resp.status);
          }
          const contentType = resp.headers.get("content-type") || "application/octet-stream";
          return new Response(resp.body, {
            headers: {
              ...corsHeaders(),
              "Content-Type": contentType
            }
          });
        } catch (err) {
          return corsJson({ error: `Erreur proxy: ${err.message}` }, 500);
        }
      }
      if (method === "POST" && path === "/api/send-email") {
        if (!isAdminUser) {
          return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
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
        if (!isAdminUser) return corsJson({ error: "Acc\xE8s administrateur requis" }, 403);
        return await createVersionSafe(env, request);
      }
      const versionMatch = path.match(/^\/api\/versions\/(\d+)$/);
      if (versionMatch) {
        if (!isAdminUser) return corsJson({ error: "Acc\xE8s administrateur requis" }, 403);
        const versionId = versionMatch[1];
        if (method === "PUT" || method === "PATCH") {
          return await patchVersionSafe(env, versionId, request);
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
        const uid = userPayoutsMatch[1];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (method === "GET") return await getUserPayoutsSafe(env, uid);
        if (method === "POST") return await createUserPayoutSafe(env, uid, request);
      }
      const userFinancesMatch = path.match(/^\/api\/users\/([^/]+)\/finances$/);
      if (userFinancesMatch) {
        const uid = userFinancesMatch[1];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (method === "GET") return await getUserFinancesSafe(env, uid);
        if (method === "POST") {
          return await createUserFinance(env, uid, request, isAdminUser, ctx);
        }
      }
      if (path === "/api/argent") {
        if (method === "GET") return await getAllArgent(env, userId, isAdminUser);
        if (method === "POST") {
          if (!isAdminUser) return corsJson({ error: "Acc\xE8s administrateur requis" }, 403);
          return await createArgent(env, userId, request, isAdminUser);
        }
      }
      const argentItemMatch = path.match(/^\/api\/argent\/(\d+)$/);
      if (argentItemMatch) {
        if (!isAdminUser) return corsJson({ error: "Acc\xE8s administrateur requis" }, 403);
        const argentId = argentItemMatch[1];
        if (method === "PATCH" || method === "PUT") return await patchArgent(env, userId, argentId, request, isAdminUser);
        if (method === "DELETE") return await deleteArgent(env, userId, argentId, isAdminUser);
      }
      const userDriveRootMatch = path.match(/^\/api\/users\/([^/]+)\/drive$/);
      if (userDriveRootMatch) {
        const uid = userDriveRootMatch[1];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (!await userHasDriveAccess(env, uid)) return corsJson({ error: "Le Drive est r\xE9serv\xE9 aux abonn\xE9s Pro et Future L\xE9gende." }, 403);
        if (method === "GET") return await listUserDrive(env, uid);
      }
      const userDriveFolderCreateMatch = path.match(/^\/api\/users\/([^/]+)\/drive\/folder$/);
      if (userDriveFolderCreateMatch) {
        const uid = userDriveFolderCreateMatch[1];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (!await userHasDriveAccess(env, uid)) return corsJson({ error: "Le Drive est r\xE9serv\xE9 aux abonn\xE9s Pro et Future L\xE9gende." }, 403);
        if (method === "POST") return await createUserDriveFolder(env, uid, request);
      }
      const userDriveUploadMatch = path.match(/^\/api\/users\/([^/]+)\/drive\/upload$/);
      if (userDriveUploadMatch) {
        const uid = userDriveUploadMatch[1];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (!await userHasDriveAccess(env, uid)) return corsJson({ error: "Le Drive est r\xE9serv\xE9 aux abonn\xE9s Pro et Future L\xE9gende." }, 403);
        if (method === "POST") return await uploadUserDriveFile(env, uid, request);
      }
      const userDriveItemMatch = path.match(/^\/api\/users\/([^/]+)\/drive\/([^/]+)$/);
      if (userDriveItemMatch) {
        const uid = userDriveItemMatch[1];
        const itemId = userDriveItemMatch[2];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (!await userHasDriveAccess(env, uid)) return corsJson({ error: "Le Drive est r\xE9serv\xE9 aux abonn\xE9s Pro et Future L\xE9gende." }, 403);
        if (method === "PATCH" || method === "PUT") return await updateUserDriveItem(env, uid, itemId, request);
        if (method === "DELETE") return await deleteUserDriveItem(env, uid, itemId);
      }
      const userGreenlistMatch = path.match(/^\/api\/users\/([^/]+)\/greenlist$/);
      if (userGreenlistMatch) {
        const uid = userGreenlistMatch[1];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (method === "GET") return await getUserGreenlist(env, uid);
        if (method === "POST") return await createUserGreenlist(env, uid, request, ctx);
      }
      const userGreenlistItemMatch = path.match(/^\/api\/users\/([^/]+)\/greenlist\/(\d+)$/);
      if (userGreenlistItemMatch) {
        const uid = userGreenlistItemMatch[1];
        const itemId = userGreenlistItemMatch[2];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (method === "PATCH" || method === "PUT") return await patchUserGreenlist(env, uid, itemId, request, isAdminUser, ctx);
        if (method === "DELETE") return await deleteUserGreenlist(env, uid, itemId, isAdminUser);
      }
      const userBlacklistMatch = path.match(/^\/api\/users\/([^/]+)\/blacklist$/);
      if (userBlacklistMatch) {
        const uid = userBlacklistMatch[1];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (method === "GET") return await getUserBlacklist(env, uid);
        if (method === "POST") return await createUserBlacklist(env, uid, request, ctx);
      }
      const userBlacklistItemMatch = path.match(/^\/api\/users\/([^/]+)\/blacklist\/(\d+)$/);
      if (userBlacklistItemMatch) {
        const uid = userBlacklistItemMatch[1];
        const itemId = userBlacklistItemMatch[2];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (method === "PATCH" || method === "PUT") return await patchUserBlacklist(env, uid, itemId, request, isAdminUser, ctx);
        if (method === "DELETE") return await deleteUserBlacklist(env, uid, itemId, isAdminUser);
      }
      const userNotificationReplyMatch = path.match(/^\/api\/users\/([^/]+)\/notifications\/(\d+)\/reply$/);
      if (userNotificationReplyMatch) {
        const uid = userNotificationReplyMatch[1];
        const notifId = userNotificationReplyMatch[2];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (method === "POST") return await replyToUserNotification(env, uid, notifId, request, ctx);
      }
      const userNotificationsReadAllMatch = path.match(/^\/api\/users\/([^/]+)\/notifications\/read-all$/);
      if (userNotificationsReadAllMatch) {
        const uid = userNotificationsReadAllMatch[1];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (method === "POST" || method === "PATCH" || method === "PUT") {
          return await markAllNotificationsRead(env, uid);
        }
      }
      const userNotificationsMatch = path.match(/^\/api\/users\/([^/]+)\/notifications$/);
      if (userNotificationsMatch) {
        const uid = userNotificationsMatch[1];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (method === "GET") return await getUserNotifications(env, uid);
        if (method === "POST") {
          if (!isAdminUser) return corsJson({ error: "Acc\xE8s administrateur requis" }, 403);
          return await createUserNotification(env, uid, request, ctx);
        }
      }
      const userNotificationItemMatch = path.match(/^\/api\/users\/([^/]+)\/notifications\/(\d+)$/);
      if (userNotificationItemMatch) {
        const uid = userNotificationItemMatch[1];
        const notifId = userNotificationItemMatch[2];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (method === "PATCH" || method === "PUT") return await patchUserNotification(env, uid, notifId, request);
        if (method === "DELETE") return await deleteUserNotification(env, uid, notifId);
      }
      if (method === "GET" && path === "/api/messages") {
        return await getAllMessages(env, userId, isAdminUser);
      }
      if (method === "GET" && path === "/api/me") {
        return await getMe(env, userId);
      }
      const userDocumentsMatch = path.match(/^\/api\/users\/([^/]+)\/documents(\/([^/]+))?$/);
      if (userDocumentsMatch) {
        const uid = userDocumentsMatch[1];
        const docId = userDocumentsMatch[3];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (method === "GET") return await getUserDocuments(env, uid);
        if (method === "POST") {
          if (!isAdminUser) return corsJson({ error: "Acc\xE8s administrateur requis" }, 403);
          return await createUserDocument(env, uid, request, isAdminUser, ctx);
        }
        if (method === "DELETE" && docId) return await deleteUserDocument(env, uid, docId);
      }
      const userLitualListMatch = path.match(/^\/api\/users\/([^/]+)\/litual-conversations$/);
      if (userLitualListMatch) {
        const uid = userLitualListMatch[1];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (!isAdminUser && await isLitualBlockedForUser(env, uid)) {
          return corsJson({ error: "L'acc\xE8s \xE0 Litual AI est bloqu\xE9 sur ce compte." }, 403);
        }
        if (method === "GET") return await listUserLitualConversations(env, uid);
        if (method === "POST") return await createUserLitualConversation(env, uid, await request.json().catch(() => ({})));
      }
      const userLitualItemMatch = path.match(/^\/api\/users\/([^/]+)\/litual-conversations\/([0-9]+)$/);
      if (userLitualItemMatch) {
        const uid = userLitualItemMatch[1];
        const conversationId = userLitualItemMatch[2];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (!isAdminUser && await isLitualBlockedForUser(env, uid)) {
          return corsJson({ error: "L'acc\xE8s \xE0 Litual AI est bloqu\xE9 sur ce compte." }, 403);
        }
        if (method === "GET") return await getUserLitualConversation(env, uid, conversationId);
        if (method === "PATCH" || method === "PUT") return await renameUserLitualConversation(env, uid, conversationId, await request.json().catch(() => ({})));
      }
      const userLitualMessagesMatch = path.match(/^\/api\/users\/([^/]+)\/litual-conversations\/([0-9]+)\/messages$/);
      if (userLitualMessagesMatch) {
        const uid = userLitualMessagesMatch[1];
        const conversationId = userLitualMessagesMatch[2];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (!isAdminUser && await isLitualBlockedForUser(env, uid)) {
          return corsJson({ error: "L'acc\xE8s \xE0 Litual AI est bloqu\xE9 sur ce compte." }, 403);
        }
        if (method === "POST") return await addUserLitualMessage(env, uid, conversationId, await request.json().catch(() => ({})));
      }
      if (method === "GET" && path === "/api/users") {
        return await listUsers(env, userId, isAdminUser);
      }
      if (method === "POST" && path === "/api/feats") {
        return await createFeat(env, userId, request);
      }
      const userMatch = path.match(/^\/api\/users\/([^/]+)$/);
      if (userMatch) {
        const uid = userMatch[1];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) {
          return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        }
        if (method === "GET") return await getUser(env, uid);
        if (method === "PUT") return await upsertUser(env, uid, request, isAdminUser);
        if (method === "PATCH") return await patchUser(env, uid, request, isAdminUser);
      }
      const userFinanceItemMatch = path.match(/^\/api\/users\/([^/]+)\/finances\/([^/]+)$/);
      if (userFinanceItemMatch) {
        const uid = userFinanceItemMatch[1];
        const financeId = userFinanceItemMatch[2];
        if (!isAdminUser && uid !== userId) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (method === "PATCH" || method === "PUT") return await patchUserFinance(env, uid, financeId, request, isAdminUser);
        if (method === "DELETE") return await deleteUserFinance(env, uid, financeId, isAdminUser);
      }
      const userTracksMatch = path.match(/^\/api\/users\/([^/]+)\/tracks$/);
      if (userTracksMatch) {
        const uid = userTracksMatch[1];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (method === "GET") return await getUserTracks(env, uid);
        if (method === "POST") return await createOrUpdateUserTrack(env, uid, request);
      }
      const userTrackMatch = path.match(/^\/api\/users\/([^/]+)\/tracks\/(.+)$/);
      if (userTrackMatch) {
        const uid = userTrackMatch[1];
        const trackId = decodeURIComponent(userTrackMatch[2]);
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (method === "DELETE") return await deleteUserTrack(env, uid, trackId);
      }
      const userPlaysMatch = path.match(/^\/api\/users\/([^/]+)\/plays$/);
      if (userPlaysMatch) {
        const uid = userPlaysMatch[1];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (method === "GET") return await getUserPlays(env, uid);
        if (method === "POST") return await recordUserPlay(env, uid, request);
      }
      const userArtistsMatch = path.match(/^\/api\/users\/([^/]+)\/artists$/);
      if (userArtistsMatch) {
        const uid = userArtistsMatch[1];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (method === "GET") return await getUserArtists(env, uid);
        if (method === "POST") return await createArtist(env, uid, request);
      }
      const userArtistEditorMatch = path.match(/^\/api\/users\/([^/]+)\/artists\/([^/]+)\/editor$/);
      if (userArtistEditorMatch) {
        const uid = userArtistEditorMatch[1];
        const artistId = userArtistEditorMatch[2];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (method === "PUT" || method === "PATCH") return await upsertArtistEditor(env, uid, artistId, request);
      }
      const userArtistMatch = path.match(/^\/api\/users\/([^/]+)\/artists\/([^/]+)$/);
      if (userArtistMatch) {
        const uid = userArtistMatch[1];
        const artistId = userArtistMatch[2];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (method === "GET") return await getArtist(env, uid, artistId, isAdminUser);
        if (method === "PATCH" || method === "PUT") return await patchArtist(env, uid, artistId, request, isAdminUser);
        if (method === "DELETE") return await deleteArtist(env, uid, artistId, isAdminUser);
      }
      const userReleasesMatch = path.match(/^\/api\/users\/([^/]+)\/releases$/);
      if (userReleasesMatch) {
        const uid = userReleasesMatch[1];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (method === "GET") return await getUserReleases(env, uid);
        if (method === "POST") return await createRelease(env, uid, request, ctx);
      }
      const userReleaseMatch = path.match(/^\/api\/users\/([^/]+)\/releases\/(\d+)$/);
      if (userReleaseMatch) {
        const uid = userReleaseMatch[1];
        const releaseId = userReleaseMatch[2];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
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
        const uid = userTracklistsMatch[1];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (method === "GET") return await getUserTracklists(env, uid);
        if (method === "POST") return await saveUserTracklists(env, uid, request);
      }
      const userEventsMatch = path.match(/^\/api\/users\/([^/]+)\/events$/);
      if (userEventsMatch) {
        const uid = userEventsMatch[1];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (method === "GET") return await getUserEvents(env, uid);
        if (method === "POST") return await saveUserEvents(env, uid, request);
      }
      const userFreeboardMatch = path.match(/^\/api\/users\/([^/]+)\/freeboard$/);
      if (userFreeboardMatch) {
        const uid = userFreeboardMatch[1];
        const isSelf = uid === userId;
        if (!isSelf && !isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
        if (method === "GET") return await getUserFreeboard(env, uid);
        if (method === "POST") return await saveUserFreeboard(env, uid, request);
      }
      return corsJson({ error: "Route non trouv\xE9e" }, 404);
    } catch (err) {
      console.error("Worker error:", err);
      return corsJson({ error: `Erreur interne: ${err.message}` }, 500);
    }
  }
};
var LISTE_PLATFORMES = [
  "7Digital",
  "ACRCloud",
  "Alibaba",
  "AliGenie",
  "Amazon Music",
  "Anghami",
  "AGEDI",
  "Akazoo",
  "Apple Music",
  "ITunes",
  "AMI Entertainment",
  "Audible Magic - Fulfillment360",
  "Audible Magic - Rights360",
  "Audiomack",
  "Ambients App",
  "AWA",
  "Boomplay",
  "Beatsource",
  "BMAT",
  "Claro M\xFAsica",
  "ClickNClear",
  "Deezer",
  "Dubset",
  "DISCO",
  "Google Play",
  "Curve",
  "Gaana",
  "Gracenote",
  "FLO",
  "Hungama",
  "IHeart",
  "IMI Mobile",
  "Jaxsta",
  "JioSaavn",
  "Discogs",
  "JOOX",
  "Kanjian",
  "KDigital Media",
  "KKBOX",
  "LINE Music",
  "Mixcloud",
  "Medianet",
  "MoodAgent",
  "MusicToday",
  "MELON",
  "NetEase Cloud Music",
  "Pandora",
  "Peloton",
  "PEX",
  "Play Network",
  "Pretzel Rocks",
  "Qobuz",
  "Qub Musique",
  "Rebelation",
  "Rockbot",
  "Roxi",
  "Resso",
  "Rhapsody",
  "Napster",
  "Rakuten",
  "Shazam",
  "Rakuten Music",
  "Slacker Radio",
  "Snapchat",
  "Spinlet",
  "Soundtrack Your Brand",
  "Sirius XM",
  "Soundtrack By Twitch",
  "Twitch",
  "Spotify",
  "Tencent",
  "Tidal",
  "Styngr",
  "Tesla Music",
  "TouchTunes",
  "Jazzed",
  "MyMelo",
  "Fan Label",
  "Soundhound",
  "Soundmouse",
  "Kuaishou",
  "Supernatural",
  "Grandpad",
  "Traxsource",
  "Triller",
  "TikTok",
  "Trackdrip",
  "United Media Agency (UMA)",
  "Yandex",
  "VEVO",
  "YouTube Music",
  "Zvooq",
  "EMusic",
  "Beat.no",
  "Clone Digital",
  "Music Reports",
  "Mythical Games",
  "JPay",
  "Adaptr",
  "Pinterest",
  "Samsung Music",
  "Bandcamp",
  "VKontakte",
  "Qishui Music",
  "Kwai",
  "Canva",
  "Musixmatch",
  "Soda Music"
];
var LISTE_PAYS = [
  "Afghanistan",
  "Aland Islands",
  "Albania",
  "Algeria",
  "American Samoa",
  "Andorra",
  "Angola",
  "Anguilla",
  "Antarctica",
  "Antigua And Barbuda",
  "Argentina",
  "Armenia",
  "Aruba",
  "Australia",
  "Austria",
  "Azerbaijan",
  "Bahamas",
  "Bahrain",
  "Bangladesh",
  "Barbados",
  "Belarus",
  "Belgium",
  "Belize",
  "Benin",
  "Bermuda",
  "Bhutan",
  "Bolivia",
  "Bosnia And Herzegovina",
  "Botswana",
  "Brazil",
  "Brunei Darussalam",
  "Bulgaria",
  "Burkina Faso",
  "Burundi",
  "Cambodia",
  "Cameroon",
  "Canada",
  "Cape Verde",
  "Cayman Islands",
  "Central African Republic",
  "Chad",
  "Chile",
  "China",
  "Colombia",
  "Comoros",
  "Congo",
  "Costa Rica",
  "Cote D'Ivoire",
  "Croatia",
  "Cuba",
  "Cyprus",
  "Czech Republic",
  "Denmark",
  "Djibouti",
  "Dominica",
  "Dominican Republic",
  "Ecuador",
  "Egypt",
  "El Salvador",
  "Equatorial Guinea",
  "Eritrea",
  "Estonia",
  "Ethiopia",
  "Fiji",
  "Finland",
  "France",
  "French Guiana",
  "French Polynesia",
  "Gabon",
  "Gambia",
  "Georgia",
  "Germany",
  "Ghana",
  "Gibraltar",
  "Greece",
  "Greenland",
  "Grenada",
  "Guadeloupe",
  "Guatemala",
  "Guinea",
  "Haiti",
  "Holy See (Vatican City State)",
  "Honduras",
  "Hong Kong",
  "Hungary",
  "Iceland",
  "India",
  "Indonesia",
  "Iran",
  "Iraq",
  "Ireland",
  "Israel",
  "Italy",
  "Jamaica",
  "Japan",
  "Jordan",
  "Kazakhstan",
  "Kenya",
  "Korea",
  "Kuwait",
  "Kyrgyzstan",
  "Latvia",
  "Lebanon",
  "Lesotho",
  "Liberia",
  "Libya",
  "Liechtenstein",
  "Lithuania",
  "Luxembourg",
  "Macao",
  "Macedonia",
  "Madagascar",
  "Malawi",
  "Malaysia",
  "Maldives",
  "Mali",
  "Malta",
  "Martinique",
  "Mauritania",
  "Mauritius",
  "Mayotte",
  "Mexico",
  "Moldova",
  "Monaco",
  "Mongolia",
  "Montenegro",
  "Morocco",
  "Mozambique",
  "Myanmar",
  "Namibia",
  "Nepal",
  "Netherlands",
  "New Caledonia",
  "New Zealand",
  "Nicaragua",
  "Niger",
  "Nigeria",
  "Norway",
  "Oman",
  "Pakistan",
  "Panama",
  "Papua New Guinea",
  "Paraguay",
  "Peru",
  "Philippines",
  "Poland",
  "Portugal",
  "Puerto Rico",
  "Qatar",
  "Reunion",
  "Romania",
  "Russian Federation",
  "Rwanda",
  "Saint Barthelemy",
  "Saint Lucia",
  "Samoa",
  "San Marino",
  "Saudi Arabia",
  "Senegal",
  "Serbia",
  "Seychelles",
  "Sierra Leone",
  "Singapore",
  "Slovakia",
  "Slovenia",
  "South Africa",
  "Spain",
  "Sri Lanka",
  "Sudan",
  "Suriname",
  "Sweden",
  "Switzerland",
  "Syrian Arab Republic",
  "Taiwan",
  "Tajikistan",
  "Tanzania",
  "Thailand",
  "Togo",
  "Trinidad And Tobago",
  "Tunisia",
  "Turkey",
  "Turkmenistan",
  "Uganda",
  "Ukraine",
  "United Arab Emirates",
  "United Kingdom",
  "United States",
  "Uruguay",
  "Uzbekistan",
  "Vanuatu",
  "Venezuela",
  "Viet Nam",
  "Yemen",
  "Zambia",
  "Zimbabwe"
];
function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Requested-With, X-HTTP-Method-Override"
  };
}
__name(corsHeaders, "corsHeaders");
function corsResponse(body, status = 200) {
  return new Response(body, { status, headers: corsHeaders() });
}
__name(corsResponse, "corsResponse");
function corsJson(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders(), "Content-Type": "application/json" }
  });
}
__name(corsJson, "corsJson");
function getBucket(env, type = "file") {
  const isMediaUpload = ["track", "atmos", "inst", "motion", "cover", "pochette", "lrics", "lyrics", "document", "logo", "storage"].includes(type);
  if (isMediaUpload) {
    return env.STORAGE || env.BUCKET || env.MEDIA_BUCKET || env.R2 || null;
  }
  return env.BUCKET || env.MEDIA_BUCKET || env.STORAGE || env.R2 || null;
}
__name(getBucket, "getBucket");
function getContentType(ext) {
  const map = {
    wav: "audio/wav",
    mp3: "audio/mpeg",
    flac: "audio/flac",
    m4a: "audio/mp4",
    caf: "audio/x-caf",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
    svg: "image/svg+xml",
    mp4: "video/mp4",
    mov: "video/quicktime",
    lrc: "text/plain",
    srt: "text/plain",
    txt: "text/plain",
    pdf: "application/pdf",
    doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    zip: "application/zip",
    json: "application/json"
  };
  return map[String(ext || "").toLowerCase()] || "application/octet-stream";
}
__name(getContentType, "getContentType");
function buildHtmlEmail({ firstName, title, message, actionUrl, senderLabel, attachmentUrl, attachmentName, canReply, requireAttach }) {
  const safeFirstName = escapeHtml(firstName);
  const safeTitle = escapeHtml(title);
  const safeMessage = escapeHtml(message);
  const safeActionUrl = escapeHtml(actionUrl);
  const fullAttachmentUrl = attachmentUrl ? escapeHtml(absoluteMediaUrl(attachmentUrl)) : "";
  const extraBadges = [];
  if (senderLabel) {
    extraBadges.push(`<p style="color: #789048; font-size: 12px; font-weight: 700; margin: 0 0 10px 0;">Exp\xE9diteur : ${escapeHtml(senderLabel)}</p>`);
  }
  if (fullAttachmentUrl) {
    extraBadges.push(`
      <div style="margin: 12px 0; padding: 10px 14px; background-color: #f4fce3; border: 1px solid #d8f5a2; border-radius: 14px;">
        <a href="${fullAttachmentUrl}" style="color: #2c3e10; font-weight: 700; font-size: 13px; text-decoration: none;">
          \u{1F4CE} Pi\xE8ce jointe : ${escapeHtml(attachmentName || "T\xE9l\xE9charger le fichier")}
        </a>
      </div>
    `);
  }
  if (canReply) {
    extraBadges.push(`
      <p style="color: #c2416c; font-size: 12px; font-weight: 700; margin: 10px 0 0 0;">
        \u21A9 Vous pouvez r\xE9pondre directement \xE0 ce message depuis votre portail${requireAttach ? " (pi\xE8ce jointe requise)" : ""}.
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
              <h2 style="color: #556b2f; font-size: 15px; margin: 0 0 25px 0; font-weight: 400; line-height: 1.4; font-family: sans-serif;">Vous avez re\xE7u un nouveau message ou une notification sur votre portail.</h2>
              <table border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color: #ffffff; border-radius: 24px; border: 1px solid #e0f0c0; text-align: left; margin-bottom: 20px;">
                <tr>
                  <td style="padding: 22px;">
                    ${extraBadges.join("")}
                    <h3 style="color: #FC8FB0; font-size: 18px; margin: 0 0 10px 0; font-weight: 800; font-family: sans-serif;">${safeTitle}</h3>
                    <p style="color: #3e2837; font-size: 14px; margin: 0 0 20px 0; line-height: 1.5; white-space: pre-line; font-family: sans-serif;">${safeMessage}</p>
                    <div style="text-align: center; margin-top: 15px;">
                      <a href="${safeActionUrl}" style="display: inline-block; background-color: #FC8FB0; color: #EAFFC6; text-decoration: none; padding: 12px 28px; border-radius: 50px; font-weight: 700; font-size: 14px; font-family: sans-serif;">${canReply ? "Voir et r\xE9pondre sur le portail" : "Voir en d\xE9tail"}</a>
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
              <p style="margin: 0 0 4px 0;">\xA9 Morgann Music CP \u2014 Tous droits r\xE9serv\xE9s.</p>
              <p style="margin: 0;">Cet e-mail automatique a \xE9t\xE9 envoy\xE9 suite \xE0 une activit\xE9 sur votre compte.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
__name(buildHtmlEmail, "buildHtmlEmail");
function buildNewsletterWelcomeEmail({ name }) {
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
              <h1 style="color: #2c3e10; font-size: 24px; font-weight: 800; margin: 0 0 10px 0; text-align: center; font-family: sans-serif;">Bienvenue ${safeName} ! \u{1F3B5}</h1>
              <p style="color: #556b2f; font-size: 15px; margin: 0 0 25px 0; text-align: center; font-weight: 500; font-family: sans-serif;">Merci de rejoindre la communaut\xE9 Morgann Music CP.</p>
              <table border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color: #ffffff; border-radius: 24px; border: 1px solid #e0f0c0; margin-bottom: 20px;">
                <tr>
                  <td style="padding: 25px;">
                    <h2 style="color: #FC8FB0; font-size: 17px; margin: 0 0 12px 0; font-weight: 800; font-family: sans-serif;">Que allez-vous recevoir ?</h2>
                    <p style="color: #3e2837; font-size: 14px; margin: 0 0 15px 0; line-height: 1.6; font-family: sans-serif;">
                      Vous recevrez d\xE9sormais directement dans votre bo\xEEte mail :
                    </p>
                    <ul style="color: #3e2837; font-size: 14px; margin: 0 0 20px 0; padding-left: 20px; line-height: 1.6; font-family: sans-serif;">
                      <li style="margin-bottom: 8px;">Les derni\xE8res actualit\xE9s et annonces de sorties du label.</li>
                      <li style="margin-bottom: 8px;">Des conseils exclusifs pour propulser votre carri\xE8re artistique.</li>
                      <li>Des avant-premi\xE8res et des surprises r\xE9serv\xE9es \xE0 nos abonn\xE9s.</li>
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
              <p style="margin: 0 0 4px 0;">\xA9 Morgann Music CP \u2014 Tous droits r\xE9serv\xE9s.</p>
              <p style="margin: 0;">Vous recevez cet e-mail suite \xE0 votre inscription sur notre site.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
__name(buildNewsletterWelcomeEmail, "buildNewsletterWelcomeEmail");
async function sendBrevoEmail(env, { toEmail, toName, subject, htmlContent, senderEmail, senderName, replyToEmail }) {
  if (!env.BREVO_API_KEY) {
    console.error("Cl\xE9 BREVO_API_KEY non disponible dans le Worker.");
    return false;
  }
  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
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
          name: "Support Morgann Music CP"
        },
        to: [{ email: toEmail, name: toName || toEmail }],
        subject,
        htmlContent,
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
    console.error("Erreur d'ex\xE9cution de la requ\xEAte Brevo :", err);
    return false;
  }
}
__name(sendBrevoEmail, "sendBrevoEmail");
async function sendEmailsInBatches(env, payloads, batchSize = 8) {
  let successCount = 0;
  for (let i = 0; i < payloads.length; i += batchSize) {
    const chunk = payloads.slice(i, i + batchSize);
    const results = await Promise.all(chunk.map((item) => sendBrevoEmail(env, item)));
    for (const ok of results) {
      if (ok) successCount++;
    }
  }
  return successCount;
}
__name(sendEmailsInBatches, "sendEmailsInBatches");
function scheduleBackgroundTask(ctx, promise) {
  if (ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil(promise.catch((err) => console.error("Background task error:", err)));
    return true;
  }
  return false;
}
__name(scheduleBackgroundTask, "scheduleBackgroundTask");
async function handlePublicNewsletterSubscribe(env, request, ctx) {
  try {
    const data = await request.json();
    const name = String(data.name || "").trim();
    const email = String(data.email || "").trim().toLowerCase();
    if (!email || !email.includes("@")) {
      return corsJson({ error: "Adresse e-mail invalide" }, 400);
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    try {
      await env.DB.prepare(`
        INSERT INTO newsletter (email, name, created_at)
        VALUES (?, ?, ?)
        ON CONFLICT(email) DO UPDATE SET name = COALESCE(?, name)
      `).bind(email, name || "Abonn\xE9", now, name || null).run();
    } catch (dbErr) {
      console.error("Erreur insertion table newsletter:", dbErr);
    }
    const htmlContent = buildNewsletterWelcomeEmail({ name: name || "cher abonn\xE9" });
    const subject = "Bienvenue dans la newsletter de Morgann Music CP ! \u{1F3B5}";
    const emailPromise = sendBrevoEmail(env, {
      toEmail: email,
      toName: name || email,
      subject,
      htmlContent
    });
    if (!scheduleBackgroundTask(ctx, emailPromise)) {
      await emailPromise;
    }
    return corsJson({ success: true, message: "Inscription r\xE9ussie et e-mail de bienvenue envoy\xE9." }, 201);
  } catch (err) {
    console.error("Erreur handlePublicNewsletterSubscribe:", err);
    return corsJson({ error: `Erreur interne: ${err.message}` }, 500);
  }
}
__name(handlePublicNewsletterSubscribe, "handlePublicNewsletterSubscribe");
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
    if (!toEmail || !subject || !htmlContent) {
      return corsJson({ success: false, error: "toEmail, subject ou htmlContent manquants" }, 400);
    }
    const sent = await sendBrevoEmail(env, {
      toEmail,
      toName: toEmail,
      subject,
      htmlContent,
      senderEmail,
      replyToEmail
    });
    if (!sent) {
      return corsJson({ success: false, error: "\xC9chec de l'envoi Brevo, v\xE9rifie la configuration de l'email" }, 500);
    }
    return corsJson({ success: true, message: "E-mail transactionnel envoy\xE9." }, 200);
  } catch (err) {
    console.error("Erreur handleSendTransactionalEmail:", err);
    return corsJson({ success: false, error: err.message }, 500);
  }
}
__name(handleSendTransactionalEmail, "handleSendTransactionalEmail");
async function handleAdminSendEmail(env, request, ctx) {
  try {
    const data = await request.json();
    const type = data.type;
    const subject = data.subject;
    const senderEmail = data.senderEmail || "notifications@mm-cp.uk";
    const replyToEmail = data.replyToEmail || "support@mm-cp.uk";
    const htmlContent = data.htmlContent;
    const recipients = data.recipients;
    if (!subject || !htmlContent) {
      return corsJson({ error: "Sujet ou contenu manquant" }, 400);
    }
    let targetEmails = [];
    if (type === "transactional") {
      if (Array.isArray(recipients)) {
        targetEmails = recipients;
      } else if (recipients === "all") {
        const { results } = await env.DB.prepare("SELECT email FROM users WHERE email IS NOT NULL AND email != ''").all();
        targetEmails = (results || []).map((u) => u.email);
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
      const combined = /* @__PURE__ */ new Set([
        ...(userRows || []).map((r) => r.email),
        ...(subRows || []).map((r) => r.email)
      ]);
      targetEmails = Array.from(combined);
    }
    const cleanedEmails = Array.from(new Set(
      targetEmails.map((e) => String(e || "").trim().toLowerCase()).filter((e) => e && e.includes("@"))
    ));
    if (cleanedEmails.length === 0) {
      return corsJson({ error: "Aucun destinataire valide trouv\xE9 pour cet envoi." }, 400);
    }
    const payloads = cleanedEmails.map((email) => ({
      toEmail: email,
      toName: email,
      subject,
      htmlContent,
      senderEmail,
      replyToEmail
    }));
    if (payloads.length > 5 && ctx && typeof ctx.waitUntil === "function") {
      scheduleBackgroundTask(ctx, sendEmailsInBatches(env, payloads, 8));
      return corsJson({ success: true, queuedCount: payloads.length, total: payloads.length });
    }
    const successCount = await sendEmailsInBatches(env, payloads, 8);
    return corsJson({ success: true, sentCount: successCount, total: payloads.length });
  } catch (err) {
    console.error("Erreur handleAdminSendEmail:", err);
    return corsJson({ error: err.message }, 500);
  }
}
__name(handleAdminSendEmail, "handleAdminSendEmail");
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
__name(handleGetNewsletterRecipients, "handleGetNewsletterRecipients");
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
__name(formatArgentRow, "formatArgentRow");
async function getAllArgent(env, userId, isAdminUser) {
  try {
    const { results } = isAdminUser ? await env.DB.prepare("SELECT * FROM argent ORDER BY date DESC, id DESC").all() : await env.DB.prepare("SELECT * FROM argent WHERE user_uid = ? ORDER BY date DESC, id DESC").bind(userId).all();
    return corsJson((results || []).map(formatArgentRow));
  } catch (err) {
    console.error("Erreur getAllArgent:", err);
    return corsJson([], 200);
  }
}
__name(getAllArgent, "getAllArgent");
async function createArgent(env, userId, request, isAdminUser) {
  try {
    const data = await request.json();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const type = data.type === "perte" ? "perte" : "gain";
    const montant = Math.abs(Number(data.montant || 0));
    const titre = String(data.titre || "").trim();
    const description = String(data.description || "").trim();
    const date = String(data.date || now.split("T")[0]).trim();
    if (!titre || montant <= 0 || !date) {
      return corsJson({ error: "Type, montant valide, titre et date requis" }, 400);
    }
    const res = await env.DB.prepare(`
      INSERT INTO argent (user_uid, type, montant, titre, description, date, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).bind(userId, type, montant, titre, description, date, now).run();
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
__name(createArgent, "createArgent");
async function patchArgent(env, userId, argentId, request, isAdminUser) {
  try {
    const data = await request.json();
    const type = data.type !== void 0 ? data.type === "perte" ? "perte" : "gain" : null;
    const montant = data.montant !== void 0 ? Math.abs(Number(data.montant)) : null;
    const titre = data.titre !== void 0 ? String(data.titre).trim() : null;
    const description = data.description !== void 0 ? String(data.description).trim() : null;
    const date = data.date !== void 0 ? String(data.date).trim() : null;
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
__name(patchArgent, "patchArgent");
async function deleteArgent(env, userId, argentId, isAdminUser) {
  try {
    await env.DB.prepare("DELETE FROM argent WHERE id = ?").bind(argentId).run();
    return corsJson({ success: true });
  } catch (err) {
    console.error("Erreur deleteArgent:", err);
    return corsJson({ error: err.message }, 500);
  }
}
__name(deleteArgent, "deleteArgent");
function formatGreenlistRow(row) {
  if (!row) return null;
  let links = [];
  try {
    links = JSON.parse(row.links || "[]");
  } catch (e) {
    links = row.links ? [row.links] : [];
  }
  return {
    id: row.id,
    userUid: row.user_uid,
    platform: row.platform,
    releaseId: row.release_id,
    releaseTitle: row.release_title,
    links,
    status: row.status || "Demand\xE9",
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}
__name(formatGreenlistRow, "formatGreenlistRow");
async function getUserGreenlist(env, uid) {
  try {
    const { results } = await env.DB.prepare(
      "SELECT * FROM greenlist WHERE user_uid = ? ORDER BY created_at DESC"
    ).bind(uid).all();
    return corsJson((results || []).map(formatGreenlistRow));
  } catch (err) {
    return corsJson([], 200);
  }
}
__name(getUserGreenlist, "getUserGreenlist");
async function getAllGreenlist(env) {
  try {
    const { results } = await env.DB.prepare("SELECT * FROM greenlist ORDER BY created_at DESC").all();
    return corsJson((results || []).map(formatGreenlistRow));
  } catch (err) {
    return corsJson([], 200);
  }
}
__name(getAllGreenlist, "getAllGreenlist");
async function createUserGreenlist(env, uid, request, ctx) {
  try {
    const data = await request.json();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const platform = data.platform || "";
    const releaseId = data.releaseId || "";
    const releaseTitle = data.releaseTitle || "";
    const links = JSON.stringify(Array.isArray(data.links) ? data.links : data.link ? [data.link] : []);
    const status = data.status || "Demand\xE9";
    const res = await env.DB.prepare(`
      INSERT INTO greenlist (user_uid, platform, release_id, release_title, links, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(uid, platform, releaseId, releaseTitle, links, status, now, now).run();
    await sendNotification(
      env,
      ctx,
      uid,
      "Demande GreenList enregistr\xE9e",
      `Votre demande GreenList pour "${releaseTitle || platform}" a \xE9t\xE9 enregistr\xE9e avec le statut "${status}".`,
      "greenlist",
      "/liste.html"
    );
    return corsJson({ id: res.meta.last_row_id, success: true }, 201);
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}
__name(createUserGreenlist, "createUserGreenlist");
async function patchUserGreenlist(env, uid, itemId, request, isAdminUser, ctx) {
  try {
    const data = await request.json();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    await env.DB.prepare(`
      UPDATE greenlist
      SET status = COALESCE(?, status),
          links = COALESCE(?, links),
          platform = COALESCE(?, platform),
          updated_at = ?
      WHERE id = ? AND (user_uid = ? OR ? = 1)
    `).bind(
      data.status || null,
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
__name(patchUserGreenlist, "patchUserGreenlist");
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
__name(deleteUserGreenlist, "deleteUserGreenlist");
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
    status: row.status || "Demand\xE9",
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}
__name(formatBlacklistRow, "formatBlacklistRow");
async function getUserBlacklist(env, uid) {
  try {
    const { results } = await env.DB.prepare(
      "SELECT * FROM blacklist WHERE user_uid = ? ORDER BY created_at DESC"
    ).bind(uid).all();
    return corsJson((results || []).map(formatBlacklistRow));
  } catch (err) {
    return corsJson([], 200);
  }
}
__name(getUserBlacklist, "getUserBlacklist");
async function getAllBlacklist(env) {
  try {
    const { results } = await env.DB.prepare("SELECT * FROM blacklist ORDER BY created_at DESC").all();
    return corsJson((results || []).map(formatBlacklistRow));
  } catch (err) {
    return corsJson([], 200);
  }
}
__name(getAllBlacklist, "getAllBlacklist");
async function createUserBlacklist(env, uid, request, ctx) {
  try {
    const data = await request.json();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const platform = data.platform || "";
    const releaseId = data.releaseId || "";
    const releaseTitle = data.releaseTitle || "";
    const track = data.track || "";
    const startDate = data.startDate || null;
    const endDate = data.endDate || null;
    const status = data.status || "Demand\xE9";
    const res = await env.DB.prepare(`
      INSERT INTO blacklist (user_uid, platform, release_id, release_title, track, start_date, end_date, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(uid, platform, releaseId, releaseTitle, track, startDate, endDate, status, now, now).run();
    await sendNotification(
      env,
      ctx,
      uid,
      "Demande BlackList enregistr\xE9e",
      `Votre demande BlackList pour "${releaseTitle || platform}" (piste: ${track}) a \xE9t\xE9 enregistr\xE9e avec le statut "${status}".`,
      "blacklist",
      "/liste.html"
    );
    return corsJson({ id: res.meta.last_row_id, success: true }, 201);
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}
__name(createUserBlacklist, "createUserBlacklist");
async function patchUserBlacklist(env, uid, itemId, request, isAdminUser, ctx) {
  try {
    const data = await request.json();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    await env.DB.prepare(`
      UPDATE blacklist
      SET status = COALESCE(?, status),
          track = COALESCE(?, track),
          start_date = COALESCE(?, start_date),
          end_date = COALESCE(?, end_date),
          updated_at = ?
      WHERE id = ? AND (user_uid = ? OR ? = 1)
    `).bind(
      data.status || null,
      data.track || null,
      data.startDate !== void 0 ? data.startDate : null,
      data.endDate !== void 0 ? data.endDate : null,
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
__name(patchUserBlacklist, "patchUserBlacklist");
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
__name(deleteUserBlacklist, "deleteUserBlacklist");
function isMmcpVerificationStatus(status) {
  const value = String(status || "").trim().toLowerCase();
  return value.includes("verification") && (value.includes("mmcp") || value.includes("mm-cp"));
}
__name(isMmcpVerificationStatus, "isMmcpVerificationStatus");
async function getAdminRecipientEmails(env) {
  const adminEmails = /* @__PURE__ */ new Set();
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
__name(getAdminRecipientEmails, "getAdminRecipientEmails");
async function notifyAdmins(env, ctx, { title, message, type = "system", link = null }) {
  const emails = await getAdminRecipientEmails(env);
  if (!emails.length) return 0;
  const actionUrl = link ? link.startsWith("http") ? link : `https://mm-cp.uk${link}` : "https://mm-cp.uk/portail/";
  const htmlContent = buildHtmlEmail({
    firstName: "Admin",
    title,
    message,
    actionUrl
  });
  const payloads = emails.map((email) => ({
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
__name(notifyAdmins, "notifyAdmins");
async function triggerReleaseStatusNotification(env, ctx, userUid, releaseTitle, releaseId, oldStatus, newStatus) {
  if (!userUid || !newStatus || oldStatus === newStatus) return;
  const notifTitle = `Sortie "${releaseTitle}" : statut mis \xE0 jour`;
  const notifMessage = `Votre projet "${releaseTitle}" est pass\xE9 du statut "${oldStatus || "brouillon"}" au statut : ${newStatus.toUpperCase()}.`;
  const notifLink = `/portail/sortie.html?id=${releaseId}`;
  await sendNotification(env, ctx, userUid, notifTitle, notifMessage, "release", notifLink);
  if (isMmcpVerificationStatus(newStatus)) {
    await notifyAdmins(env, ctx, {
      title: `Nouvelle sortie en v\xE9rification MMCP`,
      message: `La sortie "${releaseTitle}" est maintenant en statut "${newStatus}" et n\xE9cessite une v\xE9rification c\xF4t\xE9 MMCP.`,
      type: "release",
      link: `/portail/admin/sorties.html?release=${releaseId}`
    });
  }
}
__name(triggerReleaseStatusNotification, "triggerReleaseStatusNotification");
var notificationColumnsChecked = false;
async function ensureNotificationColumns(db) {
  if (notificationColumnsChecked) return;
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
    try {
      await db.prepare(sql).run();
    } catch (e) {
    }
  }
  notificationColumnsChecked = true;
}
__name(ensureNotificationColumns, "ensureNotificationColumns");
async function sendNotification(env, ctx, uid, title, message, type = "info", link = null, options = {}) {
  try {
    if (!uid) return null;
    await ensureNotificationColumns(env.DB);
    const now = (/* @__PURE__ */ new Date()).toISOString();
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
      const defaultPortalLink = canReply && notifId ? `https://mm-cp.uk/portail/notifications.html?reply=${notifId}` : "https://mm-cp.uk/portail/notifications.html";
      const actionUrl = link ? link.startsWith("http") ? link : `https://mm-cp.uk${link}` : defaultPortalLink;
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
      if (!scheduleBackgroundTask(ctx, emailPromise)) {
        await emailPromise;
      }
    }
    return notifId;
  } catch (err) {
    console.error("Erreur d'envoi de notification et d'e-mail:", err);
    return null;
  }
}
__name(sendNotification, "sendNotification");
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
__name(formatNotificationRow, "formatNotificationRow");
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
    return corsJson([], 200);
  }
}
__name(getUserNotifications, "getUserNotifications");
async function createUserNotification(env, uid, request, ctx) {
  try {
    const data = await request.json();
    const title = data.title || data.titre || "Notification";
    const message = data.message || data.body || data.text || "";
    const type = data.type || "info";
    const link = data.link || null;
    const tenSecondsAgo = new Date(Date.now() - 1e4).toISOString();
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
__name(createUserNotification, "createUserNotification");
async function createAdminDirectMessage(env, request, ctx) {
  try {
    const data = await request.json();
    const senderName = String(data.senderName || data.sender_name || "\xC9quipe Morgann Music CP").trim();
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
      const uniqueUids = Array.from(new Set(rawRecipients.map((r) => String(r).trim()).filter(Boolean)));
      if (uniqueUids.length) {
        const placeholders = uniqueUids.map(() => "?").join(",");
        const { results } = await env.DB.prepare(
          `SELECT uid, email, first_name, full_name FROM users WHERE uid IN (${placeholders})`
        ).bind(...uniqueUids).all();
        targetUsers = results || [];
      }
    }
    if (!targetUsers.length) {
      return corsJson({ error: "Aucun destinataire s\xE9lectionn\xE9" }, 400);
    }
    await ensureNotificationColumns(env.DB);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const emailPayloads = [];
    let firstId = null;
    for (const targetUser of targetUsers) {
      const targetUid = targetUser.uid;
      const insertRes = await env.DB.prepare(`
        INSERT INTO notifications (
          user_uid, title, message, type, is_read, link,
          sender_name, attachment_url, attachment_name,
          can_reply, can_attach, require_attach, created_at
        )
        VALUES (?, ?, ?, 'message', 0, NULL, ?, ?, ?, ?, ?, ?, ?)
      `).bind(
        targetUid,
        subject,
        message,
        senderName,
        attachmentUrl,
        attachmentName,
        canReply ? 1 : 0,
        canAttach ? 1 : 0,
        requireAttach ? 1 : 0,
        now
      ).run();
      const notifId = insertRes.meta?.last_row_id || null;
      if (firstId === null && notifId !== null) firstId = notifId;
      if (targetUser.email) {
        const firstName = targetUser.first_name || targetUser.full_name || "Artiste";
        const actionUrl = canReply && notifId ? `https://mm-cp.uk/portail/notifications.html?reply=${notifId}` : "https://mm-cp.uk/portail/notifications.html";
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
__name(createAdminDirectMessage, "createAdminDirectMessage");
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
    const formatted = (results || []).map((row) => {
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
__name(getAdminDirectMessages, "getAdminDirectMessages");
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
      return corsJson({ error: "La r\xE9ponse n'est pas autoris\xE9e pour ce message." }, 403);
    }
    if (notif.reply_message || notif.reply_attachment_url) {
      return corsJson({ error: "Vous avez d\xE9j\xE0 r\xE9pondu \xE0 ce message." }, 400);
    }
    const data = await request.json();
    const replyMessage = String(data.replyMessage || data.reply_message || data.message || "").trim();
    const replyAttachmentUrl = notif.can_attach ? data.replyAttachmentUrl || data.reply_attachment_url || null : null;
    const replyAttachmentName = notif.can_attach ? data.replyAttachmentName || data.reply_attachment_name || null : null;
    if (!replyMessage) {
      return corsJson({ error: "Le message de r\xE9ponse est vide." }, 400);
    }
    if (notif.require_attach && !replyAttachmentUrl) {
      return corsJson({ error: "Une pi\xE8ce jointe est obligatoire pour ce message." }, 400);
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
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
    const attNote = replyAttachmentUrl ? `
Pi\xE8ce jointe : ${replyAttachmentName || "Fichier joint"} (${absoluteMediaUrl(replyAttachmentUrl)})` : "";
    await notifyAdmins(env, ctx, {
      title: `R\xE9ponse de ${userLabel} \u2013 ${notif.title}`,
      message: `${userLabel} a r\xE9pondu au message "${notif.title}" :

"${replyMessage}"${attNote}`,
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
__name(replyToUserNotification, "replyToUserNotification");
async function patchUserNotification(env, uid, notifId, request) {
  try {
    const data = await request.json();
    const isRead = data.isRead !== void 0 ? data.isRead ? 1 : 0 : data.read !== void 0 ? data.read ? 1 : 0 : null;
    await env.DB.prepare(`
      UPDATE notifications 
      SET is_read = COALESCE(?, is_read),
          title = COALESCE(?, title),
          message = COALESCE(?, message)
      WHERE id = ? AND user_uid = ?
    `).bind(
      isRead,
      data.title !== void 0 ? data.title : null,
      data.message !== void 0 ? data.message : null,
      notifId,
      uid
    ).run();
    return corsJson({ success: true });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}
__name(patchUserNotification, "patchUserNotification");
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
__name(markAllNotificationsRead, "markAllNotificationsRead");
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
__name(deleteUserNotification, "deleteUserNotification");
async function broadcastNotification(env, request, isAdminUser, ctx) {
  if (!isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
  try {
    const data = await request.json();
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
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const actionUrl = link ? link.startsWith("http") ? link : `https://mm-cp.uk${link}` : "https://mm-cp.uk/portail/notifications.html";
      const emailPayloads = [];
      for (const u of usersList) {
        await env.DB.prepare(`
          INSERT INTO notifications (user_uid, title, message, type, is_read, link, created_at)
          VALUES (?, ?, ?, ?, 0, ?, ?)
        `).bind(u.uid, title, message, type, link || null, now).run();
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
__name(broadcastNotification, "broadcastNotification");
async function listStorageFolders(env) {
  try {
    const { results } = await env.DB.prepare("SELECT *, 'folder' AS type FROM storage_folders ORDER BY created_at ASC").all();
    return corsJson(results || []);
  } catch (err) {
    return corsJson([], 200);
  }
}
__name(listStorageFolders, "listStorageFolders");
async function listAdminStorage(env) {
  try {
    const [foldersResult, filesResult] = await Promise.all([
      env.DB.prepare("SELECT *, 'folder' AS type FROM storage_folders ORDER BY created_at ASC").all(),
      env.DB.prepare("SELECT *, 'file' AS type FROM storage_files ORDER BY created_at DESC").all()
    ]);
    const folders = (foldersResult.results || []).map((folder) => ({
      ...folder,
      type: "folder",
      source: "storage_folders",
      path: folder.path || "",
      color: folder.color || "#3b82f6",
      url: null,
      file_url: null
    }));
    const files = (filesResult.results || []).map((file) => ({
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
    return corsJson([], 200);
  }
}
__name(listAdminStorage, "listAdminStorage");
async function createStorageFolder(env, request) {
  try {
    const data = await request.json();
    const name = String(data.name || "").trim();
    const color = String(data.color || "#3b82f6").trim();
    const path = String(data.path || "").trim();
    const now = (/* @__PURE__ */ new Date()).toISOString();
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
__name(createStorageFolder, "createStorageFolder");
async function updateStorageFolder(env, folderId, request) {
  try {
    const data = await request.json();
    const name = data.name !== void 0 ? String(data.name).trim() : null;
    const color = data.color !== void 0 ? String(data.color).trim() : null;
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
__name(updateStorageFolder, "updateStorageFolder");
async function deleteStorageFolder(env, folderId) {
  try {
    await env.DB.prepare("DELETE FROM storage_folders WHERE id = ?").bind(folderId).run();
    return corsJson({ success: true });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}
__name(deleteStorageFolder, "deleteStorageFolder");
async function updateStorageFile(env, fileId, request) {
  try {
    const data = await request.json();
    const name = data.name !== void 0 ? String(data.name).trim() : null;
    const folderPath = data.path !== void 0 ? String(data.path).trim() : null;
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
__name(updateStorageFile, "updateStorageFile");
async function updateStorageItem(env, itemId, request) {
  const folder = await env.DB.prepare("SELECT id FROM storage_folders WHERE id = ?").bind(itemId).first();
  if (folder) return await updateStorageFolder(env, itemId, request);
  const file = await env.DB.prepare("SELECT id FROM storage_files WHERE id = ?").bind(itemId).first();
  if (file) return await updateStorageFile(env, itemId, request);
  return corsJson({ error: "\xC9l\xE9ment introuvable" }, 404);
}
__name(updateStorageItem, "updateStorageItem");
async function deleteStorageFile(env, fileId) {
  try {
    await env.DB.prepare("DELETE FROM storage_files WHERE id = ?").bind(fileId).run();
    return corsJson({ success: true });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}
__name(deleteStorageFile, "deleteStorageFile");
async function deleteStorageItem(env, itemId) {
  const folder = await env.DB.prepare("SELECT id FROM storage_folders WHERE id = ?").bind(itemId).first();
  if (folder) return await deleteStorageFolder(env, itemId);
  const file = await env.DB.prepare("SELECT id FROM storage_files WHERE id = ?").bind(itemId).first();
  if (file) return await deleteStorageFile(env, itemId);
  return corsJson({ error: "\xC9l\xE9ment introuvable" }, 404);
}
__name(deleteStorageItem, "deleteStorageItem");
async function listStorageFiles(env, url) {
  try {
    const { results } = await env.DB.prepare("SELECT *, 'file' AS type FROM storage_files ORDER BY created_at DESC").all();
    return corsJson(results || []);
  } catch (err) {
    return corsJson([], 200);
  }
}
__name(listStorageFiles, "listStorageFiles");
async function uploadStorageFile(env, request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const folderPath = String(formData.get("folderPath") || "").trim();
    if (!file) return corsJson({ error: "Aucun fichier fourni" }, 400);
    const filename = file.name || "fichier";
    const ext = filename.split(".").pop().toLowerCase();
    const key = `storage/${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${ext}`;
    const sizeBytes = file.size || 0;
    const sizeMo = sizeBytes > 1024 * 1024 ? (sizeBytes / (1024 * 1024)).toFixed(1) + " Mo" : (sizeBytes / 1024).toFixed(0) + " Ko";
    const bucket = getBucket(env, "storage");
    if (bucket) {
      await bucket.put(key, file.stream(), {
        httpMetadata: { contentType: file.type || getContentType(ext) }
      });
    } else {
      return corsJson({ error: "Stockage R2 non configur\xE9" }, 500);
    }
    const fileUrl = `/api/files/${encodeURIComponent(key)}`;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const formattedDate = (/* @__PURE__ */ new Date()).toLocaleDateString("fr-FR");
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
      url: fileUrl,
      path: folderPath ? folderPath.split("/") : [],
      date: formattedDate,
      success: true
    }, 201);
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}
__name(uploadStorageFile, "uploadStorageFile");
async function deleteUserDocument(env, uid, docId) {
  try {
    const doc = await env.DB.prepare("SELECT * FROM user_documents WHERE id = ? AND user_uid = ?").bind(docId, uid).first();
    if (!doc) {
      return corsJson({ error: "Document non trouv\xE9" }, 404);
    }
    await env.DB.prepare("DELETE FROM user_documents WHERE id = ?").bind(docId).run();
    return corsJson({ success: true, message: "Document supprim\xE9 avec succ\xE8s" });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}
__name(deleteUserDocument, "deleteUserDocument");
async function userHasDriveAccess(env, uid) {
  if (!uid) return false;
  const row = await env.DB.prepare("SELECT role, plan_name FROM users WHERE uid = ?").bind(uid).first();
  if (!row) return false;
  if (row.role === "admin") return true;
  const normalizedPlan = String(row.plan_name || "starter").trim().toLowerCase();
  return ["pro", "future legende", "future l\xE9gende", "future-legende"].includes(normalizedPlan);
}
__name(userHasDriveAccess, "userHasDriveAccess");
async function getUserDocuments(env, uid) {
  try {
    const { results } = await env.DB.prepare(
      "SELECT * FROM user_documents WHERE user_uid = ? ORDER BY created_at DESC"
    ).bind(uid).all();
    return corsJson(results || []);
  } catch (err) {
    return corsJson([], 200);
  }
}
__name(getUserDocuments, "getUserDocuments");
async function listUserDrive(env, uid) {
  try {
    const [foldersResult, filesResult] = await Promise.all([
      env.DB.prepare("SELECT *, 'folder' AS type FROM user_drive_folders WHERE user_uid = ? ORDER BY created_at ASC").bind(uid).all(),
      env.DB.prepare("SELECT *, 'file' AS type FROM user_drive_files WHERE user_uid = ? ORDER BY created_at DESC").bind(uid).all()
    ]);
    const folders = (foldersResult.results || []).map((folder) => ({
      ...folder,
      type: "folder",
      source: "user_drive_folders",
      path: folder.path || "",
      color: folder.color || "#3b82f6",
      url: null,
      file_url: null
    }));
    const files = (filesResult.results || []).map((file) => ({
      ...file,
      type: "file",
      source: "user_drive_files",
      folder_path: file.folder_path || "",
      path: file.folder_path || "",
      url: file.file_url || null,
      file_url: file.file_url || null
    }));
    return corsJson([...folders, ...files]);
  } catch (err) {
    return corsJson([], 200);
  }
}
__name(listUserDrive, "listUserDrive");
async function createUserDriveFolder(env, uid, request) {
  try {
    const data = await request.json();
    const name = String(data.name || "").trim();
    const color = String(data.color || "#3b82f6").trim();
    const path = String(data.path || "").trim();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (!name) return corsJson({ error: "Nom de dossier requis" }, 400);
    const res = await env.DB.prepare(`
      INSERT INTO user_drive_folders (user_uid, name, color, path, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).bind(uid, name, color, path, now).run();
    return corsJson({ id: res.meta.last_row_id, name, color, path, success: true, type: "folder" }, 201);
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}
__name(createUserDriveFolder, "createUserDriveFolder");
async function updateUserDriveFolder(env, uid, folderId, request) {
  try {
    const data = await request.json();
    const name = data.name !== void 0 ? String(data.name).trim() : null;
    const color = data.color !== void 0 ? String(data.color).trim() : null;
    const exists = await env.DB.prepare("SELECT id FROM user_drive_folders WHERE id = ? AND user_uid = ?").bind(folderId, uid).first();
    if (!exists) return corsJson({ error: "Dossier introuvable" }, 404);
    await env.DB.prepare(`
      UPDATE user_drive_folders
      SET name = COALESCE(?, name),
          color = COALESCE(?, color)
      WHERE id = ? AND user_uid = ?
    `).bind(name, color, folderId, uid).run();
    return corsJson({ success: true, type: "folder" });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}
__name(updateUserDriveFolder, "updateUserDriveFolder");
async function deleteUserDriveFolder(env, uid, folderId) {
  try {
    const exists = await env.DB.prepare("SELECT id FROM user_drive_folders WHERE id = ? AND user_uid = ?").bind(folderId, uid).first();
    if (!exists) return corsJson({ error: "Dossier introuvable" }, 404);
    await env.DB.prepare("DELETE FROM user_drive_folders WHERE id = ? AND user_uid = ?").bind(folderId, uid).run();
    return corsJson({ success: true });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}
__name(deleteUserDriveFolder, "deleteUserDriveFolder");
async function uploadUserDriveFile(env, uid, request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const folderPath = String(formData.get("folderPath") || "").trim();
    if (!file) return corsJson({ error: "Aucun fichier fourni" }, 400);
    const filename = file.name || "fichier";
    const ext = filename.split(".").pop().toLowerCase();
    const key = `drive/${uid}/${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${ext}`;
    const sizeBytes = file.size || 0;
    const sizeText = sizeBytes > 1024 * 1024 ? (sizeBytes / (1024 * 1024)).toFixed(1) + " Mo" : (sizeBytes / 1024).toFixed(0) + " Ko";
    const bucket = getBucket(env, "storage");
    if (bucket) {
      await bucket.put(key, file.stream(), {
        httpMetadata: { contentType: file.type || getContentType(ext) }
      });
    } else {
      return corsJson({ error: "Stockage R2 non configur\xE9" }, 500);
    }
    const fileUrl = `https://api.worker.mm-cp.uk/api/files/${encodeURIComponent(key)}`;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const formattedDate = (/* @__PURE__ */ new Date()).toLocaleDateString("fr-FR");
    const res = await env.DB.prepare(`
      INSERT INTO user_drive_files (user_uid, name, ext, size, file_url, folder_path, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).bind(uid, filename, ext, sizeText, fileUrl, folderPath, now).run();
    return corsJson({
      id: res.meta.last_row_id,
      name: filename,
      type: "file",
      ext,
      size: sizeText,
      url: fileUrl,
      path: folderPath ? folderPath.split("/") : [],
      date: formattedDate,
      success: true
    }, 201);
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}
__name(uploadUserDriveFile, "uploadUserDriveFile");
async function updateUserDriveFile(env, uid, fileId, request) {
  try {
    const data = await request.json();
    const name = data.name !== void 0 ? String(data.name).trim() : null;
    const folderPath = data.path !== void 0 ? String(data.path).trim() : null;
    const exists = await env.DB.prepare("SELECT id FROM user_drive_files WHERE id = ? AND user_uid = ?").bind(fileId, uid).first();
    if (!exists) return corsJson({ error: "Fichier introuvable" }, 404);
    await env.DB.prepare(`
      UPDATE user_drive_files
      SET name = COALESCE(?, name),
          folder_path = COALESCE(?, folder_path)
      WHERE id = ? AND user_uid = ?
    `).bind(name, folderPath, fileId, uid).run();
    return corsJson({ success: true, type: "file" });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}
__name(updateUserDriveFile, "updateUserDriveFile");
async function deleteUserDriveFile(env, uid, fileId) {
  try {
    const exists = await env.DB.prepare("SELECT id FROM user_drive_files WHERE id = ? AND user_uid = ?").bind(fileId, uid).first();
    if (!exists) return corsJson({ error: "Fichier introuvable" }, 404);
    await env.DB.prepare("DELETE FROM user_drive_files WHERE id = ? AND user_uid = ?").bind(fileId, uid).run();
    return corsJson({ success: true });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}
__name(deleteUserDriveFile, "deleteUserDriveFile");
async function updateUserDriveItem(env, uid, itemId, request) {
  const folder = await env.DB.prepare("SELECT id FROM user_drive_folders WHERE id = ? AND user_uid = ?").bind(itemId, uid).first();
  if (folder) return await updateUserDriveFolder(env, uid, itemId, request);
  const file = await env.DB.prepare("SELECT id FROM user_drive_files WHERE id = ? AND user_uid = ?").bind(itemId, uid).first();
  if (file) return await updateUserDriveFile(env, uid, itemId, request);
  return corsJson({ error: "\xC9l\xE9ment introuvable" }, 404);
}
__name(updateUserDriveItem, "updateUserDriveItem");
async function deleteUserDriveItem(env, uid, itemId) {
  const folder = await env.DB.prepare("SELECT id FROM user_drive_folders WHERE id = ? AND user_uid = ?").bind(itemId, uid).first();
  if (folder) return await deleteUserDriveFolder(env, uid, itemId);
  const file = await env.DB.prepare("SELECT id FROM user_drive_files WHERE id = ? AND user_uid = ?").bind(itemId, uid).first();
  if (file) return await deleteUserDriveFile(env, uid, itemId);
  return corsJson({ error: "\xC9l\xE9ment introuvable" }, 404);
}
__name(deleteUserDriveItem, "deleteUserDriveItem");
async function createUserDocument(env, uid, request, isAdminUser, ctx) {
  try {
    const formData = await request.formData();
    const title = String(formData.get("title") || "").trim();
    const description = String(formData.get("description") || "").trim();
    const file = formData.get("file");
    if (!title || !file) {
      return corsJson({ error: "Titre et fichier requis" }, 400);
    }
    const filename = file.name || "document";
    const ext = filename.split(".").pop();
    const key = `document/${uid}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${ext}`;
    const bucket = getBucket(env, "document");
    if (bucket) {
      await bucket.put(key, file.stream(), {
        httpMetadata: { contentType: file.type || getContentType(ext) }
      });
    } else {
      return corsJson({ error: "Stockage non configur\xE9" }, 500);
    }
    const fileUrl = `/api/files/${encodeURIComponent(key)}`;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const res = await env.DB.prepare(`
      INSERT INTO user_documents (user_uid, title, description, file_url, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).bind(uid, title, description, fileUrl, now).run();
    await sendNotification(
      env,
      ctx,
      uid,
      "Nouveau document disponible",
      `Un nouveau document "${title}" a \xE9t\xE9 ajout\xE9 \xE0 votre compte.`,
      "document",
      "/portail/"
    );
    return corsJson({ id: res.meta.last_row_id, fileUrl, success: true }, 201);
  } catch (err) {
    console.error("Erreur createUserDocument:", err);
    return corsJson({ error: err.message }, 500);
  }
}
__name(createUserDocument, "createUserDocument");
async function getUserTracklists(env, uid) {
  try {
    const row = await env.DB.prepare("SELECT tracklists FROM user_tools_data WHERE user_uid = ?").bind(uid).first();
    if (!row || !row.tracklists) return corsJson([]);
    return corsJson(JSON.parse(row.tracklists));
  } catch (err) {
    return corsJson([]);
  }
}
__name(getUserTracklists, "getUserTracklists");
async function saveUserTracklists(env, uid, request) {
  try {
    const data = await request.json();
    const tracklistsStr = JSON.stringify(data || []);
    const now = (/* @__PURE__ */ new Date()).toISOString();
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
__name(saveUserTracklists, "saveUserTracklists");
async function getUserEvents(env, uid) {
  try {
    const row = await env.DB.prepare("SELECT events FROM user_tools_data WHERE user_uid = ?").bind(uid).first();
    if (!row || !row.events) return corsJson([]);
    return corsJson(JSON.parse(row.events));
  } catch (err) {
    return corsJson([]);
  }
}
__name(getUserEvents, "getUserEvents");
async function saveUserEvents(env, uid, request) {
  try {
    const data = await request.json();
    const eventsStr = JSON.stringify(data || []);
    const now = (/* @__PURE__ */ new Date()).toISOString();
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
__name(saveUserEvents, "saveUserEvents");
async function getUserFreeboard(env, uid) {
  try {
    const row = await env.DB.prepare("SELECT freeboard FROM user_tools_data WHERE user_uid = ?").bind(uid).first();
    if (!row || !row.freeboard) return corsJson([]);
    return corsJson(JSON.parse(row.freeboard));
  } catch (err) {
    return corsJson([]);
  }
}
__name(getUserFreeboard, "getUserFreeboard");
async function saveUserFreeboard(env, uid, request) {
  try {
    const data = await request.json();
    const freeboardStr = JSON.stringify(data || []);
    const now = (/* @__PURE__ */ new Date()).toISOString();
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
__name(saveUserFreeboard, "saveUserFreeboard");
async function getPublicPremiere(env, url) {
  const slug = url.searchParams.get("slug");
  const artiste = url.searchParams.get("artiste");
  if (!slug) {
    return corsJson({ error: "Slug manquant" }, 400);
  }
  const row = await env.DB.prepare("SELECT * FROM releases WHERE premiere_slug = ?").bind(slug).first();
  if (!row) {
    return corsJson({ error: "Premi\xE8re introuvable" }, 404);
  }
  if (row.premiere_is_active === 0 || row.premiere_is_active === false) {
    return corsJson({ error: "Premi\xE8re d\xE9sactiv\xE9e" }, 403);
  }
  if (artiste) {
    const artistSlug = (row.artist_name || "").toLowerCase().replace(/[^a-z0-9-_]/g, "-");
    if (artistSlug !== artiste.toLowerCase()) {
      return corsJson({ error: "Nom d'artiste non concordant" }, 403);
    }
  }
  return corsJson(formatReleaseRow(row, { includePremierePassword: false }));
}
__name(getPublicPremiere, "getPublicPremiere");
async function createSupportTicket(env, request, ctx, authenticatedUid) {
  try {
    const data = await request.json();
    const now = (/* @__PURE__ */ new Date()).toISOString();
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
      "Ticket de support cr\xE9\xE9",
      `Votre ticket #${ticketId} (${section}) a bien \xE9t\xE9 ouvert.`,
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
__name(createSupportTicket, "createSupportTicket");
async function getSupportTickets(env, userId, isAdminUser) {
  try {
    const { results } = isAdminUser ? await env.DB.prepare("SELECT * FROM support_tickets ORDER BY created_at DESC").all() : await env.DB.prepare("SELECT * FROM support_tickets WHERE uid = ? ORDER BY created_at DESC").bind(userId).all();
    return corsJson((results || []).map((row) => ({
      ...row,
      payload: (() => {
        try {
          return JSON.parse(row.payload);
        } catch (e) {
          return {};
        }
      })(),
      messages: (() => {
        try {
          return JSON.parse(row.messages || "[]");
        } catch (e) {
          return [];
        }
      })()
    })));
  } catch (err) {
    return corsJson([], 200);
  }
}
__name(getSupportTickets, "getSupportTickets");
async function addTicketMessage(env, ticketId, request, ctx, userId, isAdminUser) {
  try {
    const data = await request.json();
    const text = data.text || data.message || "";
    const sender = isAdminUser ? data.sender || "admin" : "user";
    const createdAt = data.createdAt || (/* @__PURE__ */ new Date()).toISOString();
    const row = await env.DB.prepare("SELECT uid, user_name, messages FROM support_tickets WHERE id = ?").bind(ticketId).first();
    if (!row) return corsJson({ error: "Ticket non trouv\xE9" }, 404);
    if (!isAdminUser && row.uid !== userId) {
      return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
    }
    let messages = [];
    try {
      messages = JSON.parse(row.messages || "[]");
    } catch (e) {
      messages = [];
    }
    messages.push({ text, sender, created_at: createdAt });
    await env.DB.prepare("UPDATE support_tickets SET messages = ? WHERE id = ?").bind(JSON.stringify(messages), ticketId).run();
    if (row.uid && sender === "admin") {
      await sendNotification(
        env,
        ctx,
        row.uid,
        "Nouveau message support",
        `Vous avez re\xE7u une r\xE9ponse sur votre ticket de support #${ticketId}.`,
        "support",
        "/support.html"
      );
    }
    if (row.uid && sender === "user") {
      await notifyAdmins(env, ctx, {
        title: `Nouveau message sur le ticket #${ticketId}`,
        message: `${row.user_name || "Un artiste"} a ajout\xE9 un nouveau message sur le ticket de support #${ticketId}.`,
        type: "support",
        link: `/portail/admin/support.html?ticket=${ticketId}`
      });
    }
    return corsJson({ success: true, messages });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}
__name(addTicketMessage, "addTicketMessage");
async function updateTicketStatus(env, ticketId, request, ctx, userId, isAdminUser) {
  try {
    const data = await request.json();
    const status = data.status;
    if (!status) return corsJson({ error: "Statut manquant" }, 400);
    const ticketRow = await env.DB.prepare("SELECT uid, user_name FROM support_tickets WHERE id = ?").bind(ticketId).first();
    if (!ticketRow) return corsJson({ error: "Ticket non trouv\xE9" }, 404);
    if (!isAdminUser && ticketRow.uid !== userId) {
      return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
    }
    await env.DB.prepare("UPDATE support_tickets SET status = ? WHERE id = ?").bind(status, ticketId).run();
    if (ticketRow.uid) {
      await sendNotification(
        env,
        ctx,
        ticketRow.uid,
        "Mise \xE0 jour du ticket support",
        `Le statut de votre ticket #${ticketId} est d\xE9sormais : ${status}.`,
        "support",
        "/support.html"
      );
    }
    await notifyAdmins(env, ctx, {
      title: `Ticket support #${ticketId} mis \xE0 jour`,
      message: `${ticketRow.user_name || "Un artiste"} a mis \xE0 jour le statut du ticket #${ticketId} : ${status}.`,
      type: "support",
      link: `/portail/admin/support.html?ticket=${ticketId}`
    });
    return corsJson({ success: true });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}
__name(updateTicketStatus, "updateTicketStatus");
async function getUserPayoutsSafe(env, uid) {
  try {
    const { results } = await env.DB.prepare("SELECT * FROM withdrawals WHERE user_uid = ? ORDER BY created_at DESC").bind(uid).all();
    return corsJson((results || []).map((r) => ({ id: String(r.id), title: `Versement #${r.id} - ${r.amount} \u20AC (${String(r.created_at || "").split("T")[0]})`, ...r })));
  } catch (err) {
    return corsJson([], 200);
  }
}
__name(getUserPayoutsSafe, "getUserPayoutsSafe");
async function createUserPayoutSafe(env, uid, request) {
  try {
    const data = await request.json();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const amount = Number(data.amount || 0);
    const iban = String(data.iban || "").trim();
    if (amount <= 0) {
      return corsJson({ error: "Montant invalide" }, 400);
    }
    const res = await env.DB.prepare(`
      INSERT INTO withdrawals (user_uid, amount, iban, status, created_at)
      VALUES (?, ?, ?, 'demand\xE9', ?)
    `).bind(uid, amount, iban, now).run();
    return corsJson({ id: res.meta.last_row_id, success: true }, 201);
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}
__name(createUserPayoutSafe, "createUserPayoutSafe");
async function getUser(env, uid) {
  const row = await env.DB.prepare("SELECT * FROM users WHERE uid = ?").bind(uid).first();
  if (!row) return corsJson({ uid, planName: "starter", role: "artist", blockLitualAI: false });
  return corsJson(formatUserRow(row, { includeTotpSecret: true }));
}
__name(getUser, "getUser");
async function getMe(env, uid) {
  let row = await env.DB.prepare("SELECT * FROM users WHERE uid = ?").bind(uid).first();
  if (!row) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    await env.DB.prepare(`INSERT INTO users (uid, role, plan_name, block_litual_ai, created_at, updated_at) VALUES (?, 'artist', 'starter', 0, ?, ?)`).bind(uid, now, now).run();
    row = await env.DB.prepare("SELECT * FROM users WHERE uid = ?").bind(uid).first();
  }
  return corsJson({ user: formatUserRow(row, { includeTotpSecret: true }) });
}
__name(getMe, "getMe");
async function listUsers(env, userId, isAdminUser) {
  if (!isAdminUser) return corsJson({ error: "Acc\xE8s administrateur requis" }, 403);
  const { results } = await env.DB.prepare("SELECT * FROM users ORDER BY created_at DESC").all();
  return corsJson((results || []).map((r) => formatUserRow(r, { includeTotpSecret: false })));
}
__name(listUsers, "listUsers");
async function getUserFinancesSafe(env, uid) {
  try {
    const { results } = await env.DB.prepare("SELECT * FROM finances WHERE user_uid = ? ORDER BY created_at DESC").bind(uid).all();
    return corsJson(results || []);
  } catch (err) {
    return corsJson([], 200);
  }
}
__name(getUserFinancesSafe, "getUserFinancesSafe");
async function createUserFinance(env, uid, request, isAdminUser, ctx) {
  if (!isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
  const data = await request.json();
  const now = data.createdAt || (/* @__PURE__ */ new Date()).toISOString();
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
    "Nouveaux revenus ajout\xE9s",
    `Un montant de ${Number(data.amount || 0).toLocaleString("fr-FR", { style: "currency", currency: "EUR" })} a \xE9t\xE9 ajout\xE9 \xE0 vos revenus (${data.period || "P\xE9riode en cours"}).`,
    "finance",
    "/mes-revenus.html"
  );
  return corsJson({ id: res.meta.last_row_id, success: true }, 201);
}
__name(createUserFinance, "createUserFinance");
async function createWithdrawalSafe(env, request, authenticatedUid) {
  try {
    const data = await request.json();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const userId = authenticatedUid;
    const userEmail = String(data.userEmail || data.user_email || "").trim();
    const amount = Number(data.amount || 0);
    const iban = String(data.iban || "").trim();
    if (amount <= 0) {
      return corsJson({ error: "Montant invalide" }, 400);
    }
    const res = await env.DB.prepare(`
      INSERT INTO withdrawals (user_uid, user_email, amount, iban, status, created_at)
      VALUES (?, ?, ?, ?, 'demand\xE9', ?)
    `).bind(
      userId,
      userEmail,
      amount,
      iban,
      now
    ).run();
    return corsJson({ id: res.meta.last_row_id, success: true }, 201);
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}
__name(createWithdrawalSafe, "createWithdrawalSafe");
async function patchUserFinance(env, uid, financeId, request, isAdminUser) {
  if (!isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
  const data = await request.json();
  await env.DB.prepare(`
    UPDATE finances 
    SET amount = COALESCE(?, amount),
        period = COALESCE(?, period),
        release_id = COALESCE(?, release_id),
        release_title = COALESCE(?, release_title),
        artist_name = COALESCE(?, artist_name)
    WHERE id = ? AND user_uid = ?
  `).bind(
    data.amount !== void 0 ? Number(data.amount) : null,
    data.period !== void 0 ? data.period : null,
    data.releaseId !== void 0 ? data.releaseId : null,
    data.releaseTitle !== void 0 ? data.releaseTitle : null,
    data.artistName !== void 0 ? data.artistName : null,
    financeId,
    uid
  ).run();
  return corsJson({ success: true });
}
__name(patchUserFinance, "patchUserFinance");
async function deleteUserFinance(env, uid, financeId, isAdminUser) {
  if (!isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
  await env.DB.prepare("DELETE FROM finances WHERE id = ? AND user_uid = ?").bind(financeId, uid).run();
  return corsJson({ success: true });
}
__name(deleteUserFinance, "deleteUserFinance");
async function upsertUser(env, uid, request, isAdminUser = false) {
  const data = await request.json();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const existingUser = await env.DB.prepare("SELECT role, plan_name FROM users WHERE uid = ?").bind(uid).first();
  const safeRole = isAdminUser && data.role ? data.role : existingUser?.role || "artist";
  const safePlanName = isAdminUser && data.planName ? data.planName : existingUser?.plan_name || "starter";
  const rawBlockLitual = data.blockLitualAI !== void 0 ? data.blockLitualAI : data.block_litual_ai !== void 0 ? data.block_litual_ai : data.litualAiBlocked;
  await env.DB.prepare(`INSERT INTO users (uid, first_name, last_name, full_name, artist_name, email, address, city, postal_code, iban, photo_url, role, auth_method, plan_name, subscription_status, theme, totp_enabled, totp_secret, newsletter_enabled, block_litual_ai, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(uid) DO UPDATE SET first_name = excluded.first_name, last_name = excluded.last_name, full_name = excluded.full_name, artist_name = excluded.artist_name, email = excluded.email, address = excluded.address, city = excluded.city, postal_code = excluded.postal_code, iban = excluded.iban, photo_url = excluded.photo_url, auth_method = excluded.auth_method, role = excluded.role, plan_name = excluded.plan_name, theme = excluded.theme, totp_enabled = excluded.totp_enabled, totp_secret = excluded.totp_secret, newsletter_enabled = excluded.newsletter_enabled, block_litual_ai = excluded.block_litual_ai, updated_at = excluded.updated_at`).bind(
    uid,
    data.firstName || null,
    data.lastName || null,
    data.fullName || (data.firstName && data.lastName ? `${data.firstName} ${data.lastName}`.trim() : null),
    data.artistName || null,
    data.email || null,
    data.address || null,
    data.city || null,
    data.postalCode || null,
    data.iban || null,
    data.photoURL || null,
    safeRole,
    data.authMethod || "password",
    safePlanName,
    data.subscriptionStatus || null,
    data.theme || "normal-auto",
    data.totpEnabled ? 1 : 0,
    data.totpSecret || null,
    data.newsletterEnabled !== void 0 ? data.newsletterEnabled ? 1 : 0 : 1,
    rawBlockLitual ? 1 : 0,
    data.createdAt || now,
    now
  ).run();
  userRoleCache.delete(uid);
  return corsJson({ success: true });
}
__name(upsertUser, "upsertUser");
async function patchUser(env, uid, request, isAdminUser = false) {
  const data = await request.json();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  if (data.blockLitualAI === void 0) {
    if (data.block_litual_ai !== void 0) data.blockLitualAI = data.block_litual_ai;
    else if (data.litualAiBlocked !== void 0) data.blockLitualAI = data.litualAiBlocked;
  }
  const fieldMap = {
    firstName: "first_name",
    lastName: "last_name",
    fullName: "full_name",
    artistName: "artist_name",
    email: "email",
    address: "address",
    city: "city",
    postalCode: "postal_code",
    iban: "iban",
    photoURL: "photo_url",
    authMethod: "auth_method",
    theme: "theme",
    totpEnabled: "totp_enabled",
    totpSecret: "totp_secret",
    newsletterEnabled: "newsletter_enabled"
  };
  if (isAdminUser) {
    fieldMap.role = "role";
    fieldMap.planName = "plan_name";
    fieldMap.subscriptionStatus = "subscription_status";
    fieldMap.blockLitualAI = "block_litual_ai";
  }
  const booleanFields = /* @__PURE__ */ new Set(["totpEnabled", "newsletterEnabled", "blockLitualAI"]);
  const sets = [];
  const values = [];
  for (const [key, column] of Object.entries(fieldMap)) {
    if (data[key] !== void 0) {
      sets.push(`${column} = ?`);
      values.push(booleanFields.has(key) ? data[key] ? 1 : 0 : data[key]);
    }
  }
  if (sets.length === 0) return corsJson({ error: "Aucun champ \xE0 mettre \xE0 jour" }, 400);
  sets.push("updated_at = ?");
  values.push(now, uid);
  await env.DB.prepare(`UPDATE users SET ${sets.join(", ")} WHERE uid = ?`).bind(...values).run();
  userRoleCache.delete(uid);
  return corsJson({ success: true });
}
__name(patchUser, "patchUser");
function formatUserRow(row, options = {}) {
  if (!row) return null;
  const isBlocked = Boolean(row.block_litual_ai === 1 || row.block_litual_ai === true);
  const formatted = {
    uid: row.uid,
    firstName: row.first_name,
    lastName: row.last_name,
    fullName: row.full_name,
    artistName: row.artist_name,
    email: row.email,
    address: row.address,
    city: row.city,
    postalCode: row.postal_code,
    iban: row.iban,
    photoURL: row.photo_url,
    role: row.role || "artist",
    authMethod: row.auth_method,
    planName: row.plan_name || "starter",
    subscriptionStatus: row.subscription_status,
    theme: row.theme,
    totpEnabled: !!row.totp_enabled,
    newsletterEnabled: row.newsletter_enabled !== 0,
    blockLitualAI: isBlocked,
    block_litual_ai: isBlocked ? 1 : 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
  if (options.includeTotpSecret) {
    formatted.totpSecret = row.totp_secret;
  }
  return formatted;
}
__name(formatUserRow, "formatUserRow");
async function getUserTracks(env, uid) {
  const { results } = await env.DB.prepare("SELECT * FROM user_tracks WHERE user_uid = ? ORDER BY created_at DESC").bind(uid).all();
  return corsJson(results || []);
}
__name(getUserTracks, "getUserTracks");
async function createOrUpdateUserTrack(env, uid, request) {
  const data = await request.json();
  const id = data.id || `track_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  await env.DB.prepare(`INSERT INTO user_tracks ( id, user_uid, title, file_url, version, is_ai_generated, language, isrc, iswc, writers, apple_credits, lyrics_text, lyric_type, atmos_url, inst_url ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET title = excluded.title, file_url = excluded.file_url, version = excluded.version, is_ai_generated = excluded.is_ai_generated, language = excluded.language, isrc = excluded.isrc, iswc = excluded.iswc, writers = excluded.writers, apple_credits = excluded.apple_credits, lyrics_text = excluded.lyrics_text, lyric_type = excluded.lyric_type, atmos_url = excluded.atmos_url, inst_url = excluded.inst_url`).bind(
    id,
    uid,
    data.title || "Titre inconnu",
    data.fileUrl || "",
    data.version || "",
    data.isAiGenerated ? 1 : 0,
    data.language || "Fran\xE7ais",
    data.isrc || "",
    data.iswc || "",
    data.writers || "",
    data.appleCredits || "",
    data.lyricsText || "",
    data.lyricType || "Clean",
    data.atmosUrl || null,
    data.instUrl || null
  ).run();
  return corsJson({ success: true, id }, 201);
}
__name(createOrUpdateUserTrack, "createOrUpdateUserTrack");
async function deleteUserTrack(env, uid, trackId) {
  await env.DB.prepare("DELETE FROM user_tracks WHERE id = ? AND user_uid = ?").bind(trackId, uid).run();
  return corsJson({ success: true });
}
__name(deleteUserTrack, "deleteUserTrack");
async function getUserPlays(env, uid) {
  const { results } = await env.DB.prepare("SELECT * FROM user_plays WHERE user_uid = ? ORDER BY updated_at DESC").bind(uid).all();
  return corsJson(results || []);
}
__name(getUserPlays, "getUserPlays");
async function recordUserPlay(env, uid, request) {
  const body = await request.json();
  const id = `play_${Date.now()}`;
  await env.DB.prepare(`INSERT INTO user_plays (id, user_uid, release_id, track_id, platform, country, play_count, period_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(
    id,
    uid,
    body.releaseId || "",
    body.trackId || "",
    body.platform || "Spotify",
    body.country || "France",
    body.playCount || 0,
    body.periodDate || (/* @__PURE__ */ new Date()).toISOString().split("T")[0]
  ).run();
  return corsJson({ success: true, id }, 201);
}
__name(recordUserPlay, "recordUserPlay");
async function getAllArtists(env) {
  const { results } = await env.DB.prepare("SELECT * FROM artists ORDER BY name ASC").all();
  return corsJson({ artists: (results || []).map(formatArtistRow) });
}
__name(getAllArtists, "getAllArtists");
async function getAllFeats(env) {
  const { results } = await env.DB.prepare("SELECT * FROM artists WHERE feat IS NOT NULL AND feat != '' ORDER BY name ASC").all();
  return corsJson({ feats: (results || []).map(formatArtistRow) });
}
__name(getAllFeats, "getAllFeats");
async function getUserArtists(env, uid) {
  const { results } = await env.DB.prepare("SELECT * FROM artists WHERE user_uid = ? ORDER BY name ASC").bind(uid).all();
  return corsJson((results || []).map(formatArtistRow));
}
__name(getUserArtists, "getUserArtists");
async function getArtist(env, uid, artistId, isAdminUser = false) {
  const row = isAdminUser ? await env.DB.prepare("SELECT * FROM artists WHERE id = ?").bind(artistId).first() : await env.DB.prepare("SELECT * FROM artists WHERE id = ? AND user_uid = ?").bind(artistId, uid).first();
  if (!row) return corsJson({ error: "Artiste non trouv\xE9" }, 404);
  const editorRow = await env.DB.prepare("SELECT * FROM editeur WHERE artist_id = ? AND user_uid = ?").bind(artistId, row.user_uid).first();
  return corsJson({
    artist: formatArtistRow(row),
    editor: editorRow ? formatEditorRow(editorRow) : null
  });
}
__name(getArtist, "getArtist");
function formatEditorRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    writers: row.writers,
    credits: row.credits,
    primaryGenre: row.primary_genre,
    secondaryGenre: row.secondary_genre,
    defaultLanguage: row.default_language,
    timezone: row.timezone,
    releaseTime: row.release_time,
    manualPlatforms: row.manual_platforms,
    manualTerritories: row.manual_territories,
    labelName: row.label_name,
    lineCopyright: row.line_copyright,
    linePhonogram: row.line_phonogram,
    deliveries: row.deliveries,
    createdAt: row.created_at
  };
}
__name(formatEditorRow, "formatEditorRow");
async function upsertArtistEditor(env, uid, artistId, request) {
  const data = await request.json();
  const id = `${uid}_${artistId}`;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  await env.DB.prepare(`
    INSERT INTO editeur (
        id, user_uid, artist_id, writers, credits, primary_genre, secondary_genre, 
        default_language, timezone, release_time, manual_platforms, manual_territories, 
        label_name, line_copyright, line_phonogram, deliveries, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
        writers = excluded.writers,
        credits = excluded.credits,
        primary_genre = excluded.primary_genre,
        secondary_genre = excluded.secondary_genre,
        default_language = excluded.default_language,
        timezone = excluded.timezone,
        release_time = excluded.release_time,
        manual_platforms = excluded.manual_platforms,
        manual_territories = excluded.manual_territories,
        label_name = excluded.label_name,
        line_copyright = excluded.line_copyright,
        line_phonogram = excluded.line_phonogram,
        deliveries = excluded.deliveries
  `).bind(
    id,
    uid,
    artistId,
    data.writers || null,
    data.credits || null,
    data.primaryGenre || null,
    data.secondaryGenre || null,
    data.defaultLanguage || null,
    data.timezone || null,
    data.releaseTime || null,
    data.manualPlatforms || null,
    data.manualTerritories || null,
    data.labelName || null,
    data.lineCopyright || null,
    data.linePhonogram || null,
    data.deliveries || null,
    now
  ).run();
  return corsJson({ success: true });
}
__name(upsertArtistEditor, "upsertArtistEditor");
async function createArtist(env, uid, request) {
  const data = await request.json();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const schemaJson = typeof data.schemaJson === "object" ? JSON.stringify(data.schemaJson) : data.schemaJson || data.schema_json || null;
  const row = await env.DB.prepare(`
    INSERT INTO artists (
      user_uid, name, primary_genre, genre, feat, toolost_artist_id, spotify_id, 
      apple_music_id, audiomack_id, even_artist_id, facebook_url, instagram_url, 
      youtube_url, tiktok_url, threads_url, photo, logo_url, banner_url, birthdate, birthplace, contact_email, 
      schema_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    RETURNING id
  `).bind(
    uid,
    data.name || "",
    data.primaryGenre || data.genre || null,
    data.genre || data.primaryGenre || null,
    data.feat || null,
    data.toolostArtistId || null,
    data.spotifyId || null,
    data.appleMusicId || null,
    data.audiomackId || null,
    data.evenArtistId || null,
    data.facebookUrl || null,
    data.instagramUrl || null,
    data.youtubeUrl || null,
    data.tiktokUrl || data.tiktok_url || data.linkTiktok || null,
    data.threadsUrl || data.threads_url || data.linkThreads || null,
    data.photo || null,
    data.logoUrl || data.logo || data.logo_url || null,
    data.bannerUrl || null,
    data.birthdate || null,
    data.birthplace || null,
    data.contactEmail || null,
    schemaJson,
    now
  ).first();
  return corsJson({ id: row.id, success: true }, 201);
}
__name(createArtist, "createArtist");
async function createFeat(env, uid, request) {
  const data = await request.json();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const links = data.links || {};
  const res = await env.DB.prepare(`INSERT INTO artists (user_uid, name, feat, apple_music_id, spotify_id, created_at) VALUES (?, ?, ?, ?, ?, ?)`).bind(
    uid,
    data.name,
    "feat",
    links.apple || data.appleMusicId || null,
    links.spotify || data.spotifyId || null,
    now
  ).run();
  return corsJson({ id: res.meta.last_row_id, name: data.name, success: true }, 201);
}
__name(createFeat, "createFeat");
async function patchArtist(env, uid, artistId, request, isAdminUser = false) {
  const data = await request.json();
  let schemaJson = null;
  if (data.schemaJson !== void 0 || data.schema_json !== void 0) {
    const val = data.schemaJson !== void 0 ? data.schemaJson : data.schema_json;
    schemaJson = typeof val === "object" ? JSON.stringify(val) : val;
  }
  await env.DB.prepare(`
    UPDATE artists 
    SET name = COALESCE(?, name), 
        primary_genre = COALESCE(?, primary_genre), 
        genre = COALESCE(?, genre), 
        spotify_id = COALESCE(?, spotify_id), 
        apple_music_id = COALESCE(?, apple_music_id), 
        facebook_url = COALESCE(?, facebook_url),
        instagram_url = COALESCE(?, instagram_url),
        youtube_url = COALESCE(?, youtube_url),
        tiktok_url = COALESCE(?, tiktok_url),
        threads_url = COALESCE(?, threads_url),
        photo = COALESCE(?, photo), 
        logo_url = COALESCE(?, logo_url), 
        banner_url = COALESCE(?, banner_url), 
        birthdate = COALESCE(?, birthdate), 
        birthplace = COALESCE(?, birthplace),
        biographie = COALESCE(?, biographie),
        link_apple = COALESCE(?, link_apple),
        link_spotify = COALESCE(?, link_spotify),
        link_amazon = COALESCE(?, link_amazon),
        link_soundcloud = COALESCE(?, link_soundcloud),
        link_website = COALESCE(?, link_website),
        link_fb = COALESCE(?, link_fb),
        link_insta = COALESCE(?, link_insta),
        link_x = COALESCE(?, link_x),
        link_wiki = COALESCE(?, link_wiki),
        id_ddex = COALESCE(?, id_ddex),
        id_musicbrainz = COALESCE(?, id_musicbrainz),
        id_allmusic = COALESCE(?, id_allmusic),
        id_isni = COALESCE(?, id_isni),
        schema_json = COALESCE(?, schema_json)
    WHERE id = ? AND (user_uid = ? OR ? = 1)
  `).bind(
    data.name !== void 0 ? data.name : null,
    data.primaryGenre !== void 0 ? data.primaryGenre || data.genre : null,
    data.genre !== void 0 ? data.genre || data.primaryGenre : null,
    data.spotifyId !== void 0 ? data.spotifyId : null,
    data.appleMusicId !== void 0 ? data.appleMusicId : null,
    data.facebookUrl !== void 0 ? data.facebookUrl : null,
    data.instagramUrl !== void 0 ? data.instagramUrl : null,
    data.youtubeUrl !== void 0 ? data.youtubeUrl : null,
    data.tiktokUrl !== void 0 ? data.tiktokUrl : null,
    data.threadsUrl !== void 0 ? data.threadsUrl : null,
    data.photo !== void 0 ? data.photo : null,
    data.logoUrl !== void 0 ? data.logoUrl : null,
    data.bannerUrl !== void 0 ? data.bannerUrl : null,
    data.birthdate !== void 0 ? data.birthdate : null,
    data.birthplace !== void 0 ? data.birthplace : null,
    data.biographie !== void 0 ? data.biographie : null,
    data.linkApple !== void 0 ? data.linkApple : null,
    data.linkSpotify !== void 0 ? data.linkSpotify : null,
    data.linkAmazon !== void 0 ? data.linkAmazon : null,
    data.linkSoundcloud !== void 0 ? data.linkSoundcloud : null,
    data.linkWebsite !== void 0 ? data.linkWebsite : null,
    data.linkFb !== void 0 ? data.linkFb : null,
    data.linkInsta !== void 0 ? data.linkInsta : null,
    data.linkX !== void 0 ? data.linkX : null,
    data.linkWiki !== void 0 ? data.linkWiki : null,
    data.idDdex !== void 0 ? data.idDdex : null,
    data.idMusicbrainz !== void 0 ? data.idMusicbrainz : null,
    data.idAllmusic !== void 0 ? data.idAllmusic : null,
    data.idIsni !== void 0 ? data.idIsni : null,
    schemaJson,
    artistId,
    uid,
    isAdminUser ? 1 : 0
  ).run();
  return corsJson({ success: true });
}
__name(patchArtist, "patchArtist");
async function deleteArtist(env, uid, artistId, isAdminUser = false) {
  await env.DB.prepare("DELETE FROM artists WHERE id = ? AND (user_uid = ? OR ? = 1)").bind(artistId, uid, isAdminUser ? 1 : 0).run();
  return corsJson({ success: true });
}
__name(deleteArtist, "deleteArtist");
function formatArtistRow(row) {
  if (!row) return null;
  let schemaJson = row.schema_json || null;
  try {
    if (typeof schemaJson === "string" && (schemaJson.startsWith("{") || schemaJson.startsWith("["))) {
      schemaJson = JSON.parse(schemaJson);
    }
  } catch (e) {
  }
  return {
    id: row.id,
    userUid: row.user_uid,
    name: row.name,
    primaryGenre: row.primary_genre || row.genre,
    genre: row.genre || row.primary_genre,
    feat: row.feat,
    toolostArtistId: row.toolost_artist_id,
    spotifyId: row.spotify_id,
    appleMusicId: row.apple_music_id,
    audiomackId: row.audiomack_id,
    evenArtistId: row.even_artist_id,
    facebookUrl: row.facebook_url,
    instagramUrl: row.instagram_url,
    youtubeUrl: row.youtube_url,
    youtubeChannelId: row.youtube_channel_id || null,
    youtubeChannelName: row.youtube_channel_name || null,
    youtubeConnectedAt: row.youtube_connected_at || null,
    tiktokUrl: row.tiktok_url,
    threadsUrl: row.threads_url,
    photo: row.photo,
    logoUrl: row.logo_url,
    bannerUrl: row.banner_url,
    birthdate: row.birthdate,
    birthplace: row.birthplace,
    contactEmail: row.contact_email,
    biographie: row.biographie,
    linkApple: row.link_apple || "",
    linkSpotify: row.link_spotify || "",
    linkAmazon: row.link_amazon || "",
    linkSoundcloud: row.link_soundcloud || "",
    linkWebsite: row.link_website || "",
    linkFb: row.link_fb || "",
    linkInsta: row.link_insta || "",
    linkX: row.link_x || "",
    linkWiki: row.link_wiki || "",
    idDdex: row.id_ddex || "",
    idMusicbrainz: row.id_musicbrainz || "",
    idAllmusic: row.id_allmusic || "",
    idIsni: row.id_isni || "",
    schemaJson,
    createdAt: row.created_at
  };
}
__name(formatArtistRow, "formatArtistRow");
async function getAllReleases(env, url) {
  const status = url.searchParams.get("status");
  let query = "SELECT * FROM releases";
  const params = [];
  if (status) {
    query += " WHERE status = ?";
    params.push(status);
  }
  query += " ORDER BY created_at DESC";
  const { results } = await env.DB.prepare(query).bind(...params).all();
  return corsJson({ releases: (results || []).map((r) => formatReleaseRow(r, { includePremierePassword: false })) });
}
__name(getAllReleases, "getAllReleases");
async function getUserReleases(env, uid) {
  const { results } = await env.DB.prepare("SELECT * FROM releases WHERE user_uid = ? ORDER BY created_at DESC").bind(uid).all();
  return corsJson((results || []).map((r) => formatReleaseRow(r, { includePremierePassword: true })));
}
__name(getUserReleases, "getUserReleases");
async function getRelease(env, uid, releaseId, isAdminUser = false) {
  const row = isAdminUser ? await env.DB.prepare("SELECT * FROM releases WHERE id = ?").bind(releaseId).first() : await env.DB.prepare("SELECT * FROM releases WHERE id = ? AND user_uid = ?").bind(releaseId, uid).first();
  if (!row) return corsJson({ error: "Sortie non trouv\xE9e" }, 404);
  return corsJson(formatReleaseRow(row, { includePremierePassword: true }));
}
__name(getRelease, "getRelease");
async function getPublicRelease(env, releaseId) {
  const row = await env.DB.prepare("SELECT * FROM releases WHERE id = ?").bind(releaseId).first();
  if (!row) return corsJson({ error: "Sortie non trouv\xE9e" }, 404);
  return corsJson(formatReleaseRow(row, { includePremierePassword: false }));
}
__name(getPublicRelease, "getPublicRelease");
async function getAdminRelease(env, path, isAdminUser) {
  if (!isAdminUser) return corsJson({ error: "Acc\xE8s administrateur requis" }, 403);
  const releaseId = path.split("/").pop();
  const row = await env.DB.prepare("SELECT * FROM releases WHERE id = ?").bind(releaseId).first();
  if (!row) return corsJson({ error: "Sortie non trouv\xE9e" }, 404);
  return corsJson(formatReleaseRow(row, { includePremierePassword: true }));
}
__name(getAdminRelease, "getAdminRelease");
async function createRelease(env, uid, request, ctx) {
  const data = await request.json();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const formattedTerritories = typeof data.territories === "object" ? JSON.stringify(data.territories) : data.territories || "Tous les pays (Monde entier)";
  const artistName = data.artistName || "";
  const labelName = (data.labelName || data.label || "Morgann Music CP").trim();
  const customC = data.copyrightLineC?.trim() || artistName;
  const copyrightLineC = `${customC} | Distribu\xE9 par Morgann Music CP. Tous les droits sont r\xE9serv\xE9s \xE0 ${artistName}.`;
  const customP = data.copyrightLineP?.trim() || "Morgann Music CP";
  const copyrightLineP = `${customP} | Distribu\xE9 par Morgann Music CP. Tous les droits sont r\xE9serv\xE9s \xE0 ${artistName}.`;
  const coverUrl = data.coverUrl || "";
  const pochetteHd = data.pochetteHauteDefinition || data.pochette_haute_definition || "";
  const schemaJson = typeof data.schemaJson === "object" ? JSON.stringify(data.schemaJson) : data.schemaJson || data.schema_json || null;
  const res = await env.DB.prepare(`
    INSERT INTO releases (
      user_uid, title, type, artist_name, cover_url, pochette_haute_definition, status, release_date,
      original_release_date, preorder_date, timezone, exact_time, primary_genre, secondary_genre,
      language, is_instrumental, label_name, copyright_line_c, copyright_line_p, std_copyright,
      manual_platforms, selected_platforms, additional_deliveries, version_line, licence_type,
      upc, catalog_number, territories, tracks, feats, apple_motion_11, apple_motion_34,
      animated_cover_url, release_url, spotify_url, apple_url, deezer_url, amazon_url,
      youtube_music_url, tidal_url, qobuz_url, soundcloud_url, bandcamp_url, napster_url,
      pandora_url, beatport_url, traxsource_url, tiktok_url, instagram_url, shazam_url,
      tencent_url, netease_url, boomplay_url, anghami_url, vk_url, yandex_url,
      show_on_mmcp_catalog, premiere_slug, premiere_password, premiere_start_date,
      premiere_end_date, premiere_is_active, dolby_atmos, schema_json, created_at, updated_at
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?
    )
  `).bind(
    uid,
    data.title || "",
    data.type || "Single",
    artistName,
    coverUrl,
    pochetteHd,
    data.status || "brouillon",
    data.releaseDate || "",
    data.originalReleaseDate || "",
    data.preorderDate || "",
    data.timezone || "",
    data.exactTime || "",
    data.primaryGenre || "",
    data.secondaryGenre || "",
    data.language || "",
    data.isInstrumental ? 1 : 0,
    labelName,
    copyrightLineC,
    copyrightLineP,
    data.stdCopyright || "",
    data.manualPlatforms ? 1 : 0,
    JSON.stringify(data.selectedPlatforms || []),
    JSON.stringify(data.additionalDeliveries || []),
    data.versionLine || "",
    data.licenceType || "Copyright",
    data.upc || "",
    data.catalogNumber || "",
    formattedTerritories,
    JSON.stringify(data.tracks || []),
    JSON.stringify(data.feats || []),
    data.appleMotion11 || null,
    data.appleMotion34 || null,
    data.animatedCoverUrl || null,
    data.releaseUrl || null,
    data.spotifyUrl || null,
    data.appleUrl || null,
    data.deezerUrl || null,
    data.amazonUrl || null,
    data.youtubeMusicUrl || null,
    data.tidalUrl || null,
    data.qobuzUrl || null,
    data.soundcloudUrl || null,
    data.bandcampUrl || null,
    data.napsterUrl || null,
    data.pandoraUrl || null,
    data.beatportUrl || null,
    data.traxsourceUrl || null,
    data.tiktokUrl || null,
    data.instagramUrl || null,
    data.shazamUrl || null,
    data.tencentUrl || null,
    data.neteaseUrl || null,
    data.boomplayUrl || null,
    data.anghamiUrl || null,
    data.vkUrl || null,
    data.yandexUrl || null,
    data.showOnMmcpCatalog !== false ? 1 : 0,
    data.premiereSlug || null,
    data.premierePassword || null,
    data.premiereStartDate || null,
    data.premiereEndDate || null,
    data.premiereIsActive ? 1 : 0,
    data.dolbyAtmos ? 1 : 0,
    schemaJson,
    now,
    now
  ).run();
  await sendNotification(
    env,
    ctx,
    uid,
    "Nouvelle sortie cr\xE9\xE9e",
    `Votre sortie "${data.title || "Sans titre"}" a \xE9t\xE9 cr\xE9\xE9e avec succ\xE8s.`,
    "release",
    `/sortie.html?id=${res.meta.last_row_id}`
  );
  if (isMmcpVerificationStatus(data.status || "brouillon")) {
    await notifyAdmins(env, ctx, {
      title: `Nouvelle sortie en v\xE9rification MMCP`,
      message: `La sortie "${data.title || "Sans titre"}" a \xE9t\xE9 soumise au statut "${data.status || "verification mmcp"}" et doit \xEAtre v\xE9rifi\xE9e par MMCP.`,
      type: "release",
      link: `/portail/admin/sorties.html?release=${res.meta.last_row_id}`
    });
  }
  return corsJson({ id: res.meta.last_row_id, success: true }, 201);
}
__name(createRelease, "createRelease");
async function patchRelease(env, uid, releaseId, request, ctx, isAdminUser = false) {
  try {
    const data = await request.json();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const rel = await env.DB.prepare("SELECT user_uid, title, status, cover_url, pochette_haute_definition FROM releases WHERE id = ?").bind(releaseId).first();
    if (!rel) {
      return corsJson({ error: "Sortie non trouv\xE9e" }, 404);
    }
    if (!isAdminUser && rel.user_uid !== uid) {
      return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
    }
    let targetUserUid = null;
    if (data.userUid !== void 0 || data.user_uid !== void 0) {
      const requestedUid = String(data.userUid !== void 0 ? data.userUid : data.user_uid || "").trim();
      if (requestedUid) {
        const targetUser = await env.DB.prepare("SELECT uid FROM users WHERE uid = ?").bind(requestedUid).first();
        if (!targetUser) {
          return corsJson({ error: "Compte cible introuvable" }, 404);
        }
        targetUserUid = targetUser.uid;
      }
    } else if (data.targetEmail !== void 0) {
      const requestedEmail = String(data.targetEmail || "").trim().toLowerCase();
      if (requestedEmail) {
        const targetUser = await env.DB.prepare("SELECT uid FROM users WHERE LOWER(email) = LOWER(?)").bind(requestedEmail).first();
        if (!targetUser) {
          return corsJson({ error: "Aucun compte trouv\xE9 avec cette adresse e-mail" }, 404);
        }
        targetUserUid = targetUser.uid;
      }
    }
    let formattedTerritories = null;
    if (data.territories !== void 0) {
      formattedTerritories = typeof data.territories === "object" ? JSON.stringify(data.territories) : data.territories;
    }
    let schemaJson = null;
    if (data.schemaJson !== void 0 || data.schema_json !== void 0) {
      const val = data.schemaJson !== void 0 ? data.schemaJson : data.schema_json;
      schemaJson = typeof val === "object" ? JSON.stringify(val) : val;
    }
    const resolvedLabelName = data.labelName !== void 0 ? data.labelName : data.label !== void 0 ? data.label : null;
    const pochetteHd = data.pochetteHauteDefinition !== void 0 ? data.pochetteHauteDefinition : data.pochette_haute_definition !== void 0 ? data.pochette_haute_definition : null;
    await env.DB.prepare(`
      UPDATE releases SET 
        user_uid = COALESCE(?, user_uid),
        title = COALESCE(?, title),
        type = COALESCE(?, type),
        artist_name = COALESCE(?, artist_name),
        cover_url = COALESCE(?, cover_url),
        pochette_haute_definition = COALESCE(?, pochette_haute_definition),
        status = COALESCE(?, status),
        release_date = COALESCE(?, release_date),
        original_release_date = COALESCE(?, original_release_date),
        preorder_date = COALESCE(?, preorder_date),
        timezone = COALESCE(?, timezone),
        exact_time = COALESCE(?, exact_time),
        primary_genre = COALESCE(?, primary_genre),
        secondary_genre = COALESCE(?, secondary_genre),
        language = COALESCE(?, language),
        is_instrumental = COALESCE(?, is_instrumental),
        label_name = COALESCE(?, label_name),
        copyright_line_c = COALESCE(?, copyright_line_c),
        copyright_line_p = COALESCE(?, copyright_line_p),
        std_copyright = COALESCE(?, std_copyright),
        manual_platforms = COALESCE(?, manual_platforms),
        selected_platforms = COALESCE(?, selected_platforms),
        additional_deliveries = COALESCE(?, additional_deliveries),
        version_line = COALESCE(?, version_line),
        licence_type = COALESCE(?, licence_type),
        upc = COALESCE(?, upc),
        catalog_number = COALESCE(?, catalog_number),
        territories = COALESCE(?, territories),
        tracks = COALESCE(?, tracks),
        feats = COALESCE(?, feats),
        apple_motion_11 = COALESCE(?, apple_motion_11),
        apple_motion_34 = COALESCE(?, apple_motion_34),
        animated_cover_url = COALESCE(?, animated_cover_url),
        release_url = COALESCE(?, release_url),
        spotify_url = COALESCE(?, spotify_url),
        apple_url = COALESCE(?, apple_url),
        deezer_url = COALESCE(?, deezer_url),
        amazon_url = COALESCE(?, amazon_url),
        youtube_music_url = COALESCE(?, youtube_music_url),
        tidal_url = COALESCE(?, tidal_url),
        qobuz_url = COALESCE(?, qobuz_url),
        soundcloud_url = COALESCE(?, soundcloud_url),
        bandcamp_url = COALESCE(?, bandcamp_url),
        napster_url = COALESCE(?, napster_url),
        pandora_url = COALESCE(?, pandora_url),
        beatport_url = COALESCE(?, beatport_url),
        traxsource_url = COALESCE(?, traxsource_url),
        tiktok_url = COALESCE(?, tiktok_url),
        instagram_url = COALESCE(?, instagram_url),
        shazam_url = COALESCE(?, shazam_url),
        tencent_url = COALESCE(?, tencent_url),
        netease_url = COALESCE(?, netease_url),
        boomplay_url = COALESCE(?, boomplay_url),
        anghami_url = COALESCE(?, anghami_url),
        vk_url = COALESCE(?, vk_url),
        yandex_url = COALESCE(?, yandex_url),
        show_on_mmcp_catalog = COALESCE(?, show_on_mmcp_catalog),
        premiere_slug = COALESCE(?, premiere_slug),
        premiere_password = COALESCE(?, premiere_password),
        premiere_start_date = COALESCE(?, premiere_start_date),
        premiere_end_date = COALESCE(?, premiere_end_date),
        premiere_is_active = COALESCE(?, premiere_is_active),
        dolby_atmos = COALESCE(?, dolby_atmos),
        schema_json = COALESCE(?, schema_json),
        updated_at = ?
      WHERE id = ?
    `).bind(
      targetUserUid,
      data.title !== void 0 ? data.title : null,
      data.type !== void 0 ? data.type : null,
      data.artistName !== void 0 ? data.artistName : null,
      data.coverUrl !== void 0 ? data.coverUrl : null,
      pochetteHd,
      data.status !== void 0 ? data.status : null,
      data.releaseDate !== void 0 ? data.releaseDate : null,
      data.originalReleaseDate !== void 0 ? data.originalReleaseDate : null,
      data.preorderDate !== void 0 ? data.preorderDate : null,
      data.timezone !== void 0 ? data.timezone : null,
      data.exactTime !== void 0 ? data.exactTime : null,
      data.primaryGenre !== void 0 ? data.primaryGenre : null,
      data.secondaryGenre !== void 0 ? data.secondaryGenre : null,
      data.language !== void 0 ? data.language : null,
      data.isInstrumental !== void 0 ? data.isInstrumental ? 1 : 0 : null,
      resolvedLabelName,
      data.copyrightLineC !== void 0 ? data.copyrightLineC : null,
      data.copyrightLineP !== void 0 ? data.copyrightLineP : null,
      data.stdCopyright !== void 0 ? data.stdCopyright : null,
      data.manualPlatforms !== void 0 ? data.manualPlatforms ? 1 : 0 : null,
      data.selectedPlatforms !== void 0 ? JSON.stringify(data.selectedPlatforms) : null,
      data.additionalDeliveries !== void 0 ? JSON.stringify(data.additionalDeliveries) : null,
      data.versionLine !== void 0 ? data.versionLine : null,
      data.licenceType !== void 0 ? data.licenceType : null,
      data.upc !== void 0 ? data.upc : null,
      data.catalogNumber !== void 0 ? data.catalogNumber : null,
      formattedTerritories,
      data.tracks !== void 0 ? JSON.stringify(data.tracks) : null,
      data.feats !== void 0 ? JSON.stringify(data.feats) : null,
      data.appleMotion11 !== void 0 ? data.appleMotion11 : null,
      data.appleMotion34 !== void 0 ? data.appleMotion34 : null,
      data.animatedCoverUrl !== void 0 ? data.animatedCoverUrl : null,
      data.releaseUrl !== void 0 ? data.releaseUrl : null,
      data.spotifyUrl !== void 0 ? data.spotifyUrl : null,
      data.appleUrl !== void 0 ? data.appleUrl : null,
      data.deezerUrl !== void 0 ? data.deezerUrl : null,
      data.amazonUrl !== void 0 ? data.amazonUrl : null,
      data.youtubeMusicUrl !== void 0 ? data.youtubeMusicUrl : null,
      data.tidalUrl !== void 0 ? data.tidalUrl : null,
      data.qobuzUrl !== void 0 ? data.qobuzUrl : null,
      data.soundcloudUrl !== void 0 ? data.soundcloudUrl : null,
      data.bandcampUrl !== void 0 ? data.bandcampUrl : null,
      data.napsterUrl !== void 0 ? data.napsterUrl : null,
      data.pandoraUrl !== void 0 ? data.pandoraUrl : null,
      data.beatportUrl !== void 0 ? data.beatportUrl : null,
      data.traxsourceUrl !== void 0 ? data.traxsourceUrl : null,
      data.tiktokUrl !== void 0 ? data.tiktokUrl : null,
      data.instagramUrl !== void 0 ? data.instagramUrl : null,
      data.shazamUrl !== void 0 ? data.shazamUrl : null,
      data.tencentUrl !== void 0 ? data.tencentUrl : null,
      data.neteaseUrl !== void 0 ? data.neteaseUrl : null,
      data.boomplayUrl !== void 0 ? data.boomplayUrl : null,
      data.anghamiUrl !== void 0 ? data.anghamiUrl : null,
      data.vkUrl !== void 0 ? data.vkUrl : null,
      data.yandexUrl !== void 0 ? data.yandexUrl : null,
      data.showOnMmcpCatalog !== void 0 ? data.showOnMmcpCatalog ? 1 : 0 : null,
      data.premiereSlug !== void 0 ? data.premiereSlug : null,
      data.premierePassword !== void 0 ? data.premierePassword : null,
      data.premiereStartDate !== void 0 ? data.premiereStartDate : null,
      data.premiereEndDate !== void 0 ? data.premiereEndDate : null,
      data.premiereIsActive !== void 0 ? data.premiereIsActive ? 1 : 0 : null,
      data.dolbyAtmos !== void 0 ? data.dolbyAtmos ? 1 : 0 : null,
      schemaJson,
      now,
      releaseId
    ).run();
    const finalUserUid = targetUserUid || rel.user_uid;
    if (data.status && data.status !== rel.status) {
      await triggerReleaseStatusNotification(env, ctx, finalUserUid, rel.title, releaseId, rel.status, data.status);
    }
    return corsJson({ id: releaseId, userUid: finalUserUid, success: true });
  } catch (err) {
    console.error("Erreur patchRelease :", err);
    return corsJson({ error: `Erreur mise \xE0 jour: ${err.message}` }, 500);
  }
}
__name(patchRelease, "patchRelease");
async function adminPatchRelease(env, userId, request, path, ctx) {
  try {
    const data = await request.json();
    const releaseId = data.id || (path ? path.split("/").pop() : null);
    if (!releaseId) return corsJson({ error: "ID de sortie manquant" }, 400);
    const rel = await env.DB.prepare("SELECT user_uid, title, status FROM releases WHERE id = ?").bind(releaseId).first();
    let targetUserUid = null;
    if (data.userUid !== void 0 || data.user_uid !== void 0) {
      const requestedUid = String(data.userUid !== void 0 ? data.userUid : data.user_uid || "").trim();
      if (requestedUid) {
        const targetUser = await env.DB.prepare("SELECT uid FROM users WHERE uid = ?").bind(requestedUid).first();
        if (!targetUser) {
          return corsJson({ error: "Compte cible introuvable" }, 404);
        }
        targetUserUid = targetUser.uid;
      }
    }
    let schemaJson = null;
    if (data.schemaJson !== void 0 || data.schema_json !== void 0) {
      const val = data.schemaJson !== void 0 ? data.schemaJson : data.schema_json;
      schemaJson = typeof val === "object" ? JSON.stringify(val) : val;
    }
    await env.DB.prepare(`UPDATE releases SET user_uid = COALESCE(?, user_uid), artist_name = COALESCE(?, artist_name), status = COALESCE(?, status), upc = COALESCE(?, upc), catalog_number = COALESCE(?, catalog_number), schema_json = COALESCE(?, schema_json), updated_at = ? WHERE id = ?`).bind(
      targetUserUid,
      data.artistName || null,
      data.status || null,
      data.upc || null,
      data.catalogNumber || null,
      schemaJson,
      (/* @__PURE__ */ new Date()).toISOString(),
      releaseId
    ).run();
    const finalUserUid = targetUserUid || rel?.user_uid;
    if (rel && data.status && data.status !== rel.status) {
      await triggerReleaseStatusNotification(env, ctx, finalUserUid, rel.title, releaseId, rel.status, data.status);
    }
    return corsJson({ success: true, userUid: finalUserUid });
  } catch (err) {
    console.error("Erreur adminPatchRelease :", err);
    return corsJson({ error: `Erreur mise \xE0 jour admin: ${err.message}` }, 500);
  }
}
__name(adminPatchRelease, "adminPatchRelease");
async function deleteRelease(env, uid, releaseId, isAdminUser = false) {
  await env.DB.prepare("DELETE FROM releases WHERE id = ? AND (user_uid = ? OR ? = 1)").bind(releaseId, uid, isAdminUser ? 1 : 0).run();
  return corsJson({ success: true });
}
__name(deleteRelease, "deleteRelease");
function formatReleaseRow(row, options = {}) {
  if (!row) return null;
  let selectedPlatforms = [];
  try {
    selectedPlatforms = JSON.parse(row.selected_platforms || "[]");
  } catch (e) {
  }
  let additionalDeliveries = [];
  try {
    additionalDeliveries = JSON.parse(row.additional_deliveries || "[]");
  } catch (e) {
  }
  let tracks = [];
  try {
    tracks = JSON.parse(row.tracks || "[]");
  } catch (e) {
  }
  let feats = [];
  try {
    feats = JSON.parse(row.feats || "[]");
  } catch (e) {
  }
  let territories = row.territories || "Tous les pays (Monde entier)";
  try {
    if (typeof territories === "string" && (territories.startsWith("[") || territories.startsWith("{"))) {
      territories = JSON.parse(territories);
    }
  } catch (e) {
  }
  let schemaJson = row.schema_json || null;
  try {
    if (typeof schemaJson === "string" && (schemaJson.startsWith("{") || schemaJson.startsWith("["))) {
      schemaJson = JSON.parse(schemaJson);
    }
  } catch (e) {
  }
  const artistName = row.artist_name || "";
  let labelName = row.label_name || "";
  let copyrightLineC = row.copyright_line_c || "";
  let copyrightLineP = row.copyright_line_p || "";
  if (!labelName.trim()) labelName = "Morgann Music CP";
  if (!copyrightLineC.trim()) copyrightLineC = artistName;
  if (!copyrightLineP.trim()) copyrightLineP = "Morgann Music CP";
  const formatted = {
    id: row.id,
    userUid: row.user_uid,
    userId: row.user_uid,
    title: row.title || "",
    type: row.type || "Single",
    artistName,
    coverUrl: row.cover_url || "",
    pochetteHauteDefinition: row.pochette_haute_definition || "",
    status: row.status || "brouillon",
    releaseDate: row.release_date || "",
    originalReleaseDate: row.original_release_date || "",
    preorderDate: row.preorder_date || "",
    timezone: row.timezone || "",
    exactTime: row.exact_time || "",
    primaryGenre: row.primary_genre || "",
    secondaryGenre: row.secondary_genre || "",
    language: row.language || "",
    isInstrumental: Boolean(row.is_instrumental),
    label: labelName,
    labelName,
    copyrightLineC,
    copyrightLineP,
    std_copyright: row.std_copyright || "",
    manualPlatforms: Boolean(row.manual_platforms),
    selectedPlatforms,
    additionalDeliveries,
    versionLine: row.version_line || "",
    licenceType: row.licence_type || "Copyright",
    upc: row.upc || "",
    catalogNumber: row.catalog_number || "",
    territories,
    tracks,
    feats,
    appleMotion11: row.apple_motion_11 || null,
    appleMotion34: row.apple_motion_34 || null,
    animatedCoverUrl: row.animated_cover_url || null,
    releaseUrl: row.release_url || null,
    spotifyUrl: row.spotify_url || null,
    appleUrl: row.apple_url || null,
    deezerUrl: row.deezer_url || null,
    amazonUrl: row.amazon_url || null,
    youtubeMusicUrl: row.youtube_music_url || null,
    tidalUrl: row.tidal_url || null,
    qobuzUrl: row.qobuz_url || null,
    soundcloudUrl: row.soundcloud_url || null,
    bandcampUrl: row.bandcamp_url || null,
    napsterUrl: row.napster_url || null,
    pandoraUrl: row.pandora_url || null,
    beatportUrl: row.beatport_url || null,
    traxsourceUrl: row.traxsource_url || null,
    tiktokUrl: row.tiktok_url || null,
    instagramUrl: row.instagram_url || null,
    shazamUrl: row.shazam_url || null,
    tencentUrl: row.tencent_url || null,
    neteaseUrl: row.netease_url || null,
    boomplayUrl: row.boomplay_url || null,
    anghamiUrl: row.anghami_url || null,
    vkUrl: row.vk_url || null,
    yandexUrl: row.yandex_url || null,
    showOnMmcpCatalog: row.show_on_mmcp_catalog !== 0,
    premiereSlug: row.premiere_slug || null,
    premiereStartDate: row.premiere_start_date || null,
    premiereEndDate: row.premiere_end_date || null,
    premiereIsActive: Boolean(row.premiere_is_active),
    dolbyAtmos: Boolean(row.dolby_atmos),
    schemaJson,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
  if (options.includePremierePassword) {
    formatted.premierePassword = row.premiere_password || null;
  }
  return formatted;
}
__name(formatReleaseRow, "formatReleaseRow");
async function uploadFile(env, userId, type, request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!file) {
      return corsJson({ error: "Aucun fichier fourni" }, 400);
    }
    const filename = file.name || "upload";
    const ext = filename.split(".").pop();
    const key = `${type}/${userId}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${ext}`;
    const bucket = getBucket(env, type);
    if (bucket) {
      await bucket.put(key, file.stream(), {
        httpMetadata: { contentType: file.type || getContentType(ext) }
      });
    } else if (env.FILES_KV) {
      await env.FILES_KV.put(key, await file.arrayBuffer());
    } else {
      return corsJson({ error: "Stockage R2 non configur\xE9 sur le worker" }, 500);
    }
    const url = `/api/files/${encodeURIComponent(key)}`;
    return corsJson({ key, url, success: true });
  } catch (err) {
    return corsJson({ error: `Erreur de t\xE9l\xE9versement: ${err.message}` }, 500);
  }
}
__name(uploadFile, "uploadFile");
async function uploadChunk(env, userId, request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const chunkIndex = Number(formData.get("chunkIndex"));
    const totalChunks = Number(formData.get("totalChunks"));
    const uploadId = String(formData.get("uploadId") || "");
    const type = String(formData.get("type") || "track");
    if (!file || !uploadId) {
      return corsJson({ error: "Chunk invalide" }, 400);
    }
    const bucket = getBucket(env, type);
    if (!bucket) {
      return corsJson({ error: "Stockage R2 non configur\xE9 sur le worker" }, 500);
    }
    const chunkKey = `uploads/chunks/${userId}/${type}/${uploadId}/${chunkIndex}.part`;
    await bucket.put(chunkKey, file.stream(), {
      httpMetadata: { contentType: file.type || "application/octet-stream" }
    });
    return corsJson({ success: true, chunkIndex, totalChunks, uploadId, key: chunkKey });
  } catch (err) {
    return corsJson({ error: `Erreur d'envoi de chunk: ${err.message}` }, 500);
  }
}
__name(uploadChunk, "uploadChunk");
async function completeChunkUpload(env, userId, request) {
  try {
    const formData = await request.formData();
    const uploadId = String(formData.get("uploadId") || "");
    const type = String(formData.get("type") || "track");
    const originalFileName = String(formData.get("originalFileName") || "upload.bin");
    const bucket = getBucket(env, type);
    if (!bucket) {
      return corsJson({ error: "Stockage R2 non configur\xE9 sur le worker" }, 500);
    }
    const prefix = `uploads/chunks/${userId}/${type}/${uploadId}/`;
    const listing = await bucket.list({ prefix });
    const chunks = (listing.objects || []).sort((a, b) => {
      const aIndex = Number((a.key.split("/").pop() || "0").replace(/\.part$/, ""));
      const bIndex = Number((b.key.split("/").pop() || "0").replace(/\.part$/, ""));
      return aIndex - bIndex;
    });
    if (!chunks.length) {
      return corsJson({ error: "Aucun chunk trouv\xE9 pour reconstitution" }, 400);
    }
    const ext = originalFileName.split(".").pop() || "bin";
    const finalKey = `${type}/${userId}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${ext}`;
    const contentType = getContentType(ext);
    if (typeof bucket.createMultipartUpload === "function") {
      const multipart = await bucket.createMultipartUpload(finalKey, {
        httpMetadata: { contentType }
      });
      const uploadedParts = [];
      for (let index = 0; index < chunks.length; index++) {
        const chunk = chunks[index];
        const object = await bucket.get(chunk.key);
        if (!object || !object.body) {
          throw new Error(`Chunk ${index} introuvable lors de la reconstitution`);
        }
        const partData = await object.arrayBuffer();
        const partNumber = index + 1;
        const uploadedPart = await multipart.uploadPart(partNumber, partData);
        const etag = uploadedPart?.etag ?? uploadedPart?.ETag ?? uploadedPart;
        uploadedParts.push({ partNumber, etag: String(etag) });
      }
      await multipart.complete(uploadedParts);
    } else {
      let totalLength = 0;
      const buffers = [];
      for (const chunk of chunks) {
        const obj = await bucket.get(chunk.key);
        if (!obj) continue;
        const buf = await obj.arrayBuffer();
        buffers.push(new Uint8Array(buf));
        totalLength += buf.byteLength;
      }
      const combined = new Uint8Array(totalLength);
      let offset = 0;
      for (const buf of buffers) {
        combined.set(buf, offset);
        offset += buf.byteLength;
      }
      await bucket.put(finalKey, combined.buffer, {
        httpMetadata: { contentType }
      });
    }
    for (let i = 0; i < chunks.length; i += 10) {
      await Promise.all(chunks.slice(i, i + 10).map((chunk) => bucket.delete(chunk.key)));
    }
    const url = `/api/files/${encodeURIComponent(finalKey)}`;
    return corsJson({ key: finalKey, url, success: true, uploadId });
  } catch (err) {
    return corsJson({ error: `Erreur de reconstitution: ${err.message}` }, 500);
  }
}
__name(completeChunkUpload, "completeChunkUpload");
async function serveFile(env, rawKey) {
  try {
    let decoded = String(rawKey || "").trim();
    try {
      decoded = decodeURIComponent(decoded);
    } catch {
    }
    let key = decoded.replace(/^\/+/, "");
    if (key.startsWith("api/files/")) {
      key = key.replace(/^api\/files\//, "");
    }
    if (key.startsWith("/api/files/")) {
      key = key.replace(/^\/api\/files\//, "");
    }
    if (!key) {
      return corsResponse("Fichier non trouv\xE9", 404);
    }
    const isMediaKey = /^(track|atmos|inst|motion|cover|pochette|lyrics|lrics|document|logo|storage)\//.test(key);
    const bucket = isMediaKey ? env.STORAGE || env.BUCKET || env.MEDIA_BUCKET || env.R2 : env.BUCKET || env.MEDIA_BUCKET || env.STORAGE || env.R2;
    if (bucket) {
      const object = await bucket.get(key);
      if (!object) return corsResponse("Fichier non trouv\xE9", 404);
      const headers = new Headers();
      object.writeHttpMetadata(headers);
      const ext = key.split(".").pop()?.toLowerCase();
      if (ext === "mp4") {
        headers.set("content-type", "video/mp4");
      } else if (ext === "lrc" || ext === "srt") {
        headers.set("content-type", "text/plain; charset=utf-8");
      } else if (ext === "pdf") {
        headers.set("content-type", "application/pdf");
      }
      headers.set("etag", object.httpEtag);
      headers.set("Access-Control-Allow-Origin", "*");
      headers.set("Accept-Ranges", "bytes");
      headers.set("Cache-Control", "public, max-age=86400");
      return new Response(object.body, { headers });
    }
    if (env.FILES_KV) {
      const value = await env.FILES_KV.get(key, "arrayBuffer");
      if (!value) return corsResponse("Fichier non trouv\xE9", 404);
      return new Response(value, {
        headers: {
          ...corsHeaders(),
          "Content-Type": "text/plain; charset=utf-8"
        }
      });
    }
    return corsResponse("Stockage non disponible", 500);
  } catch (err) {
    return corsResponse(`Erreur: ${err.message}`, 500);
  }
}
__name(serveFile, "serveFile");
async function getAllReviews(env) {
  const { results } = await env.DB.prepare("SELECT * FROM reviews ORDER BY created_at DESC").all();
  return corsJson(results || []);
}
__name(getAllReviews, "getAllReviews");
async function upsertReview(env, request, authenticatedUid) {
  try {
    const data = await request.json();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const userUid = authenticatedUid;
    const artistName = String(data.artistName || data.artist_name || "").trim();
    const rating = Math.min(5, Math.max(1, Number(data.rating) || 5));
    const comment = String(data.comment || data.message || "").trim();
    await env.DB.prepare(`
      INSERT INTO reviews (user_uid, artist_name, rating, comment, message, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).bind(userUid, artistName, rating, comment, comment, now, now).run();
    return corsJson({ success: true });
  } catch (err) {
    console.error("Erreur upsertReview:", err);
    return corsJson({ error: err.message }, 500);
  }
}
__name(upsertReview, "upsertReview");
async function updateReview(env, reviewId, request, userId, isAdminUser = false) {
  try {
    const existing = await env.DB.prepare("SELECT user_uid FROM reviews WHERE id = ?").bind(reviewId).first();
    if (!existing) return corsJson({ error: "Avis non trouv\xE9" }, 404);
    if (!isAdminUser && existing.user_uid !== userId) {
      return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
    }
    const data = await request.json();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const rating = Math.min(5, Math.max(1, Number(data.rating) || 5));
    const comment = String(data.comment || data.message || "").trim();
    await env.DB.prepare(`
      UPDATE reviews 
      SET rating = ?, comment = ?, message = ?, updated_at = ?
      WHERE id = ?
    `).bind(rating, comment, comment, now, reviewId).run();
    return corsJson({ success: true });
  } catch (err) {
    console.error("Erreur updateReview:", err);
    return corsJson({ error: err.message }, 500);
  }
}
__name(updateReview, "updateReview");
async function getAllVersions(env) {
  try {
    const { results } = await env.DB.prepare("SELECT * FROM app_versions ORDER BY id DESC").all();
    return corsJson((results || []).map((row) => ({
      id: row.id,
      version: row.version || row.version_name || "",
      description: row.description || row.release_notes || "",
      date: row.date || row.created_at || ""
    })));
  } catch (err) {
    return corsJson([]);
  }
}
__name(getAllVersions, "getAllVersions");
async function createVersionSafe(env, request) {
  try {
    const data = await request.json();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const version = data.version || data.versionName || "";
    const description = data.description || data.releaseNotes || "";
    const dateStr = data.date || now;
    const res = await env.DB.prepare(`
      INSERT INTO app_versions (version, description, version_name, release_notes, date, created_at) 
      VALUES (?, ?, ?, ?, ?, ?)
    `).bind(version, description, version, description, dateStr, now).run();
    return corsJson({ id: res.meta.last_row_id, success: true }, 201);
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}
__name(createVersionSafe, "createVersionSafe");
async function patchVersionSafe(env, versionId, request) {
  try {
    const data = await request.json();
    const version = data.version !== void 0 ? data.version : data.versionName !== void 0 ? data.versionName : null;
    const description = data.description !== void 0 ? data.description : data.releaseNotes !== void 0 ? data.releaseNotes : null;
    await env.DB.prepare(`
      UPDATE app_versions 
      SET version = COALESCE(?, version),
          description = COALESCE(?, description),
          version_name = COALESCE(?, version_name),
          release_notes = COALESCE(?, release_notes)
      WHERE id = ?
    `).bind(version, description, version, description, versionId).run();
    return corsJson({ success: true });
  } catch (err) {
    return corsJson({ error: err.message }, 500);
  }
}
__name(patchVersionSafe, "patchVersionSafe");
async function createMessage(env, request, ctx) {
  const data = await request.json();
  try {
    await env.DB.prepare(`INSERT INTO messages (name, email, subject, message, created_at) VALUES (?, ?, ?, ?, ?)`).bind(
      data.name || null,
      data.email,
      data.subject || "Contact direct",
      data.message,
      (/* @__PURE__ */ new Date()).toISOString()
    ).run();
    const messageText = String(data.message || "").trim();
    const senderName = String(data.name || "Un visiteur").trim();
    const senderEmail = String(data.email || "").trim();
    const subject = String(data.subject || "Contact direct").trim();
    await notifyAdmins(env, ctx, {
      title: `Nouveau message de contact \u2013 ${subject}`,
      message: `${senderName} (${senderEmail || "email non renseign\xE9"}) a envoy\xE9 un nouveau message : ${messageText ? messageText.slice(0, 180) + (messageText.length > 180 ? "..." : "") : "(vide)"}`,
      type: "support",
      link: "/portail/admin/messages.html"
    });
  } catch (e) {
    console.error("Erreur insertion message D1:", e);
    return corsJson({ error: e.message }, 500);
  }
  return corsJson({ success: true });
}
__name(createMessage, "createMessage");
async function getAllMessages(env, userId, isAdminUser) {
  if (!isAdminUser) return corsJson({ error: "Acc\xE8s administrateur requis" }, 403);
  try {
    const { results } = await env.DB.prepare("SELECT * FROM messages ORDER BY created_at DESC").all();
    return corsJson(results || []);
  } catch {
    return corsJson([]);
  }
}
__name(getAllMessages, "getAllMessages");
async function getAllWithdrawals(env, userId, isAdminUser) {
  if (!isAdminUser) return corsJson({ error: "Acc\xE8s administrateur requis" }, 403);
  try {
    const { results } = await env.DB.prepare("SELECT * FROM withdrawals ORDER BY created_at DESC").all();
    return corsJson(results || []);
  } catch {
    return corsJson([]);
  }
}
__name(getAllWithdrawals, "getAllWithdrawals");
async function patchWithdrawal(env, userId, path, request, isAdminUser, ctx) {
  if (!isAdminUser) return corsJson({ error: "Acc\xE8s non autoris\xE9" }, 403);
  const id = path.split("/").pop();
  const data = await request.json();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  try {
    const withdrawal = await env.DB.prepare("SELECT * FROM withdrawals WHERE id = ?").bind(id).first();
    if (!withdrawal) {
      return corsJson({ error: "Retrait introuvable" }, 404);
    }
    const oldStatus = withdrawal.status;
    const newStatus = data.status;
    await env.DB.prepare("UPDATE withdrawals SET status = ? WHERE id = ?").bind(newStatus, id).run();
    const amount = Math.abs(Number(withdrawal.amount));
    const period = (/* @__PURE__ */ new Date()).toISOString().substring(0, 7);
    if (newStatus === "envoy\xE9" && oldStatus !== "envoy\xE9") {
      await env.DB.prepare(`
        INSERT INTO finances (user_uid, amount, period, release_id, release_title, artist_name, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).bind(
        withdrawal.user_uid,
        -amount,
        period,
        "RETRAIT",
        `Retrait valid\xE9 #${id}`,
        "MMCP",
        now
      ).run();
      await sendNotification(
        env,
        ctx,
        withdrawal.user_uid,
        "Retrait valid\xE9 et envoy\xE9",
        `Votre demande de versement #${id} d'un montant de ${amount} \u20AC a \xE9t\xE9 valid\xE9e.`,
        "withdrawal",
        "/mes-revenus.html"
      );
    }
    if (oldStatus === "envoy\xE9" && newStatus !== "envoy\xE9") {
      await env.DB.prepare(`
        INSERT INTO finances (user_uid, amount, period, release_id, release_title, artist_name, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).bind(
        withdrawal.user_uid,
        amount,
        period,
        "RETRAIT_ANNULE",
        `Annulation retrait #${id}`,
        "MMCP",
        now
      ).run();
      await sendNotification(
        env,
        ctx,
        withdrawal.user_uid,
        "Retrait annul\xE9",
        `Le statut de votre demande de versement #${id} a \xE9t\xE9 modifi\xE9.`,
        "withdrawal",
        "/mes-revenus.html"
      );
    }
    return corsJson({ success: true });
  } catch (e) {
    console.error("Erreur patchWithdrawal:", e);
    return corsJson({ error: e.message }, 500);
  }
}
__name(patchWithdrawal, "patchWithdrawal");
export {
  index_default as default
};
//# sourceMappingURL=index.js.map
