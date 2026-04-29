/**
 * DECIDER — Project Decision Maker
 * script.js — All application logic
 *
 * Sections:
 *   1. State & Constants
 *   2. Utility Helpers
 *   3. LocalStorage Persistence
 *   4. Mode Toggle
 *   5. Wheel Module
 *   6. Matrix Module
 *   7. Celebration Overlay
 *   8. Init
 */

'use strict';

// ════════════════════════════════════════════════════════════
// 1. STATE & CONSTANTS
// ════════════════════════════════════════════════════════════

/** Colour palette for wheel segments */
const PALETTE = [
  '#f5c842', '#3ef6e8', '#ff4f5e', '#a78bfa',
  '#3effa0', '#f97316', '#60a5fa', '#fb7185',
  '#34d399', '#fbbf24', '#818cf8', '#e879f9',
];

/** Application state */
const state = {
  mode: 'wheel',      // 'wheel' | 'matrix'

  // Wheel
  wheelOptions: [],   // [{ id, label, color }]
  wheelHistory: [],   // [{ label, color, timestamp }]

  // Matrix
  criteria: [],       // [{ id, name, weight }]
  matrixOptions: [],  // [{ id, name }]
  scores: {},         // { optionId_criterionId: value }
};

let wheelAngle  = 0;   // current wheel rotation (degrees)
let isSpinning  = false;
let audioCtx    = null; // Web Audio API context for tick sounds


// ════════════════════════════════════════════════════════════
// 2. UTILITY HELPERS
// ════════════════════════════════════════════════════════════

/** Generate a simple unique id */
const uid = () => Math.random().toString(36).slice(2, 9);

/** Format a Date to HH:MM */
const formatTime = (d) =>
  new Date(d).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** Clamp a value between min and max */
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/** Convert degrees to radians */
const toRad = (deg) => (deg * Math.PI) / 180;

/** Ease-out-cubic for wheel spin deceleration */
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);


// ════════════════════════════════════════════════════════════
// 3. LOCALSTORAGE PERSISTENCE
// ════════════════════════════════════════════════════════════

const STORAGE_KEY = 'decider_state_v1';

/** Persist relevant state to localStorage */
function saveState() {
  const payload = {
    wheelOptions:  state.wheelOptions,
    wheelHistory:  state.wheelHistory.slice(0, 30), // keep last 30
    criteria:      state.criteria,
    matrixOptions: state.matrixOptions,
    scores:        state.scores,
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch (e) {
    console.warn('Could not save state:', e);
  }
}

/** Load state from localStorage */
function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    Object.assign(state, parsed);
  } catch (e) {
    console.warn('Could not load state:', e);
  }
}


// ════════════════════════════════════════════════════════════
// 4. MODE TOGGLE
// ════════════════════════════════════════════════════════════

const btnWheel  = document.getElementById('btn-wheel');
const btnMatrix = document.getElementById('btn-matrix');
const panelWheel  = document.getElementById('panel-wheel');
const panelMatrix = document.getElementById('panel-matrix');
const slider    = document.querySelector('.toggle-slider');

/**
 * Switch between Wheel and Matrix modes.
 * Slides the toggle indicator and shows/hides panels.
 */
function setMode(mode) {
  state.mode = mode;

  const isWheel = mode === 'wheel';

  // Update ARIA + classes
  btnWheel.setAttribute('aria-selected', isWheel);
  btnMatrix.setAttribute('aria-selected', !isWheel);
  btnWheel.classList.toggle('active', isWheel);
  btnMatrix.classList.toggle('active', !isWheel);

  // Animate slider
  const ref = isWheel ? btnWheel : btnMatrix;
  slider.style.width  = ref.offsetWidth  + 'px';
  slider.style.transform = isWheel
    ? 'translateX(0)'
    : `translateX(${btnWheel.offsetWidth + 2}px)`;

  panelWheel.classList.toggle('hidden', !isWheel);
  panelMatrix.classList.toggle('hidden', isWheel);
}

/** Initialise toggle slider size */
function initToggle() {
  // Set initial slider width
  slider.style.width  = btnWheel.offsetWidth  + 'px';
  slider.style.height = btnWheel.offsetHeight + 'px';
  slider.style.transform = 'translateX(0)';

  btnWheel.addEventListener('click',  () => setMode('wheel'));
  btnMatrix.addEventListener('click', () => setMode('matrix'));
}


// ════════════════════════════════════════════════════════════
// 5. WHEEL MODULE
// ════════════════════════════════════════════════════════════

const wheelCanvas   = document.getElementById('wheel-canvas');
const wheelCtx      = wheelCanvas.getContext('2d');
const wheelInput    = document.getElementById('wheel-input');
const wheelAddBtn   = document.getElementById('wheel-add-btn');
const wheelList     = document.getElementById('wheel-option-list');
const wheelClearBtn = document.getElementById('wheel-clear-btn');
const spinBtn       = document.getElementById('spin-btn');
const countNum      = document.getElementById('option-count-num');
const historyList   = document.getElementById('wheel-history-list');

// ── Drawing ──────────────────────────────────────────────────

/**
 * Draw the full wheel on the canvas.
 * Handles 0-options (empty state), 1-option, and multi-option cases.
 */
function drawWheel() {
  const canvas = wheelCanvas;
  const ctx    = wheelCtx;
  const W = canvas.width, H = canvas.height;
  const cx = W / 2, cy = H / 2;
  const R = cx - 6; // radius with small inset

  ctx.clearRect(0, 0, W, H);

  const opts = state.wheelOptions;

  if (opts.length === 0) {
    // Empty placeholder
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = '#0d1120';
    ctx.fill();
    ctx.strokeStyle = 'rgba(245,200,66,0.15)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.font = '600 18px DM Sans, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Add options to spin', cx, cy);
    ctx.restore();
    return;
  }

  if (opts.length === 1) {
    // Single option — full circle
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = opts[0].color;
    ctx.fill();
    ctx.fillStyle = '#07090f';
    ctx.font = 'bold 22px Bebas Neue, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(opts[0].label, cx, cy);
    ctx.restore();
    return;
  }

  const segAngle = (Math.PI * 2) / opts.length;
  const startOffset = toRad(wheelAngle) - Math.PI / 2;

  opts.forEach((opt, i) => {
    const startA = startOffset + i * segAngle;
    const endA   = startA + segAngle;
    const midA   = startA + segAngle / 2;

    // Segment fill
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, R, startA, endA);
    ctx.closePath();
    ctx.fillStyle = opt.color;
    ctx.fill();

    // Subtle inner shadow border
    ctx.strokeStyle = 'rgba(7,9,15,0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // Label text
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(midA);

    // Clamp font size to fit
    const maxLen  = R * 0.55;
    const fontSize = clamp(11, 10, 15);
    ctx.font = `bold ${fontSize}px DM Sans, sans-serif`;

    const label = opt.label.length > 14
      ? opt.label.slice(0, 13) + '…'
      : opt.label;

    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    // Drop shadow for readability
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur  = 4;
    ctx.fillStyle   = getContrastColor(opt.color);
    ctx.fillText(label, R - 14, 0);
    ctx.restore();
  });

  // Outer ring
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(245,200,66,0.3)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

/**
 * Return black or white for best contrast against a hex color.
 */
function getContrastColor(hex) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  // Luminance formula
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.55 ? '#07090f' : '#f0f2ff';
}

// ── Option Management ─────────────────────────────────────────

/**
 * Add a new wheel option from the input field.
 */
function addWheelOption() {
  const label = wheelInput.value.trim();
  if (!label) return;
  if (state.wheelOptions.length >= 12) {
    shakeElement(wheelInput);
    return;
  }
  const color = PALETTE[state.wheelOptions.length % PALETTE.length];
  state.wheelOptions.push({ id: uid(), label, color });
  wheelInput.value = '';
  wheelInput.focus();
  renderWheelList();
  drawWheel();
  saveState();
}

/**
 * Delete a wheel option by id.
 */
function deleteWheelOption(id) {
  state.wheelOptions = state.wheelOptions.filter(o => o.id !== id);
  // Re-assign colours for visual consistency
  state.wheelOptions.forEach((o, i) => { o.color = PALETTE[i % PALETTE.length]; });
  renderWheelList();
  drawWheel();
  saveState();
}

/**
 * Render the sidebar list of wheel options.
 */
function renderWheelList() {
  wheelList.innerHTML = '';
  countNum.textContent = state.wheelOptions.length;

  if (state.wheelOptions.length === 0) {
    const li = document.createElement('li');
    li.className = 'history-empty';
    li.textContent = 'No options yet. Add some!';
    wheelList.appendChild(li);
    return;
  }

  state.wheelOptions.forEach(opt => {
    const li = document.createElement('li');
    li.className = 'option-item';
    li.dataset.id = opt.id;
    li.innerHTML = `
      <span class="option-color-dot" style="background:${opt.color}"></span>
      <span class="option-label">${escapeHtml(opt.label)}</span>
      <div class="option-actions">
        <button class="option-btn edit" title="Edit" aria-label="Edit ${escapeHtml(opt.label)}">✎</button>
        <button class="option-btn delete" title="Delete" aria-label="Delete ${escapeHtml(opt.label)}">✕</button>
      </div>
    `;

    // Edit
    li.querySelector('.edit').addEventListener('click', () => startEditWheelOption(opt.id, li));
    // Delete
    li.querySelector('.delete').addEventListener('click', () => deleteWheelOption(opt.id));

    wheelList.appendChild(li);
  });
}

/**
 * Inline-edit a wheel option label.
 */
function startEditWheelOption(id, li) {
  const opt = state.wheelOptions.find(o => o.id === id);
  if (!opt) return;

  const labelSpan = li.querySelector('.option-label');
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'option-label-input';
  input.value = opt.label;
  input.maxLength = 30;
  labelSpan.replaceWith(input);
  input.focus();
  input.select();

  const commit = () => {
    const val = input.value.trim() || opt.label;
    opt.label = val;
    saveState();
    renderWheelList();
    drawWheel();
  };
  input.addEventListener('blur', commit);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') input.blur();
    if (e.key === 'Escape') { input.value = opt.label; input.blur(); }
  });
}

/**
 * Render the spin history sidebar.
 */
function renderWheelHistory() {
  historyList.innerHTML = '';
  if (state.wheelHistory.length === 0) {
    const li = document.createElement('li');
    li.className = 'history-empty';
    li.textContent = 'No spins yet.';
    historyList.appendChild(li);
    return;
  }
  // Show most recent first, max 10
  [...state.wheelHistory].reverse().slice(0, 10).forEach(h => {
    const li = document.createElement('li');
    li.className = 'history-item';
    li.innerHTML = `
      <span class="history-item-dot" style="background:${h.color}"></span>
      <span class="history-item-label">${escapeHtml(h.label)}</span>
      <span class="history-item-time">${formatTime(h.timestamp)}</span>
    `;
    historyList.appendChild(li);
  });
}

// ── Spin Logic ────────────────────────────────────────────────

/**
 * Kick off the wheel spin animation.
 * Uses requestAnimationFrame with eased deceleration.
 */
function spinWheel() {
  if (isSpinning || state.wheelOptions.length < 2) {
    if (state.wheelOptions.length < 2) shakeElement(spinBtn);
    return;
  }

  isSpinning = true;
  spinBtn.disabled = true;
  wheelCanvas.classList.add('spinning');

  // Choose random full rotations + extra offset
  const extraSpins  = 5 + Math.floor(Math.random() * 5);     // 5–10 full spins
  const totalDegrees = extraSpins * 360 + Math.random() * 360;
  const duration     = 4000 + Math.random() * 1500;           // 4–5.5 s
  const startAngle   = wheelAngle;
  const startTime    = performance.now();

  let lastTickAngle = wheelAngle;

  initAudio();

  function frame(now) {
    const elapsed  = now - startTime;
    const progress = Math.min(elapsed / duration, 1);
    const eased    = easeOutCubic(progress);

    wheelAngle = startAngle + totalDegrees * eased;
    drawWheel();

    // Tick sound — trigger on each segment crossing
    const segSize = 360 / state.wheelOptions.length;
    const currentSeg = Math.floor(wheelAngle / segSize);
    const lastSeg    = Math.floor(lastTickAngle / segSize);
    if (currentSeg !== lastSeg) playTick(eased);
    lastTickAngle = wheelAngle;

    if (progress < 1) {
      requestAnimationFrame(frame);
    } else {
      // Determine winner
      onSpinComplete(totalDegrees, startAngle);
    }
  }

  requestAnimationFrame(frame);
}

/**
 * Called when the spin animation ends.
 * Calculates which segment is at the top pointer position.
 */
function onSpinComplete(totalDegrees, startAngle) {
  isSpinning = false;
  spinBtn.disabled = false;
  wheelCanvas.classList.remove('spinning');

  const n = state.wheelOptions.length;
  const segAngle = 360 / n;

  // The pointer is at the top (270° in canvas terms = -90° offset)
  // Normalize final angle to find which segment is at top
  const finalAngle = ((startAngle + totalDegrees) % 360 + 360) % 360;
  // The segment index under the pointer (top = 270 deg from 0)
  const pointerOffset = (360 - finalAngle + 270) % 360;
  const winnerIndex   = Math.floor(pointerOffset / segAngle) % n;
  const winner        = state.wheelOptions[winnerIndex];

  // Record history
  state.wheelHistory.push({
    label:     winner.label,
    color:     winner.color,
    timestamp: Date.now(),
  });
  renderWheelHistory();
  saveState();

  // Show celebration
  showCelebration(winner.label, winner.color);
}

// ── Audio ─────────────────────────────────────────────────────

/** Lazy-initialise the Web Audio API context */
function initAudio() {
  if (!audioCtx) {
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) { /* silently fail on browsers without Web Audio */ }
  }
}

/**
 * Play a short tick sound.
 * @param {number} progress 0–1, used to pitch the tick higher as it slows
 */
function playTick(progress) {
  if (!audioCtx) return;
  try {
    const osc  = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);

    // Higher pitch at slow speeds (end of spin)
    osc.frequency.value = 220 + (1 - progress) * 340;
    osc.type = 'triangle';
    gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.04);

    osc.start(audioCtx.currentTime);
    osc.stop(audioCtx.currentTime + 0.04);
  } catch (e) { /* ignore */ }
}

// ── Shake Animation ───────────────────────────────────────────
function shakeElement(el) {
  el.style.animation = 'none';
  el.getBoundingClientRect(); // reflow
  el.style.animation = 'shake 0.35s ease';
  el.addEventListener('animationend', () => { el.style.animation = ''; }, { once: true });
}

// Add shake keyframes dynamically
const shakeStyle = document.createElement('style');
shakeStyle.textContent = `
@keyframes shake {
  0%,100% { transform: translateX(0); }
  20%      { transform: translateX(-6px); }
  40%      { transform: translateX(6px); }
  60%      { transform: translateX(-4px); }
  80%      { transform: translateX(4px); }
}`;
document.head.appendChild(shakeStyle);


// ════════════════════════════════════════════════════════════
// 6. MATRIX MODULE
// ════════════════════════════════════════════════════════════

const criteriaNameInput   = document.getElementById('criteria-name-input');
const criteriaWeightInput = document.getElementById('criteria-weight-input');
const criteriaAddBtn      = document.getElementById('criteria-add-btn');
const criteriaList        = document.getElementById('criteria-list');
const weightBarFill       = document.getElementById('weight-bar-fill');
const weightTotal         = document.getElementById('weight-total');

const matrixOptionInput   = document.getElementById('matrix-option-input');
const matrixOptionAddBtn  = document.getElementById('matrix-option-add-btn');
const matrixOptionList    = document.getElementById('matrix-option-list');

const scoreThead          = document.getElementById('score-thead');
const scoreTbody          = document.getElementById('score-tbody');
const calculateBtn        = document.getElementById('calculate-btn');
const resultCard          = document.getElementById('result-card');
const resultContent       = document.getElementById('result-content');
const resultBreakdown     = document.getElementById('result-breakdown');
const resetMatrixBtn      = document.getElementById('reset-matrix-btn');

// ── Criteria ──────────────────────────────────────────────────

/**
 * Add a criterion from the input fields.
 */
function addCriterion() {
  const name   = criteriaNameInput.value.trim();
  const weight = parseInt(criteriaWeightInput.value, 10);

  if (!name || isNaN(weight) || weight < 1 || weight > 100) {
    if (!name) shakeElement(criteriaNameInput);
    else shakeElement(criteriaWeightInput);
    return;
  }

  const currentTotal = state.criteria.reduce((s, c) => s + c.weight, 0);
  if (currentTotal + weight > 100) {
    shakeElement(criteriaWeightInput);
    criteriaWeightInput.value = 100 - currentTotal;
    return;
  }

  state.criteria.push({ id: uid(), name, weight });
  criteriaNameInput.value   = '';
  criteriaWeightInput.value = '';
  criteriaNameInput.focus();

  renderCriteriaList();
  updateWeightBar();
  renderScoreTable();
  saveState();
}

/**
 * Delete a criterion by id.
 */
function deleteCriterion(id) {
  state.criteria = state.criteria.filter(c => c.id !== id);
  // Remove associated score keys
  Object.keys(state.scores).forEach(k => {
    if (k.includes('_' + id)) delete state.scores[k];
  });
  renderCriteriaList();
  updateWeightBar();
  renderScoreTable();
  saveState();
}

/**
 * Render the criteria list.
 */
function renderCriteriaList() {
  criteriaList.innerHTML = '';
  if (state.criteria.length === 0) {
    const li = document.createElement('li');
    li.className = 'history-empty';
    li.textContent = 'No criteria yet.';
    criteriaList.appendChild(li);
    return;
  }
  state.criteria.forEach(c => {
    const li = document.createElement('li');
    li.className = 'criteria-item';
    li.innerHTML = `
      <span class="criteria-name">${escapeHtml(c.name)}</span>
      <span class="criteria-weight-badge">${c.weight}%</span>
      <button class="option-btn delete" title="Delete" aria-label="Remove ${escapeHtml(c.name)}">✕</button>
    `;
    li.querySelector('.delete').addEventListener('click', () => deleteCriterion(c.id));
    criteriaList.appendChild(li);
  });
}

/**
 * Update the weight progress bar.
 */
function updateWeightBar() {
  const total = state.criteria.reduce((s, c) => s + c.weight, 0);
  const pct   = Math.min(total, 100);
  weightBarFill.style.width = pct + '%';

  const isOver     = total > 100;
  const isComplete = total === 100;

  weightBarFill.classList.toggle('over', isOver);
  weightTotal.classList.toggle('over', isOver);
  weightTotal.classList.toggle('complete', isComplete && !isOver);

  weightTotal.textContent = isOver
    ? `⚠ ${total}% (over!)`
    : isComplete
      ? `✓ 100% — ready!`
      : `${total}% used`;
}

// ── Matrix Options ────────────────────────────────────────────

/**
 * Add an option to the matrix.
 */
function addMatrixOption() {
  const name = matrixOptionInput.value.trim();
  if (!name) { shakeElement(matrixOptionInput); return; }
  if (state.matrixOptions.length >= 8) { shakeElement(matrixOptionInput); return; }

  state.matrixOptions.push({ id: uid(), name });
  matrixOptionInput.value = '';
  matrixOptionInput.focus();

  renderMatrixOptionList();
  renderScoreTable();
  saveState();
}

/**
 * Delete a matrix option.
 */
function deleteMatrixOption(id) {
  state.matrixOptions = state.matrixOptions.filter(o => o.id !== id);
  Object.keys(state.scores).forEach(k => {
    if (k.startsWith(id + '_')) delete state.scores[k];
  });
  renderMatrixOptionList();
  renderScoreTable();
  saveState();
}

/**
 * Render the matrix option chips.
 */
function renderMatrixOptionList() {
  matrixOptionList.innerHTML = '';
  if (state.matrixOptions.length === 0) {
    const li = document.createElement('li');
    li.className = 'history-empty';
    li.textContent = 'No options yet.';
    matrixOptionList.appendChild(li);
    return;
  }
  state.matrixOptions.forEach((opt, i) => {
    const li = document.createElement('li');
    li.className = 'option-item';
    li.innerHTML = `
      <span class="option-color-dot" style="background:${PALETTE[i % PALETTE.length]}"></span>
      <span class="option-label">${escapeHtml(opt.name)}</span>
      <div class="option-actions">
        <button class="option-btn delete" title="Delete" aria-label="Remove ${escapeHtml(opt.name)}">✕</button>
      </div>
    `;
    li.querySelector('.delete').addEventListener('click', () => deleteMatrixOption(opt.id));
    matrixOptionList.appendChild(li);
  });
}

// ── Score Table ───────────────────────────────────────────────

/**
 * Build or rebuild the scoring table.
 * Columns = options, Rows = criteria.
 */
function renderScoreTable() {
  scoreThead.innerHTML = '';
  scoreTbody.innerHTML = '';

  const opts = state.matrixOptions;
  const crit = state.criteria;

  if (opts.length === 0 || crit.length === 0) {
    const row = document.createElement('tr');
    const td  = document.createElement('td');
    td.colSpan = 99;
    td.className = 'history-empty';
    td.style.padding = '20px';
    td.textContent = opts.length === 0
      ? 'Add criteria and options to start scoring.'
      : 'Add options to score.';
    scoreTbody.appendChild(row);
    row.appendChild(td);
    return;
  }

  // Header row
  const headerRow = document.createElement('tr');
  const thCrit = document.createElement('th');
  thCrit.textContent = 'CRITERION';
  headerRow.appendChild(thCrit);

  const thWeight = document.createElement('th');
  thWeight.textContent = 'WEIGHT';
  headerRow.appendChild(thWeight);

  opts.forEach((opt, i) => {
    const th = document.createElement('th');
    th.className = 'option-header';
    th.textContent = opt.name;
    th.style.color = PALETTE[i % PALETTE.length];
    headerRow.appendChild(th);
  });
  scoreThead.appendChild(headerRow);

  // Data rows — one per criterion
  crit.forEach(c => {
    const tr = document.createElement('tr');

    const tdName = document.createElement('td');
    tdName.className = 'score-cell-label';
    tdName.textContent = c.name;
    tr.appendChild(tdName);

    const tdWeight = document.createElement('td');
    tdWeight.className = 'score-cell-weight';
    tdWeight.textContent = c.weight + '%';
    tr.appendChild(tdWeight);

    opts.forEach(opt => {
      const td = document.createElement('td');
      const key = `${opt.id}_${c.id}`;
      const input = document.createElement('input');
      input.type  = 'number';
      input.min   = '1';
      input.max   = '10';
      input.step  = '1';
      input.className = 'score-input';
      input.placeholder = '—';
      input.value = state.scores[key] !== undefined ? state.scores[key] : '';
      input.setAttribute('aria-label', `Score for ${opt.name} on ${c.name}`);

      input.addEventListener('input', () => {
        const v = parseInt(input.value, 10);
        if (!isNaN(v)) {
          state.scores[key] = clamp(v, 1, 10);
          input.value = state.scores[key];
        } else {
          delete state.scores[key];
        }
        saveState();
      });

      td.appendChild(input);
      tr.appendChild(td);
    });
    scoreTbody.appendChild(tr);
  });
}

// ── Calculation ───────────────────────────────────────────────

/**
 * Calculate weighted scores for all options and show results.
 */
function calculateMatrix() {
  const opts = state.matrixOptions;
  const crit = state.criteria;

  if (opts.length < 2) { alert('Add at least 2 options to compare.'); return; }
  if (crit.length === 0) { alert('Add at least one criterion.'); return; }

  const totalWeight = crit.reduce((s, c) => s + c.weight, 0);
  if (totalWeight !== 100) {
    alert(`Criteria weights must total 100%. Currently: ${totalWeight}%`);
    return;
  }

  // Calculate weighted score per option
  const results = opts.map((opt, i) => {
    let score = 0;
    crit.forEach(c => {
      const key = `${opt.id}_${c.id}`;
      const raw = state.scores[key] || 0;
      score += (raw * c.weight) / 100;
    });
    return { opt, score: Math.round(score * 100) / 100, color: PALETTE[i % PALETTE.length] };
  });

  // Sort descending
  results.sort((a, b) => b.score - a.score);
  const maxScore = results[0].score;

  // Show result card
  resultCard.classList.remove('hidden');
  resultCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

  resultContent.innerHTML = `
    <span class="result-trophy">🏆</span>
    <div>
      <div class="result-winner-name">${escapeHtml(results[0].opt.name)}</div>
      <div class="result-winner-score">
        Weighted score: <strong>${results[0].score.toFixed(2)}</strong> / 10
      </div>
    </div>
  `;

  resultBreakdown.innerHTML = '';
  results.forEach((r, idx) => {
    const pct = maxScore > 0 ? (r.score / maxScore) * 100 : 0;
    const row = document.createElement('div');
    row.className = 'result-row';
    row.innerHTML = `
      <span class="result-row-name">${escapeHtml(r.opt.name)}</span>
      <div class="result-bar-track">
        <div class="result-bar-fill ${idx === 0 ? 'winner' : ''}"
             style="width:0%" data-target="${pct}"></div>
      </div>
      <span class="result-score-label">${r.score.toFixed(2)}</span>
      ${idx === 0 ? '<span class="result-crown">👑</span>' : '<span class="result-crown"></span>'}
    `;
    resultBreakdown.appendChild(row);
  });

  // Animate bars
  requestAnimationFrame(() => {
    resultBreakdown.querySelectorAll('.result-bar-fill').forEach(bar => {
      setTimeout(() => { bar.style.width = bar.dataset.target + '%'; }, 50);
    });
  });
}

/**
 * Reset the decision matrix to a blank state.
 */
function resetMatrix() {
  if (!confirm('Reset the entire matrix? This cannot be undone.')) return;
  state.criteria      = [];
  state.matrixOptions = [];
  state.scores        = {};
  resultCard.classList.add('hidden');
  renderCriteriaList();
  updateWeightBar();
  renderMatrixOptionList();
  renderScoreTable();
  saveState();
}


// ════════════════════════════════════════════════════════════
// 7. CELEBRATION OVERLAY
// ════════════════════════════════════════════════════════════

const celebrationOverlay = document.getElementById('celebration-overlay');
const celebrationWinner  = document.getElementById('celebration-winner');
const celebrationClose   = document.getElementById('celebration-close');
const confettiCanvas     = document.getElementById('confetti-canvas');
const confettiCtx        = confettiCanvas.getContext('2d');

let confettiParticles = [];
let confettiAnim      = null;

/** Show the winner celebration screen */
function showCelebration(label, color) {
  celebrationWinner.textContent = label;
  celebrationWinner.style.color = color;
  celebrationWinner.style.textShadow = `0 0 60px ${color}80`;
  celebrationOverlay.classList.remove('hidden');
  launchConfetti(color);
}

/** Hide celebration */
function hideCelebration() {
  celebrationOverlay.classList.add('hidden');
  cancelAnimationFrame(confettiAnim);
  confettiParticles = [];
  confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
}

/**
 * Confetti particle system.
 * @param {string} primaryColor — Winner's color, used for ~30% of particles
 */
function launchConfetti(primaryColor) {
  confettiCanvas.width  = window.innerWidth;
  confettiCanvas.height = window.innerHeight;

  const colors = [primaryColor, '#f5c842', '#3ef6e8', '#ff4f5e', '#3effa0', '#a78bfa'];
  confettiParticles = [];

  for (let i = 0; i < 160; i++) {
    confettiParticles.push({
      x:    Math.random() * confettiCanvas.width,
      y:    -20 - Math.random() * 100,
      vx:   (Math.random() - 0.5) * 4,
      vy:   2 + Math.random() * 4,
      rot:  Math.random() * 360,
      vrot: (Math.random() - 0.5) * 10,
      w:    6 + Math.random() * 8,
      h:    4 + Math.random() * 4,
      color: colors[Math.floor(Math.random() * colors.length)],
      opacity: 1,
    });
  }

  function drawConfetti() {
    confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
    let alive = 0;
    confettiParticles.forEach(p => {
      p.x   += p.vx;
      p.y   += p.vy;
      p.rot += p.vrot;
      p.vy  += 0.06;   // gravity
      if (p.y > confettiCanvas.height - 60) p.opacity -= 0.025;

      if (p.opacity > 0) {
        alive++;
        confettiCtx.save();
        confettiCtx.translate(p.x, p.y);
        confettiCtx.rotate(toRad(p.rot));
        confettiCtx.globalAlpha = p.opacity;
        confettiCtx.fillStyle = p.color;
        confettiCtx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        confettiCtx.restore();
      }
    });
    if (alive > 0) {
      confettiAnim = requestAnimationFrame(drawConfetti);
    }
  }
  confettiAnim = requestAnimationFrame(drawConfetti);
}


// ════════════════════════════════════════════════════════════
// 8. XSS HELPER
// ════════════════════════════════════════════════════════════

/** Escape user-supplied strings before inserting as HTML */
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}


// ════════════════════════════════════════════════════════════
// 9. INIT
// ════════════════════════════════════════════════════════════

function init() {
  // Restore persisted state
  loadState();

  // Toggle
  initToggle();
  setMode('wheel');

  // ── Wheel bindings ──
  wheelAddBtn.addEventListener('click', addWheelOption);
  wheelInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') addWheelOption(); });
  wheelClearBtn.addEventListener('click', () => {
    if (!confirm('Clear all wheel options?')) return;
    state.wheelOptions = [];
    renderWheelList();
    drawWheel();
    saveState();
  });
  spinBtn.addEventListener('click', () => {
    initAudio(); // must be triggered by user gesture
    spinWheel();
  });

  // ── Matrix bindings ──
  criteriaAddBtn.addEventListener('click', addCriterion);
  criteriaNameInput.addEventListener('keydown',   (e) => { if (e.key === 'Enter') { criteriaWeightInput.focus(); } });
  criteriaWeightInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') addCriterion(); });

  matrixOptionAddBtn.addEventListener('click', addMatrixOption);
  matrixOptionInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') addMatrixOption(); });

  calculateBtn.addEventListener('click', calculateMatrix);
  resetMatrixBtn.addEventListener('click', resetMatrix);

  // ── Celebration ──
  celebrationClose.addEventListener('click', hideCelebration);
  celebrationOverlay.addEventListener('click', (e) => {
    if (e.target === celebrationOverlay) hideCelebration();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hideCelebration();
  });

  // ── Initial renders ──
  renderWheelList();
  renderWheelHistory();
  drawWheel();

  renderCriteriaList();
  updateWeightBar();
  renderMatrixOptionList();
  renderScoreTable();

  // Handle resize for confetti canvas
  window.addEventListener('resize', () => {
    if (!celebrationOverlay.classList.contains('hidden')) {
      confettiCanvas.width  = window.innerWidth;
      confettiCanvas.height = window.innerHeight;
    }
    // Redraw wheel on container resize
    drawWheel();
    // Reposition toggle slider
    setMode(state.mode);
  });
}

// Boot when DOM is ready
document.addEventListener('DOMContentLoaded', init);
