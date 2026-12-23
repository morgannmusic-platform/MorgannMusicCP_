// Fiche PDF d'une sortie et export ZIP (partagé par sortie.html et sorties.html)
import { auth } from "/assets/js/firebase.js";

const WORKER_URL = "https://api.worker.mm-cp.uk";
const JSPDF_URL = "https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.min.js";
const JSZIP_URL = "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js";

const scripts = new Map();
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
    audioFileUrl: "audioUrl", fileUrl: "audioUrl", lyrics: "lyricsText"
};

const IDENTITE = ["id", "title", "versionLine", "artistName", "feats", "type", "format", "status", "rejectedReason",
    "upc", "isrc", "catalogNumber", "label", "primaryGenre", "secondaryGenre", "language", "licenceType",
    "explicit", "isInstrumental", "dolbyAtmos", "copyrightLineC", "copyrightLineP", "stdCopyright", "userUid"];
const DATES = ["releaseDate", "originalReleaseDate", "preorderDate", "exactTime", "timezone", "createdAt", "updatedAt"];
const DIFFUSION = ["territories", "countries", "platforms", "selectedPlatforms", "manualPlatforms",
    "additionalDeliveries", "showOnMmcpCatalog"];
const VISUELS = ["coverUrl", "pochetteHauteDefinition", "animatedCoverUrl", "appleMotion11", "appleMotion34"];
// Jamais écrits dans le PDF : mot de passe (document partageable)
const EXCLUS = ["premierePassword"];

const vide = v => v === null || v === undefined || v === "" ||
    (Array.isArray(v) && !v.length) || (typeof v === "object" && !Object.keys(v).length);

// Fusionne les doublons camelCase / snake_case renvoyés par l'API
function normaliser(obj) {
    const out = {};
    for (const [cle, valeur] of Object.entries(obj || {})) {
        let k = cle.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
        k = ALIAS[k] || k;
        if (vide(out[k])) out[k] = valeur;
    }
    return out;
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

// Les polices intégrées au PDF ne gèrent que l'alphabet latin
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

    const ecrire = (s, { x = M, taille = 10, gras = false, couleur = [15, 23, 42], lien = "" } = {}) => {
        doc.setFont("helvetica", gras ? "bold" : "normal");
        doc.setFontSize(taille);
        const interligne = taille * 0.46;
        for (const ligne of doc.splitTextToSize(nettoyer(s), M + LARGEUR - x)) {
            place(interligne);
            doc.setTextColor(...couleur);
            if (lien) doc.textWithLink(ligne, x, y + interligne - 1, { url: lien });
            else doc.text(ligne, x, y + interligne - 1);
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
        const s = media ? urlMedia(valeur) : texte(valeur);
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

    ecrire(r.title || "Sans titre", { taille: 20, gras: true });
    if (r.versionLine) ecrire(r.versionLine, { taille: 12, couleur: [208, 17, 89] });
    ecrire([r.artistName, texte(r.feats) && `feat. ${texte(r.feats)}`].filter(Boolean).join(" "), { taille: 13 });
    y += 4;

    // Pochettes
    const pochettes = [["Pochette", urlMedia(r.coverUrl)], ["Pochette HD", urlMedia(r.pochetteHauteDefinition)]]
        .filter(([, url], i, liste) => url && liste.findIndex(p => p[1] === url) === i);
    const images = await Promise.all(pochettes.map(async ([nom, url]) => ({ nom, url, img: await chargerImage(url) })));
    if (images.length) {
        const cote = images.length > 1 ? (LARGEUR - 6) / 2 : 100;
        place(cote + 7);
        images.forEach(({ nom, url, img }, i) => {
            const x = images.length > 1 ? M + i * (cote + 6) : M + (LARGEUR - cote) / 2;
            if (img) {
                const k = cote / Math.max(img.w, img.h);
                doc.addImage(img.data, "JPEG", x + (cote - img.w * k) / 2, y + (cote - img.h * k) / 2, img.w * k, img.h * k);
            } else {
                doc.setDrawColor(203, 213, 225);
                doc.rect(x, y, cote, cote);
                doc.setFontSize(9);
                doc.setTextColor(100, 116, 139);
                doc.textWithLink("Image non récupérable (ouvrir le lien)", x + 5, y + cote / 2, { url });
            }
            doc.setFontSize(9);
            doc.setTextColor(100, 116, 139);
            doc.text(nom, x + cote / 2, y + cote + 4.5, { align: "center" });
        });
        y += cote + 7;
    }

    const liens = { ...(lireJson(r.streamingLinks) || {}) };
    const tracks = lireJson(r.tracks);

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

    if (Array.isArray(tracks) && tracks.length) {
        titreSection(`Pistes (${tracks.length})`);
        tracks.forEach((brut, i) => {
            const t = normaliser(brut);
            place(18);
            y += 2;
            ecrire(`${i + 1}. ${t.title || "Sans titre"}`, { taille: 12, gras: true });
            y += 1.5;
            const ordre = ["versionLine", "artistName", "artists", "feats", "isrc"];
            const cles = [...ordre, ...Object.keys(t).filter(k => !ordre.includes(k) && !["title", "lyricsText", "appleCredits"].includes(k))];
            cles.filter(k => !vide(t[k])).forEach(k => champ(k, t[k]));
            if (!vide(t.appleCredits)) champ("appleCredits", t.appleCredits);
            if (!vide(t.lyricsText)) {
                place(12);
                ecrire("Paroles", { taille: 9, gras: true, couleur: [100, 116, 139] });
                y += 1;
                ecrire(texte(t.lyricsText), { taille: 9.5 });
            }
            y += 3;
        });
    }

    section("Première", r, clesPremiere);
    section("Autres informations", r, Object.keys(r).filter(k => !dejaVus.has(k) && !/Url$/.test(k)));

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

// Renvoie la liste des sorties dont le PDF n'a pas pu être créé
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
