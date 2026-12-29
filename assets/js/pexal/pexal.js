/* Pexal : moteur local de compréhension pour le portail MMCP */

// Langage SMS, familier et anglais courant
const PEXAL_ALIASES = {
    slt: "salut", bjr: "bonjour", bsr: "bonsoir", cc: "coucou", wsh: "salut", yo: "salut", hello: "salut", hi: "salut", hey: "salut",
    mrc: "merci", thx: "merci", thanks: "merci", stp: "s il te plait", svp: "s il te plait", please: "s il te plait",
    pk: "pourquoi", pq: "pourquoi", prq: "pourquoi", cmt: "comment", cmnt: "comment", komen: "comment", how: "comment", where: "ou",
    jsp: "je sais pas", chui: "je suis", jsuis: "je suis", ya: "il y a", ouai: "oui", ouais: "oui", yes: "oui", yep: "oui",
    nn: "non", nan: "non", nope: "non", dsl: "desole", bcp: "beaucoup", tkt: "t inquiete", fo: "faut", vx: "veux", pe: "peux",
    open: "ouvre", close: "ferme", show: "affiche", back: "retour", reload: "recharge", refresh: "actualise", money: "argent", jtm: "je t aime", ftg: "Ferme ta cul"
};

const PEXAL_FILLERS = new Set(("je tu il on nous vous me te moi toi le la les l un une des de du d a au aux sur dans vers en " +
    "mon ma mes ton ta tes ce cette ces et ou est s plait veux veut voudrais aimerais peux pourrais faut bien juste vite " +
    "maintenant direct page section onglet rubrique partie espace pexal alors donc la svp que qui y").split(" "));

// Mots jamais "corrigés" vers un autre mot
const PEXAL_PROTECTED = new Set(("pas plus moins pour avec sans comment pourquoi quand combien quoi quel quelle sortir sortie sorti " +
    "faire fait suis sont mais nom non oui son ses bon bien rien tout tous aller").split(" "));

const PEXAL_NAV_VERBS = new Set(("ouvre ouvrir ouvres va aller vas affiche afficher montre montrer voir consulte consulter acces " +
    "acceder emmene amene mene direction goto go lance lancer charge gerer gere check regarde regarder rends envoie").split(" "));

const PEXAL_OPENERS = ["", "OK, ", "Ça marche, ", "Très bien, ", "Parfait, ", "Entendu, ", "Pas de souci, ", "Avec plaisir, ", "Noté, ", "C'est parti, "];

class PexalAI {
    constructor(config = {}, options = {}) {
        this.threshold = config.threshold ?? 0.55;
        this.intents = structuredClone(config.intents || []);
        this.routes = structuredClone(config.routes || {});
        this.fallbackResponses = config.fallbackResponses || ["Je n'ai pas compris cette action."];
        this.storageKey = options.storageKey || "pexal_ai_state_v1";
        this.persist = options.persist !== false;

        this.vectors = [];
        this.idf = new Map();
        this.lexicon = [];
        this._lastResponseIndex = {};
        this._lastFallbackIndex = -1;
        this.memory = { slots: {} };

        this._loadState();
        this._train();
    }

    _readStorage() {
        if (!this.persist || typeof localStorage === "undefined") return {};
        try {
            return JSON.parse(localStorage.getItem(this.storageKey)) || {};
        } catch {
            return {};
        }
    }

    _loadState() {
        const saved = this._readStorage();
        if (saved.memory?.slots && typeof saved.memory.slots === "object") this.memory.slots = saved.memory.slots;
        if (saved._lastResponseIndex && typeof saved._lastResponseIndex === "object") this._lastResponseIndex = saved._lastResponseIndex;
        for (const entry of Array.isArray(saved.learnedExamples) ? saved.learnedExamples : []) {
            const intent = this.intents.find(i => i.name === entry.intent);
            if (!intent) continue;
            intent.examples = intent.examples || [];
            if (!intent.examples.includes(entry.example)) intent.examples.push(entry.example);
        }
    }

    _saveState(learnedExamples = null) {
        if (!this.persist || typeof localStorage === "undefined") return;
        try {
            localStorage.setItem(this.storageKey, JSON.stringify({
                memory: this.memory,
                _lastResponseIndex: this._lastResponseIndex,
                learnedExamples: learnedExamples ?? this._readStorage().learnedExamples ?? []
            }));
        } catch {
            // Ignore quota / accès bloqué
        }
    }

    _clean(text) {
        return String(text || "")
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/(.)\1{2,}/g, "$1")            // "saluuuut" -> "salut"
            .replace(/[^a-z0-9\s]/g, " ")
            .trim()
            .split(/\s+/)
            .filter(Boolean);
    }

    normalize(text) {
        return this._clean(text).flatMap(w => (Object.hasOwn(PEXAL_ALIASES, w) ? PEXAL_ALIASES[w].split(" ") : [w]));
    }

    // Distance d'édition avec inversion de lettres
    _distance(a, b) {
        const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
        for (let j = 0; j <= b.length; j++) d[0][j] = j;
        for (let i = 1; i <= a.length; i++) {
            for (let j = 1; j <= b.length; j++) {
                const cost = a[i - 1] === b[j - 1] ? 0 : 1;
                d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
                if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
            }
        }
        return d[a.length][b.length];
    }

    _correct(word) {
        if (word.length < 4 || this.lexiconSet.has(word) || PEXAL_PROTECTED.has(word) || PEXAL_FILLERS.has(word)) return word;
        const max = word.length >= 8 ? 2 : 1;
        let best = word, bestD = max + 1;
        for (const cand of this.lexicon) {
            if (cand[0] !== word[0] || Math.abs(cand.length - word.length) > max) continue;
            const d = this._distance(word, cand);
            if (d < bestD) { best = cand; bestD = d; }
        }
        return best;
    }

    // Mots + trigrammes de caractères
    _features(tokens) {
        const f = new Map();
        const add = (k, w) => f.set(k, (f.get(k) || 0) + w);
        for (const t of tokens) {
            add(t, 1);
            const p = ` ${t} `;
            for (let i = 0; i < p.length - 2; i++) add("#" + p.slice(i, i + 3), 0.3);
        }
        return f;
    }

    _weigh(features) {
        let norm = 0;
        for (const [k, v] of features) {
            const w = v * (this.idf.get(k) ?? 2);
            features.set(k, w);
            norm += w * w;
        }
        return { f: features, norm: Math.sqrt(norm) };
    }

    _train() {
        const docs = [];
        const words = new Set([...PEXAL_NAV_VERBS]);
        for (const intent of this.intents) {
            for (const ex of intent.examples || []) {
                const tokens = this.normalize(ex);
                tokens.forEach(w => words.add(w));
                docs.push({ intent: intent.name, raw: ex, key: tokens.join(" "), feats: this._features(tokens) });
            }
        }
        for (const def of Object.values(this.routes)) {
            for (const syn of def.words) this.normalize(syn).forEach(w => words.add(w));
        }

        const df = new Map();
        for (const d of docs) for (const k of d.feats.keys()) df.set(k, (df.get(k) || 0) + 1);
        this.idf = new Map([...df].map(([k, n]) => [k, Math.log((docs.length + 1) / (n + 1)) + 1]));
        this.vectors = docs.map(d => ({ intent: d.intent, raw: d.raw, key: d.key, ...this._weigh(d.feats) }));
        this.lexicon = [...words].filter(w => w.length >= 4);
        this.lexiconSet = words;
    }

    _classify(tokens) {
        const text = tokens.join(" ");
        const q = this._weigh(this._features(tokens));
        let best = { intent: null, score: 0, matchedExample: null };
        for (const item of this.vectors) {
            let score = 0;
            if (item.key === text) score = 1;
            else if (q.norm && item.norm) {
                for (const [k, v] of q.f) score += v * (item.f.get(k) || 0);
                score /= q.norm * item.norm;
                // Expression connue contenue dans une phrase plus longue
                if (item.key.includes(" ") && ` ${text} `.includes(` ${item.key} `)) score = Math.max(score, 0.85);
            }
            if (score > best.score) best = { intent: item.intent, score, matchedExample: item.raw };
        }
        best.score = Number(best.score.toFixed(3));
        return best;
    }

    // Le synonyme le plus long gagne ("liens de sorties" avant "sorties")
    _findRoute(tokens) {
        const hay = ` ${tokens.join(" ")} `;
        let best = null;
        for (const [route, def] of Object.entries(this.routes)) {
            for (const syn of def.words) {
                const clean = this.normalize(syn).join(" ");
                if (hay.includes(` ${clean} `) && (!best || clean.length > best.match.length)) best = { route, match: clean };
            }
        }
        return best;
    }

    label(route) {
        return this.routes[route]?.label || "la section demandée";
    }

    _pickFromPool(pool, lastIdx) {
        if (!Array.isArray(pool) || !pool.length) return { text: null, nextIdx: -1 };
        let idx = Math.floor(Math.random() * pool.length);
        if (pool.length > 1 && idx === lastIdx) idx = (idx + 1) % pool.length;
        return { text: pool[idx], nextIdx: idx };
    }

    _pickResponse(intentName, slots = {}) {
        const intent = this.intents.find(i => i.name === intentName);
        const { text, nextIdx } = this._pickFromPool(intent?.responses, this._lastResponseIndex[intentName] ?? -1);
        if (text === null) return null;
        this._lastResponseIndex[intentName] = nextIdx;

        let line = text.replaceAll("{route}", slots.route ? this.label(slots.route) : "la section demandée")
            .replace(/\bde les /g, "des ").replace(/\bde le /g, "du ");
        if (intent.vary) {
            const opener = PEXAL_OPENERS[Math.floor(Math.random() * PEXAL_OPENERS.length)];
            if (opener) line = opener + line[0].toLowerCase() + line.slice(1);
        }
        return line;
    }

    _pickFallback() {
        const { text, nextIdx } = this._pickFromPool(this.fallbackResponses, this._lastFallbackIndex);
        this._lastFallbackIndex = nextIdx;
        return text;
    }

    _result(input, intent, { score = 1, slots = {}, reply, matchedExample = null } = {}) {
        const text = reply ?? this._pickResponse(intent, slots);
        this._saveState();
        return { status: intent ? "OK" : "UNKNOWN", intent, confidence: score, matchedExample, slots, reply: text, input };
    }

    _navigate(input, route, extra = {}) {
        this.memory.slots["NAVIGUER.route"] = route;
        return this._result(input, "NAVIGUER", { ...extra, slots: { route } });
    }

    predict(input, options = {}) {
        const useMemory = options.useMemory !== false;
        const tokens = this.normalize(input).map(w => this._correct(w));
        const text = tokens.join(" ");
        const pending = useMemory ? this.pending : null;
        this.pending = null;

        if (!tokens.length) return this._result(input, null, { score: 0, reply: "Écris-moi ce que tu cherches." });

        // Réponse à une proposition précédente
        if (pending && /^(oui|ok|okay|vas y|go|d accord|carrement|volontiers|avec plaisir)( s il te plait| merci)?$/.test(text)) {
            return this._navigate(input, pending);
        }
        if (pending && /^(non|laisse|pas maintenant|annule)( merci)?$/.test(text)) {
            return this._result(input, "REFUS");
        }

        const found = this._findRoute(tokens);
        const best = this._classify(tokens);
        const has = re => re.test(text);

        if (has(/\b(tg|ta gueule|ferme la|connard|connasse|abruti|debile|con de bot|sale bot|merde de bot|fdp|ntm)\b|\b(t es|tu es) (vraiment )?(nul|inutile|con|stupide)\b/)) {
            return this._result(input, "INSULTE", { score: best.score });
        }

        // Problème signalé
        if (has(/\b(bug|bugue|erreur|marche pas|fonctionne pas|marche plus|fonctionne plus|arrive pas|peux pas|impossible|bloque|plante|probleme|souci avec)\b/) && !has(/\bpas de (souci|probleme)\b/)) {
            const route = "/portail/support/index.html";
            this.pending = route;
            const about = found ? ` avec ${this.label(found.route)}` : "";
            return this._result(input, "PROBLEME", { slots: { route }, reply: `Mince, un souci${about}. Le support est là pour ça : je t'y emmène ? (oui / non)` });
        }

        // Négation : on n'exécute rien
        if (has(/\b(n|ne)( \w+){1,3} (pas|rien)\b|^(pas|surtout pas)\b|\b(ouvre|va|affiche|montre|ferme) (surtout )?pas\b/) && (found || has(/\b(menu|chat)\b/))) {
            return this._result(input, "REFUS", { score: best.score });
        }

        // Menu et chat
        const closing = has(/\b(ferme|fermer|cache|cacher|masque|masquer|replie|replier|reduis|reduire|enleve|quitte)\b/);
        const opening = [...tokens].some(t => PEXAL_NAV_VERBS.has(t)) || has(/\b(deploie|deploye|deplie)\b/);
        const target = has(/\b(chat|discussion|conversation|assistant)\b/) ? "CHAT_PEXAL"
            : has(/\b(menu|tiroir|autres options|plus d options)\b/) ? "MENU_PLUS" : null;
        if (target && (closing || opening || tokens.length <= 3)) {
            return this._result(input, target, { slots: { etat: closing ? "close" : "open" } });
        }

        // Questions "comment / où / combien" : explication puis proposition
        const question = has(/\b(comment|pourquoi|quand|combien|c est quoi|qu est ce|a quoi sert|explique|ou (est|sont|je|trouver|puis))\b/);
        if (question && found) {
            this.pending = found.route;
            const def = this.routes[found.route];
            return this._result(input, "INFO", { slots: { route: found.route }, reply: `${def.help} Je t'ouvre ${def.label} ? (oui / non)` });
        }

        // Navigation : un verbe d'action, ou juste le nom de la section
        if (found) {
            const matched = new Set(found.match.split(" "));
            const rest = tokens.filter(t => !matched.has(t) && !PEXAL_FILLERS.has(t));
            if (rest.some(t => PEXAL_NAV_VERBS.has(t)) || rest.length <= 1) return this._navigate(input, found.route);
        }

        if (best.intent && best.score >= this.threshold) {
            if (best.intent === "NAVIGUER") {
                if (found) return this._navigate(input, found.route, best);
                return this._result(input, "PRECISER", best);
            }
            if (best.intent === "ENCORE") {
                const last = useMemory && this.memory.slots["NAVIGUER.route"];
                return last ? this._navigate(input, last) : this._result(input, "PRECISER", best);
            }
            const slots = best.intent === "DEFILER" ? { sens: has(/\b(haut|debut|remonte|monte|top)\b/) ? "haut" : "bas" } : {};
            return this._result(input, best.intent, { ...best, slots });
        }

        // Section citée dans une phrase floue : on propose au lieu de deviner
        if (found) {
            this.pending = found.route;
            return this._result(input, "PROPOSITION", { slots: { route: found.route }, reply: `Tu parles de ${this.label(found.route)} ? Je t'y emmène ? (oui / non)` });
        }

        return this._result(input, null, { score: best.score, reply: this._pickFallback(), matchedExample: best.matchedExample });
    }

    learnExample(intentName, example) {
        const clean = String(example || "").trim();
        const intent = this.intents.find(i => i.name === intentName);
        if (!clean || !intent) return false;
        intent.examples = intent.examples || [];
        if (intent.examples.includes(clean)) return false;

        intent.examples.push(clean);
        this._train();
        this._saveState([...(this._readStorage().learnedExamples || []), { intent: intentName, example: clean }]);
        return true;
    }

    exportDataset() {
        return JSON.stringify({
            threshold: this.threshold,
            fallbackResponses: this.fallbackResponses,
            routes: this.routes,
            intents: this.intents
        }, null, 2);
    }
}

// ===================== DONNÉES DU COMPTE ET DU CATALOGUE =====================
const PEXAL_API = "https://api.worker.mm-cp.uk";
const PEXAL_URLS = {
    editeur: id => `/portail/edition.html?sortie=${encodeURIComponent(id)}`,
    sortie: id => `/portail/sortie.html?id=${encodeURIComponent(id)}`,
    artiste: id => `/portail/artiste.html?id=${encodeURIComponent(id)}`,
    link: (type, id) => `https://link.morgannmusic.uk/${type}?id=${encodeURIComponent(id)}`,
    play: (type, id) => `https://play.morgannmusic.uk/${type}?id=${encodeURIComponent(id)}`,
    lyrics: (artist, title) => `https://lyrics.morgannmusic.uk/${pexalSlug(artist)}/${pexalSlug(title)}`
};

const pexalPlain = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const pexalSlug = s => pexalPlain(s).replace(/ /g, "-");
const pexalDate = v => (v && !isNaN(new Date(v)) ? new Date(v).toLocaleDateString("fr-FR") : "date inconnue");
const pexalEuro = n => `${(Math.round(n * 100) / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2 })} €`;

const pexalWeatherLabel = code => {
    const c = Number(code);
    if (c === 0) return "ciel dégagé";
    if (c === 1 || c === 2) return "quelques nuages";
    if (c === 3) return "ciel couvert";
    if (c === 45 || c === 48) return "brouillard";
    if (c >= 51 && c <= 57) return "bruine";
    if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return "pluie";
    if ((c >= 71 && c <= 77) || c === 85 || c === 86) return "neige";
    if (c >= 95 && c <= 99) return "orage";
    return "conditions variables";
};

const PEXAL_PUBLISHED = ["direct", "livree", "en ligne", "online", "publie"];
const PEXAL_EDITABLE = ["livree", "direct", "brouillon"];
const PEXAL_RELEASE_TARGETS = [
    { target: "page", label: "Détail de la sortie" },
    { target: "editeur", label: "Éditeur" },
    { target: "link", label: "Link" },
    { target: "play", label: "Play" },
    { target: "lyrics", label: "Lyrics" }
];
const PEXAL_SORTIE_PAGE_LINK_FIELDS = new Set([
    "releaseUrl", "spotifyUrl", "appleUrl", "deezerUrl", "amazonUrl", "youtubeMusicUrl",
    "tidalUrl", "qobuzUrl", "soundcloudUrl", "tiktokUrl", "instagramUrl", "shazamUrl",
    "bandcampUrl", "beatportUrl", "traxsourceUrl", "napsterUrl", "pandoraUrl",
    "tencentUrl", "neteaseUrl", "boomplayUrl", "anghamiUrl", "vkUrl", "yandexUrl"
]);
const PEXAL_SORTIE_PAGE_FIELDS = new Set([
    ...PEXAL_SORTIE_PAGE_LINK_FIELDS,
    "lyrics", "showOnMmcpCatalog", "premiereSlug", "premierePassword",
    "premiereStartDate", "premiereEndDate", "premiereIsActive"
]);

// Mots de commande retirés pour isoler le nom recherché
const PEXAL_NOISE = new Set(("ouvre ouvrir ouvres affiche afficher montre montrer va aller voir lance emmene amene moi donne copie " +
    "stp svp s il te plait peux tu je veux voudrais editeur edition editer modifier modifie sortie titre single album ep morceau " +
    "artiste page lien de du des la le les l d un une ma mon mes sur dans pour a au quel quelle est statut status etat date " +
    "upc code plateformes pistes tracklist paroles derniere dernier motif refus refusee pourquoi quand sort c quoi son sa ses " +
    "leur leurs lui elle celui celle cette cet").split(" "));

class PexalData {
    constructor(engine) {
        this.engine = engine;
        this.cache = new Map();
        this.choices = null;
        this.context = { sortie: null, artiste: null };
    }

    _remember(kind, item) {
        if (!item) return;
        if (kind === "sortie") this.context.sortie = item;
        if (kind === "artiste") this.context.artiste = item;
        try {
            sessionStorage.setItem("pexal_ctx_v1", JSON.stringify(this.context));
        } catch { }
    }

    _hasPronoun(t) {
        return /\b(son|sa|ses|leur|leurs|lui|elle|celui ci|celle ci|cette sortie|cet artiste|ce titre|ce morceau)\b/.test(t);
    }

    // ---------- Session Firebase ----------
    _decode(token) {
        try {
            return JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
        } catch {
            return null;
        }
    }

    _valid(token) {
        const p = token && this._decode(token);
        return Boolean(p && p.exp * 1000 > Date.now() + 5000);
    }

    async _token() {
        for (const get of [
            () => window.PexalAuth?.getToken?.(),
            () => (window.auth || window.firebaseAuth)?.currentUser?.getIdToken?.(),
            () => window.firebase?.auth?.().currentUser?.getIdToken()
        ]) {
            try {
                const token = await get();
                if (this._valid(token)) return token;
            } catch { /* méthode absente */ }
        }
        // Repli : session enregistrée par le SDK Firebase dans le navigateur
        return new Promise(resolve => {
            try {
                const open = indexedDB.open("firebaseLocalStorageDb");
                open.onerror = () => resolve(null);
                open.onsuccess = () => {
                    const db = open.result;
                    if (!db.objectStoreNames.contains("firebaseLocalStorage")) { db.close(); return resolve(null); }
                    const req = db.transaction("firebaseLocalStorage").objectStore("firebaseLocalStorage").getAll();
                    req.onerror = () => { db.close(); resolve(null); };
                    req.onsuccess = () => {
                        db.close();
                        const tokens = req.result.map(r => r?.value?.stsTokenManager?.accessToken);
                        resolve(tokens.find(t => this._valid(t)) || null);
                    };
                };
            } catch {
                resolve(null);
            }
        });
    }

    async _fetch(path, { auth = true, method = "GET", body = null } = {}) {
        const headers = body === null ? {} : { "Content-Type": "application/json" };
        let uid = "public";
        if (auth) {
            const token = await this._token();
            if (!token) throw new Error("AUTH");
            headers.Authorization = `Bearer ${token}`;
            uid = this._decode(token).sub;
            path = path.replace("{uid}", encodeURIComponent(uid));
        }
        const key = `${uid}:${path}`;
        const hit = this.cache.get(key);
        if (method === "GET" && hit && Date.now() - hit.at < 20000) return hit.data;

        const res = await fetch(PEXAL_API + path, {
            method,
            headers,
            ...(body === null ? {} : { body: JSON.stringify(body) })
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.code === "totp_required" ? "TOTP" : res.status === 401 ? "AUTH" : "API");
        if (method === "GET") this.cache.set(key, { at: Date.now(), data });
        else this.cache.clear();
        return data;
    }

    _list(data, key) {
        return Array.isArray(data) ? data : data?.[key] || [];
    }

    async myReleases() { return this._list(await this._fetch("/api/users/{uid}/releases"), "releases"); }
    async myArtists() { return this._list(await this._fetch("/api/users/{uid}/artists"), "artists"); }
    async publicReleases() { return this._list(await this._fetch("/api/releases", { auth: false }), "releases"); }
    async publicArtists() { return this._list(await this._fetch("/api/artists", { auth: false }), "artists"); }
    async notifications() { return this._list(await this._fetch("/api/users/{uid}/notifications"), "notifications"); }

    // ---------- Recherche par nom ----------
    _query(text) {
        return pexalPlain(text).split(" ").filter(w => w && !PEXAL_NOISE.has(w)).join(" ");
    }

    _search(items, field, text) {
        const full = ` ${pexalPlain(text)} `;
        const query = this._query(text);
        const scored = [];
        for (const item of items) {
            const name = pexalPlain(item[field]);
            if (!name) continue;
            let score = 0;
            if (query === name) score = 1000;
            else if (full.includes(` ${name} `) && (name.length > 2 && !PEXAL_NOISE.has(name))) score = 500 + name.length;
            else if (query.length >= 3 && ` ${name} `.includes(` ${query} `)) score = 300;
            else if (query.length >= 4 && this.engine._distance(query, name) <= (query.length >= 8 ? 2 : 1)) score = 200;
            if (score) scored.push({ item, score });
        }
        const top = Math.max(0, ...scored.map(s => s.score));
        return scored.filter(s => s.score === top).map(s => s.item);
    }

    // Mes données d'abord, puis le catalogue public
    async _findEntity(kind, text, ownOnly) {
        const isRelease = kind === "sortie";
        const field = isRelease ? "title" : "name";
        let own = [];
        try {
            own = isRelease ? await this.myReleases() : await this.myArtists();
        } catch (e) {
            if (ownOnly) throw e;
        }
        if (isRelease && /\b(derniere|dernier)\b/.test(pexalPlain(text)) && !this._query(text)) return own.slice(0, 1);
        const mine = this._search(own, field, text);
        if (mine.length || ownOnly) return mine;
        return this._search(isRelease ? await this.publicReleases() : await this.publicArtists(), field, text);
    }

    // ---------- Ouverture ----------
    _openResult(kind, item, target) {
        this._remember(kind, item);
        const name = kind === "sortie" ? item.title : item.name;
        const status = pexalPlain(item.status);
        const refuse = reply => ({ reply });

        if (target === "editeur") {
            if (!PEXAL_EDITABLE.includes(status)) {
                return refuse(`L'éditeur n'est disponible que pour les sorties Livrées, Directes ou en Brouillon. « ${name} » est au statut : ${item.status}.`);
            }
            return { url: PEXAL_URLS.editeur(item.id), reply: `J'ouvre l'éditeur de « ${name} ».` };
        }
        if (target === "page") {
            const url = kind === "sortie" ? PEXAL_URLS.sortie(item.id) : PEXAL_URLS.artiste(item.id);
            return { url, reply: `J'ouvre « ${name} ».` };
        }
        if (kind === "sortie" && !PEXAL_PUBLISHED.includes(status)) {
            return refuse(`« ${name} » n'est pas disponible sur ${target} : il faut le statut Direct ou Livrée (actuel : ${item.status}).`);
        }
        if (target === "lyrics") {
            if (kind !== "sortie") return refuse("Morgann Music Lyrics concerne uniquement les sorties.");
            if (!this._hasLyrics(item)) return refuse(`« ${name} » n'a aucune parole pour le moment.`);
            return { url: PEXAL_URLS.lyrics(item.artistName, item.title), reply: `J'ouvre les paroles de « ${name} ».` };
        }
        return { url: PEXAL_URLS[target](kind, item.id), reply: `J'ouvre « ${name} » sur Morgann Music ${target === "play" ? "Play" : "Link"}.` };
    }

    _hasLyrics(release) {
        const filled = v => (Array.isArray(v) ? v.length > 0 : typeof v === "string" && v.trim().length > 0);
        const keys = ["lyrics", "paroles", "lyricsText", "syncedLyrics", "lyricsUrl", "lrc", "lrcUrl", "lyricsFile", "lyricsFileUrl"];
        return [release, ...(release.tracks || [])].some(o => keys.some(k => filled(o?.[k]))) || filled(release.premiereLyricsText);
    }

    _askRelease(matches, target) {
        this.choices = matches.slice(0, 5).map(item => ({ kind: "sortie", item, target }));
        return {
            reply: "Quelle sortie veux-tu choisir ?",
            clarification: {
                step: "release",
                title: "Quelle sortie ?",
                options: this.choices.map(({ item }, i) => ({
                    value: String(i + 1),
                    label: `${item.title || "Sans titre"}${item.artistName ? ` – ${item.artistName}` : ""}${item.status ? ` (${item.status})` : ""}`
                }))
            }
        };
    }

    _askTarget(choice) {
        this._remember(choice.kind, choice.item);
        this.choices = PEXAL_RELEASE_TARGETS.map(({ target }) => ({
            kind: choice.kind,
            item: choice.item,
            target
        }));
        return {
            reply: "Où veux-tu aller pour cette sortie ?",
            clarification: {
                step: "target",
                title: "Où veux-tu aller ?",
                options: PEXAL_RELEASE_TARGETS.map(({ label }, i) => ({ value: String(i + 1), label }))
            }
        };
    }

    async _open(kind, text, target, ownOnly) {
        if (kind === "sortie" && !this._query(text) && !/\b(derniere|dernier)\b/.test(pexalPlain(text))) {
            const own = await this.myReleases();
            if (!own.length) return { reply: "Tu n'as encore aucune sortie." };
            return this._askRelease(own, target);
        }

        const matches = await this._findEntity(kind, text, ownOnly);
        if (!matches.length) {
            const what = kind === "sortie" ? "de sortie" : "d'artiste";
            const q = this._query(text);
            return { reply: q ? `Je ne trouve pas ${what} « ${q} »${ownOnly ? " sur ton compte" : ""}.` : `Précise le nom : je cherche quel ${kind === "sortie" ? "titre" : "artiste"} ?` };
        }
        if (kind === "sortie" && (matches.length > 1 || !target)) return this._askRelease(matches, target);
        if (matches.length > 1) {
            this.choices = matches.slice(0, 5).map(item => ({ kind, item, target }));
            const lines = this.choices.map(({ item }, i) => `${i + 1}. ${item.title || item.name}${item.artistName ? ` – ${item.artistName}` : ""}${item.status ? ` (${item.status})` : ""}`);
            return { reply: `Plusieurs résultats, réponds avec le numéro :\n${lines.join("\n")}` };
        }
        return this._openResult(kind, matches[0], target);
    }

    // ---------- Lectures ----------
    async _releaseInfo(text, what) {
        const own = await this.myReleases();
        if (!own.length) return "Tu n'as encore aucune sortie.";
        let found = this._search(own, "title", text);
        // Suivi de conversation : si l'utilisateur dit "c'est quoi son statut ?"
        if (!found.length && this._hasPronoun(pexalPlain(text)) && this.context.sortie) {
            const ctxMatch = own.find(r => String(r.id) === String(this.context.sortie.id));
            found = [ctxMatch || this.context.sortie];
        }
        if (!found.length && /\b(derniere|dernier)\b/.test(pexalPlain(text))) found = [own[0]];
        if (!found.length) {
            if (this._query(text)) return `Je ne trouve pas de sortie « ${this._query(text)} » sur ton compte.`;
            return "Tes dernières sorties :\n" + own.slice(0, 5).map(r => `• ${r.title} : ${r.status}`).join("\n");
        }
        if (found[0]) this._remember("sortie", found[0]);
        return found.slice(0, 3).map(r => {
            const t = `« ${r.title} »`;
            if (what === "date") return `${t} : date de sortie ${pexalDate(r.releaseDate)}.`;
            if (what === "upc") return r.upc ? `UPC de ${t} : ${r.upc}` : `${t} n'a pas encore d'UPC.`;
            if (what === "refus") return r.rejectedReason ? `Motif pour ${t} : ${r.rejectedReason}` : `Aucun motif de refus enregistré pour ${t} (statut : ${r.status}).`;
            if (what === "pistes") return `${t} : ${(r.tracks || []).map((p, i) => `${i + 1}. ${p.title || p.name || "Sans titre"}`).join(", ") || "aucune piste"}.`;
            if (what === "plateformes") {
                const list = (r.selectedPlatforms?.length ? r.selectedPlatforms : r.platforms || []).map(p => p?.name || p);
                return `${t} : ${list.join(", ") || "aucune plateforme enregistrée"}.`;
            }
            return `${t} : ${r.status} (date de sortie : ${pexalDate(r.releaseDate)}).`;
        }).join("\n");
    }

    async _read(t) {
        if (/\bnotif/.test(t)) {
            if (/\b(marque|marquer|tout lu)\b/.test(t)) {
                await this._fetch("/api/users/{uid}/notifications/read-all", { method: "POST" });
                return "Toutes tes notifications sont marquées comme lues.";
            }
            const all = await this.notifications();
            const unread = all.filter(n => !n.isRead);
            if (!all.length) return "Tu n'as aucune notification.";
            const shown = (unread.length ? unread : all).slice(0, 5);
            const head = unread.length ? `${unread.length} notification(s) non lue(s) :` : "Rien de nouveau. Les dernières :";
            return `${head}\n${shown.map(n => `• ${pexalDate(n.createdAt)} – ${n.title} : ${n.message}`).join("\n")}`;
        }
        if (/\b(ticket|tickets)\b|\bdemande de support\b/.test(t)) {
            const token = await this._token();
            if (!token) throw new Error("AUTH");
            const me = this._decode(token).sub;
            // Un admin reçoit tous les tickets : on garde seulement les siens
            const mine = this._list(await this._fetch("/api/support/tickets"), "tickets").filter(k => k.uid === me);
            if (!mine.length) return "Tu n'as aucun ticket de support.";
            return mine.slice(0, 3).map(k => {
                const last = k.messages?.[k.messages.length - 1];
                const body = last?.message || last?.text || last?.content;
                return `• Ticket #${k.id} (${k.section || "général"}) : ${k.status}${body ? ` – dernier message : ${String(body).slice(0, 200)}` : ""}`;
            }).join("\n");
        }
        if (/\b(solde|combien.*(argent|gagne|revenus|sous)|mes revenus actuels)\b/.test(t)) {
            const gains = this._list(await this._fetch("/api/users/{uid}/finances"), "finances");
            const outs = this._list(await this._fetch("/api/users/{uid}/payouts"), "payouts");
            const sum = list => list.reduce((s, x) => s + (Number(x.amount) || 0), 0);
            return `Ton solde disponible : ${pexalEuro(sum(gains) - sum(outs.filter(o => o.status !== "refusé")))}.`;
        }
        if (/\b(statut|etat|ou en est|ou en sont)\b.*\b(retrait|retraits|virement|paiement)\b|\b(mes derniers retraits|historique des retraits)\b/.test(t)) {
            const outs = this._list(await this._fetch("/api/users/{uid}/payouts"), "payouts");
            if (!outs.length) return "Tu n'as encore fait aucun retrait.";
            return outs.slice(0, 3).map(o => `• ${pexalEuro(Number(o.amount) || 0)} le ${pexalDate(o.created_at)} : ${o.status}`).join("\n");
        }
        if (/\b(combien|liste|lis|quels sont|quelles sont)\b.*\b(sorties|brouillons|titres)\b|\bmes brouillons\b/.test(t)) {
            let own = await this.myReleases();
            const filter = /brouillon/.test(t) ? "brouillon" : /\blivree/.test(t) ? "livree" : /\bdirect/.test(t) ? "direct" : /attente/.test(t) ? "en attente" : null;
            if (filter) own = own.filter(r => pexalPlain(r.status) === filter);
            if (!own.length) return "Aucune sortie dans cette catégorie.";
            return `${own.length} sortie(s) :\n${own.slice(0, 10).map(r => `• ${r.title} (${r.status})`).join("\n")}`;
        }
        if (/\b(combien|liste|lis|quels sont)\b.*\bartistes\b/.test(t)) {
            const list = await this.myArtists();
            return list.length ? `${list.length} artiste(s) : ${list.map(a => a.name).join(", ")}.` : "Aucun artiste sur ton compte.";
        }
        const what = /\bupc\b/.test(t) ? "upc"
            : /\b(motif|pourquoi.*refus)/.test(t) ? "refus"
                : /\b(pistes|tracklist)\b/.test(t) ? "pistes"
                    : /\bplateformes\b.*\b(sortie|de|mon|ma)\b/.test(t) ? "plateformes"
                        : /\b(date de (ma |la )?sortie|date de|quand sort)\b/.test(t) ? "date"
                            : /\b(statut|status|etat|ou en est)\b/.test(t) ? "statut" : null;
        return what ? this._releaseInfo(t, what) : null;
    }

    // ---------- Point d'entrée : renvoie null si la demande ne concerne pas les données ----------
    async handle(input) {
        const t = pexalPlain(input);
        const pick = this.choices && /^[1-5]$/.test(t) ? this.choices[Number(t) - 1] : null;
        this.choices = null;
        if (pick) {
            if (pick.kind === "sortie" && !pick.target) return { intent: "PRECISER", ...this._askTarget(pick) };
            return { intent: "OUVRIR", ...this._openResult(pick.kind, pick.item, pick.target) };
        }

        // Problèmes et négations restent gérés par le moteur
        if (/\b(bug|erreur|marche pas|fonctionne pas|arrive pas|impossible|n ouvre pas|ouvre pas|lis pas)\b/.test(t)) return null;

        const vagueRelease = /\bune sortie\b/.test(t);
        const isOpen = /\b(ouvre|ouvrir|affiche|montre|va|lance|emmene|amene|voir|editer|edite|modifie|modifier|donne)\b/.test(t) || vagueRelease;
        const platform = t.match(/\b(?:sur|dans) (?:morgann music |mm )?(play|link|lyrics)\b|\bmorgann music (play|link|lyrics)\b/);
        const lyrics = /\bparoles\b/.test(t) && isOpen;
        const editor = /\bediteur\b|\b(editer|edite|modifie|modifier)\b.*\b(sortie|titre|album|single)\b/.test(t);
        const target = editor ? "editeur" : platform ? (platform[1] || platform[2]) : lyrics ? "lyrics" : null;
        const artistWord = /\bartiste\b/.test(t);
        const releaseWord = /\b(sortie|single|album|titre|morceau|ep)\b/.test(t);
        const rest = platform ? t.replace(platform[0], " ") : t;

        if (target && (isOpen || platform)) {
            const kind = artistWord ? "artiste" : "sortie";
            // Suivi de conversation : "Ouvre son éditeur" ou "sur Play"
            if (!this._query(rest) && this._hasPronoun(t)) {
                const ctxItem = kind === "artiste" ? this.context.artiste : (this.context.sortie || this.context.artiste);
                const ctxKind = kind === "artiste" ? "artiste" : (this.context.sortie ? "sortie" : "artiste");
                if (ctxItem) return { intent: "OUVRIR", ...this._openResult(ctxKind, ctxItem, target) };
            }
            if (kind === "artiste" && !this._query(rest) && !/\b(derniere|dernier)\b/.test(rest)) {
                return { intent: "OUVRIR", reply: "De quelle sortie ou de quel artiste parles-tu ?" };
            }
            let res = await this._open(kind, rest, target, target === "editeur");
            // "Ouvre <nom> sur Play" sans préciser "artiste"
            if (!res.url && !artistWord && !releaseWord && target !== "editeur" && !this.choices &&
                (await this._findEntity("sortie", rest, false)).length === 0) {
                res = await this._open("artiste", rest, target, false);
            }
            return { intent: "OUVRIR", ...res };
        }

        if (!isOpen || /\bnotif|\bticket/.test(t)) {
            const reply = await this._read(t);
            if (reply) return { intent: "LIRE", reply };
        }

        if (!isOpen) return null;

        // "ouvre ma sortie X" / "ouvre l artiste X"
        if (releaseWord || artistWord) {
            const kind = artistWord ? "artiste" : "sortie";
            const own = /\b(ma|mon)\b/.test(t);
            return { intent: "OUVRIR", ...(await this._open(kind, t, vagueRelease && kind === "sortie" ? null : "page", own)) };
        }

        // "ouvre X" : les sections du portail passent avant les noms
        const query = this._query(t);
        if (!query || this.engine._findRoute(this.engine.normalize(input)) || /\b(menu|chat|discussion|tiroir)\b/.test(t)) return null;
        for (const kind of ["sortie", "artiste"]) {
            if ((await this._findEntity(kind, t, false)).length) return { intent: "OUVRIR", ...(await this._open(kind, t, "page", false)) };
        }
        return null;
    }
}

class PexalPortalBridge {
    constructor(engine) {
        this.engine = engine;
        this.data = new PexalData(engine);
        this.screenTargets = [];
        this.pendingAction = null;
        this.pendingInput = null;
        this.lastCopyText = null;
    }

    _localResult(input, intent, reply, error = false) {
        return { status: error ? "ERROR" : "OK", intent, slots: {}, input, confidence: 1, reply, executed: !error };
    }

    _isEditorOpen() {
        return typeof location !== "undefined" && /\/portail\/edition\.html\/?$/i.test(location.pathname || "");
    }

    _isReleaseDetailsPage() {
        return typeof location !== "undefined" && /\/portail\/sortie\.html\/?$/i.test(location.pathname || "");
    }

    _isDisabled(el) {
        return Boolean(el?.disabled || el?.getAttribute?.("aria-disabled") === "true" || el?.dataset?.disabled === "true");
    }

    _isVisible(el) {
        if (!el || el.closest?.("#pexal-chat-widget, #pexal-lab-dropdown, [hidden], [aria-hidden='true']")) return false;
        const rect = el.getBoundingClientRect?.();
        if (rect && (rect.width === 0 || rect.height === 0)) return false;
        const style = typeof getComputedStyle === "function" ? getComputedStyle(el) : null;
        return style?.display !== "none" && style?.visibility !== "hidden";
    }

    _label(el) {
        const field = /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || "");
        const associated = el.id && typeof document !== "undefined"
            ? [...document.querySelectorAll("label")].find(label => label.htmlFor === el.id)?.textContent
            : "";
        const clean = value => String(value || "").replace(/\s+/g, " ").trim();
        const text = !field ? clean(el.innerText) || clean(el.textContent) : "";
        const imageAlt = !field ? clean(el.querySelector?.("img[alt]")?.getAttribute("alt")) : "";
        const raw = clean(el.getAttribute?.("aria-label")) || clean(associated) || text || imageAlt ||
            clean(el.getAttribute?.("title")) || clean(el.getAttribute?.("alt")) || clean(el.getAttribute?.("placeholder")) ||
            (!field ? clean(el.value) : "") || clean(el.id) || el.tagName || "élément";
        return clean(raw).slice(0, 100) || "élément";
    }

    _clickableElements() {
        if (typeof document === "undefined") return [];
        return [...document.querySelectorAll("button, a[href], [role='button'], [data-dropdown], [data-pexal-open]")]
            .filter(el => this._isVisible(el) && !this._isDisabled(el));
    }

    _matchTargets(query) {
        const raw = pexalPlain(query);
        const navbarRequest = /\b(navbar|navigation|sidebar|menu)\b/.test(raw);
        const q = raw
            .replace(/\b(bouton|lien|element|truc|chose|le|la|les|un|une|sur|du|de|des|navbar|navigation|sidebar|menu)\b/g, " ")
            .replace(/\s+/g, " ").trim();
        let current = this._clickableElements();
        if (navbarRequest) {
            current = current.filter(el => el.closest?.("#navbar, #navbar-container, #navbar-injector, .navbar, .responsive-nav, #sidebar-container, .more-menu"));
        }
        const targets = current.length ? current : (navbarRequest ? [] : this.screenTargets.filter(el => this._isVisible(el)));
        if (!q) return targets;
        const ordinals = ["premier", "deuxieme", "troisieme", "quatrieme", "cinquieme"];
        const ordinal = ordinals.findIndex(word => new RegExp(`\\b${word}\\b`).test(q));
        if (ordinal >= 0) return targets[ordinal] ? [targets[ordinal]] : [];
        const exact = targets.filter(el => pexalPlain(this._label(el)) === q);
        if (exact.length) return exact;
        return targets.filter(el => pexalPlain(this._label(el)).includes(q));
    }

    _confirmation(input, reply) {
        return {
            ...this._localResult(input, "CONFIRMATION", reply),
            executed: false,
            actions: [
                { label: "Confirmer", command: "confirme l action" },
                { label: "Annuler", command: "annule" }
            ]
        };
    }

    async _screenResult(input) {
        if (typeof document === "undefined") return this._localResult(input, "ECRAN", "Je ne peux pas lire cet écran ici.", true);
        const read = () => {
            const root = document.body || document.querySelector(".main-content");
            if (!root || typeof root.querySelectorAll !== "function") return null;
            const clickable = this._clickableElements();
            const elements = [...root.querySelectorAll("button, a[href], [role='button'], input, textarea, select, h1, h2, h3, h4, p, li, img[alt]")]
                .filter(el => this._isVisible(el))
                .slice(0, 24)
                .map(el => ({
                    label: this._label(el),
                    type: el.tagName?.toLowerCase() || "element",
                    targetIndex: clickable.indexOf(el) >= 0 ? clickable.indexOf(el) + 1 : null
                }));
            return { clickable, elements };
        };
        let snapshot = read();
        for (let attempt = 0; attempt < 3 && (!snapshot || snapshot.elements.length === 0); attempt++) {
            await new Promise(resolve => setTimeout(resolve, 200));
            snapshot = read();
        }
        if (!snapshot) return this._localResult(input, "ECRAN", "Je ne vois pas de contenu sur cette page.", true);
        const { clickable, elements } = snapshot;
        this.screenTargets = clickable;
        const title = document.title || (typeof location !== "undefined" ? location.pathname : "") || "cette page";
        const lines = elements.slice(0, 12).map(el => el.label);
        const reply = `Je vois ${title}. ${lines.length ? lines.join(" | ") : "Je ne vois pas d'éléments visibles pour le moment."}`;
        const actions = clickable.slice(0, 6).map((el, i) => ({
            label: `Cliquer : ${this._label(el)}`,
            command: `clic ${i + 1}`
        }));
        return { ...this._localResult(input, "ECRAN", reply), screen: { title, elements }, actions };
    }

    async _clickResult(input, t) {
        const match = t.match(/\b(clic|clicque|clique|appuie|appuye|presse)\b(.*)$/);
        const query = match?.[2]?.trim() || "";
        const number = query.match(/^\s*(\d+)/);
        const findTargets = () => {
            if (!number) return this._matchTargets(query);
            const current = this._clickableElements();
            const saved = this.screenTargets.filter(el => this._isVisible(el) && !this._isDisabled(el));
            const list = saved.length && saved.length === this.screenTargets.length ? saved : current;
            const target = list[Number(number[1]) - 1];
            return target && this._isVisible(target) && !this._isDisabled(target) ? [target] : [];
        };
        let targets = findTargets();
        for (let attempt = 0; attempt < 3 && !targets.length; attempt++) {
            await new Promise(resolve => setTimeout(resolve, 200));
            targets = findTargets();
        }
        if (!targets.length) {
            return this._localResult(input, "CLIC", "Je ne vois pas ce bouton. Demande-moi de décrire l'écran pour le retrouver.", true);
        }
        if (targets.length > 1) {
            this.screenTargets = targets;
            return {
                ...this._localResult(input, "CLIC", "Plusieurs éléments correspondent. Lequel veux-tu cliquer ?"),
                clarification: {
                    step: "click",
                    title: "Quel élément ?",
                    options: targets.map((el, i) => ({ value: `clic ${i + 1}`, label: this._label(el) }))
                }
            };
        }
        const target = targets[0];
        const label = this._label(target);
        if (this._isDisabled(target)) return this._localResult(input, "CLIC", `Le bouton « ${label} » est désactivé.`, true);
        if (/\b(supprimer|suppression|retirer|retrait|publier|envoyer|envoie|valider|confirmer|enregistrer|modifier|payer|acheter)\b/.test(pexalPlain(label))) {
            this.pendingAction = { kind: "click", target, label };
            return this._confirmation(input, `Veux-tu cliquer sur « ${label} » ? Cette action peut être sensible.`);
        }
        if (typeof target.click !== "function") return this._localResult(input, "CLIC", "Je ne peux pas cliquer sur cet élément.", true);
        target.click();
        return this._localResult(input, "CLIC", `J'ai cliqué sur « ${label} ».`);
    }

    _isSensitiveElement(el) {
        const type = String(el?.type || "").toLowerCase();
        const id = pexalPlain(el?.id);
        return type === "password" || /password|token|secret|cvv|card|iban/.test(id) || el?.dataset?.sensitive === "true";
    }

    async _writeClipboard(text) {
        if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
            return;
        }
        if (typeof document === "undefined") throw new Error("Presse-papiers indisponible");
        const area = document.createElement("textarea");
        area.value = text;
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        const copied = document.execCommand?.("copy");
        area.remove();
        if (!copied) throw new Error("Copie refusée par le navigateur");
    }

    async _copyText(input, text, label = "texte") {
        const value = String(text || "").trim();
        if (!value) return this._localResult(input, "COPIER", "Il n'y a rien à copier.", true);
        try {
            await this._writeClipboard(value);
            this.lastCopyText = value;
            return { ...this._localResult(input, "COPIER", `J'ai copié ${label}.`), copyText: value };
        } catch {
            return { ...this._localResult(input, "COPIER", "Le presse-papiers est bloqué. Utilise le bouton Copier pour le faire manuellement.", true), copyText: value };
        }
    }

    async _copyCommand(input, t) {
        const raw = input.match(/\b(?:copie|copier|copie moi)\b\s*:?\s*(.+)$/i);
        const value = raw?.[1]?.trim() || "";
        const url = input.match(/https?:\/\/[^\s]+/i)?.[0];
        if (url) return this._copyText(input, url, "lien");
        const generic = !value || /^(le|la|les|ce|cette|ca|ceci|truc|chose|lien|texte)$/i.test(value);
        if (generic && this.lastCopyText) return this._copyText(input, this.lastCopyText, "dernier texte");
        const targets = value ? this._matchTargets(value) : [];
        if (targets.length === 1) {
            const el = targets[0];
            if (this._isSensitiveElement(el)) return this._localResult(input, "COPIER", "Je ne copie pas ce champ sensible.", true);
            const text = el.href || el.value || el.innerText || el.textContent;
            return this._copyText(input, text, this._label(el));
        }
        if (targets.length > 1) return this._localResult(input, "COPIER", "Plusieurs éléments correspondent. Précise le lien ou le texte exact.", true);
        if (value) return this._copyText(input, value, "texte");
        this.pendingInput = { kind: "copy" };
        return { ...this._localResult(input, "COPIER", "Que veux-tu copier ?"), executed: false };
    }

    async _mediaResult(input, t) {
        if (typeof document === "undefined") return this._localResult(input, "MEDIA", "Je ne peux pas contrôler de média ici.", true);
        const media = [...document.querySelectorAll("audio, video")].find(el => this._isVisible(el));
        if (!media) return this._localResult(input, "MEDIA", "Je ne vois aucun audio ou vidéo sur cette page.", true);
        try {
            if (/\b(pause|mets en pause|arrete|stop)\b/.test(t)) media.pause();
            else if (/\b(muet|muette|coupe le son)\b/.test(t)) media.muted = true;
            else if (/\b(plein ecran|ecran complet)\b/.test(t)) {
                if (typeof media.requestFullscreen === "function") await media.requestFullscreen();
                else if (typeof document.documentElement.requestFullscreen === "function") await document.documentElement.requestFullscreen();
            } else {
                const volume = t.match(/\bvolume\s*(\d{1,3})\b/);
                if (volume) media.volume = Math.max(0, Math.min(100, Number(volume[1]))) / 100;
                else if (typeof media.play === "function") await media.play();
            }
            return this._localResult(input, "MEDIA", "Le média est à jour.");
        } catch {
            return this._localResult(input, "MEDIA", "Le navigateur a refusé cette action sur le média.", true);
        }
    }

    async _accountInfoResult(input, t) {
        if (/\b(email|mail)\b/.test(t)) return null;
        const field = /\biban\b/.test(t) ? "iban"
            : /\bcode postal\b/.test(t) ? "postalCode"
                : /\bville\b/.test(t) ? "city"
                    : /\badresse\b/.test(t) ? "address" : null;
        if (!field || !/\b(quel|quelle|donne|montre|affiche|lis|communique|connais)\b/.test(t)) return null;
        const profile = await this.data._fetch("/api/users/{uid}");
        const value = profile?.[field];
        const labels = { iban: "IBAN", postalCode: "code postal", city: "ville", address: "adresse" };
        if (value === undefined || value === null || value === "") {
            return this._localResult(input, "COMPTE", `Ton ${labels[field]} n'est pas renseigné.`);
        }
        if (field === "iban" && !/\b(complet|en clair|affiche|montre)\b/.test(t)) {
            const compact = String(value).replace(/\s/g, "");
            const masked = compact.length > 8 ? `${compact.slice(0, 4)} •••• •••• ${compact.slice(-4)}` : "••••";
            return {
                ...this._localResult(input, "COMPTE", `Ton IBAN masqué : ${masked}.`),
                actions: [{ label: "Afficher en clair", command: "affiche mon iban complet" }]
            };
        }
        return {
            ...this._localResult(input, "COMPTE", `Ton ${labels[field]} : ${value}.`),
            copyText: String(value)
        };
    }

    _profileField(t) {
        if (/\b(email|mail)\b/.test(t)) return null;
        if (/\biban\b/.test(t)) return "iban";
        if (/\bcode postal\b/.test(t)) return "postalCode";
        if (/\bville\b/.test(t)) return "city";
        if (/\badresse\b/.test(t)) return "address";
        return null;
    }

    _queueProfile(input, field, value) {
        const labels = { iban: "IBAN", postalCode: "code postal", city: "ville", address: "adresse" };
        let clean = String(value || "").trim();
        if (!clean) return this._localResult(input, "COMPTE", "La nouvelle valeur ne peut pas être vide.", true);
        if (field === "iban") {
            if (/^(vide|supprime|efface|aucun)$/.test(pexalPlain(clean))) clean = "";
            else {
                const compact = clean.replace(/\s/g, "").toUpperCase();
                if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(compact)) {
                    return this._localResult(input, "COMPTE", "Cet IBAN ne semble pas valide.", true);
                }
                clean = compact;
            }
        }
        this.pendingAction = { kind: "profile", patch: { [field]: clean }, label: labels[field] };
        return this._confirmation(input, `Confirme la modification de ${labels[field]} ?`);
    }

    _profileEditResult(input, t) {
        const field = this._profileField(t);
        if (!field || !/\b(modifie|change|mets a jour|enregistre|remplace)\b/.test(t)) return null;
        const raw = input.match(/(?::|=)\s*(.+)$/);
        const marker = t.match(/\b(?:par|vers|avec|valeur|en)\s+(.+)$/);
        const value = raw?.[1]?.trim() || marker?.[1]?.trim() || "";
        if (!value) {
            this.pendingInput = { kind: "profile", field };
            const labels = { iban: "IBAN", postalCode: "code postal", city: "ville", address: "adresse" };
            return { ...this._localResult(input, "COMPTE", `Quelle nouvelle valeur pour ${labels[field]} ?`), executed: false };
        }
        return this._queueProfile(input, field, value);
    }

    _releaseField(input, t) {
        const platforms = {
            "youtube music": "youtubeMusicUrl", spotify: "spotifyUrl", apple: "appleUrl", deezer: "deezerUrl",
            amazon: "amazonUrl", tidal: "tidalUrl", qobuz: "qobuzUrl", soundcloud: "soundcloudUrl",
            tiktok: "tiktokUrl", instagram: "instagramUrl", shazam: "shazamUrl", bandcamp: "bandcampUrl",
            beatport: "beatportUrl", traxsource: "traxsourceUrl", napster: "napsterUrl", pandora: "pandoraUrl",
            tencent: "tencentUrl", netease: "neteaseUrl", boomplay: "boomplayUrl", anghami: "anghamiUrl",
            vk: "vkUrl", yandex: "yandexUrl"
        };
        for (const [name, field] of Object.entries(platforms)) if (t.includes(name)) return field;
        const url = input.match(/https?:\/\/[^\s]+/i)?.[0];
        if (url) {
            const host = url.toLowerCase();
            for (const [name, field] of Object.entries(platforms)) if (host.includes(name)) return field;
            return "releaseUrl";
        }
        const info = [
            ["premiere slug", "premiereSlug"], ["premiere mot de passe", "premierePassword"],
            ["premiere date debut", "premiereStartDate"], ["premiere date fin", "premiereEndDate"],
            ["catalogue", "showOnMmcpCatalog"], ["premiere", "premiereIsActive"],
            ["paroles", "lyrics"], ["lyrics", "lyrics"]
        ];
        for (const [name, field] of info) if (t.includes(name)) return field;
        return null;
    }

    _releaseValue(input, t, field, releaseTitle = "") {
        const url = input.match(/https?:\/\/[^\s]+/i)?.[0];
        if (field.endsWith("Url") && url) return url;
        if (field === "showOnMmcpCatalog" || field === "premiereIsActive") {
            if (/\b(desactive|inactif|non|off|0|faux)\b/.test(t)) return false;
            if (/\b(active|activee|oui|on|1|vrai)\b/.test(t)) return true;
            return "";
        }
        const titlePattern = String(releaseTitle || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const suffix = titlePattern ? new RegExp(`\\s+(?:a|à|pour|de)\\s+(?:(?:ma|mon|la|cette|une)\\s+)?(?:sortie\\s+)?${titlePattern}\\s*$`, "i") : null;
        const stripSuffix = value => {
            const clean = String(value || "").trim();
            return suffix ? clean.replace(suffix, "").trim() : clean;
        };
        const raw = input.match(/(?::|=)\s*(.+)$/);
        if (raw) return stripSuffix(raw[1]);
        const marker = t.match(/\b(?:par|avec|valeur|en)\s+(.+)$/);
        if (marker) return stripSuffix(marker[1]);
        if (field.endsWith("Url") || !releaseTitle) return "";
        return stripSuffix(input)
            .replace(/^\s*(ajoute|ajouter|mets|modifie|change|enregistre|remplace)\b/i, "")
            .replace(/\b(le|la|les|un|une|lien|label|genre|langue|upc|version|info|infos|sortie|paroles|lyrics|premiere|catalogue|a|pour|de|ma|mon|mes|cette|cet)\b/gi, " ")
            .replace(/\s+/g, " ").trim();
    }

    async _resolveRelease(t) {
        const own = await this.data.myReleases();
        const titled = own.filter(release => release.title && t.includes(pexalPlain(release.title)));
        if (titled.length === 1) return titled[0];
        if (titled.length > 1) return null;
        const currentId = typeof location !== "undefined" && /\/portail\/sortie\.html\/?$/i.test(location.pathname)
            ? new URLSearchParams(location.search).get("id") : null;
        if (currentId) {
            return own.find(release => String(release.id) === String(currentId)) ||
                await this.data._fetch(`/api/users/{uid}/releases/${encodeURIComponent(currentId)}`);
        }
        if (this.data.context.sortie && /\b(cette|ma|mon|la|une)\b/.test(t)) return this.data.context.sortie;
        return own.length === 1 ? own[0] : null;
    }

    _releaseTracks(release) {
        if (Array.isArray(release?.tracks)) return release.tracks;
        if (typeof release?.tracks === "string") {
            try {
                const parsed = JSON.parse(release.tracks);
                return Array.isArray(parsed) ? parsed : [];
            } catch { }
        }
        return [];
    }

    async _releaseEditResult(input, t) {
        const write = /\b(ajoute|ajouter|mets|modifie|change|enregistre|remplace|active|desactive)\b/.test(t);
        const releaseCommand = /\b(lien|spotify|apple|deezer|amazon|youtube|tidal|qobuz|soundcloud|tiktok|instagram|shazam|bandcamp|paroles|lyrics|catalogue|premiere|info|infos|sortie|label|genre|langue|upc|version)\b/.test(t);
        if (!write || !releaseCommand) return null;
        if (this._isEditorOpen()) {
            return this._localResult(input, "SORTIE", "Je ne modifie pas une sortie pendant que son éditeur est ouvert. Les champs de l'editeur sont interdits.", true);
        }
        if (!this._isReleaseDetailsPage()) {
            return this._localResult(input, "SORTIE", "Je peux modifier uniquement les informations de la page sortie.html. Les champs de l'editeur sont interdits.", true);
        }
        if (/\b(label|genre|langue|upc|version|titre|date de sortie|plateformes|couverture|artiste)\b/.test(t)) {
            return this._localResult(input, "SORTIE", "Ce champ appartient à l'editeur. Je ne peux pas le modifier depuis Pexal.", true);
        }
        const field = this._releaseField(input, t);
        if (!field) {
            if (/\b(info|infos)\b/.test(t)) {
                return this._localResult(input, "SORTIE", "Précise un lien, des paroles, le catalogue ou la première.", true);
            }
            return null;
        }
        if (!PEXAL_SORTIE_PAGE_FIELDS.has(field)) {
            return this._localResult(input, "SORTIE", "Ce champ n'est pas modifiable depuis la page sortie.html.", true);
        }
        const release = await this._resolveRelease(t);
        if (!release) return this._localResult(input, "SORTIE", "De quelle sortie parles-tu ? Précise son nom.", true);
        const value = this._releaseValue(input, t, field, release.title);
        if (value === "" || value === null || value === undefined) {
            return this._localResult(input, "SORTIE", "Indique la nouvelle valeur après deux-points, par exemple : lien Spotify : https://…", true);
        }
        if (field.endsWith("Url") && typeof value === "string") {
            try {
                const url = new URL(value);
                if (!["http:", "https:"].includes(url.protocol)) throw new Error("protocol");
            } catch {
                return this._localResult(input, "SORTIE", "Ce lien n'est pas une URL http ou https valide.", true);
            }
        }
        if (field === "lyrics") {
            const tracks = this._releaseTracks(release);
            const trackMatch = t.match(/\b(?:piste|track|morceau)\s*(\d+)\b/);
            const trackIndex = trackMatch ? Number(trackMatch[1]) - 1 : tracks.length === 1 ? 0 : null;
            if (trackIndex === null || !tracks[trackIndex]) {
                return this._localResult(input, "SORTIE", "Précise la piste concernée par les paroles.", true);
            }
            this.pendingAction = {
                kind: "lyrics", releaseId: release.id, trackIndex, lyrics: value,
                label: `paroles de ${tracks[trackIndex].title || `la piste ${trackIndex + 1}`}`
            };
        } else {
            this.pendingAction = {
                kind: "release", releaseId: release.id, patch: { [field]: value },
                label: `${field} de ${release.title || "la sortie"}`
            };
        }
        return this._confirmation(input, `Confirme la modification de ${field} pour « ${release.title || "cette sortie"} » ?`);
    }

    async _confirmPendingAction(input) {
        const action = this.pendingAction;
        this.pendingAction = null;
        if (!action) return this._localResult(input, "ACTION", "Aucune action en attente.", true);
        try {
            if (action.kind === "click") {
                if (!action.target?.isConnected || typeof action.target.click !== "function") {
                    return this._localResult(input, "CLIC", "Cet élément n'est plus disponible.", true);
                }
                action.target.click();
                return this._localResult(input, "CLIC", `J'ai cliqué sur « ${action.label} ».`);
            }
            if (action.kind === "theme") {
                const mod = await import("/assets/js/theme-manager.js");
                await mod.ThemeManager.saveTheme(action.theme);
                return this._localResult(input, "THEME", `Le thème ${action.label} est appliqué.`);
            }
            if (action.kind === "profile") {
                await this.data._fetch("/api/users/{uid}", { method: "PATCH", body: action.patch });
                return this._localResult(input, "COMPTE", `La modification de ${action.label} est enregistrée.`);
            }
            if (action.kind === "lyrics") {
                if (!this._isReleaseDetailsPage()) return this._localResult(input, "SORTIE", "La modification des paroles a été annulée : page sortie.html requise.", true);
                const response = await this.data._fetch(`/api/users/{uid}/releases/${encodeURIComponent(action.releaseId)}`);
                const release = response?.release || response;
                const tracks = this._releaseTracks(release).map(track => ({ ...track }));
                if (!tracks[action.trackIndex]) return this._localResult(input, "SORTIE", "La piste concernée n'existe plus.", true);
                tracks[action.trackIndex].lyricsText = action.lyrics;
                tracks[action.trackIndex].lyrics_text = action.lyrics;
                await this.data._fetch(`/api/users/{uid}/releases/${encodeURIComponent(action.releaseId)}`, { method: "PATCH", body: { tracks } });
                return this._localResult(input, "SORTIE", `Les paroles de ${action.label} sont enregistrées.`);
            }
            if (action.kind === "release") {
                if (!this._isReleaseDetailsPage()) return this._localResult(input, "SORTIE", "La modification a été annulée : page sortie.html requise.", true);
                await this.data._fetch(`/api/users/{uid}/releases/${encodeURIComponent(action.releaseId)}`, { method: "PATCH", body: action.patch });
                return this._localResult(input, "SORTIE", `La modification de ${action.label} est enregistrée.`);
            }
            return this._localResult(input, "ACTION", "Cette action est introuvable.", true);
        } catch (error) {
            return this._localResult(input, "ACTION", `Je n'ai pas pu enregistrer la modification : ${error.message}`, true);
        }
    }

    async _pasteCommand(input, t) {
        if (typeof document === "undefined") return this._localResult(input, "COLLER", "Je ne peux pas coller ici.", true);
        const raw = input.match(/\b(?:colle|coller|paste)\b\s*:?\s*(.*)$/i);
        const query = raw?.[1]?.trim() || "";
        let target = document.activeElement;
        if (!target || !/^(INPUT|TEXTAREA)$/.test(target.tagName || "") || !this._isVisible(target)) {
            const fields = [...document.querySelectorAll("input, textarea")].filter(el => this._isVisible(el));
            const q = pexalPlain(query);
            const matches = q ? fields.filter(el => pexalPlain(this._label(el)).includes(q)) : [];
            target = matches.length === 1 ? matches[0] : null;
        }
        if (!target || !/^(INPUT|TEXTAREA)$/.test(target.tagName || "")) {
            return this._localResult(input, "COLLER", "Sélectionne le champ dans lequel coller, puis demande-moi de coller.", true);
        }
        if (this._isDisabled(target)) return this._localResult(input, "COLLER", "Ce champ est désactivé.", true);
        const id = pexalPlain(target.id);
        if (String(target.type || "").toLowerCase() === "password" || /password|token|secret|cvv|card/.test(id)) {
            return this._localResult(input, "COLLER", "Je ne colle pas dans ce champ sensible.", true);
        }
        try {
            if (typeof navigator === "undefined" || !navigator.clipboard?.readText) throw new Error("clipboard");
            const text = await navigator.clipboard.readText();
            target.value = text;
            if (typeof Event === "function") {
                target.dispatchEvent?.(new Event("input", { bubbles: true }));
                target.dispatchEvent?.(new Event("change", { bubbles: true }));
            }
            return this._localResult(input, "COLLER", `J'ai collé le texte dans ${this._label(target)}.`);
        } catch {
            return this._localResult(input, "COLLER", "La lecture du presse-papiers est refusée par le navigateur.", true);
        }
    }

    _themeResult(input, t) {
        if (!/\b(theme|mode sombre|mode clair)\b/.test(t)) return null;
        const theme = /\b(sombre|noir)\b/.test(t) ? "noir-pimp"
            : /\b(clair|blanc)\b/.test(t) ? "blanc-pimp"
                : /\b(auto|automatique)\b/.test(t) ? "normal-auto" : null;
        if (!theme) return null;
        this.pendingAction = { kind: "theme", theme, label: theme === "noir-pimp" ? "sombre" : theme === "blanc-pimp" ? "clair" : "automatique" };
        return this._confirmation(input, `Confirme le passage au thème ${this.pendingAction.label} ?`);
    }

    _timeResult(input) {
        const time = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
        return this._localResult(input, "HEURE", `Il est ${time} (heure locale de ton appareil).`);
    }

    async _weatherResult(input) {
        if (typeof navigator === "undefined" || !navigator.geolocation) {
            return this._localResult(input, "METEO", "La géolocalisation n'est pas disponible sur ce navigateur.", true);
        }

        try {
            const position = await new Promise((resolve, reject) => {
                navigator.geolocation.getCurrentPosition(resolve, reject, {
                    enableHighAccuracy: false,
                    timeout: 10000,
                    maximumAge: 300000
                });
            });
            const { latitude, longitude } = position.coords;
            const params = new URLSearchParams({
                latitude: String(latitude),
                longitude: String(longitude),
                current: "temperature_2m,weather_code,wind_speed_10m",
                timezone: "auto"
            });
            const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, { cache: "no-store" });
            if (!res.ok) throw new Error("METEO_API");
            const data = await res.json();
            const current = data?.current;
            const temperature = Number(current?.temperature_2m);
            if (!current || current.temperature_2m == null || !Number.isFinite(temperature)) throw new Error("METEO_API");
            const wind = Number(current.wind_speed_10m);
            const windText = current.wind_speed_10m != null && Number.isFinite(wind) ? ` Vent : ${Math.round(wind)} km/h.` : "";
            return this._localResult(input, "METEO", `À ta position : ${pexalWeatherLabel(current.weather_code)}, ${Math.round(temperature)} °C.${windText}`);
        } catch (e) {
            const code = Number(e?.code);
            const reply = code === 1
                ? "Autorise la localisation de ton navigateur pour que je puisse consulter la météo."
                : code === 2 || code === 3
                    ? "Je n'arrive pas à obtenir ta position. Vérifie la localisation puis réessaie."
                    : "Je n'arrive pas à récupérer la météo pour le moment. Réessaie dans un instant.";
            return this._localResult(input, "METEO", reply, true);
        }
    }

    async _executeLocal(input) {
        const t = pexalPlain(input);
        const screenRequest = /\b(decris|description|quo vois|que vois tu|qu est ce que tu vois|ce que tu vois|vois a l ecran|voir a l ecran|voit quoi|qu est ce qu il y a|quoi a l ecran|etat de la page)\b/.test(t) ||
            (/\b(dis|montre|affiche|vois|voit|regarde)\b/.test(t) && /\becran\b/.test(t));
        if (screenRequest) return this._screenResult(input);
        if (/\b(clic|clicque|clique|appuie|appuye)\b/.test(t)) return this._clickResult(input, t);
        if (/\b(copie|copier|copie moi|presse papiers)\b/.test(t)) return this._copyCommand(input, t);
        if (/\b(colle|coller|paste)\b/.test(t)) return this._pasteCommand(input, t);
        const theme = this._themeResult(input, t);
        if (theme) return theme;

        const profileEdit = this._profileEditResult(input, t);
        if (profileEdit) return profileEdit;
        const accountInfo = await this._accountInfoResult(input, t);
        if (accountInfo) return accountInfo;
        const releaseEdit = await this._releaseEditResult(input, t);
        if (releaseEdit) return releaseEdit;

        const mediaCommand = /\b(audio|video|musique|volume|plein ecran|ecran complet|muet|pause)\b/.test(t) &&
            /\b(lis|joue|lecture|pause|arrete|stop|volume|muet|plein|ecran)\b/.test(t);
        if (mediaCommand) return this._mediaResult(input, t);

        const scroll = t.match(/\b(descends|monte|defile|scroll)\b.*?\b(\d{1,5})\s*(?:px)?\b/);
        if (scroll && typeof window !== "undefined") {
            const direction = /\b(monte|remonte|haut)\b/.test(scroll[1]) ? -1 : 1;
            window.scrollBy({ top: direction * Number(scroll[2]), behavior: "smooth" });
            return this._localResult(input, "DEFILER", "Je fais défiler en douceur.");
        }
        if (/\b(quelle heure est il|quel heure est il|heure qu il est|tu as l heure|donne(?: moi)? l heure|peux tu (?:me )?donner l heure|what time is it)\b/.test(t)) {
            return this._timeResult(input);
        }
        if (/\b(meteo|quel temps il fait|quel temps fait il|il fait quel temps|temps qu il fait|weather)\b/.test(t)) {
            return this._weatherResult(input);
        }
        return null;
    }

    // Asynchrone : appeler avec "await"
    async execute(input) {
        const t = pexalPlain(input);
        if (this.pendingInput) {
            if (/^(annule|annuler|non|laisse)\b/.test(t)) {
                this.pendingInput = null;
                return this._localResult(input, "ACTION", "Action annulée.");
            }
            const pending = this.pendingInput;
            this.pendingInput = null;
            if (pending.kind === "copy") return this._copyText(input, input, "texte");
            if (pending.kind === "profile") return this._queueProfile(input, pending.field, input);
        }
        if (this.pendingAction) {
            if (/\b(confirme|oui|valide|execute)\b/.test(t)) return this._confirmPendingAction(input);
            if (/\b(annule|annuler|non|laisse)\b/.test(t)) {
                this.pendingAction = null;
                return this._localResult(input, "ACTION", "Action annulée.");
            }
            this.pendingAction = null;
        }

        let local = null;
        try {
            local = await this._executeLocal(input);
        } catch (error) {
            const reply = error.message === "AUTH" ? "Je n'arrive pas à lire ta session. Vérifie que tu es connecté."
                : error.message === "TOTP" ? "Valide d'abord ton code de double authentification."
                    : `Je n'ai pas pu traiter cette action : ${error.message}`;
            return this._localResult(input, null, reply, true);
        }
        if (local) return local;

        let found = null;
        try {
            found = await this.data.handle(input);
        } catch (e) {
            const reply = e.message === "AUTH" ? "Je n'arrive pas à lire ta session. Vérifie que tu es connecté."
                : e.message === "TOTP" ? "Valide d'abord ton code de double authentification."
                    : "Je n'arrive pas à lire les données pour le moment. Réessaie dans un instant.";
            return { status: "ERROR", intent: null, slots: {}, input, reply, executed: false };
        }
        if (!found) return this._executeCommand(input);

        this.engine.pending = null;
        const { url, ...rest } = found;
        if (url) {
            this._persistChatOpenBeforeNav();
            if (/^https?:\/\//i.test(url)) {
                window.open(url, "_blank", "noopener,noreferrer");
            } else {
                setTimeout(() => { location.href = url; }, 160);
            }
        }
        const reply = rest.reply || (url ? "Ouverture en cours…" : "Je n'ai pas pu traiter cette demande.");
        return { status: "OK", slots: {}, input, confidence: 1, ...rest, reply, executed: true, target: url || null };
    }

    _normalizePath(p) {
        if (!p) return "";
        const clean = p.split("?")[0].split("#")[0];
        return clean.length > 1 && clean.endsWith("/") ? clean.slice(0, -1) : clean;
    }

    _setMoreMenu(open) {
        if (typeof window.MMCPMoreMenu?.setOpen === "function") {
            window.MMCPMoreMenu.setOpen(open);
            return;
        }
        const menu = document.getElementById("more-links-menu");
        const wrapper = document.querySelector(".more-dropdown-wrapper");
        if (!menu) return;
        menu.classList.toggle("open", open);
        menu.classList.toggle("is-open", open);
        if (wrapper) wrapper.classList.toggle("open", open);
    }

    _persistChatOpenBeforeNav() {
        if (typeof localStorage === "undefined") return;
        try {
            const key = "pexal_chat_session_v1";
            const raw = localStorage.getItem(key);
            const cur = raw ? JSON.parse(raw) : {};
            localStorage.setItem(key, JSON.stringify({
                sessionId: typeof cur.sessionId === "string"
                    ? cur.sessionId
                    : `conv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
                open: true,
                updatedAt: Date.now(),
                messages: Array.isArray(cur.messages) ? cur.messages.slice(-60) : []
            }));
        } catch {
            // Ignore quota / accès bloqué
        }
    }

    _isRouteBlocked(route) {
        const link = document.querySelector(`a[href="${route}"]`);
        if (!link) return false;
        return link.dataset.disabled === "true" || link.getAttribute("aria-disabled") === "true";
    }

    _executeCommand(input) {
        const res = this.engine.predict(input);
        if (res.status !== "OK") return { ...res, executed: false };

        if (res.intent === "NAVIGUER") {
            const route = res.slots.route;
            if (!route) return { ...res, executed: false, error: "MISSING_ROUTE" };
            if (this._isRouteBlocked(route)) {
                return { ...res, executed: false, reply: "Cette section est désactivée sur ton compte." };
            }
            if (this._normalizePath(location.pathname) === this._normalizePath(route)) {
                return { ...res, executed: true, target: route, reply: `Tu es déjà sur ${this.engine.label(route)}.` };
            }
            this._persistChatOpenBeforeNav();
            setTimeout(() => { location.href = route; }, 160);
            return { ...res, executed: true, target: route };
        }

        if (res.intent === "MENU_PLUS") {
            const open = res.slots.etat !== "close";
            this._setMoreMenu(open);
            return { ...res, executed: true, menuOpen: open };
        }

        if (res.intent === "CHAT_PEXAL") {
            const open = res.slots.etat !== "close";
            window.PexalUI?.[open ? "openChat" : "closeChat"]?.();
            return { ...res, executed: true, chatOpen: open };
        }

        if (res.intent === "RETOUR" || res.intent === "RECHARGER") {
            this._persistChatOpenBeforeNav();
            setTimeout(() => res.intent === "RETOUR" ? history.back() : location.reload(), 160);
            return { ...res, executed: true };
        }

        if (res.intent === "DEFILER") {
            const top = res.slots.sens === "haut" ? 0 : document.documentElement.scrollHeight;
            window.scrollTo({ top, behavior: "smooth" });
            return { ...res, executed: true };
        }

        if (res.intent === "OU_SUIS_JE") {
            const here = this._normalizePath(location.pathname);
            const route = Object.keys(this.engine.routes).find(r => this._normalizePath(r) === here);
            return { ...res, executed: true, reply: route ? `Tu es sur ${this.engine.label(route)}.` : `Tu es sur ${here}.` };
        }

        return { ...res, executed: false };
    }
}

const MMCP_PEXAL_CONFIG = {
    threshold: 0.55,
    fallbackResponses: [
        "Je n'ai pas compris. Essaie « ouvre mes sorties » ou « aide ».",
        "Je ne saisis pas encore. Tape « aide » pour voir ce que je sais faire.",
        "Tu peux reformuler ? Par exemple « va sur le drive ».",
        "Là je sèche. Le support peut répondre si c'est une question précise.",
        "Je n'ai pas capté ce que tu voulais dire. Tu cherches une section ?",
        "Hmm, ce n'est pas dans mon répertoire. Essaie « mes revenus » ou « profil ».",
        "Je ne connais pas cette commande. Tape « aide » pour la liste.",
        "J'ai eu un trou noir sur celle-là. On essaie autrement ?",
        "Tu parles en code secret ? Reformule simplement ce que tu veux ouvrir.",
        "Désolé, je ne comprends que les commandes du portail MMCP.",
        "Pas sûr de suivre… Tu veux ouvrir tes sorties, tes artistes ou le support ?",
        "C'est un peu flou pour moi. Donne-moi le nom d'une page ou d'une sortie.",
        "Même avec toute ma bonne volonté, je ne vois pas quoi faire avec ça.",
        "Tu peux me redemander plus simplement ? Genre « ouvre mon portefeuille ».",
        "Rien ne correspond dans ma mémoire. Tape « aide » si tu es perdu."
    ],
    routes: {
        "/portail/index.html": { "label": "l'accueil", "words": ["accueil", "home", "dashboard", "tableau de bord", "page principale", "menu principal", "page d accueil", "debut du portail"], "help": "L'accueil regroupe la vue d'ensemble de ton portail." },
        "/portail/nouvelle.html": { "label": "creation de sortie", "words": ["Créer", "Nouvelle", "Créer une sortie", "nouvelle sortie"], "help": "La ou tu creer une sortie" },
        "/portail/sorties.html": { "label": "tes sorties", "words": ["sorties", "sortie", "releases", "release", "titres", "titre", "albums", "album", "morceaux", "morceau", "singles", "single", "ep", "musiques", "musique", "sons", "discographie", "catalogue", "mes projets", "distribuer", "distribution", "publier"], "help": "Tes sorties (singles, EP, albums) se gèrent dans la section Sorties." },
        "/portail/artistes.html": { "label": "les artistes", "words": ["artistes", "artiste", "roster", "profils artistes", "fiche artiste"], "help": "La section Artistes sert à gérer les profils artistes." },
        "/portail/mes-revenus.html": { "label": "ton portefeuille", "words": ["portefeuille", "wallet", "revenus", "revenu", "argent", "gains", "solde", "royalties", "redevances", "recettes", "thune", "oseille", "combien j ai gagne", "mes sous"], "help": "Tes revenus et ton solde se consultent dans le Portefeuille." },
        "/portail/retraits.html": { "label": "les retraits", "words": ["retraits", "retrait", "retirer", "virement", "virements", "paiements", "paiement", "encaisser", "me faire payer", "recuperer mon argent", "cash out", "iban"], "help": "Les demandes de retrait se font dans la section Retraits." },
        "/portail/liens-sorties.html": { "label": "les liens de sorties", "words": ["liens", "lien", "liens de sorties", "lien de sortie", "smart links", "smartlink", "smart link", "links", "presave", "pre save", "lien de partage", "lien d ecoute"], "help": "Les liens à partager pour tes sorties sont dans Liens de sorties." },
        "/portail/youtube.html": { "label": "la section YouTube", "words": ["youtube", "yt", "shorts", "videos", "video", "clips", "clip", "chaine youtube", "content id"], "help": "Tout ce qui touche à YouTube est dans la section YouTube." },
        "/portail/outils.html": { "label": "les outils", "words": ["outils", "outil", "accompagnement", "ressources", "boite a outils", "tools"], "help": "Les outils et l'accompagnement sont dans la section Outils." },
        "/portail/liste.html": { "label": "la liste verte et noire", "words": ["liste", "liste verte", "liste noire", "blacklist", "whitelist", "liste blanche", "liste verte et noire"], "help": "La liste verte et noire se gère dans la section Liste." },
        "/portail/drive.html": { "label": "ton Drive", "words": ["drive", "fichiers", "fichier", "stockage", "documents", "document", "dossiers", "dossier", "mon cloud", "mes uploads"], "help": "Tes fichiers sont stockés dans le Drive." },
        "/portail/profil.html": { "label": "ton profil", "words": ["profil", "compte", "parametres", "reglages", "settings", "mot de passe", "mdp", "email", "adresse mail", "photo de profil", "mes infos", "informations personnelles"], "help": "Tes informations et réglages sont dans ton Profil." },
        "/portail/litual.html": { "label": "Litual AI", "words": ["litual", "litual ai"], "help": "Litual AI a sa propre section." },
        "/portail/support/index.html": { "label": "le support", "words": ["support", "aide", "faq", "assistance", "contact", "contacter", "ticket", "service client", "parler a un humain", "reclamation"], "help": "Le support et la FAQ sont là pour t'aider." },
        "/version.html": { "label": "la page version", "words": ["version", "changelog", "nouveautes", "mises a jour", "mise a jour", "notes de version", "quoi de neuf"], "help": "La page Version liste les évolutions du portail." }
    },
    intents: [
        {
            "name": "NAVIGUER",
            "examples": ["ouvre", "va sur", "affiche moi", "montre moi", "emmene moi", "je veux voir", "je voudrais consulter", "amene moi sur la page", "change de page"],
            "responses": [
                "Direction {route}.",
                "Ouverture de {route}.",
                "Je t'emmène sur {route}.",
                "Chargement de {route}.",
                "Je t'affiche {route}.",
                "On passe sur {route}.",
                "Voici {route}.",
                "Accès à {route} en cours.",
                "Je te mets sur {route}.",
                "Affichage de {route}.",
                "Cap sur {route}.",
                "Allons voir {route}."
            ],
            "vary": true
        },
        {
            "name": "PRECISER",
            "examples": ["ouvre la page", "va sur la section", "je veux aller quelque part"],
            "responses": [
                "Quelle section ? Sorties, portefeuille, drive, profil, support…",
                "Précise-moi où aller.",
                "Dis-moi le nom de la section.",
                "Où veux-tu aller exactement ?",
                "J'ai besoin du nom de la page : sorties, artistes, revenus, drive…",
                "Tu veux que j'ouvre quoi au juste ?",
                "Ajoute le nom de la section et je t'y emmène direct."
            ]
        },
        {
            "name": "MENU_PLUS",
            "examples": ["ouvre le menu plus", "affiche les autres options", "ferme le menu", "deploie le tiroir"],
            "responses": [
                "C'est fait.",
                "Menu est ouvert."

            ]
        },
        {
            "name": "AMOUR",
            "examples": ["Je t'aime"],
            "responses": [
                "Euh... moi aussi ?",
                "Moi aussi je t'aime ❤️, enfin je crois.",
                "T'aimes les IA toi ?",
                "Moi aussi ❤️"
            ]
        },
        {
            "name": "CHAT_PEXAL",
            "examples": ["ouvre le chat", "ferme le chat", "ferme la discussion", "cache l assistant"],
            "responses": [
                "C'est fait.",
                "Chat mis à jour.",
                "À ta disposition.",
                "Je m'en occupe tout de suite.",
                "Et voilà, c'est ajusté.",
                "Je reste dans le coin si tu as besoin."
            ]
        },
        {
            "name": "RETOUR",
            "examples": ["retour", "reviens en arriere", "page precedente", "retourne en arriere", "precedent"],
            "responses": [
                "Retour en arrière.",
                "Je reviens à la page précédente.",
                "On recule d'une page.",
                "Demi-tour vers la page d'avant.",
                "Je te ramène juste avant.",
                "Retour effectué."
            ],
            "vary": true
        },
        {
            "name": "ENCORE",
            "examples": ["encore", "refais le", "pareil qu avant", "la derniere page", "rouvre la section"],
            "responses": [
                "Je rouvre ça.",
                "On y retourne.",
                "C'est reparti pour la même section.",
                "Je te remets la dernière page.",
                "Même destination, c'est parti."
            ]
        },
        {
            "name": "RECHARGER",
            "examples": ["recharge", "recharge la page", "actualise", "rafraichis la page", "rafraichir"],
            "responses": [
                "Je recharge la page.",
                "Actualisation en cours.",
                "Un petit coup de neuf sur la page.",
                "Je rafraîchis tout ça.",
                "C'est parti pour un rechargement."
            ],
            "vary": true
        },
        {
            "name": "DEFILER",
            "examples": ["descends", "monte", "remonte en haut", "va en bas", "tout en haut", "tout en bas", "scroll en bas", "scroll en haut", "fin de page", "debut de page"],
            "responses": [
                "Je fais défiler.",
                "C'est parti.",
                "Voilà qui est fait.",
                "Je t'y amène en douceur.",
                "Défilement en cours."
            ]
        },
        {
            "name": "OU_SUIS_JE",
            "examples": ["ou suis je", "je suis ou", "quelle page", "c est quoi cette page", "sur quelle section je suis"],
            "responses": [
                "Je regarde ça tout de suite.",
                "Voyons où tu te trouves.",
                "Je vérifie la page actuelle.",
                "Un instant, je repère la section.",
                "Je checke ta position sur le portail."
            ]
        },
        {
            "name": "AIDE",
            "examples": ["que peux tu faire", "tu sais faire quoi", "a quoi tu sers", "aide moi", "comment ca marche", "les commandes", "liste des commandes", "j ai besoin d aide", "je comprends pas", "je suis perdu", "comment tu marches"],
            "responses": [
                "Je peux ouvrir les sections (sorties, portefeuille, retraits, drive, profil, support, Morgann Music Link/Play/Lyrics...), gérer le menu et le chat, revenir en arrière, ouvrir une sortie ou un artiste (éditeur, Play, Link, Lyrics), lire tes notifications, tickets, statuts et solde, recharger, faire défiler, décrire l'écran, cliquer ou copier, contrôler les médias, gérer l'adresse/IBAN après confirmation et modifier les liens/paroles uniquement sur sortie.html.",
                "Dis par exemple « ouvre mes sorties », « comment retirer mon argent », « retour » ou « descends en bas ».",
                "Tu peux me demander d'ouvrir une page, de vérifier le statut d'une sortie, de lire tes notifs ou de consulter ton solde.",
                "Besoin d'un raccourci ? Tape « mes sorties », « mon solde », « mes notifications » ou « ouvre le drive ».",
                "Je suis là pour t'éviter de chercher dans les menus : demande-moi simplement une section, une sortie ou un artiste."
            ]
        },
        {
            "name": "SALUTATION",
            "examples": ["salut", "bonjour", "bonsoir", "coucou", "salut pexal", "bonjour a toi", "bonne journee"],
            "responses": [
                "Salut ! Quelle section ?",
                "Bonjour ! Je peux t'aider ?",
                "Hello, prêt quand tu l'es.",
                "Salut, dis-moi où tu veux aller.",
                "Bonjour, que cherches-tu ?",
                "Coucou ! Sorties, revenus, drive ?",
                "Hey ! En quoi puis-je t'être utile ?",
                "Salut ! Besoin d'ouvrir quelque chose ?",
                "Bonjour ! Je t'écoute.",
                "Coucou ! Prêt à naviguer sur MMCP."
            ]
        },
        {
            "name": "CA_VA",
            "examples": ["ca va", "comment ca va", "tu vas bien", "la forme", "quoi de beau", "comment tu vas"],
            "responses": [
                "Ça tourne bien, merci. Et toi, on regarde quoi ?",
                "Opérationnel à 100 %. Quelle section ?",
                "Tout roule. Je t'ouvre quelque chose ?",
                "Nickel. Dis-moi ce qu'il te faut.",
                "En pleine forme ! Mes circuits sont chauds.",
                "Toujours au top pour gérer ton portail. Et toi ?"
            ]
        },
        {
            "name": "MERCI",
            "examples": ["merci", "merci beaucoup", "top merci", "c est gentil", "bien joue", "parfait", "super", "genial", "trop bien", "nickel", "bravo", "t es fort"],
            "responses": [
                "Avec plaisir.",
                "De rien !",
                "Content d'aider.",
                "Quand tu veux.",
                "Bien reçu.",
                "Merci à toi.",
                "Au service !",
                "Ravi que ça t'aide.",
                "N'hésite pas si tu as besoin d'autre chose."
            ]
        },
        {
            "name": "AU_REVOIR",
            "examples": ["au revoir", "bye", "a plus", "a bientot", "a demain", "bonne nuit", "ciao", "salut je pars"],
            "responses": [
                "À bientôt !",
                "Bonne continuation.",
                "À plus, bonne musique.",
                "Au revoir !",
                "À très vite sur Morgann Music CP.",
                "Bonne journée et bon courage pour tes projets !"
            ]
        },
        {
            "name": "IDENTITE",
            "examples": ["qui es tu", "t es qui", "comment tu t appelles", "c est quoi pexal", "tu es une ia", "tu es humain", "t es un robot"],
            "responses": [
                "Je suis Pexal, l'assistant de navigation du portail MMCP. (Pexal n'est pas une IA générative. Comme Siri par exemple).",
                "Pexal : un programme, pas un humain. Je t'aide à circuler dans MMCP. (Pexal n'est pas une IA générative. Comme Siri par exemple).",
                "Moi c'est Pexal. Je tourne directement dans ton navigateur. (Pexal n'est pas une IA générative. Comme Siri par exemple).",
                "Je suis ton copilote sur le portail Morgann Music CP. (Pexal n'est pas une IA générative. Comme Siri par exemple).",
                "Pexal, enchanté ! Je m'occupe des raccourcis et des infos de ton compte. (Pexal n'est pas une IA générative. Comme Siri par exemple)."
            ]
        },
        {
            "name": "BLAGUE",
            "examples": ["raconte une blague", "fais moi rire", "une blague", "dis un truc drole"],
            "responses": [
                "Pourquoi le musicien a pris une échelle ? Pour atteindre les notes hautes.",
                "Quel est le comble pour un batteur ? Avoir des cymbales et pas un rond.",
                "Mon groupe préféré ? Le groupe électrogène, il a une sacrée énergie.",
                "Pourquoi le DJ est calme ? Il sait toujours changer de disque.",
                "Que dit un fichier MP3 qui a froid ? J'ai besoin d'une bonne compression.",
                "Pourquoi les développeurs aiment le reggae ? Parce qu'ils adorent les boucles."
            ]
        },
        {
            "name": "HORS_SUJET",
            "examples": ["quel temps demain", "qui a gagne le match", "donne moi une recette", "fais mes devoirs", "les actualites"],
            "responses": [
                "Ça sort de mon domaine : je m'occupe du portail MMCP.",
                "Je ne sais pas répondre à ça. Je peux t'ouvrir une section du portail.",
                "Je n'ai pas accès à ce genre d'infos, mais je connais tout ton portail.",
                "Hors sujet pour moi ! Essaie plutôt « mes sorties » ou « mon solde ».",
                "Je suis spécialisé musique & portail MMCP, pas le reste."
            ]
        },
        {
            "name": "REFUS",
            "examples": ["non", "laisse tomber", "annule", "stop", "rien", "oublie"],
            "responses": [
                "Ça marche, je ne fais rien.",
                "OK, annulé.",
                "Pas de souci.",
                "Entendu, je reste là.",
                "D'accord, on laisse tomber.",
                "Compris, je n'y touche pas."
            ]
        },
        {
            "name": "INSULTE",
            "examples": ["t es nul", "tu sers a rien", "ferme ta gueule", "ferme ton cul", "tg", "t es debile", "abruti", "sale bot", "mange tes mort", "nique", "ta mère", "folle",],
            "responses": [
                "Mais t'a sérré toi",
                "Ah ok",
                "PARDONNNNNNNN 🖕🖕🖕",
                "Détend toi par contre 😤",
                "Mais wesh",
                "Merci, merci, MERCIIIIIIIII (🖕)"
            ]
        },
        {
            "name": "CHELOU",
            "examples": ["t es bizarre", "je mange des cailloux", "banane quantique", "tu dors", "caca", "zeub", "mdr", "lol", "ptdr", "haha", "Zizi", "cul", "zgeg", "couille", "suce moi", "grosse bite", "porn", "pornographie"],
            "responses": [
                "Entrée classée dans « bizarre ».",
                "L'absurde, ce n'est pas trop mon rayon.",
                "Mais t'es gênant 😒",
                "AHAHAHAHAHAHAHHAAHAHHAAHAH, trop drôle, TROP DROLEEEEEEEEE.",
                "Ah bah d'accord",
                "Mais mdr toi",
                "Nan serieux tu veux quoi",
                "YEP, YEP, YEP, c'est bon t'a plus besoins de moi ?",
                "???",
                "Pourquoi faire ? Tu gaspille ta batterie..."
            ]
        }
    ]
};

async function initPexalPortal() {
    const engine = new PexalAI(MMCP_PEXAL_CONFIG, { storageKey: "pexal_ai_state_v1" });
    const bridge = new PexalPortalBridge(engine);
    window.Pexal = { engine, bridge };
    return window.Pexal;
}