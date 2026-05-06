/**
 * NEXUS VAULT — Gaming File Share
 * Main Script
 */

/* ============================================================
   AUDIO ENGINE — Web Audio API synth sounds (no external files)
   ============================================================ */
const AudioCtx = window.AudioContext || window.webkitAudioContext;
let audioCtx = null;

function getAudioCtx() {
  if (!audioCtx) {
    try { audioCtx = new AudioCtx(); } catch(e) { return null; }
  }
  return audioCtx;
}

/**
 * Play a short synthesized sound effect
 * @param {'click'|'success'|'error'|'delete'|'download'|'share'} type
 */
function playSound(type) {
  const ctx = getAudioCtx();
  if (!ctx) return;

  const sounds = {
    click:    () => synth(ctx, [440, 660],       [0.05, 0.05], 'square',   0.08),
    success:  () => synth(ctx, [440, 550, 660],  [0.1, 0.1, 0.2], 'sine', 0.12),
    error:    () => synth(ctx, [300, 200],        [0.1, 0.3],  'sawtooth', 0.15),
    delete:   () => synth(ctx, [440, 220, 110],  [0.05, 0.1, 0.2], 'square', 0.1),
    download: () => synth(ctx, [330, 440, 550, 660], [0.06,0.06,0.06,0.2], 'sine', 0.1),
    share:    () => synth(ctx, [550, 660, 770],  [0.05,0.05,0.2], 'triangle', 0.1),
  };

  try {
    (sounds[type] || sounds.click)();
  } catch(e) { /* silent fail */ }
}

function synth(ctx, freqs, durations, wave, vol) {
  let t = ctx.currentTime;
  freqs.forEach((freq, i) => {
    const osc  = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + durations[i]);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + durations[i]);
    t += durations[i] * 0.7;
  });
}


/* ============================================================
   PARTICLE BACKGROUND
   ============================================================ */
(function initCanvas() {
  const canvas = document.getElementById('bg-canvas');
  const ctx    = canvas.getContext('2d');
  let W, H, particles;

  const PARTICLE_COUNT = 80;
  const COLORS = ['#00f5ff', '#b44fff', '#1a4bff', '#ff2d78'];

  function resize() {
    W = canvas.width  = window.innerWidth;
    H = canvas.height = window.innerHeight;
  }

  function makeParticle() {
    return {
      x:  Math.random() * W,
      y:  Math.random() * H,
      r:  Math.random() * 1.5 + 0.5,
      vx: (Math.random() - 0.5) * 0.4,
      vy: (Math.random() - 0.5) * 0.4,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      alpha: Math.random() * 0.5 + 0.1,
    };
  }

  function init() {
    resize();
    particles = Array.from({ length: PARTICLE_COUNT }, makeParticle);
  }

  function drawGrid() {
    ctx.strokeStyle = 'rgba(0,245,255,0.022)';
    ctx.lineWidth = 1;
    const step = 60;
    for (let x = 0; x < W; x += step) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = 0; y < H; y += step) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
  }

  function connectNearby() {
    for (let i = 0; i < particles.length; i++) {
      for (let j = i + 1; j < particles.length; j++) {
        const dx = particles[i].x - particles[j].x;
        const dy = particles[i].y - particles[j].y;
        const dist = Math.sqrt(dx*dx + dy*dy);
        if (dist < 120) {
          ctx.beginPath();
          ctx.strokeStyle = `rgba(0,245,255,${0.04 * (1 - dist/120)})`;
          ctx.lineWidth = 0.5;
          ctx.moveTo(particles[i].x, particles[i].y);
          ctx.lineTo(particles[j].x, particles[j].y);
          ctx.stroke();
        }
      }
    }
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);

    // Radial gradient background
    const grad = ctx.createRadialGradient(W/2, H/2, 0, W/2, H/2, Math.max(W,H)*0.7);
    grad.addColorStop(0,   'rgba(14, 8, 40, 1)');
    grad.addColorStop(0.5, 'rgba(6, 4, 20, 1)');
    grad.addColorStop(1,   'rgba(4, 4, 15, 1)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    drawGrid();
    connectNearby();

    particles.forEach(p => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.globalAlpha = p.alpha;
      ctx.fill();
      ctx.globalAlpha = 1;

      p.x += p.vx;
      p.y += p.vy;
      if (p.x < 0 || p.x > W) p.vx *= -1;
      if (p.y < 0 || p.y > H) p.vy *= -1;
    });

    requestAnimationFrame(draw);
  }

  window.addEventListener('resize', resize);
  init();
  draw();
})();


/* ============================================================
   STATE — localStorage-backed file store
   ============================================================ */
const STORAGE_KEY = 'nexusvault_files';

function loadFiles() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
  } catch { return []; }
}

function saveFiles(files) {
  // Only save metadata (not actual file data — just the stored base64 ref)
  localStorage.setItem(STORAGE_KEY, JSON.stringify(files));
}

let fileStore = loadFiles();   // Array of { id, name, size, type, date, dataUrl }


/* ============================================================
   UI HELPERS
   ============================================================ */

/** Show a toast notification */
function showToast(message, type = 'info') {
  const icons = { success: '✔', error: '✖', info: 'ℹ' };
  const container = document.getElementById('toast-container');

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `<span class="toast-icon">${icons[type] || 'ℹ'}</span><span>${message}</span>`;

  container.appendChild(toast);
  setTimeout(() => { toast.remove(); }, 3100);
}

/** Update hero stats */
function updateStats() {
  const count  = fileStore.length;
  const bytes  = fileStore.reduce((sum, f) => sum + (f.size || 0), 0);
  document.getElementById('stat-files').textContent = count;
  document.getElementById('stat-size').textContent  = formatSize(bytes);
}

/** Format bytes to human-readable */
function formatSize(bytes) {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return (bytes / Math.pow(1024, i)).toFixed(i > 0 ? 1 : 0) + ' ' + units[i];
}

/** Get file extension category */
function getExtClass(filename) {
  const ext = filename.split('.').pop().toLowerCase();
  if (['png','jpg','jpeg','gif','svg','webp','bmp'].includes(ext)) return 'ext-img';
  if (['mp4','mkv','avi','mov','webm'].includes(ext))              return 'ext-vid';
  if (['pdf','doc','docx','txt','md','xlsx','pptx'].includes(ext)) return 'ext-doc';
  if (['zip','rar','7z','tar','gz'].includes(ext))                 return 'ext-zip';
  if (['exe','dmg','msi','sh','bat'].includes(ext))                return 'ext-exe';
  return 'ext-misc';
}

function getExtLabel(filename) {
  return (filename.split('.').pop() || 'BIN').toUpperCase().slice(0, 4);
}

/** Generate a fake shareable link */
function generateLink(id) {
  const hash = btoa(id + Date.now()).replace(/[^a-zA-Z0-9]/g, '').slice(0, 16);
  return `https://nexusvault.gg/f/${hash}`;
}

/** Generate unique ID */
function uid() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/** Show/hide spinner */
function showSpinner() { document.getElementById('spinner-overlay').style.display = 'flex'; }
function hideSpinner() { document.getElementById('spinner-overlay').style.display = 'none'; }

/* Share modal */
let _currentShareLink = '';

function openShareModal(link) {
  _currentShareLink = link;
  document.getElementById('share-link-text').textContent = link;
  document.getElementById('share-modal').style.display = 'flex';
}

function closeModal() {
  document.getElementById('share-modal').style.display = 'none';
}

function copyLink() {
  playSound('click');
  navigator.clipboard.writeText(_currentShareLink).then(() => {
    showToast('LINK COPIED TO CLIPBOARD', 'success');
  }).catch(() => {
    showToast('COPY FAILED — MANUAL COPY REQUIRED', 'error');
  });
}


/* ============================================================
   RENDER FILE LIST
   ============================================================ */
function renderFiles() {
  const list       = document.getElementById('file-list');
  const emptyState = document.getElementById('empty-state');

  // Clear existing items (keep empty state element)
  [...list.querySelectorAll('.file-item')].forEach(el => el.remove());

  if (fileStore.length === 0) {
    emptyState.style.display = 'block';
    updateStats();
    return;
  }

  emptyState.style.display = 'none';

  fileStore.forEach((file, idx) => {
    const item = document.createElement('div');
    item.className = 'file-item';
    item.dataset.id = file.id;

    item.innerHTML = `
      <div class="file-ext ${getExtClass(file.name)}">${getExtLabel(file.name)}</div>
      <div class="file-info">
        <div class="file-name" title="${file.name}">${file.name}</div>
        <div class="file-meta">
          <span>${formatSize(file.size)}</span>
          <span>${file.date}</span>
        </div>
      </div>
      <div class="file-actions">
        <button class="btn-action btn-download" title="Download" onclick="downloadFile('${file.id}')">⬇</button>
        <button class="btn-action btn-share"    title="Share"    onclick="shareFile('${file.id}')">⬡</button>
        <button class="btn-action btn-delete"   title="Delete"   onclick="deleteFile('${file.id}')">✕</button>
      </div>
    `;

    // Staggered animation
    item.style.animationDelay = `${idx * 0.04}s`;
    list.appendChild(item);
  });

  updateStats();
}


/* ============================================================
   FILE ACTIONS
   ============================================================ */
function downloadFile(id) {
  playSound('download');
  const file = fileStore.find(f => f.id === id);
  if (!file) return;

  showSpinner();
  setTimeout(() => {
    hideSpinner();
    if (file.dataUrl) {
      const a  = document.createElement('a');
      a.href     = file.dataUrl;
      a.download = file.name;
      a.click();
      showToast(`DOWNLOADING: ${file.name}`, 'success');
    } else {
      showToast('FILE DATA NOT AVAILABLE', 'error');
    }
  }, 600);
}

function shareFile(id) {
  playSound('share');
  const file = fileStore.find(f => f.id === id);
  if (!file) return;
  const link = generateLink(id);
  openShareModal(link);
  showToast('SHARE LINK GENERATED', 'info');
}

function deleteFile(id) {
  playSound('delete');
  const item = document.querySelector(`.file-item[data-id="${id}"]`);
  if (item) {
    item.style.transition = 'opacity 0.25s, transform 0.25s';
    item.style.opacity    = '0';
    item.style.transform  = 'translateX(20px)';
    setTimeout(() => {
      fileStore = fileStore.filter(f => f.id !== id);
      saveFiles(fileStore);
      renderFiles();
      showToast('FILE PURGED FROM VAULT', 'info');
    }, 260);
  }
}

function clearAllFiles() {
  playSound('delete');
  if (fileStore.length === 0) {
    showToast('VAULT IS ALREADY EMPTY', 'info');
    return;
  }
  fileStore = [];
  saveFiles(fileStore);
  renderFiles();
  showToast('ALL FILES PURGED', 'error');
}


/* ============================================================
   UPLOAD FLOW
   ============================================================ */
let _isUploading = false;

function startUpload(files) {
  if (_isUploading) return;
  if (!files || files.length === 0) return;

  const fileArray = Array.from(files);
  let   idx       = 0;

  function uploadNext() {
    if (idx >= fileArray.length) {
      _isUploading = false;
      document.getElementById('progress-wrap').style.display = 'none';
      showToast(`${fileArray.length} FILE(S) UPLOADED SUCCESSFULLY`, 'success');
      playSound('success');
      saveFiles(fileStore);
      renderFiles();
      return;
    }

    const file = fileArray[idx];
    idx++;

    _isUploading = true;
    animateProgress(file.name, () => {
      // Read file as base64 data URL
      const reader = new FileReader();
      reader.onload = (e) => {
        const entry = {
          id:      uid(),
          name:    file.name,
          size:    file.size,
          type:    file.type,
          date:    new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' }),
          dataUrl: e.target.result,
        };

        // Size guard: skip storing data URLs > 10 MB to avoid localStorage quota errors
        if (file.size > 10 * 1024 * 1024) entry.dataUrl = null;

        fileStore.push(entry);
        uploadNext();
      };
      reader.onerror = () => {
        showToast(`ERROR READING: ${file.name}`, 'error');
        playSound('error');
        uploadNext();
      };
      reader.readAsDataURL(file);
    });
  }

  uploadNext();
}

/** Animate the progress bar, call callback when "done" */
function animateProgress(filename, callback) {
  const wrap  = document.getElementById('progress-wrap');
  const fill  = document.getElementById('progress-fill');
  const fnEl  = document.getElementById('progress-filename');
  const pctEl = document.getElementById('progress-pct');

  wrap.style.display = 'block';
  fnEl.textContent   = filename.toUpperCase().slice(0, 32) + (filename.length > 32 ? '…' : '');
  fill.style.width   = '0%';

  let pct = 0;
  // Randomised speed curve for realism
  const interval = setInterval(() => {
    const step = Math.random() * 12 + 4;
    pct = Math.min(pct + step, 100);
    fill.style.width   = pct + '%';
    pctEl.textContent  = Math.floor(pct) + '%';

    if (pct >= 100) {
      clearInterval(interval);
      setTimeout(callback, 200);
    }
  }, 80);
}


/* ============================================================
   DROP ZONE & FILE INPUT
   ============================================================ */
const dropZone  = document.getElementById('drop-zone');
const fileInput = document.getElementById('file-input');

// Click the drop zone (not the button) to trigger file picker
dropZone.addEventListener('click', (e) => {
  if (e.target.closest('.btn-pick')) return;
  playSound('click');
  fileInput.click();
});

fileInput.addEventListener('change', () => {
  if (fileInput.files.length) {
    playSound('click');
    startUpload(fileInput.files);
    fileInput.value = ''; // reset so same files can be re-selected
  }
});

// Drag-and-drop
dropZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropZone.classList.add('drag-over');
});

dropZone.addEventListener('dragleave', () => {
  dropZone.classList.remove('drag-over');
});

dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('drag-over');
  playSound('click');
  startUpload(e.dataTransfer.files);
});

// Close modal when clicking outside
document.getElementById('share-modal').addEventListener('click', (e) => {
  if (e.target === document.getElementById('share-modal')) closeModal();
});

// Button pick sound
document.getElementById('btn-pick').addEventListener('click', () => {
  playSound('click');
});


/* ============================================================
   INIT
   ============================================================ */
renderFiles();
