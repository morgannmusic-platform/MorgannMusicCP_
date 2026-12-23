import { auth } from "/assets/js/firebase.js";

const WORKER_URL = "https://api.worker.mm-cp.uk";
const LYRICS_BASE_URL = "https://lyrics.morgannmusic.uk";
const LINK_BASE_URL = "https://link.morgannmusic.uk";
const PLAY_BASE_URL = "https://play.morgannmusic.uk";
const LYRICS_LOGO_URL = "/assets/img/icons/lyrics.png";
const LINK_LOGO_URL = "/assets/img/icons/link.png";
const PLAY_LOGO_URL = "/assets/img/icons/play.png";
const JSPDF_URL = "https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.min.js";
const JSZIP_URL = "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js";
const QRCODE_URL = "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js";

const scripts = new Map();
const cacheLogos = new Map();

function chargerScript(src) {
    if (!scripts.has(src)) {
        scripts.set(src, new Promise((resolve, reject) => {
            const s = document.createElement("script");
            s.src = src;
            s.onload = resolve;
            s.onerror = () => { scripts.delete(src); s.remove(); reject(new Error("Bibliothèque inaccessible : " + src)); };
            document.head.appendChild(s);
        }));
    }
    return scripts.get(src);
}

const LABELS = {
    id: "Identifiant", userUid: "Compte propriétaire", title: "Titre", versionLine: "Version", artistName: "Artiste principal",
    feats: "Feats", type: "Type", format: "Format", status: "Statut", rejectedReason: "Motif du refus",
    upc: "UPC", isrc: "ISRC", catalogNumber: "Numéro de catalogue", label: "Label",
    primaryGenre: "Genre principal", secondaryGenre: "Genre secondaire", language: "Langue", licenceType: "Type de licence",
    explicit: "Explicite", isInstrumental: "Instrumentale", dolbyAtmos: "Dolby Atmos",
    copyrightLineC: "Ligne ©", copyrightLineP: "Ligne (P)", stdCopyright: "Copyright",
    releaseDate: "Date de sortie", originalReleaseDate: "Date de sortie originale", preorderDate: "Date de précommande",
    exactTime: "Heure exacte", timezone: "Fuseau horaire", createdAt: "Créée le", updatedAt: "Modifiée le",
    territories: "Territoires", countries: "Pays", platforms: "Plateformes", selectedPlatforms: "Plateformes choisies",
    manualPlatforms: "Plateformes manuelles", additionalDeliveries: "Livraisons supplémentaires",
    showOnMmcpCatalog: "Visible sur le catalogue MMCP", releaseUrl: "Lien de la sortie", schemaJson: "Schema JSON-LD",
    premiereIsActive: "Première active", premiereSlug: "Slug de la première", premiereStartDate: "Début de la première",
    premiereEndDate: "Fin de la première", primaryColor: "Couleur principale", secondaryColor: "Couleur secondaire",
    coverUrl: "Pochette", pochetteHauteDefinition: "Pochette HD", animatedCoverUrl: "Motion carré",
    appleMotion11: "Motion 1:1", appleMotion34: "Motion 3:4",
    audioUrl: "Audio principal", instrumentalAudioUrl: "Instrumentale (audio)", acappellaAudioUrl: "Acappella",
    atmosAudioUrl: "Atmos", atmosInstrumentalAudioUrl: "Atmos instrumentale", lyricsUrl: "Fichier de paroles",
    lyricsText: "Paroles", appleCredits: "Crédits", lyricType: "Type de paroles", isAiGenerated: "Générée par IA",
    tiktokStart: "Début TikTok", artists: "Artistes"
};

const ALIAS = {
    releaseType: "type", genre: "primaryGenre", subgenre: "secondaryGenre", labelName: "label",
    copyright: "copyrightLineC", hasDolbyAtmos: "dolbyAtmos", links: "streamingLinks",
    audioFileUrl: "audioUrl", fileUrl: "audioUrl", lyrics: "lyricsText", paroles: "lyricsText"
};

const IDENTITE = ["id", "title", "versionLine", "artistName", "feats", "type", "format", "status", "rejectedReason",
    "upc", "isrc", "catalogNumber", "label", "primaryGenre", "secondaryGenre", "language", "licenceType",
    "explicit", "isInstrumental", "dolbyAtmos", "copyrightLineC", "copyrightLineP", "stdCopyright", "userUid"];
const DATES = ["releaseDate", "originalReleaseDate", "preorderDate", "exactTime", "timezone", "createdAt", "updatedAt"];
const DIFFUSION = ["territories", "countries", "platforms", "selectedPlatforms", "manualPlatforms",
    "additionalDeliveries", "showOnMmcpCatalog"];
const VISUELS = ["coverUrl", "pochetteHauteDefinition", "animatedCoverUrl", "appleMotion11", "appleMotion34"];
const EXCLUS = ["premierePassword", "premiereLyricsText", "lyricsText", "paroles", "schemaJson", "schemaLd", "jsonLd", "ldJson"];
const CHAMPS_PLATEFORMES = new Set(["platforms", "selectedPlatforms"]);
const MOT_CLE_GLOBAL = /^(all|tous|toutes|worldwide|monde|global|entier|world)/i;

const vide = v => v === null || v === undefined || (typeof v === "string" && !v.trim()) ||
    (Array.isArray(v) && !v.length) || (typeof v === "object" && !Object.keys(v).length);

function normaliser(obj) {
    const out = {};
    for (const [cle, valeur] of Object.entries(obj || {})) {
        let k = cle.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
        k = ALIAS[k] || k;
        if (vide(out[k])) out[k] = valeur;
    }
    return out;
}

function slugify(text) {
    return String(text || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "inconnu";
}

function urlLyricsSortie(release) {
    const artistSlug = slugify(release.artistName || "");
    const releaseSlug = release.title ? slugify(release.title) : slugify(String(release.id || ""));
    return `${LYRICS_BASE_URL}/${artistSlug}/${releaseSlug}/`;
}

function urlLyricsPiste(release, track, index) {
    const trackTitle = track.title || track.name || `Piste ${index + 1}`;
    return `${urlLyricsSortie(release)}${slugify(trackTitle)}/`;
}

function libelle(cle) {
    if (LABELS[cle]) return LABELS[cle];
    const mots = cle.replace(/Url$/, "").replace(/([a-z])([A-Z0-9])/g, "$1 $2").toLowerCase();
    return mots.charAt(0).toUpperCase() + mots.slice(1);
}

function lireJson(v) {
    if (typeof v !== "string" || !/^\s*[\[{]/.test(v)) return v;
    try { return JSON.parse(v); } catch { return v; }
}

function compterElements(liste) {
    const vus = new Set();
    let total = 0;
    for (const item of liste) {
        if (vide(item)) continue;
        if (typeof item === "string" || typeof item === "number") {
            const cle = String(item).trim().toLowerCase();
            if (vus.has(cle)) continue;
            vus.add(cle);
        }
        total++;
    }
    return total;
}

function formaterCompteur(valeur, singulier, pluriel, { garderTexteUnique = false } = {}) {
    const v = lireJson(valeur);
    if (Array.isArray(v)) {
        const actifs = v.filter(x => !vide(x));
        if (actifs.length === 1 && typeof actifs[0] === "string" && MOT_CLE_GLOBAL.test(actifs[0].trim())) {
            return actifs[0].trim();
        }
        const n = compterElements(actifs);
        return n ? `${n} ${n > 1 ? pluriel : singulier}` : "";
    }
    if (v && typeof v === "object") {
        const valeurs = Object.values(v);
        if (valeurs.every(x => typeof x === "boolean" || x === 0 || x === 1)) {
            const n = valeurs.filter(x => Boolean(x)).length;
            return n ? `${n} ${n > 1 ? pluriel : singulier}` : "";
        }
        return texte(v);
    }
    if (typeof v === "string") {
        const s = v.trim();
        if (!s) return "";
        if (MOT_CLE_GLOBAL.test(s)) return s;
        if (/^\d+$/.test(s)) {
            const n = Number(s);
            return `${n} ${n > 1 ? pluriel : singulier}`;
        }
        if (/[;,\n]/.test(s)) {
            const items = s.split(/[;,\n]+/).map(x => x.trim()).filter(Boolean);
            const n = compterElements(items);
            return n ? `${n} ${n > 1 ? pluriel : singulier}` : "";
        }
        return garderTexteUnique ? s : `1 ${singulier}`;
    }
    if (typeof v === "number" && Number.isFinite(v)) {
        return `${v} ${v > 1 ? pluriel : singulier}`;
    }
    return texte(v);
}

function texte(v) {
    v = lireJson(v);
    if (typeof v === "boolean") return v ? "Oui" : "Non";
    if (Array.isArray(v)) return v.map(texte).filter(Boolean).join(", ");
    if (v && typeof v === "object") {
        const nom = v.name || v.artistName || v.title;
        if (nom) return v.role ? `${nom} (${texte(v.role)})` : String(nom);
        return Object.entries(v).filter(([, x]) => !vide(x)).map(([k, x]) => `${libelle(k)} : ${texte(x)}`).join(" ; ");
    }
    const s = String(v ?? "");
    if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
        const d = new Date(s);
        if (!isNaN(d)) return d.toLocaleString("fr-FR");
    }
    return s;
}

function nettoyer(s) {
    return String(s).normalize("NFC")
        .replace(/\r\n?/g, "\n")
        .replace(/[\u00a0\u202f\u2009]/g, " ")
        .replace(/\t/g, "    ")
        .replace(/\p{Extended_Pictographic}|[\u200d\ufe0f]/gu, "")
        .replace(/[^\n\x20-\x7e\xa1-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/gu, "?");
}

function urlMedia(v) {
    if (v && typeof v === "object") v = v.url || v.fileUrl || v.key;
    const s = String(v || "").trim();
    if (!s) return "";
    if (/^(https?:|data:|blob:)/i.test(s)) return s;
    if (s.startsWith("/")) return WORKER_URL + s;
    return `${WORKER_URL}/api/files/${encodeURIComponent(s)}`;
}

async function chargerImage(url) {
    try {
        const headers = {};
        if (auth.currentUser && url.startsWith(WORKER_URL)) {
            headers.Authorization = `Bearer ${await auth.currentUser.getIdToken()}`;
        }
        const res = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
        if (!res.ok) return null;
        const img = await createImageBitmap(await res.blob());
        const echelle = Math.min(1, 1600 / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * echelle);
        canvas.height = Math.round(img.height * echelle);
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        img.close();
        return { data: canvas.toDataURL("image/jpeg", 0.9), w: canvas.width, h: canvas.height };
    } catch {
        return null;
    }
}

function chargerLogo(url) {
    if (!url) return Promise.resolve(null);
    if (!cacheLogos.has(url)) {
        cacheLogos.set(url, (async () => {
            try {
                const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
                if (!res.ok) return null;
                const bitmap = await createImageBitmap(await res.blob());
                if (!bitmap.width || !bitmap.height) {
                    bitmap.close();
                    return null;
                }
                const c = document.createElement("canvas");
                c.width = bitmap.width;
                c.height = bitmap.height;
                c.getContext("2d").drawImage(bitmap, 0, 0);
                bitmap.close();
                return c;
            } catch {
                return null;
            }
        })());
    }
    return cacheLogos.get(url);
}

function dessinerRectArrondi(ctx, x, y, w, h, r) {
    const rayon = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rayon, y);
    ctx.lineTo(x + w - rayon, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rayon);
    ctx.lineTo(x + w, y + h - rayon);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rayon, y + h);
    ctx.lineTo(x + rayon, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rayon);
    ctx.lineTo(x, y + rayon);
    ctx.quadraticCurveTo(x, y, x + rayon, y);
    ctx.closePath();
}

async function creerImageQr(url, { logo = null, taillePx = 512 } = {}) {
    if (!url) return null;
    try {
        await chargerScript(QRCODE_URL);
        if (window.qrcode.stringToBytesFuncs && window.qrcode.stringToBytesFuncs["UTF-8"]) {
            window.qrcode.stringToBytes = window.qrcode.stringToBytesFuncs["UTF-8"];
        }
        const qr = window.qrcode(0, logo ? "H" : "M");
        qr.addData(url);
        qr.make();

        const nbModules = qr.getModuleCount();
        const marge = 4;
        const totalModules = nbModules + marge * 2;
        const px = Math.max(8, Math.ceil(taillePx / totalModules));
        const tailleCanvas = totalModules * px;

        const canvas = document.createElement("canvas");
        canvas.width = tailleCanvas;
        canvas.height = tailleCanvas;
        const ctx = canvas.getContext("2d");

        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, tailleCanvas, tailleCanvas);

        ctx.fillStyle = "#0f172a";
        for (let r = 0; r < nbModules; r++) {
            for (let c = 0; c < nbModules; c++) {
                if (qr.isDark(r, c)) {
                    ctx.fillRect((c + marge) * px, (r + marge) * px, px, px);
                }
            }
        }

        if (logo) {
            const tailleDonnees = nbModules * px;
            const tailleBadge = Math.round(tailleDonnees * 0.24);
            const bx = (tailleCanvas - tailleBadge) / 2;
            const by = (tailleCanvas - tailleBadge) / 2;
            const rayonBadge = tailleBadge * 0.25;

            ctx.fillStyle = "#ffffff";
            dessinerRectArrondi(ctx, bx, by, tailleBadge, tailleBadge, rayonBadge);
            ctx.fill();

            ctx.strokeStyle = "#e2e8f0";
            ctx.lineWidth = Math.max(2, Math.round(px * 0.35));
            dessinerRectArrondi(ctx, bx, by, tailleBadge, tailleBadge, rayonBadge);
            ctx.stroke();

            const pad = tailleBadge * 0.12;
            const zone = tailleBadge - pad * 2;
            const ratio = Math.min(zone / logo.width, zone / logo.height);
            const lw = logo.width * ratio;
            const lh = logo.height * ratio;
            const lx = bx + (tailleBadge - lw) / 2;
            const ly = by + (tailleBadge - lh) / 2;
            const rayonIcone = Math.min(lw, lh) * 0.22;

            ctx.save();
            dessinerRectArrondi(ctx, lx, ly, lw, lh, rayonIcone);
            ctx.clip();
            ctx.drawImage(logo, lx, ly, lw, lh);
            ctx.restore();
        }

        return canvas.toDataURL("image/png");
    } catch {
        return null;
    }
}

export function nomFichierSortie(rel) {
    const r = normaliser(rel);
    return `${r.artistName || "Artiste"} - ${r.title || "Sans titre"}`
        .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(0, 120).trim();
}

export async function creerPdfSortie(release) {
    await chargerScript(JSPDF_URL);
    const r = normaliser(release);
    const doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4", compress: true });
    const M = 16, LARGEUR = 210 - 2 * M, BAS = 282;
    let y = M;

    const place = h => { if (y + h > BAS) { doc.addPage(); y = M; } };

    const ecrire = (s, { x = M, taille = 10, gras = false, couleur = [15, 23, 42], lien = "", largeurMax = null, align = "left" } = {}) => {
        doc.setFont("helvetica", gras ? "bold" : "normal");
        doc.setFontSize(taille);
        const maxW = largeurMax ?? (M + LARGEUR - x);
        const interligne = taille * 0.46;
        for (const ligne of doc.splitTextToSize(nettoyer(s), maxW)) {
            place(interligne);
            doc.setTextColor(...couleur);
            if (align === "center") {
                if (lien) {
                    const tw = doc.getTextWidth(ligne);
                    doc.textWithLink(ligne, x + (maxW - tw) / 2, y + interligne - 1, { url: lien });
                } else {
                    doc.text(ligne, x + maxW / 2, y + interligne - 1, { align: "center" });
                }
            } else {
                if (lien) doc.textWithLink(ligne, x, y + interligne - 1, { url: lien });
                else doc.text(ligne, x, y + interligne - 1);
            }
            y += interligne;
        }
    };

    const titreSection = s => {
        place(20);
        y += 5;
        doc.setFillColor(252, 143, 176);
        doc.roundedRect(M, y, LARGEUR, 8, 2, 2, "F");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(11);
        doc.setTextColor(255, 255, 255);
        doc.text(nettoyer(s), M + 3, y + 5.5);
        y += 11;
    };

    const champ = (cle, valeur) => {
        const media = /(Url|Motion\d+|HauteDefinition)$/.test(cle);
        let s = "";
        if (media) s = urlMedia(valeur);
        else if (cle === "countries") s = formaterCompteur(valeur, "pays", "pays");
        else if (cle === "territories") s = formaterCompteur(valeur, "pays", "pays", { garderTexteUnique: true });
        else if (CHAMPS_PLATEFORMES.has(cle)) s = formaterCompteur(valeur, "plateforme", "plateformes");
        else s = texte(valeur);
        if (!s) return;
        place(6);
        const depart = y, page = doc.getNumberOfPages();
        ecrire(libelle(cle), { taille: 9, gras: true, couleur: [100, 116, 139] });
        const finLibelle = y;
        y = depart;
        ecrire(s, { x: M + 52, lien: /^https?:\/\/\S+$/.test(s) ? s : "", taille: 9.5 });
        if (doc.getNumberOfPages() === page) y = Math.max(y, finLibelle);
        y += 1.5;
    };

    const section = (titre, objet, cles) => {
        const presentes = cles.filter(k => !vide(objet[k]));
        if (!presentes.length) return;
        titreSection(titre);
        presentes.forEach(k => champ(k, objet[k]));
    };

    const mesurerBlocLyrics = (url) => {
        const tailleQr = 28;
        const largeurTexte = LARGEUR - 37;
        const desc = "Scannez le QR code ou ouvrez le lien pour voir les paroles officielles.";
        doc.setFont("helvetica", "bold");
        doc.setFontSize(9.5);
        const hTitre = doc.splitTextToSize("Paroles (Morgann Music Lyrics)", largeurTexte).length * (9.5 * 0.46);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8.5);
        const hDesc = doc.splitTextToSize(desc, largeurTexte).length * (8.5 * 0.46);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        const hUrl = doc.splitTextToSize(nettoyer(url), largeurTexte).length * (8 * 0.46);
        return { tailleQr, largeurTexte, desc, hauteurBloc: Math.max(tailleQr + 4, hTitre + 1 + hDesc + 1 + hUrl + 8) };
    };

    const afficherBlocQrLyrics = (url, qrDataUrl) => {
        const { tailleQr, largeurTexte, desc, hauteurBloc } = mesurerBlocLyrics(url);
        const xTexte = M + 34;

        place(hauteurBloc + 2);
        const depart = y;

        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(226, 232, 240);
        doc.roundedRect(M, depart, LARGEUR, hauteurBloc, 2.5, 2.5, "FD");

        const xQr = M + 2;
        const yQr = depart + (hauteurBloc - tailleQr) / 2;
        if (qrDataUrl) {
            doc.addImage(qrDataUrl, "PNG", xQr, yQr, tailleQr, tailleQr);
            doc.link(xQr, yQr, tailleQr, tailleQr, { url });
        } else {
            doc.setDrawColor(203, 213, 225);
            doc.rect(xQr, yQr, tailleQr, tailleQr);
            doc.setFont("helvetica", "normal");
            doc.setFontSize(7.5);
            doc.setTextColor(100, 116, 139);
            doc.text("QR indisponible", xQr + tailleQr / 2, yQr + tailleQr / 2, { align: "center" });
        }

        y = depart + 4;
        ecrire("Paroles (Morgann Music Lyrics)", { x: xTexte, taille: 9.5, gras: true, couleur: [15, 23, 42], largeurMax: largeurTexte });
        y += 1;
        ecrire(desc, { x: xTexte, taille: 8.5, couleur: [100, 116, 139], largeurMax: largeurTexte });
        y += 1;
        ecrire(url, { x: xTexte, taille: 8, couleur: [208, 17, 89], lien: url, largeurMax: largeurTexte });

        y = depart + hauteurBloc + 3;
    };

    const afficherQrCodesFin = (cartes) => {
        const actives = cartes.filter(c => Boolean(c.url));
        if (!actives.length) return;

        const gap = 8;
        const largeurCarte = (LARGEUR - gap) / 2;
        const largeurTexteCarte = largeurCarte - 8;
        const tailleQr = 36;

        let maxHauteurTexte = 0;
        for (const c of actives) {
            doc.setFont("helvetica", "bold");
            doc.setFontSize(10.5);
            const hTitre = doc.splitTextToSize(nettoyer(c.titre), largeurTexteCarte).length * (10.5 * 0.46);
            doc.setFont("helvetica", "normal");
            doc.setFontSize(8.5);
            const hSous = doc.splitTextToSize(nettoyer(c.sousTitre), largeurTexteCarte).length * (8.5 * 0.46);
            doc.setFont("helvetica", "normal");
            doc.setFontSize(7.5);
            const hUrl = doc.splitTextToSize(nettoyer(c.url), largeurTexteCarte).length * (7.5 * 0.46);
            maxHauteurTexte = Math.max(maxHauteurTexte, hTitre + 1 + hSous + 1.5 + hUrl);
        }

        const hauteurCarte = 5 + tailleQr + 4 + maxHauteurTexte + 5;
        place(16 + hauteurCarte + 2);
        titreSection("Écouter et partager");

        const depart = y;
        const decalageTotal = actives.length === 1 ? (LARGEUR - largeurCarte) / 2 : 0;

        actives.forEach((c, i) => {
            const xCarte = M + decalageTotal + i * (largeurCarte + gap);
            doc.setFillColor(248, 250, 252);
            doc.setDrawColor(226, 232, 240);
            doc.roundedRect(xCarte, depart, largeurCarte, hauteurCarte, 3, 3, "FD");

            const xQr = xCarte + (largeurCarte - tailleQr) / 2;
            const yQr = depart + 5;
            if (c.qr) {
                doc.addImage(c.qr, "PNG", xQr, yQr, tailleQr, tailleQr);
                doc.link(xQr, yQr, tailleQr, tailleQr, { url: c.url });
            } else {
                doc.setDrawColor(203, 213, 225);
                doc.rect(xQr, yQr, tailleQr, tailleQr);
                doc.setFont("helvetica", "normal");
                doc.setFontSize(8);
                doc.setTextColor(100, 116, 139);
                doc.text("QR indisponible", xQr + tailleQr / 2, yQr + tailleQr / 2, { align: "center" });
            }

            y = yQr + tailleQr + 4;
            ecrire(c.titre, { x: xCarte + 4, largeurMax: largeurTexteCarte, taille: 10.5, gras: true, align: "center" });
            y += 1;
            ecrire(c.sousTitre, { x: xCarte + 4, largeurMax: largeurTexteCarte, taille: 8.5, couleur: [100, 116, 139], align: "center" });
            y += 1.5;
            ecrire(c.url, { x: xCarte + 4, largeurMax: largeurTexteCarte, taille: 7.5, couleur: [208, 17, 89], lien: c.url, align: "center" });
        });

        y = depart + hauteurCarte + 3;
    };

    const liens = { ...(lireJson(r.streamingLinks) || {}) };
    const tracksRaw = lireJson(r.tracks);
    const pistes = Array.isArray(tracksRaw)
        ? tracksRaw.map(brut => (brut && typeof brut === "object" ? normaliser(brut) : { title: String(brut || "") }))
        : [];

    const aParolesRelease = Boolean(texte(r.lyricsText).trim()) || Boolean(urlMedia(r.lyricsUrl));
    const urlsParolesPistes = pistes.map((t, i) => {
        const hasLyrics = Boolean(texte(t.lyricsText).trim())
            || Boolean(urlMedia(t.lyricsUrl))
            || (pistes.length === 1 && aParolesRelease);
        return hasLyrics ? urlLyricsPiste(r, t, i) : "";
    });
    const urlParolesReleaseSeule = !pistes.length && aParolesRelease ? urlLyricsSortie(r) : "";

    const linkUrl = !vide(r.id) ? `${LINK_BASE_URL}/sortie?id=${encodeURIComponent(r.id)}` : "";
    const playUrl = !vide(r.id) ? `${PLAY_BASE_URL}/sortie?id=${encodeURIComponent(r.id)}` : "";

    const besoinLogoLyrics = urlsParolesPistes.some(Boolean) || Boolean(urlParolesReleaseSeule);
    const urlPochette = urlMedia(r.coverUrl);

    const [imgPochette, logoLyrics, logoLink, logoPlay] = await Promise.all([
        urlPochette ? chargerImage(urlPochette) : Promise.resolve(null),
        besoinLogoLyrics ? chargerLogo(LYRICS_LOGO_URL) : Promise.resolve(null),
        linkUrl ? chargerLogo(LINK_LOGO_URL) : Promise.resolve(null),
        playUrl ? chargerLogo(PLAY_LOGO_URL) : Promise.resolve(null)
    ]);

    const [qrParolesPistes, qrParolesRelease, qrLink, qrPlay] = await Promise.all([
        Promise.all(urlsParolesPistes.map(u => (u ? creerImageQr(u, { logo: logoLyrics }) : null))),
        urlParolesReleaseSeule ? creerImageQr(urlParolesReleaseSeule, { logo: logoLyrics }) : null,
        linkUrl ? creerImageQr(linkUrl, { logo: logoLink }) : null,
        playUrl ? creerImageQr(playUrl, { logo: logoPlay }) : null
    ]);

    ecrire(r.title || "Sans titre", { taille: 20, gras: true });
    if (r.versionLine) ecrire(r.versionLine, { taille: 12, couleur: [208, 17, 89] });
    ecrire([r.artistName, texte(r.feats) && `feat. ${texte(r.feats)}`].filter(Boolean).join(" "), { taille: 13 });
    y += 4;

    if (urlPochette) {
        const cote = 100;
        place(cote + 7);
        const x = M + (LARGEUR - cote) / 2;
        if (imgPochette) {
            const k = cote / Math.max(imgPochette.w, imgPochette.h);
            doc.addImage(imgPochette.data, "JPEG", x + (cote - imgPochette.w * k) / 2, y + (cote - imgPochette.h * k) / 2, imgPochette.w * k, imgPochette.h * k);
        } else {
            doc.setDrawColor(203, 213, 225);
            doc.rect(x, y, cote, cote);
            doc.setFontSize(9);
            doc.setTextColor(100, 116, 139);
            doc.textWithLink("Image non récupérable (ouvrir le lien)", x + 5, y + cote / 2, { url: urlPochette });
        }
        doc.setFontSize(9);
        doc.setTextColor(100, 116, 139);
        doc.text("Pochette", x + cote / 2, y + cote + 4.5, { align: "center" });
        y += cote + 7;
    }

    section("Informations générales", r, IDENTITE);
    section("Dates", r, DATES);
    section("Distribution", r, DIFFUSION);
    section("Visuels", r, VISUELS);

    const clesPremiere = Object.keys(r).filter(k => /premiere/i.test(k) && !EXCLUS.includes(k));
    const dejaVus = new Set([...IDENTITE, ...DATES, ...DIFFUSION, ...VISUELS, ...clesPremiere, ...EXCLUS,
        "tracks", "streamingLinks", "extraJson"]);
    const clesLiens = Object.keys(r).filter(k => !dejaVus.has(k) && /Url$/.test(k));
    const nomsLiens = new Set(clesLiens.filter(k => !vide(r[k])).map(k => urlMedia(r[k])));
    if (clesLiens.some(k => !vide(r[k])) || Object.values(liens).some(v => !vide(v))) {
        titreSection("Liens");
        clesLiens.forEach(k => champ(k, r[k]));
        Object.entries(liens).forEach(([k, v]) => {
            if (!vide(v) && !nomsLiens.has(urlMedia(v))) champ(k.endsWith("Url") ? k : k + "Url", v);
        });
    }

    if (pistes.length) {
        titreSection(`Pistes (${pistes.length})`);
        pistes.forEach((t, i) => {
            place(18);
            y += 2;
            ecrire(`${i + 1}. ${t.title || t.name || "Sans titre"}`, { taille: 12, gras: true });
            y += 1.5;
            const ordre = ["versionLine", "artistName", "artists", "feats", "isrc"];
            const cles = [...ordre, ...Object.keys(t).filter(k => !ordre.includes(k) && !["title", "appleCredits", ...EXCLUS].includes(k))];
            cles.filter(k => !vide(t[k])).forEach(k => champ(k, t[k]));
            if (!vide(t.appleCredits)) champ("appleCredits", t.appleCredits);
            if (urlsParolesPistes[i]) {
                y += 1;
                afficherBlocQrLyrics(urlsParolesPistes[i], qrParolesPistes[i]);
            }
            y += 3;
        });
    } else if (urlParolesReleaseSeule) {
        place(16 + mesurerBlocLyrics(urlParolesReleaseSeule).hauteurBloc + 2);
        titreSection("Paroles");
        afficherBlocQrLyrics(urlParolesReleaseSeule, qrParolesRelease);
    }

    section("Première", r, clesPremiere);
    section("Autres informations", r, Object.keys(r).filter(k => !dejaVus.has(k) && !/Url$/.test(k)));

    afficherQrCodesFin([
        {
            titre: "Morgann Music Link",
            sousTitre: "Toutes les plateformes de streaming",
            url: linkUrl,
            qr: qrLink
        },
        {
            titre: "Morgann Music Play",
            sousTitre: "Écouter sur Morgann Music Play",
            url: playUrl,
            qr: qrPlay
        }
    ]);

    const total = doc.getNumberOfPages();
    for (let p = 1; p <= total; p++) {
        doc.setPage(p);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.setTextColor(148, 163, 184);
        doc.text(`Morgann Music CP — Fiche sortie générée le ${new Date().toLocaleDateString("fr-FR")}`, M, 291);
        doc.text(`${p} / ${total}`, 210 - M, 291, { align: "right" });
    }
    return doc.output("blob");
}

export function enregistrerBlob(blob, nom) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = nom;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export async function telechargerPdfSortie(release) {
    enregistrerBlob(await creerPdfSortie(release), `${nomFichierSortie(release)}.pdf`);
}

export async function telechargerZipSorties(releases, progression = () => { }) {
    await chargerScript(JSZIP_URL);
    const zip = new window.JSZip();
    const noms = new Set();
    const echecs = [];
    for (let i = 0; i < releases.length; i++) {
        progression(i + 1, releases.length);
        try {
            const pdf = await creerPdfSortie(releases[i]);
            const base = nomFichierSortie(releases[i]);
            let nom = base;
            for (let n = 2; noms.has(nom.toLowerCase()); n++) nom = `${base} (${n})`;
            noms.add(nom.toLowerCase());
            zip.file(`${nom}.pdf`, pdf);
        } catch (err) {
            console.error("PDF impossible :", releases[i].id, err);
            echecs.push(nomFichierSortie(releases[i]));
        }
    }
    if (!noms.size) throw new Error("Aucun PDF n'a pu être créé.");
    const blob = await zip.generateAsync({ type: "blob" });
    enregistrerBlob(blob, `sorties-mmcp-${new Date().toISOString().slice(0, 10)}.zip`);
    return echecs;
}