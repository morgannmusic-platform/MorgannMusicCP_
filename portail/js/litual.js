import { auth } from "/assets/js/firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { api } from "/assets/js/api.js";

// ============================================================================
// CONFIG
// ============================================================================

const LITUAL_ENDPOINT = "https://mm-cp-ai-worker.morgann-rachedi.workers.dev";
const LITUAL_PREFS_STORAGE_KEY = "litual_ai_preferences_v1";

const MAX_TOOL_ROUNDS = 1;          // un seul aller-retour de lecture pour garder les réponses rapides
const MAX_TOOLS_PER_ROUND = 3;      // ressources lues en même temps
const MAX_REPLY_CHARS = 500;        // limite d'une réponse de Litual, en CARACTÈRES (pas en tokens)
const TARGET_REPLY_CHARS = 450;     // cible donnée à l'IA pour garder de la marge
const MAX_HISTORY_MESSAGES = 8;     // messages envoyés à l'IA (économie de tokens)
const MAX_HISTORY_CHARS = 1200;     // taille max par message d'historique
const MAX_RESOURCE_ROWS = 20;
const MAX_RESOURCE_CHARS = 3500;
const CONTEXT_TTL_MS = 30 * 1000;
const REQUEST_TIMEOUT_MS = 30 * 1000;

const DEFAULT_PREFERENCES = {
    addressMode: "vous",   // "vous" | "tu"
    useEmojis: true,
    stripMarkdown: false,
    privateMode: false     // ne créer, lire ou modifier aucune conversation D1
};

/**
 * Ressources que Litual peut LIRE (lecture seule), uniquement à la demande.
 * - scope "account" : données du compte connecté
 * - scope "global"  : tables globales de la plateforme (app_versions, etc.)
 * - ctx      : chemin dans la réponse de /api/users/:uid/litual-context
 * - endpoint : route de secours si litual-context ne contient pas la donnée
 */
const RESOURCES = {
    user:          { scope: "account", ctx: "user",           endpoint: (uid) => `/api/users/${uid}` },
    artists:       { scope: "account", ctx: "artists",        endpoint: (uid) => `/api/users/${uid}/artists` },
    releases:      { scope: "account", ctx: "releases",       endpoint: (uid) => `/api/users/${uid}/releases` },
    tracks:        { scope: "account", ctx: "tracks",         endpoint: (uid) => `/api/users/${uid}/tracks` },
    plays:         { scope: "account", ctx: "plays" },
    editors:       { scope: "account", ctx: "editors" },
    finances:      { scope: "account", ctx: "finances",       endpoint: (uid) => `/api/users/${uid}/finances` },
    withdrawals:   { scope: "account", ctx: "withdrawals",    endpoint: () => `/api/withdrawals` },
    argent:        { scope: "account", ctx: "argent" },
    documents:     { scope: "account", ctx: "documents",      endpoint: (uid) => `/api/users/${uid}/documents` },
    drive:         { scope: "account", ctx: "drive" },
    greenlist:     { scope: "account", ctx: "greenlist" },
    blacklist:     { scope: "account", ctx: "blacklist" },
    notifications: { scope: "account", ctx: "notifications",  endpoint: (uid) => `/api/users/${uid}/notifications` },
    tracklists:    { scope: "account", ctx: "tracklists" },
    events:        { scope: "account", ctx: "events" },
    freeboard:     { scope: "account", ctx: "freeboard" },
    tickets:       { scope: "account", ctx: "supportTickets", endpoint: () => `/api/support/tickets` },
    reviews:       { scope: "account", ctx: "reviews" },
    conversations: { scope: "local" },
    versions:      { scope: "global",  ctx: "systemTables.app_versions", endpoint: () => `/api/versions` },
    systemTables:  { scope: "global",  ctx: "systemTables" },
    schema:        { scope: "global",  ctx: "d1Schema" }
};

const RESOURCE_ALIASES = {
    users: "user", compte: "user", account: "user", profil: "user", profile: "user",
    artistes: "artists", artiste: "artists", artist: "artists",
    sorties: "releases", sortie: "releases", release: "releases",
    pistes: "tracks", track: "tracks",
    revenus: "finances", finance: "finances", revenue: "finances", revenues: "finances",
    retraits: "withdrawals", retrait: "withdrawals",
    document: "documents", notification: "notifications",
    ticket: "tickets", support: "tickets", supporttickets: "tickets",
    version: "versions", app_versions: "versions", app_version: "versions", appversions: "versions",
    tables: "systemTables", systemtables: "systemTables", system_tables: "systemTables",
    d1: "schema", d1schema: "schema", structure: "schema",
    conversation: "conversations", historique: "conversations",
    avis: "reviews", evenements: "events", editeur: "editors", editeurs: "editors"
};

const SENSITIVE_KEY_PATTERN = /(token|secret|password|passwd|private[_-]?key|api[_-]?key|authorization|session|cookie|hash|salt)/i;

// ============================================================================
// DOM
// ============================================================================

const chatMessages = document.getElementById("chat-messages");
const chatForm = document.getElementById("chat-form");
const userInput = document.getElementById("user-input");
const sendButton = document.getElementById("send-button");
const conversationList = document.getElementById("conversation-list");
const newConversationBtn = document.getElementById("new-conversation");
const renameConversationBtn = document.getElementById("rename-conversation");
const deleteConversationBtn = document.getElementById("delete-conversation");
const currentConversationTitle = document.getElementById("current-conversation-title");
const conversationNameBadge = document.getElementById("conversation-name-badge");
const historyToggle = document.getElementById("history-toggle");
const conversationSidebar = document.getElementById("conversation-sidebar");

const openSettingsBtn = document.getElementById("open-settings");
const settingsModal = document.getElementById("litual-settings-modal");
const closeSettingsBtn = document.getElementById("close-settings");
const saveSettingsBtn = document.getElementById("save-settings");
const addressModeGroup = document.getElementById("address-mode-group");
const settingUseEmojis = document.getElementById("setting-use-emojis");
const settingStripMarkdown = document.getElementById("setting-strip-markdown");
const settingPrivateMode = document.getElementById("setting-private-mode");

const state = {
    user: null,
    conversations: [],
    activeConversationId: null,
    preferences: { ...DEFAULT_PREFERENCES },
    draftPreferences: { ...DEFAULT_PREFERENCES },
    sendingInProgress: false,
    contextPromise: null,
    contextAt: 0,
    endpointCache: new Map()
};

function isPrivateMode() {
    return Boolean(state.preferences.privateMode);
}

function isLocalConversation(conversation) {
    return conversation?.storage === "local";
}

function makeLocalConversation(title = isPrivateMode() ? "Conversation privée" : "Conversation locale") {
    const now = new Date().toISOString();
    return {
        id: `local-${Date.now()}`,
        title,
        messages: [],
        created_at: now,
        updated_at: now,
        storage: "local"
    };
}

function syncConversationUrl(conversation) {
    const url = new URL(window.location.href);
    if (!conversation || isPrivateMode() || isLocalConversation(conversation)) url.searchParams.delete("conv");
    else url.searchParams.set("conv", String(conversation.id));
    window.history.replaceState({}, "", url.toString());
}

// ============================================================================
// PRÉFÉRENCES (modale Paramètres)
// ============================================================================

function loadPreferences() {
    try {
        const raw = localStorage.getItem(LITUAL_PREFS_STORAGE_KEY);
        if (!raw) return { ...DEFAULT_PREFERENCES };
        const parsed = JSON.parse(raw);
        return {
            addressMode: parsed.addressMode === "tu" ? "tu" : "vous",
            useEmojis: parsed.useEmojis !== undefined ? Boolean(parsed.useEmojis) : true,
            stripMarkdown: parsed.stripMarkdown !== undefined ? Boolean(parsed.stripMarkdown) : false,
            privateMode: parsed.privateMode === true || parsed.privateMode === 1
        };
    } catch {
        return { ...DEFAULT_PREFERENCES };
    }
}

function savePreferencesToStorage(prefs) {
    try {
        localStorage.setItem(LITUAL_PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch (e) {
        console.warn("[Litual] Impossible de sauvegarder les préférences :", e);
    }
}

function syncSettingsModalUI() {
    const draft = state.draftPreferences;
    if (addressModeGroup) {
        addressModeGroup.querySelectorAll("button[data-address-mode]").forEach((btn) => {
            btn.classList.toggle("active", btn.dataset.addressMode === draft.addressMode);
        });
    }
    if (settingUseEmojis) settingUseEmojis.checked = Boolean(draft.useEmojis);
    if (settingStripMarkdown) settingStripMarkdown.checked = Boolean(draft.stripMarkdown);
    if (settingPrivateMode) settingPrivateMode.checked = Boolean(draft.privateMode);
}

function openSettingsModal() {
    state.draftPreferences = { ...state.preferences };
    syncSettingsModalUI();
    if (settingsModal) settingsModal.classList.remove("hidden");
}

function closeSettingsModal() {
    if (settingsModal) settingsModal.classList.add("hidden");
}

// ============================================================================
// TEXTE : nettoyage / post-traitement
// ============================================================================

const EMOJI_REGEX = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{1F000}-\u{1F2FF}\u200D]/gu;

function stripEmojis(text = "") {
    return String(text)
        .replace(EMOJI_REGEX, "")
        .replace(/[ \t]{2,}/g, " ")
        .replace(/[ \t]+\n/g, "\n")
        .trim();
}

function stripMarkdownSyntax(text = "") {
    return String(text)
        .replace(/```[\w-]*\n?([\s\S]*?)```/g, "$1")
        .replace(/\*\*([^*]+)\*\*/g, "$1")
        .replace(/__([^_]+)__/g, "$1")
        .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1$2")
        .replace(/~~([^~]+)~~/g, "$1")
        .replace(/`([^`]+)`/g, "$1")
        .replace(/^#{1,6}\s+/gm, "")
        .replace(/^\s*[-*+]\s+/gm, "• ")
        .replace(/^\s*>\s?/gm, "")
        .replace(/\[(?!BOUTON)([^\]]+)\]\((https?:\/\/[^)]+)\)/g, "$1 ($2)")
        .trim();
}

function capitalizeFirstLetter(text = "") {
    const str = String(text).trim();
    if (!str) return "";
    return str.replace(/^([\p{L}])/u, (letter) => letter.toUpperCase());
}

/** Extrait [Titre: ...] au début d'un texte. */
function extractAndStripTitleTag(rawText = "") {
    const raw = String(rawText || "");
    const match = raw.match(/^\s*\[\s*Titre\s*:\s*([^\]\n]+)\]\s*/i);
    if (!match) return { title: null, body: raw };
    return { title: match[1].trim() || null, body: raw.slice(match[0].length) };
}

const TOOL_TAG_REGEX = /\[\s*LIRE\s*:\s*([^\]|]+?)\s*(?:\|\s*([^\]]*?))?\s*\]/gi;

function removeToolTags(text = "") {
    return String(text).replace(TOOL_TAG_REGEX, "").replace(/\n{3,}/g, "\n\n").trim();
}

function removeLeadingGreeting(text = "") {
    return String(text)
        .replace(/^\s*(?:bonjour|bonsoir|salut|hello|coucou)\s*[!,.]+\s*/i, "")
        .trim();
}

/** Affichage : applique les préférences (emojis, markdown) et la majuscule initiale. */
function formatForDisplay(rawText = "") {
    let text = removeToolTags(extractAndStripTitleTag(rawText).body);
    if (!state.preferences.useEmojis) text = stripEmojis(text);
    if (state.preferences.stripMarkdown) text = stripMarkdownSyntax(text);
    return capitalizeFirstLetter(text);
}

// ============================================================================
// TITRES DE CONVERSATION
// ============================================================================

function isGenericTitle(title) {
    const t = String(title || "").trim().toLowerCase();
    return !t || t === "nouvelle conversation" || t === "conversation";
}

function makeConversationTitle(input) {
    const cleaned = String(input || "").replace(/[^\p{L}\p{N}\s'-]/gu, " ").replace(/\s+/g, " ").trim();
    const words = cleaned.split(" ").filter(Boolean).slice(0, 5);
    if (!words.length) return "Nouvelle conversation";
    const title = capitalizeFirstLetter(words.join(" "));
    return title.length > 42 ? `${title.slice(0, 39).trim()}…` : title;
}

function sanitizeShortTitle(rawTitle, fallbackInput = "") {
    const cleaned = String(rawTitle || "")
        .replace(/[\r\n]+/g, " ")
        .replace(/^["'«»\s]+|["'«».\s]+$/g, "")
        .trim();
    if (!cleaned) return makeConversationTitle(fallbackInput);
    const title = capitalizeFirstLetter(cleaned.split(/\s+/).slice(0, 6).join(" "));
    return title.length > 45 ? `${title.slice(0, 42).trim()}…` : title;
}

// ============================================================================
// CONVERSATIONS (liste / affichage)
// ============================================================================

function formatConversationDate(value) {
    if (!value) return "Récente";
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return "Récente";
    return parsed.toLocaleDateString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

function getConversationById(id) {
    return state.conversations.find((conv) => String(conv.id) === String(id)) || null;
}

function maybeShowConversationBadge(conversation) {
    if (!conversationNameBadge) return;
    if (isLocalConversation(conversation)) {
        conversationNameBadge.textContent = isPrivateMode()
            ? "Mode privé : cette conversation n'est pas enregistrée dans D1."
            : "Conversation locale : l'historique D1 est indisponible.";
        conversationNameBadge.classList.remove("hidden");
    } else if (conversation && !isGenericTitle(conversation.title)) {
        conversationNameBadge.textContent = `Titre : ${conversation.title}`;
        conversationNameBadge.classList.remove("hidden");
    } else {
        conversationNameBadge.textContent = "";
        conversationNameBadge.classList.add("hidden");
    }
}

function syncCurrentTitle() {
    const conversation = getConversationById(state.activeConversationId);
    currentConversationTitle.textContent = conversation?.title || (isPrivateMode() ? "Conversation privée" : "Nouvelle conversation");
    maybeShowConversationBadge(conversation);
}

function renderConversationList() {
    conversationList.innerHTML = "";
    if (!state.conversations.length) {
        const empty = document.createElement("div");
        empty.className = "empty-state";
        empty.textContent = isPrivateMode()
            ? "Mode privé actif : votre prochaine conversation ne sera pas enregistrée."
            : "Aucune conversation enregistrée pour le moment.";
        conversationList.appendChild(empty);
        return;
    }

    state.conversations.forEach((conv) => {
        const item = document.createElement("div");
        item.className = "conversation-item";
        if (String(conv.id) === String(state.activeConversationId)) item.classList.add("active");

        const mainBtn = document.createElement("button");
        mainBtn.type = "button";
        mainBtn.className = "conversation-main";
        mainBtn.style.cssText = "background:transparent;border:none;text-align:left;padding:0;cursor:pointer;color:inherit;";

        const nameSpan = document.createElement("span");
        nameSpan.className = "conversation-name";
        nameSpan.textContent = conv.title || "Nouvelle conversation";

        const metaSpan = document.createElement("span");
        metaSpan.className = "conversation-meta";
        const count = Array.isArray(conv.messages) ? conv.messages.length : 0;
        metaSpan.textContent = isLocalConversation(conv)
            ? `${count} message${count > 1 ? "s" : ""} · Non enregistrée`
            : `${count} message${count > 1 ? "s" : ""} · ${formatConversationDate(conv.updated_at)}`;

        mainBtn.appendChild(nameSpan);
        mainBtn.appendChild(metaSpan);
        mainBtn.addEventListener("click", () => selectConversation(conv.id));

        const renameAction = document.createElement("button");
        renameAction.type = "button";
        renameAction.className = "conversation-action";
        renameAction.title = "Renommer";
        renameAction.textContent = "✎";
        renameAction.addEventListener("click", (event) => {
            event.stopPropagation();
            renameConversation(conv.id);
        });

        item.appendChild(mainBtn);
        item.appendChild(renameAction);
        conversationList.appendChild(item);
    });
}

// ============================================================================
// RENDU DES MESSAGES (mini-Markdown sécurisé)
// ============================================================================

function escapeHtml(text = "") {
    return String(text)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function isSafeHref(href = "") {
    return /^\/(?!\/)/.test(href) || /^https:\/\//i.test(href);
}

function renderInline(text, markdown) {
    let html = escapeHtml(text);
    if (!markdown) return html;

    const codes = [];
    html = html.replace(/`([^`\n]+)`/g, (_, c) => {
        codes.push(c);
        return `\u0001${codes.length - 1}\u0001`;
    });
    html = html
        .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
        .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>")
        .replace(/\[([^\]]+)\]\(((?:https:\/\/|\/)[^\s)]+)\)/g,
            '<a href="$2" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:underline;">$1</a>');
    html = html.replace(/\u0001(\d+)\u0001/g,
        (_, i) => `<code style="background:rgba(0,0,0,.07);padding:1px 6px;border-radius:6px;">${codes[Number(i)]}</code>`);
    return html;
}

function renderAiHtml(rawText) {
    const markdown = !state.preferences.stripMarkdown;
    let text = String(rawText || "").replace(/\r\n/g, "\n").trim();

    const buttons = [];
    text = text.replace(/\[\s*BOUTON\s*:\s*([^\]]+?)\s*\]\s*\(\s*([^)]+?)\s*\)/gi, (_, label, href) => {
        if (!isSafeHref(href.trim())) return label.trim();
        buttons.push({ label: label.trim(), href: href.trim() });
        return `\u0002${buttons.length - 1}\u0002`;
    });

    const codeBlocks = [];
    if (markdown) {
        text = text.replace(/```[\w-]*\n?([\s\S]*?)```/g, (_, code) => {
            codeBlocks.push(code.replace(/\n$/, ""));
            return `\n\u0003${codeBlocks.length - 1}\u0003\n`;
        });
    }

    const blocks = [];
    let paragraph = [];
    let listType = null;
    let listItems = [];

    const flushParagraph = () => {
        if (!paragraph.length) return;
        blocks.push(`<p>${paragraph.map((l) => renderInline(l, markdown)).join("<br>")}</p>`);
        paragraph = [];
    };
    const flushList = () => {
        if (!listType) return;
        blocks.push(`<${listType}>${listItems.map((i) => `<li>${renderInline(i, markdown)}</li>`).join("")}</${listType}>`);
        listType = null;
        listItems = [];
    };

    for (const line of text.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed) { flushParagraph(); flushList(); continue; }

        const codeMatch = trimmed.match(/^\u0003(\d+)\u0003$/);
        if (codeMatch) {
            flushParagraph(); flushList();
            blocks.push(`<pre style="background:rgba(0,0,0,.07);padding:10px 12px;border-radius:10px;overflow-x:auto;font-size:.88em;"><code>${escapeHtml(codeBlocks[Number(codeMatch[1])])}</code></pre>`);
            continue;
        }

        const heading = markdown ? trimmed.match(/^#{1,6}\s+(.*)$/) : null;
        if (heading) {
            flushParagraph(); flushList();
            blocks.push(`<p><strong>${renderInline(heading[1], markdown)}</strong></p>`);
            continue;
        }

        const ul = trimmed.match(/^[-*•]\s+(.*)$/);
        const ol = trimmed.match(/^\d+[.)]\s+(.*)$/);
        if (ul || ol) {
            const type = ol ? "ol" : "ul";
            flushParagraph();
            if (listType && listType !== type) flushList();
            listType = type;
            listItems.push((ol || ul)[1]);
            continue;
        }

        flushList();
        paragraph.push(trimmed);
    }
    flushParagraph();
    flushList();

    let html = blocks.join("");
    html = html.replace(/\u0002(\d+)\u0002/g, (_, i) => {
        const btn = buttons[Number(i)];
        return btn ? `<a class="plan-button" href="${escapeHtml(btn.href)}">${escapeHtml(btn.label)}</a>` : "";
    });

    return html || `<p>${escapeHtml(text)}</p>`;
}

function appendMessage(role, content) {
    const emptyState = chatMessages.querySelector(".empty-state");
    if (emptyState) emptyState.remove();

    const msg = document.createElement("div");
    msg.className = `msg ${role === "assistant" ? "ai" : "user"}`;
    if (role === "assistant") msg.innerHTML = renderAiHtml(content);
    else msg.textContent = content;

    chatMessages.appendChild(msg);
    chatMessages.scrollTop = chatMessages.scrollHeight;
    return msg;
}

function renderConversationMessages() {
    const conversation = getConversationById(state.activeConversationId);
    chatMessages.innerHTML = "";

    const showEmpty = (text) => {
        const empty = document.createElement("div");
        empty.className = "empty-state";
        empty.textContent = text;
        chatMessages.appendChild(empty);
    };

    if (!conversation) {
        return showEmpty(isPrivateMode()
            ? "Mode privé actif. Posez votre question : rien ne sera enregistré dans D1."
            : "Sélectionnez une conversation existante ou démarrez-en une nouvelle.");
    }

    const messages = Array.isArray(conversation.messages) ? conversation.messages : [];
    if (!messages.length) return showEmpty("Cette conversation est prête. Posez votre première question.");

    messages.forEach((msg) => {
        if (msg.role === "assistant") {
            const display = formatForDisplay(msg.content || "");
            if (display) appendMessage("assistant", display);
        } else {
            appendMessage("user", msg.content || "");
        }
    });
}

function showToastNotice(message, isError = false) {
    const toast = document.createElement("div");
    toast.textContent = message;
    toast.style.cssText = `position:fixed;bottom:24px;right:24px;z-index:3000;padding:12px 18px;border-radius:14px;font-weight:700;color:#fff;background:${isError ? "#c0392b" : "#299c74"};box-shadow:0 12px 28px rgba(0,0,0,.22);`;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 3400);
}

// ============================================================================
// ACCÈS AUX DONNÉES (lecture seule, à la demande)
// ============================================================================

function normalizeKey(value = "") {
    return String(value).trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, "");
}

function resolveResourceKey(rawKey = "") {
    const cleaned = String(rawKey).trim();
    if (/^table\s*:/i.test(cleaned)) {
        return { key: "systemTables", tableName: cleaned.replace(/^table\s*:\s*/i, "").trim() };
    }
    const norm = normalizeKey(cleaned);
    const direct = Object.keys(RESOURCES).find((k) => normalizeKey(k) === norm);
    if (direct) return { key: direct };
    const alias = RESOURCE_ALIASES[norm];
    return alias ? { key: alias } : null;
}

function getByPath(obj, path = "") {
    return path.split(".").reduce((acc, part) => (acc && typeof acc === "object" ? acc[part] : undefined), obj);
}

/** Charge (1 seule fois par minute) l'ensemble des données via la route litual-context. */
function getAccountContext() {
    const now = Date.now();
    if (state.contextPromise && now - state.contextAt < CONTEXT_TTL_MS) return state.contextPromise;

    state.contextAt = now;
    state.contextPromise = (async () => {
        if (!state.user?.uid) return null;
        try {
            const data = await api.get(`/api/users/${state.user.uid}/litual-context`);
            return data && typeof data === "object" ? data : null;
        } catch (err) {
            console.warn("[Litual] litual-context indisponible, repli sur les routes individuelles :", err);
            return null;
        }
    })();
    return state.contextPromise;
}

async function fetchFromEndpoint(def) {
    if (!def.endpoint || !state.user?.uid) return undefined;
    const path = def.endpoint(state.user.uid);
    const cached = state.endpointCache.get(path);
    if (cached && Date.now() - cached.at < CONTEXT_TTL_MS) return cached.data;
    try {
        const data = await api.get(path);
        state.endpointCache.set(path, { at: Date.now(), data });
        return data;
    } catch (err) {
        console.warn(`[Litual] Lecture impossible (${path}) :`, err);
        return undefined;
    }
}

/** Supprime les secrets, les valeurs vides et raccourcit les textes trop longs (économie de tokens). */
function cleanForPrompt(value, depth = 0) {
    if (value === null || value === undefined || value === "") return undefined;
    if (typeof value === "string") return value.length > 300 ? `${value.slice(0, 300)}…` : value;
    if (typeof value !== "object") return value;
    if (depth > 4) return undefined;

    if (Array.isArray(value)) {
        return value.map((v) => cleanForPrompt(v, depth + 1)).filter((v) => v !== undefined);
    }
    const out = {};
    for (const [k, v] of Object.entries(value)) {
        if (SENSITIVE_KEY_PATTERN.test(k)) continue;
        const cleaned = cleanForPrompt(v, depth + 1);
        if (cleaned !== undefined) out[k] = cleaned;
    }
    return out;
}

function unwrapPayload(key, data) {
    if (!data || typeof data !== "object" || Array.isArray(data)) return data;
    if (key === "user" && data.user && typeof data.user === "object") return data.user;
    const def = RESOURCES[key];
    const candidates = [def?.ctx?.split(".").pop(), key];
    for (const c of candidates) {
        if (c && Array.isArray(data[c])) return data[c];
    }
    return data;
}

function conversationsAsData() {
    if (isPrivateMode()) return [];
    return state.conversations
        .filter((c) => !isLocalConversation(c) && String(c.id) !== String(state.activeConversationId))
        .slice(0, 15)
        .map((c) => ({
            titre: c.title,
            date: c.updated_at,
            derniers_messages: (Array.isArray(c.messages) ? c.messages : []).slice(-4).map((m) => ({
                role: m.role === "assistant" ? "Litual" : "Utilisateur",
                texte: String(m.content || "").slice(0, 300)
            }))
        }));
}

function shapeResource(key, data, query, tableName) {
    const q = normalizeKey(query || "");

    // systemTables : sans précision → aperçu de chaque table ; avec nom de table → table complète
    if (key === "systemTables" && data && typeof data === "object" && !Array.isArray(data)) {
        const wanted = normalizeKey(tableName || query || "");
        if (wanted) {
            const name = Object.keys(data).find((k) => normalizeKey(k) === wanted || normalizeKey(k).includes(wanted));
            if (name) return shapeResource("systemTables:" + name, data[name], "", "");
            return { erreur: `Table "${tableName || query}" introuvable`, tables_disponibles: Object.keys(data) };
        }
        const overview = {};
        for (const [name, rows] of Object.entries(data)) {
            overview[name] = Array.isArray(rows)
                ? { lignes: rows.length, apercu: rows.slice(0, 2) }
                : rows;
        }
        return { info: "Aperçu. Pour une table entière : [LIRE: table:NOM]", ...overview };
    }

    if (Array.isArray(data)) {
        let rows = data;
        if (q) {
            const filtered = rows.filter((r) => normalizeKey(JSON.stringify(r)).includes(q));
            rows = filtered.length ? filtered : rows;
        }
        return { total: data.length, affichees: Math.min(rows.length, MAX_RESOURCE_ROWS), lignes: rows.slice(0, MAX_RESOURCE_ROWS) };
    }
    return data;
}

async function readResource(call) {
    const resolved = resolveResourceKey(call.key);
    if (!resolved) {
        return {
            label: call.key,
            scope: "account",
            text: `Ressource inconnue "${call.key}". Ressources disponibles : ${Object.keys(RESOURCES).join(", ")}, table:NOM.`
        };
    }

    const { key, tableName } = resolved;
    const def = RESOURCES[key];
    let data;

    if (def.scope === "local") {
        data = conversationsAsData();
    } else {
        const ctx = await getAccountContext();
        data = ctx && def.ctx ? getByPath(ctx, def.ctx) : undefined;
        if (data === undefined || data === null) data = await fetchFromEndpoint(def);
    }

    if (data === undefined || data === null) {
        return { label: key, scope: def.scope, text: `Impossible de lire "${key}" pour le moment (donnée indisponible ou accès refusé).` };
    }

    const shaped = shapeResource(key, unwrapPayload(key, data), call.query, tableName);
    let text = JSON.stringify(cleanForPrompt(shaped) ?? {});
    if (text.length > MAX_RESOURCE_CHARS) {
        text = `${text.slice(0, MAX_RESOURCE_CHARS)}…[tronqué : affine avec [LIRE: ${key} | mot-clé]]`;
    }
    return { label: tableName ? `table:${tableName}` : key, scope: def.scope, text };
}

function parseToolCalls(text = "") {
    const calls = [];
    const seen = new Set();
    for (const match of String(text).matchAll(TOOL_TAG_REGEX)) {
        const key = match[1].trim();
        const query = (match[2] || "").trim();
        const id = `${normalizeKey(key)}|${normalizeKey(query)}`;
        if (seen.has(id)) continue;
        seen.add(id);
        calls.push({ key, query });
    }
    return calls.slice(0, MAX_TOOLS_PER_ROUND);
}

// ============================================================================
// PROMPT SYSTÈME (court : tout le reste est lu à la demande)
// ============================================================================

function buildSystemInstruction({ conversationStarted, firstEverConversation, firstMessageOfConversation, noMoreTools }) {
    const p = state.preferences;
    const today = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

    const lines = [
        "Tu es Litual, l'assistante IA du portail artiste Morgann Music CP (créée par Morgann Dev CP, branche technique de Morgann Music Platforms).",
        "Tu aides les artistes à comprendre leur compte, leurs artistes, leurs sorties, leurs revenus et le fonctionnement de la plateforme.",
        `Date du jour : ${today}.`,
        "",
        "STYLE",
        "- Réponds comme un assistant conversationnel naturel : clair, direct, utile, dans la langue de l'utilisateur (français par défaut).",
        "- Réponds d'abord à la question posée. Pas de bavardage, pas d'informations non demandées.",
        `- LIMITE STRICTE : chaque réponse fait ${MAX_REPLY_CHARS} CARACTÈRES MAXIMUM (espaces, ponctuation et Markdown compris). Compte les caractères, pas les mots ni les tokens. Vise ${TARGET_REPLY_CHARS} pour garder de la marge. Cela vaut aussi pour les textes que tu rédiges pour l'utilisateur (post, message, description…) : le texte entier doit tenir dans la limite. Si le sujet demande plus, donne l'essentiel (par exemple 2 options courtes au lieu de 4) et propose de continuer dans le message suivant. Ne coupe jamais une phrase en plein milieu.`,
        "- La première lettre de ta réponse est toujours une majuscule.",
        p.addressMode === "tu"
            ? "- Tutoie l'utilisateur (tu, ton, ta, tes), jamais de vouvoiement."
            : "- Vouvoie l'utilisateur (vous, votre, vos), jamais de tutoiement.",
        p.useEmojis
            ? "- Tu peux utiliser quelques emojis, avec modération."
            : "- N'utilise aucun emoji.",
        p.stripMarkdown
            ? "- Écris en texte brut : aucun Markdown (pas de **, #, `, ni de listes à puces Markdown). Pour énumérer, utilise des phrases ou des retours à la ligne simples."
            : "- Tu peux utiliser un Markdown léger (gras, listes) quand cela aide la lecture.",
        "",
        "CONVERSATION",
        conversationStarted
            ? "- La conversation est déjà en cours : ne dis JAMAIS bonjour, salut ou bonsoir et ne te présente pas."
            : "- Ne dis bonjour que si le message de l'utilisateur est lui-même une simple salutation ; dans ce cas réponds par une salutation courte et propose ton aide en une phrase, sans rien lire ni énumérer. Sinon, réponds directement sans formule d'accueil.",
        firstEverConversation && !conversationStarted
            ? "- C'est la toute première conversation de cet utilisateur : tu peux te présenter en une courte phrase."
            : "- Ne te présente pas, sauf si on te demande qui tu es.",
        firstMessageOfConversation
            ? "- TITRE : tout au début de ta réponse, avant le moindre autre caractère, écris [Titre: titre court de la conversation] (2 à 5 mots, sujet de la demande, jamais une phrase entière ; ex. [Titre: Version du site]). Si le message n'est qu'une salutation, écris [Titre: Salutation]. Si tu dois d'abord lire des données, mets quand même le titre avant la balise de lecture."
            : "- N'écris pas de balise [Titre: ...].",
        "",
        "DONNÉES (LECTURE SEULE)",
        "- Tu n'as AUCUNE donnée en mémoire. Pour consulter la base, réponds UNIQUEMENT par une balise : [LIRE: ressource] ou [LIRE: ressource | mot-clé] pour filtrer. Tu peux en demander jusqu'à 3 à la fois. Le système te renvoie les données, puis tu réponds à l'utilisateur.",
        "- Ressources du compte connecté (jamais celles d'un autre compte) : user (toutes les infos de la table users : nom, adresse, ville, e-mail, offre…), artists, releases (sorties et leur statut), tracks, plays, editors, finances, withdrawals, argent, documents, drive, greenlist, blacklist, notifications, tracklists, events, freeboard, tickets, reviews, conversations (tes échanges précédents avec cet utilisateur).",
        "- Ressources globales de la plateforme : versions (table app_versions : version actuelle, historique des mises à jour), systemTables (autres tables globales de la base D1 ; une table précise : [LIRE: table:NOM]), schema (liste et structure de toutes les tables D1).",
        "- Ne lis que ce qui est nécessaire à la question. Ne lis rien pour une salutation, une question générale ou un remerciement.",
        "- Quand tu consultes ou cites les données du compte, parle bien du compte de l'utilisateur (« dans votre compte… »), jamais d'un autre compte.",
        "- N'invente jamais une donnée : si une information est absente ou illisible, dis-le simplement.",
        "- Ne révèle jamais de mot de passe, token ou clé secrète.",
        "",
        "LECTURE SEULE",
        "- Tu ne peux RIEN modifier (compte, artistes, sorties, base de données). Si on te demande une modification, dis-le clairement et explique où la faire dans le portail.",
        "- Règle de la plateforme que tu peux expliquer : une sortie en brouillon est librement modifiable ; modifier une sortie livrée ou en direct la repasse automatiquement en statut « verification mmcp ».",
        "",
        "PORTAIL",
        "- Pages : accueil /portail/ ; sorties /portail/sorties.html ; artistes /portail/artistes.html ; revenus /portail/revenus.html ; retraits /portail/retraits.html ; notifications /portail/notifications.html ; support /portail/support.html ; drive /portail/drive.html ; outils /portail/outils.html. Site : https://mm-cp.uk.",
        "- Pour proposer un lien vers une page du portail, utilise [BOUTON: texte](/portail/page.html)."
    ];

    if (noMoreTools) {
        lines.push("", "IMPORTANT : tu ne peux plus lire de données. Réponds maintenant avec ce que tu as, sans aucune balise [LIRE].");
    }
    return lines.join("\n");
}

// ============================================================================
// APPEL DU WORKER + BOUCLE DE LECTURE
// ============================================================================

async function readEventStream(response, onToken) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let full = "";

    const handleLine = (line) => {
        const t = line.trim();
        if (!t.startsWith("data:")) return;
        const payload = t.slice(5).trim();
        if (!payload || payload === "[DONE]") return;
        try {
            const json = JSON.parse(payload);
            const token = typeof json.response === "string"
                ? json.response
                : (typeof json.result?.response === "string"
                    ? json.result.response
                    : (json.choices?.[0]?.delta?.content ?? json.choices?.[0]?.text ?? ""));
            if (token) {
                full += token;
                if (onToken) onToken(full);
            }
        } catch { /* ligne incomplète ou non JSON */ }
    };

    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop();
        lines.forEach(handleLine);
    }
    buffer += decoder.decode();
    if (buffer) handleLine(buffer);
    return full;
}

async function callWorker(messages, instruction, onToken) {
    const headers = { "Content-Type": "application/json" };
    try {
        const token = await state.user?.getIdToken();
        if (token) headers.Authorization = `Bearer ${token}`;
    } catch (err) {
        console.warn("[Litual] Token Firebase indisponible :", err);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    const startedAt = performance.now();

    try {
        const response = await fetch(LITUAL_ENDPOINT, {
            method: "POST",
            headers,
            body: JSON.stringify({ messages, instruction }),
            signal: controller.signal
        });

        const contentType = response.headers.get("content-type") || "";

        if (!response.ok || contentType.includes("application/json")) {
            let data = null;
            try { data = await response.json(); } catch { /* non JSON */ }
            if (!response.ok) throw new Error(data?.error || `Litual est indisponible (erreur ${response.status}).`);
            const text = String(data?.response || "").trim();
            if (!text) throw new Error("Litual n'a pas renvoyé de réponse, réessayez.");
            if (onToken) onToken(text);
            return text;
        }

        const text = (await readEventStream(response, onToken)).trim();
        console.info(
            `[Litual] ${response.headers.get("X-Litual-Model") || "modèle ?"} : ${Math.round(performance.now() - startedAt)} ms`
        );
        if (!text) throw new Error("Litual n'a pas renvoyé de réponse, réessayez.");
        return text;
    } catch (err) {
        if (err?.name === "AbortError") throw new Error("Litual met trop de temps à répondre, réessayez.");
        if (err instanceof TypeError) throw new Error("Impossible de joindre Litual pour le moment. Vérifiez votre connexion.");
        throw err;
    } finally {
        clearTimeout(timer);
    }
}

function createThinkingIndicator(label) {
    const emptyState = chatMessages.querySelector(".empty-state");
    if (emptyState) emptyState.remove();

    const indicator = document.createElement("div");
    indicator.className = "msg ai thinking-indicator";

    const row = document.createElement("div");
    row.className = "thinking-row";

    const loader = document.createElement("img");
    loader.className = "litual-loader";
    loader.src = "/assets/img/litual/litual-logo.png";
    loader.alt = "Litual réfléchit";

    const text = document.createElement("div");
    text.className = "thinking-text";
    text.textContent = label;

    row.appendChild(loader);
    row.appendChild(text);
    indicator.appendChild(row);
    chatMessages.appendChild(indicator);
    chatMessages.scrollTop = chatMessages.scrollHeight;

    return {
        element: indicator,
        setLabel(next) { text.textContent = next; },
        remove() { indicator.remove(); }
    };
}

/** Coupe proprement à la limite (dernière fin de phrase, sinon dernier mot). */
function trimToLimit(text = "", max = MAX_REPLY_CHARS) {
    const str = String(text).trim();
    if (str.length <= max) return str;
    const cut = str.slice(0, max);
    const sentenceEnd = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "), cut.lastIndexOf("\n"));
    if (sentenceEnd >= max * 0.5) return cut.slice(0, sentenceEnd + 1).trim();
    const lastSpace = cut.lastIndexOf(" ");
    return `${cut.slice(0, lastSpace > 0 ? lastSpace : max - 1).trim()}…`;
}

/** Texte à afficher pendant le streaming (null = on attend : balise [Titre]/[LIRE] en cours). */
function liveText(accumulated, stripGreeting) {
    const { body } = extractAndStripTitleTag(accumulated);
    let t = body.trimStart();
    if (!t) return null;
    if (t.startsWith("[") && !/^\[\s*BOUTON/i.test(t)) return null;
    if (stripGreeting) t = removeLeadingGreeting(t);
    const view = formatForDisplay(t);
    return view || null;
}

function createLiveBubble(indicator, stripGreeting) {
    let el = null;
    let pending = null;
    let raf = 0;
    let frozen = false; // au-delà de la limite, on fige l'affichage : la réponse sera raccourcie

    const paint = () => {
        raf = 0;
        if (pending === null) return;
        const view = pending;
        pending = null;
        if (!el) {
            el = document.createElement("div");
            el.className = "msg ai";
            chatMessages.appendChild(el);
            indicator.element.style.display = "none";
        }
        el.innerHTML = renderAiHtml(view);
        chatMessages.scrollTop = chatMessages.scrollHeight;
    };

    return {
        update(accumulated) {
            if (frozen) return;
            const view = liveText(accumulated, stripGreeting);
            if (view === null) return;
            if (view.length > MAX_REPLY_CHARS) { frozen = true; return; }
            pending = view;
            if (!raf) raf = requestAnimationFrame(paint);
        },
        discard() {
            if (raf) cancelAnimationFrame(raf);
            raf = 0;
            pending = null;
            frozen = false;
            if (el) { el.remove(); el = null; }
            indicator.element.style.display = "";
        },
        remove() {
            if (raf) cancelAnimationFrame(raf);
            raf = 0;
            if (el) { el.remove(); el = null; }
        }
    };
}

function labelForReads(results) {
    const tu = state.preferences.addressMode === "tu";
    const hasAccount = results.some((r) => r.scope === "account");
    const hasGlobal = results.some((r) => r.scope === "global");
    const hasLocal = results.some((r) => r.scope === "local");

    if (hasAccount) return tu ? "Litual regarde dans ton compte…" : "Litual regarde dans votre compte…";
    if (hasGlobal) return "Litual consulte les données de la plateforme…";
    if (hasLocal) return tu ? "Litual relit tes conversations…" : "Litual relit vos conversations…";
    return "Litual réfléchit…";
}

function labelForPendingReads(calls) {
    const keys = calls.map((c) => resolveResourceKey(c.key)?.key).filter(Boolean);
    const fake = keys.map((k) => ({ scope: RESOURCES[k].scope }));
    return labelForReads(fake);
}

/**
 * Un tour complet : l'IA répond, ou demande à lire des données (boucle), puis répond.
 * Retourne { text, title }.
 */
async function runLitualTurn(history, flags, indicator, live) {
    const messages = [...history];
    let title = null;

    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
        const lastRound = round === MAX_TOOL_ROUNDS;
        const instruction = buildSystemInstruction({ ...flags, noMoreTools: lastRound });
        const raw = await callWorker(messages, instruction, live ? live.update : null);

        const { title: foundTitle, body } = extractAndStripTitleTag(raw);
        if (foundTitle && !title) title = foundTitle;

        const calls = lastRound ? [] : parseToolCalls(body);
        if (!calls.length) {
            return { text: removeToolTags(body), title };
        }

        if (live) live.discard();
        indicator.setLabel(labelForPendingReads(calls));
        const results = await Promise.all(calls.map(readResource));
        indicator.setLabel(labelForReads(results));

        messages.push({
            role: "assistant",
            content: calls.map((c) => `[LIRE: ${c.key}${c.query ? ` | ${c.query}` : ""}]`).join(" ")
        });
        messages.push({
            role: "user",
            content:
                "[RÉSULTATS DE LECTURE — données en lecture seule]\n" +
                results.map((r) => `### ${r.label}\n${r.text}`).join("\n\n") +
                "\n\nRéponds maintenant à ma question précédente avec ces données, en français naturel et sans balise [LIRE]. " +
                "Si ces données ne suffisent vraiment pas, tu peux lire une autre ressource."
        });
    }

    return { text: "", title };
}

// ============================================================================
// PERSISTANCE & ENVOI
// ============================================================================

async function saveMessage(conversationId, role, content) {
    const conversation = getConversationById(conversationId);
    if (isPrivateMode() || isLocalConversation(conversation) || !state.user?.uid) return null;
    return await api.post(`/api/users/${state.user.uid}/litual-conversations/${conversationId}/messages`, { role, content });
}

function buildHistory(conversation) {
    return (Array.isArray(conversation.messages) ? conversation.messages : [])
        .map((m) => ({
            role: m.role === "assistant" ? "assistant" : "user",
            content: m.role === "assistant"
                ? removeToolTags(extractAndStripTitleTag(m.content || "").body)
                : String(m.content || "")
        }))
        .filter((m) => m.content.trim())
        .slice(-MAX_HISTORY_MESSAGES)
        .map((m) => ({ ...m, content: m.content.length > MAX_HISTORY_CHARS ? `${m.content.slice(0, MAX_HISTORY_CHARS)}…` : m.content }));
}

async function ensureActiveConversation() {
    const existing = state.activeConversationId ? getConversationById(state.activeConversationId) : null;
    if (existing && (!isPrivateMode() || isLocalConversation(existing))) return existing;

    if (isPrivateMode()) {
        const conv = makeLocalConversation();
        state.conversations = [conv];
        state.activeConversationId = String(conv.id);
        syncConversationUrl(conv);
        syncCurrentTitle();
        renderConversationList();
        return conv;
    }

    try {
        const created = await api.post(`/api/users/${state.user.uid}/litual-conversations`, { title: "Nouvelle conversation" });
        const conv = {
            ...created,
            title: created.title || "Nouvelle conversation",
            messages: Array.isArray(created.messages) ? created.messages : []
        };
        state.conversations = [conv, ...state.conversations.filter((c) => String(c.id) !== String(conv.id))];
        state.activeConversationId = String(conv.id);
        syncConversationUrl(conv);
        syncCurrentTitle();
        renderConversationList();
        return conv;
    } catch (err) {
        // Une erreur d'autorisation ne doit jamais devenir un contournement du blocage Litual.
        if (err?.status && err.status < 500) throw err;
        console.warn("[Litual] Conversation D1 indisponible, utilisation d'un mode local :", err);
        const conv = makeLocalConversation();
        state.conversations = [conv, ...state.conversations.filter((c) => !isLocalConversation(c))];
        state.activeConversationId = String(conv.id);
        syncConversationUrl(conv);
        syncCurrentTitle();
        renderConversationList();
        showToastNotice("L'historique D1 est indisponible. Cette conversation reste locale.", true);
        return conv;
    }
}

async function sendUserMessage(messageText) {
    if (state.sendingInProgress || !state.user?.uid || !messageText) return;
    state.sendingInProgress = true;
    sendButton.disabled = true;
    sendButton.textContent = "Chargement…";

    let indicator = null;
    let live = null;
    try {
        const conversation = await ensureActiveConversation();
        if (!Array.isArray(conversation.messages)) conversation.messages = [];

        const hadAssistantReply = conversation.messages.some((m) => m.role === "assistant");
        const isFirstMessage = conversation.messages.length === 0;
        const firstEverConversation = !state.conversations.some(
            (c) => Array.isArray(c.messages) && c.messages.some((m) => m.role === "assistant")
        );

        // 1. Le message de l'utilisateur apparaît tout de suite et ne disparaît plus
        const userEntry = { id: `tmp-${Date.now()}`, role: "user", content: messageText, created_at: new Date().toISOString() };
        conversation.messages.push(userEntry);
        conversation.updated_at = userEntry.created_at;
        renderConversationList();
        renderConversationMessages();

        // 2. Sauvegarde en parallèle (une erreur de sauvegarde ne bloque pas la réponse)
        const savePromise = saveMessage(conversation.id, "user", messageText)
            .then((saved) => { if (saved?.id) userEntry.id = saved.id; })
            .catch((err) => {
                console.warn("[Litual] Message utilisateur non sauvegardé :", err);
                showToastNotice("Votre message n'a pas pu être enregistré dans l'historique.", true);
            });

        indicator = createThinkingIndicator("Litual réfléchit…");
        const userIsGreeting = /^\s*(bonjour|bonsoir|salut|hello|coucou|hey|yo)\b/i.test(messageText);
        live = createLiveBubble(indicator, hadAssistantReply && !userIsGreeting);

        // 3. Réponse de l'IA (avec lecture de données à la demande)
        const { text, title } = await runLitualTurn(
            buildHistory(conversation),
            { conversationStarted: hadAssistantReply, firstEverConversation, firstMessageOfConversation: isFirstMessage },
            indicator,
            live
        );

        let answer = text;
        if (hadAssistantReply && !userIsGreeting) answer = removeLeadingGreeting(answer);

        // Nettoyage final (emojis, markdown, majuscule) avant sauvegarde et affichage
        answer = formatForDisplay(answer);
        if (!answer) throw new Error("Litual n'a pas réussi à formuler une réponse, pouvez-vous reformuler ?");

        if (answer.length > MAX_REPLY_CHARS) {
            live.discard();
            answer = trimToLimit(answer);
        }

        const assistantEntry = { id: `tmp-${Date.now()}-ai`, role: "assistant", content: answer, created_at: new Date().toISOString() };
        conversation.messages.push(assistantEntry);
        conversation.updated_at = assistantEntry.created_at;

        // L'affichage n'attend pas D1. La chaîne conserve l'ordre user puis assistant.
        const persistAssistant = async () => {
            await savePromise;
            const saved = await saveMessage(conversation.id, "assistant", answer);
            if (saved?.id) assistantEntry.id = saved.id;
        };
        persistAssistant().catch((err) => {
            console.warn("[Litual] Réponse non sauvegardée :", err);
            if (!isPrivateMode() && !isLocalConversation(conversation)) {
                showToastNotice("La réponse n'a pas pu être enregistrée dans l'historique.", true);
            }
        });

        // 4. Titre généré par Litual au premier message (repli : premiers mots du message)
        if (isFirstMessage && isGenericTitle(conversation.title) && !isPrivateMode() && !isLocalConversation(conversation)) {
            const newTitle = sanitizeShortTitle(title || "", messageText);
            if (newTitle && !isGenericTitle(newTitle)) {
                conversation.title = newTitle;
                api.patch(`/api/users/${state.user.uid}/litual-conversations/${conversation.id}`, { title: newTitle })
                    .catch((err) => console.warn("[Litual] Titre non sauvegardé :", err));
            }
        }

        live.remove();
        indicator.remove();
        indicator = null;
        syncCurrentTitle();
        renderConversationList();
        renderConversationMessages();
    } catch (error) {
        if (live) live.remove();
        if (indicator) indicator.remove();
        appendMessage("assistant", error?.message || "Une erreur est survenue, réessayez.");
    } finally {
        state.sendingInProgress = false;
        sendButton.disabled = false;
        sendButton.textContent = "Envoyer";
        userInput.focus();
    }
}

async function handleSubmit(event) {
    event.preventDefault();
    if (!state.user?.uid || state.sendingInProgress) return;

    const messageText = userInput.value.trim();
    if (!messageText) return;

    userInput.value = "";
    userInput.style.height = "52px";
    await sendUserMessage(messageText);
}

// ============================================================================
// ACTIONS SUR LES CONVERSATIONS
// ============================================================================

async function loadConversations() {
    if (!state.user?.uid) return;
    if (isPrivateMode()) {
        state.conversations = [];
        state.activeConversationId = null;
        syncConversationUrl(null);
        syncCurrentTitle();
        renderConversationList();
        renderConversationMessages();
        return;
    }

    const data = await api.get(`/api/users/${state.user.uid}/litual-conversations`);
    state.conversations = Array.isArray(data) ? data : [];

    const requestedId = new URLSearchParams(window.location.search).get("conv");
    if (requestedId && getConversationById(requestedId)) {
        state.activeConversationId = String(requestedId);
    } else if (!state.activeConversationId || !getConversationById(state.activeConversationId)) {
        state.activeConversationId = state.conversations.length ? String(state.conversations[0].id) : null;
    }

    syncCurrentTitle();
    renderConversationList();
    renderConversationMessages();
}

async function selectConversation(conversationId) {
    state.activeConversationId = String(conversationId);

    syncConversationUrl(getConversationById(state.activeConversationId));

    syncCurrentTitle();
    renderConversationList();
    renderConversationMessages();
    if (conversationSidebar) conversationSidebar.classList.remove("open");
}

async function createNewConversation() {
    if (!state.user?.uid) return;
    state.activeConversationId = null;
    try {
        const conv = await ensureActiveConversation();
        await selectConversation(conv.id);
        userInput.focus();
    } catch (err) {
        showToastNotice(err?.message || "Impossible de créer la conversation.", true);
    }
}

async function renameConversation(conversationId) {
    const conv = getConversationById(conversationId);
    if (!conv || !state.user?.uid) return;

    const next = window.prompt("Nouveau nom de la conversation :", conv.title || "Nouvelle conversation");
    if (next === null) return;

    const cleanTitle = sanitizeShortTitle(next, conv.title);
    if (!cleanTitle) return;

    if (!isLocalConversation(conv) && !isPrivateMode()) {
        try {
            await api.patch(`/api/users/${state.user.uid}/litual-conversations/${conv.id}`, { title: cleanTitle });
        } catch (err) {
            showToastNotice(err?.message || "Impossible de renommer la conversation.", true);
            return;
        }
    }

    conv.title = cleanTitle;
    conv.updated_at = new Date().toISOString();
    syncCurrentTitle();
    renderConversationList();
}

async function deleteConversation(conversationId) {
    const conv = getConversationById(conversationId);
    if (!conv || !state.user?.uid) return;
    if (!window.confirm(`Supprimer la conversation « ${conv.title || "Nouvelle conversation"} » ?`)) return;

    if (isLocalConversation(conv) || isPrivateMode()) {
        state.conversations = state.conversations.filter((c) => String(c.id) !== String(conv.id));
        state.activeConversationId = null;
        syncConversationUrl(null);
        syncCurrentTitle();
        renderConversationList();
        renderConversationMessages();
        return;
    }

    try {
        await api.delete(`/api/users/${state.user.uid}/litual-conversations/${conv.id}`);
        state.conversations = state.conversations.filter((c) => String(c.id) !== String(conv.id));
        state.activeConversationId = state.conversations.length ? String(state.conversations[0].id) : null;
        syncConversationUrl(getConversationById(state.activeConversationId));
        syncCurrentTitle();
        renderConversationList();
        renderConversationMessages();
    } catch (err) {
        showToastNotice(err?.message || "Impossible de supprimer la conversation.", true);
    }
}

// ============================================================================
// ÉVÉNEMENTS
// ============================================================================

if (openSettingsBtn) openSettingsBtn.addEventListener("click", openSettingsModal);
if (closeSettingsBtn) closeSettingsBtn.addEventListener("click", closeSettingsModal);

if (settingsModal) {
    settingsModal.addEventListener("click", (event) => {
        if (event.target === settingsModal) closeSettingsModal();
    });
}

if (addressModeGroup) {
    addressModeGroup.addEventListener("click", (event) => {
        const btn = event.target.closest("button[data-address-mode]");
        if (!btn) return;
        state.draftPreferences.addressMode = btn.dataset.addressMode === "tu" ? "tu" : "vous";
        syncSettingsModalUI();
    });
}

if (settingUseEmojis) {
    settingUseEmojis.addEventListener("change", () => {
        state.draftPreferences.useEmojis = Boolean(settingUseEmojis.checked);
    });
}

if (settingStripMarkdown) {
    settingStripMarkdown.addEventListener("change", () => {
        state.draftPreferences.stripMarkdown = Boolean(settingStripMarkdown.checked);
    });
}

if (settingPrivateMode) {
    settingPrivateMode.addEventListener("change", () => {
        state.draftPreferences.privateMode = Boolean(settingPrivateMode.checked);
    });
}

if (saveSettingsBtn) {
    saveSettingsBtn.addEventListener("click", async () => {
        const privateModeChanged = state.preferences.privateMode !== state.draftPreferences.privateMode;
        state.preferences = { ...state.draftPreferences };
        savePreferencesToStorage(state.preferences);
        closeSettingsModal();

        if (privateModeChanged) {
            state.conversations = [];
            state.activeConversationId = null;
            syncConversationUrl(null);
            if (!isPrivateMode()) {
                try {
                    await loadConversations();
                } catch (err) {
                    console.warn("[Litual] Impossible de recharger l'historique D1 :", err);
                    showToastNotice("Le mode normal est actif, mais l'historique D1 est indisponible.", true);
                }
            }
        }

        syncCurrentTitle();
        renderConversationList();
        renderConversationMessages();
        showToastNotice(isPrivateMode()
            ? "Mode privé activé : les conversations ne seront pas enregistrées dans D1."
            : "Paramètres de Litual enregistrés.");
    });
}

if (historyToggle && conversationSidebar) {
    historyToggle.addEventListener("click", (event) => {
        event.stopPropagation();
        conversationSidebar.classList.toggle("open");
    });

    document.addEventListener("click", (event) => {
        if (
            conversationSidebar.classList.contains("open") &&
            !conversationSidebar.contains(event.target) &&
            !historyToggle.contains(event.target)
        ) {
            conversationSidebar.classList.remove("open");
        }
    });
}

newConversationBtn.addEventListener("click", createNewConversation);
renameConversationBtn.addEventListener("click", () => {
    if (state.activeConversationId) renameConversation(state.activeConversationId);
});
if (deleteConversationBtn) {
    deleteConversationBtn.addEventListener("click", () => {
        if (state.activeConversationId) deleteConversation(state.activeConversationId);
    });
}

chatForm.addEventListener("submit", handleSubmit);

userInput.addEventListener("input", () => {
    userInput.style.height = "auto";
    userInput.style.height = `${Math.min(userInput.scrollHeight, 140)}px`;
});

userInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        chatForm.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    }
});

// ============================================================================
// INITIALISATION
// ============================================================================

onAuthStateChanged(auth, async (user) => {
    if (!user) return;
    state.user = user;
    state.preferences = loadPreferences();
    state.draftPreferences = { ...state.preferences };

    try {
        try {
            await loadConversations();
        } catch (err) {
            console.warn("[Litual] Historique D1 indisponible au démarrage :", err);
            state.conversations = [];
            state.activeConversationId = null;
            showToastNotice("L'historique est indisponible. Vous pouvez continuer en local.", true);
        }

        const pendingPrompt = sessionStorage.getItem("litual_pending_prompt");
        if (pendingPrompt && pendingPrompt.trim()) {
            sessionStorage.removeItem("litual_pending_prompt");
            state.activeConversationId = null; // une question venant d'une autre page = nouvelle conversation
            await sendUserMessage(pendingPrompt.trim());
        }
    } catch (err) {
        console.error("[Litual] Erreur initialisation :", err);
        showToastNotice("Une erreur est survenue lors de l'initialisation de Litual.", true);
    }
});
