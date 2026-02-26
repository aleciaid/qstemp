/* =============================================
   Timestamp Image Editor – app.js
   ============================================= */
'use strict';

/* =================== STATE =================== */
const state = {
  images: [],         // { file, img, name, exifDate }
  activeIdx: -1,
  zoom: 1,
  fitZoom: 1,
  offsetX: 0,
  offsetY: 0,
  tsPosition: 'bottom-left',
  tsX: null,         // manual drag override (ratio 0-1)
  tsY: null,
  isDragging: false,
  history: [],
  historyIdx: -1,
  liveInterval: null,
  currentTimestamp: '',
};

/* =================== DOM REFS =================== */
const $ = id => document.getElementById(id);
const canvas = $('mainCanvas');
const ctx = canvas.getContext('2d');
const uploadArea = $('uploadArea');
const fileInput = $('fileInput');
const canvasWrapper = $('canvasWrapper');
const canvasPlaceholder = $('canvasPlaceholder');
const canvasViewport = $('canvasViewport');
const tsOverlay = $('timestampOverlay');
const previewText = $('previewText');
const zoomLevel = $('zoomLevel');
const imgInfo = $('imgInfo');
const clockDisplay = $('clockDisplay');
const toastCont = $('toastContainer');
const batchList = $('batchList');
const batchItems = $('batchItems');
const imageInfo = $('imageInfo');
const qualityGroup = $('qualityGroup');

/* =================== SETTINGS GETTERS =================== */
function getSettings() {
  const tsSource = document.querySelector('input[name="tsSource"]:checked').value;
  const fmtSel = $('tsFormat').value;
  const fmt = fmtSel === 'custom' ? $('customFormat').value : fmtSel;

  let date;
  if (tsSource === 'now') {
    date = new Date();
  } else if (tsSource === 'custom') {
    const val = $('customDateTime').value;
    date = val ? new Date(val) : new Date();
  } else { // exif
    const img = state.images[state.activeIdx];
    date = (img && img.exifDate) ? img.exifDate : new Date();
  }

  // Build multi-line timestamp: baris 1 = tanggal+waktu, baris 2-4 = lokasi
  const showLokasi = $('showLokasi').checked;
  const jalan = $('lokasiJalan').value.trim();
  const kec = $('lokasiKec').value.trim();
  const kab = $('lokasiKab').value.trim();
  const prov = $('lokasiProv').value.trim();

  let ts = formatDate(date, fmt);
  if (showLokasi) {
    if (jalan) ts += '\n' + (jalan.startsWith('Jl') ? jalan : 'Jl. ' + jalan);
    const keckab = [kec ? (kec.startsWith('Kec') ? kec : 'Kec. ' + kec) : '', kab ? (kab.startsWith('Kab') || kab.startsWith('Kota') ? kab : 'Kab. ' + kab) : ''].filter(Boolean).join(', ');
    if (keckab) ts += '\n' + keckab;
    if (prov) ts += '\n' + (prov.startsWith('Prov') ? prov : 'Provinsi ' + prov);
  }

  const fontColor = hexToRgba($('fontColor').value, +$('fontOpacity').value / 100);
  const bgOpacity = +$('bgOpacity').value / 100;
  const bgColorHex = $('bgColor').value;
  const bgStyle = $('bgStyle').value;
  const showBorder = $('showBorder').checked;

  return {
    timestamp: ts,
    font: ($('fontBold').checked ? 'bold ' : '') + $('fontSize').value + 'px ' + $('fontFamily').value,
    fontSize: +$('fontSize').value,
    fontFamily: $('fontFamily').value,
    fontBold: $('fontBold').checked,
    fontColor,
    bgStyle,
    bgColor: hexToRgba(bgColorHex, bgOpacity),
    bgColorHex,
    bgOpacity,
    paddingH: +$('paddingH').value,
    paddingV: +$('paddingV').value,
    borderRadius: +$('borderRadius').value,
    showBorder,
    borderColor: showBorder ? $('borderColor').value : 'transparent',
    borderWidth: showBorder ? +$('borderWidth').value : 0,
    rotation: +$('rotation').value,
    position: state.tsPosition,
    offsetX: +$('offsetX').value,
    offsetY: +$('offsetY').value,
    tsX: state.tsX,
    tsY: state.tsY,
  };
}

/* =================== CLOCK =================== */
function startClock() {
  function tick() {
    const now = new Date();
    clockDisplay.textContent = now.toLocaleTimeString('id-ID');
    updatePreview();
    // if "now" mode, re-render
    const src = document.querySelector('input[name="tsSource"]:checked').value;
    if (src === 'now' && state.activeIdx >= 0) renderCanvas();
  }
  tick();
  return setInterval(tick, 1000);
}

/* =================== DATE FORMAT =================== */
function formatDate(d, fmt) {
  const pad = n => String(n).padStart(2, '0');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const showSec = $('showSeconds').checked;

  return fmt
    .replace('YYYY', d.getFullYear())
    .replace('MM', pad(d.getMonth() + 1))
    .replace('MMM', months[d.getMonth()])
    .replace('DD', pad(d.getDate()))
    .replace('HH', pad(d.getHours()))
    .replace('mm', pad(d.getMinutes()))
    .replace('ss', showSec ? pad(d.getSeconds()) : '');
}

/* =================== COLOR HELPERS =================== */
function hexToRgba(hex, alpha) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}
function syncColorInput(colorEl, hexEl) {
  colorEl.addEventListener('input', () => { hexEl.value = colorEl.value; updateAll(); });
  hexEl.addEventListener('input', () => {
    if (/^#[0-9a-fA-F]{6}$/.test(hexEl.value)) { colorEl.value = hexEl.value; updateAll(); }
  });
}

/* =================== PREVIEW BOX =================== */
function updatePreview() {
  const s = getSettings();
  previewText.style.fontFamily = s.fontFamily;
  previewText.style.fontSize = Math.min(s.fontSize, 18) + 'px';
  previewText.style.fontWeight = s.fontBold ? '700' : '400';
  previewText.style.color = s.fontColor;
  previewText.style.background = s.bgStyle === 'none' ? 'transparent' : s.bgColor;
  previewText.style.borderRadius = s.borderRadius + 'px';
  previewText.style.padding = s.paddingV + 'px ' + s.paddingH + 'px';
  previewText.style.border = s.showBorder ? `${s.borderWidth}px solid ${s.borderColor}` : 'none';
  previewText.textContent = s.timestamp.split('\n')[0];

  // Update loc-preview lines
  const lines = s.timestamp.split('\n');
  const locLine1 = $('locLine1'), locLine2 = $('locLine2');
  const locLine3 = $('locLine3'), locLine4 = $('locLine4');
  if (locLine1) locLine1.textContent = lines[0] || '';
  if (locLine2) { locLine2.textContent = lines[1] || 'Jl. —'; locLine2.classList.toggle('loc-dim', !lines[1]); }
  if (locLine3) { locLine3.textContent = lines[2] || 'Kec. —, Kab. —'; locLine3.classList.toggle('loc-dim', !lines[2]); }
  if (locLine4) { locLine4.textContent = lines[3] || 'Provinsi —'; locLine4.classList.toggle('loc-dim', !lines[3]); }
}

/* =================== CANVAS RENDER =================== */
function renderCanvas(offscreen = false, targetCanvas = canvas) {
  if (state.activeIdx < 0) return null;
  const { img } = state.images[state.activeIdx];
  const s = getSettings();

  if (!offscreen) {
    targetCanvas.width = img.naturalWidth;
    targetCanvas.height = img.naturalHeight;
  }
  const c = offscreen ? targetCanvas.getContext('2d') : ctx;

  if (!offscreen) {
    const vp = canvasViewport;
    const scaleX = (vp.clientWidth - 40) / img.naturalWidth;
    const scaleY = (vp.clientHeight - 40) / img.naturalHeight;
    state.fitZoom = Math.min(scaleX, scaleY, 1);
    targetCanvas.style.transform = `scale(${state.zoom})`;
    targetCanvas.style.width = img.naturalWidth + 'px';
    targetCanvas.style.height = img.naturalHeight + 'px';
  }

  c.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
  c.drawImage(img, 0, 0);
  drawTimestamp(c, targetCanvas.width, targetCanvas.height, s);

  if (!offscreen) positionOverlay(s);
  return targetCanvas;
}

function drawTimestamp(c, W, H, s) {
  const lines = s.timestamp.split('\n');
  c.save();

  c.font = s.font;
  const lineH = s.fontSize * 1.3;
  const maxW = Math.max(...lines.map(l => c.measureText(l).width));
  const boxW = maxW + s.paddingH * 2;
  const boxH = lineH * lines.length + s.paddingV * 2;

  let x, y;
  if (s.tsX !== null && s.tsY !== null) {
    x = s.tsX * W;
    y = s.tsY * H;
  } else {
    const ox = s.offsetX, oy = s.offsetY;
    switch (s.position) {
      case 'top-left': x = ox; y = oy; break;
      case 'top-center': x = (W - boxW) / 2; y = oy; break;
      case 'top-right': x = W - boxW - ox; y = oy; break;
      case 'middle-left': x = ox; y = (H - boxH) / 2; break;
      case 'middle-center': x = (W - boxW) / 2; y = (H - boxH) / 2; break;
      case 'middle-right': x = W - boxW - ox; y = (H - boxH) / 2; break;
      case 'bottom-left': x = ox; y = H - boxH - oy; break;
      case 'bottom-center': x = (W - boxW) / 2; y = H - boxH - oy; break;
      case 'bottom-right': x = W - boxW - ox; y = H - boxH - oy; break;
      default: x = ox; y = H - boxH - oy;
    }
  }

  // Rotation around box center
  const cx = x + boxW / 2;
  const cy = y + boxH / 2;
  c.translate(cx, cy);
  c.rotate((s.rotation * Math.PI) / 180);
  c.translate(-cx, -cy);

  // Background
  if (s.bgStyle !== 'none') {
    c.save();
    if (s.borderRadius > 0) {
      roundRect(c, x, y, boxW, boxH, s.borderRadius);
      c.clip();
    }
    if (s.bgStyle === 'gradient') {
      const grad = c.createLinearGradient(x, y, x, y + boxH);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, `rgba(0,0,0,${s.bgOpacity})`);
      c.fillStyle = grad;
    } else {
      c.fillStyle = s.bgColor;
    }
    if (s.borderRadius > 0) {
      c.fillRect(x, y, boxW, boxH);
    } else {
      roundRect(c, x, y, boxW, boxH, s.borderRadius);
      c.fill();
    }
    c.restore();
  }

  // Border
  if (s.showBorder && s.borderWidth > 0) {
    c.save();
    c.strokeStyle = s.borderColor;
    c.lineWidth = s.borderWidth;
    roundRect(c, x + s.borderWidth / 2, y + s.borderWidth / 2, boxW - s.borderWidth, boxH - s.borderWidth, s.borderRadius);
    c.stroke();
    c.restore();
  }

  // Text
  c.fillStyle = s.fontColor;
  c.font = s.font;
  c.textBaseline = 'top';
  lines.forEach((line, i) => {
    c.fillText(line, x + s.paddingH, y + s.paddingV + i * lineH);
  });

  c.restore();
}

function roundRect(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

/* =================== OVERLAY (drag handle) =================== */
function positionOverlay(s) {
  if (state.activeIdx < 0) return;
  const { img } = state.images[state.activeIdx];
  const W = img.naturalWidth, H = img.naturalHeight;
  const lines = s.timestamp.split('\n');
  ctx.font = s.font;
  const lineH = s.fontSize * 1.3;
  const maxW = Math.max(...lines.map(l => ctx.measureText(l).width));
  const boxW = maxW + s.paddingH * 2;
  const boxH = lineH * lines.length + s.paddingV * 2;

  let bx, by;
  if (s.tsX !== null && s.tsY !== null) {
    bx = s.tsX * W; by = s.tsY * H;
  } else {
    const ox = s.offsetX, oy = s.offsetY;
    switch (s.position) {
      case 'top-left': bx = ox; by = oy; break;
      case 'top-center': bx = (W - boxW) / 2; by = oy; break;
      case 'top-right': bx = W - boxW - ox; by = oy; break;
      case 'middle-left': bx = ox; by = (H - boxH) / 2; break;
      case 'middle-center': bx = (W - boxW) / 2; by = (H - boxH) / 2; break;
      case 'middle-right': bx = W - boxW - ox; by = (H - boxH) / 2; break;
      case 'bottom-left': bx = ox; by = H - boxH - oy; break;
      case 'bottom-center': bx = (W - boxW) / 2; by = H - boxH - oy; break;
      case 'bottom-right': bx = W - boxW - ox; by = H - boxH - oy; break;
      default: bx = ox; by = H - boxH - oy;
    }
  }

  // Scale to display coords
  const z = state.zoom;
  // canvas position relative to viewport
  const cvRect = canvas.getBoundingClientRect();
  const vpRect = canvasViewport.getBoundingClientRect();

  const dispX = (bx / W) * canvas.offsetWidth * z;
  const dispY = (by / H) * canvas.offsetHeight * z;

  const canvasLeft = cvRect.left - vpRect.left;
  const canvasTop = cvRect.top - vpRect.top;

  tsOverlay.style.display = 'block';
  tsOverlay.style.left = (canvasLeft + dispX) + 'px';
  tsOverlay.style.top = (canvasTop + dispY) + 'px';
  tsOverlay.style.width = (boxW / W * canvas.offsetWidth * z) + 'px';
  tsOverlay.style.height = (boxH / H * canvas.offsetHeight * z) + 'px';
  tsOverlay.style.transform = `rotate(${s.rotation}deg)`;
}

/* =================== DRAG TIMESTAMP =================== */
(function setupDrag() {
  let startMX, startMY, startTX, startTY;

  tsOverlay.addEventListener('mousedown', e => {
    if (state.activeIdx < 0) return;
    e.preventDefault();
    state.isDragging = true;
    startMX = e.clientX; startMY = e.clientY;
    const s = getSettings();
    const { img } = state.images[state.activeIdx];
    const W = img.naturalWidth, H = img.naturalHeight;
    startTX = (s.tsX !== null ? s.tsX : getBoxX(s, W, H) / W);
    startTY = (s.tsY !== null ? s.tsY : getBoxY(s, W, H) / H);
  });

  document.addEventListener('mousemove', e => {
    if (!state.isDragging || state.activeIdx < 0) return;
    const { img } = state.images[state.activeIdx];
    const W = img.naturalWidth, H = img.naturalHeight;
    const z = state.zoom;
    const dx = (e.clientX - startMX) / (canvas.offsetWidth * z);
    const dy = (e.clientY - startMY) / (canvas.offsetHeight * z);
    state.tsX = Math.max(0, Math.min(1, startTX + dx));
    state.tsY = Math.max(0, Math.min(1, startTY + dy));
    renderCanvas();
  });

  document.addEventListener('mouseup', () => {
    if (state.isDragging) { state.isDragging = false; pushHistory(); }
  });
})();

function getBoxX(s, W, H) {
  const lines = s.timestamp.split('\n');
  ctx.font = s.font;
  const maxW = Math.max(...lines.map(l => ctx.measureText(l).width));
  const boxW = maxW + s.paddingH * 2;
  const ox = s.offsetX;
  switch (s.position) {
    case 'top-left': case 'middle-left': case 'bottom-left': return ox;
    case 'top-center': case 'middle-center': case 'bottom-center': return (W - boxW) / 2;
    default: return W - boxW - ox;
  }
}
function getBoxY(s, W, H) {
  const lines = s.timestamp.split('\n');
  const lineH = s.fontSize * 1.3;
  const boxH = lineH * lines.length + s.paddingV * 2;
  const oy = s.offsetY;
  switch (s.position) {
    case 'top-left': case 'top-center': case 'top-right': return oy;
    case 'middle-left': case 'middle-center': case 'middle-right': return (H - boxH) / 2;
    default: return H - boxH - oy;
  }
}

/* =================== ZOOM =================== */
function setZoom(z) {
  state.zoom = Math.max(0.1, Math.min(5, z));
  canvas.style.transform = `scale(${state.zoom})`;
  zoomLevel.textContent = Math.round(state.zoom * 100) + '%';
  positionOverlay(getSettings());
}
$('btnZoomIn').addEventListener('click', () => setZoom(state.zoom + 0.2));
$('btnZoomOut').addEventListener('click', () => setZoom(state.zoom - 0.2));
$('btnFit').addEventListener('click', () => setZoom(state.fitZoom));

canvasViewport.addEventListener('wheel', e => {
  e.preventDefault();
  setZoom(state.zoom + (e.deltaY < 0 ? 0.1 : -0.1));
}, { passive: false });

/* =================== UPLOAD =================== */
uploadArea.addEventListener('click', () => fileInput.click());
uploadArea.addEventListener('dragover', e => { e.preventDefault(); uploadArea.classList.add('drag-over'); });
uploadArea.addEventListener('dragleave', () => uploadArea.classList.remove('drag-over'));
uploadArea.addEventListener('drop', e => {
  e.preventDefault(); uploadArea.classList.remove('drag-over');
  handleFiles([...e.dataTransfer.files].filter(f => f.type.startsWith('image/')));
});
fileInput.addEventListener('change', () => {
  handleFiles([...fileInput.files]);
  fileInput.value = '';
});

function handleFiles(files) {
  if (!files.length) return;
  const promises = files.map(f => loadImageFile(f));
  Promise.all(promises).then(items => {
    items.forEach(it => state.images.push(it));
    buildBatchList();
    activateImage(state.images.length - 1);
    toast('✅ ' + items.length + ' gambar dimuat', 'success');
  });
}

function loadImageFile(file) {
  return new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        const exifDate = extractExifDate(e.target.result);
        resolve({ file, img, name: file.name, exifDate });
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function extractExifDate(dataUrl) {
  // Minimal EXIF date extractor
  try {
    const arr = new Uint8Array(atob(dataUrl.split(',')[1]).split('').map(c => c.charCodeAt(0)));
    const str = new TextDecoder('ascii', { fatal: false }).decode(arr);
    const m = str.match(/(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
    if (m) return new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`);
  } catch (e) { }
  return null;
}

/* =================== BATCH LIST =================== */
function buildBatchList() {
  if (state.images.length < 2) {
    batchList.style.display = 'none';
    $('btnDownloadAll').style.display = 'none';
    return;
  }
  batchList.style.display = 'block';
  $('btnDownloadAll').style.display = 'flex';
  $('btnDownloadAll').disabled = false;
  batchItems.innerHTML = '';
  state.images.forEach((it, i) => {
    const div = document.createElement('div');
    div.className = 'batch-item' + (i === state.activeIdx ? ' active' : '');
    div.innerHTML = `
      <img class="batch-thumb" src="${it.img.src}" />
      <span class="batch-name" title="${it.name}">${it.name}</span>
      <span class="batch-remove" data-i="${i}">&times;</span>`;
    div.addEventListener('click', e => {
      if (e.target.dataset.i !== undefined) return;
      activateImage(i);
    });
    div.querySelector('.batch-remove').addEventListener('click', e => {
      e.stopPropagation();
      removeImage(i);
    });
    batchItems.appendChild(div);
  });
}

function activateImage(idx) {
  state.activeIdx = idx;
  state.tsX = null; state.tsY = null;
  const it = state.images[idx];
  canvasWrapper.style.display = 'flex';
  canvasPlaceholder.style.display = 'none';
  $('btnDownload').disabled = false;
  $('outputName').value = it.name.replace(/\.[^.]+$/, '') + '_timestamp';
  updateImageInfo(it);
  setZoom(state.fitZoom || 1);
  renderCanvas();
  buildBatchList();
}

function removeImage(idx) {
  state.images.splice(idx, 1);
  if (state.images.length === 0) {
    state.activeIdx = -1;
    canvasPlaceholder.style.display = 'flex';
    canvasWrapper.style.display = 'none';
    $('btnDownload').disabled = true;
    imgInfo.innerHTML = '<div class="info-row"><span>Status</span><span class="info-val">Belum ada gambar</span></div>';
    tsOverlay.style.display = 'none';
    buildBatchList();
  } else {
    activateImage(Math.min(idx, state.images.length - 1));
  }
}

function updateImageInfo(it) {
  imgInfo.innerHTML = `
    <div class="info-row"><span>Nama</span><span class="info-val">${it.name}</span></div>
    <div class="info-row"><span>Ukuran</span><span class="info-val">${it.img.naturalWidth} × ${it.img.naturalHeight}</span></div>
    <div class="info-row"><span>File</span><span class="info-val">${(it.file.size / 1024).toFixed(1)} KB</span></div>
    <div class="info-row"><span>EXIF</span><span class="info-val">${it.exifDate ? it.exifDate.toLocaleDateString('id-ID') : 'Tidak ada'}</span></div>`;
  imageInfo.textContent = `${it.img.naturalWidth} × ${it.img.naturalHeight}`;
}

$('btnClearAll').addEventListener('click', () => {
  if (!confirm('Hapus semua gambar?')) return;
  state.images = []; state.activeIdx = -1;
  canvasPlaceholder.style.display = 'flex';
  canvasWrapper.style.display = 'none';
  $('btnDownload').disabled = true;
  tsOverlay.style.display = 'none';
  buildBatchList();
});

/* =================== UPDATE ALL =================== */
function updateAll() {
  updatePreview();
  if (state.activeIdx >= 0) renderCanvas();
}

/* =================== CONTROL LISTENERS =================== */
function listenAll(ids, fn) { ids.forEach(id => { const el = $(id); if (el) el.addEventListener('input', fn); }); }
function listenChange(ids, fn) { ids.forEach(id => { const el = $(id); if (el) el.addEventListener('change', fn); }); }

// Lokasi fields listeners
['lokasiJalan', 'lokasiKec', 'lokasiKab', 'lokasiProv'].forEach(id => {
  $(id).addEventListener('input', updateAll);
});
$('showLokasi').addEventListener('change', updateAll);

listenAll(['fontSize', 'fontOpacity', 'bgOpacity', 'paddingH', 'paddingV', 'borderRadius', 'rotation', 'offsetX', 'offsetY', 'borderWidth'], () => {
  $('fontOpacityVal').textContent = $('fontOpacity').value + '%';
  $('bgOpacityVal').textContent = $('bgOpacity').value + '%';
  $('borderRadiusVal').textContent = $('borderRadius').value + 'px';
  $('rotationVal').textContent = $('rotation').value + '°';
  $('qualityVal').textContent = $('quality').value;
  updateAll();
});

listenChange(['tsFormat', 'bgStyle', 'fontFamily', 'outputFormat', 'showSeconds'], () => {
  $('customFormat').style.display = $('tsFormat').value === 'custom' ? 'block' : 'none';
  const qg = $('qualityGroup');
  if (qg) qg.style.display = $('outputFormat').value === 'png' ? 'none' : 'block';
  $('bgColorRow').style.display = $('bgStyle').value === 'none' ? 'none' : 'flex';
  updateAll();
});

['fontBold', 'showBorder'].forEach(id => $(id).addEventListener('change', () => {
  $('borderOptions').style.display = $('showBorder').checked ? 'block' : 'none';
  updateAll();
}));

// extraText removed – replaced by lokasi fields
$('customFormat').addEventListener('input', updateAll);
$('customDateTime').addEventListener('input', updateAll);

document.querySelectorAll('input[name="tsSource"]').forEach(r => r.addEventListener('change', () => {
  $('customDateTime').style.display = r.value === 'custom' ? 'block' : 'none';
  updateAll();
}));

// Sync color pickers
syncColorInput($('fontColor'), $('fontColorHex'));
syncColorInput($('bgColor'), $('bgColorHex'));

// Quality
$('quality').addEventListener('input', () => { $('qualityVal').textContent = $('quality').value; });

/* =================== POSITION GRID =================== */
$('positionGrid').querySelectorAll('.pos-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    $('positionGrid').querySelectorAll('.pos-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.tsPosition = btn.dataset.pos;
    state.tsX = null; state.tsY = null;
    updateAll();
  });
});

/* =================== PRESETS =================== */
const PRESETS = {
  cctv: {
    fontFamily: "'Courier New'", fontSize: 20, fontBold: true,
    fontColor: '#ffffff', fontOpacity: 100,
    bgStyle: 'solid', bgColor: '#000000', bgOpacity: 70,
    paddingH: 10, paddingV: 6, borderRadius: 0,
    showBorder: false, rotation: 0, position: 'bottom-left',
    extraText: 'CAM-01',
    tsFormat: 'DD/MM/YYYY HH:mm:ss',
  },
  watermark: {
    fontFamily: 'Arial', fontSize: 32, fontBold: true,
    fontColor: '#ffffff', fontOpacity: 40,
    bgStyle: 'none', bgColor: '#000000', bgOpacity: 0,
    paddingH: 0, paddingV: 0, borderRadius: 0,
    showBorder: false, rotation: -30, position: 'middle-center',
    extraText: '',
    tsFormat: 'DD/MM/YYYY',
  },
  official: {
    fontFamily: "'Segoe UI'", fontSize: 18, fontBold: true,
    fontColor: '#ffffff', fontOpacity: 100,
    bgStyle: 'gradient', bgColor: '#000000', bgOpacity: 80,
    paddingH: 20, paddingV: 12, borderRadius: 0,
    showBorder: false, rotation: 0, position: 'bottom-center',
    extraText: '',
    tsFormat: 'DD MMM YYYY HH:mm',
  },
  minimal: {
    fontFamily: 'Verdana', fontSize: 14, fontBold: false,
    fontColor: '#ffffff', fontOpacity: 80,
    bgStyle: 'solid', bgColor: '#000000', bgOpacity: 40,
    paddingH: 8, paddingV: 4, borderRadius: 6,
    showBorder: true, borderColor: '#ffffff', borderWidth: 1,
    rotation: 0, position: 'bottom-right',
    extraText: '',
    tsFormat: 'DD/MM/YYYY HH:mm',
  },
};

document.querySelectorAll('.preset-btn').forEach(btn => {
  btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
});

function applyPreset(name) {
  const p = PRESETS[name]; if (!p) return;
  $('fontFamily').value = p.fontFamily;
  $('fontSize').value = p.fontSize;
  $('fontBold').checked = p.fontBold;
  $('fontColor').value = p.fontColor;
  $('fontColorHex').value = p.fontColor;
  $('fontOpacity').value = p.fontOpacity;
  $('bgStyle').value = p.bgStyle;
  $('bgColor').value = p.bgColor;
  $('bgColorHex').value = p.bgColor;
  $('bgOpacity').value = p.bgOpacity;
  $('paddingH').value = p.paddingH;
  $('paddingV').value = p.paddingV;
  $('borderRadius').value = p.borderRadius;
  $('showBorder').checked = p.showBorder || false;
  if (p.borderColor) $('borderColor').value = p.borderColor;
  if (p.borderWidth) $('borderWidth').value = p.borderWidth;
  $('rotation').value = p.rotation;
  if ($('extraText')) $('extraText').value = p.extraText;
  $('tsFormat').value = p.tsFormat;

  // Update UI labels
  $('fontOpacityVal').textContent = p.fontOpacity + '%';
  $('bgOpacityVal').textContent = p.bgOpacity + '%';
  $('borderRadiusVal').textContent = p.borderRadius + 'px';
  $('rotationVal').textContent = p.rotation + '°';
  $('bgColorRow').style.display = p.bgStyle === 'none' ? 'none' : 'flex';
  $('borderOptions').style.display = (p.showBorder) ? 'block' : 'none';

  // Position
  state.tsPosition = p.position;
  state.tsX = null; state.tsY = null;
  $('positionGrid').querySelectorAll('.pos-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.pos === p.position);
  });
  updateAll();
  toast('✅ Preset "' + name + '" diterapkan', 'success');
}

/* =================== DOWNLOAD =================== */
$('btnDownload').addEventListener('click', () => downloadCurrent());

async function downloadCurrent() {
  if (state.activeIdx < 0) return;
  const btn = $('btnDownload');
  const origText = btn.innerHTML;
  btn.disabled = true;
  btn.textContent = '⏳ Menyiapkan...';

  const { img } = state.images[state.activeIdx];
  const offCanvas = document.createElement('canvas');
  offCanvas.width = img.naturalWidth;
  offCanvas.height = img.naturalHeight;
  const s = getSettings();
  const c = offCanvas.getContext('2d');
  c.drawImage(img, 0, 0);
  drawTimestamp(c, offCanvas.width, offCanvas.height, s);

  const fmt = $('outputFormat').value;
  const quality = +$('quality').value / 100;
  const mimeType = fmt === 'png' ? 'image/png' : fmt === 'webp' ? 'image/webp' : 'image/jpeg';
  const ext = fmt === 'png' ? 'png' : fmt === 'webp' ? 'webp' : 'jpg';

  // Use toBlob for better browser compatibility
  offCanvas.toBlob(blob => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = ($('outputName').value || 'timestamp_image') + '.' + ext;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    btn.innerHTML = origText;
    btn.disabled = false;
    toast('✅ Gambar berhasil didownload', 'success');
  }, mimeType, quality);
}

$('btnDownloadAll').addEventListener('click', downloadAll);

async function downloadAll() {
  if (!window.JSZip) { toast('❌ JSZip tidak tersedia', 'error'); return; }
  const s = getSettings();
  const fmt = $('outputFormat').value;
  const quality = +$('quality').value / 100;
  const mimeType = fmt === 'png' ? 'image/png' : fmt === 'webp' ? 'image/webp' : 'image/jpeg';
  const ext = fmt === 'png' ? 'png' : fmt === 'webp' ? 'webp' : 'jpg';
  const btnAll = $('btnDownloadAll');
  const origHTML = btnAll.innerHTML;

  btnAll.textContent = '⏳ Memproses...';
  btnAll.disabled = true;

  try {
    const zip = new JSZip();
    const tsSourceMode = document.querySelector('input[name="tsSource"]:checked').value;

    for (const it of state.images) {
      const oc = document.createElement('canvas');
      oc.width = it.img.naturalWidth;
      oc.height = it.img.naturalHeight;
      const oc_ctx = oc.getContext('2d');
      oc_ctx.drawImage(it.img, 0, 0);

      // Rebuild timestamp per-image when EXIF mode active
      let s2 = s;
      if (tsSourceMode === 'exif') {
        const d = it.exifDate || new Date();
        const fmtSel = $('tsFormat').value;
        const fmt2 = fmtSel === 'custom' ? $('customFormat').value : fmtSel;
        const showLok = $('showLokasi').checked;
        const jalan = $('lokasiJalan').value.trim();
        const kec = $('lokasiKec').value.trim();
        const kab = $('lokasiKab').value.trim();
        const prov = $('lokasiProv').value.trim();
        let ts2 = formatDate(d, fmt2);
        if (showLok) {
          if (jalan) ts2 += '\n' + (jalan.startsWith('Jl') ? jalan : 'Jl. ' + jalan);
          const keckab = [kec ? (kec.startsWith('Kec') ? kec : 'Kec. ' + kec) : '', kab ? (kab.startsWith('Kab') || kab.startsWith('Kota') ? kab : 'Kab. ' + kab) : ''].filter(Boolean).join(', ');
          if (keckab) ts2 += '\n' + keckab;
          if (prov) ts2 += '\n' + (prov.startsWith('Prov') ? prov : 'Provinsi ' + prov);
        }
        s2 = Object.assign({}, s, { timestamp: ts2 });
      }

      drawTimestamp(oc_ctx, oc.width, oc.height, s2);
      const blob = await new Promise(res => oc.toBlob(res, mimeType, quality));
      zip.file(it.name.replace(/\.[^.]+$/, '') + '_timestamp.' + ext, blob);
    }

    const content = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(content);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'timestamp_images.zip';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('✅ ZIP berhasil didownload (' + state.images.length + ' gambar)', 'success');
  } catch (err) {
    console.error('Download ZIP error:', err);
    toast('❌ Gagal membuat ZIP: ' + err.message, 'error');
  } finally {
    btnAll.innerHTML = origHTML;
    btnAll.disabled = false;
  }
}

/* =================== HISTORY (Undo/Redo) =================== */
function pushHistory() {
  const snap = JSON.stringify(collectSnapshot());
  state.history = state.history.slice(0, state.historyIdx + 1);
  state.history.push(snap);
  state.historyIdx++;
}
function collectSnapshot() {
  return { tsX: state.tsX, tsY: state.tsY, tsPosition: state.tsPosition };
}
$('btnUndo').addEventListener('click', () => {
  if (state.historyIdx > 0) {
    state.historyIdx--;
    applySnapshot(JSON.parse(state.history[state.historyIdx]));
  }
});
$('btnRedo').addEventListener('click', () => {
  if (state.historyIdx < state.history.length - 1) {
    state.historyIdx++;
    applySnapshot(JSON.parse(state.history[state.historyIdx]));
  }
});
function applySnapshot(snap) {
  state.tsX = snap.tsX; state.tsY = snap.tsY; state.tsPosition = snap.tsPosition;
  updateAll();
}

/* =================== SAVE / LOAD PRESET =================== */
$('btnSavePreset').addEventListener('click', () => {
  const data = {
    fontFamily: $('fontFamily').value,
    fontSize: $('fontSize').value,
    fontBold: $('fontBold').checked,
    fontColor: $('fontColor').value,
    fontOpacity: $('fontOpacity').value,
    bgStyle: $('bgStyle').value,
    bgColor: $('bgColor').value,
    bgOpacity: $('bgOpacity').value,
    paddingH: $('paddingH').value,
    paddingV: $('paddingV').value,
    borderRadius: $('borderRadius').value,
    showBorder: $('showBorder').checked,
    borderColor: $('borderColor').value,
    borderWidth: $('borderWidth').value,
    rotation: $('rotation').value,
    tsFormat: $('tsFormat').value,
    extraText: $('extraText') ? $('extraText').value : '',
    tsPosition: state.tsPosition,
  };
  localStorage.setItem('ts_preset_saved', JSON.stringify(data));
  toast('💾 Pengaturan disimpan', 'success');
});
$('btnLoadPreset').addEventListener('click', () => {
  const raw = localStorage.getItem('ts_preset_saved');
  if (!raw) { toast('❌ Tidak ada pengaturan tersimpan', 'error'); return; }
  try {
    const p = JSON.parse(raw);
    Object.keys(p).forEach(k => {
      const el = $(k);
      if (!el) return;
      if (el.type === 'checkbox') el.checked = p[k];
      else el.value = p[k];
    });
    $('fontColorHex').value = p.fontColor;
    $('bgColorHex').value = p.bgColor;
    $('fontOpacityVal').textContent = p.fontOpacity + '%';
    $('bgOpacityVal').textContent = p.bgOpacity + '%';
    $('borderRadiusVal').textContent = p.borderRadius + 'px';
    $('rotationVal').textContent = p.rotation + '°';
    if (p.tsPosition) {
      state.tsPosition = p.tsPosition;
      $('positionGrid').querySelectorAll('.pos-btn').forEach(b => b.classList.toggle('active', b.dataset.pos === p.tsPosition));
    }
    $('bgColorRow').style.display = p.bgStyle === 'none' ? 'none' : 'flex';
    $('borderOptions').style.display = p.showBorder ? 'block' : 'none';
    updateAll();
    toast('📂 Pengaturan dimuat', 'success');
  } catch (e) { toast('❌ Gagal memuat pengaturan', 'error'); }
});

$('btnReset').addEventListener('click', () => {
  if (!confirm('Reset semua ke default?')) return;
  location.reload();
});

/* =================== HELP MODAL =================== */
$('btnHelp').addEventListener('click', () => { $('helpModal').style.display = 'flex'; });
$('closeHelp').addEventListener('click', () => { $('helpModal').style.display = 'none'; });
$('helpModal').addEventListener('click', e => { if (e.target === $('helpModal')) $('helpModal').style.display = 'none'; });

/* =================== TOAST =================== */
function toast(msg, type = 'info', duration = 3000) {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  toastCont.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; setTimeout(() => el.remove(), 300); }, duration);
}

/* =================== INIT =================== */
state.liveInterval = startClock();
updatePreview();
// Set initial datetime-local to now
const now = new Date();
$('customDateTime').value = now.toISOString().slice(0, 16);
// Quality display
$('qualityVal').textContent = $('quality').value;

// Handle quality group visibility with PNG
$('outputFormat').addEventListener('change', () => {
  const qg = $('qualityGroup');
  if (qg) qg.style.display = $('outputFormat').value === 'png' ? 'none' : 'block';
});

// Initial range label sync
$('fontOpacityVal').textContent = $('fontOpacity').value + '%';
$('bgOpacityVal').textContent = $('bgOpacity').value + '%';
$('borderRadiusVal').textContent = $('borderRadius').value + 'px';
$('rotationVal').textContent = $('rotation').value + '°';
