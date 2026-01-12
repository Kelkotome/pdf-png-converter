// PDF.js will be loaded as a global from the script tag
let pdfjsLib = null;
let pdfDocument = null;
let pdfFile = null;
let pages = [];
let settings = {
  dpi: 150,
  transparentBackground: true,
};

// Initialize pdf.js when the script loads
async function initPdfJs() {
  try {
    pdfjsLib = await import("./lib/pdf.min.mjs");
    pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL("lib/pdf.worker.min.mjs");
    console.log("PDF.js initialized successfully");
  } catch (error) {
    console.error("Failed to initialize PDF.js:", error);
    alert("Failed to initialize PDF converter. Please try reloading the extension.");
  }
}

const dropzone = document.getElementById("dropzone");
const fileInput = document.getElementById("file-input");
const uploadSection = document.getElementById("upload-section");
const converterSection = document.getElementById("converter-section");
const fileNameEl = document.getElementById("file-name");
const closeFileBtn = document.getElementById("close-file");
const dpiSelect = document.getElementById("dpi-select");
const transparentToggle = document.getElementById("transparent-toggle");
const pagesGrid = document.getElementById("pages-grid");
const pagesCount = document.getElementById("pages-count");
const selectAllBtn = document.getElementById("select-all");
const deselectAllBtn = document.getElementById("deselect-all");
const convertBtn = document.getElementById("convert-btn");
const convertText = document.getElementById("convert-text");
const downloadAllBtn = document.getElementById("download-all-btn");
const progressSection = document.getElementById("progress-section");
const progressFill = document.getElementById("progress-fill");
const progressText = document.getElementById("progress-text");

// Initialize PDF.js first
initPdfJs();

dropzone.addEventListener("click", () => fileInput.click());
dropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropzone.classList.add("dragover");
});
dropzone.addEventListener("dragleave", () => {
  dropzone.classList.remove("dragover");
});
dropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropzone.classList.remove("dragover");
  const file = e.dataTransfer.files[0];
  if (file && file.type === "application/pdf") {
    handleFile(file);
  }
});
fileInput.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (file) handleFile(file);
});

closeFileBtn.addEventListener("click", resetConverter);
dpiSelect.addEventListener("change", (e) => {
  settings.dpi = parseInt(e.target.value);
});
transparentToggle.addEventListener("change", (e) => {
  settings.transparentBackground = e.target.checked;
});
selectAllBtn.addEventListener("click", () => {
  pages = pages.map((p) => ({ ...p, selected: true }));
  renderPages();
  updateConvertButton();
});
deselectAllBtn.addEventListener("click", () => {
  pages = pages.map((p) => ({ ...p, selected: false }));
  renderPages();
  updateConvertButton();
});
convertBtn.addEventListener("click", convertSelectedPages);
downloadAllBtn.addEventListener("click", downloadAllAsZip);

async function handleFile(file) {
  if (!pdfjsLib) {
    alert("PDF converter is still loading. Please try again in a moment.");
    return;
  }
  
  pdfFile = file;
  fileNameEl.textContent = file.name;

  try {
    const arrayBuffer = await file.arrayBuffer();
    pdfDocument = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

    pages = [];
    for (let i = 1; i <= pdfDocument.numPages; i++) {
      const page = await pdfDocument.getPage(i);
      const viewport = page.getViewport({ scale: 0.3 });
      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;

      pages.push({
        pageNumber: i,
        thumbnail: canvas.toDataURL("image/png"),
        selected: true,
        converted: false,
        fullImage: null,
      });
    }

    uploadSection.classList.add("hidden");
    converterSection.classList.remove("hidden");
    renderPages();
    updateConvertButton();
  } catch (error) {
    console.error("Error loading PDF:", error);
    alert("Failed to load PDF. Please try another file.");
  }
}

function renderPages() {
  pagesGrid.innerHTML = "";
  pagesCount.textContent = `${pages.length} page${pages.length !== 1 ? "s" : ""}`;

  pages.forEach((page) => {
    const card = document.createElement("div");
    card.className = `page-card${page.selected ? " selected" : ""}${page.converted ? " converted" : ""}`;
    card.innerHTML = `
      <img src="${page.thumbnail}" class="page-thumbnail" alt="Page ${page.pageNumber}">
      <span class="page-number">${page.pageNumber}</span>
      <div class="page-check">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
          <polyline points="20,6 9,17 4,12"></polyline>
        </svg>
      </div>
      ${page.converted ? `
        <button class="page-download" data-page="${page.pageNumber}" title="Download">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
            <polyline points="7,10 12,15 17,10"></polyline>
            <line x1="12" y1="15" x2="12" y2="3"></line>
          </svg>
        </button>
      ` : ""}
    `;

    card.addEventListener("click", (e) => {
      if (e.target.closest(".page-download")) {
        downloadPage(page);
        return;
      }
      page.selected = !page.selected;
      renderPages();
      updateConvertButton();
    });

    pagesGrid.appendChild(card);
  });
}

function updateConvertButton() {
  const selectedCount = pages.filter((p) => p.selected && !p.converted).length;
  convertBtn.disabled = selectedCount === 0;
  convertText.textContent = selectedCount > 0 ? `Convert ${selectedCount} Page${selectedCount !== 1 ? "s" : ""}` : "Convert Selected";

  const convertedCount = pages.filter((p) => p.converted).length;
  if (convertedCount > 0) {
    downloadAllBtn.classList.remove("hidden");
  } else {
    downloadAllBtn.classList.add("hidden");
  }
}

function removeWhiteBackground(ctx, width, height, tolerance = 30) {
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    if (r >= 255 - tolerance && g >= 255 - tolerance && b >= 255 - tolerance) {
      data[i + 3] = 0;
    }
  }

  ctx.putImageData(imageData, 0, 0);
}

async function convertSelectedPages() {
  const selectedPages = pages.filter((p) => p.selected && !p.converted);
  if (selectedPages.length === 0) return;

  convertBtn.disabled = true;
  progressSection.classList.remove("hidden");
  progressFill.style.width = "0%";

  const scale = settings.dpi / 72;

  for (let i = 0; i < selectedPages.length; i++) {
    const pageData = selectedPages[i];
    progressText.textContent = `Converting page ${pageData.pageNumber}...`;

    try {
      const page = await pdfDocument.getPage(pageData.pageNumber);
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext("2d");

      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport }).promise;

      if (settings.transparentBackground) {
        removeWhiteBackground(ctx, canvas.width, canvas.height);
      }

      const fullImage = canvas.toDataURL("image/png");
      const pageIndex = pages.findIndex((p) => p.pageNumber === pageData.pageNumber);
      pages[pageIndex].fullImage = fullImage;
      pages[pageIndex].converted = true;
    } catch (error) {
      console.error(`Error converting page ${pageData.pageNumber}:`, error);
    }

    progressFill.style.width = `${((i + 1) / selectedPages.length) * 100}%`;
  }

  progressText.textContent = "Conversion complete!";
  setTimeout(() => {
    progressSection.classList.add("hidden");
    convertBtn.disabled = false;
  }, 1500);

  renderPages();
  updateConvertButton();
}

function downloadPage(pageData) {
  if (!pageData.fullImage) return;
  const filename = `${pdfFile.name.replace(".pdf", "")}_page_${pageData.pageNumber}.png`;
  
  chrome.downloads.download({
    url: pageData.fullImage,
    filename: filename,
    saveAs: false
  });
}

async function downloadAllAsZip() {
  const convertedPages = pages.filter((p) => p.converted && p.fullImage);
  if (convertedPages.length === 0) return;

  if (!window.JSZip) {
    alert("ZIP library not loaded. Please reload the extension.");
    return;
  }

  const zip = new window.JSZip();

  for (const page of convertedPages) {
    const base64Data = page.fullImage.split(",")[1];
    zip.file(`page_${page.pageNumber}.png`, base64Data, { base64: true });
  }

  const content = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(content);
  const filename = `${pdfFile.name.replace(".pdf", "")}_pages.zip`;
  
  chrome.downloads.download({
    url: url,
    filename: filename,
    saveAs: false
  });
}

function resetConverter() {
  pdfDocument = null;
  pdfFile = null;
  pages = [];
  fileInput.value = "";
  pagesGrid.innerHTML = "";
  uploadSection.classList.remove("hidden");
  converterSection.classList.add("hidden");
  downloadAllBtn.classList.add("hidden");
  progressSection.classList.add("hidden");
}
