const MAX_PDF_SIZE = 30 * 1024 * 1024;
const MAX_SIGNATURE_SIZE = 2 * 1024 * 1024;
const DEFAULT_TOKEN_TTL_DAYS = 30;

class ContractError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Requested-With, Range",
    "Access-Control-Expose-Headers": "Content-Length, Content-Disposition",
  };
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders(), "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function fail(status, message) {
  throw new ContractError(status, message);
}

function bucketFor(env) {
  const bucket = env.STORAGE || env.BUCKET || env.MEDIA_BUCKET || env.R2;
  if (!bucket) fail(500, "Stockage R2 non configuré");
  return bucket;
}

function cleanText(value, maxLength = 255) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function safeFilename(value, fallback = "contrat.pdf") {
  const name = cleanText(value, 255).replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_");
  return name || fallback;
}

function slugify(value, fallback = "contrat") {
  const slug = String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100);
  return slug || fallback;
}

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function hashToken(token) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

function tokenTtlDays(env) {
  const configured = Number(env.CONTRACT_TOKEN_TTL_DAYS);
  return Number.isFinite(configured) ? Math.min(365, Math.max(1, Math.round(configured))) : DEFAULT_TOKEN_TTL_DAYS;
}

function parsePlacement(value) {
  let raw = value;
  if (typeof raw === "string") {
    try { raw = JSON.parse(raw); } catch { return null; }
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;

  const page = Number(raw.page ?? raw.pageNumber ?? 1);
  const x = Number(raw.x ?? raw.left);
  const y = Number(raw.y ?? raw.top);
  const width = Number(raw.width ?? raw.w);
  const height = Number(raw.height ?? raw.h);
  if (![page, x, y, width, height].every(Number.isFinite)) return null;
  if (!Number.isInteger(page) || page < 1 || page > 1000) return null;
  if (x < 0 || y < 0 || width <= 0 || height <= 0 || width > 1 || height > 1) return null;
  if (x + width > 1.0001 || y + height > 1.0001) return null;

  return {
    page,
    x: Math.round(x * 10000) / 10000,
    y: Math.round(y * 10000) / 10000,
    width: Math.round(width * 10000) / 10000,
    height: Math.round(height * 10000) / 10000,
  };
}

function defaultPlacement() {
  return { page: 1, x: 0.62, y: 0.78, width: 0.28, height: 0.12 };
}

function normalizeTextAnnotation(value, index = 0, defaultOwner = "admin", forceOwner = null) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const placement = parsePlacement(value);
  if (!placement) return null;
  const text = String(value.text ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .trim();
  if (!text || text.length > 500) return null;
  const fontSize = Number(value.fontSize ?? value.font_size ?? 0.025);
  if (!Number.isFinite(fontSize) || fontSize <= 0) return null;
  const color = String(value.color || "#111827").toLowerCase();
  return {
    id: cleanText(value.id, 80).replace(/[^a-zA-Z0-9_-]/g, "_") || `annotation-${index + 1}`,
    text,
    ...placement,
    fontSize: Math.round(Math.min(0.12, Math.max(0.008, fontSize)) * 10000) / 10000,
    color: /^#[0-9a-f]{6}$/.test(color) ? color : "#111827",
    bold: value.bold === true || value.bold === 1 || value.bold === "true",
    owner: forceOwner || (value.owner === "user" ? "user" : defaultOwner),
  };
}

function parseTextAnnotations(raw) {
  let values = raw;
  if (typeof values === "string") {
    try { values = JSON.parse(values); } catch { return []; }
  }
  if (!Array.isArray(values)) return [];
  return values.map((value, index) => normalizeTextAnnotation(value, index)).filter(Boolean);
}

function validateTextAnnotations(raw, defaultOwner = "admin", forceOwner = null) {
  if (!Array.isArray(raw) || raw.length > 100) fail(400, "Liste de textes invalide (100 maximum)");
  const ids = new Set();
  return raw.map((value, index) => {
    const annotation = normalizeTextAnnotation(value, index, defaultOwner, forceOwner);
    if (!annotation) fail(400, "Annotation texte invalide (500 caractères maximum)");
    while (ids.has(annotation.id)) annotation.id = `${annotation.id}-${index + 1}`;
    ids.add(annotation.id);
    return annotation;
  });
}

function optionalPlacement(value) {
  if (value === undefined) return { present: false, value: null };
  if (value === null) return { present: true, value: null };
  const placement = parsePlacement(value);
  if (!placement) fail(400, "Position de signature invalide");
  return { present: true, value: placement };
}

function dataUrlToPngBytes(value) {
  const input = String(value || "").trim();
  const match = /^data:image\/png;base64,([a-z0-9+/=\s]+)$/i.exec(input);
  if (!match) fail(400, "La signature doit être une image PNG");
  const base64 = match[1].replace(/\s/g, "");
  let binary;
  try { binary = atob(base64); } catch { fail(400, "Image PNG invalide"); }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  if (!bytes.length || bytes.length > MAX_SIGNATURE_SIZE) fail(400, "Image PNG trop volumineuse (2 Mo maximum)");
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (!signature.every((byte, index) => bytes[index] === byte)) fail(400, "Image PNG invalide");
  return bytes;
}

async function pdfBytesAreValid(bytes) {
  if (!bytes?.length || bytes.length > MAX_PDF_SIZE) fail(400, "PDF invalide ou trop volumineux (30 Mo maximum)");
  const header = new TextDecoder().decode(bytes.slice(0, 1024));
  if (!header.includes("%PDF-")) fail(400, "Le fichier importé n'est pas un PDF valide");
  return true;
}

async function validateStoredPng(bucket, key) {
  const head = await bucket.head(key);
  if (!head) fail(400, "Image de signature introuvable");
  if (Number(head.size) > MAX_SIGNATURE_SIZE) fail(400, "Image PNG trop volumineuse (2 Mo maximum)");
  const object = await bucket.get(key);
  if (!object) fail(400, "Image de signature introuvable");
  const bytes = new Uint8Array(await object.arrayBuffer());
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < signature.length || !signature.every((byte, index) => bytes[index] === byte)) {
    fail(400, "La signature doit être une image PNG valide");
  }
}

async function readJson(request) {
  try {
    const data = await request.json();
    return data && typeof data === "object" && !Array.isArray(data) ? data : {};
  } catch {
    fail(400, "Corps JSON invalide");
  }
}

async function requireAdmin(request, env, deps) {
  const uid = await deps.extractUserId(request, env);
  if (!uid) fail(401, "Authentification requise");
  if (deps.isTotpPending && await deps.isTotpPending(env, uid, request)) {
    fail(403, "Code de double authentification requis");
  }
  if (!await deps.isAdmin(env, uid)) fail(403, "Accès administrateur requis");
  return uid;
}

async function publicContext(request, env, deps, rawToken) {
  const token = cleanText(rawToken, 256);
  if (!token) fail(400, "Jeton de signature manquant");
  const row = await env.DB.prepare(`
    SELECT c.*, u.first_name, u.last_name, u.full_name, u.email,
           t.id AS token_id, t.expires_at AS token_expires_at, t.used_at AS token_used_at
    FROM contract_signing_tokens t
    INNER JOIN contracts c ON c.id = t.contract_id
    LEFT JOIN users u ON u.uid = c.user_uid
    WHERE t.token_hash = ?
  `).bind(await hashToken(token)).first();

  if (!row || row.token_used_at) {
    fail(410, "Ce lien de signature a déjà été utilisé ou a expiré");
  }
  const expiresAt = Date.parse(row.token_expires_at);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    fail(410, "Ce lien de signature a déjà été utilisé ou a expiré");
  }

  if (!Number(row.is_public)) {
    const uid = await deps.extractUserId(request, env);
    if (!uid) fail(401, "Connexion requise pour ouvrir ce contrat");
    if (deps.isTotpPending && await deps.isTotpPending(env, uid, request)) {
      fail(403, "Code de double authentification requis");
    }
    const admin = await deps.isAdmin(env, uid);
    if (uid !== row.user_uid && !admin) fail(403, "Accès non autorisé à ce contrat");
  }

  return row;
}

function recipientName(row) {
  return cleanText(row.full_name || `${row.first_name || ""} ${row.last_name || ""}`.trim() || row.email || "Utilisateur", 180);
}

function signingUrl(env, row, token) {
  const base = String(env.PUBLIC_SITE_URL || "https://mm-cp.uk").replace(/\/+$/, "");
  const firstName = slugify(row.first_name, "utilisateur");
  const lastName = slugify(row.last_name, "compte");
  const recipient = `${firstName}-${lastName}`;
  const title = slugify(row.title, `contrat-${row.id}`);
  return `${base}/contrat/${recipient}/${title}.pdf/signature/${token}`;
}

async function notifySigningLink(env, ctx, deps, row, url) {
  if (!deps.sendNotification) return;
  const userUid = row.user_uid || row.uid;
  if (!userUid) return;

  try {
    await deps.sendNotification(
      env,
      ctx,
      userUid,
      `Signature demandée : ${row.title}`,
      `Un lien pour signer le contrat « ${row.title} » a été créé pour vous. Cliquez sur le bouton ci-dessous pour l’ouvrir.`,
      "contract",
      url,
    );
  } catch (error) {
    console.error("Notification e-mail contrat:", error);
  }
}

function activeTokenExpiry(row) {
  if (!row.token_expires_at) return null;
  const timestamp = Date.parse(row.token_expires_at);
  return Number.isFinite(timestamp) && timestamp > Date.now() ? row.token_expires_at : null;
}

function adminContract(row) {
  return {
    id: Number(row.id),
    userUid: row.user_uid,
    recipient: recipientName(row),
    firstName: row.first_name || "",
    lastName: row.last_name || "",
    email: row.email || "",
    title: row.title,
    originalPdfName: row.original_pdf_name || "contrat.pdf",
    isPublic: Boolean(Number(row.is_public)),
    status: row.status || "draft",
    createdBy: row.created_by || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    userSignedAt: row.user_signed_at || null,
    adminSignedAt: row.admin_signed_at || null,
    completedAt: row.completed_at || null,
    hasUserSignature: Boolean(row.user_signature_key),
    hasAdminSignature: Boolean(row.admin_signature_key),
    userPlacement: parsePlacement(row.user_signature_placement) || defaultPlacement(),
    adminPlacement: parsePlacement(row.admin_signature_placement) || defaultPlacement(),
    textAnnotations: parseTextAnnotations(row.text_annotations),
    hasActiveToken: Boolean(activeTokenExpiry(row)),
    tokenExpiresAt: activeTokenExpiry(row),
    originalPdfUrl: `/api/admin/contracts/${row.id}/pdf?version=original`,
    signedPdfUrl: row.signed_pdf_key ? `/api/admin/contracts/${row.id}/signed-pdf` : null,
    signedPdfName: row.signed_pdf_name || null,
    userSignatureUrl: row.user_signature_key ? `/api/admin/contracts/${row.id}/signature?type=user` : null,
    adminSignatureUrl: row.admin_signature_key ? `/api/admin/contracts/${row.id}/signature?type=admin` : null,
  };
}

async function contractById(env, id) {
  const row = await env.DB.prepare(`
    SELECT c.*, u.first_name, u.last_name, u.full_name, u.email,
           (SELECT t.expires_at FROM contract_signing_tokens t
            WHERE t.contract_id = c.id AND t.used_at IS NULL
            ORDER BY t.id DESC LIMIT 1) AS token_expires_at
    FROM contracts c
    LEFT JOIN users u ON u.uid = c.user_uid
    WHERE c.id = ?
  `).bind(Number(id)).first();
  if (!row) fail(404, "Contrat introuvable");
  return row;
}

async function createSigningToken(env, contractId) {
  const token = randomToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + tokenTtlDays(env) * 86400000).toISOString();
  await env.DB.prepare(`
    INSERT INTO contract_signing_tokens (contract_id, token_hash, created_at, expires_at, used_at)
    VALUES (?, ?, ?, ?, NULL)
  `).bind(contractId, await hashToken(token), now.toISOString(), expiresAt).run();
  return { token, expiresAt };
}

async function serveStoredObject(env, key, { download = false, filename = "contrat.pdf", request = null } = {}) {
  if (!key) fail(404, "Fichier introuvable");
  const object = await bucketFor(env).get(key);
  if (!object) fail(404, "Fichier introuvable");
  const headers = new Headers(corsHeaders());
  headers.set("Content-Type", object.httpMetadata?.contentType || (String(key).endsWith(".pdf") ? "application/pdf" : "image/png"));
  headers.set("Content-Length", String(object.size || 0));
  headers.set("Cache-Control", "private, no-store");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("X-Robots-Tag", "noindex");
  headers.set("Cross-Origin-Resource-Policy", "cross-origin");
  const disposition = download ? "attachment" : "inline";
  headers.set("Content-Disposition", `${disposition}; filename="${safeFilename(filename).replace(/"/g, "")}"`);
  if (request?.method === "HEAD") return new Response(null, { status: 200, headers });
  return new Response(object.body, { status: 200, headers });
}

async function listContracts(env) {
  const { results = [] } = await env.DB.prepare(`
    SELECT c.*, u.first_name, u.last_name, u.full_name, u.email,
           (SELECT t.expires_at FROM contract_signing_tokens t
            WHERE t.contract_id = c.id AND t.used_at IS NULL
            ORDER BY t.id DESC LIMIT 1) AS token_expires_at
    FROM contracts c
    LEFT JOIN users u ON u.uid = c.user_uid
    ORDER BY c.created_at DESC, c.id DESC
    LIMIT 200
  `).all();
  return json({ contracts: results.map(adminContract) });
}

async function uploadContractPdf(request, env, uid) {
  const formData = await request.formData();
  const file = formData.get("file") || formData.get("pdf");
  if (!file || typeof file === "string") fail(400, "PDF requis");
  const bytes = new Uint8Array(await file.arrayBuffer());
  await pdfBytesAreValid(bytes);
  const safeUid = String(uid).replace(/[^a-zA-Z0-9_-]/g, "_");
  const key = `contract/${safeUid}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.pdf`;
  await bucketFor(env).put(key, bytes, { httpMetadata: { contentType: "application/pdf" } });
  return json({
    success: true,
    key,
    name: safeFilename(file.name || "contrat.pdf"),
    size: bytes.length,
  }, 201);
}

async function createContract(request, env, uid, ctx, deps) {
  const data = await readJson(request);
  const title = cleanText(data.title, 180);
  const userUid = cleanText(data.userUid || data.user_uid, 128);
  const pdfKey = cleanText(data.pdfKey || data.pdf_key, 500);
  const isPublic = data.isPublic === true || data.isPublic === 1 || data.isPublic === "true" || data.isPublic === "1";
  if (!title) fail(400, "Le titre du contrat est requis");
  if (!userUid) fail(400, "Utilisateur requis");
  if (!pdfKey.startsWith("contract/")) fail(400, "PDF importé invalide");

  const user = await env.DB.prepare("SELECT uid, first_name, last_name, full_name, email FROM users WHERE uid = ?").bind(userUid).first();
  if (!user) fail(404, "Utilisateur introuvable");
  const bucket = bucketFor(env);
  const head = await bucket.head(pdfKey);
  if (!head) fail(400, "Le PDF importé est introuvable");
  if (Number(head.size) > MAX_PDF_SIZE) fail(400, "PDF trop volumineux (30 Mo maximum)");
  const pdfObject = await bucket.get(pdfKey);
  if (!pdfObject) fail(400, "Le PDF importé est introuvable");
  await pdfBytesAreValid(new Uint8Array(await pdfObject.arrayBuffer()));

  const now = new Date().toISOString();
  const inserted = await env.DB.prepare(`
    INSERT INTO contracts (
      user_uid, created_by, title, original_pdf_key, original_pdf_name,
      is_public, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?)
  `).bind(userUid, uid, title, pdfKey, safeFilename(data.pdfName || data.pdf_name || "contrat.pdf"), isPublic ? 1 : 0, now, now).run();
  const contractId = Number(inserted.meta.last_row_id);

  try {
    const { token, expiresAt } = await createSigningToken(env, contractId);
    const row = { ...user, id: contractId, title };
    const url = signingUrl(env, row, token);
    await notifySigningLink(env, ctx, deps, row, url);
    return json({
      success: true,
      contract: adminContract(await contractById(env, contractId)),
      token,
      tokenExpiresAt: expiresAt,
      signingUrl: url,
    }, 201);
  } catch (error) {
    await env.DB.prepare("DELETE FROM contracts WHERE id = ?").bind(contractId).run().catch(() => {});
    throw error;
  }
}

async function regenerateSigningLink(env, id, ctx, deps) {
  const row = await contractById(env, id);
  if (row.status === "completed") fail(409, "Ce contrat est déjà finalisé");
  const token = randomToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + tokenTtlDays(env) * 86400000).toISOString();
  await env.DB.batch([
    env.DB.prepare("UPDATE contract_signing_tokens SET used_at = ? WHERE contract_id = ? AND used_at IS NULL").bind(now.toISOString(), row.id),
    env.DB.prepare(`
      INSERT INTO contract_signing_tokens (contract_id, token_hash, created_at, expires_at, used_at)
      VALUES (?, ?, ?, ?, NULL)
    `).bind(row.id, await hashToken(token), now.toISOString(), expiresAt),
  ]);
  const url = signingUrl(env, row, token);
  await notifySigningLink(env, ctx, deps, row, url);
  return json({ success: true, token, tokenExpiresAt: expiresAt, signingUrl: url });
}

async function submitPublicSignature(request, env, ctx, deps, row) {
  if (row.status === "completed") fail(409, "Ce contrat est déjà finalisé");
  const data = await readJson(request);
  const signatureBytes = dataUrlToPngBytes(data.signatureData || data.signatureDataUrl || data.signature || data.png);
  let placement = defaultPlacement();
  if (data.placement !== undefined) {
    placement = parsePlacement(data.placement);
    if (!placement) fail(400, "Position de signature invalide");
  }
  const existingAnnotations = parseTextAnnotations(row.text_annotations);
  const userAnnotations = data.textAnnotations === undefined
    ? existingAnnotations.filter(annotation => annotation.owner === "user")
    : validateTextAnnotations(data.textAnnotations, "user", "user");
  const textAnnotations = [
    ...existingAnnotations.filter(annotation => annotation.owner !== "user"),
    ...userAnnotations,
  ];
  const key = `contracts/${row.id}/user-signature-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.png`;
  const bucket = bucketFor(env);
  await bucket.put(key, signatureBytes, { httpMetadata: { contentType: "image/png" } });
  const now = new Date().toISOString();

  try {
    const results = await env.DB.batch([
      env.DB.prepare("UPDATE contract_signing_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL").bind(now, row.token_id),
      env.DB.prepare(`
        UPDATE contracts
        SET user_signature_key = ?, user_signature_placement = ?, user_signed_at = ?,
            text_annotations = ?, status = 'user_signed', updated_at = ?
        WHERE id = ? AND status != 'completed'
      `).bind(key, JSON.stringify(placement), now, JSON.stringify(textAnnotations), now, row.id),
    ]);
    if (!results[0]?.meta?.changes || !results[1]?.meta?.changes) {
      fail(410, "Ce lien de signature a déjà été utilisé");
    }
  } catch (error) {
    await bucket.delete(key).catch(() => {});
    throw error;
  }

  if (deps.notifyAdmins) {
    const notification = deps.notifyAdmins(env, ctx, {
      title: `Contrat signé à vérifier : ${row.title}`,
      message: `${recipientName(row)} a envoyé sa signature pour le contrat « ${row.title} ».`,
      type: "contract",
      link: `/portail/admin/contrat.html?id=${row.id}`,
    }).catch(error => console.error("Notification contrat admin:", error));
    if (ctx?.waitUntil) ctx.waitUntil(notification);
    else await notification;
  }

  return json({ success: true, status: "user_signed", message: "Signature envoyée à l’administration." }, 201);
}

async function patchContract(request, env, id) {
  const row = await contractById(env, id);
  if (row.status === "completed") fail(409, "Ce contrat est déjà finalisé");
  const data = await readJson(request);
  const sets = [];
  const values = [];
  const add = (column, value) => { sets.push(`${column} = ?`); values.push(value); };
  let signatureChanged = false;
  let nextUserSignatureKey = row.user_signature_key;
  let nextAdminSignatureKey = row.admin_signature_key;

  if (data.title !== undefined) {
    const title = cleanText(data.title, 180);
    if (!title) fail(400, "Le titre est requis");
    add("title", title);
  }
  if (data.isPublic !== undefined) {
    const isPublic = data.isPublic === true || data.isPublic === 1 || data.isPublic === "true" || data.isPublic === "1";
    add("is_public", isPublic ? 1 : 0);
  }

  const userPlacement = optionalPlacement(data.userPlacement);
  const adminPlacement = optionalPlacement(data.adminPlacement);
  if (userPlacement.present) {
    add("user_signature_placement", userPlacement.value ? JSON.stringify(userPlacement.value) : null);
    signatureChanged = true;
  }
  if (adminPlacement.present) {
    add("admin_signature_placement", adminPlacement.value ? JSON.stringify(adminPlacement.value) : null);
    signatureChanged = true;
  }

  if (data.textAnnotations !== undefined) {
    const annotations = validateTextAnnotations(data.textAnnotations, "admin");
    add("text_annotations", JSON.stringify(annotations));
  }

  const signatureType = cleanText(data.signatureType || data.signature_type, 20).toLowerCase();
  if (signatureType && !["user", "admin"].includes(signatureType)) fail(400, "Type de signature invalide");
  if (signatureType) {
    const signatureKey = cleanText(data.signatureKey || data.signature_key, 500);
    if (!signatureKey.startsWith("contract-signature/") && !signatureKey.startsWith("contracts/")) {
      fail(400, "Signature importée invalide");
    }
    await validateStoredPng(bucketFor(env), signatureKey);
    if (signatureType === "user") {
      nextUserSignatureKey = signatureKey;
      add("user_signature_key", signatureKey);
      add("user_signed_at", new Date().toISOString());
    } else {
      nextAdminSignatureKey = signatureKey;
      add("admin_signature_key", signatureKey);
      add("admin_signed_at", new Date().toISOString());
    }
    if (data.placement !== undefined) {
      const placement = optionalPlacement(data.placement);
      if (!placement.present || !placement.value) fail(400, "Position de signature invalide");
      add(signatureType === "user" ? "user_signature_placement" : "admin_signature_placement", JSON.stringify(placement.value));
    }
    signatureChanged = true;
  }

  const removeSignature = cleanText(data.removeSignature || data.remove_signature, 20).toLowerCase();
  if (removeSignature) {
    if (!["user", "admin"].includes(removeSignature)) fail(400, "Type de signature invalide");
    if (removeSignature === "user") {
      nextUserSignatureKey = null;
      add("user_signature_key", null);
      add("user_signed_at", null);
    } else {
      nextAdminSignatureKey = null;
      add("admin_signature_key", null);
      add("admin_signed_at", null);
    }
    signatureChanged = true;
  }

  if (signatureChanged) {
    const nextStatus = nextUserSignatureKey ? "user_signed" : nextAdminSignatureKey ? "admin_signed" : "draft";
    add("status", nextStatus);
  }

  if (!sets.length) fail(400, "Aucune modification fournie");
  add("updated_at", new Date().toISOString());
  values.push(Number(id));
  await env.DB.prepare(`UPDATE contracts SET ${sets.join(", ")} WHERE id = ?`).bind(...values).run();
  return json({ success: true, contract: adminContract(await contractById(env, id)) });
}

async function finalizeContract(request, env, id) {
  const row = await contractById(env, id);
  if (!row.user_signature_key && !row.admin_signature_key) fail(400, "Ajoutez au moins une signature avant de finaliser");
  const formData = await request.formData();
  const file = formData.get("file") || formData.get("pdf");
  if (!file || typeof file === "string") fail(400, "PDF signé requis");
  const bytes = new Uint8Array(await file.arrayBuffer());
  await pdfBytesAreValid(bytes);
  const key = `contracts/${row.id}/signed.pdf`;
  const bucket = bucketFor(env);
  await bucket.put(key, bytes, { httpMetadata: { contentType: "application/pdf" } });
  const now = new Date().toISOString();
  try {
    await env.DB.batch([
      env.DB.prepare(`
        UPDATE contracts
        SET signed_pdf_key = ?, signed_pdf_name = ?, status = 'completed',
            completed_at = ?, updated_at = ?
        WHERE id = ?
      `).bind(key, safeFilename(file.name || "contrat-signe.pdf"), now, now, row.id),
      env.DB.prepare("UPDATE contract_signing_tokens SET used_at = ? WHERE contract_id = ? AND used_at IS NULL").bind(now, row.id),
    ]);
  } catch (error) {
    await bucket.delete(key).catch(() => {});
    throw error;
  }
  return json({ success: true, contract: adminContract(await contractById(env, id)) });
}

async function handleAdmin(request, env, path, deps, ctx) {
  const uid = await requireAdmin(request, env, deps);
  const base = "/api/admin/contracts";
  if (path === `${base}/upload`) {
    if (request.method === "POST") return await uploadContractPdf(request, env, uid);
    fail(404, "Route admin de contrat introuvable");
  }
  if (path === base) {
    if (request.method === "GET") return await listContracts(env);
    if (request.method === "POST") return await createContract(request, env, uid, ctx, deps);
  }

  const match = path.match(/^\/api\/admin\/contracts\/(\d+)(?:\/(pdf|signed-pdf|signature|signing-link|finalize))?\/?$/);
  if (!match) fail(404, "Route admin de contrat introuvable");
  const id = Number(match[1]);
  const action = match[2] || null;

  if (!action) {
    if (request.method === "GET") return json({ contract: adminContract(await contractById(env, id)) });
    if (request.method === "PATCH" || request.method === "PUT") return await patchContract(request, env, id);
  }
  if (action === "signing-link" && request.method === "POST") return await regenerateSigningLink(env, id, ctx, deps);
  if (action === "finalize" && request.method === "POST") return await finalizeContract(request, env, id);
  if (action === "pdf" && (request.method === "GET" || request.method === "HEAD")) {
    const row = await contractById(env, id);
    const version = new URL(request.url).searchParams.get("version") || "original";
    if (version === "signed") return await serveStoredObject(env, row.signed_pdf_key, { download: true, filename: row.signed_pdf_name, request });
    return await serveStoredObject(env, row.original_pdf_key, { filename: row.original_pdf_name, request });
  }
  if (action === "signed-pdf" && (request.method === "GET" || request.method === "HEAD")) {
    const row = await contractById(env, id);
    return await serveStoredObject(env, row.signed_pdf_key, { download: true, filename: row.signed_pdf_name || "contrat-signe.pdf", request });
  }
  if (action === "signature" && (request.method === "GET" || request.method === "HEAD")) {
    const row = await contractById(env, id);
    const type = new URL(request.url).searchParams.get("type") === "admin" ? "admin" : "user";
    const key = type === "admin" ? row.admin_signature_key : row.user_signature_key;
    return await serveStoredObject(env, key, { filename: `signature-${type}.png`, request });
  }
  fail(404, "Route admin de contrat introuvable");
}

async function handlePublic(request, env, ctx, deps, path) {
  const match = path.match(/^\/api\/contracts\/public\/([^/]+)(?:\/(pdf|submit|signature))?\/?$/);
  if (!match) fail(404, "Route publique de contrat introuvable");
  let token;
  try { token = decodeURIComponent(match[1]); }
  catch { fail(400, "Jeton de signature invalide"); }
  const action = match[2] || null;
  const row = await publicContext(request, env, deps, token);

  if (!action && (request.method === "GET" || request.method === "HEAD")) {
    return json({
      contract: {
        id: Number(row.id),
        title: row.title,
        recipient: recipientName(row),
        isPublic: Boolean(Number(row.is_public)),
        status: row.status,
        canSign: row.status !== "completed",
        textAnnotations: parseTextAnnotations(row.text_annotations),
      },
      originalPdfUrl: `/api/contracts/public/${encodeURIComponent(token)}/pdf`,
    });
  }
  if (action === "pdf" && (request.method === "GET" || request.method === "HEAD")) {
    return await serveStoredObject(env, row.original_pdf_key, { filename: row.original_pdf_name, request });
  }
  if ((action === "submit" || action === "signature") && request.method === "POST") {
    return await submitPublicSignature(request, env, ctx, deps, row);
  }
  fail(404, "Route publique de contrat introuvable");
}

async function serveSigningPage(request, url) {
  const target = new URL("/contrat.html", url.origin);
  const response = await fetch(target.toString(), { headers: { Accept: "text/html" } });
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
  headers.set("Pragma", "no-cache");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export async function handleContractRoutes(request, env, ctx, url, deps) {
  const path = url.pathname;
  if (request.method === "GET" && /^\/contrat(?:\/|$)/.test(path)) {
    return await serveSigningPage(request, url);
  }
  if (!path.startsWith("/api/contracts/") && !path.startsWith("/api/admin/contracts")) return null;
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders() });

  try {
    if (path.startsWith("/api/contracts/public/")) {
      return await handlePublic(request, env, ctx, deps, path);
    }
    if (path === "/api/admin/contracts" || path.startsWith("/api/admin/contracts/")) {
      return await handleAdmin(request, env, path, deps, ctx);
    }
    return json({ error: "Route de contrat introuvable" }, 404);
  } catch (error) {
    if (error instanceof ContractError) return json({ error: error.message }, error.status);
    console.error("Erreur routes contrats:", error);
    return json({ error: "Erreur interne sur les contrats" }, 500);
  }
}
