const { entrypoints } = require("uxp");
const { app, core } = require("photoshop");
const { localFileSystem, formats } = require("uxp").storage;

const state = {
  images: [],
  backgroundFile: null,
  backgroundImage: null,
  draggedIndex: -1,
  lastCanvas: null,
  busy: false,
};

const elements = {};
[
  "status", "footerStatus", "imageList", "previewCanvas", "previewWrap",
  "columns", "gap", "margin", "radius", "backgroundColor", "backgroundName",
  "docWidth", "docHeight", "exportFormat", "quality", "exportName", "exportDpi", "exportPreview",
  "qualityField", "createButton", "exportButton", "undoButton", "redoButton",
].forEach((id) => { elements[id] = document.getElementById(id); });

entrypoints.setup({
  panels: {
    rwPhotoCollage: {
      show() { renderPreview(); },
    },
  },
});

function setStatus(message, isError = false) {
  elements.status.textContent = message;
  elements.footerStatus.textContent = message;
  elements.footerStatus.style.color = isError ? "#ff9385" : "";
}

function safeNumber(input, fallback, min, max) {
  const number = Number(input.value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

function dimensions() {
  return {
    width: safeNumber(elements.docWidth, 2400, 100, 30000),
    height: safeNumber(elements.docHeight, 3000, 100, 30000),
  };
}

function makeImageElement(file) {
  return file.read({ format: formats.binary }).then((contents) => new Promise((resolve, reject) => {
    const extension = file.name.split(".").pop().toLowerCase();
    const mimeTypes = {
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      png: "image/png",
      webp: "image/webp",
      bmp: "image/bmp",
      gif: "image/gif",
    };
    const mimeType = mimeTypes[extension];
    if (!mimeType) {
      reject(new Error(`„${file.name}“ wird für Vorschau und Collage nicht unterstützt. Bitte JPG, PNG, WebP, BMP oder GIF verwenden.`));
      return;
    }
    let bytes;
    if (contents instanceof ArrayBuffer) {
      bytes = contents;
    } else if (ArrayBuffer.isView(contents)) {
      bytes = contents.buffer.slice(contents.byteOffset, contents.byteOffset + contents.byteLength);
    } else {
      reject(new Error(`Die Bilddaten von „${file.name}“ wurden in einem unerwarteten Format zurückgegeben.`));
      return;
    }
    if (!bytes.byteLength) {
      reject(new Error(`„${file.name}“ ist leer oder konnte nicht gelesen werden.`));
      return;
    }
    const image = new Image();
    const imageBlob = new Blob([bytes], { type: mimeType });
    const imageUrl = URL.createObjectURL(imageBlob);
    image.onload = () => resolve({ image, url: imageUrl });
    image.onerror = () => {
      URL.revokeObjectURL(imageUrl);
      reject(new Error(`„${file.name}“ wurde eingelesen, aber Photoshop kann das Bildformat nicht dekodieren. Bitte als JPG oder PNG speichern und erneut versuchen.`));
    };
    image.src = imageUrl;
  }));
}

async function addFiles(files, replace = false) {
  const selected = Array.from(files || []).filter((file) => /\.(jpe?g|png|webp|bmp|gif)$/i.test(file.name));
  if (!selected.length) {
    setStatus("Keine unterstützten Bilddateien ausgewählt. Unterstützt werden JPG, PNG, WebP, BMP und GIF.", true);
    return;
  }
  const results = await Promise.allSettled(selected.map(async (file) => ({
    file,
    ...await makeImageElement(file),
  })));
  const loadedImages = results
    .filter((result) => result.status === "fulfilled")
    .map((result) => result.value);
  const failures = results
    .filter((result) => result.status === "rejected")
    .map((result) => result.reason && result.reason.message ? result.reason.message : String(result.reason));

  if (replace && loadedImages.length) clearImages();
  state.images.push(...loadedImages);
  renderImageList();
  await renderPreview();

  if (loadedImages.length) {
    setStatus(`${loadedImages.length} von ${selected.length} Bild(ern) geladen. Insgesamt: ${state.images.length}.${failures.length ? ` Fehler: ${failures.join(" ")}` : ""}`, failures.length > 0);
  } else {
    setStatus(`Keines der ${selected.length} ausgewählten Bilder ließ sich laden. ${failures.join(" ") || "Bitte JPG- oder PNG-Dateien auswählen."}`, true);
  }
}

function clearImages() {
  state.images.forEach(({ url }) => URL.revokeObjectURL(url));
  state.images = [];
}

function renderImageList() {
  elements.imageList.replaceChildren();
  state.images.forEach((item, index) => {
    const row = document.createElement("div");
    row.className = "image-row";
    row.draggable = true;
    row.dataset.index = String(index);
    row.addEventListener("dragstart", (event) => {
      state.draggedIndex = index;
      row.classList.add("dragging");
      event.dataTransfer.effectAllowed = "move";
    });
    row.addEventListener("dragend", () => {
      state.draggedIndex = -1;
      row.classList.remove("dragging");
      elements.imageList.querySelectorAll(".drag-over").forEach((node) => node.classList.remove("drag-over"));
    });
    row.addEventListener("dragover", (event) => {
      event.preventDefault();
      row.classList.add("drag-over");
    });
    row.addEventListener("dragleave", () => row.classList.remove("drag-over"));
    row.addEventListener("drop", async (event) => {
      event.preventDefault();
      row.classList.remove("drag-over");
      moveImage(state.draggedIndex, index);
    });

    const thumbnail = document.createElement("img");
    thumbnail.src = item.url;
    thumbnail.alt = "";
    const name = document.createElement("span");
    name.className = "image-name";
    name.textContent = `${index + 1}. ${item.file.name}`;
    name.title = item.file.name;
    const actions = document.createElement("div");
    actions.className = "image-actions";
    const up = makeActionButton("↑", `Bild ${index + 1} nach oben`, () => moveImage(index, index - 1));
    up.disabled = index === 0;
    const down = makeActionButton("↓", `Bild ${index + 1} nach unten`, () => moveImage(index, index + 1));
    down.disabled = index === state.images.length - 1;
    const remove = makeActionButton("×", `Bild ${index + 1} entfernen`, () => removeImage(index));
    remove.classList.add("remove-image");
    actions.append(up, down, remove);
    row.append(thumbnail, name, actions);
    elements.imageList.append(row);
  });
}

function makeActionButton(text, label, handler) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = text;
  button.setAttribute("aria-label", label);
  button.addEventListener("click", handler);
  return button;
}

async function moveImage(from, to) {
  if (from < 0 || to < 0 || from >= state.images.length || to >= state.images.length || from === to) return;
  const [image] = state.images.splice(from, 1);
  state.images.splice(to, 0, image);
  renderImageList();
  await renderPreview();
  setStatus("Bildreihenfolge aktualisiert.");
}

async function removeImage(index) {
  const [image] = state.images.splice(index, 1);
  if (image) URL.revokeObjectURL(image.url);
  renderImageList();
  await renderPreview();
  setStatus("Bild entfernt.");
}

function roundedRectPath(context, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}

function drawCover(context, image, x, y, width, height, radius) {
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const sourceWidth = width / scale;
  const sourceHeight = height / scale;
  const sourceX = (image.naturalWidth - sourceWidth) / 2;
  const sourceY = (image.naturalHeight - sourceHeight) / 2;
  context.save();
  roundedRectPath(context, x, y, width, height, radius);
  context.clip();
  context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, x, y, width, height);
  context.restore();
}

async function renderPreview() {
  const canvas = elements.previewCanvas;
  const context = canvas.getContext("2d");
  const { width, height } = dimensions();
  const previewScale = Math.min(720 / width, 900 / height, 1);
  canvas.width = Math.max(1, Math.round(width * previewScale));
  canvas.height = Math.max(1, Math.round(height * previewScale));
  const scaleX = canvas.width / width;
  const margin = safeNumber(elements.margin, 24, 0, 1000) * scaleX;
  const gap = safeNumber(elements.gap, 18, 0, 500) * scaleX;
  const columns = safeNumber(elements.columns, 3, 1, 12);
  const radius = safeNumber(elements.radius, 0, 0, 300) * scaleX;

  context.fillStyle = elements.backgroundColor.value;
  context.fillRect(0, 0, canvas.width, canvas.height);
  if (state.backgroundImage) {
    const image = state.backgroundImage;
    const scale = Math.max(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
    const sw = canvas.width / scale;
    const sh = canvas.height / scale;
    context.drawImage(image, (image.naturalWidth - sw) / 2, (image.naturalHeight - sh) / 2, sw, sh, 0, 0, canvas.width, canvas.height);
  }

  if (!state.images.length) {
    context.fillStyle = "#ffffff";
    context.font = "16px Arial";
    context.textAlign = "center";
    context.fillText("Bilder auswählen, um die Collage vorzuschauen", canvas.width / 2, canvas.height / 2);
    state.lastCanvas = canvas;
    return;
  }

  const rows = Math.ceil(state.images.length / columns);
  const cellWidth = (canvas.width - 2 * margin - (columns - 1) * gap) / columns;
  const cellHeight = (canvas.height - 2 * margin - (rows - 1) * gap) / rows;
  state.images.forEach(({ image }, index) => {
    const x = margin + (index % columns) * (cellWidth + gap);
    const y = margin + Math.floor(index / columns) * (cellHeight + gap);
    drawCover(context, image, x, y, cellWidth, cellHeight, radius);
  });
  state.lastCanvas = canvas;
}

async function chooseImages(replace) {
  setStatus("Bitte im geöffneten Dialog ein oder mehrere Bilder auswählen.");
  try {
    const files = await localFileSystem.getFileForOpening({
      allowMultiple: true,
      types: ["jpg", "jpeg", "png", "webp", "bmp", "gif"],
    });
    if (!files || (Array.isArray(files) && files.length === 0)) {
      setStatus("Bildauswahl abgebrochen.");
      return;
    }
    setStatus("Bilder werden eingelesen und für die Vorschau vorbereitet …");
    await addFiles(Array.isArray(files) ? files : [files], replace);
  } catch (error) {
    setStatus(`Bildauswahl fehlgeschlagen: ${error.message}`, true);
  }
}

async function chooseBackground() {
  setStatus("Bitte im geöffneten Dialog ein Hintergrundbild auswählen.");
  try {
    const file = await localFileSystem.getFileForOpening({
      allowMultiple: false,
      types: ["jpg", "jpeg", "png", "webp", "bmp", "gif"],
    });
    if (!file) {
      setStatus("Hintergrundbildauswahl abgebrochen.");
      return;
    }
    setStatus("Hintergrundbild wird eingelesen …");
    const loaded = await makeImageElement(file);
    if (state.backgroundUrl) URL.revokeObjectURL(state.backgroundUrl);
    state.backgroundFile = file;
    state.backgroundImage = loaded.image;
    state.backgroundUrl = loaded.url;
    elements.backgroundName.textContent = file.name;
    await renderPreview();
    setStatus("Hintergrundbild geladen.");
  } catch (error) {
    setStatus(`Hintergrundbild konnte nicht geladen werden: ${error.message}`, true);
  }
}

function canvasBytes(canvas, type, quality = 1) {
  const dataUrl = canvas.toDataURL(type, quality);
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function sanitizeExportName(name) {
  return String(name || "")
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "")
    .slice(0, 120);
}

function updateExportPreview() {
  const formatNames = {
    jpeg: "JPEG",
    png: "PNG",
    webp: "WebP",
    tiff: "TIFF",
    psd: "PSD",
    pdf: "PDF",
  };
  const format = elements.exportFormat.value;
  const quality = safeNumber(elements.quality, 90, 1, 100);
  const dpi = safeNumber(elements.exportDpi, 300, 1, 1200);
  elements.qualityField.style.display = format === "jpeg" || format === "webp" || format === "pdf" ? "grid" : "none";
  elements.exportPreview.textContent = `${formatNames[format] || format.toUpperCase()} · ${format === "png" || format === "tiff" || format === "psd" ? "verlustfrei" : `${quality} %`} · ${dpi} DPI`;
}

function createOutputCanvas(imageIndex = null) {
  const { width, height } = dimensions();
  if (width * height > 40000000) {
    throw new Error("Die Collage ist zu groß zum sicheren Erstellen. Bitte Breite oder Höhe reduzieren (maximal 40 Megapixel).");
  }

  const output = document.createElement("canvas");
  output.width = width;
  output.height = height;
  const context = output.getContext("2d");
  const margin = safeNumber(elements.margin, 24, 0, 1000);
  const gap = safeNumber(elements.gap, 18, 0, 500);
  const columns = safeNumber(elements.columns, 3, 1, 12);
  const radius = safeNumber(elements.radius, 0, 0, 300);

  if (imageIndex === null) {
    context.fillStyle = elements.backgroundColor.value;
    context.fillRect(0, 0, width, height);
    if (state.backgroundImage) {
      const image = state.backgroundImage;
      const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
      const sw = width / scale;
      const sh = height / scale;
      context.drawImage(image, (image.naturalWidth - sw) / 2, (image.naturalHeight - sh) / 2, sw, sh, 0, 0, width, height);
    }
  }

  const rows = Math.ceil(state.images.length / columns);
  const cellWidth = (width - 2 * margin - (columns - 1) * gap) / columns;
  const cellHeight = (height - 2 * margin - (rows - 1) * gap) / rows;
  if (cellWidth <= 0 || cellHeight <= 0) {
    throw new Error("Die Dokumentgröße ist zu klein für die gewählten Ränder und Abstände.");
  }

  state.images.forEach(({ image }, index) => {
    if (imageIndex !== null && index !== imageIndex) return;
    const x = margin + (index % columns) * (cellWidth + gap);
    const y = margin + Math.floor(index / columns) * (cellHeight + gap);
    drawCover(context, image, x, y, cellWidth, cellHeight, radius);
  });
  return output;
}

async function writeCanvasFile(file, canvas, type = "image/png", quality = 1) {
  const bytes = canvasBytes(canvas, type, quality);
  await file.write(bytes.buffer, { format: formats.binary });
}

async function buildLayeredDocument(baseFile, layerFile, psdFile = null) {
  await core.executeAsModal(async () => {
    const targetDocument = await app.open(baseFile);
    const dpi = safeNumber(elements.exportDpi, 300, 1, 1200);
    if (typeof targetDocument.resizeImage === "function") {
      const { width, height } = dimensions();
      await targetDocument.resizeImage(width, height, dpi);
    }
    if (targetDocument.activeLayers.length) {
      targetDocument.activeLayers[0].name = "Hintergrund";
    }

    for (let index = state.images.length - 1; index >= 0; index -= 1) {
      const item = state.images[index];
      const photoCanvas = createOutputCanvas(index);
      await writeCanvasFile(layerFile, photoCanvas);
      photoCanvas.width = 1;
      photoCanvas.height = 1;

      let sourceDocument;
      try {
        sourceDocument = await app.open(layerFile);
        const sourceLayer = sourceDocument.activeLayers[0];
        if (!sourceLayer) throw new Error(`Photoshop konnte „${item.file.name}“ nicht als Ebene laden.`);
        const collageLayer = await sourceLayer.duplicate(targetDocument);
        collageLayer.name = `${String(index + 1).padStart(2, "0")} - ${item.file.name.replace(/\.[^.]+$/, "").slice(0, 80)}`;
      } finally {
        if (sourceDocument) await sourceDocument.closeWithoutSaving();
      }
    }

    if (psdFile) {
      await targetDocument.saveAs.psd(psdFile, {}, true);
    }
  }, { commandName: psdFile ? "Collage mit Fotoebenen erstellen" : "Collage in Photoshop erstellen" });
}

async function createInPhotoshop() {
  if (state.busy) return;
  state.busy = true;
  updateBusyState();
  try {
    if (!state.images.length) throw new Error("Wähle zuerst mindestens ein Bild aus.");
    const tempFolder = await localFileSystem.getTemporaryFolder();
    const baseFile = await tempFolder.createFile("RW-PhotoCollage-background.png", { overwrite: true });
    const layerFile = await tempFolder.createFile("RW-PhotoCollage-layer.png", { overwrite: true });
    await writeCanvasFile(baseFile, createOutputCanvas());
    await buildLayeredDocument(baseFile, layerFile);
    setStatus(`Collage mit ${state.images.length} separaten Fotoebenen in Photoshop erstellt.`);
  } catch (error) {
    setStatus(`Photoshop konnte die Collage nicht öffnen: ${error.message}`, true);
  } finally {
    state.busy = false;
    updateBusyState();
  }
}

async function exportCollage() {
  if (state.busy) return;
  state.busy = true;
  updateBusyState();
  try {
    const format = elements.exportFormat.value;
    const name = sanitizeExportName(elements.exportName.value);
    if (!name) throw new Error("Bitte einen Dateinamen eingeben.");

    if (format === "psd") {
      if (!state.images.length) throw new Error("Wähle zuerst mindestens ein Bild aus.");
      const psdFile = await localFileSystem.getFileForSaving(`${name}.psd`);
      if (!psdFile) {
        setStatus("PSD-Export abgebrochen.");
        return;
      }
      const tempFolder = await localFileSystem.getTemporaryFolder();
      const baseFile = await tempFolder.createFile("RW-PhotoCollage-background.png", { overwrite: true });
      const layerFile = await tempFolder.createFile("RW-PhotoCollage-layer.png", { overwrite: true });
      await writeCanvasFile(baseFile, createOutputCanvas());
      await buildLayeredDocument(baseFile, layerFile, psdFile);
      setStatus(`PSD gespeichert: ${state.images.length} Fotoebenen plus Hintergrund.`);
      return;
    }

    if (!state.images.length) throw new Error("Wähle zuerst mindestens ein Bild aus.");
    const extension = format === "jpeg" ? "jpg" : format;
    const file = await localFileSystem.getFileForSaving(`${name}.${extension}`);
    if (!file) {
      setStatus("Export abgebrochen.");
      return;
    }

    if (format === "png" || format === "jpeg" || format === "webp") {
      const mime = format === "jpeg" ? "image/jpeg" : format === "webp" ? "image/webp" : "image/png";
      await writeCanvasFile(file, createOutputCanvas(), mime, safeNumber(elements.quality, 90, 1, 100) / 100);
      setStatus(`Collage als ${format.toUpperCase()} exportiert.`);
      return;
    }

    if (format === "tiff" || format === "pdf") {
      const tempFolder = await localFileSystem.getTemporaryFolder();
      const imageFile = await tempFolder.createFile(`${name}-flat.png`, { overwrite: true });
      await writeCanvasFile(imageFile, createOutputCanvas());
      await core.executeAsModal(async () => {
        const document = await app.open(imageFile);
        const dpi = safeNumber(elements.exportDpi, 300, 1, 1200);
        if (typeof document.resizeImage === "function") {
          const { width, height } = dimensions();
          await document.resizeImage(width, height, dpi);
        }
        if (format === "tiff") {
          if (typeof document.saveAs.tiff !== "function") {
            throw new Error("TIFF-Export wird von dieser Photoshop-UXP-Version nicht unterstützt.");
          }
          await document.saveAs.tiff(file, {
            byteOrder: "IBM",
            imageCompression: "none",
            embedColorProfile: true,
            layers: false,
          }, true);
        } else {
          if (typeof document.saveAs.pdf !== "function") {
            throw new Error("PDF-Export wird von dieser Photoshop-UXP-Version nicht unterstützt.");
          }
          await document.saveAs.pdf(file, {
            encoding: "jpeg",
            quality: safeNumber(elements.quality, 90, 1, 100) / 100,
          }, true);
        }
        await document.closeWithoutSaving();
      }, { commandName: `Collage als ${format.toUpperCase()} exportieren` });
      setStatus(`Collage als ${format.toUpperCase()} exportiert.`);
      return;
    }

    throw new Error(`Nicht unterstütztes Exportformat: ${format}`);
  } catch (error) {
    setStatus(`Export fehlgeschlagen: ${error.message}`, true);
  } finally {
    state.busy = false;
    updateBusyState();
  }
}

function updateBusyState() {
  elements.createButton.disabled = state.busy;
  elements.exportButton.disabled = state.busy;
}

function setupEvents() {
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((node) => node.classList.toggle("active", node === tab));
      document.querySelectorAll(".tab-content").forEach((panel) => panel.classList.toggle("active", panel.dataset.content === tab.dataset.tab));
    });
  });
  document.getElementById("selectImages").addEventListener("click", () => chooseImages(true));
  document.getElementById("addImages").addEventListener("click", () => chooseImages(false));
  document.getElementById("selectBackground").addEventListener("click", chooseBackground);
  document.getElementById("removeBackground").addEventListener("click", async () => {
    if (state.backgroundUrl) URL.revokeObjectURL(state.backgroundUrl);
    state.backgroundFile = null;
    state.backgroundImage = null;
    state.backgroundUrl = null;
    elements.backgroundName.textContent = "Kein Hintergrundbild ausgewählt.";
    await renderPreview();
  });
  document.getElementById("previewButton").addEventListener("click", () => {
    elements.previewWrap.scrollIntoView({ behavior: "smooth", block: "nearest" });
    renderPreview();
  });
  document.getElementById("refreshButton").addEventListener("click", renderPreview);
  document.getElementById("createButton").addEventListener("click", createInPhotoshop);
  document.getElementById("exportButton").addEventListener("click", exportCollage);
  elements.exportFormat.addEventListener("change", () => {
    updateExportPreview();
  });
  elements.quality.addEventListener("input", updateExportPreview);
  elements.exportDpi.addEventListener("input", updateExportPreview);
  elements.exportName.addEventListener("input", () => {
    const cleaned = sanitizeExportName(elements.exportName.value);
    if (elements.exportName.value !== cleaned) elements.exportName.value = cleaned;
  });
  document.querySelectorAll("input").forEach((input) => {
    input.addEventListener("change", renderPreview);
  });
}

setupEvents();
updateExportPreview();
window.addEventListener("unhandledrejection", (event) => {
  const reason = event.reason;
  const message = reason && reason.message ? reason.message : String(reason || "Unbekannter Fehler");
  setStatus(`Unerwarteter Fehler beim Laden: ${message}`, true);
});
renderPreview();
