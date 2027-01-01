const DEFAULT_COLOR = "#111827";

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function makeId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `text-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function normalizeTextAnnotation(value = {}, index = 0) {
  const input = value && typeof value === "object" ? value : {};
  const width = clamp(Number(input.width) || 0.42, 0.04, 1);
  const height = clamp(Number(input.height) || 0.08, 0.03, 1);
  const color = String(input.color || DEFAULT_COLOR).toLowerCase();
  return {
    id: String(input.id || `text-${index + 1}`).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80),
    text: String(input.text ?? "").replace(/\r\n?/g, "\n").slice(0, 500),
    page: Math.max(1, Math.min(1000, Math.round(Number(input.page) || 1))),
    x: clamp(Number(input.x) || 0, 0, 1 - width),
    y: clamp(Number(input.y) || 0, 0, 1 - height),
    width,
    height,
    fontSize: clamp(Number(input.fontSize) || 0.025, 0.008, 0.12),
    color: /^#[0-9a-f]{6}$/.test(color) ? color : DEFAULT_COLOR,
    bold: input.bold === true || input.bold === 1 || input.bold === "true",
    owner: input.owner === "user" ? "user" : "admin",
  };
}

function updateTextFont(element) {
  const annotation = element._annotation;
  const content = element.querySelector(".contract-text-annotation-content");
  const page = element.closest(".contract-pdf-page");
  const pageHeight = page?.getBoundingClientRect().height || 600;
  if (content && annotation) content.style.fontSize = `${Math.max(8, annotation.fontSize * pageHeight)}px`;
}

function updateTextElement(element, value) {
  const annotation = normalizeTextAnnotation(value);
  element._annotation = annotation;
  element.dataset.annotationId = annotation.id;
  element.style.left = `${annotation.x * 100}%`;
  element.style.top = `${annotation.y * 100}%`;
  element.style.width = `${annotation.width * 100}%`;
  element.style.height = `${annotation.height * 100}%`;
  const content = element.querySelector(".contract-text-annotation-content");
  if (content) {
    if (content.textContent !== annotation.text) content.textContent = annotation.text;
    content.style.color = annotation.color;
    content.style.fontWeight = annotation.bold ? "700" : "400";
  }
  updateTextFont(element);
}

export function createTextAnnotationElement(container, value, {
  interactive = true,
  onChange = null,
  onSelect = null,
} = {}) {
  const initial = normalizeTextAnnotation(value);
  let pageElement = container.querySelector(`.contract-pdf-page[data-page-number="${initial.page}"]`);
  if (!pageElement) pageElement = container.querySelector(".contract-pdf-page");
  if (!pageElement) throw new Error("Le PDF n'a pas de page à afficher");
  const annotation = normalizeTextAnnotation({ ...initial, page: Number(pageElement.dataset.pageNumber) });
  const layer = pageElement.querySelector(".contract-signature-layer");
  const element = document.createElement("div");
  element.className = "contract-text-annotation";
  element.tabIndex = 0;
  element.setAttribute("role", "button");
  element.setAttribute("aria-label", `Texte : ${annotation.text}`);
  const content = document.createElement("div");
  content.className = "contract-text-annotation-content";
  content.dir = "auto";
  element.appendChild(content);
  const resizeHandle = document.createElement("span");
  resizeHandle.className = "contract-text-resize-handle";
  resizeHandle.setAttribute("aria-hidden", "true");
  if (interactive) element.appendChild(resizeHandle);
  layer.appendChild(element);
  updateTextElement(element, annotation);

  const observer = typeof ResizeObserver !== "undefined"
    ? new ResizeObserver(() => updateTextFont(element))
    : null;
  observer?.observe(pageElement);
  const select = () => onSelect?.({ ...element._annotation });
  const emit = () => onChange?.({ ...element._annotation });
  const update = next => updateTextElement(element, {
    ...next,
    id: element._annotation.id,
    owner: element._annotation.owner,
  });
  const destroy = () => {
    observer?.disconnect();
    element.remove();
  };

  if (!interactive) {
    element.addEventListener("click", select);
    element.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        select();
      }
    });
    return { element, getAnnotation: () => ({ ...element._annotation }), update, destroy };
  }

  element.addEventListener("pointerdown", event => {
    if (event.target.closest?.(".contract-text-resize-handle")) return;
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.preventDefault();
    select();
    element.setPointerCapture?.(event.pointerId);
    const rect = pageElement.getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    const start = { ...element._annotation };
    const move = moveEvent => {
      const next = normalizeTextAnnotation({
        ...start,
        x: start.x + (moveEvent.clientX - startX) / rect.width,
        y: start.y + (moveEvent.clientY - startY) / rect.height,
      });
      updateTextElement(element, next);
      emit();
    };
    const end = endEvent => {
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", end);
      element.removeEventListener("pointercancel", end);
      if (element.hasPointerCapture?.(endEvent.pointerId)) element.releasePointerCapture(endEvent.pointerId);
      emit();
    };
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", end);
    element.addEventListener("pointercancel", end);
  });

  resizeHandle.addEventListener("pointerdown", event => {
    event.preventDefault();
    event.stopPropagation();
    select();
    resizeHandle.setPointerCapture?.(event.pointerId);
    const rect = pageElement.getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    const start = { ...element._annotation };
    const move = moveEvent => {
      const next = normalizeTextAnnotation({
        ...start,
        width: start.width + (moveEvent.clientX - startX) / rect.width,
        height: start.height + (moveEvent.clientY - startY) / rect.height,
      });
      updateTextElement(element, next);
      emit();
    };
    const end = endEvent => {
      resizeHandle.removeEventListener("pointermove", move);
      resizeHandle.removeEventListener("pointerup", end);
      resizeHandle.removeEventListener("pointercancel", end);
      if (resizeHandle.hasPointerCapture?.(endEvent.pointerId)) resizeHandle.releasePointerCapture(endEvent.pointerId);
      emit();
    };
    resizeHandle.addEventListener("pointermove", move);
    resizeHandle.addEventListener("pointerup", end);
    resizeHandle.addEventListener("pointercancel", end);
  });

  element.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      select();
      return;
    }
    const directions = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] };
    if (!directions[event.key]) return;
    event.preventDefault();
    const [dx, dy] = directions[event.key];
    const next = normalizeTextAnnotation({
      ...element._annotation,
      x: element._annotation.x + dx,
      y: element._annotation.y + dy,
    });
    updateTextElement(element, next);
    emit();
  });

  return { element, getAnnotation: () => ({ ...element._annotation }), update, destroy };
}

export class TextAnnotationManager {
  constructor(container, { onChange = () => {}, onSelect = () => {}, canEdit = () => true, lastPageOnly = false } = {}) {
    this.container = container;
    this.onChange = onChange;
    this.onSelect = onSelect;
    this.canEdit = canEdit;
    this.lastPageOnly = lastPageOnly;
    this.annotations = [];
    this.elements = new Map();
    this.selectedId = null;
    this.enabled = true;
  }

  normalizeAnnotation(value, index = 0) {
    const annotation = normalizeTextAnnotation(value, index);
    if (this.lastPageOnly) {
      const pageCount = this.container.querySelectorAll(".contract-pdf-page").length;
      if (pageCount) annotation.page = pageCount;
    }
    return annotation;
  }

  setAnnotations(values) {
    this.annotations = (Array.isArray(values) ? values : []).map((value, index) => this.normalizeAnnotation(value, index));
    this.selectedId = null;
    this.render();
  }

  render() {
    for (const created of this.elements.values()) created.destroy();
    this.elements.clear();
    for (const annotation of this.annotations) {
      const created = createTextAnnotationElement(this.container, annotation, {
        interactive: this.enabled && this.canEdit(annotation),
        onChange: updated => this.change(updated),
        onSelect: () => this.select(annotation.id),
      });
      this.elements.set(annotation.id, created);
    }
    this.updateSelection();
  }

  updateSelection() {
    for (const [id, created] of this.elements) {
      created.element.classList.toggle("selected", id === this.selectedId);
    }
  }

  select(id) {
    this.selectedId = id;
    this.updateSelection();
    const annotation = this.annotations.find(item => item.id === id);
    this.onSelect(annotation ? { ...annotation } : null);
  }

  getSelected() {
    const annotation = this.annotations.find(item => item.id === this.selectedId);
    return annotation ? { ...annotation } : null;
  }

  getAnnotations() {
    return this.annotations.map(annotation => ({ ...annotation }));
  }

  change(updated) {
    const index = this.annotations.findIndex(annotation => annotation.id === updated.id);
    if (index < 0) return;
    const previous = this.annotations[index];
    const annotation = this.normalizeAnnotation({ ...updated, id: previous.id, owner: previous.owner });
    this.annotations[index] = annotation;
    if (annotation.page !== previous.page) {
      this.render();
      this.select(annotation.id);
    } else {
      this.elements.get(annotation.id)?.update(annotation);
    }
    this.onChange(this.getAnnotations());
  }

  update(id, patch) {
    const current = this.annotations.find(annotation => annotation.id === id);
    if (!current || !this.enabled || !this.canEdit(current)) return null;
    const updated = this.normalizeAnnotation({ ...current, ...patch, id: current.id, owner: current.owner });
    this.change(updated);
    return { ...updated };
  }

  add(value) {
    if (!this.enabled) return null;
    const annotation = this.normalizeAnnotation({ ...value, id: value.id || makeId() });
    if (!this.canEdit(annotation)) return null;
    this.annotations.push(annotation);
    this.render();
    this.onChange(this.getAnnotations());
    this.select(annotation.id);
    return { ...annotation };
  }

  remove(id) {
    const current = this.annotations.find(annotation => annotation.id === id);
    if (!current || !this.enabled || !this.canEdit(current)) return false;
    this.annotations = this.annotations.filter(annotation => annotation.id !== id);
    this.selectedId = null;
    this.render();
    this.onChange(this.getAnnotations());
    this.onSelect(null);
    return true;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    this.render();
  }

  destroy() {
    for (const created of this.elements.values()) created.destroy();
    this.elements.clear();
    this.annotations = [];
  }
}

export function wrapTextLines(text, font, fontSize, maxWidth) {
  const fits = value => {
    try { return font.widthOfTextAtSize(value, fontSize) <= maxWidth; }
    catch { return value.length * fontSize * 0.55 <= maxWidth; }
  };
  const lines = [];
  for (const paragraph of String(text || "").split("\n")) {
    if (!paragraph) {
      lines.push("");
      continue;
    }
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (fits(candidate)) {
        line = candidate;
        continue;
      }
      if (line) {
        lines.push(line);
        line = "";
      }
      let rest = word;
      while (rest && !fits(rest)) {
        let part = "";
        for (const character of rest) {
          if (fits(part + character)) part += character;
          else break;
        }
        if (!part) part = rest[0];
        lines.push(part);
        rest = rest.slice(part.length);
      }
      line = rest;
    }
    if (line) lines.push(line);
  }
  return lines.length ? lines : [""];
}
