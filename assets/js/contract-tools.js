import { normalizeTextAnnotation, wrapTextLines } from "./contract-text.js";

export { TextAnnotationManager } from "./contract-text.js";

const API_BASE = "https://api.worker.mm-cp.uk";
const PDF_JS_URL = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js";
const PDF_JS_WORKER_URL = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js";
const PDF_LIB_URL = "https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js";
const scripts = new Map();

function loadScript(src) {
  if (!scripts.has(src)) {
    scripts.set(src, new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.onload = resolve;
      script.onerror = () => {
        scripts.delete(src);
        script.remove();
        reject(new Error(`Bibliothèque indisponible : ${src}`));
      };
      document.head.appendChild(script);
    }));
  }
  return scripts.get(src);
}

async function loadPdfJs() {
  await loadScript(PDF_JS_URL);
  if (!window.pdfjsLib) throw new Error("PDF.js n'a pas pu être initialisé");
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_JS_WORKER_URL;
  return window.pdfjsLib;
}

async function loadPdfLib() {
  await loadScript(PDF_LIB_URL);
  if (!window.PDFLib) throw new Error("pdf-lib n'a pas pu être initialisé");
  return window.PDFLib;
}

export function getSigningToken(location = window.location) {
  const queryToken = new URLSearchParams(location.search).get("token");
  if (queryToken) return queryToken;
  const signatureMatch = location.pathname.match(/\/signature\/([A-Za-z0-9_-]+)\/?$/);
  if (signatureMatch) return signatureMatch[1];
  const shortMatch = location.pathname.match(/^\/contrat\/([A-Za-z0-9_-]+)\/?$/);
  return shortMatch ? shortMatch[1] : "";
}

export async function contractFetch(path, { auth = null, method = "GET", body = null, headers = {} } = {}) {
  const requestHeaders = { ...headers };
  if (auth?.currentUser) {
    const token = await auth.currentUser.getIdToken();
    requestHeaders.Authorization = `Bearer ${token}`;
  }
  let requestBody = body;
  if (body && typeof body === "object" && !(body instanceof FormData) && !(body instanceof Blob)) {
    requestHeaders["Content-Type"] = "application/json";
    requestBody = JSON.stringify(body);
  }
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: requestHeaders,
    body: requestBody,
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const error = new Error(data.error || `Erreur ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return response;
}

export async function contractJson(path, options = {}) {
  const response = await contractFetch(path, options);
  return response.json();
}

export async function contractBlob(path, options = {}) {
  const response = await contractFetch(path, options);
  return response.blob();
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Impossible de lire l'image"));
    reader.readAsDataURL(blob);
  });
}

export async function pngFileToDataUrl(file) {
  if (!file) throw new Error("Sélectionnez une image PNG");
  if (file.size > 2 * 1024 * 1024) throw new Error("Image PNG trop volumineuse (2 Mo maximum)");
  const isPng = file.type === "image/png" || /\.png$/i.test(file.name || "");
  if (!isPng) throw new Error("Seules les images PNG sont acceptées");
  const dataUrl = await blobToDataUrl(file);
  if (!dataUrl.startsWith("data:image/png")) throw new Error("Le fichier n'est pas une image PNG valide");
  return dataUrl;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function clampPlacement(placement) {
  const width = clamp(Number(placement.width) || 0.28, 0.02, 1);
  const height = clamp(Number(placement.height) || 0.12, 0.02, 1);
  return {
    page: Math.max(1, Math.round(Number(placement.page) || 1)),
    x: clamp(Number(placement.x) || 0, 0, 1 - width),
    y: clamp(Number(placement.y) || 0, 0, 1 - height),
    width,
    height,
  };
}

export async function renderPdfPages(pdfBytes, container, { onPage = null, scale = 1.25, lastPageOnly = false } = {}) {
  const pdfjsLib = await loadPdfJs();
  const pdf = await pdfjsLib.getDocument({ data: pdfBytes.slice(0) }).promise;
  container.innerHTML = "";
  const pages = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale });
    const pageElement = document.createElement("div");
    pageElement.className = "contract-pdf-page";
    if (lastPageOnly && pageNumber !== pdf.numPages) pageElement.classList.add("contract-hidden");
    pageElement.dataset.pageNumber = String(pageNumber);
    pageElement.style.aspectRatio = `${viewport.width} / ${viewport.height}`;
    pageElement.style.maxWidth = `${Math.round(viewport.width)}px`;

    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    canvas.className = "contract-pdf-canvas";
    const layer = document.createElement("div");
    layer.className = "contract-signature-layer";
    pageElement.append(canvas, layer);
    container.appendChild(pageElement);

    await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
    const entry = { pageNumber, page, pageElement, layer, viewport };
    pages.push(entry);
    if (onPage) await onPage(entry);
  }
  return { pdf, pages };
}

export function setupPdfReader(container, button) {
  let showingAll = false;

  const getPages = () => Array.from(container.querySelectorAll(".contract-pdf-page"));
  const scrollToPage = index => {
    const pages = getPages();
    const page = pages[index < 0 ? pages.length + index : index];
    page?.scrollIntoView?.({ behavior: "auto", block: "start" });
  };
  const update = () => {
    const pages = getPages();
    pages.forEach((page, index) => {
      page.classList.toggle("contract-hidden", !showingAll && index !== pages.length - 1);
    });
    button.disabled = pages.length < 2;
    button.classList.toggle("contract-hidden", pages.length < 2);
    button.textContent = showingAll ? "Afficher la dernière page" : "Lire le contrat en entier";
    button.setAttribute("aria-pressed", String(showingAll));
  };
  const showAll = ({ scroll = true } = {}) => {
    showingAll = true;
    update();
    if (scroll) scrollToPage(0);
  };
  const showLast = ({ scroll = true } = {}) => {
    showingAll = false;
    update();
    if (scroll) scrollToPage(-1);
  };

  button.onclick = () => {
    if (showingAll) showLast();
    else showAll();
  };
  update();

  return { showAll, showLast };
}

function setElementPlacement(element, placement) {
  element._placement = { ...placement };
  element.style.left = `${placement.x * 100}%`;
  element.style.top = `${placement.y * 100}%`;
  element.style.width = `${placement.width * 100}%`;
  element.style.height = `${placement.height * 100}%`;
  const pageElement = element.closest(".contract-pdf-page");
  if (pageElement) pageElement.dataset.activeSignaturePage = String(placement.page);
}

export function createSignatureElement(container, {
  src,
  placement,
  type = "user",
  interactive = true,
  onChange = null,
  lastPageOnly = false,
}) {
  const initial = clampPlacement(placement || { page: 1, x: 0.62, y: 0.78, width: 0.28, height: 0.12 });
  if (lastPageOnly) {
    const pageCount = container.querySelectorAll(".contract-pdf-page").length;
    if (pageCount) initial.page = pageCount;
  }
  let pageElement = container.querySelector(`.contract-pdf-page[data-page-number="${initial.page}"]`);
  if (!pageElement) pageElement = container.querySelector(".contract-pdf-page");
  if (!pageElement) throw new Error("Le PDF n'a pas de page à afficher");
  const actualPlacement = { ...initial, page: Number(pageElement.dataset.pageNumber) };
  const layer = pageElement.querySelector(".contract-signature-layer");
  const element = document.createElement("div");
  element.className = `contract-signature contract-signature-${type}`;
  element.dataset.signatureType = type;
  const image = document.createElement("img");
  image.src = src;
  image.alt = type === "admin" ? "Signature administrateur" : "Signature du client";
  image.draggable = false;
  element.appendChild(image);
  layer.appendChild(element);
  setElementPlacement(element, actualPlacement);

  if (!interactive) {
    element.style.pointerEvents = "none";
    return { element, getPlacement: () => ({ ...element._placement }) };
  }

  element.addEventListener("pointerdown", event => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.preventDefault();
    element.setPointerCapture(event.pointerId);
    element.style.zIndex = "20";
    const rect = pageElement.getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    const start = { ...element._placement };

    const move = moveEvent => {
      const next = clampPlacement({
        ...start,
        x: start.x + (moveEvent.clientX - startX) / rect.width,
        y: start.y + (moveEvent.clientY - startY) / rect.height,
      });
      setElementPlacement(element, next);
      if (onChange) onChange(next, element);
    };
    const end = () => {
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", end);
      element.removeEventListener("pointercancel", end);
      if (onChange) onChange({ ...element._placement }, element);
    };
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", end);
    element.addEventListener("pointercancel", end);
  });

  return { element, getPlacement: () => ({ ...element._placement }) };
}

export function setupSignaturePad(canvas) {
  const context = canvas.getContext("2d");
  let drawing = false;
  let hasDrawn = false;

  const configureContext = () => {
    const rect = canvas.getBoundingClientRect();
    const displayWidth = rect.width || canvas.width;
    const displayHeight = rect.height || canvas.height;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = "#111827";
    context.lineWidth = 3 * Math.max(canvas.width / displayWidth, canvas.height / displayHeight);
  };
  const resize = () => {
    if (hasDrawn) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width && rect.height) {
      const ratio = Math.min(globalThis.devicePixelRatio || 1, 3);
      const width = Math.max(640, Math.round(rect.width * ratio));
      const height = Math.max(220, Math.round(rect.height * ratio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
    }
    configureContext();
  };
  resize();

  const point = event => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * canvas.width / rect.width,
      y: (event.clientY - rect.top) * canvas.height / rect.height,
    };
  };
  const start = event => {
    event.preventDefault();
    drawing = true;
    canvas.setPointerCapture(event.pointerId);
    const p = point(event);
    context.beginPath();
    context.moveTo(p.x, p.y);
    context.lineTo(p.x + 0.01, p.y + 0.01);
    context.stroke();
    hasDrawn = true;
  };
  const move = event => {
    if (!drawing) return;
    event.preventDefault();
    const p = point(event);
    context.lineTo(p.x, p.y);
    context.stroke();
  };
  const end = event => {
    if (!drawing) return;
    drawing = false;
    context.closePath();
    if (canvas.hasPointerCapture?.(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  };
  canvas.addEventListener("pointerdown", start);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);

  return {
    clear() {
      context.clearRect(0, 0, canvas.width, canvas.height);
      hasDrawn = false;
    },
    isEmpty() { return !hasDrawn; },
    resize,
    toPngDataUrl() { return canvas.toDataURL("image/png"); },
    async toPngBlob() {
      return new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    },
  };
}

function dataUrlBytes(dataUrl) {
  const match = /^data:image\/png;base64,(.+)$/i.exec(String(dataUrl || ""));
  if (!match) throw new Error("Signature PNG invalide");
  const binary = atob(match[1]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function pdfSafeText(value) {
  return String(value ?? "").replace(/[^\x20-\x7E\u00A0-\u00FF\n]/g, "?");
}

function drawTextAnnotation(page, value, { font, boldFont, rgb }) {
  const annotation = normalizeTextAnnotation(value);
  const { width, height } = page.getSize();
  const boxWidth = annotation.width * width;
  const boxHeight = annotation.height * height;
  const selectedFont = annotation.bold ? boldFont : font;
  const red = parseInt(annotation.color.slice(1, 3), 16) / 255;
  const green = parseInt(annotation.color.slice(3, 5), 16) / 255;
  const blue = parseInt(annotation.color.slice(5, 7), 16) / 255;
  const color = rgb(red, green, blue);
  const safeText = pdfSafeText(annotation.text);
  let fontSize = annotation.fontSize * height;
  let lines = [];

  for (let attempt = 0; attempt < 10; attempt++) {
    lines = wrapTextLines(safeText, selectedFont, fontSize, boxWidth);
    if (lines.length * fontSize * 1.2 <= boxHeight || fontSize <= 6) break;
    fontSize = Math.max(6, fontSize - 1);
  }
  const lineHeight = fontSize * 1.2;
  const maxLines = Math.max(1, Math.floor(boxHeight / lineHeight));
  lines = lines.slice(0, maxLines);
  const x = annotation.x * width;
  let y = height - annotation.y * height - fontSize;
  for (const line of lines) {
    if (line) page.drawText(line, { x, y, size: fontSize, font: selectedFont, color });
    y -= lineHeight;
  }
}

export async function generateSignedPdf(pdfBytes, signatures, textAnnotations = []) {
  if (!signatures.length) throw new Error("Ajoutez au moins une signature");
  const { PDFDocument, StandardFonts, rgb } = await loadPdfLib();
  const document = await PDFDocument.load(pdfBytes.slice(0));
  const lastPageNumber = document.getPageCount();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const boldFont = await document.embedFont(StandardFonts.HelveticaBold);
  for (const signature of signatures) {
    const placement = { ...clampPlacement(signature.placement), page: lastPageNumber };
    const page = document.getPage(placement.page - 1);
    if (!page) throw new Error(`La page ${placement.page} est introuvable dans le PDF`);
    const image = await document.embedPng(dataUrlBytes(signature.dataUrl));
    const { width, height } = page.getSize();
    const boxWidth = placement.width * width;
    const boxHeight = placement.height * height;
    const scale = Math.min(boxWidth / image.width, boxHeight / image.height);
    const drawWidth = image.width * scale;
    const drawHeight = image.height * scale;
    page.drawImage(image, {
      x: placement.x * width + (boxWidth - drawWidth) / 2,
      y: height - (placement.y + placement.height) * height + (boxHeight - drawHeight) / 2,
      width: drawWidth,
      height: drawHeight,
    });
  }
  for (const annotation of textAnnotations) {
    const normalized = { ...normalizeTextAnnotation(annotation), page: lastPageNumber };
    const page = document.getPage(normalized.page - 1);
    if (!page) throw new Error(`La page ${normalized.page} est introuvable dans le PDF`);
    drawTextAnnotation(page, normalized, { font, boldFont, rgb });
  }
  document.setProducer("Morgann Music CP");
  document.setModificationDate(new Date());
  const bytes = await document.save();
  return new Blob([bytes], { type: "application/pdf" });
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function contractStatusLabel(status) {
  return ({
    draft: "Brouillon",
    admin_signed: "Signature admin",
    user_signed: "En attente de validation",
    completed: "Signé et finalisé",
  })[status] || status || "Brouillon";
}
