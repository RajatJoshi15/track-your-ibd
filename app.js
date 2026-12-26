// IBD Tracker. Everything you enter is stored in this browser (IndexedDB) and never leaves the device.
(() => {
'use strict';
/* ---------- helpers ---------- */
const $ = (s, el = document) => el.querySelector(s);
// Light or dark: 'system' follows the phone. The choice is saved with the settings and copied to this
// browser's storage, so it applies before the data loads (no flash of the wrong colours).
const THEME_BG = { light: '#F7F3EE', dark: '#191714' };
function applyTheme(theme) {
  const t = theme === 'light' || theme === 'dark' ? theme : null, root = document.documentElement;
  const use = root.dataset.scheme === 'night' ? 'dark' : t; // Midnight is always dark
  if (use) root.dataset.theme = use; else delete root.dataset.theme;
  try { localStorage.setItem('ibd-theme', t || 'system'); } catch (e) { /* private browsing */ }
  // The phone's status bar follows the page colour.
  const bg = getComputedStyle(root).getPropertyValue('--bg').trim();
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => { m.content = bg || THEME_BG[use || (/dark/.test(m.media) ? 'dark' : 'light')]; });
}
const SCHEMES = [['ocean', 'Ocean', 'Blue, with sea green for good days'], ['green', 'Green', 'The original look'], ['night', 'Midnight', 'Always dark, with gold']];
function applyScheme(id, theme) {
  const x = SCHEMES.some(c => c[0] === id) ? id : 'ocean';
  document.documentElement.dataset.scheme = x;
  try { localStorage.setItem('ibd-scheme', x); } catch (e) { /* private browsing */ }
  applyTheme(theme);
}
try { window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(R.settings.theme)); } catch (e) { /* older browser */ }
try { applyScheme(localStorage.getItem('ibd-scheme'), localStorage.getItem('ibd-theme')); } catch (e) { document.documentElement.dataset.scheme = 'ocean'; }
// Text size: 'standard', 'large' or 'larger'. Like the theme, it's copied to this browser's storage
// so it applies before the data loads. All text in styles.css is sized in rem, so it all scales together.
const TEXT_SIZES = ['standard', 'large', 'larger'];
function applyTextSize(size) {
  const s = TEXT_SIZES.includes(size) ? size : 'standard', root = document.documentElement;
  if (s === 'standard') delete root.dataset.text; else root.dataset.text = s;
  try { localStorage.setItem('ibd-text', s); } catch (e) { /* private browsing */ }
}
try { applyTextSize(localStorage.getItem('ibd-text')); } catch (e) { /* storage blocked */ }
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const clone = o => (o == null ? o : JSON.parse(JSON.stringify(o)));
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d || 1); };
const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const today = () => ymd(new Date());
const daysBetween = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 864e5);
const nowHM = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const toMin = hm => { if (typeof hm !== 'string' || !hm.includes(':')) return null; const [h, m] = hm.split(':').map(Number); return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null; };
const fromMin = m => { m = ((Math.round(m) % 1440) + 1440) % 1440; return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; };
const at = (date, hm) => { const d = parseYmd(date); const m = toMin(hm) ?? 0; d.setHours(Math.floor(m / 60), m % 60, 0, 0); return d.getTime(); };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const num = v => { if (v == null || v === '') return null; const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
const fmtNum = n => (n == null ? '' : Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 }));
const plural = (n, one, many) => (n === 1 ? one : many);
const wait = ms => new Promise(r => setTimeout(r, ms));
const TIME_FMT = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const DAY_FMT = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const LONG_FMT = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const MONTH_FMT = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
const fmtTime = hm => { const m = toMin(hm); return m == null ? '' : TIME_FMT.format(new Date(2000, 0, 1, Math.floor(m / 60), m % 60)); };
const fmtDay = s => DAY_FMT.format(parseYmd(s));
const fmtDur = mins => { if (mins == null || !Number.isFinite(mins)) return '–'; mins = Math.max(0, Math.round(mins)); const h = Math.floor(mins / 60), m = mins % 60; return h ? `${h}h ${pad(m)}m` : `${m}m`; };
const icon = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;

/* ---------- vocabulary ---------- */
const BRISTOL = [null, 'Separate hard lumps', 'Lumpy, sausage-shaped', 'Sausage with cracks', 'Smooth and soft', 'Soft blobs, clear edges', 'Mushy, ragged edges', 'Watery, no solid pieces'];
const BLOOD = ['None', 'Streaks', 'Visible', 'Mostly blood'];
const URGENCY = ['Could wait', 'Had to hurry', 'Had to go right away', 'Accident'];
// Extra detail on a bathroom trip, saved as numbers. None of it changes the score.
// bloodAmt 1–4 (AMOUNT), watery 0–4 (WATERY), mucusLvl 1–3 (MUCUS) with `mucus` kept true/false.
// Older trips may have mucusAmt 1–4 from the earlier mucus wheel; mucusLevel() reads either.
const AMOUNT = ['', 'A trace', 'A little', 'Some', 'A lot'];
const WATERY = ['Solid', 'Mostly solid', 'Half and half', 'Mostly liquid', 'All liquid'];
const MUCUS = ['None', 'Streaks', 'Visible', 'A lot'];
const mucusLevel = b => (b.mucusLvl ? b.mucusLvl : b.mucusAmt ? [0, 1, 1, 2, 3][b.mucusAmt] : b.mucus ? 2 : 0);
const WELLBEING = ['Very well', 'Slightly below par', 'Poor', 'Very poor', 'Terrible'];
const EXTRA = [
  { id: 'joints', label: 'Joint pain', sccai: true, hbi: true, grp: 'ibd' },
  { id: 'eyes', label: 'Eye pain or redness', sccai: true, hbi: true, grp: 'ibd' },
  { id: 'lumps', label: 'Painful red lumps on skin', sccai: true, hbi: true, grp: 'ibd' },
  { id: 'sores', label: 'Skin sores or ulcers', sccai: true, hbi: true, grp: 'ibd' },
  { id: 'mouth', label: 'Mouth ulcers', sccai: false, hbi: true, grp: 'ibd' },
  { id: 'fissure', label: 'Anal fissure', sccai: false, hbi: true, cd: true, grp: 'ibd' },
  { id: 'fistula', label: 'New fistula', sccai: false, hbi: true, cd: true, grp: 'ibd' },
  { id: 'abscess', label: 'Abscess', sccai: false, hbi: true, cd: true, grp: 'ibd' },
  { id: 'gas', label: 'Gas or wind', grp: 'gut' }, { id: 'reflux', label: 'Heartburn or reflux', grp: 'gut' },
  { id: 'appetite', label: 'Loss of appetite', grp: 'gut' }, { id: 'rectal', label: 'Rectal pain or soreness', grp: 'gut' },
  { id: 'brainfog', label: 'Brain fog', grp: 'body' }, { id: 'cramps', label: 'Muscle cramps', grp: 'body' },
  { id: 'headache', label: 'Headache', grp: 'body' }, { id: 'dizzy', label: 'Dizziness or light-headedness', grp: 'body' },
  { id: 'fever', label: 'Fever or chills', grp: 'body' }, { id: 'back', label: 'Back pain', grp: 'body' },
  { id: 'anxious', label: 'Anxious', grp: 'mind' }, { id: 'low', label: 'Low or down', grp: 'mind' },
];
const EXTRA_GROUPS = [['ibd', 'Linked to IBD'], ['gut', 'Gut'], ['body', 'Body'], ['mind', 'Mind']];
// Built-in tags are stored by id; people's own check-in tags are stored as their text. Own tags never count in the score.
const extraLabel = id => (EXTRA.find(x => x.id === id) || {}).label || id;
const CONDITIONS = [['uc', 'Ulcerative colitis'], ['cd', "Crohn's disease"], ['ibdu', 'IBD, type not confirmed'], ['unsure', 'Not sure']];
const MACROS = [['carbs', 'Carbs', 'c'], ['protein', 'Protein', 'p'], ['fat', 'Fat', 'f'], ['fiber', 'Fibre', 'fb']];
// Stored tag values keep their original spelling; this is only what people see.
const tagLabel = t => (t === 'High-fiber' ? 'High-fibre' : t);
const FLOW = ['No bleeding', 'Spotting', 'Light', 'Medium', 'Heavy'];
const PERIOD_SYMPTOMS = ['Cramps', 'Bloating', 'Back pain', 'Headache', 'Breast tenderness', 'Mood changes', 'Tiredness', 'Nausea'];
const MEAL_TYPES = ['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Drink'];
// Tag values are stored as written here, so never rename one; add new ones instead.
const TAG_GROUPS = [
  ['Foods', ['Dairy', 'Gluten', 'Red meat', 'Processed', 'Eggs', 'Seafood', 'Beans or lentils', 'Nuts or seeds', 'Raw veg', 'Whole grains', 'Fruit', 'Onion or garlic', 'Chocolate', 'Acidic (tomato, citrus)']],
  ['How it was made', ['Spicy', 'Fried or fatty', 'Sugary', 'High-fiber', 'High-FODMAP', 'Takeaway or restaurant']],
  ['Drinks and additives', ['Alcohol', 'Caffeine', 'Fizzy drinks', 'Fruit juice', 'Artificial sweeteners']],
];
const FOOD_TAGS = TAG_GROUPS.flatMap(g => g[1]);
const SEVERITY = ['None', 'Mild', 'Moderate', 'Severe'];
const PORTIONS = ['Small', 'Normal', 'Large'];
const EX_TYPES = ['Walk', 'Run', 'Cycling', 'Strength', 'Yoga', 'Swimming', 'Sport', 'Other'];
const INTENSITY = ['Easy', 'Moderate', 'Hard'];
const EX_SYMPTOMS = ['None', 'Some discomfort', 'Had to stop'];
// Stored values stay as first written (e.g. 'Screens in bed'); labels are what people see.
const BEFORE_BED = [['Reading', 'Reading'], ['Workout', 'Workout'], ['Screens in bed', 'Screens'], ['Late caffeine', 'Late caffeine'], ['Alcohol', 'Alcohol'], ['Heavy or late meal', 'Heavy or late meal'], ['Daytime nap', 'Daytime nap'], ['Worked late', 'Worked late'], ['Stressed', 'Stressed or worried'], ['Relaxation', 'Relaxation or meditation'], ['Warm shower or bath', 'Warm shower or bath']];
const DURING_NIGHT = [['Pain', 'Pain'], ['Bloated', 'Bloated'], ['Gas or wind', 'Gas or wind'], ['Heartburn or reflux', 'Heartburn or reflux'], ['Night sweats', 'Night sweats'], ['Noise or light', 'Noise or light'], ['Too hot or cold', 'Too hot or cold']];
const sleepFactorLabel = v => (BEFORE_BED.concat(DURING_NIGHT).find(x => x[0] === v) || [v, v])[1];
const KINDS = { medicine: 'Medicine', vitamin: 'Vitamin', supplement: 'Supplement' };
const KIND_ORDER = { medicine: 0, vitamin: 1, supplement: 2 };
const CATEGORIES = ['UC maintenance', 'Steroid', 'Biologic', 'Immunomodulator', 'Small molecule', 'Anti-diarrheal', 'Painkiller', 'Antibiotic', 'Other'];
const FORMS = {
  tablet: ['Tablet', 'tablet', 'tablets'], capsule: ['Capsule', 'capsule', 'capsules'], sachet: ['Sachet or granules', 'sachet', 'sachets'],
  liquid: ['Liquid', 'dose', 'doses'], gummy: ['Gummy', 'gummy', 'gummies'], drops: ['Drops', 'drop', 'drops'],
  suppository: ['Suppository', 'suppository', 'suppositories'], enema: ['Enema', 'enema', 'enemas'], foam: ['Rectal foam', 'application', 'applications'],
  injection: ['Injection', 'injection', 'injections'], infusion: ['Infusion', 'infusion', 'infusions'], other: ['Other', 'dose', 'doses'],
};
const UNITS = ['mg', 'g', 'mcg', 'IU', 'mL', 'billion CFU', 'other'];
const SITES = ['Left thigh', 'Right thigh', 'Left abdomen', 'Right abdomen', 'Left arm', 'Right arm'];
const SKIP_REASONS = ['Forgot', 'Side effects', 'Ran out', 'Felt unwell', 'Doctor advised', 'Other'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const FOOD = { any: '', with: 'with food', empty: 'on an empty stomach' };
const PRESETS = [
  { kind: 'medicine', name: 'Mesalamine', category: 'UC maintenance', form: 'tablet', unit: 'g' },
  { kind: 'medicine', name: 'Mesalamine suppository', category: 'UC maintenance', form: 'suppository', unit: 'g' },
  { kind: 'medicine', name: 'Sulfasalazine', category: 'UC maintenance', form: 'tablet', unit: 'mg' },
  { kind: 'medicine', name: 'Budesonide', category: 'Steroid', form: 'tablet', unit: 'mg' },
  { kind: 'medicine', name: 'Prednisone', category: 'Steroid', form: 'tablet', unit: 'mg', taper: true },
  { kind: 'medicine', name: 'Azathioprine', category: 'Immunomodulator', form: 'tablet', unit: 'mg' },
  { kind: 'medicine', name: 'Infliximab', category: 'Biologic', form: 'infusion', unit: 'mg', schedule: 'interval' },
  { kind: 'medicine', name: 'Adalimumab', category: 'Biologic', form: 'injection', unit: 'mg', schedule: 'interval' },
  { kind: 'medicine', name: 'Vedolizumab', category: 'Biologic', form: 'infusion', unit: 'mg', schedule: 'interval' },
  { kind: 'medicine', name: 'Ustekinumab', category: 'Biologic', form: 'injection', unit: 'mg', schedule: 'interval' },
  { kind: 'medicine', name: 'Tofacitinib', category: 'Small molecule', form: 'tablet', unit: 'mg' },
  { kind: 'medicine', name: 'Upadacitinib', category: 'Small molecule', form: 'tablet', unit: 'mg' },
  { kind: 'medicine', name: 'Ozanimod', category: 'Small molecule', form: 'capsule', unit: 'mg' },
  { kind: 'medicine', name: 'Loperamide', category: 'Anti-diarrheal', form: 'capsule', unit: 'mg', schedule: 'prn' },
  { kind: 'medicine', name: 'Paracetamol', category: 'Painkiller', form: 'tablet', unit: 'mg', schedule: 'prn' },
  { kind: 'vitamin', name: 'Vitamin D3', form: 'capsule', unit: 'IU' },
  { kind: 'vitamin', name: 'Vitamin B12', form: 'tablet', unit: 'mcg' },
  { kind: 'vitamin', name: 'Folic acid', form: 'tablet', unit: 'mg' },
  { kind: 'vitamin', name: 'Multivitamin', form: 'tablet', unit: 'other' },
  { kind: 'supplement', name: 'Iron', form: 'tablet', unit: 'mg' },
  { kind: 'supplement', name: 'Calcium', form: 'tablet', unit: 'mg' },
  { kind: 'supplement', name: 'Probiotic', form: 'capsule', unit: 'billion CFU' },
  { kind: 'supplement', name: 'Omega-3', form: 'capsule', unit: 'mg' },
  { kind: 'supplement', name: 'Curcumin', form: 'capsule', unit: 'mg' },
  { kind: 'supplement', name: 'Magnesium', form: 'tablet', unit: 'mg' },
  { kind: 'supplement', name: 'Psyllium', form: 'sachet', unit: 'g' },
  { kind: 'supplement', name: 'Zinc', form: 'tablet', unit: 'mg' },
];


/* ---------- state ---------- */
const LS_KEY = 'ibd-tracker-v1';
const DEFAULT_SETTINGS = { condition: null, waterGoal: 8, glassMl: 250, weightUnit: 'kg', favorites: [], sleepPending: null, started: false, lastBackup: null, backupEvery: 7, backupSnooze: null, installTipHidden: false, trackCycle: false, favDismissed: [], customTags: [], showAlcohol: true, showSmoking: true, customSymptoms: [], showMessages: true, keepSafetyNotes: true, ownMessages: [], ownMode: 'mix', reminderTimes: ['21:00'], foldedTrends: [], tipsSeen: [], celebrate: true, theme: 'system' };
let R = { days: {}, meds: {}, settings: clone(DEFAULT_SETTINGS) };
let SAMPLE = null;
const D = () => SAMPLE || R;
const S = { acks: {}, cel: {}, amReply: null, tab: 'today', date: today(), tlKind: null, followToday: true, histMonth: today().slice(0, 7), trendDays: 30, ready: false, open: {} };

/* ---------- storage: everything stays in this browser (IndexedDB) ---------- */
function idbOpen() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('ibd-tracker', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('blocked'));
  });
}
function idbAll(db, keys) {
  return new Promise((resolve, reject) => {
    const out = [], tx = db.transaction('kv', 'readonly'), st = tx.objectStore('kv');
    if (keys) {
      keys.forEach(k => { const r = st.get(k); r.onsuccess = () => out.push([k, r.result ?? null]); });
      tx.oncomplete = () => resolve(out);
    } else {
      const req = st.openCursor();
      req.onsuccess = () => { const c = req.result; if (c) { out.push([c.key, c.value]); c.continue(); } else resolve(out); };
    }
    tx.onerror = () => reject(tx.error);
  });
}
function idbWrite(db, entries) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('kv', 'readwrite'), st = tx.objectStore('kv');
    for (const [k, v] of entries) { if (v === null) st.delete(k); else st.put(v, k); }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
function applyRecord(k, v) {
  if (k.startsWith('days/')) { const id = k.slice(5); if (v) R.days[id] = normDay(v); else delete R.days[id]; }
  else if (k.startsWith('meds/')) { const id = k.slice(5); if (v) R.meds[id] = v; else delete R.meds[id]; }
  else if (k === 'meta/settings') R.settings = Object.assign(clone(DEFAULT_SETTINGS), v || {});
}
const Store = {
  mode: 'loading', db: null, pend: new Map(), timer: null, persisted: null, channel: null,

  async init() {
    try {
      this.db = await idbOpen();
      for (const [k, v] of await idbAll(this.db)) applyRecord(k, v);
      this.mode = 'idb';
    } catch (e) {
      this.db = null;
      try {
        const raw = localStorage.getItem(LS_KEY);
        this.mode = 'local';
        if (raw) { const o = JSON.parse(raw); R.days = o.days || {}; Object.values(R.days).forEach(normDay); R.meds = o.meds || {}; R.settings = Object.assign(clone(DEFAULT_SETTINGS), o.settings || {}); }
      } catch (e2) { this.mode = 'memory'; }
    }
    // Other open tabs of the app tell us what they changed.
    try {
      this.channel = new BroadcastChannel('ibd-tracker');
      this.channel.onmessage = async e => {
        if (!this.db || !e.data || !Array.isArray(e.data.keys)) return;
        for (const [k, v] of await idbAll(this.db, e.data.keys)) if (!this.pend.has(k)) applyRecord(k, v);
        scheduleRender();
      };
    } catch (e) { /* older browsers */ }
    this.checkPersist();
    markReady();
  },

  async checkPersist(ask) {
    try {
      if (!navigator.storage || !navigator.storage.persisted) return;
      this.persisted = await navigator.storage.persisted();
      if (!this.persisted && (ask || R.settings.started)) this.persisted = await navigator.storage.persist();
    } catch (e) { /* not supported */ }
  },

  write(path, data) {
    if (this.mode === 'memory') return;
    this.pend.set(path, data);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 250);
  },

  async flush() {
    clearTimeout(this.timer);
    if (!this.pend.size) return;
    const entries = [...this.pend.entries()];
    this.pend.clear();
    if (this.mode === 'idb') {
      try {
        await idbWrite(this.db, entries.map(([k, v]) => [k, v === null ? null : clone(v)]));
        if (this.channel) this.channel.postMessage({ keys: entries.map(e => e[0]) });
      } catch (e) {
        toast(e && e.name === 'QuotaExceededError' ? 'This device is out of space. Save a backup, then free up space.' : "Couldn't save your last change. Try again.");
      }
    } else if (this.mode === 'local') {
      try { localStorage.setItem(LS_KEY, JSON.stringify({ v: 1, days: R.days, meds: R.meds, settings: R.settings })); }
      catch (e) { toast('This browser is out of space. Save a backup from More.'); }
    }
  },
  flushAll() { this.flush(); },

  async putNow(path, data) { this.pend.set(path, data); await this.flush(); },

  async clearAll() {
    this.pend.clear();
    if (this.mode === 'idb') {
      await new Promise((resolve, reject) => { const tx = this.db.transaction('kv', 'readwrite'); tx.objectStore('kv').clear(); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
      if (this.channel) this.channel.postMessage({ keys: [] });
    } else if (this.mode === 'local') { try { localStorage.removeItem(LS_KEY); } catch (e) { /* ignore */ } }
    R = { days: {}, meds: {}, settings: clone(DEFAULT_SETTINGS) };
  },
};
function persist(path, data) { if (!SAMPLE) Store.write(path, data); }
function saveSettings() { persist('meta/settings', D().settings); }
function saveMed(m) { D().meds[m.id] = m; persist('meds/' + m.id, m); scheduleRender(); }
function deleteMed(id) { delete D().meds[id]; persist('meds/' + id, null); scheduleRender(); }

function blankDay(date) { return { date, bm: [], urges: [], gas: [], meals: [], doses: [], exercise: [], naps: [], water: 0, drinks: [], cigs: [], notes: [], flagged: false, sleep: null, checkins: [] }; }
// Older versions kept one check-in per day in `checkin`; it becomes the first entry of `checkins`.
function normDay(d) {
  if (!d) return d;
  if (!Array.isArray(d.checkins)) d.checkins = [];
  if (d.checkin) { if (!d.checkins.length) d.checkins.push(Object.assign({ id: 'ci-' + (d.date || uid()) }, d.checkin)); delete d.checkin; }
  if (!Array.isArray(d.urges)) d.urges = [];
  if (!Array.isArray(d.gas)) d.gas = [];
  if (!Array.isArray(d.notes)) d.notes = [];
  return d;
}
// The day's check-ins combined: feeling and pain are averaged; an extra symptom counts if ticked in any check-in.
function dayCheckin(day) {
  const list = (day && day.checkins) || [];
  if (!list.length) return null;
  const avg = k => { const v = list.map(c => c[k]).filter(x => typeof x === 'number'); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const w = list.filter(c => c.weight != null).pop(), wb = avg('wellbeing');
  const avgOf = f => { const v = list.map(f).filter(x => typeof x === 'number'); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  return { count: list.length, wellbeing: wb == null ? null : Math.round(wb), pain: avg('pain'), fatigue: avg('fatigue'), bloating: avg('bloating'), nausea: avg('nausea'), stress: avgOf(stressOf), mood: avgOf(moodOf), extra: [...new Set(list.flatMap(c => c.extra || []))], tenesmus: list.some(c => c.tenesmus), weight: w ? w.weight : null };
}
function getDay(date) { return D().days[date] || blankDay(date); }
function mutDay(date, fn) {
  const before = D().days[date] || blankDay(date);
  const d = normDay(Object.assign(blankDay(date), clone(D().days[date] || {})));
  fn(d);
  d.date = date; d.updatedAt = Date.now();
  D().days[date] = d;
  persist('days/' + date, d);
  scheduleRender();
  checkCelebrations(date, before, d);
}
function upsertEntry(date, list, entry) {
  mutDay(date, d => {
    const i = d[list].findIndex(x => x.id === entry.id);
    if (i >= 0) d[list][i] = entry; else d[list].push(entry);
  });
}
function removeEntry(date, list, id, label) {
  let removed = null;
  mutDay(date, d => { const i = d[list].findIndex(x => x.id === id); if (i >= 0) removed = d[list].splice(i, 1)[0]; });
  if (removed) toast(`Deleted ${label || 'entry'}`, 'Undo', () => upsertEntry(date, list, removed));
}

/* ---------- medicines ---------- */
function newMed(p = {}) {
  const kind = p.kind || 'medicine';
  return {
    id: uid(), kind, name: p.name || '', category: kind === 'medicine' ? (p.category || 'Other') : '',
    form: p.form || 'tablet', strength: null, unit: p.unit || 'mg', qty: 1,
    schedule: { type: p.schedule || 'daily', times: ['08:00'], weekdays: [1], everyDays: p.schedule === 'interval' ? 56 : 14, anchor: today() },
    taper: { on: !!p.taper, startDose: null, step: 5, everyDays: 7, endDose: 0, startDate: today() },
    food: 'any', instructions: '', startDate: today(), endDate: '', stock: null, refillDays: 7, changes: [], createdAt: Date.now(),
  };
}
const formWord = (form, qty) => (FORMS[form] || FORMS.other)[qty === 1 ? 1 : 2];
const medActiveOn = (m, date) => (!m.startDate || date >= m.startDate) && (!m.endDate || date <= m.endDate);
const isStopped = m => !!(m.endDate && m.endDate < today());

function taperDose(m, date) {
  const t = m.taper;
  if (!t || !t.on || t.startDose == null) return null;
  const d = daysBetween(t.startDate, date);
  if (d < 0) return null;
  const steps = Math.floor(d / Math.max(1, t.everyDays || 7));
  return Math.max(t.endDose || 0, t.startDose - (t.step || 0) * steps);
}
function doseAmount(m, date) {
  const td = taperDose(m, date);
  if (td != null) return { amount: td, qty: m.strength ? td / m.strength : null };
  return { amount: m.strength != null ? m.strength * (m.qty || 1) : null, qty: m.qty || 1 };
}
function doseText(m, date = today()) {
  const a = doseAmount(m, date), parts = [];
  if (a.qty != null) parts.push(`${fmtNum(a.qty)} ${formWord(m.form, a.qty)}`);
  if (a.amount != null && m.unit !== 'other') parts.push(`${fmtNum(a.amount)} ${m.unit}`);
  return parts.join(' · ');
}
function slotsFor(m, date) {
  if (!medActiveOn(m, date)) return [];
  const s = m.schedule || {};
  if (s.type === 'prn') return [];
  if (m.taper && m.taper.on) { const td = taperDose(m, date); if (td == null || td <= 0) return []; }
  if (s.type === 'weekly') {
    const wd = ((parseYmd(date).getDay() + 6) % 7) + 1;
    if (!(s.weekdays || []).includes(wd)) return [];
  }
  if (s.type === 'interval') {
    const n = Math.max(1, s.everyDays || 1), d = daysBetween(s.anchor || m.startDate || date, date);
    if (((d % n) + n) % n !== 0) return [];
  }
  const times = s.times && s.times.length ? s.times : ['08:00'];
  return (s.type === 'interval' ? times.slice(0, 1) : times).map(time => ({ medId: m.id, time }));
}
function nextDue(m, from) {
  for (let i = 0; i < 400; i++) { const d = addDays(from, i); if (slotsFor(m, d).length) return d; }
  return null;
}
function scheduleText(m) {
  const s = m.schedule || {};
  const times = (s.times || []).map(fmtTime).join(', ');
  if (s.type === 'prn') return 'As needed';
  if (s.type === 'weekly') return `${(s.weekdays || []).slice().sort().map(d => WEEKDAYS[d - 1]).join(', ')} · ${times}`;
  if (s.type === 'interval') {
    const n = s.everyDays || 1;
    return n % 7 === 0 ? `Every ${n === 7 ? 'week' : n / 7 + ' weeks'}` : `Every ${n === 1 ? 'day' : n + ' days'}`;
  }
  const count = (s.times || []).length;
  return `${['', 'Once', 'Twice', '3 times', '4 times'][count] || count + ' times'} a day · ${times}`;
}
function taperText(m) {
  const t = m.taper;
  if (!t || !t.on || t.startDose == null) return '';
  const td = today(), cur = taperDose(m, td), end = t.endDose || 0, u = m.unit;
  if (cur == null) return `Taper starts ${fmtDay(t.startDate)} at ${fmtNum(t.startDose)} ${u}`;
  if (!t.step) return `Holding at ${fmtNum(cur)} ${u}`;
  if (cur <= end) return end ? `Taper done · staying at ${fmtNum(end)} ${u}` : 'Taper finished';
  const n = Math.max(1, t.everyDays), d = daysBetween(t.startDate, td), k = Math.floor(d / n);
  const nextDate = addDays(t.startDate, (k + 1) * n), nextDose = Math.max(end, cur - t.step);
  const stepsLeft = Math.ceil((cur - end) / t.step), endDate = addDays(t.startDate, (k + stepsLeft) * n);
  const next = nextDose > 0 ? `${fmtNum(nextDose)} ${u} from ${fmtDay(nextDate)}` : `stop on ${fmtDay(nextDate)}`;
  const last = end > 0 ? `reaches ${fmtNum(end)} ${u} ${fmtDay(endDate)}` : `last dose ${fmtDay(addDays(endDate, -1))}`;
  return `Taper: ${fmtNum(cur)} ${u} now · ${next} · ${last}`;
}
function firstLogDate() {
  let min = null;
  for (const [date, d] of Object.entries(D().days)) {
    const has = (d.bm || []).length || (d.urges || []).length || (d.gas || []).length || (d.meals || []).length || (d.doses || []).length || d.sleep || (d.checkins || []).length || d.checkin || (d.exercise || []).length || d.quick;
    if (has && (!min || date < min)) min = date;
  }
  return min;
}
function takenCount(day, medId) { return ((day && day.doses) || []).filter(x => x.medId === medId && x.status === 'taken').length; }
function adherence(m, from, to) {
  let due = 0, taken = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const n = slotsFor(m, d).length;
    if (!n) continue;
    due += n; taken += Math.min(n, takenCount(D().days[d], m.id));
  }
  return due ? { due, taken, pct: Math.round((taken / due) * 100) } : null;
}
function stripStates(m, days = 14) {
  const t = today(), first = firstLogDate() || t, out = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = addDays(t, -i), n = slotsFor(m, d).length;
    let cls = 'none', label = 'Not scheduled';
    if (n && d >= first) {
      const k = Math.min(n, takenCount(D().days[d], m.id));
      if (d === t && k < n) { cls = 'pend'; label = `${k} of ${n} so far`; }
      else if (k === n) { cls = 'full'; label = 'All taken'; }
      else if (k > 0) { cls = 'part'; label = `${k} of ${n} taken`; }
      else { cls = 'miss'; label = 'None logged'; }
    } else if (n) { label = 'Before your log started'; }
    out.push({ d, cls, label });
  }
  return out;
}
function avgDailyQty(m) {
  let q = 0;
  const t = today();
  for (let i = 0; i < 28; i++) { const d = addDays(t, i); const n = slotsFor(m, d).length; if (n) q += n * (doseAmount(m, d).qty ?? 1); }
  return q / 28;
}
function stockLeft(m) {
  if (!m.stock || m.stock.count == null) return null;
  let used = 0;
  for (const [date, day] of Object.entries(D().days)) {
    if (date < m.stock.date) continue;
    for (const x of day.doses || []) {
      if (x.medId !== m.id || x.status !== 'taken') continue;
      if (date === m.stock.date && (x.t || '00:00') < (m.stock.time || '00:00')) continue;
      used += x.qty ?? 1;
    }
  }
  const left = Math.max(0, Math.round((m.stock.count - used) * 100) / 100);
  const per = avgDailyQty(m);
  return { left, days: per > 0 ? Math.floor(left / per) : null };
}
function nextSite(medId) {
  let last = null, lastKey = '';
  for (const [date, day] of Object.entries(D().days)) for (const x of day.doses || []) {
    if (x.medId === medId && x.site) { const k = date + ' ' + (x.t || ''); if (k > lastKey) { lastKey = k; last = x.site; } }
  }
  const i = SITES.indexOf(last);
  return { last, next: i >= 0 ? SITES[(i + 1) % SITES.length] : SITES[0] };
}
function hasIron() { return Object.values(D().meds).some(m => /iron|ferr/i.test(m.name) && medActiveOn(m, today())); }

/* ---------- activity score ---------- */
// Ulcerative colitis (and IBD-U / not sure): Simple Clinical Colitis Activity Index.
// Crohn's disease: Harvey-Bradshaw Index, without the abdominal-mass item (that needs a doctor's exam).
const SCORES = {
  sccai: {
    short: 'SCCAI', long: 'Simple Clinical Colitis Activity Index', max: 19,
    cuts: [2, 5, 11], segs: [[3, 'Low 0–2'], [3, 'Mild 3–5'], [6, 'Moderate 6–11'], [8, 'High 12+']],
    legend: ['Low 0–2', 'Mild 3–5', 'Moderate 6–11', 'High 12+'],
  },
  hbi: {
    short: 'HBI', long: 'Harvey-Bradshaw Index', max: 24,
    cuts: [4, 7, 16], segs: [[5, 'Low 0–4'], [3, 'Mild 5–7'], [9, 'Moderate 8–16'], [8, 'High 17+']],
    legend: ['Low 0–4', 'Mild 5–7', 'Moderate 8–16', 'High 17+'],
  },
};
const scoreKind = () => (D().settings.condition === 'cd' ? 'hbi' : 'sccai');
const scoreDef = () => SCORES[scoreKind()];
// Each part of the score is kept with what caused it, so Today can show "Why this score?".
function dayScore(day) {
  if (!day) return null;
  const b = bmDay(day), ci = dayCheckin(day);
  if (!b.logged && !ci) return null;
  if (onlyTaps(day)) return null; // trips were tapped but nothing else is known yet, so a score would look too low
  const parts = [], add = (label, pts, detail) => parts.push({ label, pts, detail });
  const noCi = 'No check-in yet';
  const extras = key => (ci ? (ci.extra || []).filter(id => (EXTRA.find(e => e.id === id) || {})[key]) : []);
  const feel = () => add('How you feel', ci ? ci.wellbeing ?? 0 : 0, ci && ci.wellbeing != null ? WELLBEING[ci.wellbeing] : noCi);
  const other = key => { const x = extras(key); add('Other symptoms', x.length, x.length ? x.map(extraLabel).join(', ') : ci ? 'None' : noCi); };
  if (scoreKind() === 'hbi') {
    feel();
    const p = ci ? Math.round(ci.pain || 0) : 0;
    add('Belly pain', p >= 7 ? 3 : p >= 4 ? 2 : p >= 1 ? 1 : 0, ci ? `${p} out of 10` : noCi);
    add('Loose or watery stools (type 6–7)', b.loose, `${b.loose} of ${b.n} ${plural(b.n, 'trip', 'trips')}`);
    other('hbi');
  } else {
    const nightN = b.night, dayN = b.n - nightN;
    add('Daytime bathroom trips', dayN >= 10 ? 3 : dayN >= 7 ? 2 : dayN >= 4 ? 1 : 0, `${dayN} ${plural(dayN, 'trip', 'trips')}`);
    add('Trips that woke you at night', nightN >= 4 ? 2 : nightN >= 1 ? 1 : 0, `${nightN} ${plural(nightN, 'trip', 'trips')}`);
    add('Urgency', b.urg, b.logged ? `Worst: ${URGENCY[b.urg].toLowerCase()}` : 'No trips logged');
    add('Blood', b.pts, capFirst(QBLOOD_SAY[b.pts]));
    if (ci) feel(); else add('How you feel', 0, noCi);
    other('sccai');
  }
  return { score: parts.reduce((a, x) => a + x.pts, 0), partial: !ci || ci.wellbeing == null, noBm: !b.logged, parts };
}
function band(s) {
  const c = scoreDef().cuts, labels = ['Low', 'Mild', 'Moderate', 'High'];
  const i = s <= c[0] ? 0 : s <= c[1] ? 1 : s <= c[2] ? 2 : 3;
  return { i, label: labels[i] };
}
function mealMacros(day) {
  const out = {};
  for (const [k] of MACROS) {
    const v = (day.meals || []).map(x => x[k]).filter(n => typeof n === 'number');
    out[k] = v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
  }
  return out;
}

/* ---------- menstrual cycle ---------- */
// A period starts on a day with at least light bleeding when there was none in the 3 days before.
function periodStarts() {
  const days = D().days, starts = [];
  let last = null;
  for (const d of Object.keys(days).filter(k => ((days[k].period || {}).flow || 0) >= 2).sort()) {
    if (!last || daysBetween(last, d) > 3) starts.push(d);
    last = d;
  }
  return starts;
}
function cycleInfo(date) {
  const all = periodStarts(), before = all.filter(d => d <= date);
  if (!before.length) return null;
  const lens = [];
  for (let i = 1; i < all.length; i++) { const n = daysBetween(all[i - 1], all[i]); if (n >= 18 && n <= 45) lens.push(n); }
  const recent = lens.slice(-6);
  const avg = recent.length ? Math.round(recent.reduce((a, b) => a + b, 0) / recent.length) : 28;
  const last = before[before.length - 1];
  return { last, day: daysBetween(last, date) + 1, avg, known: recent.length > 0, next: addDays(last, avg) };
}

/* ---------- sleep ---------- */
// A night is stored on the day you wake up. Bedtimes from 3 PM onward count as the previous evening.
function sleepAbs(date, hm, evening) {
  const m = toMin(hm);
  if (m == null) return null;
  return at(evening && m >= 15 * 60 ? addDays(date, -1) : date, hm);
}
function nightTrips(date, start, end) {
  let n = 0;
  for (const dd of [addDays(date, -1), date]) for (const b of ((D().days[dd] || {}).bm || []).concat((D().days[dd] || {}).urges || [])) {
    const ts = at(dd, b.t);
    if (ts > start && ts < end) n++;
  }
  return n;
}
// How someone felt on waking, 0 (drowsy) to 10 (calm, alert). Older nights used a 1–5 "rested" scale.
const to10 = v5 => (v5 == null ? null : Math.round((v5 - 1) * 2.5));
const stressOf = c => (c.stress10 != null ? c.stress10 : to10(c.stress));
const moodOf = c => (c.mood10 != null ? c.mood10 : to10(c.mood));
const morningScore = sl => (!sl ? null : sl.morning != null ? sl.morning : sl.rested != null ? Math.round((sl.rested - 1) * 2.5) : null);
function sleepCalc(date, s) {
  if (!s || !s.inBed || !s.wake) return null;
  const inBed = sleepAbs(date, s.inBed, true), asleep = sleepAbs(date, s.asleep || s.inBed, true);
  const wake = sleepAbs(date, s.wake, false), up = sleepAbs(date, s.up || s.wake, false);
  const mins = (a, b) => Math.round((b - a) / 60000);
  const total = mins(asleep, wake), inBedDur = mins(inBed, up), latency = mins(inBed, asleep);
  const trips = Math.max(nightTrips(date, inBed, up), s.wakes || 0);
  return { total, inBedDur, latency, eff: inBedDur > 0 ? Math.round((total / inBedDur) * 100) : null, trips, wakeups: trips + (s.pain || 0) + (s.other || 0) };
}
function autoFactors(date) {
  const prev = addDays(date, -1), pd = D().days[prev] || {}, out = [];
  const meals = pd.meals || [];
  const last = meals.map(x => x.t).filter(Boolean).sort().pop();
  if (last) out.push(`Last meal ${fmtTime(last)}`);
  if (meals.some(x => (x.tags || []).includes('Caffeine') && x.t >= '14:00')) out.push('Caffeine after 2 PM');
  const nd = (pd.drinks || []).length;
  if (nd) out.push(`Alcohol (${nd} ${plural(nd, 'drink', 'drinks')})`);
  else if (meals.some(x => (x.tags || []).includes('Alcohol'))) out.push('Alcohol');
  const meds = D().meds;
  if ((pd.doses || []).some(x => x.status === 'taken' && x.t >= '14:00' && meds[x.medId] && meds[x.medId].category === 'Steroid')) out.push('Steroid after 2 PM');
  return out;
}
function lastNight(before) {
  const keys = Object.keys(D().days).filter(k => k < before && D().days[k].sleep).sort(), k = keys[keys.length - 1];
  return k ? { date: k, sleep: D().days[k].sleep } : null;
}
function lastSleep(before) {
  const keys = Object.keys(D().days).filter(k => k < before && D().days[k].sleep).sort();
  return keys.length ? D().days[keys[keys.length - 1]].sleep : null;
}

/* ---------- sample data (kept in memory, never saved) ---------- */
function rng(seed) {
  let a = seed;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function makeSample() {
  const rnd = rng(20260927);
  const r = (a, b) => a + rnd() * (b - a), ri = (a, b) => Math.floor(r(a, b + 1)), pick = arr => arr[Math.floor(rnd() * arr.length)];
  const SPAN = 84, t0 = today(), start = addDays(t0, -SPAN), nowM = toMin(nowHM());
  const meds = {};
  const daily = times => ({ type: 'daily', times, weekdays: [], everyDays: 7, anchor: start });
  const add = (key, o) => { const m = Object.assign(newMed({ kind: o.kind }), o); m.id = 'sample-' + key; meds[m.id] = m; return m; };
  add('mesa', { name: 'Mesalamine', category: 'UC maintenance', form: 'tablet', strength: 1.2, unit: 'g', qty: 2, schedule: daily(['08:00', '20:00']), food: 'with', startDate: start, stock: { count: 120, date: addDays(t0, -14), time: '00:00' } });
  add('pred', { name: 'Prednisone', category: 'Steroid', form: 'tablet', strength: 5, unit: 'mg', qty: 1, schedule: daily(['08:00']), taper: { on: true, startDose: 40, step: 5, everyDays: 7, endDose: 0, startDate: addDays(t0, -27) }, food: 'with', instructions: 'Take in the morning with breakfast', startDate: addDays(t0, -27) });
  add('vedo', { name: 'Vedolizumab', category: 'Biologic', form: 'infusion', strength: 300, unit: 'mg', qty: 1, schedule: { type: 'interval', times: ['10:00'], weekdays: [], everyDays: 56, anchor: addDays(t0, 16) }, startDate: addDays(t0, -96) });
  add('vitd', { kind: 'vitamin', category: '', name: 'Vitamin D3', form: 'capsule', strength: 1000, unit: 'IU', qty: 1, schedule: daily(['08:00']), food: 'with', startDate: start });
  add('iron', { kind: 'supplement', category: '', name: 'Iron bisglycinate', form: 'tablet', strength: 25, unit: 'mg', qty: 1, schedule: daily(['13:00']), food: 'empty', instructions: 'Keep 2 hours apart from calcium', startDate: start, stock: { count: 30, date: addDays(t0, -24), time: '00:00' } });
  add('calc', { kind: 'supplement', category: '', name: 'Calcium', form: 'tablet', strength: 500, unit: 'mg', qty: 1, schedule: daily(['20:00']), food: 'with', startDate: start });
  add('prob', { kind: 'supplement', category: '', name: 'Probiotic', form: 'capsule', strength: 10, unit: 'billion CFU', qty: 1, schedule: daily(['08:00']), startDate: start });
  add('lop', { name: 'Loperamide', category: 'Anti-diarrheal', form: 'capsule', strength: 2, unit: 'mg', qty: 1, schedule: { type: 'prn', times: ['08:00'], weekdays: [], everyDays: 7, anchor: start }, startDate: start });

  const B = [['Oatmeal with banana', ['High-fiber'], [8, 3, 2, 7]], ['Toast and scrambled eggs', ['Gluten'], [5, 6, 5, 2]], ['Yogurt with honey', ['Dairy'], [5, 5, 4, 2]], ['Rice porridge', [], [8, 2, 1, 2]], ['Poha with peas', [], [8, 3, 3, 5]]];
  const L = [['Rice, dal and curd', ['Dairy'], [7, 5, 3, 5]], ['Chicken sandwich', ['Gluten', 'Processed'], [6, 6, 4, 2]], ['Khichdi', [], [7, 4, 2, 5]], ['Paneer wrap', ['Dairy', 'Gluten', 'Spicy'], [6, 6, 7, 2]], ['Grilled chicken and rice', [], [6, 8, 3, 2]], ['Big salad bowl', ['Raw veg', 'High-fiber'], [4, 3, 4, 7]]];
  const N = [['Fish curry and rice', ['Spicy'], [6, 7, 4, 2]], ['Pasta in cream sauce', ['Dairy', 'Gluten', 'Fried or fatty'], [8, 4, 8, 2]], ['Chicken soup', [], [3, 7, 3, 2]], ['Vegetable curry and roti', ['Spicy', 'Gluten'], [7, 3, 5, 5]], ['Pizza', ['Dairy', 'Gluten', 'Fried or fatty', 'Processed'], [8, 5, 8, 2]], ['Steamed fish and potatoes', [], [5, 8, 2, 2]]];
  const days = {};
  for (let i = 0; i <= SPAN; i++) {
    const date = addDays(start, i), isT = date === t0, cut = isT ? nowM : 1e9;
    // a flare that settles over the last four weeks, after a calmer stretch before it
    const p = i < SPAN - 27 ? (i < 20 ? 0.9 : i < SPAN - 34 ? 0.75 + 0.2 * Math.sin(i / 3) : 0.6 * (SPAN - 27 - i) / 7) : (i - (SPAN - 27)) / 27;
    const d = blankDay(date);
    const bm = (m, night) => ({
      id: uid(), t: fromMin(m), night,
      bristol: p < 0.3 ? ri(6, 7) : p < 0.6 ? ri(5, 6) : ri(3, 5),
      blood: p < 0.25 ? (rnd() < 0.55 ? 2 : rnd() < 0.4 ? 3 : 1) : p < 0.5 ? (rnd() < 0.45 ? 1 : 0) : (rnd() < 0.06 ? 1 : 0),
      urgency: p < 0.3 ? ri(1, 2) : p < 0.6 ? ri(0, 1) : (rnd() < 0.15 ? 1 : 0),
      pain: clamp(Math.round(6 - 5 * p + r(-1.5, 1.5)), 0, 10), note: '',
    });
    const nNight = p < 0.35 ? ri(1, 2) : p < 0.6 ? (rnd() < 0.4 ? 1 : 0) : (rnd() < 0.1 ? 1 : 0);
    const nDay = Math.max(1, Math.round(7.5 - 6 * p + r(-1, 1)) - nNight);
    for (let k = 0; k < nNight; k++) d.bm.push(bm(ri(120, 300), true));
    for (let k = 0; k < nDay; k++) d.bm.push(bm(390 + (k + r(0.1, 0.9)) * (930 / nDay), false));
    d.bm = d.bm.filter(b => toMin(b.t) <= cut);
    if (p < 0.35) for (let k = 0; k < ri(1, 2); k++) { const tm = ri(480, 1260); if (tm <= cut) d.urges.push({ id: uid(), t: fromMin(tm), urgency: ri(1, 2), pain: ri(2, 5), night: false, note: '' }); }
    if (p < 0.6) for (let k = 0; k < ri(0, 3); k++) { const tm = ri(480, 1320); if (tm <= cut) d.gas.push({ id: uid(), t: fromMin(tm), urgency: ri(0, 1), pain: ri(0, 3), night: false, note: '' }); }

    const meal = (m, type, [desc, tags, mac]) => ({ id: uid(), t: fromMin(m), type, desc, tags: tags.slice(), portion: 'Normal', carbs: mac ? mac[0] : null, protein: mac ? mac[1] : null, fat: mac ? mac[2] : null, fiber: mac ? mac[3] : null, note: '' });
    d.meals.push(meal(ri(490, 520), 'Breakfast', pick(B)));
    if (rnd() < 0.5) d.meals.push(meal(ri(620, 650), 'Drink', ['Coffee', ['Caffeine']]));
    d.meals.push(meal(ri(780, 810), 'Lunch', pick(L)));
    if (rnd() < 0.35) d.meals.push(meal(ri(980, 1000), 'Snack', ['Banana and almonds', ['High-fiber'], [5, 3, 5, 6]]));
    d.meals.push(meal(ri(1185, 1230), 'Dinner', pick(N)));
    if (i % 11 === 4 && !isT) d.drinks = ['20:45', '21:40'];
    if (i % 11 === 4) d.meals.push(meal(1260, 'Drink', ['Glass of wine', ['Alcohol']]));
    d.meals = d.meals.filter(x => toMin(x.t) <= cut);
    d.water = isT ? Math.min(ri(5, 8), Math.floor(nowM / 110)) : ri(4, 8);
    if (isT) d.waterT = Array.from({ length: d.water }, (_, k) => 455 + k * 118).filter(m => m <= nowM).map(fromMin);

    for (const m of Object.values(meds)) for (const s of slotsFor(m, date)) {
      const tm = toMin(s.time);
      if (tm + 25 > cut) continue;
      const a = doseAmount(m, date);
      if (rnd() < 0.94) d.doses.push({ id: uid(), medId: m.id, name: m.name, slot: s.time, status: 'taken', t: fromMin(tm + ri(0, 25)), amount: a.amount, unit: m.unit, qty: a.qty ?? 1, note: '' });
      else d.doses.push({ id: uid(), medId: m.id, name: m.name, slot: s.time, status: 'skipped', t: s.time, amount: a.amount, unit: m.unit, qty: 0, reason: 'Forgot', note: '' });
    }
    if (i === SPAN - 25 || i === SPAN - 22) d.doses.push({ id: uid(), medId: 'sample-lop', name: 'Loperamide', slot: null, status: 'taken', t: '15:10', amount: 2, unit: 'mg', qty: 1, why: 'Loose stools before a meeting', note: '' });

    const inBed = ri(1360, 1430), asleep = inBed + ri(10, 35), wake = ri(390, 440), up = wake + ri(5, 20);
    if (!isT || nowM > up) {
      d.sleep = { inBed: fromMin(inBed), asleep: fromMin(asleep), wake: fromMin(wake), up: fromMin(up), quality: p < 0.4 ? ri(2, 3) : ri(3, 4), morning: p < 0.4 ? ri(2, 5) : ri(5, 8), pain: p < 0.3 ? ri(0, 1) : 0, other: rnd() < 0.2 ? 1 : 0, factors: p < 0.3 && rnd() < 0.5 ? ['Pain'] : rnd() < 0.2 ? ['Screens in bed'] : [], note: '' };
    }
    if (p > 0.3 && rnd() < 0.5) {
      const tm = ri(1080, 1110);
      if (tm < cut) d.exercise.push({ id: uid(), t: fromMin(tm), type: rnd() < 0.8 ? 'Walk' : 'Yoga', mins: ri(20, 45), intensity: rnd() < 0.7 ? 'Easy' : 'Moderate', steps: ri(2500, 5200), before: ri(2, 4), after: ri(3, 4), symptoms: 'None', note: '' });
    }
    const lunch = d.meals.find(x => x.type === 'Lunch');
    if (lunch && (!isT || nowM > 960) && rnd() < 0.6) {
      const heavy = (lunch.tags || []).some(t => ['Dairy', 'Fried or fatty', 'Spicy'].includes(t));
      d.checkins.push({ id: uid(), t: '16:00', wellbeing: p < 0.4 ? ri(1, 3) : ri(0, 1), pain: clamp(Math.round(5 - 4 * p + (heavy ? 2 : 0) + r(-1, 1)), 0, 10), fatigue: ri(2, 6), bloating: clamp((heavy ? 2 : 0) + (p < 0.4 ? 1 : 0) + (rnd() < 0.3 ? 1 : 0) - (rnd() < 0.3 ? 1 : 0), 0, 3), nausea: heavy && rnd() < 0.3 ? 1 : 0, extra: [], weight: null, note: '' });
    }
    if (!isT || nowM > 1290) {
      const wd = parseYmd(date).getDay();
      if (p < 0.3) d.checkins.push({ id: uid(), t: '09:15', wellbeing: ri(2, 3), pain: clamp(Math.round(7 - 5 * p), 0, 10), fatigue: ri(5, 8), stress: ri(2, 4), mood: ri(2, 3), bloating: ri(1, 2), nausea: rnd() < 0.4 ? 1 : 0, extra: [], weight: null, note: '' });
      d.checkins.push({
        id: uid(), t: '21:30', wellbeing: p < 0.3 ? ri(2, 3) : p < 0.6 ? ri(1, 2) : ri(0, 1),
        pain: clamp(Math.round(6 - 5 * p + r(-1, 1)), 0, 10), fatigue: clamp(Math.round(7 - 4 * p + r(-1, 1)), 0, 10),
        stress: p < 0.4 ? ri(2, 4) : ri(1, 3), bloating: p < 0.4 ? ri(1, 2) : ri(0, 1), nausea: p < 0.3 && rnd() < 0.4 ? 1 : 0, mood: p < 0.4 ? ri(2, 3) : ri(3, 4),
        extra: p < 0.3 && rnd() < 0.5 ? ['joints'] : [], weight: wd === 1 ? Math.round((64.6 + p * 0.9 + r(-0.2, 0.2)) * 10) / 10 : null, note: '',
      });
    }
    days[date] = d;
  }
  if (R.settings.trackCycle) {
    for (let st = addDays(start, 5); st <= t0; st = addDays(st, 27 + ri(0, 3))) {
      [3, 4, 3, 2, 1].forEach((f, k) => { const dd = addDays(st, k); if (days[dd]) days[dd].period = { flow: f, symptoms: k < 2 ? ['Cramps', 'Bloating'] : k === 2 ? ['Tiredness'] : [], note: '' }; });
    }
  }
  const settings = Object.assign(clone(DEFAULT_SETTINGS), {
    started: true, condition: R.settings.condition || 'uc', trackCycle: !!R.settings.trackCycle, lastBackup: new Date().toISOString(),
    favorites: [{ desc: 'Rice, dal and curd', tags: ['Dairy'], type: 'Lunch', carbs: 7, protein: 5, fat: 3 }, { desc: 'Oatmeal with banana', tags: ['High-fiber'], type: 'Breakfast', carbs: 8, protein: 3, fat: 2 }, { desc: 'Chicken soup', tags: [], type: 'Dinner', carbs: 3, protein: 7, fat: 3 }],
  });
  return { days, meds, settings };
}

/* ---------- rendering ---------- */
let rq = 0;
function scheduleRender() { if (!rq) rq = requestAnimationFrame(() => { rq = 0; render(); }); }
function render() {
  const views = { today: viewHome, day: viewToday, trends: viewTrends, history: viewHistory, meds: viewMeds, more: viewMore };
  const onboarding = S.ready && !SAMPLE && !R.settings.started;
  document.body.classList.toggle('onboarding', onboarding);
  document.body.classList.toggle('home', S.ready && !onboarding && S.tab === 'today');
  $('#main').innerHTML = !S.ready ? '<p class="loading">Loading…</p>' : onboarding ? viewWelcome() : (S.tab === 'today' ? homeBanner() : banners()) + views[S.tab]();
  if (S.ready && S.tab === 'trends' && !onboarding) drawCharts();
  initScrollFades($('#main'));
  initWheels($('#main'));
  initSlides($('#main'));
  document.querySelectorAll('#nav button[data-tab]').forEach(b => {
    if (b.dataset.tab === ({ day: 'today', history: 'more' }[S.tab] || S.tab)) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  const nav = $('#nav');
  if (nav.offsetHeight && window.innerWidth < 960) document.documentElement.style.setProperty('--navh', nav.offsetHeight + 'px');
  updateMic(onboarding);
  if (S.ready) syncHistory();
}
function syncState() {
  if (SAMPLE) return ['sample', 'Sample data'];
  if (Store.mode === 'memory') return ['off', 'Not saving'];
  if (Store.mode === 'loading') return ['saving', 'Loading…'];
  return ['', 'Saved on this device'];
}
function syncBadge() {
  const el = $('#sync');
  if (!el) return;
  const [cls, txt] = syncState();
  el.className = 'sync ' + cls; el.textContent = txt;
}
function syncHtml() { const [cls, txt] = syncState(); return `<span id="sync" class="sync ${cls}">${txt}</span>`; }
function daysSinceBackup() {
  const st = R.settings, first = firstLogDate();
  if (!first) return null;
  const from = st.lastBackup ? ymd(new Date(st.lastBackup)) : first;
  return daysBetween(from, today());
}
function isInstalled() {
  try { return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true; } catch (e) { return false; }
}
function banners() {
  let h = '';
  if (waitingWorker) h += `<div class="banner"><p><strong>A new version of IBD Tracker is ready.</strong> Update to get the latest changes. Your entries stay as they are.</p><button class="btn primary small" data-act="applyUpdate">Update now</button></div>`;
  if (SAMPLE) h += `<div class="banner"><p><strong>You're looking at sample data.</strong> It shows what three months of logging looks like. Nothing you change here is saved.</p><button class="btn primary small" data-act="exitSample">${R.settings.started ? 'Back to my log' : 'Start my own log'}</button></div>`;
  if (Store.mode === 'memory' && !SAMPLE) h += `<div class="banner warn"><p>This browser is blocking storage, so entries will be lost when you close the page. Try another browser, or leave private browsing.</p></div>`;
  if (!SAMPLE && Store.mode !== 'memory') {
    const n = daysSinceBackup(), st = R.settings;
    const snoozed = st.backupSnooze && daysBetween(st.backupSnooze, today()) < 3;
    if (n != null && n >= (st.backupEvery || 7) && !snoozed) {
      h += `<div class="banner warn"><p><strong>${st.lastBackup ? `Last backup ${n} days ago.` : 'No backup yet.'}</strong> Your entries live only on this device. Save a copy to Google Drive, iCloud or Files in case it's lost or reset.</p><span class="btns"><button class="btn primary small" data-act="exportJson">${icon('save')}Save backup</button><button class="btn ghost small" data-act="snoozeBackup">Later</button></span></div>`;
    }
    if (S.tab === 'today' && !isInstalled() && !st.installTipHidden && st.started) {
      h += `<div class="banner"><p><strong>Install IBD Tracker</strong> as an app so your browser keeps your data safe and it opens like any other app.</p><span class="btns"><button class="btn small" data-act="showInstall">Show me how</button><button class="btn ghost small" data-act="hideInstallTip">Not now</button></span></div>`;
    }
  }
  return h;
}

// The home screen shows one notice at a time, on one line, so the month stays in view. The full text is on the other tabs.
function homeBanner() {
  const first = banners().split('<div class="banner').filter(x => x.trim())[0];
  return first ? '<div class="banner' + first.replace(/<\/strong>[^]*?<\/p>/, '</strong></p>') : '';
}

/* ---------- celebrations ---------- */
// Small animations for reaching something today. Each plays once a day, the moment it happens, and never on a
// hard day. They can be turned off in More › Settings, and stay off when the phone asks for reduced motion.
const CALM_MILESTONES = [3, 7, 14, 30], LOG_MILESTONES = [7, 30];
const reducedMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
const celebrateOn = () => !SAMPLE && D().settings.celebrate !== false && !reducedMotion();
function hardDay(date) {
  const sc = dayScore(getDay(date));
  if (!sc) return false;
  const k = todaySituation(date, sc).key;
  return band(sc.score).i >= 2 || SAFETY.includes(k) || k === 'worse';
}
function allDosesTaken(date, day) {
  const slots = Object.values(D().meds).flatMap(m => slotsFor(m, date));
  return slots.length > 0 && slots.every(sl => (day.doses || []).some(x => x.medId === sl.medId && x.slot === sl.time && x.status === 'taken'));
}
const LOG_LISTS = ['bm', 'urges', 'gas', 'meals', 'doses', 'exercise', 'naps', 'checkins', 'notes', 'drinks', 'cigs'];
const hasEntries = day => !!day && (LOG_LISTS.some(k => (day[k] || []).length) || !!day.water || !!day.sleep || !!day.quick);
function loggingStreak(date) { let n = 0; for (let d = date; hasEntries(D().days[d]); d = addDays(d, -1)) n++; return n; }
function checkCelebrations(date, before, after) {
  if (date !== today() || !celebrateOn() || hardDay(date)) return;
  const go = (kind, n) => { const key = `${date}:${kind}`; if (S.cel[key]) return; S.cel[key] = true; setTimeout(() => celebrate(kind, n), 180); };
  const goal = D().settings.waterGoal || 8;
  if ((before.water || 0) < goal && (after.water || 0) >= goal) go('water', goal);
  if (!allDosesTaken(date, before) && allDosesTaken(date, after)) go('meds');
  if ((after.checkins || []).length > (before.checkins || []).length) {
    const sc = dayScore(after), sit = sc && !sc.partial ? todaySituation(date, sc) : null;
    if (sit && sit.key === 'streak' && CALM_MILESTONES.includes(sit.n)) go('calm', sit.n);
  }
  if (!hasEntries(before) && hasEntries(after)) { const n = loggingStreak(date); if (LOG_MILESTONES.includes(n)) go('log', n); }
}
// Plays over the card it belongs to (or near the top of the screen if that card isn't in view).
function celebrate(kind, n) {
  const el = document.querySelector({ water: '#card-water', meds: '#card-meds', calm: '.activity', log: '.quick' }[kind]);
  const r = el && el.getBoundingClientRect(), seen = r && r.bottom > 60 && r.top < window.innerHeight - 120;
  const box = document.createElement('div');
  box.className = 'cele';
  box.style.left = (seen ? r.left + r.width / 2 : window.innerWidth / 2) + 'px';
  box.style.top = (seen ? clamp(r.top + Math.min(r.height / 2, 80), 110, window.innerHeight - 170) : window.innerHeight * 0.32) + 'px';
  const text = { water: `Water goal reached: ${n} glasses`, meds: 'All done for today', calm: `${n} calm days in a row`, log: `${n} days of logging in a row` }[kind];
  box.innerHTML = `<div class="cele-stage"></div><span class="cele-text" role="status">${esc(text)}</span>`;
  document.body.appendChild(box);
  CELEBRATIONS[kind](box.querySelector('.cele-stage'), n);
  box.animate([{ opacity: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], { duration: 2800, fill: 'forwards' }).onfinish = () => box.remove();
}
const addEl = (parent, html) => { parent.insertAdjacentHTML('beforeend', html); return parent.lastElementChild; };
const CELEBRATIONS = {
  // Droplets rise.
  water(st) {
    for (let i = 0; i < 12; i++) {
      const sz = 7 + Math.random() * 5, x = 50 + (Math.random() - 0.5) * 60;
      const p = addEl(st, `<span class="cele-p" style="left:${x}%;bottom:0;width:${sz}px;height:${sz}px;background:${['#7DB9E0', '#B5D4F4', '#378ADD'][i % 3]};border-radius:50% 50% 50% 0"></span>`);
      p.animate([{ transform: 'translateY(0) rotate(-45deg)', opacity: 0 }, { opacity: 1, offset: 0.2 }, { transform: `translateY(-${70 + Math.random() * 30}px) rotate(-45deg)`, opacity: 0 }], { duration: 1100 + Math.random() * 500, delay: Math.random() * 300, easing: 'ease-out', fill: 'both' });
    }
  },
  // A tick draws itself and soft ripples spread out.
  meds(st) {
    for (let i = 0; i < 2; i++) addEl(st, '<span class="cele-ring"></span>').animate([{ transform: 'translate(-50%,-50%) scale(.8)', opacity: 0.9 }, { transform: 'translate(-50%,-50%) scale(2.2)', opacity: 0 }], { duration: 1000, delay: 250 + i * 250, easing: 'ease-out', fill: 'both' });
    const c = addEl(st, '<svg class="cele-tick" viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-16" stroke-dasharray="40" stroke-dashoffset="40"/></svg>');
    c.animate([{ transform: 'translate(-50%,-50%) scale(.3)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1.12)', opacity: 1, offset: 0.5 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }], { duration: 450, easing: 'ease-out', fill: 'both' });
    c.querySelector('path').animate([{ strokeDashoffset: 40 }, { strokeDashoffset: 0 }], { duration: 400, delay: 300, easing: 'ease-out', fill: 'forwards' });
  },
  // A small flower blooms one petal at a time.
  calm(st) {
    const g = addEl(st, '<div class="cele-flower"></div>');
    ['#C0DD97', '#9FE1CB', '#FAC775', '#C0DD97', '#9FE1CB', '#FAC775'].forEach((col, i) => {
      addEl(g, `<span class="cele-petal" style="background:${col}"></span>`).animate([{ transform: `rotate(${i * 60}deg) scale(0)`, opacity: 0 }, { transform: `rotate(${i * 60}deg) scale(1)`, opacity: 0.95 }], { duration: 500, delay: i * 70, easing: 'cubic-bezier(.3,1.5,.5,1)', fill: 'both' });
    });
    addEl(g, '<span class="cele-centre"></span>').animate([{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { duration: 300, delay: 450, fill: 'both' });
    g.animate([{ transform: 'translate(-50%,-50%) rotate(0)' }, { transform: 'translate(-50%,-50%) rotate(30deg)' }], { duration: 2400, easing: 'ease-in-out', fill: 'both' });
  },
  // A badge with the number of days stamps in, and a shine sweeps across it.
  log(st, n) {
    const b = addEl(st, `<div class="cele-badge">${n}<span></span></div>`);
    b.animate([{ transform: 'translate(-50%,-50%) translateY(-60px) scale(1.4) rotate(-15deg)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(.92) rotate(4deg)', opacity: 1, offset: 0.55 }, { transform: 'translate(-50%,-50%) scale(1) rotate(0)', opacity: 1 }], { duration: 600, easing: 'ease-out', fill: 'both' });
    b.querySelector('span').animate([{ left: '-40px' }, { left: '90px' }], { duration: 600, delay: 650, easing: 'ease-in-out', fill: 'both' });
  },
};

/* ---------- today ---------- */
function relDay(date) {
  const n = daysBetween(date, today());
  return n === 0 ? 'Today' : n === 1 ? 'Yesterday' : n > 1 ? `${n} days ago` : 'Upcoming';
}
function viewToday() {
  const date = S.date, isToday = date === today();
  const empty = !SAMPLE && !Object.keys(D().meds).length && !firstLogDate();
  return `
  <div class="daybar">
    <button class="icon-btn" data-act="prevDay" aria-label="Previous day">${icon('left')}</button>
    <div class="title"><span class="eyebrow">${isToday ? greeting() : relDay(date)}</span><h1>${LONG_FMT.format(parseYmd(date))}</h1></div>
    <button class="icon-btn" data-act="nextDay" aria-label="Next day" ${isToday ? 'disabled' : ''}>${icon('right')}</button>
  </div>
  <div class="btns" style="justify-content:space-between;margin-bottom:10px">${syncHtml()}${isToday ? '' : '<button class="btn small" data-act="goToday">Back to today</button>'}</div>
  ${empty ? welcomeCard() : ''}
  <div class="today">
    <div class="col">
      ${activityPanel(date)}
      ${quickGrid(date)}
      ${waterCard(date)}
      ${sleepCard(date)}
      ${periodCard(date)}
    </div>
    <div class="col">
      ${medsDueCard(date)}
      <section class="card" id="card-timeline"><div class="card-head"><h2>Timeline${S.tlKind ? `: ${TILE_NAMES[S.tlKind]}` : ''}</h2>${S.tlKind ? '<button type="button" class="btn small" data-act="tlAll">Show all</button>' : `<span class="muted">${isToday ? 'Today so far' : fmtDay(date)}</span>`}</div>${tipBox('timeline', 'Tap any entry to change it, or ✕ to delete it. To fill in an earlier day, use the arrows next to the date.')}${timeline(date)}</section>
    </div>
  </div>`;
}
// A short hint shown once per screen, until "Got it" is tapped. Never shown with sample data.
function tipBox(key, text) {
  if (SAMPLE || !R.settings.started || (R.settings.tipsSeen || []).includes(key)) return '';
  return `<div class="tip" role="note">${icon('sparkle')}<p>${text}</p><button type="button" class="btn small ghost" data-act="tipDone" data-k="${key}">Got it</button></div>`;
}
function greeting() { const h = new Date().getHours(); return h >= 5 && h < 12 ? 'Good morning' : h >= 12 && h < 17 ? 'Good afternoon' : 'Good evening'; }
function welcomeCard() {
  return `<section class="card" style="margin-bottom:16px"><div class="card-head"><h2>Your log is ready</h2></div>
  <p>Start by adding the medicines, vitamins and supplements you take. Then log bathroom trips, meals and sleep as your day goes. Everything you enter stays on this device.</p>
  <div class="card-foot"><button class="btn primary" data-act="addMed">${icon('plus')}Add a medicine</button><button class="btn" data-act="new" data-kind="bm">Log a bathroom trip</button><button class="btn ghost" data-act="enterSample">Explore sample data</button></div></section>`;
}
// The score as an open gauge: four rounded sections, one per level, sized like the score ranges.
// The sections fill up to the score, and a round marker sits at the score.
function gaugeRing(score) {
  const def = scoreDef(), total = def.max + 1, S = 132, C = S / 2, sw = 11, r = C - sw / 2 - 4;
  const start = -0.375, span = 0.75, cap = (sw + 4) / (2 * Math.PI * r);
  const pt = t => [C + r * Math.sin(t * 2 * Math.PI), C - r * Math.cos(t * 2 * Math.PI)];
  const arc = (a0, a1) => { const [x0, y0] = pt(a0), [x1, y1] = pt(a1); return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${a1 - a0 > 0.5 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`; };
  const f = score == null ? 0 : (Math.min(score, def.max) + 1) / total;
  let lo = 0, out = '', end = null;
  def.segs.forEach(([w], i) => {
    const a = lo / total, b = (lo + w) / total, s0 = start + a * span + cap / 2, s1 = start + b * span - cap / 2;
    lo += w;
    out += `<path class="gt v${i}" d="${arc(s0, s1)}"/>`;
    if (f > a) { const e = Math.max(s0 + 0.001, Math.min(s1, start + f * span - cap / 2)); out += `<path class="gf v${i}" d="${arc(s0, e)}"/>`; end = [e, i]; }
  });
  if (end) { const [x, y] = pt(end[0]); out += `<circle class="gm v${end[1]}" cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="8"/>`; }
  return `<svg class="gring" viewBox="0 0 ${S} ${S}" aria-hidden="true">${out}</svg>`;
}
/* ---------- messages under "Estimated activity" (Today only) ---------- */
// Picked by comparing today's score with the last 7 days. Wording rotates by date, so it stays the same all day.
const MSG = {
  high: ['This is a hard day. Rest where you can, and contact your IBD team if it doesn\'t ease.', 'A tough one today. Look after yourself, and reach out to your IBD team if it carries on.', 'Today\'s a heavy day. Get urgent help for heavy bleeding, severe pain or fever.'],
  rising: ['Your symptoms have been climbing for a few days. Keep an eye on it, and consider contacting your IBD team if it continues.', 'Things have picked up lately. Logging now helps you and your doctor spot a flare early.', 'A few harder days in a row. Worth mentioning to your IBD team if it keeps up.'],
  first: ['Your first calm day in a while. Enjoy it.', 'A quieter day after a tough stretch. That\'s worth noticing.', 'Calm today, after several harder days. Nice.'],
  streak: ['{n} calm days in a row. You\'ve got this.', '{n} quiet days running. Whatever you\'re doing, it\'s working.', 'That\'s {n} calm days in a row. Keep it going.'],
  better: ['Better than your recent days. You\'ve got this.', 'A calmer day than usual. Good to see.', 'Your score is down from your recent average. Nice work.'],
  improving: ['Still some symptoms, but better than your last few days.', 'Heading the right way: lower than your recent average.', 'Not a calm day yet, but an improving one.'],
  worse: ['A tougher day than usual. Be kind to yourself today.', 'Higher than your recent days. Rest and fluids can help.', 'Not your best day. Tomorrow\'s a fresh start.'],
  steady: ['Calm and steady. You\'ve got this.', 'Another quiet day. Steady is good.', 'Things are settled. Keep doing what works for you.'],
  same: ['About the same as your recent days.', 'Holding steady compared with last week.', 'Similar to your usual. Every entry helps build the picture.'],
  new: ['Every entry helps. A few more days and you\'ll see how things are going.', 'Good start. Keep logging to see your patterns.', 'You\'re building your picture, one day at a time.'],
};
// Shown instead, in plain grey, when someone has turned messages off (if they keep safety notes on).
const NEUTRAL_MSG = {
  high: 'High activity today. Contact your IBD team if it doesn\'t ease.',
  rising: 'Your score has risen 3 days in a row. Contact your IBD team if it continues.',
  blood: 'Blood logged on {k} days this week. Consider telling your IBD team.',
};
const ACK_REPLIES = {
  ten: ['High ten!', 'Nice one!', 'You did that.'],
  spark: ['Nice work!', 'Well done.', 'Love to see it.'],
  heart: ['Sending you care.', 'You\'re not alone in this.', 'Go easy on yourself today.'],
};
const SAFETY = ['high', 'rising', 'blood'];
const dayNum = date => Math.floor(parseYmd(date).getTime() / 864e5);
function todaySituation(date, sc) {
  const s = sc.score, bi = band(s).i;
  const prev = [];
  for (let i = 1; i <= 7; i++) { const x = dayScore(D().days[addDays(date, -i)]); if (x) prev.push({ i, score: x.score }); }
  const base = prev.length >= 3 ? mean(prev.map(p => p.score)) : null;
  if (bi === 3) return { key: 'high' };
  const d1 = dayScore(D().days[addDays(date, -1)]), d2 = dayScore(D().days[addDays(date, -2)]);
  if (d1 && d2 && s > d1.score && d1.score > d2.score) return { key: 'rising' };
  let bloodDays = 0;
  for (let i = 0; i < 7; i++) if (bmDay(D().days[addDays(date, -i)]).pts >= 2) bloodDays++;
  if (bloodDays >= 2) return { key: 'blood', k: bloodDays };
  if (bi === 0) {
    const last3 = [1, 2, 3].map(i => dayScore(D().days[addDays(date, -i)]));
    if (last3.every(x => x && band(x.score).i >= 1)) return { key: 'first' };
    let streak = 1;
    for (let i = 1; i < 60; i++) { const x = dayScore(D().days[addDays(date, -i)]); if (x && band(x.score).i === 0) streak++; else break; }
    if (streak >= 3) return { key: 'streak', n: streak };
    if (base != null && s <= base - 1) return { key: 'better' };
    return { key: base == null ? 'new' : 'steady' };
  }
  if (base == null) return { key: 'new' };
  if (s <= base - 1.5) return { key: 'improving' };
  if (s >= base + 1.5) return { key: 'worse' };
  return { key: 'same' };
}
const ICON_FOR = { high: 'heart', rising: 'heart', blood: 'heart', worse: 'heart', first: 'spark', better: 'spark', improving: 'spark', streak: 'ten', steady: 'ten' };
function ackButton(kind, date) {
  const on = !!S.acks[`${date}:${kind}`];
  const inner = kind === 'ten' ? `<span class="ack-hands">${icon('hand')}${icon('hand')}</span>` : icon(kind === 'spark' ? 'sparkle' : 'heart');
  const label = { ten: 'High ten', spark: 'Celebrate', heart: 'Send yourself some care' }[kind];
  return `<button type="button" class="ack ack-${kind} ${on ? 'on' : ''}" data-act="ack" data-k="${kind}" aria-pressed="${on}" aria-label="${label}">${inner}</button>`;
}
function flagNoteButtons(date) {
  const flagged = !!getDay(date).flagged;
  return `<button type="button" class="ack ack-flag ${flagged ? 'on' : ''}" data-act="flagDay" aria-pressed="${flagged}" aria-label="${flagged ? 'Remove the flag for your doctor' : 'Flag this day for your doctor'}">${icon('flag')}</button>
    <button type="button" class="ack ack-note" data-act="noteBox" aria-label="Add a note for today">${icon('note')}</button>`;
}
function ownQuote(text) { return `<blockquote class="am-quote">“${esc(text)}”<span>— Me</span></blockquote>`; }
// Returns { html, hideable } for the message area of Today's activity card.
function activityMessage(date, sc) {
  if (date !== today()) return { html: '', hideable: false };
  const st = D().settings, sit = todaySituation(date, sc), safety = SAFETY.includes(sit.key);
  const notebox = `<div class="am-notebox" hidden><input type="text" id="f-quicknote" maxlength="300" placeholder="How are you feeling right now?" aria-label="Note for today"><button type="button" class="btn small" data-act="saveNote">Save</button></div>`;
  const reply = `<p class="am-reply" aria-live="polite">${S.amReply && S.amReply.until > Date.now() ? esc(S.amReply.text) : ''}</p>`;
  if (st.showMessages === false) {
    if (!safety || st.keepSafetyNotes === false) return { html: '', hideable: false };
    const text = NEUTRAL_MSG[sit.key].replace('{k}', sit.k);
    return { html: `<div class="am am-neutral"><div class="am-icons">${flagNoteButtons(date)}</div><p class="am-text">${esc(text)}</p></div>${notebox}${reply}`, hideable: false };
  }
  const own = st.ownMessages || [], dn = dayNum(date), pick = own.length ? own[dn % own.length] : null;
  if (!safety && pick && (st.ownMode === 'only' || dn % 2 === 0)) return { html: ownQuote(pick), hideable: true };
  if (!safety && st.ownMode === 'only') return { html: '', hideable: false };
  const text = MSG[sit.key === 'blood' ? 'rising' : sit.key][dn % 3].replace('{n}', sit.n);
  const kind = ICON_FOR[sit.key];
  const icons = (kind ? ackButton(kind, date) : '') + (safety ? flagNoteButtons(date) : '');
  return {
    html: `<div class="am">${icons ? `<div class="am-icons">${icons}</div>` : ''}<p class="am-text">${esc(text)}</p></div>${safety && pick ? ownQuote(pick) : ''}${safety ? notebox : ''}${reply}`,
    hideable: true,
  };
}
// Small celebrations when an icon is tapped. Purely for fun: nothing is saved and the score never changes.
function burst(btn, kind) {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const color = { ten: 'var(--ack-g-fg)', spark: 'var(--ack-y-fg)', heart: 'var(--ack-k-fg)' }[kind];
  const up = kind === 'heart', n = kind === 'heart' ? 6 : 14;
  for (let i = 0; i < n; i++) {
    const s = document.createElement('span');
    s.className = up ? 'ack-fx ack-mini' : 'ack-fx ack-dot';
    if (up) s.innerHTML = icon('heart'); else s.style.background = i % 3 === 2 && kind === 'spark' ? 'var(--ack-y-bg)' : color;
    if (up) s.style.color = color;
    btn.appendChild(s);
    const a = up ? -Math.PI / 2 + (Math.random() - 0.5) * 1.3 : (i / n) * Math.PI * 2 + Math.random() * 0.3;
    const r = up ? 46 + Math.random() * 26 : 36 + Math.random() * 16;
    const anim = s.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${Math.cos(a) * r}px,${Math.sin(a) * r}px) scale(${up ? 1.1 : 0.3})`, opacity: 0 }], { duration: up ? 1000 : 650, easing: 'cubic-bezier(.2,.7,.3,1)', delay: kind === 'ten' ? 240 : 0 });
    anim.onfinish = () => s.remove();
  }
  if (kind === 'ten') {
    const [l, r] = btn.querySelectorAll('.ic');
    l.animate([{ transform: 'scaleX(-1) rotate(0)' }, { transform: 'scaleX(-1) rotate(-22deg) translateX(-3px)' }, { transform: 'scaleX(-1) rotate(0)' }], { duration: 260, iterations: 2 });
    r.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-22deg) translateX(-3px)' }, { transform: 'rotate(0)' }], { duration: 260, iterations: 2 });
    btn.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.15)' }, { transform: 'scale(1)' }], { duration: 400, delay: 220 });
  } else if (kind === 'spark') {
    btn.querySelector('.ic').animate([{ transform: 'rotate(0) scale(1)' }, { transform: 'rotate(25deg) scale(1.3)' }, { transform: 'rotate(0) scale(1)' }], { duration: 450 });
  } else {
    btn.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.22)' }, { transform: 'scale(.94)' }, { transform: 'scale(1.16)' }, { transform: 'scale(1)' }], { duration: 850 });
  }
}
function showReply(btn, text) {
  const p = btn.closest('.activity') && btn.closest('.activity').querySelector('.am-reply');
  if (p) p.textContent = text;
  S.amReply = { text, until: Date.now() + 6000 };
}
function activityPanel(date) {
  const day = getDay(date), sc = dayScore(day);
  if (!sc) return `<section class="activity"><div class="act-main"><div class="act-ring">${gaugeRing(null)}<div class="act-mid"><span class="act-score">–</span><span class="act-of">of ${scoreDef().max}</span></div></div>
    ${actSide(date, null)}</div><p class="act-empty">${onlyTaps(day) ? 'Trips are counted. Use Log today on the calendar' : 'Log a bathroom trip or an evening check-in'} to see an estimated ${scoreDef().short} activity score for this day.</p></section>`;
  const b = band(sc.score), bm = day.bm || [], ci = dayCheckin(day), urges = (day.urges || []).length;
  const bd = bmDay(day), night = bd.night, maxBlood = bd.worst, maxUrg = bd.urg;
  // Trips and blood are in the highlights beside the gauge; these chips add the rest.
  const facts = [night ? `<span class="fact">${night} at night</span>` : ''];
  if (maxBlood) facts.push(`<span class="fact blood">Blood: ${BLOOD[maxBlood].toLowerCase()}</span>`);
  if (maxUrg) facts.push(`<span class="fact warn">${URGENCY[maxUrg]}</span>`);
  if (bm.some(x => x.mucus)) facts.push('<span class="fact">Mucus</span>');
  if (urges) facts.push(`<span class="fact">${urges} ${plural(urges, 'urge', 'urges')}, nothing came</span>`);
  const gas = (day.gas || []).length;
  if (gas) facts.push(`<span class="fact">Gas ${gas} ${plural(gas, 'time', 'times')}</span>`);
  facts.push(ci ? `<span class="fact">Feeling: ${WELLBEING[ci.wellbeing ?? 0].toLowerCase()}${ci.count > 1 ? ` (average of ${ci.count} check-ins)` : ''}</span>` : '');
  if (ci) for (const id of ci.extra || []) facts.push(`<span class="fact">${esc(extraLabel(id))}</span>`);
  const msg = activityMessage(date, sc);
  return `<section class="activity" aria-label="Estimated ${scoreDef().short} ${sc.score}, ${b.label}">
    <div class="act-main">
      <div class="act-ring">${gaugeRing(sc.score)}<div class="act-mid"><span class="act-score">${sc.score}</span><span class="act-of">of ${scoreDef().max}</span><span class="band b${b.i}">${b.label}</span></div></div>
      ${actSide(date, sc)}
    </div>
    ${sc.partial ? '<p class="act-note">Add an evening check-in to include how you feel.</p>' : ''}
    ${S.why ? whyScore(sc) : ''}
    ${msg.html ? `<div class="am-wrap">${msg.html}${msg.hideable ? '<button type="button" class="am-hide" data-act="hideMsgs">Hide</button>' : ''}</div>` : ''}
    <div class="facts">${facts.join('')}</div>
  </section>`;
}
// Beside the gauge: two panels you swipe between. Today's highlights first, then the last 7 days.
function actSide(date, sc) {
  const dots = ['Today\'s highlights', 'Last 7 days'].map((l, i) => `<button type="button" class="act-dot" data-act="actSlide" data-i="${i}" aria-label="Show ${l.toLowerCase()}" aria-current="${(S.actSlide || 0) === i}"></button>`).join('');
  return `<div class="act-side"><span class="eyebrow">Estimated activity · ${scoreDef().short}</span>
    <div class="act-slides" data-slides><div class="act-slide" role="group" aria-label="Today's highlights">${actHighlights(date)}</div><div class="act-slide" role="group" aria-label="Last 7 days">${actWeek(date, sc)}</div></div>
    <div class="act-foot"><span class="act-dots">${dots}</span>${sc ? `<button type="button" class="why-btn" data-act="whyScore" aria-expanded="${!!S.why}">${S.why ? 'Hide details' : 'Why this score?'}</button>` : ''}</div></div>`;
}
function actHighlights(date) {
  const day = getDay(date), st = D().settings, bd = bmDay(day), isToday = date === today();
  const row = (k, ic, text, extra = '') => `<div class="hl-row k-${k}"><span class="hl-ic">${icon(ic)}</span><span class="hl-text">${text}${extra}</span></div>`;
  const blood = bd.worst, out = [];
  out.push(row('bm', 'bm', bd.logged ? `${bd.n} ${plural(bd.n, 'trip', 'trips')} · ${blood ? `<b class="bl">blood: ${BLOOD[blood].toLowerCase()}</b>` : 'no blood'}` : 'No trips logged'));
  const goal = st.waterGoal || 8, w = day.water || 0;
  out.push(row('water', 'water', `${w} of ${goal} ${plural(goal, 'glass', 'glasses')}`, `<span class="hl-bar"><i style="width:${Math.min(100, Math.round((w / goal) * 100))}%"></i></span>`));
  const slots = Object.values(D().meds).flatMap(m => slotsFor(m, date)).sort((a, b) => (a.time > b.time ? 1 : -1));
  if (slots.length) {
    const done = sl => (day.doses || []).some(x => x.medId === sl.medId && x.slot === sl.time);
    const taken = slots.filter(sl => (day.doses || []).some(x => x.medId === sl.medId && x.slot === sl.time && x.status === 'taken')).length;
    const next = isToday ? slots.find(sl => !done(sl)) : null, late = next && toMin(next.time) < toMin(nowHM()) - 60;
    out.push(row('dose', 'dose', `${taken} of ${slots.length} doses${next ? ` · ${late ? `${fmtTime(next.time)} overdue` : `next ${fmtTime(next.time)}`}` : taken === slots.length ? ' · all taken' : ''}`));
  }
  const c = sleepCalc(date, day.sleep);
  out.push(row('sleep', 'sleep', c && c.total > 0 ? `Slept ${fmtDur(c.total)}` : 'Sleep not logged'));
  return out.join('');
}
const NARROW_DAY = new Intl.DateTimeFormat(undefined, { weekday: 'narrow' });
function actWeek(date, sc) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(date, i - 6)), scores = days.map(d => { const x = dayScore(D().days[d]); return x ? x.score : null; });
  const top = Math.max(6, ...scores.filter(v => v != null));
  const bars = days.map((d, i) => { const v = scores[i]; return v == null ? '<i class="none"></i>' : `<i class="v${band(v).i}${i === 6 ? ' now' : ''}" style="height:${Math.round(6 + (v / top) * 30)}px" title="${esc(`${fmtDay(d)}: ${v}`)}"></i>`; }).join('');
  const prev = Array.from({ length: 7 }, (_, i) => dayScore(D().days[addDays(date, i - 7)])).filter(Boolean).map(x => x.score), words = [];
  if (sc && prev.length >= 3) {
    const avg = round1(mean(prev)), d = sc.score - avg;
    words.push(`${d <= -1 ? 'Lower than' : d >= 1 ? 'Higher than' : 'About'} your 7-day average of ${fmtNum(avg)}.`);
  }
  let calm = 0;
  for (let i = 0; i < 60; i++) { const x = dayScore(D().days[addDays(date, -i)]); if (x && band(x.score).i === 0) calm++; else break; }
  if (calm >= 2) words.push(`${calm} calm days in a row.`);
  return `<div class="wk-bars" aria-hidden="true">${bars}</div><div class="wk-days" aria-hidden="true">${days.map(d => `<span>${NARROW_DAY.format(parseYmd(d))}</span>`).join('')}</div>
    <p class="wk-text">${words.length ? words.join(' ') : scores.some(v => v != null) ? 'Your scores for the last 7 days.' : 'Your last 7 days show here once you log.'}</p>`;
}
// The highlights panel remembers which side was showing, so saving an entry doesn't flip it back.
function initSlides(root) {
  root.querySelectorAll('[data-slides]').forEach(el => {
    const dots = el.parentElement.querySelectorAll('.act-dot');
    const mark = i => dots.forEach((d, k) => d.setAttribute('aria-current', k === i));
    const step = () => Math.max(1, el.children[1].offsetLeft - el.children[0].offsetLeft);
    if (S.actSlide) el.scrollLeft = S.actSlide * step();
    el.addEventListener('scroll', () => { const i = Math.round(el.scrollLeft / step()); if (i !== S.actSlide) { S.actSlide = i; mark(i); } }, { passive: true });
  });
}
// What each part of the score added, shown under the score when "Why this score?" is tapped.
function whyScore(sc) {
  const def = scoreDef();
  return `<div class="why">
    <ul>${sc.parts.map(x => `<li class="${x.pts ? '' : 'zero'}"><span><b>${x.label}</b><small>${esc(x.detail)}</small></span><span class="pts">${x.pts ? `+${fmtNum(x.pts)}` : '0'}</span></li>`).join('')}</ul>
    <p class="hint">Estimated ${esc(def.long)} (${def.short}), out of ${def.max}. A guide to trends, not a diagnosis.${def.short === 'HBI' ? ' The doctor-checked part (a lump in the belly) is left out.' : ''}</p>
  </div>`;
}
function quickGrid(date) {
  const day = getDay(date), isToday = date === today();
  const slots = Object.values(D().meds).flatMap(m => slotsFor(m, date));
  const taken = slots.filter(s => (day.doses || []).some(x => x.medId === s.medId && x.slot === s.time && x.status === 'taken')).length;
  const sc = sleepCalc(date, day.sleep), pend = D().settings.sleepPending;
  const exMins = (day.exercise || []).reduce((a, x) => a + (x.mins || 0), 0);
  const n = (list, word) => (list.length ? `${list.length} ${isToday ? 'today' : 'logged'}` : word);
  const items = [
    ['bm', 'Bathroom', (day.quick ? `${bmDay(day).n} in all` : n(day.bm, 'Log a trip')) + ((day.urges || []).length ? ` · ${(day.urges || []).length} ${plural((day.urges || []).length, 'urge', 'urges')}` : '') + ((day.gas || []).length ? ` · ${(day.gas || []).length} gas` : '')],
    ['meal', 'Meal', n(day.meals, 'Log food or drink')],
    ['dose', 'Medicine', slots.length ? `${taken} of ${slots.length} taken` : 'Log a dose'],
    ['sleep', 'Sleep', sc ? `${fmtDur(sc.total)} asleep` : pend && pend.date === date ? 'In bed' : isToday ? 'Log last night' : 'Log that night'],
    ['ex', 'Exercise', exMins ? `${exMins} min` : 'Log activity'],
    ['checkin', 'Check-in', (day.checkins || []).length ? `${day.checkins.length} ${isToday ? 'today' : 'logged'} · add another` : isToday ? 'How do you feel?' : 'Not done'],
  ];
  // Two buttons per tile: the tile shows that day's entries (or opens the form if there are none), and + always adds one.
  return `<div class="quick" role="group" aria-label="Your log for this day">${items.map(([k, label, sub]) =>
    `<div class="qtile k-${k}"><button type="button" class="qbtn" data-act="tile" data-kind="${k}">${icon(k)}<strong>${label}</strong><small>${esc(sub)}</small></button><button type="button" class="qadd" data-act="new" data-kind="${k}" aria-label="Add: ${label}"><span>${icon('plus')}</span></button></div>`).join('')}</div>`;
}
const TILE_NAMES = { bm: 'Bathroom', meal: 'Meals', sleep: 'Sleep', ex: 'Exercise', checkin: 'Check-ins' };
function tileHasEntries(kind, date) {
  const d = getDay(date), any = (...keys) => keys.some(k => (d[k] || []).length);
  return kind === 'bm' ? any('bm', 'urges', 'gas') || !!d.quick : kind === 'meal' ? any('meals') : kind === 'ex' ? any('exercise') : kind === 'checkin' ? any('checkins') : kind === 'sleep' ? !!d.sleep || any('naps') : false;
}
// Scrolls to a card on the page and moves keyboard focus there.
function goToCard(id) {
  const el = document.getElementById(id);
  if (!el) return;
  let calm = false;
  try { calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { /* ignore */ }
  el.tabIndex = -1; el.focus({ preventScroll: true });
  el.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
}
function waterCard(date) {
  const day = getDay(date), st = D().settings, n = day.water || 0, goal = st.waterGoal || 8, ml = st.glassMl || 250;
  const pips = Array.from({ length: Math.max(goal, n) }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
  const mac = mealMacros(day), rated = MACROS.some(([k]) => mac[k] != null);
  const macHtml = rated ? `<div class="macro-row" role="group" aria-label="Average food ratings for this day">${MACROS.map(([k, label, c]) => `<div class="macro"><span class="lbl"><span>${label}</span><span>${mac[k] != null ? macroWord(k, Math.round(mac[k])) : '–'}</span></span><div class="macro-bar ${c}"><i style="width:${(mac[k] || 0) * 10}%"></i></div></div>`).join('')}</div>` : '';
  const counter = (k, ic, label, one, many) => {
    const list = day[k] || [], c = list.length, last = list[list.length - 1];
    return `<div class="water-row counter k-${k}">${icon(ic)}<div class="grow"><strong>${label}</strong> <span class="muted">${c ? `${c} ${plural(c, one, many)}${last && date === today() ? ` · last at ${fmtTime(last)}` : ''}` : 'None'}</span></div>
      <button class="icon-btn bordered" data-act="count" data-k="${k}" data-d="-1" aria-label="Remove one ${one}" ${c ? '' : 'disabled'}>${icon('minus')}</button>
      <button class="icon-btn bordered" data-act="count" data-k="${k}" data-d="1" aria-label="Add one ${one}">${icon('plus')}</button></div>`;
  };
  // A gentle nudge from 2 PM if today's water is under halfway to the goal.
  const nudge = date === today() && new Date().getHours() >= 14 && n < goal / 2
    ? `<p class="water-nudge">${n ? `${n} ${plural(n, 'glass', 'glasses')} so far, under halfway to your goal of ${goal}.` : `No water logged yet today. Your goal is ${goal} glasses.`}</p>` : '';
  return `<section class="card" id="card-water"><div class="water-row">${icon('water')}
    <div class="grow"><strong>Water</strong> <span class="muted">${n} of ${goal} glasses · ${fmtNum((n * ml) / 1000)} L</span><div class="pips" aria-hidden="true">${pips}</div>${nudge}</div>
    <button class="icon-btn bordered" data-act="water" data-d="-1" aria-label="Remove a glass" ${n ? '' : 'disabled'}>${icon('minus')}</button>
    <button class="icon-btn bordered" data-act="water" data-d="1" aria-label="Add a glass">${icon('plus')}</button>
  </div>${st.showAlcohol !== false ? counter('drinks', 'drink', 'Alcohol', 'drink', 'drinks') : ''}${st.showSmoking !== false ? counter('cigs', 'smoke', 'Smoking', 'cigarette', 'cigarettes') : ''}${macHtml}</section>`;
}
function sleepCard(date) {
  const isToday = date === today(), day = getDay(date), sl = day.sleep, c = sleepCalc(date, sl);
  const pend = D().settings.sleepPending, h = new Date().getHours();
  let body, same = null;
  if (pend && pend.date === date && !sl) {
    body = `<div class="sleep-pend"><strong>In bed since ${fmtTime(pend.inBed)}</strong><div class="btns"><button class="btn primary" data-act="awake">${icon('today')}I'm awake</button><button class="btn ghost small" data-act="cancelBed">Cancel</button></div></div>`;
  } else if (c) {
    const chips = [];
    if (sl.quality) chips.push(`<span class="fact">Quality ${sl.quality}/5</span>`);
    if (morningScore(sl) != null) chips.push(`<span class="fact">Woke up feeling ${morningScore(sl)}/10</span>`);
    if (c.eff != null) chips.push(`<span class="fact">${c.eff}% of time in bed asleep</span>`);
    for (const f of (sl.factors || []).map(sleepFactorLabel).concat(autoFactors(date))) chips.push(`<span class="fact">${esc(f)}</span>`);
    body = `<div class="sleep-stats">
      <div><span class="lbl">Asleep</span><b>${fmtDur(c.total)}</b></div>
      <div><span class="lbl">In bed</span><b class="mono">${fmtTime(sl.inBed)}–${fmtTime(sl.up || sl.wake)}</b></div>
      <div><span class="lbl">Fell asleep in</span><b>${fmtDur(c.latency)}</b></div>
      <div><span class="lbl">Woke up</span><b>${c.wakeups}×</b><small>${[c.trips ? `${c.trips} bathroom` : '', sl.pain ? `${sl.pain} pain` : '', sl.other ? `${sl.other} other` : ''].filter(Boolean).join(' · ') || 'Slept through'}</small></div>
    </div><div class="facts">${chips.join('')}</div>`;
  } else {
    // One tap to log the same times as the most recent logged night. Quality and wake-ups are left for the person to add.
    const prev = same = lastNight(date);
    body = prev
      ? `<div class="same-night"><p>${prev.date === addDays(date, -1) ? 'Same as last night?' : `Same as your last logged night (${fmtDay(prev.date)})?`} <strong>${fmtTime(prev.sleep.inBed)} to ${fmtTime(prev.sleep.wake)}</strong></p>
        <div class="btns"><button class="btn primary small" data-act="sameNight" data-date="${date}">Yes, log it</button><button class="btn small" data-act="editSleep" data-date="${date}">Change times</button></div></div>`
      : `<p class="empty">No sleep logged for the night before ${isToday ? 'today' : fmtDay(date)}.</p>`;
  }
  let tonight = '';
  if (isToday) {
    const tm = addDays(date, 1);
    if (pend && pend.date === tm) tonight = `<div class="tonight"><span>${icon('sleep')}In bed since ${fmtTime(pend.inBed)}. Good night.</span><button class="btn ghost small" data-act="cancelBed">Cancel</button></div>`;
    else if ((h >= 17 || h < 5) && !(pend && pend.date === date)) tonight = `<div class="tonight"><span class="muted">Heading to sleep? Tap now and again when you wake up.</span><button class="btn" data-act="toBed">${icon('sleep')}Going to bed</button></div>`;
  }
  const naps = (day.naps || []).slice().sort((a, b) => (a.t > b.t ? 1 : -1))
    .map(n => `<button class="fact" style="cursor:pointer" data-act="edit" data-kind="nap" data-id="${n.id}">Nap ${fmtTime(n.t)} · ${n.mins} min</button>`).join('');
  return `<section class="card"><div class="card-head"><h2>Sleep</h2><span class="muted">Night before ${isToday ? 'today' : fmtDay(date)}</span></div>
    ${body}
    <div class="naps">${naps}${(pend && pend.date === date && !sl) || same ? '' : `<button class="btn small" data-act="editSleep" data-date="${date}">${c ? 'Edit night' : 'Log the night'}</button>`}<button class="btn small ghost" data-act="new" data-kind="nap">Add a nap</button></div>
    ${tonight}
  </section>`;
}
function periodCard(date) {
  if (!D().settings.trackCycle) return '';
  const p = getDay(date).period, ci = cycleInfo(date), isToday = date === today();
  let status;
  if (!ci) status = '<p class="empty">No periods logged yet. Log the first day of your next period and the app starts predicting.</p>';
  else if (ci.day > 60) status = '<p class="empty">No period logged in the last two months. Log your next one to restart predictions.</p>';
  else {
    const diff = daysBetween(date, ci.next);
    const when = diff > 0 ? `Next period expected around ${fmtDay(ci.next)}, in ${diff} ${plural(diff, 'day', 'days')}.` : diff === 0 ? 'Next period expected around today.' : `Period was expected ${-diff} ${plural(-diff, 'day', 'days')} ago.`;
    status = `<div class="cycle-row"><div class="cycle-day"><span class="lbl">Cycle day</span><b>${ci.day}</b></div><p>${when}<br><span class="muted">Based on ${ci.known ? `your average ${ci.avg}-day cycle` : 'a typical 28-day cycle until you log more'}.</span></p></div>`;
  }
  const facts = p ? `<div class="facts">${p.flow ? `<span class="fact period">${FLOW[p.flow]}</span>` : '<span class="fact">No bleeding</span>'}${(p.symptoms || []).map(x => `<span class="fact">${esc(x)}</span>`).join('')}</div>` : '';
  return `<section class="card"><div class="card-head"><h2>Period</h2><span class="muted">${isToday ? 'Today' : fmtDay(date)}</span></div>${status}${facts}
    <div class="card-foot"><button class="btn small" data-act="new" data-kind="period">${icon('period')}${p ? 'Edit' : isToday ? 'Log today' : 'Log this day'}</button></div>
    <p class="hint" style="margin-top:8px">Predictions are estimates. Don't rely on them for contraception.</p></section>`;
}
// + next to a dose: opens the form filled in for one more dose. It never logs by itself.
function extraBtn(m) { return `<button type="button" class="icon-btn small bordered dose-extra" data-act="extraDose" data-med="${m.id}" aria-label="Log another dose of ${esc(m.name)}" title="Log another dose">${icon('plus')}</button>`; }
function medsDueCard(date) {
  const meds = Object.values(D().meds);
  if (!meds.length) return `<section class="card"><div class="card-head"><h2>Medicines</h2></div><p class="empty">Add your medicines, vitamins and supplements to get a checklist for each day.</p><div class="card-foot"><button class="btn primary" data-act="addMed">${icon('plus')}Add a medicine</button></div></section>`;
  const day = getDay(date), isToday = date === today(), nowM = toMin(nowHM());
  const groups = {};
  for (const m of meds) for (const s of slotsFor(m, date)) (groups[s.time] = groups[s.time] || []).push(m);
  const used = new Set();
  let total = 0, taken = 0;
  const html = Object.keys(groups).sort().map(t => {
    const list = groups[t].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.name.localeCompare(b.name));
    let pending = 0;
    const rows = list.map(m => {
      total++;
      const dose = (day.doses || []).find(x => x.medId === m.id && x.slot === t);
      if (dose) used.add(dose.id); else pending++;
      if (dose && dose.status === 'taken') taken++;
      const detail = [doseText(m, date), FOOD[m.food]].filter(Boolean).join(' · ');
      const act = dose
        ? `<button class="status ${dose.status}" data-act="editDose" data-id="${dose.id}" title="Edit" aria-label="${esc(m.name)}: ${dose.status === 'taken' ? `taken at ${fmtTime(dose.t)}` : 'skipped'}. Edit">${dose.status === 'taken' ? icon('ok') + fmtTime(dose.t) : 'Skipped'}</button><button class="icon-btn small" data-act="rmDose" data-id="${dose.id}" aria-label="Remove this log for ${esc(m.name)}" title="Remove this log">${icon('x')}</button>${extraBtn(m)}`
        : `<button class="btn small primary" data-act="take" data-med="${m.id}" data-time="${t}">Take</button>${extraBtn(m)}<button class="icon-btn small" data-act="doseMore" data-med="${m.id}" data-time="${t}" aria-label="More options for ${esc(m.name)}">${icon('dots')}</button>`;
      return `<li class="dose-row"><div class="dose-main"><span class="dose-name">${esc(m.name)}${m.kind !== 'medicine' ? `<span class="kind">${KINDS[m.kind]}</span>` : ''}</span><span class="dose-amt">${esc(detail)}</span>${m.instructions ? `<span class="dose-note">${esc(m.instructions)}</span>` : ''}</div><div class="dose-act">${act}</div></li>`;
    }).join('');
    const late = pending && ((isToday && toMin(t) < nowM - 60) || date < today());
    const label = late ? (isToday ? `${fmtTime(t)} · overdue` : `${fmtTime(t)} · not logged`) : fmtTime(t);
    // A time where everything is logged folds to one line, so what's still due stands out.
    const key = `slot:${date}|${t}`;
    if (!pending) {
      const logged = list.map(m => (day.doses || []).find(x => x.medId === m.id && x.slot === t));
      const nt = logged.filter(x => x.status === 'taken').length, ns = logged.length - nt;
      const sum = [nt ? `${nt} taken` : '', ns ? `${ns} skipped` : ''].filter(Boolean).join(', ');
      if (!S.open[key]) return `<div class="slot"><button type="button" class="slot-sum" data-act="toggleSlot" data-k="${key}" aria-expanded="false">${icon('ok')}<span class="slot-time">${fmtTime(t)}</span><span class="slot-names">${sum} · ${esc(list.map(m => m.name).join(', '))}</span><span class="slot-show">Show</span></button></div>`;
      return `<div class="slot"><div class="slot-head"><span class="slot-time">${label} · ${sum}</span><button type="button" class="btn small ghost" data-act="toggleSlot" data-k="${key}" aria-expanded="true">Hide</button></div><ul class="dose-list">${rows}</ul></div>`;
    }
    return `<div class="slot"><div class="slot-head"><span class="slot-time ${late ? 'late' : ''}">${label}</span>${pending > 1 ? `<button class="btn small" data-act="takeAll" data-time="${t}">Take all ${pending}</button>` : ''}</div><ul class="dose-list">${rows}</ul></div>`;
  }).join('');
  const extras = (day.doses || []).filter(x => !used.has(x.id)).sort((a, b) => (a.t > b.t ? 1 : -1));
  const extraHtml = extras.length ? `<div class="extra-doses"><span class="lbl">Other doses</span><ul class="dose-list">${extras.map(x => {
    const m = D().meds[x.medId];
    return `<li class="dose-row"><div class="dose-main"><span class="dose-name">${esc(m ? m.name : x.name)}</span><span class="dose-amt">${esc([x.amount != null ? `${fmtNum(x.amount)} ${x.unit || ''}` : '', x.why].filter(Boolean).join(' · '))}</span></div><div class="dose-act"><button class="status ${x.status}" data-act="editDose" data-id="${x.id}" title="Edit" aria-label="${esc(m ? m.name : x.name)}: ${x.status === 'taken' ? `taken at ${fmtTime(x.t)}` : 'skipped'}. Edit">${x.status === 'taken' ? icon('ok') + fmtTime(x.t) : 'Skipped'}</button><button class="icon-btn small" data-act="rmDose" data-id="${x.id}" aria-label="Remove this log for ${esc(m ? m.name : x.name)}" title="Remove this log">${icon('x')}</button>${m ? extraBtn(m) : ''}</div></li>`;
  }).join('')}</ul></div>` : '';
  return `<section class="card" id="card-meds"><div class="card-head"><h2>Medicines</h2><span class="muted">${total ? `${taken} of ${total} taken` : 'Nothing scheduled'}</span></div>
    ${html || '<p class="empty">Nothing scheduled for this day.</p>'}${extraHtml}
    <div class="card-foot"><button class="btn small" data-act="new" data-kind="dose">${icon('plus')}Log an as-needed or extra dose</button></div></section>`;
}
function timeline(date) {
  const day = getDay(date), items = [];
  const push = (t, kind, title, sub, attrs, rm) => items.push({ m: toMin(t) ?? 0, t, kind, title, sub, attrs, rm });
  const rmBtn = (list, id, what) => `data-act="rmEntry" data-list="${list}" data-id="${id}" aria-label="Delete this ${what}" title="Delete"`;
  const sl = day.sleep, c = sleepCalc(date, sl);
  if (sl && c) push(sl.wake, 'sleep', 'Woke up', `${fmtDur(c.total)} asleep · in bed ${fmtTime(sl.inBed)}${sl.quality ? ` · quality ${sl.quality}/5` : ''}`, `data-act="editSleep" data-date="${date}"`, `data-act="rmSleep" data-date="${date}" aria-label="Delete this night" title="Delete"`);
  const next = (D().days[addDays(date, 1)] || {}).sleep;
  if (next && toMin(next.inBed) >= 900) push(next.inBed, 'sleep', 'Went to bed', '', `data-act="editSleep" data-date="${addDays(date, 1)}"`);
  const pend = D().settings.sleepPending;
  if (pend && ((pend.date === addDays(date, 1) && toMin(pend.inBed) >= 900) || (pend.date === date && toMin(pend.inBed) < 900))) push(pend.inBed, 'sleep', 'Went to bed', 'Tap “I\'m awake” when you get up', `data-act="noop"`);
  if (day.quick) {
    const b = bmDay(day);
    items.push({ m: -1, t: '', kind: 'bm', title: `${b.n} ${plural(b.n, 'bathroom trip', 'bathroom trips')} in all`, sub: esc([b.night ? `${b.night} at night` : '', QBLOOD_SAY[b.pts], b.urg ? URGENCY[b.urg].toLowerCase() : ''].filter(Boolean).join(' · ')), attrs: `data-act="quick" data-kind="log" data-date="${date}"`, rm: `data-act="rmQuick" data-date="${date}" aria-label="Delete this day's quick symptom log" title="Delete"` });
  }
  for (const b of day.bm || []) {
    const bits = [];
    if (b.blood) bits.push(`<span class="bl">Blood: ${BLOOD[b.blood].toLowerCase()}${b.bloodAmt ? ` (${AMOUNT[b.bloodAmt].toLowerCase()})` : ''}</span>`);
    if (b.mucus) bits.push(`mucus: ${MUCUS[mucusLevel(b)].toLowerCase()}`);
    if (b.watery != null) bits.push(WATERY[b.watery].toLowerCase());
    if (b.urgency) bits.push(esc(URGENCY[b.urgency].toLowerCase()));
    if (b.pain) bits.push(`pain ${b.pain}/10`);
    if (b.gas) bits.push('passed gas too');
    if (b.night) bits.push('at night');
    if (b.note) bits.push(esc(b.note));
    if (b.tap) bits.push('tap to add details');
    push(b.t, 'bm', `Bathroom${b.bristol ? ` · type ${b.bristol}` : ''}`, bits.join(' · '), `data-act="edit" data-kind="bm" data-id="${b.id}"`, rmBtn('bm', b.id, 'bathroom trip'));
  }
  for (const x of day.meals || []) {
    // Ratings as four small bars; the words are kept for screen readers and the tooltip.
    const rated = MACROS.filter(([k]) => typeof x[k] === 'number');
    const words = rated.map(([k, label]) => `${label}: ${macroWord(k, x[k]).toLowerCase()}`).join(', ');
    const bars = rated.length ? `<span class="tl-mac" role="img" aria-label="${esc(words)}" title="${esc(words)}" >${rated.map(([k, label, c]) => `<span class="${c}"><b>${label}</b><i><i style="width:${x[k] * 10}%"></i></i></span>`).join('')}</span>` : '';
    const rest = esc([(x.tags || []).map(tagLabel).join(', '), x.portion && x.portion !== 'Normal' ? x.portion.toLowerCase() + ' portion' : '', x.note].filter(Boolean).join(' · '));
    push(x.t, 'meal', `${esc(x.type || 'Meal')} · ${esc(x.desc)}`, bars + rest, x.quick ? `data-act="quick" data-kind="food" data-date="${date}"` : `data-act="edit" data-kind="meal" data-id="${x.id}"`, rmBtn('meals', x.id, 'meal'));
  }
  for (const x of day.exercise || []) push(x.t, 'ex', `${esc(x.type)} · ${x.mins || 0} min`, esc([x.intensity, x.steps ? `${fmtNum(x.steps)} steps` : '', x.symptoms && x.symptoms !== 'None' ? x.symptoms.toLowerCase() : ''].filter(Boolean).join(' · ')), `data-act="edit" data-kind="ex" data-id="${x.id}"`, rmBtn('exercise', x.id, 'exercise'));
  for (const x of day.naps || []) push(x.t, 'nap', `Nap · ${x.mins} min`, esc(x.note || ''), `data-act="edit" data-kind="nap" data-id="${x.id}"`, rmBtn('naps', x.id, 'nap'));
  for (const ci of day.checkins || []) {
    push(ci.quick ? null : ci.t || '21:00', 'checkin', ci.quick ? 'How the day was' : 'Check-in', esc([WELLBEING[ci.wellbeing ?? 0], `pain ${ci.pain ?? 0}/10`, ci.quick ? '' : `fatigue ${ci.fatigue ?? 0}/10`, ci.bloating ? `${SEVERITY[ci.bloating].toLowerCase()} bloating` : '', ci.nausea ? `${SEVERITY[ci.nausea].toLowerCase()} nausea` : '', (ci.extra || []).map(extraLabel).join(', ').toLowerCase(), ci.tenesmus ? 'felt the need, nothing came' : ''].filter(Boolean).join(' · ')), ci.quick ? `data-act="quick" data-kind="log" data-date="${date}"` : `data-act="edit" data-kind="checkin" data-id="${ci.id}"`, ci.quick && day.quick ? '' : rmBtn('checkins', ci.id, 'check-in'));
  }
  for (const u of day.urges || []) {
    push(u.t, 'bm', 'Urge · nothing came', esc([u.urgency ? URGENCY[u.urgency].toLowerCase() : '', u.pain ? `pain ${u.pain}/10` : '', u.night ? 'at night' : '', u.note].filter(Boolean).join(' · ')), `data-act="edit" data-kind="urge" data-id="${u.id}"`, rmBtn('urges', u.id, 'urge'));
  }
  for (const g of day.gas || []) {
    push(g.t, 'bm', 'Gas', esc([g.urgency ? URGENCY[g.urgency].toLowerCase() : '', g.pain ? `pain ${g.pain}/10` : '', g.night ? 'at night' : '', g.note].filter(Boolean).join(' · ')), `data-act="edit" data-kind="gas" data-id="${g.id}"`, rmBtn('gas', g.id, 'gas entry'));
  }
  for (const n of day.notes || []) push(n.t, 'note', 'Note', esc(n.text), 'data-act="noop"', rmBtn('notes', n.id, 'note'));
  if (day.flagged) items.push({ m: -2, t: '', kind: 'flag', title: 'Flagged for your doctor', sub: '', attrs: 'data-act="noop"', rm: `data-act="unflag" data-date="${date}" aria-label="Remove the flag" title="Remove the flag"` });
  const pd = day.period;
  if (pd && (pd.flow || (pd.symptoms || []).length)) items.push({ m: -1, t: '', kind: 'period', title: pd.flow ? `Period · ${FLOW[pd.flow].toLowerCase()}` : 'Period symptoms', sub: esc((pd.symptoms || []).join(', ')), attrs: 'data-act="edit" data-kind="period" data-id="p"', rm: 'data-act="rmPeriod" aria-label="Delete this period entry" title="Delete"' });
  const nd = (day.drinks || []).length, nc = (day.cigs || []).length;
  if (nd) items.push({ m: -1, t: '', kind: 'drinks', title: `Alcohol · ${nd} ${plural(nd, 'drink', 'drinks')}`, sub: (day.drinks || []).map(fmtTime).join(', '), attrs: 'data-act="noop"' });
  if (nc) items.push({ m: -1, t: '', kind: 'cigs', title: `Smoking · ${nc} ${plural(nc, 'cigarette', 'cigarettes')}`, sub: '', attrs: 'data-act="noop"' });
  const groups = {};
  for (const x of day.doses || []) { const k = x.t + '|' + x.status; (groups[k] = groups[k] || []).push(x); }
  for (const [k, list] of Object.entries(groups)) {
    const [t, status] = k.split('|');
    const names = list.map(x => { const m = D().meds[x.medId]; return (m ? m.name : x.name) + (x.amount != null && x.unit !== 'other' ? ` ${fmtNum(x.amount)} ${x.unit || ''}` : ''); });
    const title = status === 'taken' ? (list.length > 1 ? `Took ${list.length} medicines` : 'Took medicine') : `Skipped ${list.length > 1 ? list.length + ' medicines' : 'a dose'}`;
    push(t, 'dose', title, esc(names.join(' · ')), `data-act="doseGroup" data-ids="${list.map(x => x.id).join(',')}"`);
  }
  if (!items.length) return '<p class="empty">Nothing logged for this day yet. Use the buttons to add entries as you go.</p>';
  items.sort((a, b) => a.m - b.m);
  // Opened from a tile: show only that kind.
  if (S.tlKind) {
    const only = items.filter(i => i.kind === S.tlKind || (S.tlKind === 'sleep' && i.kind === 'nap'));
    if (!only.length) return '<p class="empty">Nothing of this kind logged for this day.</p>';
    items.splice(0, items.length, ...only);
  }
  const TL_ICON = { drinks: 'drink', cigs: 'smoke' };
  return `<ul class="tl">${items.map(i => `<li><button class="tl-item k-${i.kind}" ${i.attrs}><time>${i.t ? fmtTime(i.t) : 'All day'}</time><span class="tl-ic">${icon(TL_ICON[i.kind] || i.kind)}</span><span class="tl-main"><strong>${i.title}</strong>${i.sub ? `<span class="tl-sub">${i.sub}</span>` : ''}</span></button>${i.rm ? `<button class="icon-btn small tl-rm" ${i.rm}>${icon('x')}</button>` : ''}</li>`).join('')}</ul>`;
}

/* ---------- home: the month, and quick logs ---------- */
// A day's bathroom figures, from detailed trips, the quick daily answer, or both. The quick count is the day's total.
function bmDay(day) {
  const bm = (day && day.bm) || [], q = day && day.quick;
  const night = bm.filter(b => b.night).length, urg = bm.reduce((m, b) => Math.max(m, b.urgency || 0), 0), worst = bm.reduce((m, b) => Math.max(m, b.blood || 0), 0);
  const vis = bm.filter(b => (b.blood || 0) >= 2).length, pts = vis && vis / bm.length > 0.5 ? 3 : vis ? 2 : worst ? 1 : 0, blood = bm.filter(b => b.blood).length;
  const loose = bm.filter(b => (b.bristol || 0) >= 6).length;
  if (!q) return { n: bm.length, night, urg, worst, pts, blood, loose, logged: bm.length > 0, quick: false };
  return { n: Math.max(q.trips || 0, bm.filter(b => !b.tap).length), night: Math.max(q.night || 0, night), urg: Math.max(q.urg || 0, urg), worst: Math.max(worst, Math.min(q.blood || 0, 2)), pts: q.blood || pts, blood: q.blood || blood ? Math.max(1, blood) : 0, loose: Math.max(q.loose || 0, loose), logged: true, quick: true };
}
const QBLOOD = ['None', 'Only streaks', 'Visible on some trips', 'Visible on most trips'];
const QBLOOD_SAY = ['no blood', 'streaks of blood', 'some blood', 'blood on most trips'];
const QUAL = ['Badly', 'Poorly', 'OK', 'Well', 'Great'];
const MEAL_ROWS = [['Breakfast', 'Breakfast'], ['Lunch', 'Lunch'], ['Dinner', 'Dinner'], ['Snack', 'Snacks and drinks']];
const mealRow = x => (x.type === 'Drink' || !MEAL_ROWS.some(r => r[0] === x.type) ? 'Snack' : x.type);
function daySay(day) {
  const b = bmDay(day), ci = dayCheckin(day), out = [];
  if (b.logged) out.push(`${b.n} ${plural(b.n, 'trip', 'trips')}`, b.n ? QBLOOD_SAY[b.pts] : '');
  if (ci && ci.wellbeing != null) out.push(`felt ${WELLBEING[ci.wellbeing].toLowerCase()}`);
  return out.filter(Boolean).join(', ');
}
function weekLead() {
  const avg = (from, to) => { const v = []; for (let i = from; i <= to; i++) { const s = dayScore(D().days[addDays(today(), -i)]); if (s) v.push(s.score); } return v; };
  const x = avg(0, 6), y = avg(7, 13), a = mean(x), b = mean(y), f = v => fmtNum(round1(v));
  if (!x.length) return 'Log today to start filling in your month.';
  if (x.length < 3 || y.length < 3) return `Your average score this week is ${f(a)}. Log a few more days to compare weeks.`;
  return round1(a - b) <= -1 ? `<b>A calmer week.</b> Your average score is ${f(a)}, down from ${f(b)} the week before.` : round1(a - b) >= 1 ? `<b>A harder week.</b> Your average score is ${f(a)}, up from ${f(b)} the week before.` : `<b>A steady week.</b> Your average score is ${f(a)}, close to last week's ${f(b)}.`;
}
// Today as a line from midnight to midnight, with a dot for everything that has a real time, in that thing's colour.
// Sleep is a stretch of the line. Quick food logs and doses filled in later have no real time, so they're left out.
function todayLine() {
  const day = getDay(today()), nowM = toMin(nowHM()), X = m => (6 + (m / 1440) * 368).toFixed(1), at = (kind, list) => list.map(t => ({ kind, m: toMin(t), t })).filter(x => x.m != null && x.m <= nowM);
  const trips = at('trip', (day.bm || []).map(b => b.t)), dots = [...trips, ...at('water', day.waterT || []), ...at('meal', (day.meals || []).map(x => x.t)), ...at('med', (day.doses || []).filter(x => x.status === 'taken' && !x.approx).map(x => x.t))];
  if (!dots.length) return '';
  const sl = day.sleep, up = sl ? toMin(sl.up || sl.wake) : null, bed = sl ? toMin(sl.inBed) : null, from = bed != null && bed < up ? bed : 0;
  const names = { trip: 'Trips', water: 'Water', meal: 'Food', med: 'Medicine' }, say = Object.keys(names).map(k => { const l = dots.filter(d => d.kind === k).sort((a, b) => a.m - b.m); return l.length ? `${names[k]} at ${l.map(d => fmtTime(d.t)).join(', ')}` : ''; }).filter(Boolean).join('. ');
  // Trips always sit on the line at their exact time. Anything else that would land on another dot moves up a row,
  // and several of the same kind together (a morning's tablets) share one dot.
  const placed = trips.map(d => ({ ...d, x: +X(d.m), row: 0 }));
  dots.filter(d => d.kind !== 'trip').sort((a, b) => a.m - b.m).forEach(d => {
    const x = +X(d.m), near = placed.filter(p => Math.abs(p.x - x) < (p.kind === 'trip' ? 12 : 10));
    if (near.some(p => p.kind === d.kind)) return;
    let row = 0; while (row < 3 && near.some(p => p.row === row)) row++;
    placed.push({ ...d, x, row });
  });
  const rows = Math.max(...placed.map(p => p.row)), up0 = rows ? 1 + rows * 11 : 0, Y = 9 + up0, last = trips.map(x => x.m).sort((a, b) => b - a)[0];
  return `<button type="button" class="q-line" data-act="fullDay" aria-label="Today so far. ${esc(say)}. Open all details"><span class="q-line-cap"><b>Today</b>${last != null ? `<span>last trip ${fmtTime(fromMin(last))}</span>` : ''}</span><svg viewBox="0 0 380 ${Y + 29}" aria-hidden="true"><line class="rest" x1="6" x2="374" y1="${Y}" y2="${Y}"/><line class="past" x1="6" x2="${X(nowM)}" y1="${Y}" y2="${Y}"/>${up != null && up <= nowM && up > from ? `<line class="d-sleep" x1="${X(from)}" x2="${X(up)}" y1="${Y}" y2="${Y}"/>` : ''}${placed.map(d => `<circle class="d-${d.kind}" cx="${d.x}" cy="${d.row ? Y - 1 - d.row * 11 : Y}" r="${d.kind === 'trip' ? 7 : 5}"/>`).join('')}<circle class="now" cx="${X(nowM)}" cy="${Y}" r="3.5"/>${[[0, 'start'], [360, 'middle'], [720, 'middle'], [1080, 'middle']].map(([m, a]) => `<text x="${m ? X(m) : 2}" y="${Y + 25}" text-anchor="${a}">${esc(HOUR_FMT.format(new Date(2000, 0, 1, m / 60)))}</text>`).join('')}</svg></button>`;
}
const HOUR_FMT = new Intl.DateTimeFormat(undefined, { hour: 'numeric' });
const onlyTaps = day => !!day && !day.quick && !(day.checkins || []).length && (day.bm || []).length > 0 && day.bm.every(b => b.tap);
function viewHome() {
  const [y, mo] = S.histMonth.split('-').map(Number), first = new Date(y, mo - 1, 1), t = today(), atCurrent = S.histMonth >= t.slice(0, 7);
  const cells = Array.from({ length: (first.getDay() + 6) % 7 }, () => '<span></span>');
  for (let n = 1, c = new Date(y, mo, 0).getDate(); n <= c; n++) {
    const date = `${S.histMonth}-${pad(n)}`, day = D().days[date], sc = dayScore(day), b = sc && band(sc.score);
    const cls = `${date === t ? ' now' : ''}${date === S.date && date !== t ? ' sel' : ''}${S.fresh === date ? ' fill' : ''}`;
    cells.push(date > t ? `<span class="q-day ahead"><small>${n}</small></span>`
      : `<button type="button" class="q-day ${sc ? 'q-l' + b.i : 'none'}${cls}" data-act="pickDay" data-date="${date}" aria-pressed="${date === S.date}" aria-label="${esc(fmtDay(date))}: ${sc ? `score ${sc.score}, ${b.label}` : 'symptoms not logged'}${day && day.flagged ? ', flagged for your doctor' : ''}"><small>${n}</small>${sc ? `<span>${sc.score}</span>` : ''}${day && day.flagged ? `<em>${icon('flag')}</em>` : ''}</button>`);
  }
  S.fresh = null;
  const date = S.date, isToday = date === t, day = getDay(date), sc = dayScore(day), sl = day.sleep && rel(day.sleep.inBed) != null ? day.sleep : null, nMeals = (day.meals || []).length;
  const tile = (k, cls, label, sub) => `<button type="button" class="q-tile ${cls}" data-act="quick" data-kind="${k}" data-date="${date}"><i>${icon({ sleep: 'sleep', food: 'meal', meds: 'dose' }[k])}</i>${label}<small>${sub}</small></button>`, taps = isToday && atCurrent;
  // One tap adds a trip or a glass right now, so these two are for today only.
  const tap = (act, cls, ic, label, sub, say) => `<button type="button" class="q-tile ${cls}" data-act="${act}" aria-label="${say}. ${sub}"><i>${icon(ic)}<em>${icon('plus')}</em></i>${label}<small>${sub}</small></button>`;
  const inBed = sl ? (rel(sl.up || sl.wake) - rel(sl.inBed) + 1440) % 1440 : 0;
  return `<div class="q-home">
    <div class="q-head"><h1>${MONTH_FMT.format(first)}</h1><div><button type="button" class="icon-btn" data-act="month" data-d="-1" aria-label="Previous month">${icon('left')}</button><button type="button" class="icon-btn" data-act="month" data-d="1" aria-label="Next month" ${atCurrent ? 'disabled' : ''}>${icon('right')}</button></div></div>
    <p class="q-say">${weekLead()}</p>
    <div class="q-cal">${WEEKDAYS.map(w => `<span class="q-wd" aria-hidden="true">${String(w).slice(0, 1)}</span>`).join('')}${cells.join('')}</div>
    <div class="q-key">${['Low', 'Mild', 'Moderate', 'High'].map((l, i) => `<span class="q-l${i}"><i></i>${l}</span>`).join('')}<button type="button" class="q-more" data-act="fullDay" aria-label="All details for ${isToday ? 'today' : fmtDay(date)}">All details</button></div>
    <div class="q-panel">
      ${isToday ? '' : `<div class="q-which"><span>${fmtDay(date)}</span><button type="button" data-act="backToday">Back to today</button></div>`}
      ${taps ? todayLine() : ''}
      <button type="button" class="q-cta" data-act="quick" data-kind="log" data-date="${date}"><span>${sc ? `${isToday ? 'Today: ' : ''}${sc.score}, ${band(sc.score).label.toLowerCase()}<small>${esc(daySay(day))}</small>` : `Log ${isToday ? 'today' : 'this day'}<small>${onlyTaps(day) ? `${bmDay(day).n} ${plural(bmDay(day).n, 'trip', 'trips')} so far. Add how you felt.` : 'About a minute'}</small>`}</span>${icon('go')}</button>
      <div class="q-tiles ${taps ? 'five' : ''}">
        ${tile('sleep', 'd-sleep', 'Sleep', sl ? fmtDur(inBed) : isToday ? 'Add' : 'Not logged')}
        ${tile('food', 'd-meal', 'Food', nMeals ? `${nMeals} ${plural(nMeals, 'item', 'items')}` : (day.skipped || []).length ? 'Logged' : isToday ? 'Add' : 'Not logged')}
        ${tile('meds', 'd-med', 'Medicine', medsLine(date))}
        ${taps ? tap('tapTrip', 'd-trip', 'bm', 'Trip', `${bmDay(day).n} today`, 'Log a bathroom trip now') + tap('tapWater', 'd-water', 'water', 'Water', `${day.water || 0} of ${D().settings.waterGoal || 8}`, 'Add a glass of water') : ''}
      </div>
    </div></div>`;
}
// Sleep times as minutes after 8 PM, so one night is one straight line.
const rel = hm => { const m = toMin(hm); return m == null ? null : (m - 1200 + 1440) % 1440; }, unrel = m => fromMin(m + 1200);
const NIGHT_SPAN = 1080;

// ---------- medicines on one screen ----------
const medSlots = date => Object.values(D().meds).flatMap(m => slotsFor(m, date).map(s => ({ m, time: s.time, k: `${m.id}|${s.time}` }))).sort((a, b) => (a.time + a.m.name > b.time + b.m.name ? 1 : -1));
const slotDue = (x, date) => date < today() || toMin(x.time) <= toMin(nowHM()) + 30;
function medLog(date) { const o = {}; for (const x of getDay(date).doses || []) if (x.slot) o[`${x.medId}|${x.slot}`] = x.status; return o; }
const medsPending = (date, log = medLog(date)) => medSlots(date).filter(x => slotDue(x, date) && !log[x.k]);
function medsLine(date) {
  if (!Object.keys(D().meds).length) return 'Add yours';
  const all = medSlots(date), log = medLog(date), p = medsPending(date, log).length, next = all.find(x => !log[x.k]), n = all.filter(x => log[x.k] === 'taken').length;
  return !all.length ? 'None due' : n === all.length ? 'All taken' : p ? `${p} to log` : date === today() && next ? `At ${fmtTime(next.time)}` : `${n} of ${all.length} taken`;
}
// The real time is kept only if the dose is logged around when it was due. Otherwise the planned time is saved and
// marked approximate, so Trends doesn't read anything into it.
function quickDose(date, m, slot, status) {
  const a = doseAmount(m, date), near = date === today() && (!slot || Math.abs(toMin(slot) - toMin(nowHM())) <= 90);
  const x = { id: uid(), medId: m.id, name: m.name, slot: slot || null, status, t: near ? nowHM() : slot || '12:00', amount: a.amount, unit: m.unit, qty: status === 'taken' ? a.qty ?? 1 : 0, reason: '', note: '' };
  if (!near) x.approx = true;
  return x;
}

// ---------- food suggestions learned from the log ----------
// Two shares are added: how much of the last 8 weeks an item makes up, and how much of the same weekday it makes up
// (which counts more, once it has happened twice). Each week that passes halves an entry's weight, so old habits fade.
// The top 3 are offered, plus the last different thing eaten.
function suggestFoods(row, date) {
  const all = {}, same = {}, times = {}, name = {}, wd = parseYmd(date).getDay(), sum = o => Object.values(o).reduce((a, b) => a + b, 0) || 1;
  let latest = null;
  for (let n = 1; n <= 56; n++) {
    const k = addDays(date, -n);
    for (const x of (D().days[k] || {}).meals || []) {
      const key = mealKey(x.desc);
      if (!key || mealRow(x) !== row) continue;
      if (!latest) latest = key;
      if (!name[key]) name[key] = x.desc.trim();
      const w = Math.pow(0.5, n / 7);
      all[key] = (all[key] || 0) + w;
      if (parseYmd(k).getDay() === wd) { same[key] = (same[key] || 0) + w; times[key] = (times[key] || 0) + 1; }
    }
  }
  const ta = sum(all), ts = sum(same), pts = k => all[k] / ta + 1.5 * ((same[k] || 0) / ts) * Math.min(1, (times[k] || 0) / 2);
  const top = Object.keys(all).sort((a, b) => pts(b) - pts(a)), list = top.slice(0, 3);
  if (latest && !list.includes(latest)) list.push(latest); else if (top[3]) list.push(top[3]);
  const out = list.map(k => name[k]);
  for (const f of D().settings.favorites || []) if (out.length < 4 && f.desc && mealRow(f) === row && !out.some(x => mealKey(x) === mealKey(f.desc))) out.push(f.desc);
  return out;
}
const foodTagsOf = desc => { const past = lastRatedMeal(desc), m = matchFoods(desc); return [...new Set([...((past && past.tags) || []), ...((m && m.tags) || [])])]; };
const COMMON_TAGS = ['Dairy', 'Gluten', 'Spicy', 'Fried or fatty', 'Raw veg', 'High-fiber', 'Caffeine', 'Alcohol', 'Sugary'];

// ---------- the quick screens ----------
// S.q holds the open screen: { kind, date, step, v (answers), chain, ... }. Unsaved answers are kept in S.qDraft, so
// closing by mistake loses nothing.
S.qDraft = {};
function openQuick(kind, date, chain = false) {
  if (kind === 'meds' && !Object.keys(D().meds).length) return A.addMed();
  const day = getDay(date), key = `${kind}|${date}`, prev = S.qDraft[key];
  const q = { kind, date, step: 0, chain, from: (S.q && S.q.from) || kind, own: null };
  if (kind === 'log') {
    const b = bmDay(day), ci = dayCheckin(day), taps = !day.quick && !ci && (day.bm || []).some(x => x.tap), done = !taps && (b.logged || !!ci), wakes = (day.sleep && day.sleep.wakes) || 0;
    q.askMeds = medsPending(date).length > 0;
    q.v = done ? { trips: b.n, night: b.night, loose: b.loose, blood: b.logged ? b.pts : null, urg: b.logged ? b.urg : null, feel: ci ? ci.wellbeing : null, pain: ci && ci.pain != null ? Math.round(ci.pain) : 0, extra: ci ? [...(ci.extra || [])] : [] }
      : { trips: Math.max(b.n, wakes), night: Math.max(b.night, wakes), loose: taps ? b.loose : 0, blood: (taps && b.pts) || null, urg: (taps && b.urg) || null, feel: null, pain: 0, extra: [] };
    q.wakes = done || taps ? 0 : wakes; q.taps = taps ? b.n : 0; q.isNew = !done;
  } else if (kind === 'food') {
    q.sug = Object.fromEntries(MEAL_ROWS.map(([r]) => [r, suggestFoods(r, date)]));
    q.v = { sel: Object.fromEntries(MEAL_ROWS.map(([r]) => [r, (day.meals || []).filter(x => mealRow(x) === r).map(x => x.desc)])), skipped: [...(day.skipped || [])], tags: day.foodTags ? [...day.foodTags] : null, water: day.water || 0 };
  } else if (kind === 'sleep') {
    const cur = day.sleep, last = cur || lastSleep(date), pend = D().settings.sleepPending;
    let bed = last ? rel(last.inBed) : 180, up = last ? rel(last.up || last.wake) : 660;
    if (!cur && pend && pend.date === date) { bed = rel(pend.inBed); up = rel(nowHM()); }
    if (bed == null || up == null || up > NIGHT_SPAN || up - bed < 60) { if (cur) { if (S.q) closeQuick(); return sheetSleep(date); } bed = 180; up = 660; }
    q.v = { bed, up, q: cur ? cur.quality : null, wakes: Math.max((cur && cur.wakes) || 0, bmDay(day).night) };
  } else if (kind === 'meds') {
    const prn = {};
    for (const m of Object.values(D().meds)) if (m.schedule && m.schedule.type === 'prn' && medActiveOn(m, date)) prn[m.id] = (day.doses || []).filter(x => x.medId === m.id && !x.slot && x.status === 'taken').length;
    q.v = { log: medLog(date), prn };
  }
  if (prev) q.v = prev;
  S.q = q;
  $('.app').inert = true; document.body.classList.add('sheet-open', 'quick-open');
  $('#quick').hidden = false;
  drawQuick(true); syncHistory();
}
function closeQuick() {
  const q = S.q; if (!q) return;
  if (q.v && q.touched) S.qDraft[`${q.kind}|${q.date}`] = q.v;
  S.q = null;
  $('#quick').hidden = true; $('#quick').innerHTML = '';
  $('.app').inert = false; document.body.classList.remove('sheet-open', 'quick-open');
  render();
  const b = document.querySelector(`#main [data-act="quick"][data-kind="${q.from}"]`);
  if (b) b.focus({ preventScroll: true });
}
const quickSteps = q => (q.kind === 'log' ? ['trips'].concat(q.v.trips ? ['blood', 'urg'] : [], ['feel', 'pain'], q.askMeds ? ['meds'] : [], ['extra']) : q.kind === 'food' ? ['meals', 'tags'] : [q.kind]);
function quickStep(n) {
  const q = S.q, max = quickSteps(q).length - 1;
  if (n > max) return saveQuick();
  if (n < 0) return closeQuick();
  q.step = n; drawQuick(true); syncHistory();
}
const qb = (act, v, cls, html, attrs = '') => `<button type="button" class="${cls}" data-act="q" data-q="${act}" data-v="${esc(v)}" ${attrs}>${html}</button>`;
const qNext = label => qb('next', '', 'q-next', label);
function qCount(act, n, label, max = 99) {
  return `${qb(act, -1, 'q-round', icon('minus'), `aria-label="${label}: one fewer" ${n ? '' : 'disabled'}`)}<b aria-live="polite">${n}</b>${qb(act, 1, 'q-round', icon('plus'), `aria-label="${label}: one more" ${n < max ? '' : 'disabled'}`)}`;
}
const qBig = (act, n, label, sub = '') => `<div class="q-count">${qb(act, -1, 'q-step', icon('minus'), `aria-label="${label}: one fewer" ${n ? '' : 'disabled'}`)}<div><output aria-live="polite">${n}</output>${sub ? `<p class="q-sub">${sub}</p>` : ''}</div>${qb(act, 1, 'q-step', icon('plus'), `aria-label="${label}: one more"`)}</div>`;
const qOpts = (act, list, cur) => `<div class="q-opts">${list.map((l, i) => qb(act, i, `q-opt q-l${Math.min(i, 3)}`, `<i></i>${l}`, `aria-pressed="${cur === i}"`)).join('')}</div>`;
const qRow = (label, inner) => `<div class="q-row"><span>${label}</span><div>${inner}</div></div>`;
function drawQuick(head) {
  const q = S.q, box = $('#quick'), v = q.v, steps = q.kind === 'done' ? [] : quickSteps(q), k = steps[q.step], isToday = q.date === today();
  const y = box.scrollTop;
  if (q.kind === 'done') return drawDone();
  const h = (t, sub = '') => `<h2 tabindex="-1" id="q-title">${t}</h2>${sub ? `<p class="q-sub">${sub}</p>` : ''}`;
  const body = {
    trips: () => {
      const p = D().days[addDays(q.date, -1)], had = q.isNew && !q.taps && !q.touched && (bmDay(p).logged || dayCheckin(p));
      return `${h(`How many bathroom trips ${isToday ? 'today' : 'that day'}?`, q.taps ? `You logged ${q.taps} so far. Change it if you missed any.` : q.wakes ? `${q.wakes} from last night ${q.wakes === 1 ? 'is' : 'are'} already counted.` : 'Count bowel movements only.')}
        ${qBig('trip', v.trips, 'Bathroom trips')}<div class="q-rows">${qRow('How many woke you at night?', qCount('night', v.night, 'At night', v.trips))}${scoreKind() === 'hbi' ? qRow('How many were loose or watery?', qCount('loose', v.loose, 'Loose or watery', v.trips)) : ''}</div>
        <div class="q-foot">${qNext('Next')}${had ? qb('same', '', 'q-plain', 'Same as the day before') : ''}</div>`;
    },
    blood: () => h('Any blood?') + qOpts('blood', QBLOOD, v.blood),
    urg: () => h('How urgent was the worst one?') + qOpts('urg', ['I could wait', 'I had to hurry', 'I had to go right away', 'I had an accident'], v.urg),
    feel: () => h('How did you feel overall?') + qOpts('feel', WELLBEING, v.feel),
    pain: () => `${h('How bad was belly pain?')}<div class="q-pain"><output id="q-pv">${v.pain}</output><input type="range" id="q-pain" min="0" max="10" step="1" value="${v.pain}" aria-label="Belly pain from 0 to 10"><div><span>0, none</span><span>10, worst</span></div></div><div class="q-foot">${qNext('Next')}</div>`,
    meds: () => {
      if (q.kind === 'meds') return medsScreen(h);
      const p = medsPending(q.date), later = isToday && medSlots(q.date).some(x => !slotDue(x, q.date));
      return `${h(`Did you take your medicines${later ? ' so far' : ''}?`, `Not logged yet: ${p.map(x => `${esc(x.m.name)} (${fmtTime(x.time)})`).join(', ')}.`)}<div class="q-opts">${qb('allmed', 1, 'q-opt', p.length === 1 ? 'Yes, I took it' : `Yes, all ${p.length}`, `aria-pressed="${v.missed === false}"`)}${qb('allmed', 0, 'q-opt', 'Not all of them', `aria-pressed="${v.missed === true}"`)}</div>`;
    },
    extra: () => {
      const cd = scoreKind() === 'hbi', ids = ['joints', 'eyes', 'lumps', 'sores', 'mouth'].concat(cd ? ['fissure', 'fistula', 'abscess'] : [], ['appetite', 'reflux', 'fever', 'headache'], D().settings.customSymptoms || []);
      return `${h('Anything else?', 'Skip this if there\'s nothing to add.')}<div class="q-chips q-mid">${[...new Set(ids.concat(v.extra))].map(id => qb('extra', id, 'q-chip', esc(extraLabel(id)), `aria-pressed="${v.extra.includes(id)}"`)).join('')}</div><div class="q-foot">${qNext('Finish')}</div>`;
    },
    meals: () => {
      const day = parseYmd(q.date).toLocaleDateString(undefined, { weekday: 'long' }), any = MEAL_ROWS.some(([r]) => v.sel[r].length) || v.skipped.length, p = (D().days[addDays(q.date, -1)] || {}).meals || [];
      const learned = MEAL_ROWS.some(([r]) => q.sug[r].length);
      return `${h(`What did you eat${isToday ? ' today' : ''}?`, learned ? `What you usually have on a ${day} comes first.` : 'Add what you ate. It\'s offered here next time.')}
        ${MEAL_ROWS.map(([r, label]) => {
          const got = v.sel[r], keys = got.map(mealKey), off = v.skipped.includes(r), list = q.sug[r].concat(got.filter(x => !q.sug[r].some(s => mealKey(s) === mealKey(x))));
          return `<div class="q-meal ${off ? 'off' : ''}"><h3>${label}</h3><div class="q-chips">${list.map(x => qb('food', `${r}|${x}`, 'q-chip', esc(x), `aria-pressed="${keys.includes(mealKey(x))}"`)).join('')}${qb('own', r, 'q-chip add', list.length ? 'Something else' : 'Add', `aria-expanded="${q.own === r}"`)}${r === 'Snack' ? '' : qb('skip', r, 'q-chip skip', `${icon('x')}Skipped`, `aria-pressed="${off}"`)}</div>${q.own === r ? `<form class="q-own" id="q-own-form" data-row="${r}"><input type="text" id="q-own" maxlength="80" placeholder="Type what you had" aria-label="${label}: something else" autocomplete="off"><button type="submit">Add</button></form>` : ''}</div>`;
        }).join('')}
        <div class="q-foot">${qNext('Next')}${p.length && !any ? qb('foodsame', '', 'q-plain', 'Same as the day before') : ''}</div>`;
    },
    tags: () => `${h('Did your food include any of these?', 'Filled in from your meals. Tap to correct it.')}<div class="q-chips q-tags">${[...new Set(COMMON_TAGS.concat(v.tags, D().settings.customTags || []))].map(t => qb('tag', t, 'q-chip', esc(tagLabel(t)), `aria-pressed="${v.tags.includes(t)}"`)).join('')}</div>
      ${qBig('water', v.water, 'Glasses of water', 'glasses of water')}<div class="q-foot">${qNext('Save food')}</div>`,
    sleep: () => {
      const t = (n, l) => `<div><p>${l}</p><span>${qb('time', `${n}|-15`, 'q-round', icon('minus'), `aria-label="${l}: 15 minutes earlier"`)}<b id="q-v-${n}"></b>${qb('time', `${n}|15`, 'q-round', icon('plus'), `aria-label="${l}: 15 minutes later"`)}</span></div>`;
      return `${h(`How was ${isToday ? 'last night' : 'that night'}?`, getDay(q.date).sleep ? '' : 'Drag the ends of the bar to change the times.')}<div class="q-total" id="q-tot"></div>
        <div class="q-track"><div class="q-seg" id="q-seg"></div><input type="range" id="q-bed" min="0" max="${NIGHT_SPAN}" step="5" aria-label="Went to bed"><input type="range" id="q-up" min="0" max="${NIGHT_SPAN}" step="5" aria-label="Got up"></div>
        <div class="q-times">${t('bed', 'Went to bed')}${t('up', 'Got up')}</div>
        <div class="q-set"><p>How did you sleep?</p><div class="q-chips">${QUAL.map((x, i) => qb('qual', i + 1, 'q-chip', x, `aria-pressed="${v.q === i + 1}"`)).join('')}</div></div>
        <div class="q-rows">${qRow('Woke up for the bathroom', qCount('wake', v.wakes, 'Woke for the bathroom', 15))}</div>
        <div class="q-foot">${qNext('Save sleep')}</div>`;
    },
  }[k]();
  const top = q.kind === 'log'
    ? `<div class="q-bar" role="img" aria-label="Question ${q.step + 1} of ${steps.length}"><i style="width:${((q.step + 1) / steps.length) * 100}%"></i></div>`
    : `<span class="q-date">${isToday ? 'Today' : fmtDay(q.date)}</span>`;
  box.className = `quick-screen ${{ food: 'k-meal', sleep: 'k-sleep', meds: 'k-dose' }[q.kind] || ''}`;
  box.innerHTML = `<div class="q-in"><div class="q-top">${q.step ? qb('back', '', 'q-round', icon('left'), 'aria-label="Back"') : ''}${top}${qb('close', '', 'q-round', icon('x'), 'aria-label="Close"')}</div><div class="q-body ${head ? 'go' : ''}">${body}</div></div>`;
  if (k === 'sleep') paintSleep();
  if (head) { box.scrollTop = 0; $('#q-title').focus({ preventScroll: true }); } else box.scrollTop = y;
}
function medsScreen(h) {
  const q = S.q, v = q.v, all = medSlots(q.date), p = medsPending(q.date, v.log), isToday = q.date === today(), times = [...new Set(all.map(x => x.time))];
  const prn = Object.keys(v.prn).map(id => D().meds[id]).filter(Boolean);
  return `${h('Your medicines', all.length ? 'Tap what you took. Tap again to undo.' : 'Nothing is scheduled for this day.')}
    ${p.length > 1 ? qb('takeall', '', 'q-allof', `I took all ${p.length}${isToday && all.some(x => !slotDue(x, q.date)) ? ' due so far' : ''}`) : ''}
    ${times.map(t => `<p class="q-slot">${fmtTime(t)}${isToday && !slotDue({ time: t }, q.date) ? ' <span>later today</span>' : ''}</p>${all.filter(x => x.time === t).map(x => {
      const st = v.log[x.k], sub = [doseText(x.m, q.date), FOOD[x.m.food], x.m.instructions].filter(Boolean).join(' · ');
      return `<div class="q-pill">${qb('dose', x.k, `q-dose ${st === 'skipped' ? 'gone' : ''}`, `<i>${icon('ok')}</i><span>${esc(x.m.name)}<small>${esc(sub)}</small></span>`, `aria-pressed="${st === 'taken'}"`)}${qb('skipdose', x.k, 'q-skip', st === 'skipped' ? 'Skipped' : 'Skip', `aria-pressed="${st === 'skipped'}" aria-label="${esc(x.m.name)} at ${fmtTime(t)}: skipped"`)}</div>`;
    }).join('')}`).join('')}
    ${prn.length ? `<p class="q-slot">Only when needed</p><div class="q-rows q-tight">${prn.map(m => qRow(`${esc(m.name)}<small>${esc(doseText(m, q.date))} each time</small>`, qCount('prn', v.prn[m.id], esc(m.name), 12).replace(/data-v="(-?1)"/g, `data-v="${m.id}|$1"`))).join('')}</div>` : ''}
    <div class="q-foot">${qNext('Save medicines')}</div>`;
}
function paintSleep() {
  const v = S.q.v, m = v.up - v.bed, pos = x => `calc(28px + (100% - 56px) * ${x / NIGHT_SPAN})`;
  $('#q-tot').innerHTML = `${Math.floor(m / 60)}<small> h${m % 60 ? ` ${m % 60} m` : ''} in bed</small>`;
  $('#q-seg').style.left = `calc(${pos(v.bed)} - 28px)`; $('#q-seg').style.right = `calc(100% - ${pos(v.up)} - 28px)`;
  for (const n of ['bed', 'up']) { const el = $('#q-' + n), t = fmtTime(unrel(v[n])); el.value = v[n]; el.setAttribute('aria-valuetext', t); $('#q-v-' + n).textContent = t; }
}
function setNight(n, x) { const v = S.q.v; v[n] = n === 'bed' ? clamp(x, 0, v.up - 60) : clamp(x, v.bed + 60, NIGHT_SPAN); S.q.touched = true; paintSleep(); }
// Everything still missing for a day, in the order it's offered.
const quickTodo = date => { const d = getDay(date); return [S.missed === date && medsPending(date).length && 'meds', !(d.meals || []).length && !(d.skipped || []).length && 'food', !d.sleep && 'sleep'].filter(Boolean); };
function drawDone() {
  const q = S.q, date = q.date, day = getDay(date), sc = dayScore(day), b = band(sc.score), box = $('#quick'), todo = quickTodo(date), bd = bmDay(day), ci = dayCheckin(day) || {};
  let run = 0;
  for (let i = 0; i < 90; i++) { const s = dayScore(D().days[addDays(date, -i)]); if (!s) continue; if (band(s.score).i) break; run++; }
  const why = [[bd.pts, 'blood'], [bd.urg, 'urgency'], [ci.wellbeing || 0, 'how you felt']].filter(x => x[0]).sort((x, y) => y[0] - x[0]).map(x => x[1]).slice(0, 2);
  const say = [!b.i && run > 1 ? `That's ${run} logged days in a row in the low range.` : why.length ? `Mostly from ${why.join(' and ')}.` : 'Nothing raised your score.'];
  if (b.i === 3) say.push('If this is new or getting worse, contact your doctor.');
  box.className = `quick-screen q-done q-l${b.i}`;
  box.innerHTML = `<div class="q-in"><h2 tabindex="-1" id="q-title">${date === today() ? 'Today' : fmtDay(date)} is logged</h2><div class="q-score">${sc.score}</div><p class="q-of">${b.label}, on a scale of 0 to ${scoreDef().max} (estimated ${scoreDef().short})</p><p class="q-why">${say.join(' ')}</p>
    ${todo.length ? qb('chain', '', 'q-next', `Add ${todo.map(x => ({ meds: 'medicine', food: 'food', sleep: 'sleep' }[x])).join(', ').replace(/, ([^,]*)$/, ' and $1')}`) + qb('close', '', 'q-plain', 'That\'s all for now') : qb('close', '', 'q-next', 'See my calendar')}</div>`;
  box.scrollTop = 0; $('#q-title').focus({ preventScroll: true });
}
function putDay(date, old) { mutDay(date, d => { for (const k of Object.keys(d)) delete d[k]; Object.assign(d, blankDay(date), old ? clone(old) : {}); }); }
function saveQuick() {
  const q = S.q, v = q.v, date = q.date, old = D().days[date] ? clone(D().days[date]) : null;
  if (q.kind === 'log') {
    if (!v.trips) Object.assign(v, { night: 0, loose: 0, blood: 0, urg: 0 });
    mutDay(date, d => {
      d.quick = { trips: v.trips, night: v.night, blood: v.blood || 0, urg: v.urg || 0 };
      if (scoreKind() === 'hbi') d.quick.loose = v.loose;
      d.checkins = d.checkins.filter(c => c.id !== 'quick').concat({ id: 'quick', quick: true, t: null, wellbeing: v.feel, pain: v.pain, extra: v.extra });
      if (v.missed === false) for (const x of medsPending(date)) d.doses.push(quickDose(date, x.m, x.time, 'taken'));
    });
    S.missed = v.missed ? date : null;
  }
  if (q.kind === 'food') {
    mutDay(date, d => {
      const keep = d.meals.filter(x => v.sel[mealRow(x)].some(y => mealKey(y) === mealKey(x.desc)));
      for (const [r] of MEAL_ROWS) for (const desc of v.sel[r]) if (!keep.some(x => mealRow(x) === r && mealKey(x.desc) === mealKey(desc))) keep.push({ id: uid(), quick: true, t: null, type: r, desc, tags: [], portion: 'Normal', carbs: null, protein: null, fat: null, fiber: null, note: '' });
      for (const x of keep) if (x.quick) x.tags = foodTagsOf(x.desc).filter(t => v.tags.includes(t));
      d.meals = keep; d.foodTags = v.tags; d.skipped = v.skipped; d.water = v.water; d.waterT = (d.waterT || []).slice(0, v.water);
    });
  }
  if (q.kind === 'sleep') {
    if (v.q == null) return toast('Choose how you slept.');
    const cur = getDay(date).sleep, ref = cur || lastSleep(date);
    let lat = ref && ref.asleep && ref.inBed ? (toMin(ref.asleep) - toMin(ref.inBed) + 1440) % 1440 : 15;
    if (lat > v.up - v.bed - 30) lat = 0;
    mutDay(date, d => { d.sleep = Object.assign({ morning: null, pain: 0, other: 0, factors: [], note: '' }, cur || {}, { inBed: unrel(v.bed), asleep: unrel(v.bed + lat), wake: unrel(v.up), up: unrel(v.up), quality: v.q, wakes: v.wakes }); });
    const pend = D().settings.sleepPending;
    if (pend && pend.date <= date) { D().settings.sleepPending = null; saveSettings(); }
  }
  if (q.kind === 'meds') {
    mutDay(date, d => {
      const was = medLog(date);
      for (const x of medSlots(date)) {
        const st = v.log[x.k];
        if (st === was[x.k]) continue;
        d.doses = d.doses.filter(y => !(y.medId === x.m.id && y.slot === x.time));
        if (st) d.doses.push(quickDose(date, x.m, x.time, st));
      }
      for (const [id, n] of Object.entries(v.prn)) {
        const mine = d.doses.filter(y => y.medId === id && !y.slot && y.status === 'taken');
        for (let i = mine.length; i < n; i++) d.doses.push(quickDose(date, D().meds[id], null, 'taken'));
        for (const y of mine.slice(n)) d.doses = d.doses.filter(z => z.id !== y.id);
      }
    });
    if (S.missed === date) S.missed = null;
  }
  delete S.qDraft[`${q.kind}|${date}`]; q.touched = false;
  S.fresh = date;
  if (q.kind === 'log') { S.q = { kind: 'done', date, step: 0, from: 'log' }; drawQuick(true); return syncHistory(); }
  const todo = q.chain ? quickTodo(date) : [];
  if (todo.length) return openQuick(todo[0], date, true);
  closeQuick();
  toast({ food: 'Food saved', sleep: 'Sleep saved', meds: 'Medicines saved' }[q.kind], 'Undo', () => putDay(date, old));
}
const refocus = act => requestAnimationFrame(() => requestAnimationFrame(() => { const b = document.querySelector(`#main [data-act="${act}"]`); if (b) b.focus({ preventScroll: true }); }));
function quickAct(el) {
  const q = S.q; if (!q) return;
  const act = el.dataset.q, val = el.dataset.v, v = q.v, n = Number(val);
  const again = () => { drawQuick(false); const b = [...$('#quick').querySelectorAll(`[data-q="${act}"]`)].find(x => x.dataset.v === val); if (b && !b.disabled) b.focus({ preventScroll: true }); };
  if (act === 'close') return closeQuick();
  if (act === 'back') return quickStep(q.step - 1);
  if (act === 'chain') return openQuick(quickTodo(q.date)[0], q.date, true);
  if (act === 'next') {
    if (q.kind === 'food' && q.step === 0) {
      if (!MEAL_ROWS.some(([r]) => v.sel[r].length) && !v.skipped.length) return toast('Choose at least one thing, or Skipped.');
      if (!v.tags) v.tags = [...new Set(MEAL_ROWS.flatMap(([r]) => v.sel[r]).flatMap(foodTagsOf))];
    }
    return quickStep(q.step + 1);
  }
  q.touched = true;
  if (act === 'trip') { v.trips = clamp(v.trips + n, 0, 40); v.night = Math.min(v.night, v.trips); v.loose = Math.min(v.loose, v.trips); return again(); }
  if (act === 'night' || act === 'loose') { v[act] = clamp(v[act] + n, 0, v.trips); return again(); }
  if (['blood', 'urg', 'feel'].includes(act)) { v[act] = n; return quickStep(q.step + 1); }
  if (act === 'allmed') { v.missed = val === '0'; return quickStep(q.step + 1); }
  if (act === 'extra') { v.extra = v.extra.includes(val) ? v.extra.filter(x => x !== val) : v.extra.concat(val); return again(); }
  if (act === 'same') {
    const p = D().days[addDays(q.date, -1)], b = bmDay(p), ci = dayCheckin(p) || {};
    q.v = { trips: b.n, night: b.night, loose: b.loose, blood: b.pts, urg: b.urg, feel: ci.wellbeing ?? null, pain: Math.round(ci.pain || 0), extra: [...(ci.extra || [])] };
    toast('Filled in from the day before. Check each answer.'); return drawQuick(false);
  }
  if (act === 'food') {
    const i = val.indexOf('|'), r = val.slice(0, i), x = val.slice(i + 1), on = v.sel[r].some(y => mealKey(y) === mealKey(x));
    v.sel[r] = on ? v.sel[r].filter(y => mealKey(y) !== mealKey(x)) : v.sel[r].concat(x); v.skipped = v.skipped.filter(y => y !== r); v.tags = null; return again();
  }
  if (act === 'skip') { const on = v.skipped.includes(val); v.skipped = on ? v.skipped.filter(x => x !== val) : v.skipped.concat(val); if (!on) v.sel[val] = []; v.tags = null; return again(); }
  if (act === 'own') { q.own = q.own === val ? null : val; drawQuick(false); if (q.own) $('#q-own').focus(); return; }
  if (act === 'foodsame') { for (const [r] of MEAL_ROWS) v.sel[r] = [...new Set((D().days[addDays(q.date, -1)].meals || []).filter(x => mealRow(x) === r).map(x => x.desc))]; v.tags = null; toast('Filled in from the day before. Change what was different.'); return drawQuick(false); }
  if (act === 'tag') { v.tags = v.tags.includes(val) ? v.tags.filter(x => x !== val) : v.tags.concat(val); return again(); }
  if (act === 'water') { v.water = clamp(v.water + n, 0, 40); return again(); }
  if (act === 'time') { const [k, by] = val.split('|'); return setNight(k, v[k] + Number(by)); }
  if (act === 'qual') { v.q = n; return again(); }
  if (act === 'wake') { v.wakes = clamp(v.wakes + n, 0, 15); return again(); }
  if (act === 'dose' || act === 'skipdose') { const st = act === 'dose' ? 'taken' : 'skipped'; if (v.log[val] === st) delete v.log[val]; else v.log[val] = st; return again(); }
  if (act === 'takeall') { for (const x of medsPending(q.date, v.log)) v.log[x.k] = 'taken'; return drawQuick(false); }
  if (act === 'prn') { const [id, by] = val.split('|'); v.prn[id] = clamp(v.prn[id] + Number(by), 0, 12); return again(); }
}
document.addEventListener('input', e => {
  if (!S.q) return;
  if (e.target.id === 'q-pain') { S.q.v.pain = Number(e.target.value); S.q.touched = true; $('#q-pv').textContent = S.q.v.pain; }
  if (e.target.id === 'q-bed' || e.target.id === 'q-up') setNight(e.target.id.slice(2), Number(e.target.value));
});
document.addEventListener('submit', e => {
  if (e.target.id !== 'q-own-form' || !S.q) return;
  e.preventDefault();
  const x = $('#q-own').value.trim(), r = e.target.dataset.row, v = S.q.v;
  if (!x) return;
  if (!v.sel[r].some(y => mealKey(y) === mealKey(x))) v.sel[r].push(x);
  v.skipped = v.skipped.filter(y => y !== r); v.tags = null; S.q.own = null; S.q.touched = true; drawQuick(false);
});

/* ---------- history ---------- */
function viewHistory() {
  const ym = S.histMonth;
  const [y, mo] = ym.split('-').map(Number);
  const first = new Date(y, mo - 1, 1), offset = (first.getDay() + 6) % 7, count = new Date(y, mo, 0).getDate();
  const t = today(), atCurrent = ym >= t.slice(0, 7);
  const cells = [];
  for (let i = 0; i < offset; i++) cells.push('<span class="cal-cell pad" aria-hidden="true"></span>');
  for (let d = 1; d <= count; d++) {
    const date = `${ym}-${pad(d)}`, day = D().days[date], sc = dayScore(day), future = date > t;
    const bd = bmDay(day), blood = bd.blood > 0;
    const c = day ? sleepCalc(date, day.sleep) : null;
    const b = sc ? band(sc.score) : null;
    const flow = (day && day.period && day.period.flow) || 0, flagged = !!(day && day.flagged);
    const tip = [fmtDay(date), sc ? `${scoreDef().short} ${sc.score} (${b.label})${sc.partial ? ', no check-in' : ''}` : 'No symptoms logged', bd.logged ? `${bd.n} ${plural(bd.n, 'trip', 'trips')}${blood ? ', blood seen' : ''}` : '', c ? `Slept ${fmtDur(c.total)}` : '', flow ? `Period: ${FLOW[flow].toLowerCase()}` : '', flagged ? 'Flagged for your doctor' : ''].filter(Boolean).join('\n');
    cells.push(`<button class="cal-cell ${b ? 'lv' + b.i : ''} ${date === t ? 'is-today' : ''} ${future ? 'future' : ''}" ${future ? 'disabled' : `data-act="openDay" data-date="${date}"`} data-tip="${esc(tip)}" aria-label="${esc(tip.replace(/\n/g, ', '))}"><span class="cal-d">${d}${flagged ? `<span class="cal-flag">${icon('flag')}</span>` : ''}</span>${sc ? `<span class="cal-s">${sc.score}</span>` : ''}${blood ? '<i class="cal-blood"></i>' : ''}${flow ? '<i class="cal-period"></i>' : ''}</button>`);
  }
  return `<div class="pagehead"><h1>History</h1>${syncHtml()}</div>
  <div class="hist">
    <section class="card cal-wrap">
      <div class="cal-head"><button class="icon-btn" data-act="month" data-d="-1" aria-label="Previous month">${icon('left')}</button><h2>${MONTH_FMT.format(first)}</h2><button class="icon-btn" data-act="month" data-d="1" aria-label="Next month" ${atCurrent ? 'disabled' : ''}>${icon('right')}</button></div>
      <div class="cal">${WEEKDAYS.map(w => `<span class="cal-wd">${w}</span>`).join('')}${cells.join('')}</div>
      <div class="legend"><span><i></i>No symptoms logged</span>${scoreDef().legend.map((l, i) => `<span><i class="l${i}"></i>${l}</span>`).join('')}<span><i class="dot"></i>Blood seen</span>${D().settings.trackCycle ? '<span><i class="period"></i>Period</span>' : ''}<span><span class="cal-flag">${icon('flag')}</span>Flagged for your doctor</span></div>
      <p class="hint">Each day shows its estimated ${scoreDef().short} score. Tap a day to see or edit it.</p>
    </section>
    <div class="col">
      <section class="card"><div class="card-head"><h2>${MONTH_FMT.format(first)} at a glance</h2></div>${monthStats(ym)}</section>
      ${flaggedCard()}
      <section class="card">${aboutScore()}</section>
    </div>
  </div>`;
}
// Days flagged for the doctor (from the flag under the score on Today), newest first, with that day's notes.
function flaggedCard() {
  const days = Object.keys(D().days).filter(k => D().days[k].flagged).sort().reverse(), shown = S.allFlags ? days : days.slice(0, 8);
  const row = date => {
    const day = D().days[date], sc = dayScore(day), b = sc && band(sc.score), bd = bmDay(day), ci = dayCheckin(day);
    const bits = [bd.logged ? `${bd.n} ${plural(bd.n, 'trip', 'trips')}` : '', bd.blood ? 'blood' : '', ci ? WELLBEING[ci.wellbeing ?? 0].toLowerCase() : ''].filter(Boolean).join(' · ');
    const notes = (day.notes || []).map(n => n.text).filter(Boolean);
    return `<li><button type="button" class="flag-row" data-act="openDay" data-date="${date}"><span class="fr-top"><b>${fmtDay(date)}</b>${sc ? `<span class="band b${b.i}">${sc.score} · ${b.label}</span>` : ''}</span>${bits ? `<span class="fr-sub">${esc(bits)}</span>` : ''}${notes.length ? `<span class="fr-note">“${esc(notes.join(' · '))}”</span>` : ''}</button></li>`;
  };
  return `<section class="card"><div class="card-head"><h2>Flagged for your doctor</h2>${days.length ? `<span class="muted">${days.length} ${plural(days.length, 'day', 'days')}</span>` : ''}</div>
    ${days.length ? `<ul class="flag-list">${shown.map(row).join('')}</ul>${days.length > shown.length ? `<button type="button" class="link-btn" data-act="allFlags">Show all ${days.length}</button>` : ''}`
      : '<p class="empty">No flagged days yet. On a hard day, tap the flag under your score on Today to mark it for your doctor.</p>'}
    <div class="card-foot"><button type="button" class="btn small" data-act="doctorSummary">${icon('note')}Summary for your doctor</button></div></section>`;
}
function monthStats(ym) {
  const t = today(), [y, mo] = ym.split('-').map(Number), count = new Date(y, mo, 0).getDate();
  let logged = 0, bmDays = 0, trips = 0, bloodDays = 0, nightTotal = 0, sleepN = 0, sleepSum = 0, scored = 0, scoreSum = 0, worst = null, due = 0, taken = 0;
  const firstLog = firstLogDate() || t, meds = Object.values(D().meds);
  for (let d = 1; d <= count; d++) {
    const date = `${ym}-${pad(d)}`;
    if (date > t) break;
    const day = D().days[date];
    if (day) {
      const bd = bmDay(day);
      if (bd.logged || (day.checkins || []).length || day.sleep || (day.meals || []).length || (day.doses || []).length) logged++;
      if (bd.logged) { bmDays++; trips += bd.n; nightTotal += bd.night; if (bd.blood) bloodDays++; }
      const c = sleepCalc(date, day.sleep);
      if (c && c.total > 0) { sleepN++; sleepSum += c.total; }
      const sc = dayScore(day);
      if (sc) { scored++; scoreSum += sc.score; if (!worst || sc.score > worst.score) worst = { date, score: sc.score }; }
    }
    if (date >= firstLog) for (const m of meds) { const n = slotsFor(m, date).length; if (n) { due += n; taken += Math.min(n, takenCount(day, m.id)); } }
  }
  if (!logged) return '<p class="empty">Nothing logged this month.</p>';
  const stat = (label, value, sub) => `<div class="stat"><span class="lbl">${label}</span><b>${value}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
  return `<div class="stats">
    ${stat('Days logged', logged)}
    ${stat('Bathroom trips', bmDays ? fmtNum(Math.round((trips / bmDays) * 10) / 10) : '–', 'average per day')}
    ${stat('Days with blood', bloodDays, bmDays ? `of ${bmDays} days` : '')}
    ${stat('Night trips', bmDays ? fmtNum(Math.round((nightTotal / bmDays) * 10) / 10) : '–', 'average per night')}
    ${stat('Sleep', sleepN ? fmtDur(sleepSum / sleepN) : '–', 'average per night')}
    ${stat(scoreDef().short + ' score', scored ? fmtNum(Math.round((scoreSum / scored) * 10) / 10) : '–', worst ? `highest ${worst.score} on ${fmtDay(worst.date)}` : '')}
    ${stat('Doses taken', due ? `${Math.round((taken / due) * 100)}%` : '–', due ? `${taken} of ${due} scheduled` : '')}
  </div>`;
}
function aboutScore() {
  const hbi = scoreKind() === 'hbi';
  const rows = hbi ? [
    ['How you feel (check-in)', 'Very well 0 to terrible 4'],
    ['Belly pain (check-in)', 'None 0 · mild (1–3) 1 · moderate (4–6) 2 · severe (7–10) 3'],
    ['Liquid or very soft stools', '1 point each (Bristol type 6 or 7)'],
    ['Joints, eyes, skin lumps, skin sores, mouth ulcers, anal fissure, new fistula, abscess', '1 each'],
    ['Lump in the belly', 'Left out: this needs a doctor to examine you'],
  ] : [
    ['Trips during the day', '1–3: 0 · 4–6: 1 · 7–9: 2 · 10+: 3'],
    ['Trips that woke you at night', '1–3: 1 · 4+: 2'],
    ['Worst urgency', 'Had to hurry: 1 · Right away: 2 · Accident: 3'],
    ['Blood', 'Streaks only: 1 · Visible sometimes: 2 · Visible in most trips: 3'],
    ['How you feel (check-in)', 'Very well 0 to terrible 4'],
    ['Joints, eyes, skin lumps, skin sores', '1 each'],
  ];
  const intro = hbi
    ? `For Crohn's disease the score estimates the <strong>Harvey-Bradshaw Index (HBI)</strong>, a symptom score many GI teams use. Under 5 usually means quiet disease, 5–7 mild, 8–16 moderate and 17 or more severe.`
    : `For ulcerative colitis the score estimates the <strong>Simple Clinical Colitis Activity Index (SCCAI)</strong>, a 0–19 scale many GI teams use. 2 or less usually means quiet disease.`;
  return `<details class="about" data-key="about" ${S.open.about ? 'open' : ''}><summary>How the activity score works</summary>
  <p style="margin-top:10px">${intro} It's worked out from your bathroom log and check-ins. With several check-ins in a day, it uses their average. Urges where nothing came aren't counted as trips. Use it to spot trends and to share with your doctor. It isn't a diagnosis. You can change your condition in More.</p>
  <div class="tbl-wrap"><table><thead><tr><th>Item</th><th>Points</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}
  </tbody></table></div></details>`;
}

/* ---------- meds ---------- */
function viewMeds() {
  const all = Object.values(D().meds);
  const active = all.filter(m => !isStopped(m)), stopped = all.filter(isStopped);
  const sections = ['medicine', 'vitamin', 'supplement'].map(k => {
    const list = active.filter(m => m.kind === k).sort((a, b) => a.name.localeCompare(b.name));
    if (!list.length) return '';
    return `<h2 class="group-title">${{ medicine: 'Medicines', vitamin: 'Vitamins', supplement: 'Supplements' }[k]}</h2><div class="med-grid">${list.map(medCard).join('')}</div>`;
  }).join('');
  const stoppedHtml = stopped.length ? `<details data-key="stopped" ${S.open.stopped ? 'open' : ''} style="margin-top:22px"><summary class="section-title" style="cursor:pointer">Stopped (${stopped.length})</summary><ul class="stopped-list">${stopped.map(m =>
    `<li><span><strong>${esc(m.name)}</strong> <span class="muted">stopped ${fmtDay(m.endDate)}</span></span><span class="btns"><button class="btn small ghost" data-act="restartMed" data-id="${m.id}">Restart</button><button class="btn small" data-act="editMed" data-id="${m.id}">Edit</button></span></li>`).join('')}</ul></details>` : '';
  return `<div class="pagehead"><h1>Medicines &amp; supplements</h1>${syncHtml()}</div>
  ${active.length ? tipBox('meds', 'Today lists each dose when it’s due, with a Take button. Use Edit on a medicine to change its dose or schedule.') : ''}
  <div class="btns"><button class="btn primary" data-act="addMed">${icon('plus')}Add</button>${active.length ? `<button class="btn" data-act="new" data-kind="dose">Log a dose</button>` : ''}</div>
  ${sections || `<section class="card" style="margin-top:16px"><p class="empty">Nothing added yet. Add each medicine, vitamin and supplement once with its dose and schedule. You'll get a daily checklist on the Today tab.</p></section>`}
  ${stoppedHtml}`;
}
function medCard(m) {
  const t = today(), lines = [];
  const dose = doseText(m, t);
  lines.push(`<p class="med-line">${esc([dose, scheduleText(m)].filter(Boolean).join(' · '))}</p>`);
  const sub = [FOOD[m.food] ? 'Take ' + FOOD[m.food] : '', m.instructions].filter(Boolean);
  if (sub.length) lines.push(`<p class="med-line sub">${esc(sub.join(' · '))}</p>`);
  const tp = taperText(m);
  if (tp) lines.push(`<p class="med-line">${esc(tp)}</p>`);
  if (m.schedule && m.schedule.type === 'interval') {
    const nd = nextDue(m, t);
    if (nd) { const n = daysBetween(t, nd); lines.push(`<p class="med-line"><strong>Next ${formWord(m.form, 1)}:</strong> ${fmtDay(nd)} (${n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`})</p>`); }
  }
  const st = stockLeft(m);
  if (st) {
    const low = st.days != null && st.days <= (m.refillDays ?? 7);
    const txt = `${fmtNum(st.left)} ${formWord(m.form, st.left)} left${st.days != null ? ` · about ${st.days} ${plural(st.days, 'day', 'days')}` : ''}`;
    lines.push(low ? `<p><span class="pill-warn">Refill soon · ${esc(txt)}</span></p>` : `<p class="med-line sub">${esc(txt)}</p>`);
  }
  if (m.schedule && m.schedule.type !== 'prn') {
    const first = firstLogDate() || t;
    const from = [addDays(t, -30), m.startDate || first, first].sort().pop();
    const a = from <= addDays(t, -1) ? adherence(m, from, addDays(t, -1)) : null;
    const strip = stripStates(m).map(s => `<i class="${s.cls}" title="${esc(fmtDay(s.d) + ': ' + s.label)}"></i>`).join('');
    lines.push(`<div class="adh"><span class="strip" aria-hidden="true">${strip}</span><span>${a ? `<b>${a.pct}%</b> taken, last ${daysBetween(from, t)} days` : 'Last 14 days'}</span></div>`);
  }
  const ch = (m.changes || []).slice(-1)[0];
  if (ch) lines.push(`<p class="med-line sub">Changed ${fmtDay(ch.date)}: ${esc(ch.text)}</p>`);
  const tag = m.kind === 'medicine' ? m.category || 'Medicine' : KINDS[m.kind];
  return `<article class="med-card"><header><h3>${esc(m.name)}</h3><span class="tag">${esc(tag)}</span></header>${lines.join('')}
    <footer><button class="btn small" data-act="editMed" data-id="${m.id}">Edit</button><button class="btn small" data-act="logMed" data-id="${m.id}">Log a dose</button>${m.stock ? `<button class="btn small ghost" data-act="refill" data-id="${m.id}">Refilled</button>` : ''}</footer></article>`;
}

/* ---------- welcome (first run) ---------- */
function viewWelcome() {
  const c = R.settings.condition;
  return `<div class="welcome">
    <img class="mark" src="icons/icon.svg" alt="">
    <h1>IBD Tracker<span>Track your IBD, one day at a time</span></h1>
    <p class="lead">Log bathroom trips, symptoms, food, sleep, exercise and medicines in one place, and see how your IBD is trending.</p>
    <div class="promise">
      <div>${icon('lock')}<span><strong>Private by design.</strong> No account and no sign-up. Everything you enter stays on this device. We never see it.</span></div>
      <div>${icon('save')}<span><strong>You keep the copies.</strong> Save backups to Google Drive, iCloud or Files whenever you like.</span></div>
    </div>
    <form id="welcome-form" class="field">
      ${group('Which condition do you have?', seg('condition', CONDITIONS.map(x => x[1]), c || '', { values: CONDITIONS.map(x => x[0]) }) + '<span class="hint">This picks the right symptom score. You can change it later.</span>')}
      <label class="toggle"><input type="checkbox" name="trackCycle" id="w-cycle"><span>Track my periods too <span class="hint">optional</span></span></label>
    </form>
    <div class="btns"><button class="btn primary" data-act="startApp">Start tracking</button><button class="btn" data-act="enterSample">Look around with sample data</button></div>
    <p class="hint">By using IBD Tracker you agree it's a personal log, not medical advice. <a href="privacy.html">Privacy</a></p>
  </div>`;
}

/* ---------- more ---------- */
function installHelp() {
  const ua = navigator.userAgent || '';
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const safariMac = /Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg|Firefox/.test(ua) && !ios;
  if (isInstalled()) return '<p>IBD Tracker is installed on this device.</p>';
  if (deferredInstall) return `<p>Install the app so it opens from your home screen and your browser keeps your data.</p><div class="card-foot"><button class="btn primary" data-act="install">Install IBD Tracker</button></div>`;
  if (ios) return `<p>On iPhone or iPad, open this page in Safari, then:</p><ol class="steps"><li>Tap the Share button.</li><li>Choose <strong>Add to Home Screen</strong>.</li></ol>`;
  if (safariMac) return `<p>In Safari on your Mac, choose <strong>File › Add to Dock</strong>.</p>`;
  return `<p>In Chrome, open the ⋮ menu and choose <strong>Add to Home screen</strong> (Android) or <strong>Install IBD Tracker</strong> (computer).</p>`;
}
/* ---------- summary for the doctor ---------- */
// A plain summary of the last 30 or 90 days, made on this device. It can be printed, saved as a PDF or saved as text.
const YEAR_FMT = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const fmtYear = d => YEAR_FMT.format(parseYmd(d));
function doctorSummary(n) {
  const end = today(), start = addDays(end, -(n - 1)), rows = trendRows(n), def = scoreDef(), st = D().settings, sec = [];
  const add = (title, lines) => { const l = lines.filter(Boolean); if (l.length) sec.push({ title, lines: l }); };
  const cond = (CONDITIONS.find(c => c[0] === st.condition) || [null, 'Not set'])[1];
  const scored = rows.filter(r => r.score != null), sc = scored.map(r => r.score), bands = [0, 0, 0, 0];
  scored.forEach(r => bands[band(r.score).i]++);
  const worst = scored.slice().sort((a, b) => b.score - a.score)[0], weeks = [];
  for (let i = 0; i < rows.length; i += 7) { const w = rows.slice(i, i + 7), ws = w.filter(r => r.score != null).map(r => r.score); if (ws.length) weeks.push(`${fmtDay(w[0].date)}: ${fmtNum(round1(mean(ws)))}`); }
  add(`Estimated activity score (${def.short}, 0 to ${def.max})`, [
    sc.length ? `Average ${fmtNum(round1(mean(sc)))} over ${sc.length} scored ${plural(sc.length, 'day', 'days')}.` : 'No days scored.',
    sc.length ? `Days by level: ${['Low', 'Mild', 'Moderate', 'High'].map((l, i) => `${l} ${bands[i]}`).join(', ')}.` : '',
    worst ? `Highest: ${worst.score} on ${fmtDay(worst.date)}.` : '',
    weeks.length > 1 ? `Weekly averages (week starting): ${weeks.join('; ')}.` : '',
  ]);
  const bm = rows.flatMap(r => (r.day && r.day.bm) || []).filter(b => !b.tap), bmDays = rows.filter(r => r.bmLogged), nights = rows.filter(r => r.night).length;
  const bloodDays = rows.filter(r => r.blood).length, worstBlood = Math.max(0, ...rows.map(r => r.worst)), maxAmt = bm.reduce((m, b) => Math.max(m, b.bloodAmt || 0), 0);
  const urgent = rows.filter(r => r.urg >= 2).length, accidents = rows.filter(r => r.urg === 3).length, loose = bm.filter(b => (b.bristol || 0) >= 6).length;
  const urges = rows.reduce((a, r) => a + r.urges, 0), mucus = bm.filter(b => b.mucus).length;
  add('Bathroom', [
    bmDays.length ? `Average ${fmtNum(round1(mean(bmDays.map(r => r.trips))))} trips a day, on ${bmDays.length} ${plural(bmDays.length, 'day', 'days')} logged.` : 'No bathroom trips logged.',
    nights ? `Woke for the bathroom on ${nights} ${plural(nights, 'night', 'nights')}.` : '',
    bmDays.length ? (bloodDays ? `Blood on ${bloodDays} ${plural(bloodDays, 'day', 'days')} (worst: ${BLOOD[worstBlood].toLowerCase()}${maxAmt ? `, ${AMOUNT[maxAmt].toLowerCase()}` : ''}).` : 'No blood logged.') : '',
    mucus ? `Mucus on ${mucus} ${plural(mucus, 'trip', 'trips')} (most: ${MUCUS[bm.reduce((m, b) => Math.max(m, mucusLevel(b)), 0)].toLowerCase()}).` : '',
    bm.length ? `Loose or watery stools (Bristol 6 to 7): ${loose} of ${bm.length} trips logged in detail.` : '',
    urgent ? `Had to go right away on ${urgent} ${plural(urgent, 'day', 'days')}${accidents ? `, with an accident on ${accidents}` : ''}.` : '',
    urges ? `Felt the need but nothing came: ${urges} ${plural(urges, 'time', 'times')}.` : '',
    (() => { const g = rows.reduce((a, r) => a + r.gas, 0), gt = bm.filter(b => b.gas).length; return g || gt ? `Gas: ${[g ? `${g} ${plural(g, 'time', 'times')} on its own` : '', gt ? `with ${gt} ${plural(gt, 'trip', 'trips')}` : ''].filter(Boolean).join(', and ')}.` : ''; })(),
  ]);
  const wd = rows.filter(r => r.water > 0), goalW = st.waterGoal || 8, drinkDays = rows.filter(r => r.drinks).length, cigDays = rows.filter(r => r.cigs).length;
  add('Water, alcohol and smoking', [
    wd.length ? `Water: about ${fmtNum(round1(mean(wd.map(r => r.water))))} glasses a day on ${wd.length} ${plural(wd.length, 'day', 'days')} logged. Goal of ${goalW} reached on ${wd.filter(r => r.water >= goalW).length} of them.` : '',
    st.showAlcohol !== false ? (drinkDays ? `Alcohol on ${drinkDays} ${plural(drinkDays, 'day', 'days')} (${rows.reduce((a, r) => a + r.drinks, 0)} drinks in total).` : 'No alcohol logged.') : '',
    st.showSmoking !== false && cigDays ? `Smoked on ${cigDays} ${plural(cigDays, 'day', 'days')} (${rows.reduce((a, r) => a + r.cigs, 0)} cigarettes in total).` : '',
  ]);
  const cis = rows.map(r => ({ r, c: dayCheckin(r.day) })).filter(x => x.c), avgOf = k => round1(mean(cis.map(x => x.c[k]).filter(v => typeof v === 'number')));
  const extra = {}, sym = k => cis.filter(x => (x.c[k] || 0) > 0).length;
  cis.forEach(x => (x.c.extra || []).forEach(id => { extra[id] = (extra[id] || 0) + 1; }));
  const weights = cis.filter(x => x.c.weight != null), wu = st.weightUnit || 'kg';
  add('Check-ins', [
    cis.length ? `Check-ins on ${cis.length} ${plural(cis.length, 'day', 'days')}.` : 'No check-ins logged.',
    cis.length ? [['belly pain', 'pain'], ['tiredness', 'fatigue']].filter(x => avgOf(x[1]) != null).map(x => `Average ${x[0]} ${fmtNum(avgOf(x[1]))} out of 10.`).join(' ') : '',
    cis.length && (sym('bloating') || sym('nausea')) ? `Bloating on ${sym('bloating')} ${plural(sym('bloating'), 'day', 'days')}, nausea on ${sym('nausea')} ${plural(sym('nausea'), 'day', 'days')}.` : '',
    Object.keys(extra).length ? `Other symptoms: ${Object.entries(extra).sort((a, b) => b[1] - a[1]).map(([id, k]) => `${extraLabel(id)} (${k} ${plural(k, 'day', 'days')})`).join(', ')}.` : '',
    weights.length > 1 ? `Weight: ${fmtNum(weights[0].c.weight)} ${wu} on ${fmtDay(weights[0].r.date)}, ${fmtNum(weights[weights.length - 1].c.weight)} ${wu} on ${fmtDay(weights[weights.length - 1].r.date)}.` : weights.length ? `Weight: ${fmtNum(weights[0].c.weight)} ${wu} on ${fmtDay(weights[0].r.date)}.` : '',
  ]);
  const first = firstLogDate() || end, from = [start, first].sort().pop(), to = addDays(end, -1);
  const meds = Object.values(D().meds).filter(m => (!m.startDate || m.startDate <= end) && (!m.endDate || m.endDate >= start)).sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.name.localeCompare(b.name));
  add('Medicines, vitamins and supplements', meds.map(m => {
    const a = from <= to ? adherence(m, from, to) : null, ch = (m.changes || []).filter(c => c.date >= start);
    return [`${m.name}: ${[doseText(m, end), scheduleText(m)].filter(Boolean).join(', ')}`, a ? `Taken ${a.pct}% (${a.taken} of ${a.due} doses)` : '', m.endDate && m.endDate <= end ? `Stopped ${fmtDay(m.endDate)}` : '', ...ch.map(c => `Changed ${fmtDay(c.date)}: ${c.text}`)].filter(Boolean).join('. ') + '.';
  }));
  const sleeps = rows.filter(r => r.sl), woke = sleeps.filter(r => r.sl.wakeOther > 0).length;
  add('Sleep', [
    sleeps.length ? `Average ${fmtDur(mean(sleeps.map(r => r.sl.total)))} asleep over ${sleeps.length} ${plural(sleeps.length, 'night', 'nights')}.` : '',
    woke ? `Woke from pain or other reasons on ${woke} ${plural(woke, 'night', 'nights')}.` : '',
  ]);
  const flagged = rows.filter(r => r.day && r.day.flagged);
  add('Flagged days', flagged.map(r => { const notes = (r.day.notes || []).map(x => x.text).filter(Boolean); return `${fmtDay(r.date)}${r.score != null ? `, score ${r.score}` : ''}${notes.length ? `: “${notes.join(' · ')}”` : ''}`; }));
  add('Patterns in the log (not proof of cause)', topPatterns(rows).map(f => `${f.o.label}: next-day ${def.short} ${fmtNum(round1(f.o.a))} vs ${fmtNum(round1(f.o.c))} on other days (${f.o.n} ${plural(f.o.n, 'day', 'days')}). ${f.conf}.`));
  return { title: 'IBD Tracker summary', range: `${fmtYear(start)} to ${fmtYear(end)} (${n} days)`, cond, sections: sec };
}
function summaryHtml(d) {
  return `<div class="doc"><h2>${esc(d.title)}</h2><p class="doc-meta">${esc(d.range)} · Condition: ${esc(d.cond)}</p>
    ${d.sections.map(x => `<h3>${esc(x.title)}</h3><ul>${x.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>`).join('')}
    <p class="doc-foot">Made with IBD Tracker, from entries the patient keeps on their own device. Activity scores are estimates of published symptom indexes, not a diagnosis.</p></div>`;
}
function summaryText(d) {
  return [d.title, `${d.range}. Condition: ${d.cond}.`, '', ...d.sections.flatMap(x => [x.title.toUpperCase(), ...x.lines.map(l => `- ${l}`), '']),
    'Made with IBD Tracker, from entries the patient keeps on their own device. Activity scores are estimates of published symptom indexes, not a diagnosis.'].join('\n');
}
function sheetDoctor(n = S.docDays || 30) {
  S.docDays = n;
  const d = doctorSummary(n);
  S.doc = d;
  openSheet({
    title: 'Summary for your doctor',
    body: `<div class="segbtns" role="group" aria-label="How far back">${[[30, 'Last 30 days'], [90, 'Last 90 days']].map(([k, l]) => `<button type="button" data-act="docRange" data-n="${k}" aria-pressed="${k === n}">${l}</button>`).join('')}</div>
      <p class="hint">Made on this device. Print it, save it as a PDF, or save it as a text file to share however you like.</p>${summaryHtml(d)}`,
    extraFoot: `<button type="button" class="btn" data-act="docPrint">${icon('save')}Print or PDF</button><button type="button" class="btn ghost" data-act="docText">Save as text</button>`,
  });
}
function printSummary() {
  if (!S.doc) return;
  let area = document.getElementById('print-area');
  if (!area) { area = document.createElement('div'); area.id = 'print-area'; document.body.appendChild(area); }
  area.innerHTML = summaryHtml(S.doc);
  document.body.classList.add('printing');
  const done = () => { document.body.classList.remove('printing'); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
}

/* ---------- check-in reminders ---------- */
// The app can't wake itself up while closed, so reminders are daily events in the person's own calendar.
// The event links back to the app with ?checkin, which opens a new check-in.
const REMINDER_TITLE = 'IBD Tracker check-in';
const appLink = () => new URL('./?checkin', location.href).href;
const reminderText = () => `Time for a quick check-in. Open IBD Tracker: ${appLink()}`;
function gcalLink(hm) {
  const d = today().replace(/-/g, ''), stamp = m => fromMin(m).replace(':', '') + '00', start = toMin(hm) ?? 1260;
  let tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { /* older browsers */ }
  const q = new URLSearchParams({ action: 'TEMPLATE', text: REMINDER_TITLE, dates: `${d}T${stamp(start)}/${d}T${stamp(Math.min(start + 10, 1439))}`, details: reminderText(), recur: 'RRULE:FREQ=DAILY' });
  if (tz) q.set('ctz', tz);
  return `https://calendar.google.com/calendar/render?${String(q).replace(/\+/g, '%20')}`;
}
// One .ics file with a daily event (and an alert at the start) for each time.
function remindersIcs(times) {
  const d = today().replace(/-/g, ''), now = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//IBD Tracker//Check-in reminders//EN', 'CALSCALE:GREGORIAN'];
  for (const hm of times) {
    const hhmm = hm.replace(':', '');
    lines.push('BEGIN:VEVENT', `UID:checkin-${hhmm}-${Date.now()}@ibd-tracker`, `DTSTAMP:${now}`, `DTSTART:${d}T${hhmm}00`, 'DURATION:PT10M', 'RRULE:FREQ=DAILY',
      `SUMMARY:${REMINDER_TITLE}`, `DESCRIPTION:${reminderText()}`, `URL:${appLink()}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${REMINDER_TITLE}`, 'TRIGGER:PT0S', 'END:VALARM', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  // Calendar files keep lines to 75 characters; longer ones continue on the next line after a space.
  return lines.map(l => l.length <= 74 ? l : l.match(/.{1,73}/g).join('\r\n ')).join('\r\n') + '\r\n';
}
function remindersCard() {
  const times = D().settings.reminderTimes || [];
  return `<section class="card"><div class="card-head"><h2>Check-in reminders</h2></div>
      <p>Add a daily reminder to your own calendar. Your calendar does the reminding, so it works even when the app is closed. The reminder links back here and opens a new check-in.</p>
      <form id="reminders-form" class="field">
        ${times.length ? `<ul class="fav-list rem-list">${times.map((t, i) => `<li>${timeCols('rtime', `Reminder time ${i + 1}`, t, `data-i="${i}"`)}
          <a class="btn small" data-gcal="${i}" href="${esc(gcalLink(t))}" target="_blank" rel="noopener">${icon('cal')}Add to Google Calendar</a>
          <button type="button" class="icon-btn small" data-act="rmRTime" data-i="${i}" aria-label="Remove this time">${icon('x')}</button></li>`).join('')}</ul>` : '<p class="empty">No reminder times. Add one below.</p>'}
        <div class="card-foot">${times.length < 6 ? `<button type="button" class="btn" data-act="addRTime">${icon('plus')}Add a time</button>` : ''}${times.length ? `<button type="button" class="btn" data-act="icsReminders">${icon('save')}Apple or other calendar (.ics)</button>` : ''}</div>
      </form>
      <p class="hint" style="margin-top:8px">iPhone, iPad and Mac: use the .ics file, open it and choose Add. Android: Google Calendar is easiest, and it uses your usual notification setting. To stop a reminder, delete the event from your calendar.</p>
    </section>`;
}

function viewMore() {
  const st = D().settings, favs = st.favorites || [];
  const n = SAMPLE ? null : daysSinceBackup();
  const when = SAMPLE ? '' : st.lastBackup ? `Last backup: ${fmtDay(ymd(new Date(st.lastBackup)))}${n ? ` (${n} ${plural(n, 'day', 'days')} ago)` : ' (today)'}.` : 'No backup saved yet.';
  const persisted = Store.persisted === true ? 'Your browser has agreed to keep this data.' : 'Install the app so your browser keeps this data.';
  return `<div class="pagehead"><h1>More</h1>${syncHtml()}</div>
  <div class="more">
    <h2 class="group-title">Your data</h2>
    <section class="card"><div class="card-head"><h2>Your data</h2></div>
      ${SAMPLE ? `<p>You're viewing sample data. Nothing you change is saved.</p><div class="card-foot"><button class="btn primary" data-act="exitSample">${R.settings.started ? 'Back to my log' : 'Start my own log'}</button></div>`
        : `<p><strong>Everything stays on this device.</strong> There's no account and nothing is sent anywhere. Your phone and your computer each keep their own log. To move entries between them, save a backup on one and restore it on the other.</p><p class="muted">${persisted}</p>`}
    </section>
    <section class="card"><div class="card-head"><h2>Backup</h2></div>
      <p>Save a copy of everything. On a phone you can send it straight to Google Drive, iCloud Drive or Files. On a computer it goes to your Downloads folder.</p>
      ${when ? `<p class="backup-when">${when}</p>` : ''}
      <div class="card-foot">
        <button class="btn primary" data-act="exportJson">${icon('save')}Save backup</button>
        ${SAMPLE ? '' : `<label class="btn file-btn">Restore from backup<input type="file" id="f-import" accept="application/json,.json"></label>`}
        <button class="btn" data-act="exportCsv">Spreadsheet for your doctor (.csv)</button>
        <button class="btn" data-act="doctorSummary">${icon('note')}Summary for your doctor</button>
      </div>
      ${SAMPLE ? '' : `<label class="field" style="margin-top:14px;max-width:320px"><span class="lbl">Remind me to back up every</span><select id="s-backupEvery" name="backupEvery" form="settings-form">${[3, 7, 14, 30].map(d => `<option value="${d}" ${st.backupEvery === d ? 'selected' : ''}>${d} days</option>`).join('')}</select></label>`}
    </section>
    <section class="card"><div class="card-head"><h2>Months and flagged days</h2></div><p>Monthly totals, and the days you flagged for your doctor.</p><div class="card-foot"><button class="btn" data-act="openHistory">${icon('cal')}Open</button></div></section>
    <section class="card"><div class="card-head"><h2>Install the app</h2></div>${installHelp()}</section>
    <h2 class="group-title">Settings</h2>
    <section class="card"><div class="card-head"><h2>Settings</h2></div>
      <form id="settings-form" class="field">
        ${group('Condition', seg('condition', CONDITIONS.map(x => x[1]), st.condition || '', { values: CONDITIONS.map(x => x[0]) }) + `<span class="hint">Crohn's uses the Harvey-Bradshaw Index. The others use the colitis score (SCCAI).</span>`)}
        <label class="toggle"><input type="checkbox" name="trackCycle" id="s-cycle" ${st.trackCycle ? 'checked' : ''}><span>Track my periods</span></label>
        <label class="toggle"><input type="checkbox" name="showAlcohol" id="s-alcohol" ${st.showAlcohol !== false ? 'checked' : ''}><span>Show the alcohol counter in a day's details</span></label>
        <label class="toggle"><input type="checkbox" name="showSmoking" id="s-smoking" ${st.showSmoking !== false ? 'checked' : ''}><span>Show the smoking counter in a day's details</span></label>
        <label class="toggle"><input type="checkbox" name="celebrate" id="s-celebrate" ${st.celebrate !== false ? 'checked' : ''}><span>Celebration animations <span class="hint">small animations when you reach a goal; off automatically if your phone is set to reduce motion</span></span></label>
        ${voiceAvailable() ? `<label class="toggle"><input type="checkbox" name="showMic" id="s-mic" ${st.showMic !== false ? 'checked' : ''}><span>Show the voice button <span class="hint">your browser's speech service, usually Google, turns your voice into text</span></span></label>` : ''}
        ${group('Appearance', seg('theme', ['Match my phone', 'Light', 'Dark'], R.settings.theme || 'system', { values: ['system', 'light', 'dark'] }))}
        ${group('Colours', `<div class="schemes">${SCHEMES.map(([id, name, note]) => `<button type="button" class="sw-${id}" data-act="scheme" data-v="${id}" aria-pressed="${(R.settings.scheme || 'ocean') === id}"><span class="sw" aria-hidden="true">${[0, 1, 2, 3].map(i => `<i style="background:var(--lvl-${i})"></i>`).join('')}<i></i></span><span>${name}<small>${note}</small></span></button>`).join('')}</div>`)}
        ${group('Text size', seg('textSize', ['Standard', 'Large', 'Larger'], R.settings.textSize || 'standard', { values: TEXT_SIZES }) + '<span class="hint">Makes all the writing in the app bigger.</span>')}
        <div class="row3">
          <label class="field"><span class="lbl">Water goal (glasses)</span><input type="number" id="s-goal" name="waterGoal" min="1" max="30" value="${st.waterGoal}"></label>
          <label class="field"><span class="lbl">Glass size (mL)</span><input type="number" id="s-glass" name="glassMl" min="50" max="1000" step="10" value="${st.glassMl}"></label>
          <label class="field"><span class="lbl">Weight unit</span><select id="s-weight" name="weightUnit"><option value="kg" ${st.weightUnit === 'kg' ? 'selected' : ''}>kg</option><option value="lb" ${st.weightUnit === 'lb' ? 'selected' : ''}>lb</option></select></label>
        </div>
      </form></section>
    <section class="card">${aboutScore()}</section>
    <h2 class="group-title">Reminders and messages</h2>
    ${SAMPLE ? '' : remindersCard()}
    <section class="card"><div class="card-head"><h2>Messages on Today</h2></div>
      <form id="messages-form" class="field">
        <label class="toggle"><input type="checkbox" name="showMessages" id="s-showmsg" ${st.showMessages !== false ? 'checked' : ''}><span>Show encouraging messages on Today</span></label>
        <label class="toggle"><input type="checkbox" name="keepSafetyNotes" id="s-safety" ${st.keepSafetyNotes !== false ? 'checked' : ''}><span>When messages are off, still show a short note on high or rising days</span></label>
        <div class="field" style="margin-top:6px"><span class="lbl">Your own messages <span class="hint">shown as a quote, signed “— Me”</span></span>
          ${(st.ownMessages || []).length ? `<ul class="fav-list scroll-list" data-fade>${st.ownMessages.map((m, i) => `<li><span>“${esc(m)}”</span><button type="button" class="icon-btn small" data-act="rmOwnMsg" data-i="${i}" aria-label="Remove this message">${icon('x')}</button></li>`).join('')}</ul>` : '<p class="empty">Add words that help you, for example “One day at a time.”</p>'}
          <div class="inline add-tag" style="max-width:none"><input type="text" id="f-ownmsg" maxlength="140" placeholder="Add a message that helps you" autocomplete="off" aria-label="New message"><button type="button" class="btn small" data-act="addOwnMsg">Add</button></div>
        </div>
        ${(st.ownMessages || []).length ? group('How to use them', seg('ownMode', ['Mix them in with the app’s messages', 'Only show my own messages'], st.ownMode || 'mix', { values: ['mix', 'only'] })) : ''}
      </form></section>
    <h2 class="group-title">Your lists</h2>
    <section class="card"><div class="card-head"><h2>Favourite meals</h2></div>
      ${favs.length ? `<ul class="fav-list scroll-list" data-fade>${favs.map((f, i) => `<li><span>${esc(f.desc)} <span class="muted">${esc((f.tags || []).map(tagLabel).join(', '))}</span></span><button class="icon-btn small" data-act="rmFav" data-i="${i}" aria-label="Remove ${esc(f.desc)}">${icon('x')}</button></li>`).join('')}</ul>` : '<p class="empty">Meals you log 3 times within a couple of weeks are added here automatically. You can also tick “Save to favourites” when logging a meal.</p>'}
    </section>
    <section class="card"><div class="card-head"><h2>Your food tags</h2></div>
      ${(st.customTags || []).length ? `<ul class="fav-list scroll-list" data-fade>${st.customTags.map(t => `<li><span>${esc(t)}</span><button class="icon-btn small" data-act="rmTag" data-tag="${esc(t)}" aria-label="Remove ${esc(t)}">${icon('x')}</button></li>`).join('')}</ul><p class="hint" style="margin-top:8px">Removing a tag keeps it on meals you already logged.</p>` : '<p class="empty">Add your own tags from the meal form, for example a food you suspect.</p>'}
    </section>
    <section class="card"><div class="card-head"><h2>Your check-in tags</h2></div>
      ${(st.customSymptoms || []).length ? `<ul class="fav-list scroll-list" data-fade>${st.customSymptoms.map(t => `<li><span>${esc(t)}</span><button class="icon-btn small" data-act="rmSym" data-tag="${esc(t)}" aria-label="Remove ${esc(t)}">${icon('x')}</button></li>`).join('')}</ul><p class="hint" style="margin-top:8px">Removing a tag keeps it on check-ins you already logged. Your own tags don't count in the activity score.</p>` : '<p class="empty">Add your own tags from the check-in form, for example a symptom that isn\'t listed.</p>'}
    </section>
    ${SAMPLE ? '' : `<h2 class="group-title">Other</h2>
    <section class="card"><div class="card-head"><h2>Sample data</h2></div><p>See what three months of logging looks like without touching your own entries.</p><div class="card-foot"><button class="btn" data-act="enterSample">Look around with sample data</button></div></section>
    <section class="card danger-zone"><div class="card-head"><h2>Delete all data</h2></div><p>Erase every entry, medicine and setting on this device. Save a backup first if you might want them back. This can't be undone.</p><div class="card-foot"><button class="btn danger" data-act="deleteAll">Delete everything on this device</button></div></section>`}
    <p class="hint">IBD Tracker is a personal log. It doesn't give medical advice. Talk to your doctor before changing your treatment, and get urgent help for heavy bleeding, severe pain, high fever or signs of dehydration. <a href="privacy.html">Privacy</a></p>
  </div>`;
}

/* ---------- trends ---------- */
// Meal and medicine timing for one day, used by the "timing" table in Trends.
function timingFeatures(date, day) {
  const f = { mealCount: 0, gapMax: null, firstMeal: null, lateMeal: null, hadDoses: false, missed: false, late: false, foodOff: false, uneven: false };
  if (!day) return f;
  const eats = (day.meals || []).filter(x => x.type !== 'Drink').map(x => toMin(x.t)).filter(m => m != null).sort((a, b) => a - b);
  f.mealCount = eats.length;
  for (let i = 1; i < eats.length; i++) f.gapMax = Math.max(f.gapMax || 0, eats[i] - eats[i - 1]);
  if (eats.length) {
    f.firstMeal = eats[0];
    const last = eats[eats.length - 1], next = (D().days[addDays(date, 1)] || {}).sleep, bed = next && toMin(next.inBed) >= 900 ? toMin(next.inBed) : null;
    f.lateMeal = bed != null ? bed - last < 120 : last >= 21 * 60;
  }
  if (date >= today() || date < (firstLogDate() || date)) return f;
  for (const m of Object.values(D().meds)) {
    const slots = slotsFor(m, date);
    // Only doses that were logged count. One that wasn't logged isn't treated as missed.
    const logged = (day.doses || []).filter(x => x.medId === m.id && slots.some(sl => sl.time === x.slot));
    if (!logged.length) continue;
    f.hadDoses = true;
    if (logged.some(x => x.status === 'skipped')) f.missed = true;
    const taken = (day.doses || []).filter(x => x.medId === m.id && x.status === 'taken' && !x.approx && toMin(x.t) != null);
    for (const sl of slots) {
      const d = taken.find(x => x.slot === sl.time);
      if (d && toMin(d.t) - toMin(sl.time) >= 120) f.late = true;
    }
    for (const d of taken) {
      const near = eats.some(t => Math.abs(t - toMin(d.t)) <= 60);
      if ((m.food === 'with' && !near) || (m.food === 'empty' && near)) f.foodOff = true;
    }
    if (slots.length >= 2 && taken.length >= 2) {
      const want = slots.map(x => toMin(x.time)).sort((a, b) => a - b), got = taken.map(x => toMin(x.t)).sort((a, b) => a - b);
      for (let i = 1; i < Math.min(want.length, got.length); i++) if (Math.abs((got[i] - got[i - 1]) - (want[i] - want[i - 1])) >= 180) f.uneven = true;
    }
  }
  return f;
}
function trendRows(n, end = today()) {
  const rows = [];
  for (let i = n - 1; i >= 0; i--) {
    const date = addDays(end, -i), day = D().days[date];
    const sc = day ? dayScore(day) : null, bd = bmDay(day);
    const c = day ? sleepCalc(date, day.sleep) : null, mac = day ? mealMacros(day) : {}, ci = dayCheckin(day) || {};
    rows.push(Object.assign({
      date, day, score: sc ? sc.score : null, trips: bd.n, blood: bd.blood, bmLogged: bd.logged, bmQuick: bd.quick, worst: bd.worst, urg: bd.urg,
      sleep: c && c.total > 0 ? c.total / 60 : null, carbs: mac.carbs ?? null, protein: mac.protein ?? null, fat: mac.fat ?? null, fiber: mac.fiber ?? null,
      tags: new Set(((day && day.meals) || []).filter(x => !(x.quick && day.foodTags)).flatMap(x => x.tags || []).concat((day && day.foodTags) || [])), flow: (day && day.period && day.period.flow) || 0,
      night: bd.night, water: (day && day.water) || 0, drinks: ((day && day.drinks) || []).length, cigs: ((day && day.cigs) || []).length, bloating: ci.bloating || 0, nausea: ci.nausea || 0, urges: ((day && day.urges) || []).length, gas: ((day && day.gas) || []).length,
      sl: c && c.total > 0 ? { total: c.total, latency: c.latency, quality: day.sleep.quality ?? null, morning: morningScore(day.sleep), wakeOther: (day.sleep.pain || 0) + (day.sleep.other || 0), bed: toMin(day.sleep.inBed) >= 900 ? toMin(day.sleep.inBed) - 1440 : toMin(day.sleep.inBed) } : null,
    }, timingFeatures(date, day)));
  }
  return rows;
}
const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const round1 = v => (v == null ? null : Math.round(v * 10) / 10);
// Doses taken out of the ones that were logged. A dose nobody logged is unknown, not missed.
function doseRate(rows) {
  let n = 0, taken = 0;
  for (const r of rows) for (const x of (r.day && r.day.doses) || []) if (x.slot) { n++; if (x.status === 'taken') taken++; }
  return { n, taken };
}
// A card body with nothing to show yet, so its card is left out.
const isEmptyBody = html => !html || !html.trim() || /class="empty"/.test(html);
const cardIf = (key, title, sub, body) => (isEmptyBody(body) ? '' : tCard(key, title, sub, body));
function viewTrends() {
  const n = S.trendDays, rows = trendRows(n), prev = trendRows(n, addDays(today(), -n));
  S.trendData = rows;
  const def = scoreDef();
  const scores = rows.filter(r => r.score != null).map(r => r.score), prevScores = prev.filter(r => r.score != null).map(r => r.score);
  const avg = round1(mean(scores)), prevAvg = round1(mean(prevScores));
  const bmDays = rows.filter(r => r.bmLogged), bloodDays = bmDays.filter(r => r.blood > 0).length;
  const sleeps = rows.filter(r => r.sleep != null).map(r => r.sleep);
  const { n: due, taken } = doseRate(rows);
  const b = avg != null ? band(avg) : null;
  let cmp = '';
  if (avg != null && prevAvg != null) {
    const d = round1(avg - prevAvg);
    cmp = d === 0 ? 'Same as the previous period' : `${d > 0 ? 'Up' : 'Down'} ${fmtNum(Math.abs(d))} from ${fmtNum(prevAvg)} the ${n} days before`;
  }
  const tile = (label, value, sub) => (value === '–' ? '' : `<div class="tile"><span class="lbl">${label}</span><b>${value}</b><small>${sub || '&nbsp;'}</small></div>`);
  const ranges = [[14, '2 weeks'], [30, '1 month'], [90, '3 months']];
  const hasAny = rows.some(r => r.score != null || r.bmLogged || r.tags.size || r.sleep != null || r.water || r.drinks || r.cigs || MACROS.some(([k]) => r[k] != null));
  return `<div class="pagehead"><h1>Trends</h1><div class="segbtns" role="group" aria-label="Time range">${ranges.map(([d, l]) => `<button type="button" data-act="trendRange" data-n="${d}" aria-pressed="${d === n}">${l}</button>`).join('')}</div></div>
  ${tipBox('trends', 'Each card starts with a short summary in plain words. Tap a bar or point on a chart to see its numbers, and tap a card’s title to fold it away.')}
  <div class="trends">
    <div class="tiles">
      ${tile(`Average ${def.short}`, avg != null ? `${fmtNum(avg)} <span class="band b${b.i}">${b.label}</span>` : '–', avg != null ? cmp || `${scores.length} ${plural(scores.length, 'day', 'days')} scored` : 'Log symptoms to see this')}
      ${tile('Days with blood', bmDays.length ? bloodDays : '–', bmDays.length ? `of ${bmDays.length} days with bathroom logs` : '')}
      ${tile('Average sleep', sleeps.length ? fmtDur(mean(sleeps) * 60) : '–', sleeps.length ? `over ${sleeps.length} ${plural(sleeps.length, 'night', 'nights')}` : '')}
      ${tile('Doses taken', due ? `${Math.round((taken / due) * 100)}%` : '–', due ? `${taken} of ${due} logged` : '')}
    </div>
    ${hasAny ? '' : '<section class="card"><p class="empty">Nothing logged in this period yet. Charts fill in as you log bathroom trips, check-ins, sleep and meals.</p></section>'}
    ${weekCard()}
    ${hasAny ? standOutCard(rows) : ''}
    ${!scores.length ? '' : tCard('score', `<h2>${def.short} activity score</h2>`, `<span class="muted">${esc(def.long)}, estimated</span>`, `${scoreHeadline(rows)}<div class="chart" data-chart="score" aria-label="Chart of daily activity score"></div>
      <div class="chart-legend">${def.legend.map((l, i) => `<span><i class="b${i}"></i>${l}</span>`).join('')}${D().settings.trackCycle ? '<span><i class="period-swatch"></i>Period days</span>' : ''}</div>${periodCompare(rows)}`)}
    <div class="pair">
      ${!bmDays.length && !rows.some(r => r.gas) ? '' : tCard('trips', '<h2>Bathroom trips</h2>', '<span class="muted">per day</span>', `${bathroomHeadline(rows)}<div class="chart" data-chart="trips" aria-label="Chart of bathroom trips per day"></div>
        <div class="chart-legend"><span><i style="background:var(--bar-neutral)"></i>Trips</span><span><i style="background:var(--blood)"></i>With blood</span>${rows.some(r => r.gas) ? '<span><i style="background:var(--c-gas);border-radius:50%"></i>Gas (one dot each)</span>' : ''}</div>`)}
      ${!sleeps.length ? '' : tCard('sleepchart', '<h2>Sleep</h2>', '<span class="muted">hours asleep</span>', `${sleepHeadline(rows)}<div class="chart" data-chart="sleep" aria-label="Chart of hours slept per night"></div>
        <div class="chart-legend"><span><i style="background:var(--c-sleep)"></i>Hours asleep</span><span><i class="line" style="background:var(--muted)"></i>7-hour line</span></div>`)}
    </div>
    ${!rows.some(r => MACROS.some(([k]) => r[k] != null)) ? '' : tCard('macros', '<h2>Carbs, protein, fat and fibre</h2>', '<span class="muted">average meal rating, 1–10</span>', `${macroHeadline(rows)}<div class="chart" data-chart="food" aria-label="Chart of daily carbs, protein, fat and fibre ratings"></div>
      <div class="chart-legend">${MACROS.map(([, l], i) => `<span><i class="line" style="background:var(--s${i + 1})"></i>${l}</span>`).join('')}</div>`)}
    ${hydrationCard(rows)}
    ${habitsCard(rows)}
    ${cardIf('food', '<h2>Food, drinks and next-day symptoms</h2>', '', triggerTable(rows))}
    ${mealSymptomCard()}
    ${cardIf('timing', '<h2>Meal and medicine timing</h2>', '', [afterMealStats(rows), timingTable(rows)].filter(x => !isEmptyBody(x)).join(''))}
    ${cardIf('sleep', '<h2>Sleep and next-day symptoms</h2>', '', sleepTable(rows))}
    ${cardIf('tod', '<h2>Time of day</h2>', '<span class="muted">when symptoms show up</span>', timeOfDayBlock(rows))}
    ${!hasAny ? '' : `<section class="card"><details data-key="dailyTable" ${S.open.dailyTable ? 'open' : ''}><summary class="section-title" style="cursor:pointer">Daily numbers</summary>${dailyTable(rows)}</details></section>`}
  </div>`;
}
// The strongest next-day patterns from food and drinks, timing and sleep, each linking to its card.
// Ranked by how sure we are, then by size. Alcohol and smoking are never described as helping.
function topPatterns(rows) {
  const m = nextDayMetric(), rank = { 'Strong pattern': 3, 'Likely pattern': 2, 'Early hint': 1 };
  const groups = [['food', 'Food and drinks', patternData(rows, triggerTests())], ['timing', 'Meal and medicine timing', patternData(rows, timingTests())], ['sleep', 'Sleep', patternData(rows, sleepTests(rows), true)]];
  const found = [];
  for (const [card, name, res] of groups) for (const o of res.out) {
    const cls = impactClass(o.d, m.flat);
    if (cls === 'flat' || (cls === 'down' && o.noPraise)) continue;
    const conf = confidence(o.n, o.d, m.scale);
    found.push({ card, name, o, cls, conf, r: rank[conf] * 100 + Math.abs(o.d) });
  }
  return found.sort((a, b) => b.r - a.r).slice(0, 3).map(f => Object.assign(f, { text: f.cls === 'up' ? m.worse(f.o) : m.better(f.o) }));
}
// The last 7 days next to the 7 before, in plain words and a few numbers.
function weekCard() {
  const rows = trendRows(7), prev = trendRows(7, addDays(today(), -7)), def = scoreDef(), st = D().settings;
  const range = `${fmtDay(rows[0].date)} to ${fmtDay(today())}`;
  if (rows.filter(r => hasEntries(r.day)).length < 3) return '';
  const sc = rows.filter(r => r.score != null).map(r => r.score), psc = prev.filter(r => r.score != null).map(r => r.score);
  const avg = round1(mean(sc)), pavg = round1(mean(psc)), d = avg != null && pavg != null ? round1(avg - pavg) : null;
  const calm = rows.filter(r => r.score != null && band(r.score).i === 0).length;
  const bmDays = rows.filter(r => r.bmLogged), blood = rows.filter(r => r.blood).length;
  const sleeps = rows.filter(r => r.sleep != null).map(r => r.sleep), waters = rows.filter(r => r.water).map(r => r.water);
  const drinks = rows.reduce((a, r) => a + r.drinks, 0), cigs = rows.reduce((a, r) => a + r.cigs, 0), goal = st.waterGoal || 8;
  const { n: due, taken } = doseRate(rows);
  const words = [];
  if (avg != null) words.push(d == null ? `Average ${def.short} this week: ${fmtNum(avg)}.` : d <= -1 ? `A calmer week than the one before: average ${def.short} ${fmtNum(avg)}, down from ${fmtNum(pavg)}.` : d >= 1 ? `A harder week than the one before: average ${def.short} ${fmtNum(avg)}, up from ${fmtNum(pavg)}.` : `About the same as the week before: average ${def.short} ${fmtNum(avg)}.`);
  if (sc.length) words.push(`${calm} calm ${plural(calm, 'day', 'days')} out of ${sc.length} scored.`);
  if (bmDays.length) words.push(blood ? `Blood on ${blood} ${plural(blood, 'day', 'days')}.` : 'No blood this week.');
  const tile = (label, value, sub) => (value === '–' ? '' : `<div class="tile"><span class="lbl">${label}</span><b>${value}</b><small>${sub || '&nbsp;'}</small></div>`);
  const arrow = d == null ? '' : d <= -0.5 ? ` · down ${fmtNum(Math.abs(d))}` : d >= 0.5 ? ` · up ${fmtNum(d)}` : ' · about the same';
  const b = avg != null ? band(avg) : null;
  const tiles = [
    tile(`Average ${def.short}`, avg != null ? `${fmtNum(avg)} <span class="band b${b.i}">${b.label}</span>` : '–', avg != null ? `last week ${pavg != null ? fmtNum(pavg) : '–'}${arrow}` : ''),
    tile('Calm days', sc.length ? `${calm}` : '–', sc.length ? `of ${sc.length} scored` : ''),
    tile('Bathroom trips', bmDays.length ? `${fmtNum(round1(mean(bmDays.map(r => r.trips))))}` : '–', bmDays.length ? `a day · blood on ${blood} ${plural(blood, 'day', 'days')}` : ''),
    tile('Sleep', sleeps.length ? fmtDur(mean(sleeps) * 60) : '–', sleeps.length ? `average, ${sleeps.length} ${plural(sleeps.length, 'night', 'nights')}` : ''),
    due ? tile('Doses taken', `${Math.round((taken / due) * 100)}%`, `${taken} of ${due} logged`) : '',
    waters.length ? tile('Water', fmtNum(round1(mean(waters))), `glasses a day · goal ${goal}`) : '',
    st.showAlcohol !== false && drinks ? tile('Alcohol', String(drinks), `${plural(drinks, 'drink', 'drinks')} this week`) : '',
    st.showSmoking !== false && cigs ? tile('Smoking', String(cigs), `${plural(cigs, 'cigarette', 'cigarettes')} this week`) : '',
  ].join('');
  return tCard('week', '<h2>Your week</h2>', `<span class="muted">${range}</span>`, `${words.length ? `<p class="headline">${esc(words.join(' '))}</p>` : ''}<div class="tiles week-tiles">${tiles}</div>`);
}
function standOutCard(rows) {
  const top = topPatterns(rows);
  if (!top.length) return '';
  const body = `<ul class="standout">${top.map(f => `<li class="${f.cls}"><span class="conf">${f.conf}</span><p>${esc(f.text)}</p><button type="button" class="link-btn" data-act="jumpCard" data-k="${f.card}">See ${f.name.toLowerCase()} ${icon('right')}</button></li>`).join('')}</ul>
      <p class="hint" style="margin-top:8px">Patterns in your own log, not proof of cause. Talk to your doctor before changing food or medicines.</p>`;
  return tCard('standout', '<h2>What stands out</h2>', '<span class="muted">next-day patterns</span>', body);
}
// A Trends card that can fold away. Folded cards are remembered on this device.
function tCard(key, title, sub, body, cls = '') {
  const folded = (D().settings.foldedTrends || []).includes(key);
  const head = title.replace(/^<h2>(.*)<\/h2>$/, (_, t) => `<h2><button type="button" class="fold-head" data-act="foldCard" data-k="${key}" aria-expanded="${!folded}">${t}${icon('right')}</button></h2>`);
  return `<section class="card tcard ${folded ? 'folded' : ''} ${cls}" id="tr-${key}"><div class="card-head">${head}${folded ? '' : sub}</div>${folded ? '' : body}</section>`;
}
function periodCompare(rows) {
  if (!D().settings.trackCycle) return '';
  const on = rows.filter(r => r.flow && r.score != null).map(r => r.score), off = rows.filter(r => !r.flow && r.score != null).map(r => r.score);
  if (on.length < 3 || off.length < 3) return '';
  return `<p class="hint" style="margin-top:8px">Average ${scoreDef().short} on period days: <strong>${fmtNum(round1(mean(on)))}</strong> · other days: <strong>${fmtNum(round1(mean(off)))}</strong></p>`;
}
// ---------- "what goes with what": shared helpers ----------
const median = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const capFirst = t => t.charAt(0).toUpperCase() + t.slice(1);
// How sure we are, in words. `scale` lifts small scales (0–3) to match differences on 0–10 or the score.
function confidence(n, d, scale = 1) {
  const a = Math.abs(d) * scale;
  return n >= 10 && a >= 1.5 ? 'Strong pattern' : n >= 5 && a >= 0.8 ? 'Likely pattern' : 'Early hint';
}
// Compares a value between units where a test is true and where it isn't. Each unit is { value, ...features }.
// A test only compares units it applies to, and needs 10+ of them with 3+ on each side.
// "usual" is the median value; worseK/betterK count how often the value was above/below it.
function compareUnits(units, tests) {
  const usual = median(units.map(u => u.value)), out = [];
  let usable = 0;
  for (const t of tests) {
    const pool = units.filter(u => t.applies(u));
    usable = Math.max(usable, pool.length);
    const yes = pool.filter(t.has).map(u => u.value), no = pool.filter(u => !t.has(u)).map(u => u.value);
    if (yes.length < 3 || no.length < 3 || pool.length < 10) continue;
    const a = mean(yes), c = mean(no);
    out.push({ label: t.label, say: t.say || `after ${t.label.toLowerCase()}`, noPraise: !!t.noPraise, n: yes.length, a, c, d: a - c, worseK: yes.filter(v => v > usual).length, betterK: yes.filter(v => v < usual).length });
  }
  return { usable, out: out.sort((x, y) => y.d - x.d) };
}
// For each test: the score the day after it happened vs the day after it didn't.
// sameDay compares with the row's own score (used for sleep, which is stored on the morning the night ends).
function patternData(rows, tests, sameDay = false) {
  const units = [];
  rows.forEach((r, i) => { const t = sameDay ? r : rows[i + 1]; if (t && t.score != null) units.push(Object.assign({}, r, { value: t.score })); });
  return compareUnits(units, tests);
}
const signed = d => `${d > 0 ? '+' : d < 0 ? '−' : ''}${fmtNum(Math.abs(round1(d)))}`;
// Colour follows the rounded value people see, so a displayed +0.5 is never grey.
const impactClass = (d, flat = 0.5) => { const r = round1(d); return r >= flat ? 'up' : r <= -flat ? 'down' : 'flat'; };
// How a comparison is worded and drawn: next-day score, or a symptom a few hours after meals.
function nextDayMetric() {
  const s = scoreDef().short;
  const often = (o, k, word, fallback) => (k * 2 > o.n ? `${word} than usual ${k} of ${o.n} times` : fallback);
  return {
    low: `Lower next-day ${s}`, high: `Higher next-day ${s}`, col: `Next-day ${s}`, other: 'Other days', unit: ['day', 'days'], flat: 0.5, scale: 1, minMax: 2,
    tip: o => `${o.label}\nNext-day ${s}: ${fmtNum(round1(o.a))} after (${o.n} ${plural(o.n, 'day', 'days')})\nOther days: ${fmtNum(round1(o.c))}`,
    worse: o => `${capFirst(o.say)}, your next day was ${often(o, o.worseK, 'rougher', 'a bit rougher on average')}.`,
    better: o => `${capFirst(o.say)}, your next day was ${often(o, o.betterK, 'calmer', 'a bit calmer on average')}.`,
  };
}
// Diverging bars: right and red = higher (worse), left and green = lower (better), grey = a small difference.
function impactChart(list, m) {
  const max = Math.max(m.minMax, ...list.map(o => Math.abs(o.d)));
  const rows = list.map(o => {
    const w = (Math.abs(o.d) / max) * 42, up = o.d >= 0;
    const bar = `${up ? 'left' : 'right'}:50%;width:${w}%`, val = `${up ? 'left' : 'right'}:calc(50% + ${w}% + 6px)`, tip = m.tip(o);
    return `<div class="impact-row" role="listitem" data-tip="${esc(tip)}" aria-label="${esc(tip.replace(/\n/g, '. '))}">
      <div class="impact-label"><span>${esc(o.label)}</span><span class="n">${o.n} ${plural(o.n, m.unit[0], m.unit[1])}</span></div>
      <div class="impact-track"><span class="impact-bar ${impactClass(o.d, m.flat)}" style="${bar}"></span><span class="impact-val" style="${val}">${signed(o.d)}</span></div>
    </div>`;
  }).join('');
  return `<div class="impact" role="list">${rows}</div>
    <div class="impact-axis" aria-hidden="true"><span>← ${m.low}</span><span>${m.high} →</span></div>
    <div class="chart-legend"><span><i style="background:var(--lvl-3)"></i>Worse after</span><span><i style="background:var(--lvl-0)"></i>Better after</span><span><i style="background:var(--bar-neutral)"></i>Little difference</span></div>`;
}
// One or two plain sentences: the clearest worse pattern and the clearest better one, each with how sure we are.
// Alcohol and smoking are never described as helping.
function patternHeadline(out, m, none) {
  const conf = o => `<span class="conf">${confidence(o.n, o.d, m.scale)}</span>`;
  const worst = out.find(o => impactClass(o.d, m.flat) === 'up');
  const best = out.slice().reverse().find(o => impactClass(o.d, m.flat) === 'down' && !o.noPraise);
  const lines = [];
  if (worst) lines.push(`${conf(worst)}${m.worse(worst)}`);
  if (best) lines.push(`${conf(best)}${m.better(best)}`);
  return (lines.length ? lines : [none]).map(l => `<p class="headline">${l}</p>`).join('');
}
function resultBlock(key, res, m, o) {
  if (res.usable < 10) return `<p class="empty">${o.emptyMsg}</p>`;
  if (!res.out.length) return `<p class="empty">${o.noneMsg}</p>`;
  const out = res.out, top = out.slice().sort((x, y) => Math.abs(y.d) - Math.abs(x.d)).slice(0, 8).sort((x, y) => y.d - x.d);
  const table = `<div class="tbl-wrap" style="margin-top:10px"><table class="tbl"><thead><tr><th>${o.heading}</th><th>${capFirst(m.unit[1])}</th><th>${m.col}</th><th>${m.other}</th><th>Difference</th></tr></thead><tbody>
    ${out.map(x => `<tr><td>${esc(x.label)}</td><td>${x.n}</td><td>${fmtNum(round1(x.a))}</td><td>${fmtNum(round1(x.c))}</td><td class="${{ up: 'delta-up', down: 'delta-down', flat: '' }[impactClass(x.d, m.flat)]}">${signed(x.d)}</td></tr>`).join('')}
  </tbody></table></div>`;
  return `${patternHeadline(out, m, o.headlineNone)}
    ${impactChart(top, m)}
    ${out.length > top.length ? `<p class="hint" style="margin-top:6px">Showing the ${top.length} biggest differences. The table has all ${out.length}.</p>` : ''}
    <details class="more-table" data-key="${key}" ${S.open[key] ? 'open' : ''}><summary>Show as a table</summary>${table}</details>
    <p class="hint" style="margin-top:8px">${o.note}</p>`;
}
function patternBlock(key, rows, tests, o) { return resultBlock(key, patternData(rows, tests, o.sameDay), nextDayMetric(), o); }
// Food tests shared by the next-day chart and the "a few hours later" chart.
function foodTests(applies) {
  const st = D().settings, tags = FOOD_TAGS.concat(st.customTags || []).filter(t => !(t === 'Alcohol' && st.showAlcohol !== false));
  return tags.map(t => ({ label: tagLabel(t), say: `after meals tagged “${tagLabel(t)}”`, noPraise: t === 'Alcohol', has: r => r.tags.has(t), applies }))
    .concat(MACROS.map(([k, l]) => ({ label: `A lot of ${l.toLowerCase()} (6+)`, say: `after meals with a lot of ${l.toLowerCase()}`, has: r => r[k] != null && r[k] >= 6, applies })));
}
function triggerTests() {
  const ate = r => r.tags.size || MACROS.some(([k]) => r[k] != null) || r.drinks || r.cigs;
  const st = D().settings, tests = foodTests(ate);
  if (st.showAlcohol !== false) tests.push({ label: 'Any alcohol', say: 'after drinking alcohol', noPraise: true, has: r => r.drinks > 0 || r.tags.has('Alcohol'), applies: ate }, { label: '3 or more drinks', say: 'after 3 or more drinks', noPraise: true, has: r => r.drinks >= 3, applies: ate });
  if (st.showSmoking !== false) tests.push({ label: 'Smoked', say: 'after smoking', noPraise: true, has: r => r.cigs > 0, applies: ate });
  const goal = st.waterGoal || 8, drank = r => r.water > 0;
  tests.push({ label: `Below your water goal (under ${goal} glasses)`, say: 'after drinking less water than your goal', noPraise: true, has: r => r.water < goal, applies: drank },
    { label: '2 or fewer glasses of water', say: 'after days with 2 or fewer glasses of water', noPraise: true, has: r => r.water <= 2, applies: drank });
  return tests;
}
function triggerTable(rows) {
  return patternBlock('tblFood', rows, triggerTests(), {
    heading: 'What you had',
    emptyMsg: 'Keep logging meals and symptoms for a couple of weeks. This then compares your next-day score after different foods.',
    noneMsg: 'Not enough tagged meals yet. Add tags and food ratings when you log meals.',
    headlineNone: 'No food or drink clearly stands out yet.',
    note: 'Patterns in your own log, not proof that a food causes symptoms. Talk to your doctor or dietitian before cutting foods out.',
  });
}
function timingTests() {
  const meals2 = r => r.mealCount >= 2, meals1 = r => r.mealCount >= 1, doses = r => r.hadDoses;
  return [
    { label: 'A gap of 5+ hours between meals', say: 'after a gap of 5+ hours between meals', has: r => r.gapMax >= 300, applies: meals2 },
    { label: 'First meal after 11 AM', say: 'after a late first meal (after 11 AM)', has: r => r.firstMeal >= 660, applies: meals1 },
    { label: 'Ate within 2 hours of bed (or after 9 PM)', say: 'after eating close to bedtime', has: r => r.lateMeal === true, applies: r => r.lateMeal != null },
    { label: 'Skipped a scheduled dose', say: 'after a skipped dose', has: r => r.missed, applies: doses },
    { label: 'A dose taken 2+ hours late', say: 'after a dose taken 2+ hours late', has: r => r.late, applies: doses },
    { label: 'A medicine taken against its food instructions', say: 'after taking a medicine against its food instructions', has: r => r.foodOff, applies: r => r.hadDoses && r.mealCount >= 1 },
    { label: 'Uneven gap between doses of the same medicine', say: 'after uneven gaps between doses', has: r => r.uneven, applies: doses },
  ];
}
function timingTable(rows) {
  return patternBlock('tblTiming', rows, timingTests(), {
    heading: 'What happened',
    emptyMsg: 'Keep logging meals, doses and symptoms for a couple of weeks. This then shows whether meal gaps or dose timing line up with a higher score the next day.',
    noneMsg: 'No clear timing patterns yet. Keep logging meals and doses with their times.',
    headlineNone: 'Meal and dose timing don’t clearly change how your next day goes yet.',
    note: '“Against its food instructions” means a “with food” medicine taken more than an hour from a meal, or an “empty stomach” one taken within an hour of eating. Patterns, not proof: talk to your doctor before changing when you take medicines.',
  });
}
// Each night is compared with the score of the day that follows it, which is the day the night is stored on.
function usualBedtime(rows) {
  const beds = rows.filter(r => r.sl).map(r => r.sl.bed).sort((a, b) => a - b);
  return beds.length ? beds[Math.floor(beds.length / 2)] : null;
}
function sleepTests(rows) {
  const usual = usualBedtime(rows), has = r => !!r.sl;
  return [
    { label: 'Under 6 hours asleep', say: 'after nights under 6 hours', has: r => r.sl.total < 360, applies: has },
    { label: 'Under 7 hours asleep', say: 'after nights under 7 hours', has: r => r.sl.total < 420, applies: has },
    { label: 'Took 30+ minutes to fall asleep', say: 'after taking 30+ minutes to fall asleep', has: r => r.sl.latency >= 30, applies: has },
    { label: 'Woke from pain or other reasons (not the bathroom)', say: 'after nights you woke from pain or other reasons', has: r => r.sl.wakeOther >= 1, applies: has },
    { label: 'Poor sleep quality (1–2 out of 5)', say: 'after poor-quality sleep', has: r => r.sl.quality <= 2, applies: r => has(r) && r.sl.quality != null },
    { label: 'Woke up drowsy (3 or less out of 10)', say: 'after waking up drowsy', has: r => r.sl.morning <= 3, applies: r => has(r) && r.sl.morning != null },
    { label: 'Went to bed after midnight', say: 'after going to bed after midnight', has: r => r.sl.bed >= 0, applies: has },
    { label: 'Bedtime an hour or more off your usual', say: 'after a bedtime an hour or more off your usual', has: r => Math.abs(r.sl.bed - usual) >= 60, applies: r => has(r) && usual != null },
  ];
}
function sleepTable(rows) {
  const nights = rows.filter(r => r.sl), usual = usualBedtime(rows), tests = sleepTests(rows);
  const intro = usual != null && nights.length >= 5 ? `<p class="hint" style="margin-bottom:8px">Your usual bedtime is around ${fmtTime(fromMin(usual))}.</p>` : '';
  return intro + patternBlock('tblSleep', rows, tests, {
    heading: 'The night before', sameDay: true,
    emptyMsg: 'Keep logging your nights and symptoms for a couple of weeks. This then compares your score after different kinds of nights.',
    noneMsg: 'No clear sleep patterns yet. Keep logging your nights, including quality and how you feel on waking.',
    headlineNone: 'Your sleep doesn’t clearly change how your next day goes yet.',
    note: 'Each night is compared with your score the day after it. Bathroom trips at night both break up sleep and add to the score, so a rough night and a higher score can go together for that reason alone. That is why the wake-up row leaves bathroom trips out.',
  });
}

// ---------- symptoms a few hours after meals (from check-ins) ----------
const SYMPTOMS = { bloating: ['Bloating', 3], pain: ['Belly pain', 10], nausea: ['Nausea', 3] };
function symptomPicker() {
  const cur = S.mealSym || 'bloating';
  return `<div class="segbtns" role="group" aria-label="Symptom">${Object.entries(SYMPTOMS).map(([k, [l]]) => `<button type="button" data-act="mealSym" data-k="${k}" aria-pressed="${k === cur}">${l}</button>`).join('')}</div>`;
}
// Offers only symptoms that have a result, and leaves the card out if none do.
function mealSymptomCard() {
  const was = S.mealSym || 'bloating', keys = [was].concat(Object.keys(SYMPTOMS).filter(k => k !== was));
  for (const k of keys) {
    S.mealSym = k;
    const body = mealSymptomBlock();
    if (!isEmptyBody(body)) return tCard('meals', '<h2>Meals and symptoms a few hours later</h2>', symptomPicker(), body);
  }
  S.mealSym = was;
  return '';
}
// Each check-in is a unit: the symptom it recorded, and what was eaten 2–6 hours before it.
function mealSymptomBlock() {
  const sym = S.mealSym || 'bloating', [name, max] = SYMPTOMS[sym], lower = name.toLowerCase(), units = [];
  for (let d = addDays(today(), -(S.trendDays - 1)); d <= today(); d = addDays(d, 1)) {
    const day = D().days[d];
    if (!day) continue;
    for (const c of day.checkins || []) {
      const ct = toMin(c.t);
      if (ct == null || typeof c[sym] !== 'number') continue;
      const meals = (day.meals || []).filter(x => { const g = toMin(x.t) == null ? -1 : ct - toMin(x.t); return g >= 120 && g <= 360; });
      if (!meals.length) continue;
      const u = { value: c[sym], tags: new Set(meals.flatMap(x => x.tags || [])) };
      for (const [k] of MACROS) { const v = meals.map(x => x[k]).filter(n => typeof n === 'number'); u[k] = v.length ? Math.max(...v) : null; }
      units.push(u);
    }
  }
  const often = (o, k, word, fallback) => (k * 2 > o.n ? `${word} than usual ${k} of ${o.n} times` : fallback);
  const m = {
    low: `Less ${lower} later`, high: `More ${lower} later`, col: `${name} later`, other: 'After other meals', unit: ['check-in', 'check-ins'],
    flat: max === 3 ? 0.3 : 0.5, scale: max === 3 ? 3 : 1, minMax: max === 3 ? 1 : 2,
    tip: o => `${o.label}\n${name} a few hours later: ${fmtNum(round1(o.a))} (${o.n} ${plural(o.n, 'check-in', 'check-ins')})\nAfter other meals: ${fmtNum(round1(o.c))}`,
    worse: o => `A few hours ${o.say}, your ${lower} was ${often(o, o.worseK, 'worse', 'a bit worse on average')}.`,
    better: o => `A few hours ${o.say}, your ${lower} was ${often(o, o.betterK, 'milder', 'a bit milder on average')}.`,
  };
  return resultBlock('tblMealSym', compareUnits(units, foodTests(() => true)), m, {
    heading: 'What you had',
    emptyMsg: `Check in a few times a day, including 2–6 hours after meals, for a couple of weeks. This then shows which foods are followed by more ${lower} a few hours later.`,
    noneMsg: 'Not enough tagged meals before your check-ins yet. Add tags and food ratings when you log meals.',
    headlineNone: `No food clearly changes your ${lower} a few hours later yet.`,
    note: `Uses check-ins 2–6 hours after a meal. ${max === 3 ? 'None is 0 and severe is 3.' : 'Belly pain is 0–10.'} Patterns, not proof.`,
  });
}

// ---------- time of day ----------
const BLOCKS = [[0, 360, 'Night'], [360, 540, 'Early morning'], [540, 720, 'Late morning'], [720, 1020, 'Afternoon'], [1020, 1260, 'Evening'], [1260, 1440, 'Late evening']];
const blockOf = m => (m == null ? -1 : BLOCKS.findIndex(([a, b]) => m >= a && m < b));
const blockRange = ([a, b]) => `${fmtTime(fromMin(a))}–${fmtTime(fromMin(b % 1440))}`;
function todRows(items) {
  return `<div class="tod">${items.map(x => `<div class="tod-row" data-tip="${esc(x.tip)}"><span class="tod-label">${x.label}<small>${x.sub}</small></span><span class="tod-track">${x.bars.map(([w, cls]) => `<i class="tod-bar ${cls}" style="width:${w}%"></i>`).join('')}</span><span class="tod-val">${x.val}</span></div>`).join('')}</div>`;
}
function timeOfDayBlock(rows) {
  let html = '';
  // bathroom trips by time of day
  const days = rows.filter(r => ((r.day && r.day.bm) || []).some(b => toMin(b.t) != null)), counts = BLOCKS.map(() => ({ all: 0, urgent: 0 }));
  for (const r of days) for (const b of r.day.bm || []) { const i = blockOf(toMin(b.t)); if (i >= 0) { counts[i].all++; if (b.urgency) counts[i].urgent++; } }
  if (days.length >= 5) {
    const per = counts.map(c => c.all / days.length), maxPer = Math.max(...per, 0.1), top = per.indexOf(Math.max(...per));
    html += `<p class="headline">Most of your bathroom trips happen in the <strong>${BLOCKS[top][2].toLowerCase()}</strong> (${blockRange(BLOCKS[top])}): about ${fmtNum(round1(per[top]))} a day.</p>`;
    html += `<p class="sublbl" style="margin:4px 0 6px">Bathroom trips, average per day</p>` + todRows(BLOCKS.map((bk, i) => {
      const all = (per[i] / maxPer) * 100, urg = counts[i].all ? (counts[i].urgent / counts[i].all) * all : 0;
      return { label: bk[2], sub: blockRange(bk), val: fmtNum(round1(per[i])), bars: [[urg, 'urgent'], [all - urg, 'neutral']], tip: `${bk[2]} (${blockRange(bk)})\n${fmtNum(round1(per[i]))} trips a day${counts[i].urgent ? `, ${counts[i].urgent} urgent in total` : ''}` };
    })) + `<div class="chart-legend"><span><i style="background:var(--warn)"></i>Urgent</span><span><i style="background:var(--bar-neutral)"></i>Other trips</span></div>`;
  }
  // a check-in symptom by time of day
  const sym = S.mealSym || 'bloating', [name, max] = SYMPTOMS[sym], sums = BLOCKS.map(() => []);
  for (const r of rows) for (const c of (r.day && r.day.checkins) || []) { const i = blockOf(toMin(c.t)); if (i >= 0 && typeof c[sym] === 'number') sums[i].push(c[sym]); }
  const avgs = sums.map(v => (v.length >= 3 ? mean(v) : null)), have = avgs.filter(v => v != null);
  if (have.length >= 2) html += `<div class="card-head" style="margin:18px 0 8px"><span class="sublbl">${name} from your check-ins</span>${symptomPicker()}</div>`;
  if (have.length >= 2) {
    const hi = avgs.indexOf(Math.max(...have)), lo = avgs.indexOf(Math.min(...have)), flat = max === 3 ? 0.3 : 0.5;
    html += avgs[hi] - avgs[lo] >= flat
      ? `<p class="headline">${name} tends to be worst in the <strong>${BLOCKS[hi][2].toLowerCase()}</strong> and mildest in the <strong>${BLOCKS[lo][2].toLowerCase()}</strong>.</p>`
      : `<p class="headline">${name} is about the same at different times of day.</p>`;
    html += todRows(BLOCKS.map((bk, i) => ({ label: bk[2], sub: blockRange(bk), val: avgs[i] == null ? '–' : max === 3 ? SEVERITY[Math.round(avgs[i])] : `${fmtNum(round1(avgs[i]))}/10`, bars: [[avgs[i] == null ? 0 : (avgs[i] / max) * 100, 'sym']], tip: `${bk[2]} (${blockRange(bk)})\n${avgs[i] == null ? 'Fewer than 3 check-ins' : `${name}: ${fmtNum(round1(avgs[i]))} on average (${sums[i].length} check-ins)`}` })));
  }
  return html;
}

// ---------- plain-word headlines for the main charts ----------
function scoreHeadline(rows) {
  const sc = rows.filter(r => r.score != null);
  if (sc.length < 3) return '<p class="headline">Log bathroom trips and check-ins on a few more days to see how things are going.</p>';
  const word = i => ['quiet', 'mild', 'moderate', 'high'][i], cut = addDays(today(), -7);
  const recent = sc.filter(r => r.date > cut), earlier = sc.filter(r => r.date <= cut);
  let text;
  if (recent.length >= 2 && earlier.length >= 3) {
    const r = band(mean(recent.map(x => x.score))).i, e = band(mean(earlier.map(x => x.score))).i;
    text = r < e ? `Your symptoms have eased: mostly <strong>${word(r)}</strong> over the last week, down from ${word(e)} before that.`
      : r > e ? `Your symptoms have picked up: mostly <strong>${word(r)}</strong> over the last week, up from ${word(e)} before that.`
      : `Fairly steady: mostly <strong>${word(r)}</strong> over the last week, about the same as before.`;
  } else text = `Mostly <strong>${word(band(mean(sc.map(x => x.score))).i)}</strong> over this period.`;
  let streak = 0;
  for (let i = rows.length - 1; i >= 0; i--) { const r = rows[i]; if (r.score == null) { if (r.date === today()) continue; break; } if (band(r.score).i === 0) streak++; else break; }
  if (streak >= 3) text += ` ${streak} calm days in a row.`;
  return `<p class="headline">${text}</p>`;
}
function bathroomHeadline(rows) {
  const bm = rows.filter(r => r.bmLogged);
  if (!bm.length && !rows.some(r => r.gas)) return '';
  const bloodDays = bm.filter(r => r.blood > 0), last = bloodDays.length ? bloodDays[bloodDays.length - 1].date : null;
  const since = last ? daysBetween(last, today()) : null, nights = rows.filter(r => r.night > 0).length, urges = rows.reduce((a, r) => a + (r.urges || 0), 0);
  const parts = bm.length ? [`About <strong>${fmtNum(round1(mean(bm.map(r => r.trips))))} trips</strong> a day.`] : [];
  if (bm.length) parts.push(bloodDays.length ? `Blood on ${bloodDays.length} of ${bm.length} days${since >= 3 ? `, none in the last ${since} days` : ''}.` : 'No blood in this period.');
  if (nights) parts.push(`Woke for the bathroom on ${nights} ${plural(nights, 'night', 'nights')}.`);
  const gas = rows.reduce((a, r) => a + (r.gas || 0), 0), gasToo = rows.reduce((a, r) => a + ((r.day && r.day.bm) || []).filter(b => b.gas).length, 0);
  if (urges || gas) parts.push(`Plus ${[urges ? `${urges} ${plural(urges, 'urge', 'urges')} where nothing came` : '', gas ? `passed gas ${gas} ${plural(gas, 'time', 'times')}` : ''].filter(Boolean).join(', and ')}.`);
  if (gasToo) parts.push(`Gas with ${gasToo} ${plural(gasToo, 'trip', 'trips')}.`);
  return `<p class="headline">${parts.join(' ')}</p>`;
}
function sleepHeadline(rows) {
  const n = rows.filter(r => r.sleep != null);
  if (!n.length) return '';
  const short = n.filter(r => r.sleep < 6).length;
  return `<p class="headline">You slept <strong>${fmtDur(mean(n.map(r => r.sleep)) * 60)}</strong> on an average night${short ? `. ${short} ${plural(short, 'night was', 'nights were')} under 6 hours` : ''}.</p>`;
}
function macroHeadline(rows) {
  const words = ['hardly any', 'a little', 'some', 'a lot of', 'mostly'], parts = [];
  for (const [k, l] of MACROS) {
    const v = rows.map(r => r[k]).filter(x => x != null);
    if (v.length) parts.push(`${words[Math.min(4, Math.floor((mean(v) - 1) / 2))]} ${l.toLowerCase()}`);
  }
  if (!parts.length) return '';
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
  return `<p class="headline">On a typical day, your meals had ${list}.</p>`;
}
// How soon bathroom trips follow meals: a common IBD pattern (the gut speeds up after eating).
function afterMealStats(rows) {
  let withMeal = 0, soon = 0, sum = 0;
  const gaps = [];
  for (const r of rows) {
    if (!r.day) continue;
    const eats = (r.day.meals || []).filter(x => x.type !== 'Drink').map(x => toMin(x.t)).filter(m => m != null);
    for (const b of r.day.bm || []) {
      if (b.night) continue;
      const t = toMin(b.t), before = eats.filter(m => m <= t);
      if (!before.length) continue;
      const d = t - Math.max(...before);
      if (d > 240) continue;
      withMeal++; if (d <= 60) { soon++; sum += d; }
    }
    if (r.gapMax != null) gaps.push(r.gapMax);
  }
  const parts = [];
  if (withMeal >= 10) parts.push(`About <strong>${Math.round((soon / withMeal) * 10)} in 10</strong> of your daytime bathroom trips came within an hour of eating${soon ? `, usually about ${Math.round(sum / soon)} minutes after` : ''}.`);
  if (gaps.length >= 5) parts.push(`Your longest gap between meals was about ${fmtDur(mean(gaps))} on an average day.`);
  return parts.length ? `<p class="headline">${parts.join(' ')}</p>` : '';
}
function dailyTable(rows) {
  const r = rows.slice().reverse().filter(x => x.score != null || x.bmLogged || x.sleep != null || x.drinks || x.cigs || MACROS.some(([k]) => x[k] != null));
  if (!r.length) return '<p class="empty" style="margin-top:8px">Nothing logged in this period.</p>';
  const v = x => (x == null ? '–' : fmtNum(round1(x)));
  return `<div class="tbl-wrap" style="margin-top:10px"><table class="tbl"><thead><tr><th>Day</th><th>${scoreDef().short}</th><th>Trips</th><th>With blood</th><th>Sleep</th><th>Carbs</th><th>Protein</th><th>Fat</th><th>Fibre</th><th>Water</th><th>Urges</th><th>Gas</th><th>Bloating</th><th>Nausea</th>${D().settings.showAlcohol !== false ? '<th>Drinks</th>' : ''}${D().settings.showSmoking !== false ? '<th>Cigarettes</th>' : ''}${D().settings.trackCycle ? '<th>Period</th>' : ''}</tr></thead><tbody>
    ${r.map(x => `<tr><td>${fmtDay(x.date)}</td><td>${v(x.score)}</td><td>${x.bmLogged ? x.trips : '–'}</td><td>${!x.bmLogged ? '–' : x.bmQuick ? (x.blood ? 'Yes' : 'No') : x.blood}</td><td>${x.sleep != null ? fmtDur(x.sleep * 60) : '–'}</td><td>${v(x.carbs)}</td><td>${v(x.protein)}</td><td>${v(x.fat)}</td><td>${v(x.fiber)}</td><td>${x.water || '–'}</td><td>${x.urges || '–'}</td><td>${x.gas || '–'}</td><td>${Math.round(x.bloating) ? SEVERITY[Math.round(x.bloating)] : '–'}</td><td>${Math.round(x.nausea) ? SEVERITY[Math.round(x.nausea)] : '–'}</td>${D().settings.showAlcohol !== false ? `<td>${x.drinks}</td>` : ''}${D().settings.showSmoking !== false ? `<td>${x.cigs}</td>` : ''}${D().settings.trackCycle ? `<td>${x.flow ? FLOW[x.flow] : '–'}</td>` : ''}</tr>`).join('')}
  </tbody></table></div>`;
}

/* ---------- charts (plain SVG, drawn at the container's real width) ---------- */
const SHORT_DAY = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
function niceStep(max, count) {
  const raw = max / count, p = Math.pow(10, Math.floor(Math.log10(raw)));
  for (const k of [1, 2, 2.5, 5, 10]) if (k * p >= raw) return k * p;
  return 10 * p;
}
function frame(el, rows, yMax, opts = {}) {
  const W = Math.max(260, el.clientWidth), H = opts.h || (W < 520 ? 170 : 210);
  const m = { l: 30, r: opts.r || 10, t: 10, b: 24 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b, step = iw / rows.length;
  const x = i => m.l + step * (i + 0.5), y = v => m.t + ih - (Math.min(v, yMax) / yMax) * ih;
  const ts = opts.step || niceStep(yMax, 4);
  let g = '';
  for (let v = 0; v <= yMax + 1e-9; v += ts) g += `<line class="${v === 0 ? 'baseline' : 'gridline'}" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${m.l - 6}" y="${y(v) + 3.5}" text-anchor="end">${fmtNum(v)}</text>`;
  const every = Math.max(1, Math.ceil(rows.length / Math.max(2, Math.floor(iw / 64))));
  rows.forEach((r, i) => { if ((rows.length - 1 - i) % every === 0) g += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${SHORT_DAY.format(parseYmd(r.date))}</text>`; });
  const hits = tips => rows.map((r, i) => `<rect class="hit" x="${m.l + step * i}" y="${m.t}" width="${step}" height="${ih}" data-tip="${esc(tips(r))}"/>`).join('');
  return { W, H, m, iw, ih, step, x, y, grid: g, hits };
}
function linePath(rows, key, f, maxGap = 3) {
  let d = '', last = -99;
  rows.forEach((r, i) => {
    if (r[key] == null) return;
    d += `${i - last > maxGap ? 'M' : 'L'}${f.x(i).toFixed(1)},${f.y(r[key]).toFixed(1)}`;
    last = i;
  });
  return d;
}
function topRounded(x, y, w, h, r) {
  r = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
function svgWrap(f, body) { return `<svg width="${f.W}" height="${f.H}" viewBox="0 0 ${f.W} ${f.H}" aria-hidden="true" focusable="false">${body}</svg>`; }
function emptyChart(el, msg) { el.innerHTML = `<div class="chart-empty">${msg}</div>`; }

function chartScore(el, rows) {
  const def = scoreDef(), vals = rows.filter(r => r.score != null).map(r => r.score);
  if (!vals.length) return emptyChart(el, 'Log bathroom trips and evening check-ins to see your score over time.');
  const yMax = Math.min(def.max + 1, Math.max(8, Math.ceil((Math.max(...vals) + 2) / 2) * 2));
  const f = frame(el, rows, yMax, { r: 64, step: niceStep(yMax, 4) });
  const labels = ['Low', 'Mild', 'Moderate', 'High'];
  let bands = '';
  [-0.5, ...def.cuts.map(c => c + 0.5), yMax].forEach((lo, i, arr) => {
    if (i === arr.length - 1 || lo >= yMax) return;
    const top = Math.min(arr[i + 1], yMax), y0 = f.y(top), y1 = f.y(Math.max(0, lo));
    bands += `<rect x="${f.m.l}" y="${y0}" width="${f.iw}" height="${y1 - y0}" style="fill:var(--lvl-${i});fill-opacity:.16"/>`;
    if (y1 - y0 >= 13) bands += `<text x="${f.W - f.m.r + 6}" y="${(y0 + y1) / 2 + 4}">${labels[i]}</text>`;
  });
  const dots = f.step >= 9 ? rows.map((r, i) => (r.score == null ? '' : `<circle cx="${f.x(i)}" cy="${f.y(r.score)}" r="4" style="fill:var(--ink);stroke:var(--surface);stroke-width:2"/>`)).join('') : '';
  const li = rows.reduce((a, r, i) => (r.score != null ? i : a), -1);
  const end = li >= 0 ? `<circle cx="${f.x(li)}" cy="${f.y(rows[li].score)}" r="5.5" style="fill:var(--ink);stroke:var(--surface);stroke-width:2.5"/>` : '';
  const tip = r => `${fmtDay(r.date)}\n${r.score != null ? `${def.short} ${r.score} (${band(r.score).label})` : 'No score'}`;
  const per = D().settings.trackCycle ? rows.map((r, i) => (r.flow ? `<rect x="${f.m.l + f.step * i}" y="${f.m.t}" width="${f.step}" height="${f.ih}" style="fill:var(--c-period);fill-opacity:.18"/>` : '')).join('') : '';
  el.innerHTML = svgWrap(f, `${bands}${per}${f.grid}<path d="${linePath(rows, 'score', f)}" style="fill:none;stroke:var(--ink);stroke-width:2;stroke-linejoin:round;stroke-linecap:round"/>${dots}${end}${f.hits(tip)}`);
}
function chartTrips(el, rows) {
  const max = Math.max(0, ...rows.map(r => r.trips));
  if (!max && !rows.some(r => r.gas)) return emptyChart(el, 'Log bathroom trips to see them here.');
  const yMax = Math.max(4, Math.ceil(max / 2) * 2), f = frame(el, rows, yMax, { step: niceStep(yMax, 4) });
  const w = Math.max(1.5, f.step * 0.62);
  let bars = '';
  rows.forEach((r, i) => {
    if (!r.trips) return;
    const x0 = f.x(i) - w / 2, clean = r.trips - r.blood;
    const yTop = f.y(r.trips), yMid = f.y(clean), base = f.y(0);
    if (r.blood) {
      bars += `<path d="${topRounded(x0, yTop, w, yMid - yTop - (clean ? 1 : 0), 4)}" style="fill:var(--blood)"/>`;
      if (clean) bars += `<rect x="${x0}" y="${yMid + 1}" width="${w}" height="${Math.max(0, base - yMid - 1)}" style="fill:var(--bar-neutral)"/>`;
    } else bars += `<path d="${topRounded(x0, yTop, w, base - yTop, 4)}" style="fill:var(--bar-neutral)"/>`;
  });
  rows.forEach((r, i) => { for (let k = 0; k < Math.min(r.gas || 0, 6); k++) bars += `<circle cx="${f.x(i)}" cy="${f.y(r.trips) - 6 - k * 7}" r="2.6" style="fill:var(--c-gas)"/>`; });
  const tip = r => `${fmtDay(r.date)}\n${r.trips ? `${r.trips} ${plural(r.trips, 'trip', 'trips')}${r.blood ? (r.bmQuick ? ', with blood' : `, ${r.blood} with blood`) : ''}` : r.bmLogged ? 'No trips' : 'Not logged'}${r.gas ? `\nGas ${r.gas} ${plural(r.gas, 'time', 'times')}` : ''}`;
  el.innerHTML = svgWrap(f, `${f.grid}${bars}${f.hits(tip)}`);
}
function chartSleep(el, rows) {
  const vals = rows.filter(r => r.sleep != null).map(r => r.sleep);
  if (!vals.length) return emptyChart(el, 'Log your nights to see how much you sleep.');
  const yMax = Math.max(10, Math.ceil(Math.max(...vals))), f = frame(el, rows, yMax, { step: yMax > 10 ? 4 : 2, r: 30 });
  const w = Math.max(1.5, f.step * 0.62);
  let bars = '';
  rows.forEach((r, i) => { if (r.sleep != null) bars += `<path d="${topRounded(f.x(i) - w / 2, f.y(r.sleep), w, f.y(0) - f.y(r.sleep), 4)}" style="fill:var(--c-sleep)"/>`; });
  const ref = `<line x1="${f.m.l}" x2="${f.W - f.m.r}" y1="${f.y(7)}" y2="${f.y(7)}" style="stroke:var(--muted);stroke-width:1.5;stroke-dasharray:4 4"/><text x="${f.W - f.m.r + 4}" y="${f.y(7) + 4}">7 h</text>`;
  const tip = r => `${fmtDay(r.date)}\n${r.sleep != null ? `Slept ${fmtDur(r.sleep * 60)}` : 'No sleep logged'}`;
  el.innerHTML = svgWrap(f, `${f.grid}${bars}${ref}${f.hits(tip)}`);
}
function chartFood(el, rows) {
  if (!rows.some(r => MACROS.some(([k]) => r[k] != null))) return emptyChart(el, 'Rate carbs, protein, fat and fibre when you log meals to see them here.');
  const f = frame(el, rows, 10, { step: 2, r: 62 });
  let body = '';
  const ends = [];
  MACROS.forEach(([k, label], i) => {
    const color = `var(--s${i + 1})`;
    body += `<path d="${linePath(rows, k, f)}" style="fill:none;stroke:${color};stroke-width:2;stroke-linejoin:round;stroke-linecap:round"/>`;
    if (f.step >= 9) body += rows.map((r, j) => (r[k] == null ? '' : `<circle cx="${f.x(j)}" cy="${f.y(r[k])}" r="4" style="fill:${color};stroke:var(--surface);stroke-width:2"/>`)).join('');
    const li = rows.reduce((a, r, j) => (r[k] != null ? j : a), -1);
    if (li >= 0) ends.push({ label, y: f.y(rows[li][k]), color });
  });
  ends.sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;
  body += ends.map(e => `<text class="end-label" x="${f.W - f.m.r + 6}" y="${e.y + 4}">${e.label}</text>`).join('');
  const tip = r => `${fmtDay(r.date)}\n${!MACROS.some(([k]) => r[k] != null) ? 'No meals rated' : MACROS.map(([k, l]) => `${l} ${r[k] != null ? fmtNum(r[k]) : '–'}`).join(' · ')}`;
  el.innerHTML = svgWrap(f, `${f.grid}${body}${f.hits(tip)}`);
}
// ---------- hydration ----------
// Water against the goal, plus how much was drunk on days with loose or watery stools (which lose fluid).
function hydrationCard(rows) {
  const goal = D().settings.waterGoal || 8, wd = rows.filter(r => r.water > 0);
  if (!wd.length) return '';
  const met = wd.filter(r => r.water >= goal).length, avg = round1(mean(wd.map(r => r.water)));
  const loose = r => ((r.day && r.day.bm) || []).some(b => (b.bristol || 0) >= 6 || (b.watery ?? -1) >= 3);
  const L = wd.filter(loose), O = wd.filter(r => !loose(r)), la = round1(mean(L.map(r => r.water))), oa = round1(mean(O.map(r => r.water)));
  const tip = L.length >= 3 && O.length >= 3
    ? `<p class="hydra-tip">On days with loose or watery stools you drank <strong>${fmtNum(la)} ${plural(la, 'glass', 'glasses')}</strong>, compared with <strong>${fmtNum(oa)}</strong> on other days. ${la < oa - 0.4 ? 'Loose stools lose fluid, so those are the days to drink a little more.' : la > oa + 0.4 ? 'Good: loose stools lose fluid, so drinking more on those days helps.' : 'Loose stools lose fluid, so an extra glass or two on those days helps.'}</p>` : '';
  let run = 0, best = 0;
  for (const r of rows) { run = r.water >= goal ? run + 1 : 0; best = Math.max(best, run); }
  const wk = rows.slice(-7).filter(r => r.water > 0), low = wd.filter(r => r.water <= 2).length;
  const mini = (v, l) => `<div><b>${v}</b><span>${l}</span></div>`;
  return tCard('hydration', '<h2>Hydration</h2>', '<span class="muted">glasses of water a day</span>', `<p class="headline">About <strong>${fmtNum(avg)} ${plural(avg, 'glass', 'glasses')}</strong> a day. You reached your goal of ${goal} on <strong>${met} of ${wd.length} ${plural(wd.length, 'day', 'days')}</strong>.</p>
    <div class="chart chart-sm" data-chart="water" aria-label="Chart of glasses of water per day"></div>
    <div class="chart-legend"><span><i style="background:var(--c-water)"></i>Reached your goal</span><span><i style="background:var(--c-water-soft)"></i>Under your goal</span><span><i class="line" style="background:var(--muted)"></i>Goal (${goal})</span></div>
    ${tip}<div class="mini-stats">${mini(wk.length ? fmtNum(round1(mean(wk.map(r => r.water)))) : '–', 'a day, last 7 days')}${mini(`${best} ${plural(best, 'day', 'days')}`, 'longest run at goal')}${mini(low, 'days with 2 or fewer')}</div>`);
}
// ---------- alcohol and smoking ----------
function habitsCard(rows) {
  const st = D().settings, showA = st.showAlcohol !== false && rows.some(r => r.drinks), showS = st.showSmoking !== false && rows.some(r => r.cigs);
  if (!showA && !showS) return '';
  return tCard('habits', `<h2>${showA && showS ? 'Alcohol and smoking' : showA ? 'Alcohol' : 'Smoking'}</h2>`, '', `${habitsHeadline(rows)}
    ${showA ? '<p class="sublbl chart-title">Alcohol, drinks a day</p><div class="chart chart-sm" data-chart="drinks" aria-label="Chart of alcoholic drinks per day"></div>' : ''}
    ${showS ? '<p class="sublbl chart-title">Smoking, cigarettes a day</p><div class="chart chart-sm" data-chart="cigs" aria-label="Chart of cigarettes per day"></div>' : ''}`);
}
function habitsHeadline(rows) {
  const st = D().settings, parts = [];
  if (st.showAlcohol !== false) {
    const ad = rows.filter(r => r.drinks > 0), total = ad.reduce((a, r) => a + r.drinks, 0);
    parts.push(ad.length ? `Alcohol on ${ad.length} ${plural(ad.length, 'day', 'days')} (${total} ${plural(total, 'drink', 'drinks')} in total).` : '');
  }
  if (st.showSmoking !== false) {
    const sd = rows.filter(r => r.cigs > 0);
    parts.push(sd.length ? `Smoked on ${sd.length} ${plural(sd.length, 'day', 'days')}, about ${fmtNum(round1(mean(sd.map(r => r.cigs))))} a day when you did.` : '');
  }
  if (!rows.some(r => r.drinks || r.cigs)) return '<p class="headline">Use the alcohol and smoking counters on Today to see them here.</p>';
  return `<p class="headline">${parts.join(' ')}</p>`;
}
// One series per chart, bars per day; water also gets a dashed goal line.
function chartCount(el, rows, key, color, unit, empty, goal, metColor) {
  const max = Math.max(0, ...rows.map(r => r[key] || 0));
  if (!max) return emptyChart(el, empty);
  const yMax = Math.max(goal ? goal + 2 : 4, Math.ceil(max / 2) * 2);
  const f = frame(el, rows, yMax, { h: 140, step: niceStep(yMax, 3), r: goal ? 44 : 10 });
  const w = Math.max(1.5, f.step * 0.62);
  let bars = '';
  rows.forEach((r, i) => { const v = r[key] || 0; if (v) bars += `<path d="${topRounded(f.x(i) - w / 2, f.y(v), w, f.y(0) - f.y(v), 4)}" style="fill:${metColor && v >= goal ? metColor : color}"/>`; });
  const ref = goal ? `<line x1="${f.m.l}" x2="${f.W - f.m.r}" y1="${f.y(goal)}" y2="${f.y(goal)}" style="stroke:var(--muted);stroke-width:1.5;stroke-dasharray:4 4"/><text x="${f.W - f.m.r + 4}" y="${f.y(goal) + 4}">Goal ${goal}</text>` : '';
  const tip = r => `${fmtDay(r.date)}\n${r[key] ? `${r[key]} ${plural(r[key], unit[0], unit[1])}` : `None logged`}`;
  el.innerHTML = svgWrap(f, `${f.grid}${bars}${ref}${f.hits(tip)}`);
}
// What a chart shows, in words, for screen readers.
const CHART_UNITS = { water: ['glass', 'glasses'], drinks: ['drink', 'drinks'], cigs: ['cigarette', 'cigarettes'] };
function chartSummary(kind, rows) {
  const stat = k => { const v = rows.filter(r => r[k] != null).map(r => r[k]); return v.length ? { n: v.length, avg: round1(mean(v)), min: Math.min(...v), max: Math.max(...v) } : null; };
  const count = k => { const v = rows.map(r => r[k] || 0); return { total: v.reduce((a, b) => a + b, 0), days: v.filter(Boolean).length }; };
  if (kind === 'score') {
    const x = stat('score'), last = rows.slice().reverse().find(r => r.score != null);
    if (!x) return '';
    return `${x.n} ${plural(x.n, 'day', 'days')} with a score. Average ${fmtNum(x.avg)}, lowest ${fmtNum(x.min)}, highest ${fmtNum(x.max)}.${last ? ` Latest ${last.score} (${band(last.score).label}) on ${fmtDay(last.date)}.` : ''}`;
  }
  if (kind === 'trips') {
    const l = rows.filter(r => r.bmLogged), n = l.reduce((a, r) => a + r.trips, 0), bl = l.filter(r => r.blood).length;
    return `${n} ${plural(n, 'trip', 'trips')} on ${l.length} logged ${plural(l.length, 'day', 'days')}, blood on ${bl}. About ${fmtNum(round1(n / Math.max(1, l.length)))} a day.`;
  }
  if (kind === 'sleep') {
    const x = stat('sleep');
    return x ? `${x.n} ${plural(x.n, 'night', 'nights')} logged. Average ${fmtDur(x.avg * 60)}, shortest ${fmtDur(x.min * 60)}, longest ${fmtDur(x.max * 60)}.` : '';
  }
  if (kind === 'food') {
    const parts = MACROS.map(([k, label]) => { const x = stat(k); return x ? `${label.toLowerCase()} ${fmtNum(x.avg)}` : null; }).filter(Boolean);
    return parts.length ? `Average ratings out of 10: ${parts.join(', ')}.` : '';
  }
  if (CHART_UNITS[kind]) {
    const c = count(kind), u = CHART_UNITS[kind];
    let t = `${c.total} ${plural(c.total, u[0], u[1])} on ${c.days} ${plural(c.days, 'day', 'days')}.`;
    if (kind === 'water') { const g = D().settings.waterGoal || 8, met = rows.filter(r => (r.water || 0) >= g).length; t += ` Goal of ${g} reached on ${met} ${plural(met, 'day', 'days')}.`; }
    return t;
  }
  return '';
}
function chartA11y(el, rows) {
  const base = el.dataset.label || (el.dataset.label = el.getAttribute('aria-label') || 'Chart');
  el._i = null;
  if (!el.querySelector('svg')) { ['role', 'tabindex', 'aria-label'].forEach(a => el.removeAttribute(a)); return; }
  const span = rows.length ? `, ${fmtDay(rows[0].date)} to ${fmtDay(rows[rows.length - 1].date)}` : '';
  el.setAttribute('role', 'img');
  el.tabIndex = 0;
  el.setAttribute('aria-label', `${base}${span}. ${chartSummary(el.dataset.chart, rows)} Each day is listed under Daily numbers. Use the left and right arrow keys to step through the days.`);
}
// Keyboard: left and right arrows (and Home and End) move through the days and show each day's tooltip.
function stepChart(el, key) {
  const hits = [...el.querySelectorAll('.hit')], n = hits.length;
  if (!n) return;
  const i = key === 'Home' ? 0 : key === 'End' || el._i == null ? n - 1 : clamp(el._i + (key === 'ArrowRight' ? 1 : -1), 0, n - 1);
  el._i = i;
  hits.forEach((h, k) => h.classList.toggle('on', k === i));
  placeTip(hits[i], hits[i].dataset.tip);
  const live = $('#chart-live');
  if (live) live.textContent = hits[i].dataset.tip.replace(/\n/g, ', ');
}
function drawCharts() {
  const rows = S.trendData;
  if (!rows) return;
  const fns = {
    score: chartScore, trips: chartTrips, sleep: chartSleep, food: chartFood,
    water: (el, r) => chartCount(el, r, 'water', 'var(--c-water-soft)', ['glass', 'glasses'], 'Log water on Today to see it here.', D().settings.waterGoal || 8, 'var(--c-water)'),
    drinks: (el, r) => chartCount(el, r, 'drinks', 'var(--c-meal)', ['drink', 'drinks'], 'No alcohol logged in this period.'),
    cigs: (el, r) => chartCount(el, r, 'cigs', 'var(--muted)', ['cigarette', 'cigarettes'], 'No smoking logged in this period.'),
  };
  document.querySelectorAll('.chart[data-chart]').forEach(el => { const fn = fns[el.dataset.chart]; if (fn) { fn(el, rows); chartA11y(el, rows); } });
}

/* ---------- sheet infrastructure ---------- */
let sheetCtx = null, sheetOpener = null;
// A way to find the same control again if the page re-rendered while the sheet was open.
function controlSelector(el) {
  const d = Object.entries(el.dataset || {}).filter(([k]) => k !== 'tip');
  if (d.length) return d.map(([k, v]) => `[data-${k.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}="${CSS.escape(v)}"]`).join('');
  return el.id ? '#' + CSS.escape(el.id) : null;
}
function openSheet({ title, body, onSave, onDelete, onInput, onClose, saveLabel = 'Save', closeLabel = 'Done', extraFoot = '' }) {
  const root = $('#sheet');
  // Remember what opened the sheet (unless one sheet is opening another), so focus can go back there.
  const a = document.activeElement;
  if (a && a !== document.body && !root.contains(a)) sheetOpener = { el: a, sel: controlSelector(a) };
  endSheetCtx();
  root.innerHTML = `<div class="scrim" data-act="dismissSheet"></div>
    <form class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" tabindex="-1" novalidate>
      <header class="sheet-head"><span class="grab" aria-hidden="true"></span><h2 id="sheet-title">${esc(title)}</h2><button type="button" class="icon-btn" data-act="closeSheet" aria-label="Close">${icon('x')}</button></header>
      <div class="sheet-body">${body}</div>
      <div class="sheet-ask" role="alert" hidden><strong>Discard what you entered?</strong><span class="grow"></span><button type="button" class="btn small" data-act="keepEditing">Keep editing</button><button type="button" class="btn small danger" data-act="discardSheet">Discard</button></div>
      <footer class="sheet-foot">${onDelete ? '<button type="button" class="btn danger ghost" data-act="sheetDelete">Delete</button>' : ''}${extraFoot}<span class="grow"></span>
        ${onSave ? `<button type="button" class="btn ghost" data-act="closeSheet">Cancel</button><button type="submit" class="btn primary">${esc(saveLabel)}</button>` : `<button type="button" class="btn primary" data-act="closeSheet">${esc(closeLabel)}</button>`}</footer>
    </form>`;
  root.hidden = false;
  document.body.classList.add('sheet-open');
  $('.app').inert = true; // keyboard and screen readers stay inside the sheet
  const form = $('form', root);
  sheetCtx = { onSave, onDelete, onInput, onClose, form, touched: false, start: '', watcher: watchSheet() };
  const ctx = sheetCtx;
  ['pointerdown', 'keydown', 'input'].forEach(n => $('.sheet-body', form).addEventListener(n, e => { if (e.isTrusted) ctx.touched = true; }));
  initSheetSwipe(form);
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (!onSave) return closeSheet();
    if (!form.reportValidity()) return;
    if (SAMPLE) toast('Sample data: this change is shown but not saved.');
    if (onSave(new FormData(form), form) !== false) closeSheet();
  });
  const changed = e => { applyWhen(form); if (onInput) onInput(form, e); };
  form.addEventListener('change', changed);
  form.addEventListener('input', changed);
  applyWhen(form);
  if (onInput) onInput(form, null);
  initWheels(form);
  ctx.start = formState(form);
  syncHistory();
  requestAnimationFrame(() => form.focus({ preventScroll: true }));
}
const formState = form => JSON.stringify([...new FormData(form)].map(([k, v]) => [k, String(v)]));
function sheetDirty() { return !!(sheetCtx && sheetCtx.onSave && sheetCtx.touched && formState(sheetCtx.form) !== sheetCtx.start); }
function isAsking() { return !!sheetCtx && !$('.sheet-ask', sheetCtx.form).hidden; }
function askDiscard(on) {
  if (!sheetCtx) return;
  const f = sheetCtx.form;
  $('.sheet-ask', f).hidden = !on; $('.sheet-foot', f).hidden = on;
  if (on) $('[data-act="keepEditing"]', f).focus({ preventScroll: true }); else f.focus({ preventScroll: true });
}
// Back, Esc, a swipe down or a tap outside: close the form, but ask first if something was entered.
// Back or Esc again while it's asking discards (force). Returns true if the form closed.
function requestCloseSheet(force = false) {
  if (!sheetCtx) return true;
  if (sheetDirty() && !(force && isAsking())) { askDiscard(true); return false; }
  closeSheet();
  return true;
}
// Android's Back button in Chrome goes to a CloseWatcher first, so it closes the form and not the app.
function watchSheet() {
  if (!('CloseWatcher' in window)) return null;
  try {
    const w = new window.CloseWatcher();
    w.oncancel = e => { if (sheetDirty() && !isAsking()) { e.preventDefault(); askDiscard(true); } };
    w.onclose = () => { if (sheetCtx && sheetCtx.watcher === w) closeSheet(); };
    return w;
  } catch (e) { return null; }
}
function endSheetCtx() {
  const c = sheetCtx;
  sheetCtx = null;
  if (!c) return;
  if (c.watcher) c.watcher.destroy();
  if (c.onClose) c.onClose();
}
// Swipe down on the title bar. The rest of the form is left alone, because it scrolls and has time wheels.
function initSheetSwipe(form) {
  const head = $('.sheet-head', form);
  let y0 = null, t0 = 0, dy = 0;
  head.addEventListener('pointerdown', e => {
    if (e.target.closest('button') || window.innerWidth >= 700) return;
    y0 = e.clientY; t0 = Date.now(); dy = 0;
    try { head.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    form.style.transition = 'none';
  });
  head.addEventListener('pointermove', e => { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); form.style.transform = `translateY(${dy}px)`; });
  const end = e => {
    if (y0 == null) return;
    y0 = null;
    const far = e.type === 'pointerup' && (dy > 110 || (dy > 35 && dy / Math.max(1, Date.now() - t0) > 0.5));
    if (far && requestCloseSheet()) return;
    form.style.transition = 'transform .15s ease-out'; form.style.transform = '';
  };
  head.addEventListener('pointerup', end); head.addEventListener('pointercancel', end);
}
/* ---------- Back button ---------- */
// One history step for a tab other than Today, and one more for an open form. Back undoes them in order.
let histAt = 0, histBusy = false, histQueued = false;
const histWant = () => (S.tab !== 'today' ? 1 : 0) + (sheetCtx ? 1 : 0) + (S.q ? 1 + S.q.step : 0);
// Waits for the current action to finish, so one form replacing another doesn't touch the history.
function syncHistory() { if (!histQueued) { histQueued = true; setTimeout(applyHistory, 0); } }
function applyHistory() {
  histQueued = false;
  if (histBusy) return;
  const want = histWant();
  try {
    while (histAt < want) { history.pushState({ l: histAt + 1 }, ''); histAt++; }
    if (histAt > want) { histBusy = true; history.go(want - histAt); }
  } catch (e) { histBusy = false; }
}
window.addEventListener('popstate', e => {
  histAt = (e.state && e.state.l) || 0;
  if (histBusy) { histBusy = false; syncHistory(); return; }
  if (S.q && histWant() > histAt) { const over = histWant() - histAt; if (S.q.step >= over) { S.q.step -= over; drawQuick(true); } else closeQuick(); }
  if (sheetCtx && histWant() > histAt) requestCloseSheet(true);
  if (!sheetCtx && histWant() > histAt) { S.tlKind = null; S.tab = 'today'; render(); window.scrollTo(0, 0); }
  syncHistory();
});
try { history.scrollRestoration = 'manual'; histAt = (history.state && history.state.l) || 0; } catch (e) { /* ignore */ }
// Lists with a height limit scroll; the bottom edge fades while there's more below.
function initScrollFades(root) {
  if (!root) return;
  root.querySelectorAll('[data-fade]').forEach(x => {
    const upd = () => x.classList.toggle('has-more', x.scrollTop + x.clientHeight < x.scrollHeight - 2);
    upd();
    if (!x.dataset.fadeOn) { x.dataset.fadeOn = '1'; x.addEventListener('scroll', upd, { passive: true }); }
  });
}
function closeSheet() {
  const root = $('#sheet');
  root.hidden = true; root.innerHTML = '';
  document.body.classList.remove('sheet-open');
  $('.app').inert = false;
  endSheetCtx();
  syncHistory();
  // Put focus back on the control that opened the sheet (after any re-render), unless another sheet opened.
  requestAnimationFrame(() => {
    const o = sheetOpener;
    if (sheetCtx || !o) return;
    sheetOpener = null;
    const t = o.el.isConnected ? o.el : o.sel ? document.querySelector(`#main ${o.sel}, #nav ${o.sel}`) : null;
    if (t && !t.disabled) t.focus({ preventScroll: true });
  });
}
function formVal(form, name) {
  const el = form.elements[name];
  if (!el) return '';
  if (typeof RadioNodeList !== 'undefined' && el instanceof RadioNodeList) return el.value;
  if (el.type === 'checkbox') return el.checked ? 'on' : '';
  return el.value;
}
function applyWhen(form) {
  form.querySelectorAll('[data-when]').forEach(el => {
    const [name, vals] = el.dataset.when.split(':');
    el.hidden = !vals.split(',').includes(formVal(form, name));
  });
}
const fid = name => `f-${name}`;
function field(label, control, attrs = '') { return `<label class="field" ${attrs}><span class="lbl">${label}</span>${control}</label>`; }
function group(label, control, attrs = '') { return `<fieldset class="field" ${attrs}><legend class="lbl">${label}</legend>${control}</fieldset>`; }
function timeInput(name, value) { return timeCols(name, 'Time', value); }
function textInput(name, value, ph = '', extra = '') { return `<input type="text" name="${name}" id="${fid(name)}" value="${esc(value || '')}" placeholder="${esc(ph)}" autocomplete="off" ${extra}>`; }
function numInput(name, value, extra = '') { return `<input type="number" name="${name}" id="${fid(name)}" value="${value ?? ''}" inputmode="decimal" step="any" ${extra}>`; }
function seg(name, labels, value, { values, cls = '' } = {}) {
  return `<div class="seg ${cls}">${labels.map((l, i) => { const v = values ? values[i] : i; return `<label><input type="radio" name="${name}" value="${esc(v)}" ${String(v) === String(value) ? 'checked' : ''}><span>${esc(l)}</span></label>`; }).join('')}</div>`;
}
function chips(name, labels, selected = [], values) {
  return `<div class="chips">${labels.map((l, i) => { const v = values ? values[i] : l; return `<label><input type="checkbox" name="${name}" value="${esc(v)}" ${selected.includes(v) ? 'checked' : ''}><span>${esc(l)}</span></label>`; }).join('')}</div>`;
}
function range(name, min, max, value) {
  return `<div class="range"><input type="range" name="${name}" id="${fid(name)}" min="${min}" max="${max}" step="1" value="${value ?? min}" data-out="o-${name}"><output id="o-${name}">${value ?? min}</output></div>`;
}
// Words shown for a 1–10 food slider (two steps per word).
const MACRO_WORDS = { carbs: ['Hardly any', 'A little', 'About half', 'A lot', 'Mostly'], protein: ['Hardly any', 'A little', 'About half', 'A lot', 'Mostly'], fat: ['Hardly any', 'A little', 'About half', 'A lot', 'Mostly'], fiber: ['Hardly any', 'A little', 'Some', 'A lot', 'Very high'] };
const sliderWord = (words, v) => words[Math.max(0, Math.min(words.length - 1, Math.floor((Number(v) - 1) / 2)))];
const macroWord = (k, v) => sliderWord(MACRO_WORDS[k], v);
// Compact row: name, slider, then the answer in words. Starts "Not rated" like optSlider.
function optSliderRow(name, label, value, words) {
  const set = value != null && value !== '';
  return `<div class="oslider orow ${set ? '' : 'unset'}" data-oslider="${name}" data-words="${words.join('|')}">
    <label class="lbl" for="f-${name}">${label}</label>
    <input type="range" id="f-${name}" min="1" max="10" step="1" value="${set ? value : 5}" data-oslider-input="${name}" aria-label="${label}">
    <span class="oval">${set ? sliderWord(words, value) : 'Not rated'}</span>
    <input type="hidden" name="${name}" value="${set ? value : ''}"></div>`;
}
// A 1–10 (or 0–10) slider with no value until it's moved. The value is carried by a hidden input.
function optSlider(name, label, value, left, right, min = 1, max = 10) {
  const set = value != null && value !== '';
  return `<div class="field oslider ${set ? '' : 'unset'}" data-oslider="${name}">
    <div class="rate-head"><label class="lbl" for="f-${name}">${label} <span class="oval">${set ? value : 'Not rated'}</span></label><button type="button" data-act="clearSlider" data-k="${name}">Clear</button></div>
    <input type="range" id="f-${name}" min="${min}" max="${max}" step="1" value="${set ? value : Math.round((min + max) / 2)}" data-oslider-input="${name}">
    <input type="hidden" name="${name}" value="${set ? value : ''}">
    <div class="ends"><span>${left}</span><span>${right}</span></div></div>`;
}
function setOptSlider(form, name, value) {
  const box = form.querySelector(`[data-oslider="${name}"]`);
  if (!box) return;
  const range = box.querySelector('input[type=range]'), hidden = box.querySelector('input[type=hidden]'), set = value != null && value !== '';
  if (set) range.value = value; else range.value = Math.round((Number(range.min) + Number(range.max)) / 2);
  hidden.value = set ? value : '';
  box.classList.toggle('unset', !set);
  box.querySelector('.oval').textContent = !set ? 'Not rated' : box.dataset.words ? sliderWord(box.dataset.words.split('|'), value) : value;
}
function scale5(name, value, low, high) {
  return `${seg(name, ['1', '2', '3', '4', '5'], value, { values: [1, 2, 3, 4, 5] })}<span class="hint">1 = ${low}, 5 = ${high}</span>`;
}
const noteField = v => field('Note', textInput('note', v, 'Optional'));
const defTime = date => (date === today() ? nowHM() : '12:00');
function findEntry(date, list, id) { return (getDay(date)[list] || []).find(x => x.id === id); }

/* ---------- bathroom ---------- */
function isNightTime(hm, date) {
  const m = toMin(hm);
  const pend = D().settings.sleepPending;
  if (pend && date === today() && pend.date === date) return true;
  return m != null && (m >= 23 * 60 || m < 6 * 60);
}
// "Nothing came" is saved in `urges` and "Just gas" in `gas`, never in `bm`, so trip counts and the score stay standard.
const BM_KINDS = [['bm', 'Bowel movement'], ['urge', 'Nothing came'], ['gas', 'Just gas']];
const BM_LIST = { bm: 'bm', urge: 'urges', gas: 'gas' };
// voice: { heard, pre, set, ask } from parseBmVoice. The form opens filled in, with a note on what to check.
function sheetBm(date, entry, kind = 'bm', voice = null) {
  const prev = (getDay(date).bm || []).slice(-1)[0];
  const t = entry ? entry.t : defTime(date);
  const e = Object.assign({ bristol: prev ? prev.bristol : 4, blood: 0 }, entry || { id: uid(), t, urgency: 0, pain: 0, night: isNightTime(t, date), note: '' });
  if (voice) Object.assign(e, { bristol: null }, voice.pre); // stool type stays empty unless it was said
  const bristol = `<div class="bristol">${[1, 2, 3, 4, 5, 6, 7].map(n => `<label><input type="radio" name="bristol" value="${n}" ${n === e.bristol ? 'checked' : ''}><span><b>${n}</b><small>${BRISTOL[n]}</small></span></label>`).join('')}</div>`;
  openSheet({
    title: entry ? { bm: 'Edit bathroom trip', urge: 'Edit urge', gas: 'Edit gas' }[kind] : 'Bathroom trip',
    body: `${voice ? voiceNote(voice) : ''}${group('What happened?', seg('what', BM_KINDS.map(x => x[1]), kind, { values: BM_KINDS.map(x => x[0]) }))}
      <div class="row2">${timeWheel('t', 'Time', e.t)}<label class="toggle"><input type="checkbox" name="night" id="f-night" ${e.night ? 'checked' : ''}><span>Woke me up at night</span></label></div>
      <p class="hint" data-when="what:urge">Saved as an urge, not a bathroom trip, so it doesn't change your trip count or score.</p>
      <p class="hint" data-when="what:gas">Saved as gas, not a bathroom trip, so it doesn't change your trip count or score.</p>
      <div class="field" data-when="what:bm">${group('Stool type <span class="hint">Bristol scale</span>', bristol + '<span class="hint">3–4 is typical. 6–7 means loose or watery.</span>')}</div>
      <div class="field" data-when="what:bm">${group('How watery <span class="hint">optional, tap again to clear</span>', seg('watery', WATERY, e.watery ?? '', { values: WATERY.map((w, i) => i), cls: 'clearable' }))}</div>
      <div class="field" data-when="what:bm">${group('Blood', seg('blood', BLOOD, e.blood, { cls: 'blood' }))}</div>
      <div class="bm-wheels" data-when="what:bm"><div data-when="blood:1,2,3">${wordWheel('bloodAmt', 'How much blood', AMOUNT.slice(1).map((w, i) => [i + 1, w]), e.bloodAmt)}</div></div>
      <div class="field" data-when="what:bm">${group('Mucus', seg('mucusLvl', MUCUS, mucusLevel(e), { values: MUCUS.map((w, i) => i) }))}</div>
      <label class="toggle" data-when="what:bm"><input type="checkbox" name="gasToo" id="f-gastoo" ${e.gas ? 'checked' : ''}><span>Passed gas too</span></label>
      ${group('Urgency', seg('urgency', URGENCY, e.urgency))}
      <div class="field"><label class="lbl" for="f-pain">Pain or cramping (0–10)</label>${range('pain', 0, 10, e.pain)}</div>
      ${hasIron() ? '<p class="sub-note" data-when="what:bm">You take iron, which often turns stool dark or black. Mention any change you are unsure about to your doctor.</p>' : ''}
      ${noteField(e.note)}`,
    onInput: (form, ev) => {
      syncWheels(form);
      if (!ev) return;
      if (ev.target.name === 'night') form.dataset.nightTouched = '1';
      if (ev.target.name === 't' && !form.dataset.nightTouched) form.elements.night.checked = isNightTime(ev.target.value, date);
    },
    onSave: fd => {
      const what = BM_LIST[fd.get('what')] ? fd.get('what') : 'bm', urge = what !== 'bm';
      const x = { id: e.id, t: fd.get('t'), urgency: Number(fd.get('urgency')) || 0, pain: Number(fd.get('pain')) || 0, night: fd.get('night') === 'on', note: (fd.get('note') || '').trim() };
      const ml = Number(fd.get('mucusLvl')) || 0;
      if (!urge) Object.assign(x, { bristol: Number(fd.get('bristol')) || null, blood: Number(fd.get('blood')) || 0, mucus: ml > 0 });
      if (!urge && ml) x.mucusLvl = ml;
      if (!urge && fd.get('gasToo') === 'on') x.gas = true;
      // Amounts are kept only when they apply: blood amount with blood, mucus amount with mucus.
      const amt = k => (fd.get(k) === '' || fd.get(k) == null ? null : Number(fd.get(k)));
      if (!urge) {
        if (x.blood && amt('bloodAmt') != null) x.bloodAmt = amt('bloodAmt');
        if (amt('watery') != null) x.watery = amt('watery');
      }
      mutDay(date, d => {
        for (const k of Object.values(BM_LIST)) d[k] = d[k].filter(y => y.id !== e.id);
        d[BM_LIST[what]].push(x);
      });
      if (!entry) toast({ bm: 'Bathroom trip logged', urge: 'Urge logged. It isn\'t counted as a trip.', gas: 'Gas logged. It isn\'t counted as a trip.' }[what]);
    },
    onDelete: entry ? () => removeEntry(date, BM_LIST[kind], e.id, { bm: 'bathroom trip', urge: 'urge', gas: 'gas entry' }[kind]) : null,
  });
  if (voice) {
    // Closing this form asks before throwing away what was said.
    sheetCtx.touched = true; sheetCtx.start = '';
    if (voice.pre.night) sheetCtx.form.dataset.nightTouched = '1';
  }
}
function voiceNote(v) {
  return `<div class="voice-note"><p>I heard “${esc(v.heard)}”.</p>${v.set.length ? `<p><strong>Filled in:</strong> ${esc(v.set.join(', '))}.</p>` : ''}${v.ask.length ? `<p><strong>Please check:</strong></p><ul>${v.ask.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}<p>Nothing is saved until you tap Save.</p></div>`;
}

/* ---------- built-in food list (used only to suggest meal ratings and tags) ---------- */
// Each line: names (first is shown) | carbs g | protein g | fat g | fibre g | tag codes, for one typical serving.
// Rough typical values: suggestions are marked "Suggested" and people adjust them for their own portion and recipe.
const FOOD_TAG_CODES = { D: 'Dairy', G: 'Gluten', RM: 'Red meat', PR: 'Processed', E: 'Eggs', SF: 'Seafood', BL: 'Beans or lentils', NS: 'Nuts or seeds', RV: 'Raw veg', WG: 'Whole grains', FR: 'Fruit', OG: 'Onion or garlic', CH: 'Chocolate', AC: 'Acidic (tomato, citrus)', SP: 'Spicy', FF: 'Fried or fatty', SU: 'Sugary', HF: 'High-fiber', FM: 'High-FODMAP', TA: 'Takeaway or restaurant', AL: 'Alcohol', CA: 'Caffeine', FZ: 'Fizzy drinks', FJ: 'Fruit juice', AS: 'Artificial sweeteners' };
const FOODS_RAW = `
rice/white rice/steamed rice/plain rice/chawal|45|4|0.5|0.6|
brown rice|45|5|1.8|3.5|WG
jeera rice|46|4|5|0.8|
fried rice/egg fried rice|60|9|12|2|FF
lemon rice|46|4|6|1|AC
curd rice/dahi chawal/thayir sadam|35|7|6|0.5|D
biryani/chicken biryani|60|25|18|2|SP FF
veg biryani/vegetable biryani|62|8|14|4|SP
mutton biryani/lamb biryani|55|28|22|2|SP FF RM
pulao/pulav/pilaf|50|5|8|2|
khichdi/khichri/kichdi|45|12|6|5|BL
dal/daal/dhal/lentils/moong dal/toor dal/masoor dal|25|9|4|5|BL
dal tadka/dal fry|25|9|8|5|BL OG
dal makhani|28|12|16|7|BL D FF
rajma/kidney beans/rajma chawal|35|13|8|11|BL FM
chole/chana masala/chickpea curry/chana|40|13|9|11|BL SP FM
chickpeas/garbanzo|35|12|4|10|BL FM
sambar/sambhar|20|7|4|5|BL SP
rasam|8|2|2|1|SP AC
kadhi|15|6|8|1|D
roti/chapati/chapathi/phulka/fulka|18|3|1|2.5|G WG
paratha/parantha/plain paratha|30|5|10|3|G FF
aloo paratha|40|6|13|4|G FF
paneer paratha|35|10|14|3|G D FF
thepla|25|4|7|3|G
naan|45|8|5|2|G
butter naan/garlic naan|45|8|10|2|G D FF
kulcha|40|7|6|2|G
puri/poori|25|4|12|1.5|G FF
bhatura/bhature/chole bhature|40|6|16|2|G FF
idli/idlis|32|4|0.6|2|
dosa/plain dosa|35|5|6|2|
masala dosa|50|7|12|4|SP
rava dosa|35|5|9|1|G
uttapam/uthappam|35|6|6|3|
appam|25|2|3|1|
puttu|35|4|1|3|
pongal/ven pongal|40|8|10|3|D
vada/medu vada|20|6|10|3|FF BL
upma/rava upma|40|6|8|3|G
poha/aval|45|4|7|2|
sabudana khichdi|60|2|10|1|FF
dhokla|30|8|5|2|BL
paneer/cottage cheese|4|14|18|0|D
paneer tikka|8|20|22|1|D SP
palak paneer|12|14|20|4|D
paneer butter masala/shahi paneer/paneer makhani|14|15|28|2|D FF
kadai paneer/kadhai paneer|12|15|22|3|D SP
matar paneer|15|13|18|5|D
aloo gobi|20|4|9|5|OG
aloo/potato curry/aloo sabzi/aloo sabji|28|3|8|3|
bhindi/okra/bhindi masala|10|3|8|4|
baingan/baingan bharta/brinjal/eggplant|12|3|8|6|
mixed veg/mixed vegetables/sabzi/sabji/vegetable curry|18|4|9|6|OG
palak/spinach|6|4|5|4|
saag/sarson ka saag|10|5|10|5|
curd/dahi/yogurt/yoghurt/plain yogurt|11|9|8|0|D
greek yogurt|6|17|5|0|D
raita|8|4|4|1|D
lassi/sweet lassi/mango lassi|30|8|6|0|D SU
buttermilk/chaas/chhaas/mattha|5|3|2|0|D
butter chicken/murgh makhani|12|30|28|2|D FF
chicken curry/chicken masala|8|28|16|2|SP
chicken tikka/chicken tikka masala|8|32|14|1|SP
tandoori chicken|4|35|12|1|SP
chicken 65/chilli chicken|12|25|18|1|FF SP
mutton curry/lamb curry/goat curry/rogan josh|8|28|22|2|RM SP
keema/kheema/mince|8|25|20|2|RM
fish curry|8|25|12|1|SF SP
fish fry/fried fish|12|25|16|1|SF FF
egg curry|8|13|14|1|E SP
egg bhurji/scrambled eggs/scrambled egg|2|13|15|0|E
omelette/omelet|2|13|15|0.5|E
boiled egg/egg/eggs/poached egg|0.6|6|5|0|E
fried egg|0.6|6|7|0|E FF
samosa/samosas|30|5|17|3|G FF
pakora/pakoda/bhaji/bhajji|20|5|14|3|FF
kachori|30|6|16|3|FF G
pav bhaji|60|10|20|8|G FF
vada pav|45|7|15|3|G FF
pani puri/golgappa/puchka|35|5|8|3|FF SP AC
bhel puri/bhel|35|5|8|4|SP
chaat/papdi chaat/aloo tikki|35|5|12|4|FF SP
momos/momo/dumplings|30|10|6|2|G
kathi roll/egg roll/frankie/paneer roll|45|18|18|3|G FF TA
maggi/instant noodles/ramen noodles|52|8|14|2|G PR FF
hakka noodles/chow mein/noodles|55|10|12|3|G FF
manchurian/gobi manchurian/veg manchurian|30|6|14|3|FF G
thali|90|25|30|12|SP D G BL
gulab jamun|30|3|8|0.5|SU FF D
jalebi|40|1|10|0|SU FF
kheer/rice pudding/payasam|35|7|8|0.5|D SU
halwa/sooji halwa/gajar halwa|40|5|15|2|SU D FF
ladoo/laddu|25|3|10|1|SU
rasgulla|35|4|3|0|SU D
barfi/burfi/mithai|25|4|9|0|SU D
chai/masala chai/tea with milk/milk tea|10|2|2|0|CA D
tea/black tea/green tea|0|0|0|0|CA
herbal tea/chamomile/peppermint tea|0|0|0|0|
coffee/black coffee/espresso/americano|0|0.3|0|0|CA
latte/cappuccino/flat white/mocha|12|8|7|0|CA D
filter coffee|10|3|3|0|CA D
cold coffee/iced coffee/frappe|30|6|8|0|CA D SU
bread/white bread/toast/slice of bread|26|5|2|1.5|G
brown bread/wholemeal bread/whole wheat bread/multigrain bread|24|7|2|4|G WG
sourdough|30|6|1|2|G
bagel|50|10|1.5|2|G
croissant|26|5|12|1.5|G FF
sandwich|40|15|12|3|G
chicken sandwich|40|28|12|3|G
cheese sandwich/grilled cheese|35|15|18|2|G D FF
avocado toast|30|7|15|8|G
burger/hamburger/cheeseburger|35|25|20|2|G RM FF PR TA
chicken burger|40|25|18|2|G FF TA
veg burger/veggie burger|45|12|15|5|G FF TA
pizza|70|24|20|4|G D FF PR
pasta/spaghetti/macaroni/penne|60|12|3|3|G
pasta in cream sauce/alfredo/carbonara/creamy pasta|60|18|28|3|G D FF
pasta in tomato sauce/arrabbiata/marinara/pasta pomodoro|65|12|8|5|G AC
bolognese/spaghetti bolognese|60|25|15|5|G RM AC
lasagne/lasagna|35|20|18|3|G D RM
mac and cheese/mac n cheese|50|18|22|2|G D FF PR
fries/french fries/chips/potato wedges|45|4|17|4|FF
crisps/potato chips|15|2|10|1|FF PR
mashed potato/mash|35|4|8|3|D
baked potato/jacket potato|50|6|0.3|5|
roast potatoes/roast potato|35|4|8|3|FF
potato/potatoes|30|3|0.2|3|
sweet potato/shakarkandi|27|2|0.2|4|
oats/oatmeal/porridge|30|6|3|4|WG HF
overnight oats|40|10|6|5|WG D
cornflakes/cereal/breakfast cereal|25|2|0.3|1|SU PR
muesli/granola|45|8|10|5|WG NS SU
pancakes/pancake|45|8|10|1.5|G E SU
waffles/waffle|40|7|12|1.5|G SU
french toast|35|10|12|1.5|G E
salad/green salad/side salad|7|2|0.3|3|RV
caesar salad|10|10|20|3|RV D
chicken salad|8|28|10|4|RV
greek salad|10|6|20|3|RV D
fruit salad|25|1|0.3|3|FR
soup/vegetable soup/veg soup|15|3|3|3|
chicken soup/chicken broth|8|12|4|1|
tomato soup|20|3|5|2|AC
lentil soup|30|14|3|8|BL
chicken breast/grilled chicken|0|31|4|0|
chicken/chicken thigh/roast chicken|0|25|10|0|
fried chicken/chicken nuggets/nuggets|15|30|25|1|FF G TA PR
steak/beef/roast beef|0|30|15|0|RM
pork/pork chop|0|28|14|0|RM
bacon|0|8|8|0|RM PR FF
sausage/sausages|3|10|20|0|RM PR FF
ham|2|10|4|0|RM PR
salami/pepperoni/cold cuts|1|8|14|0|RM PR FF
hot dog|25|10|16|1|RM PR G
turkey|0|28|5|0|
lamb/mutton|0|26|18|0|RM
fish/grilled fish/baked fish/white fish|0|25|5|0|SF
salmon|0|25|13|0|SF
tuna|0|25|1|0|SF
prawns/shrimp/prawn curry|1|20|1|0|SF
fish and chips|60|30|35|5|SF FF G TA
sushi/sushi rolls|40|9|2|1|SF
tofu|3|15|8|1|
tempeh|9|20|11|5|
soya chunks/soy chunks/nutrela|15|25|0.5|6|
beans/baked beans|30|10|1|10|BL FM
black beans/pinto beans|40|15|1|15|BL FM
hummus/houmous|8|4|9|3|BL OG
falafel|30|13|18|6|BL FF
burrito/burrito bowl|60|25|20|8|G BL SP TA
tacos/taco|30|12|12|4|SP
quesadilla|35|20|22|3|G D FF
nachos|40|8|20|4|FF D
wrap/tortilla wrap/chicken wrap|35|15|12|3|G
kebab/doner/doner kebab/shawarma/gyro|40|28|25|3|RM G FF TA
curry|15|20|16|3|SP
stir fry/stir fried vegetables|20|20|10|4|
pho/noodle soup/ramen|60|20|10|3|G
dim sum|30|10|10|1|G
spring rolls/spring roll|25|4|12|2|FF G
cheese/cheddar|0.5|7|9|0|D
butter|0|0|11|0|D FF
ghee|0|0|13|0|D FF
milk/whole milk|12|8|8|0|D FM
skimmed milk/skim milk/low fat milk|12|8|0.2|0|D
almond milk|1|1|2.5|0.5|NS
oat milk|16|3|5|2|
soy milk/soya milk|4|7|4|1|
milkshake/shake|60|11|11|1|D SU
smoothie|40|4|1|4|FR SU
protein shake/whey|5|25|2|1|D
ice cream/gelato|30|4|11|1|D SU
kulfi|25|5|10|0|D SU
chocolate/dark chocolate/milk chocolate|25|3|14|3|CH SU
cake/chocolate cake/sponge cake|50|5|18|1.5|G SU D E
cookie/cookies/biscuit/biscuits|20|2|7|0.5|G SU
doughnut/donut|30|4|14|1|G SU FF
muffin/cupcake|45|6|16|1.5|G SU
brownie|30|3|10|1.5|CH SU G
pie/apple pie|40|3|15|2|G SU
custard|25|5|5|0|D SU E
pudding/dessert|35|4|10|1|SU D
popcorn|15|2|5|3|HF
nuts/mixed nuts|6|6|16|3|NS
almonds/badam|6|6|14|3.5|NS
peanuts/groundnuts/moongphali|5|7|14|2.5|NS
cashews/kaju|9|5|13|1|NS
walnuts/akhrot|4|4|18|2|NS
pistachios/pista|8|6|13|3|NS
peanut butter|7|8|16|2|NS
chia seeds/flax seeds/flaxseed/seeds/pumpkin seeds|5|4|9|8|NS HF
makhana/fox nuts/lotus seeds|20|3|0.5|4|
trail mix|20|6|14|3|NS SU
protein bar|22|20|7|3|PR
granola bar/cereal bar/energy bar|25|3|7|2|SU
crackers/cream crackers|20|3|4|1|G
rice cakes/rice cake|15|2|0.5|0.5|
namkeen/bhujia/mixture|15|4|12|2|FF SP PR
apple|25|0.5|0.3|4.4|FR FM
banana|27|1.3|0.4|3|FR
orange/mosambi|15|1.2|0.2|3|FR AC
mango/aam|35|1.4|0.6|3|FR SU
grapes|27|1|0.3|1.4|FR
watermelon|11|1|0.2|0.6|FR FM
papaya|16|0.7|0.4|2.5|FR
pear|27|0.6|0.2|5.5|FR FM
strawberries/blueberries/berries/raspberries|14|1|0.5|3|FR
pineapple|20|0.9|0.2|2|FR AC
guava/amrood|12|2.5|0.9|5.4|FR HF
pomegranate/anar|30|3|2|6|FR
dates/khajur|36|0.5|0|3.5|FR SU
kiwi|10|0.8|0.4|2|FR
chikoo/sapota|25|0.5|1|5|FR
lychee/litchi|17|0.8|0.4|1.3|FR
avocado|9|2|15|7|FR HF
raisins/dried fruit/kishmish|33|1|0.2|1.5|FR SU
broccoli|6|2.5|0.3|2.4|HF
cauliflower/gobi|5|2|0.3|2|
carrots/carrot/gajar|10|1|0.2|3|
cucumber/kheera|4|0.7|0.1|0.5|RV
tomato/tomatoes|4|1|0.2|1.2|AC
onion/onions|9|1|0.1|1.7|OG FM
garlic|1|0.2|0|0.1|OG FM
peas/green peas/matar|14|5|0.4|5|BL
corn/sweetcorn/bhutta|27|3|1.5|3|
mushrooms/mushroom|3|3|0.3|1|FM
cabbage|5|1|0.1|2|
beetroot|10|2|0.2|3|
green beans/french beans|7|2|0.2|3|
lauki/bottle gourd/tinda/turai|5|1|0.2|2|
vegetables/veggies/steamed vegetables/boiled vegetables|10|3|0.3|4|
coleslaw|12|1|10|2|RV
sprouts/moong sprouts|15|7|0.5|4|BL RV
water|0|0|0|0|
juice/fruit juice/orange juice/apple juice|26|1|0.3|0.5|FJ SU
coconut water/nariyal pani|9|1|0.5|2.6|
nimbu pani/lemonade/lemon water|20|0|0|0|SU AC
cola/coke/pepsi/soda/soft drink/fizzy drink|35|0|0|0|FZ SU CA
diet coke/diet soda/coke zero/pepsi max|0|0|0|0|FZ AS CA
energy drink/red bull/monster|27|0|0|0|CA SU FZ
sparkling water/soda water|0|0|0|0|FZ
beer/lager/ale|13|1.6|0|0|AL G FZ
wine/red wine/white wine/prosecco/champagne|4|0|0|0|AL
whisky/whiskey/vodka/rum/gin/brandy/tequila|0|0|0|0|AL
cocktail/margarita/mojito|20|0|0|0|AL SU
cider|20|0|0|0|AL FZ SU
hot chocolate/cocoa|25|8|7|2|D CH SU
horlicks/bournvita/boost|25|5|3|1|D SU
`;
let FOOD_INDEX = null;
function foodIndex() {
  if (FOOD_INDEX) return FOOD_INDEX;
  const idx = [];
  for (const line of FOODS_RAW.trim().split('\n')) {
    const [names, c, p, f, fb, codes] = line.split('|');
    const aliases = names.split('/').map(s => s.trim().toLowerCase()).filter(Boolean);
    const food = { name: aliases[0], c: +c, p: +p, f: +f, fb: +fb, tags: (codes || '').trim().split(/\s+/).map(t => FOOD_TAG_CODES[t]).filter(Boolean) };
    for (const a of aliases) { idx.push({ alias: a, food }); if (!a.endsWith('s')) idx.push({ alias: a + 's', food }); }
  }
  FOOD_INDEX = idx.sort((x, y) => y.alias.length - x.alias.length);
  return FOOD_INDEX;
}
const NUM_WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, half: 0.5 };
// Words allowed between a number and the food, as in "2 glasses of wine" or "3 small rotis".
const QTY_FILLER = new Set('of glass glasses cup cups mug mugs bowl bowls katori katoris plate plates slice slices piece pieces bottle bottles can cans pint pints scoop scoops serving servings handful small large big medium x'.split(' '));
// Finds known foods in a meal description (any case, longest names first) and combines them.
// Carbs, protein and fat become a 1–10 level from their share of the meal's calories; fibre from total grams.
function matchFoods(text) {
  let s = ' ' + String(text).toLowerCase().replace(/[^a-z0-9.\s]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  const found = [];
  for (const { alias, food } of foodIndex()) {
    let i;
    while ((i = s.indexOf(' ' + alias + ' ')) !== -1) {
      const before = s.slice(0, i).trim().split(' ');
      let w = before.pop();
      while (w && QTY_FILLER.has(w)) w = before.pop();
      const qty = /^\d+(\.\d+)?$/.test(w || '') ? clamp(parseFloat(w), 0.25, 6) : NUM_WORDS[w] || 1;
      found.push({ food, qty, alias, pos: i });
      s = s.slice(0, i + 1) + '#'.repeat(alias.length) + s.slice(i + 1 + alias.length);
    }
  }
  if (!found.length) return null;
  found.sort((x, y) => x.pos - y.pos);
  let c = 0, p = 0, f = 0, fb = 0, drinks = 0;
  const tags = new Set(), names = [];
  for (const { food, qty, alias } of found) {
    c += food.c * qty; p += food.p * qty; f += food.f * qty; fb += food.fb * qty;
    food.tags.forEach(t => tags.add(t));
    if (food.tags.includes('Alcohol')) drinks += Math.max(1, Math.round(qty));
    if (!names.includes(alias)) names.push(alias);
  }
  if (fb >= 7) tags.add('High-fiber');
  const out = { names, tags: [...tags], drinks };
  const kcal = 4 * c + 4 * p + 9 * f;
  if (kcal >= 20) {
    const lvl = share => (share < 0.1 ? 1 : share < 0.25 ? 3 : share < 0.45 ? 5 : share < 0.65 ? 7 : 9);
    Object.assign(out, { carbs: lvl((4 * c) / kcal), protein: lvl((4 * p) / kcal), fat: lvl((9 * f) / kcal), fiber: fb < 1.5 ? 1 : fb < 4 ? 3 : fb < 7 ? 5 : fb < 11 ? 7 : 9 });
  }
  return out;
}
// The most recent meal with the same name (any case) that has ratings or tags.
function lastRatedMeal(desc) {
  const key = mealKey(desc);
  let best = null, bestKey = '';
  for (const [date, day] of Object.entries(D().days)) for (const m of day.meals || []) {
    if (mealKey(m.desc) !== key || (!MACROS.some(([k]) => typeof m[k] === 'number') && !(m.tags || []).length)) continue;
    const k = `${date} ${m.t || ''}`;
    if (k > bestKey) { bestKey = k; best = Object.assign({ date }, m); }
  }
  return best;
}
// Fills untouched fields of a new meal from a remembered meal or the food list.
// Earlier automatic fills are undone first, so editing the description updates the suggestion.
function suggestMeal(form, date) {
  const desc = (form.elements.desc.value || '').trim();
  form.querySelectorAll('.oslider.auto').forEach(b => { setOptSlider(form, b.dataset.oslider, null); b.classList.remove('auto', 'sugpill'); });
  form.querySelectorAll('.chips label.auto').forEach(l => { l.querySelector('input').checked = false; l.classList.remove('auto', 'sg'); });
  mealNote(form, '');
  alcPrompt(form, date, 0);
  if (desc.length < 2) return;
  const past = lastRatedMeal(desc), m = past ? null : matchFoods(desc);
  if (!past && !m) return;
  const sug = past || m;
  for (const [k] of MACROS) {
    const box = form.querySelector(`[data-oslider="${k}"]`);
    if (!box || typeof sug[k] !== 'number' || box.querySelector('input[type=hidden]').value !== '') continue;
    setOptSlider(form, k, sug[k]);
    box.classList.add('auto');
    if (!past) box.classList.add('sugpill');
  }
  const touched = form._touchedTags || new Set();
  for (const t of sug.tags || []) {
    const input = [...form.querySelectorAll('input[name=tags]')].find(i => i.value === t);
    if (!input || input.checked || touched.has(t)) continue;
    input.checked = true;
    input.closest('label').classList.add('auto');
    if (!past) input.closest('label').classList.add('sg');
  }
  const when = past && (past.date === today() ? 'today' : past.date === addDays(today(), -1) ? 'yesterday' : fmtDay(past.date));
  if (form.querySelector('.oslider.auto, .chips label.auto')) mealNote(form, past ? `Filled in from the last time you logged this (${when}).` : `Filled in from the food list (${m.names.join(', ')}). Change anything that's different.`, past ? 'cal' : 'sparkle');
  if ((sug.tags || []).includes('Alcohol')) alcPrompt(form, date, past ? (matchFoods(desc) || {}).drinks || 1 : m.drinks || 1);
}
function mealNote(form, msg, ic) {
  const note = form.querySelector('[data-suggest-note]');
  if (!note) return;
  note.innerHTML = msg ? `${icon(ic)}<span>${esc(msg)}</span>` : '';
  note.hidden = !msg;
}
// Offers to add drinks to the alcohol counter when a meal has alcohol in it. Asked once per form.
function alcPrompt(form, date, n) {
  const box = form.querySelector('[data-alc]');
  if (!box) return;
  const show = n > 0 && D().settings.showAlcohol !== false && !form._alcDone;
  box.hidden = !show;
  if (!show) return;
  box.dataset.n = n;
  box.querySelector('[data-alc-text]').textContent = `Add ${n} ${plural(n, 'drink', 'drinks')} to ${date === today() ? "today's" : "this day's"} alcohol counter?`;
}
// Fills the whole meal form from a favourite or one of yesterday's meals.
function fillMeal(form, m, date) {
  form.querySelectorAll('.oslider.auto').forEach(b => b.classList.remove('auto', 'sugpill'));
  form.querySelectorAll('.chips label.auto').forEach(l => l.classList.remove('auto', 'sg'));
  form.elements.desc.value = m.desc;
  for (const c of form.querySelectorAll('input[name=tags]')) c.checked = (m.tags || []).includes(c.value);
  if (m.type) for (const r of form.querySelectorAll('input[name=type]')) r.checked = r.value === m.type;
  if (m.portion && form.elements.portion) form.elements.portion.value = m.portion;
  for (const [k] of MACROS) setOptSlider(form, k, m[k]);
  const fav = form.querySelector('#f-fav');
  if (fav) fav.closest('label').hidden = (D().settings.favorites || []).some(f => mealKey(f.desc) === mealKey(m.desc));
  mealNote(form, '');
  alcPrompt(form, date, (m.tags || []).includes('Alcohol') ? (matchFoods(m.desc) || {}).drinks || 1 : 0);
}

/* ---------- meal ---------- */
function mealTypeFor(hm) { const m = toMin(hm) ?? 720; return m < 630 ? 'Breakfast' : m < 900 ? 'Lunch' : m < 1050 ? 'Snack' : 'Dinner'; }
function sheetMeal(date, entry) {
  const t = entry ? entry.t : defTime(date);
  const e = entry || { id: uid(), t, type: mealTypeFor(t), desc: '', tags: [], portion: 'Normal', carbs: null, protein: null, fat: null, fiber: null, note: '' };
  const favs = D().settings.favorites || [];
  const recent = [...new Set(Object.values(D().days).flatMap(d => (d.meals || []).map(x => x.desc)).filter(Boolean))].slice(-40);
  // Yesterday's meals that aren't logged on this day yet, so a repeat takes one tap.
  const loggedHere = new Set((getDay(date).meals || []).map(x => mealKey(x.desc)));
  const yday = entry ? [] : ((D().days[addDays(date, -1)] || {}).meals || []).filter(x => x.desc && !loggedHere.has(mealKey(x.desc))).sort((a, b) => (a.t || '').localeCompare(b.t || ''));
  openSheet({
    title: entry ? 'Edit meal' : 'Meal or drink',
    body: `${yday.length ? group('From yesterday', `<div class="favs" data-fade>${yday.map(m => `<button type="button" class="chip-btn" data-act="useYday" data-id="${m.id}">${esc(m.type ? `${m.type} · ${m.desc}` : m.desc)}</button>`).join('')}</div>`) : ''}
      ${!entry && favs.length ? group('Favourites', `<div class="favs" data-fade>${favs.map((f, i) => `<button type="button" class="chip-btn" data-act="useFav" data-i="${i}">${esc(f.desc)}</button>`).join('')}</div>`) : ''}
      ${!entry && (yday.length || favs.length) ? '<p class="hint" style="margin-top:-6px">Tap one to fill the form with everything you logged then.</p>' : ''}
      <div class="row2">${timeWheel('t', 'Time', e.t)}${field('Portion', `<select name="portion" id="f-portion">${PORTIONS.map(p => `<option ${p === e.portion ? 'selected' : ''}>${p}</option>`).join('')}</select>`)}</div>
      ${group('Type', seg('type', MEAL_TYPES, e.type, { values: MEAL_TYPES }))}
      ${field('What did you have?', textInput('desc', e.desc, 'e.g. Rice, dal and curd', 'required list="meal-list"') + `<datalist id="meal-list">${recent.map(r => `<option value="${esc(r)}"></option>`).join('')}</datalist>`)}
      ${entry ? '' : `<p class="sug-note" data-suggest-note hidden></p>
      <div class="alc-prompt" data-alc hidden><span data-alc-text></span><span class="alc-btns"><button type="button" class="btn small" data-act="alcAdd">Add</button><button type="button" class="btn small ghost" data-act="alcNo">No thanks</button></span></div>`}
      <fieldset class="field"><div class="rate-head"><legend class="lbl">This meal was…</legend><button type="button" data-act="clearMacros">Clear</button></div>${MACROS.map(([k, l]) => optSliderRow(k, l, e[k], MACRO_WORDS[k])).join('')}</fieldset>
      ${group('Tags <span class="hint">used to spot triggers</span>', TAG_GROUPS.map(([g, list]) => `<div class="tag-group"><span class="sublbl">${g}</span>${chips('tags', list.map(tagLabel), e.tags || [], list)}</div>`).join('') + customTagBlock(e.tags || []))}
      ${noteField(e.note)}
      ${favs.some(f => f.desc === e.desc) ? '' : '<label class="toggle"><input type="checkbox" name="fav" id="f-fav"><span>Save to favourites</span></label>'}`,
    // New meals only: suggest ratings and tags as the description is typed. Anything the person changes is left alone.
    onInput: entry ? null : (form, ev) => {
      if (!ev) { form._touchedTags = new Set(); form._date = date; return; }
      const tg = ev.target;
      if (tg.name === 'tags') { form._touchedTags.add(tg.value); tg.closest('label').classList.remove('auto', 'sg'); }
      if (tg.name === 'desc' && ev.type === 'input') { clearTimeout(form._sugT); form._sugT = setTimeout(() => suggestMeal(form, date), 300); }
    },
    onSave: fd => {
      const rating = k => { const v = Number(fd.get(k)); return v >= 1 && v <= 10 ? v : null; };
      const x = { id: e.id, t: fd.get('t'), type: fd.get('type') || 'Snack', desc: (fd.get('desc') || '').trim(), tags: fd.getAll('tags'), portion: fd.get('portion') || 'Normal', carbs: rating('carbs'), protein: rating('protein'), fat: rating('fat'), fiber: rating('fiber'), note: (fd.get('note') || '').trim() };
      upsertEntry(date, 'meals', x);
      if (!entry && fd.get('fav') !== 'on') autoFavourite(x);
      if (fd.get('fav') === 'on' && x.desc) { D().settings.favorites = (D().settings.favorites || []).concat({ desc: x.desc, tags: x.tags, type: x.type, carbs: x.carbs, protein: x.protein, fat: x.fat, fiber: x.fiber }).slice(-24); D().settings.favDismissed = (D().settings.favDismissed || []).filter(k => k !== mealKey(x.desc)); saveSettings(); }
      if (!entry) toast('Meal logged');
    },
    onDelete: entry ? () => removeEntry(date, 'meals', e.id, 'meal') : null,
  });
  initScrollFades($('#sheet'));
}

// Tags people make themselves. They're kept in settings so they show up on every meal.
function customTagBlock(selected) {
  const own = (D().settings.customTags || []).concat(selected.filter(t => !FOOD_TAGS.includes(t) && !(D().settings.customTags || []).includes(t)));
  return `<div class="tag-group"><span class="sublbl">Your tags</span><div class="chips" data-custom-tags>${own.map(t => `<label><input type="checkbox" name="tags" value="${esc(t)}" ${selected.includes(t) ? 'checked' : ''}><span>${esc(t)}</span></label>`).join('')}</div>
    <div class="inline add-tag"><input type="text" id="f-newtag" placeholder="Add your own, e.g. Mango" maxlength="30" autocomplete="off" aria-label="New tag"><button type="button" class="btn small" data-act="addTag">Add tag</button></div></div>`;
}
function addCustomTag(form) {
  const input = form && form.querySelector('#f-newtag'), v = input ? input.value.trim().replace(/\s+/g, ' ') : '';
  if (!v) return;
  const lower = v.toLowerCase(), st = D().settings;
  const existing = FOOD_TAGS.concat(st.customTags || []).find(t => t.toLowerCase() === lower || tagLabel(t).toLowerCase() === lower);
  if (existing) {
    const box = [...form.querySelectorAll('input[name=tags]')].find(c => c.value === existing);
    if (box) box.checked = true;
  } else {
    st.customTags = (st.customTags || []).concat(v).slice(-60);
    saveSettings();
    form.querySelector('[data-custom-tags]').insertAdjacentHTML('beforeend', `<label><input type="checkbox" name="tags" value="${esc(v)}" checked><span>${esc(v)}</span></label>`);
  }
  input.value = '';
  input.focus();
}

// Messages people write for themselves; shown as a quote signed "— Me".
function addOwnMessage(form) {
  const input = form && form.querySelector('#f-ownmsg'), v = input ? input.value.trim().replace(/\s+/g, ' ') : '';
  if (!v) return;
  const st = D().settings;
  if ((st.ownMessages || []).length >= 20) { toast('You can keep up to 20 messages. Remove one to add another.'); return; }
  st.ownMessages = (st.ownMessages || []).concat(v.slice(0, 140));
  saveSettings(); render(); toast('Message added');
}

// People's own check-in tags, kept in settings so they show on every check-in.
function customSymptomBlock(selected) {
  const mine = D().settings.customSymptoms || [];
  const own = mine.concat(selected.filter(t => !EXTRA.some(x => x.id === t) && !mine.includes(t)));
  return `<div class="tag-group"><span class="sublbl">Your own</span><div class="chips" data-custom-syms>${own.map(t => `<label><input type="checkbox" name="extra" value="${esc(t)}" ${selected.includes(t) ? 'checked' : ''}><span>${esc(t)}</span></label>`).join('')}</div>
    <div class="inline add-tag"><input type="text" id="f-newsym" placeholder="Add your own, e.g. Itchy skin" maxlength="30" autocomplete="off" aria-label="New check-in tag"><button type="button" class="btn small" data-act="addSym">Add tag</button></div></div>`;
}
function addCustomSymptom(form) {
  const input = form && form.querySelector('#f-newsym'), v = input ? input.value.trim().replace(/\s+/g, ' ') : '';
  if (!v) return;
  const lower = v.toLowerCase(), st = D().settings;
  const builtIn = EXTRA.find(x => x.id === lower || x.label.toLowerCase() === lower);
  const existing = builtIn ? builtIn.id : (st.customSymptoms || []).find(t => t.toLowerCase() === lower);
  if (existing) {
    const box = [...form.querySelectorAll('input[name=extra]')].find(c => c.value === existing);
    if (box) box.checked = true;
  } else {
    st.customSymptoms = (st.customSymptoms || []).concat(v).slice(-60);
    saveSettings();
    form.querySelector('[data-custom-syms]').insertAdjacentHTML('beforeend', `<label><input type="checkbox" name="extra" value="${esc(v)}" checked><span>${esc(v)}</span></label>`);
  }
  input.value = '';
  input.focus();
}

// A meal logged 3 times, with no more than 15 days between one log and the next, becomes a favourite.
// Meals someone removed from favourites are never added back automatically.
const mealKey = t => String(t || '').trim().toLowerCase();
function autoFavourite(x) {
  const st = D().settings, key = mealKey(x.desc);
  if (!key || (st.favorites || []).some(f => mealKey(f.desc) === key) || (st.favDismissed || []).includes(key)) return;
  const dates = [];
  for (const [date, day] of Object.entries(D().days)) for (const m of day.meals || []) if (mealKey(m.desc) === key) dates.push(date);
  dates.sort();
  if (dates.length < 3) return;
  const [a, b, c] = dates.slice(-3);
  if (daysBetween(a, b) > 15 || daysBetween(b, c) > 15) return;
  st.favorites = (st.favorites || []).concat({ desc: x.desc, tags: x.tags, type: x.type, carbs: x.carbs, protein: x.protein, fat: x.fat, fiber: x.fiber, auto: true }).slice(-24);
  saveSettings();
  setTimeout(() => toast(`Added “${x.desc}” to favourites`), 50);
}

/* ---------- period ---------- */
function sheetPeriod(date) {
  const cur = getDay(date).period, prev = (getDay(addDays(date, -1)).period || {}).flow || 0;
  const e = cur || { flow: prev || 3, symptoms: [], note: '' };
  openSheet({
    title: cur ? 'Edit period' : 'Period',
    body: `${group('Bleeding', seg('flow', FLOW, e.flow, { cls: 'blood' }))}
      ${group('Symptoms', chips('psym', PERIOD_SYMPTOMS, e.symptoms || []))}
      ${noteField(e.note)}
      <p class="hint">Log each day you bleed, starting on the first day. Over time this shows whether your IBD symptoms change around your period.</p>`,
    onSave: fd => {
      const x = { flow: Number(fd.get('flow')) || 0, symptoms: fd.getAll('psym'), note: (fd.get('note') || '').trim() };
      mutDay(date, d => { d.period = x.flow || x.symptoms.length || x.note ? x : null; });
      if (!cur) toast('Period logged');
    },
    onDelete: cur ? () => { const old = cur; mutDay(date, d => { d.period = null; }); toast('Deleted period entry', 'Undo', () => mutDay(date, d => { d.period = old; })); } : null,
  });
}

/* ---------- exercise ---------- */
function sheetEx(date, entry) {
  const e = entry || { id: uid(), t: defTime(date), type: 'Walk', mins: 30, intensity: 'Easy', steps: null, before: 3, after: 3, symptoms: 'None', note: '' };
  openSheet({
    title: entry ? 'Edit exercise' : 'Exercise',
    body: `${group('Activity', seg('type', EX_TYPES, e.type, { values: EX_TYPES }))}
      ${timeWheel('t', 'Started', e.t)}
      <div class="row2">${field('Minutes', numInput('mins', e.mins, 'min="1" max="600" required'))}${field('Steps', numInput('steps', e.steps, 'min="0" placeholder="Optional"'))}</div>
      ${group('Intensity', seg('intensity', INTENSITY, e.intensity, { values: INTENSITY }))}
      ${group('Energy before', scale5('before', e.before, 'drained', 'full of energy'))}
      ${group('Energy after', scale5('after', e.after, 'drained', 'full of energy'))}
      ${group('Symptoms during or after', seg('symptoms', EX_SYMPTOMS, e.symptoms, { values: EX_SYMPTOMS }))}
      ${noteField(e.note)}`,
    onSave: fd => {
      upsertEntry(date, 'exercise', { id: e.id, t: fd.get('t'), type: fd.get('type') || 'Other', mins: num(fd.get('mins')) || 0, intensity: fd.get('intensity') || 'Easy', steps: num(fd.get('steps')), before: Number(fd.get('before')) || null, after: Number(fd.get('after')) || null, symptoms: fd.get('symptoms') || 'None', note: (fd.get('note') || '').trim() });
      if (!entry) toast('Exercise logged');
    },
    onDelete: entry ? () => removeEntry(date, 'exercise', e.id, 'exercise') : null,
  });
}

/* ---------- nap ---------- */
function sheetNap(date, entry) {
  const e = entry || { id: uid(), t: date === today() ? fromMin(toMin(nowHM()) - 30) : '15:00', mins: 30, note: '' };
  openSheet({
    title: entry ? 'Edit nap' : 'Nap',
    body: `<div class="row2">${timeWheel('t', 'Started', e.t)}${field('Minutes', numInput('mins', e.mins, 'min="1" max="600" required'))}</div>${noteField(e.note)}`,
    onSave: fd => { upsertEntry(date, 'naps', { id: e.id, t: fd.get('t'), mins: num(fd.get('mins')) || 0, note: (fd.get('note') || '').trim() }); if (!entry) toast('Nap logged'); },
    onDelete: entry ? () => removeEntry(date, 'naps', e.id, 'nap') : null,
  });
}

/* ---------- check-in ---------- */
function sheetCheckin(date, entry) {
  const list = getDay(date).checkins || [];
  const e = entry || { id: uid(), t: date === today() ? nowHM() : '21:00', wellbeing: 0, pain: 0, fatigue: 0, bloating: 0, nausea: 0, extra: [], weight: null, note: '' };
  const wu = D().settings.weightUnit || 'kg';
  openSheet({
    title: entry ? 'Edit check-in' : list.length ? 'Another check-in' : 'Daily check-in',
    body: `${timeWheel('t', 'Time', e.t)}
      ${list.length && !entry ? `<p class="hint">You've checked in ${list.length} ${plural(list.length, 'time', 'times')} today. The day's score uses the average of your check-ins.</p>` : ''}
      ${group('Overall, how have you felt today?', seg('wellbeing', WELLBEING, e.wellbeing ?? 0))}
      <div class="field"><label class="lbl" for="f-pain">Belly pain (0–10)</label>${range('pain', 0, 10, e.pain)}</div>
      <div class="field"><label class="lbl" for="f-fatigue">Tiredness (0–10)</label>${range('fatigue', 0, 10, e.fatigue)}</div>
      ${group('Bloating', seg('bloating', SEVERITY, e.bloating ?? 0))}
      ${group('Nausea', seg('nausea', SEVERITY, e.nausea ?? 0))}
      ${optSlider('stress10', 'Stress', stressOf(e), 'Calm', 'Very stressed', 0, 10)}
      ${optSlider('mood10', 'Mood', moodOf(e), 'Low', 'Great', 0, 10)}
      ${group('Right now I have… <span class="hint">only “Linked to IBD” counts in the score</span>', EXTRA_GROUPS.map(([g, title]) => { const items = EXTRA.filter(x => x.grp === g && (!x.cd || D().settings.condition === 'cd' || (e.extra || []).includes(x.id))); return `<div class="tag-group"><span class="sublbl">${title}</span>${chips('extra', items.map(x => x.label), e.extra || [], items.map(x => x.id))}</div>`; }).join('') + customSymptomBlock(e.extra || []))}
      <div class="row2">${field(`Weight (${wu})`, numInput('weight', e.weight, 'min="0" placeholder="Optional"'))}<span></span></div>
      ${noteField(e.note)}`,
    onSave: fd => {
      const x = { id: e.id, t: fd.get('t'), wellbeing: Number(fd.get('wellbeing')) || 0, pain: Number(fd.get('pain')) || 0, fatigue: Number(fd.get('fatigue')) || 0, stress10: fd.get('stress10') ? Number(fd.get('stress10')) : null, mood10: fd.get('mood10') ? Number(fd.get('mood10')) : null, bloating: Number(fd.get('bloating')) || 0, nausea: Number(fd.get('nausea')) || 0, extra: fd.getAll('extra'), weight: num(fd.get('weight')), weightUnit: wu, note: (fd.get('note') || '').trim() };
      if (e.tenesmus) x.tenesmus = true;
      upsertEntry(date, 'checkins', x);
      if (!entry) toast(list.length ? 'Check-in added' : 'Check-in saved');
    },
    onDelete: entry ? () => removeEntry(date, 'checkins', e.id, 'check-in') : null,
  });
}

/* ---------- doses ---------- */
function sheetDose(date, opts = {}) {
  const meds = D().meds, existing = opts.dose;
  const list = Object.values(meds).filter(m => medActiveOn(m, date) || (existing && m.id === existing.medId)).sort((a, b) => a.name.localeCompare(b.name));
  if (!list.length && !existing) { toast('Add a medicine or supplement first.'); S.tab = 'meds'; render(); sheetMed(); return; }
  const medId = (existing && existing.medId) || opts.medId || (list.find(m => m.schedule && m.schedule.type === 'prn') || list[0]).id;
  const m0 = meds[medId];
  const a0 = m0 ? doseAmount(m0, date) : { amount: null };
  const site0 = nextSite(medId);
  const d = existing ? clone(existing) : { id: uid(), medId, slot: opts.slot || null, status: opts.status || 'taken', t: date === today() ? nowHM() : opts.slot || '12:00', amount: a0.amount, unit: m0 && m0.unit, reason: 'Forgot', why: '', site: site0.next, note: '' };
  const fixed = !!(existing || opts.slot || opts.extra);
  const already = !existing && opts.extra ? takenCount(getDay(date), medId) : 0;
  const unitOf = m => (m && m.unit !== 'other' ? m.unit : 'units');
  const who = fixed
    ? `<input type="hidden" name="medId" value="${esc(medId)}"><div class="btns" style="justify-content:space-between"><p><strong>${esc(m0 ? m0.name : d.name || 'Medicine')}</strong>${d.slot ? ` <span class="muted">· scheduled ${fmtTime(d.slot)}</span>` : ''}</p>${m0 ? `<button type="button" class="btn small ghost" data-act="editMed" data-id="${m0.id}">Edit or remove this medicine</button>` : ''}</div>`
    : field('Medicine or supplement', `<select name="medId" id="f-medId">${list.map(m => `<option value="${m.id}" ${m.id === medId ? 'selected' : ''}>${esc(m.name)}${m.schedule && m.schedule.type === 'prn' ? ' (as needed)' : ''}</option>`).join('')}</select>`);
  openSheet({
    title: existing ? 'Edit dose' : opts.extra ? 'Log another dose' : 'Log a dose',
    body: `${who}${already ? `<p class="hint">Already logged as taken ${date === today() ? 'today' : 'that day'}: ${already} ${plural(already, 'dose', 'doses')}.</p>` : ''}
      ${group('Status', seg('status', ['Taken', 'Skipped'], d.status, { values: ['taken', 'skipped'] }))}
      <div class="row2">${timeWheel('t', 'Time', d.t)}${field(`Amount (<span data-unit>${esc(unitOf(m0))}</span>)`, numInput('amount', d.amount, 'min="0"'), 'data-when="status:taken"')}</div>
      ${field('Why was it skipped?', `<select name="reason" id="f-reason">${SKIP_REASONS.map(r => `<option ${r === d.reason ? 'selected' : ''}>${r}</option>`).join('')}</select>`, 'data-when="status:skipped"')}
      <div data-prn ${m0 && m0.schedule && m0.schedule.type === 'prn' ? '' : 'hidden'}>${field('What was it for?', textInput('why', d.why, 'e.g. Loose stools before travel'))}</div>
      <div data-site ${m0 && m0.form === 'injection' ? '' : 'hidden'}>${group(`Injection site${site0.last ? ` <span class="hint">last time: ${esc(site0.last)}</span>` : ''}`, seg('site', SITES, d.site, { values: SITES }))}</div>
      ${noteField(d.note)}`,
    onInput: (form, ev) => {
      if (!ev || ev.target.name !== 'medId') return;
      const m = meds[form.elements.medId.value];
      if (!m) return;
      form.elements.amount.value = doseAmount(m, date).amount ?? '';
      form.querySelectorAll('[data-unit]').forEach(el => { el.textContent = unitOf(m); });
      form.querySelector('[data-prn]').hidden = !(m.schedule && m.schedule.type === 'prn');
      form.querySelector('[data-site]').hidden = m.form !== 'injection';
    },
    onSave: fd => {
      const id = fd.get('medId'), m = meds[id], status = fd.get('status') || 'taken', amount = num(fd.get('amount'));
      const qty = status !== 'taken' ? 0 : m && m.strength && amount != null ? amount / m.strength : (m && m.qty) || 1;
      upsertEntry(date, 'doses', {
        id: d.id, medId: id, name: m ? m.name : d.name, slot: d.slot, status, t: fd.get('t'), amount, unit: m ? m.unit : d.unit, qty,
        reason: status === 'skipped' ? fd.get('reason') : '', why: (fd.get('why') || '').trim(), site: m && m.form === 'injection' ? fd.get('site') || '' : '', note: (fd.get('note') || '').trim(),
      });
      if (!existing && m && m.schedule && m.schedule.type === 'interval' && status === 'taken' && !slotsFor(m, date).length) {
        const m2 = clone(m); m2.schedule.anchor = date; saveMed(m2);
      }
      if (!existing) toast(status === 'taken' ? 'Dose logged' : 'Marked as skipped');
    },
    onDelete: existing ? () => removeEntry(date, 'doses', d.id, 'dose') : null,
  });
}
function takeDose(date, medId, slot) {
  const m = D().meds[medId];
  if (!m) return;
  if (m.form === 'injection') return sheetDose(date, { medId, slot });
  const a = doseAmount(m, date), id = uid();
  upsertEntry(date, 'doses', { id, medId, name: m.name, slot, status: 'taken', t: date === today() ? nowHM() : slot, amount: a.amount, unit: m.unit, qty: a.qty ?? 1, note: '' });
  toast(`Took ${m.name}`, 'Undo', () => mutDay(date, d => { d.doses = d.doses.filter(x => x.id !== id); }));
}
function takeAll(date, slot) {
  const day = getDay(date), now = date === today() ? nowHM() : slot, added = [];
  for (const m of Object.values(D().meds)) {
    if (!slotsFor(m, date).some(s => s.time === slot)) continue;
    if ((day.doses || []).some(x => x.medId === m.id && x.slot === slot)) continue;
    const a = doseAmount(m, date);
    added.push({ id: uid(), medId: m.id, name: m.name, slot, status: 'taken', t: now, amount: a.amount, unit: m.unit, qty: a.qty ?? 1, note: '' });
  }
  if (!added.length) return;
  mutDay(date, d => { d.doses.push(...added); });
  toast(`Logged ${added.length} doses`, 'Undo', () => mutDay(date, d => { d.doses = d.doses.filter(x => !added.some(a => a.id === x.id)); }));
}
function sheetDoseGroup(date, ids) {
  const doses = (getDay(date).doses || []).filter(x => ids.includes(x.id));
  if (doses.length === 1) return sheetDose(date, { dose: doses[0] });
  openSheet({
    title: `Doses at ${fmtTime(doses[0] && doses[0].t)}`,
    body: `<ul class="dose-list">${doses.map(x => { const m = D().meds[x.medId]; return `<li class="dose-row"><div class="dose-main"><span class="dose-name">${esc(m ? m.name : x.name)}</span><span class="dose-amt">${x.status === 'taken' ? `Taken${x.amount != null ? ` · ${fmtNum(x.amount)} ${esc(x.unit || '')}` : ''}` : `Skipped · ${esc(x.reason || '')}`}</span></div><button type="button" class="btn small" data-act="editDose" data-id="${x.id}">Edit</button></li>`; }).join('')}</ul>`,
  });
}

/* ---------- sleep ---------- */
// Vertical wheels: swipe, tap a value, or use the arrow keys. Each column fires a "pick" event when its value changes.
const WHEEL_H = 28;
// Phones set to a 12-hour clock get hour, minute and AM/PM wheels; others get 0–23 and minutes.
const H12 = (() => { try { return new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12 !== false; } catch (e) { return true; } })();
function wheelCol(items, value, label) {
  const i = Math.max(0, items.findIndex(([v]) => String(v) === String(value)));
  return `<div class="wheel" tabindex="0" role="spinbutton" aria-label="${esc(label)}" aria-valuetext="${esc(items[i][1])}" data-v="${esc(items[i][0])}">
    <div class="wheel-band" aria-hidden="true"></div><div class="wheel-pad"></div>${items.map(([v, t], k) => `<div class="wheel-item ${k === i ? 'on' : ''}" data-v="${esc(v)}">${esc(t)}</div>`).join('')}<div class="wheel-pad"></div></div>`;
}
// A 0–10 count (it grows if an older entry has more).
function wheel(name, label, value, max = 10) {
  const top = Math.max(max, value);
  return `<div class="field wheel-field" data-wheel-field><span class="lbl">${label}</span>${wheelCol(Array.from({ length: top + 1 }, (_, i) => [i, String(i)]), value, label)}<input type="hidden" name="${name}" value="${value}"></div>`;
}
// A wheel of words that starts at "–" (not answered). `items` is [[value, word], ...].
function wordWheel(name, label, items, value) {
  const v = value == null ? '' : value;
  return `<div class="field wheel-field" data-wheel-field><span class="lbl">${label}</span>${wheelCol([['', '–']].concat(items), v, label).replace('class="wheel"', 'class="wheel words"')}<input type="hidden" name="${name}" value="${v}"></div>`;
}
// A time of day on wheels: hour, minutes in 5-minute steps (plus the exact minute already set, so nothing is rounded)
// and AM/PM on 12-hour phones. The value is kept as HH:MM in a hidden input.
function timeCols(name, label, hm, attrs = '') {
  const m = (toMin(hm) ?? toMin(nowHM())) % 1440, h = Math.floor(m / 60), mm = m % 60;
  const steps = Array.from({ length: 12 }, (_, i) => i * 5);
  if (!steps.includes(mm)) steps.push(mm);
  const mins = steps.sort((x, y) => x - y).map(x => [x, pad(x)]);
  const cols = H12
    ? wheelCol(Array.from({ length: 12 }, (_, i) => [i + 1, String(i + 1)]), h % 12 || 12, `${label}, hour`) + '<span class="tw-colon">:</span>' + wheelCol(mins, mm, `${label}, minutes`) + wheelCol([['AM', 'AM'], ['PM', 'PM']], h >= 12 ? 'PM' : 'AM', `${label}, AM or PM`)
    : wheelCol(Array.from({ length: 24 }, (_, i) => [i, pad(i)]), h, `${label}, hour`) + '<span class="tw-colon">:</span>' + wheelCol(mins, mm, `${label}, minutes`);
  return `<div class="time-wheel" data-time-wheel><button type="button" class="time-pill" data-act="timeOpen" aria-expanded="false" aria-label="${esc(label)}: ${esc(fmtTime(fromMin(m)))}. Change"><span data-time-text>${esc(fmtTime(fromMin(m)))}</span><small>Change</small></button>
    <div class="tw-cols ${H12 ? 'h12' : ''}" hidden>${cols}</div><input type="hidden" name="${name}" value="${fromMin(m)}" ${attrs}></div>`;
}
function timeWheel(name, label, hm) { return `<div class="field"><span class="lbl">${label}</span>${timeCols(name, label, hm)}</div>`; }
function initWheels(root) {
  root.querySelectorAll('.wheel').forEach(w => {
    if (w.dataset.on) return;
    w.dataset.on = '1';
    const items = [...w.querySelectorAll('.wheel-item')];
    const idx = () => Math.max(0, items.findIndex(x => x.dataset.v === w.dataset.v));
    const set = i => {
      i = clamp(i, 0, items.length - 1);
      if (items[i].dataset.v === w.dataset.v) return;
      w.dataset.v = items[i].dataset.v; w.setAttribute('aria-valuetext', items[i].textContent);
      items.forEach((x, k) => x.classList.toggle('on', k === i));
      w.dispatchEvent(new Event('pick', { bubbles: true }));
    };
    const go = i => w.scrollTo({ top: clamp(i, 0, items.length - 1) * WHEEL_H, behavior: 'smooth' });
    w._sync = () => { const t = idx() * WHEEL_H; if (Math.abs(w.scrollTop - t) > 2) w.scrollTop = t; };
    w.scrollTop = idx() * WHEEL_H;
    w.addEventListener('scroll', () => set(Math.round(w.scrollTop / WHEEL_H)), { passive: true });
    w.addEventListener('click', e => { const it = e.target.closest('.wheel-item'); if (it) go(items.indexOf(it)); });
    w.addEventListener('keydown', e => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault(); const i = idx() + (e.key === 'ArrowDown' ? 1 : -1); go(i); set(i);
    });
  });
}
function syncWheels(root) { root.querySelectorAll('.wheel').forEach(w => { if (w._sync && w.offsetParent) w._sync(); }); }
// A wheel changed: update the hidden input of its field and let the form recalculate.
document.addEventListener('pick', e => {
  const field = e.target.closest('[data-wheel-field], [data-time-wheel]');
  if (!field) return;
  const input = field.querySelector('input[type=hidden]'), v = [...field.querySelectorAll('.wheel')].map(w => w.dataset.v);
  if (field.hasAttribute('data-wheel-field')) input.value = v[0];
  else {
    input.value = fromMin((H12 ? (Number(v[0]) % 12) + (v[2] === 'PM' ? 12 : 0) : Number(v[0])) * 60 + Number(v[1]));
    const t = field.querySelector('[data-time-text]'); if (t) t.textContent = fmtTime(input.value);
  }
  input.dispatchEvent(new Event('input', { bubbles: true }));
});
// How long it took to fall asleep, as one of four choices.
const LATENCY = [[0, 'Straight away'], [15, 'About 15 min'], [30, 'About 30 min'], [60, 'An hour or more']];
const latencyChoice = s => { const m = ((toMin(s.asleep) ?? 0) - (toMin(s.inBed) ?? 0) + 1440) % 1440; return m < 8 ? 0 : m < 23 ? 15 : m < 45 ? 30 : 60; };
function sheetSleep(date, prefill) {
  const cur = getDay(date).sleep, last = lastSleep(date);
  const base = cur || Object.assign({ inBed: '23:00', asleep: '23:15', wake: '07:00', up: '07:00' }, last ? { inBed: last.inBed, asleep: last.asleep, wake: last.wake, up: last.up } : {});
  const s = Object.assign({ quality: 3, pain: 0, other: 0, factors: [], note: '' }, base, prefill || {});
  const auto = autoFactors(date);
  // Two times and one tap: bedtime, wake time and roughly how long it took to fall asleep.
  // "Fell asleep" is worked out from them, and getting up is taken as the wake time.
  openSheet({
    title: `Night before ${date === today() ? 'today' : fmtDay(date)}`,
    body: `<div class="row2 time-wheels">${timeWheel('inBed', 'Went to bed', s.inBed)}${timeWheel('wake', 'Woke up', s.wake)}</div>
      ${group('Took to fall asleep', seg('lat', LATENCY.map(x => x[1]), latencyChoice(s), { values: LATENCY.map(x => x[0]) }))}
      <p class="calc" data-calc></p>
      ${group('Sleep quality', scale5('quality', s.quality, 'very poor', 'great'))}
      ${optSlider('morning', 'How do you feel after waking up?', morningScore(s), 'Drowsy, groggy', 'Calm, alert', 0, 10)}
      <div class="row2 wheels">${wheel('pain', 'Woke from pain', s.pain || 0)}${wheel('other', 'Woke for other reasons', s.other || 0)}</div>
      <p class="wake-total" data-wake-total></p>
      ${auto.length ? group('From your log the evening before', `<div class="info-chips">${auto.map(a => `<span class="fact">${esc(a)}</span>`).join('')}</div>`) : ''}
      ${group('Before bed', chips('factor', BEFORE_BED.map(x => x[1]), s.factors || [], BEFORE_BED.map(x => x[0])))}
      ${group('During the night', chips('factor', DURING_NIGHT.map(x => x[1]), s.factors || [], DURING_NIGHT.map(x => x[0])))}
      ${noteField(s.note)}`,
    onInput: form => {
      const v = n => form.elements[n].value;
      const c = sleepCalc(date, { inBed: v('inBed'), asleep: fromMin(toMin(v('inBed')) + (Number(v('lat')) || 0)), wake: v('wake'), up: v('wake') });
      const out = form.querySelector('[data-calc]');
      const tot = form.querySelector('[data-wake-total]');
      if (!c || c.total <= 0) { out.textContent = 'Waking up should come after falling asleep.'; tot.textContent = ''; return; }
      out.textContent = `${fmtDur(c.total)} asleep · ${fmtDur(c.inBedDur)} in bed`;
      const pain = Number(v('pain')) || 0, other = Number(v('other')) || 0, n = c.trips + pain + other;
      const parts = [c.trips ? `${c.trips} for the bathroom (from your log)` : '', pain ? `${pain} from pain` : '', other ? `${other} for other reasons` : ''].filter(Boolean);
      tot.textContent = n ? `You woke up ${n} ${plural(n, 'time', 'times')} in total: ${parts.join(', ')}.` : 'No wake-ups: you slept through.';
    },
    onSave: fd => {
      const x = { inBed: fd.get('inBed'), asleep: fromMin(toMin(fd.get('inBed')) + (Number(fd.get('lat')) || 0)), wake: fd.get('wake'), up: fd.get('wake'), quality: Number(fd.get('quality')) || null, morning: fd.get('morning') === '' || fd.get('morning') == null ? null : Number(fd.get('morning')), pain: num(fd.get('pain')) || 0, other: num(fd.get('other')) || 0, factors: fd.getAll('factor'), note: (fd.get('note') || '').trim() };
      const c = sleepCalc(date, x);
      if (!c || c.total <= 0 || c.latency < 0) { toast('Check the times: waking up should come after going to sleep.'); return false; }
      mutDay(date, d => { d.sleep = x; });
      const pend = D().settings.sleepPending;
      if (pend && pend.date <= date) { D().settings.sleepPending = null; saveSettings(); }
      if (!cur) toast(`Logged ${fmtDur(c.total)} of sleep`);
    },
    onDelete: cur ? () => { const old = cur; mutDay(date, d => { d.sleep = null; }); toast('Deleted night', 'Undo', () => mutDay(date, d => { d.sleep = old; })); } : null,
  });
}

/* ---------- medicine editor ---------- */
function timeRow(t) { return `<div class="time-row">${timeCols('time', 'Dose time', t)}<button type="button" class="icon-btn" data-act="rmTime" aria-label="Remove this time">${icon('x')}</button></div>`; }
function collectMed(fd, base) {
  const m = clone(base);
  m.kind = fd.get('kind') || 'medicine';
  m.name = (fd.get('name') || '').trim();
  m.category = m.kind === 'medicine' ? fd.get('category') || 'Other' : '';
  m.form = fd.get('form') || 'tablet';
  m.strength = num(fd.get('strength'));
  m.unit = fd.get('unit') || 'mg';
  m.qty = num(fd.get('qty')) || 1;
  const type = fd.get('stype') || 'daily', times = fd.getAll('time').filter(Boolean).sort();
  const n = Math.max(1, Math.round(num(fd.get('everyN')) || 1));
  m.schedule = { type, times: times.length ? times : ['08:00'], weekdays: fd.getAll('wd').map(Number), everyDays: fd.get('everyU') === 'weeks' ? n * 7 : n, anchor: fd.get('anchor') || today() };
  if (type === 'interval') m.schedule.times = m.schedule.times.slice(0, 1);
  m.taper = { on: m.kind === 'medicine' && fd.get('taperOn') === 'on', startDose: num(fd.get('tStart')), step: num(fd.get('tStep')) || 0, everyDays: Math.max(1, Math.round(num(fd.get('tEvery')) || 7)), endDose: num(fd.get('tEnd')) || 0, startDate: fd.get('tDate') || today() };
  m.food = fd.get('food') || 'any';
  m.instructions = (fd.get('instructions') || '').trim();
  m.startDate = fd.get('startDate') || today();
  m.endDate = fd.get('endDate') || '';
  m.refillDays = num(fd.get('refillDays')) ?? 7;
  return m;
}
function sheetMed(existing) {
  const m = existing ? clone(existing) : newMed();
  const s = m.schedule, tp = m.taper;
  const weeks = s.everyDays % 7 === 0, everyN = weeks ? s.everyDays / 7 : s.everyDays;
  const anchor = s.type === 'interval' ? nextDue(m, today()) || s.anchor : s.anchor || today();
  const st = stockLeft(m);
  const opt = (v, cur, label = v) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(label)}</option>`;
  openSheet({
    title: existing ? `Edit ${m.name}` : 'Add a medicine or supplement',
    saveLabel: existing ? 'Save changes' : 'Add',
    extraFoot: existing && !isStopped(m) ? '<button type="button" class="btn ghost" data-act="stopMed">Stop taking</button>' : '',
    body: `${group('Type', seg('kind', ['Medicine', 'Vitamin', 'Supplement'], m.kind, { values: ['medicine', 'vitamin', 'supplement'] }))}
      ${existing ? '' : group('Quick start', `<div class="presets">${PRESETS.map((p, i) => `<button type="button" class="chip-btn" data-act="preset" data-i="${i}" data-when="kind:${p.kind}">${esc(p.name)}</button>`).join('')}</div>`)}
      ${field('Name', textInput('name', m.name, 'e.g. Mesalamine', 'required'))}
      <div class="row2">
        ${field('Category', `<select name="category" id="f-category">${CATEGORIES.map(c => opt(c, m.category)).join('')}</select>`, 'data-when="kind:medicine"')}
        ${field('Form', `<select name="form" id="f-form">${Object.entries(FORMS).map(([k, v]) => opt(k, m.form, v[0])).join('')}</select>`)}
      </div>
      <div class="row3">
        ${field('Strength of one <span data-formword>unit</span>', numInput('strength', m.strength, 'min="0" placeholder="e.g. 1.2"'))}
        ${field('Unit', `<select name="unit" id="f-unit">${UNITS.map(u => opt(u, m.unit)).join('')}</select>`)}
        ${field('How many per dose', numInput('qty', m.qty, 'min="0.25" step="0.25"'), 'data-when="taperOn:"')}
      </div>
      <p class="calc" data-dose></p>
      ${group('When', seg('stype', ['Every day', 'Some weekdays', 'Every few days or weeks', 'As needed'], s.type, { values: ['daily', 'weekly', 'interval', 'prn'] }))}
      ${group('Days', chips('wd', WEEKDAYS, s.weekdays || [], [1, 2, 3, 4, 5, 6, 7]), 'data-when="stype:weekly"')}
      <div class="row2" data-when="stype:interval">
        ${field('Every', `<div class="inline">${numInput('everyN', everyN, 'min="1" step="1"')}<select name="everyU" id="f-everyU">${opt('weeks', weeks ? 'weeks' : 'days')}${opt('days', weeks ? 'weeks' : 'days')}</select></div>`)}
        ${field('Next dose on', `<input type="date" name="anchor" id="f-anchor" value="${esc(anchor)}">`)}
      </div>
      ${group('Time of day', `<div class="times" data-times>${(s.times && s.times.length ? s.times : ['08:00']).map(timeRow).join('')}</div><div><button type="button" class="btn small ghost" data-act="addTime" data-when="stype:daily,weekly">${icon('plus')}Add another time</button></div>`, 'data-when="stype:daily,weekly,interval"')}
      <div class="field" data-when="kind:medicine">
        <label class="toggle"><input type="checkbox" name="taperOn" id="f-taperOn" ${tp.on ? 'checked' : ''}><span>Tapering dose, for example a steroid that steps down each week</span></label>
        <div data-when="taperOn:on" class="field">
          <div class="row2">
            ${field('Starting dose (<span data-unitword>mg</span>)', numInput('tStart', tp.startDose, 'min="0"'))}
            ${field('Starting on', `<input type="date" name="tDate" id="f-tDate" value="${esc(tp.startDate)}">`)}
            ${field('Reduce by (<span data-unitword>mg</span>)', numInput('tStep', tp.step, 'min="0"'))}
            ${field('Every (days)', numInput('tEvery', tp.everyDays, 'min="1" step="1"'))}
            ${field('Stop at (<span data-unitword>mg</span>)', numInput('tEnd', tp.endDose, 'min="0"'))}
          </div>
          <p class="calc" data-taper></p>
        </div>
      </div>
      ${group('Food', seg('food', ['Any time', 'With food', 'Empty stomach'], m.food, { values: ['any', 'with', 'empty'] }))}
      ${field('Instructions or reminders', textInput('instructions', m.instructions, 'e.g. Keep 2 hours apart from calcium'))}
      <div class="row2">${field('Started', `<input type="date" name="startDate" id="f-startDate" value="${esc(m.startDate)}">`)}${field('Ends <span class="hint">optional</span>', `<input type="date" name="endDate" id="f-endDate" value="${esc(m.endDate)}">`)}</div>
      <div class="row2">${field('Number on hand <span class="hint">optional</span>', numInput('stock', st ? st.left : '', 'min="0" placeholder="e.g. 60"'))}${field('Warn when days left', numInput('refillDays', m.refillDays ?? 7, 'min="0" step="1"'))}</div>`,
    onInput: form => {
      const x = collectMed(new FormData(form), m);
      form.querySelectorAll('[data-formword]').forEach(el => { el.textContent = formWord(x.form, 1); });
      form.querySelectorAll('[data-unitword]').forEach(el => { el.textContent = x.unit === 'other' ? 'units' : x.unit; });
      const dt = doseText(x, today());
      form.querySelector('[data-dose]').textContent = dt ? `Each dose today: ${dt}` : '';
      const tpEl = form.querySelector('[data-taper]');
      if (tpEl) tpEl.textContent = x.taper.on ? taperText(x) || 'Enter a starting dose to see the plan.' : '';
    },
    onSave: fd => {
      const x = collectMed(fd, m);
      if (!x.name) { toast('Add a name.'); return false; }
      if (x.schedule.type === 'weekly' && !x.schedule.weekdays.length) { toast('Pick at least one day.'); return false; }
      if (x.taper.on && x.taper.startDose == null) { toast('Add the starting dose for the taper.'); return false; }
      const stock = num(fd.get('stock'));
      if (stock == null) x.stock = null;
      else if (!st || stock !== st.left) x.stock = { count: stock, date: today(), time: nowHM() };
      if (existing) {
        const before = `${doseText(existing)} · ${scheduleText(existing)}`, after = `${doseText(x)} · ${scheduleText(x)}`;
        if (before !== after) x.changes = (x.changes || []).concat({ date: today(), text: after }).slice(-20);
      }
      saveMed(x);
      toast(existing ? 'Saved' : `Added ${x.name}`);
    },
    onDelete: existing ? () => { const old = clone(existing); deleteMed(existing.id); toast(`Deleted ${old.name}`, 'Undo', () => saveMed(old)); } : null,
  });
  sheetCtx.medId = m.id;
}
function applyPreset(form, p) {
  const set = (n, v) => { const el = form.elements[n]; if (!el) return; if (typeof RadioNodeList !== 'undefined' && el instanceof RadioNodeList) { for (const r of el) r.checked = r.value === v; } else el.value = v; };
  set('name', p.name);
  if (p.category) set('category', p.category);
  set('form', p.form); set('unit', p.unit); set('stype', p.schedule || 'daily');
  if (form.elements.taperOn) form.elements.taperOn.checked = !!p.taper;
  if (p.schedule === 'interval') { set('everyN', p.form === 'infusion' ? '8' : '2'); set('everyU', 'weeks'); }
  applyWhen(form);
  if (sheetCtx && sheetCtx.onInput) sheetCtx.onInput(form, null);
}
function sheetRefill(m) {
  openSheet({
    title: `Refill ${m.name}`,
    body: `${field(`How many ${formWord(m.form, 2)} do you have now?`, numInput('count', '', 'min="0" required'))}<p class="hint">This resets the count. Doses you log from now on come off it.</p>`,
    onSave: fd => { const c = num(fd.get('count')); if (c == null) return false; const x = clone(m); x.stock = { count: c, date: today(), time: nowHM() }; saveMed(x); toast('Stock updated'); },
  });
}

/* ---------- voice ---------- */
// Only in the installed app on a phone or tablet, and only if the browser can recognise speech.
// The browser's own speech service does the listening. The app only gets the words, and asks before saving.
const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
function voiceAvailable() {
  try { return !!SpeechRec && isInstalled() && window.matchMedia('(pointer: coarse)').matches; } catch (e) { return false; }
}
function updateMic(onboarding) {
  const on = S.ready && !onboarding && S.tab === 'day' && voiceAvailable() && R.settings.showMic !== false;
  $('#mic').hidden = !on;
  document.body.classList.toggle('has-mic', on);
}
// The button gets out of the way while the page is moving.
let micT = 0;
window.addEventListener('scroll', () => {
  document.body.classList.add('scrolling');
  clearTimeout(micT); micT = setTimeout(() => document.body.classList.remove('scrolling'), 500);
}, { passive: true });
const VOICE_HELP = '<p class="hint">Try: “Add two glasses of water”, “Bathroom trip with a little blood and pain 4”, “Took my” and a medicine name, or “Log a meal”.</p>';
function startVoice() {
  if (R.settings.voiceOk) return listen();
  openSheet({
    title: 'Log by voice',
    body: `<p>When you speak, your browser's speech service turns it into text. On Android that is usually Google, so <strong>your voice may be sent to Google</strong>. It needs an internet connection.</p><p>IBD Tracker gets only the words. It doesn't record or keep your voice, and your log stays on this device.</p><p>You always confirm before anything is saved. You can hide the button in More › Settings.</p>`,
    saveLabel: 'Turn on voice',
    onSave: () => { R.settings.voiceOk = true; if (!SAMPLE) saveSettings(); listen(); return false; },
  });
}
function listen() {
  let rec, done = false, heard = '', alts = [];
  const finish = fn => { if (done) return; done = true; fn(); };
  openSheet({
    title: 'Listening…', closeLabel: 'Cancel',
    body: `<p class="voice-text" aria-live="polite">Speak now</p>${VOICE_HELP}`,
    onClose: () => { done = true; try { rec.abort(); } catch (e) { /* already stopped */ } },
  });
  const line = $('.voice-text');
  try {
    rec = new SpeechRec();
    rec.lang = /^en/i.test(navigator.language || '') ? navigator.language : 'en-US';
    rec.interimResults = true; rec.maxAlternatives = 3; rec.continuous = false;
    rec.onresult = e => {
      const r = e.results[e.results.length - 1];
      heard = r[0].transcript.trim(); alts = [...r].map(a => a.transcript.trim());
      if (heard) line.textContent = `“${heard}”`;
      if (r.isFinal) finish(() => voiceHeard(alts));
    };
    rec.onerror = e => finish(() => voiceProblem({
      'not-allowed': 'The microphone is blocked. Allow it for this app in your phone settings, then try again.',
      'service-not-allowed': 'Speech recognition isn\'t allowed on this device.',
      'audio-capture': 'No microphone was found.',
      network: 'Speech recognition needs an internet connection.',
      'no-speech': 'I didn\'t hear anything.',
    }[e.error] || 'Speech recognition stopped.'));
    rec.onend = () => finish(() => (heard ? voiceHeard(alts) : voiceProblem('I didn\'t hear anything.')));
    rec.start();
  } catch (e) { finish(() => voiceProblem('Speech recognition couldn\'t start.')); }
}
function voiceProblem(msg) {
  openSheet({ title: 'Log by voice', closeLabel: 'Close', body: `<p>${esc(msg)}</p>${VOICE_HELP}`, extraFoot: '<button type="button" class="btn" data-act="voiceAgain">Try again</button>' });
}
// Turns a sentence into one simple action. Anything unclear is refused, not guessed.
// Reads the details of a bathroom trip out of a sentence. s is lower case with single spaces and a space at each end.
// Returns what to fill in (pre), words for it (set), what the person has to check or choose (ask), and the rest of the sentence.
function parseBmVoice(s) {
  const pre = {}, set = [], ask = [], T = '(?:blood|mucus|pain|cramps|cramping|urgency|gas)';
  Object.entries({ one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }).forEach(([w, n]) => { s = s.replace(new RegExp(` ${w}(?= )`, 'g'), ` ${n}`); });
  // Finds a phrase, removes it from the sentence and returns the match.
  const take = re => { const m = s.match(re); if (m) s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length); return m; };
  let m, timed = false, kind = 'bm';
  while (take(/ (?:(?:at|around|about) )?\d{1,2}(?: \d{2})? ?(?:am|pm|a\.m\.?|p\.m\.?|oclock)(?= )/) || take(/ (?:\d+|an|half an) (?:minutes?|mins?|hours?) ago(?= )/) || take(/ (?:earlier|this morning|this afternoon|this evening|just now)(?= )/)) timed = true;
  // "No blood", "without pain", "no blood or mucus"
  const none = new Set();
  while ((m = take(new RegExp(` (?:no|without|without any|not any) (${T}(?: ${T})* (?:or|nor) ${T}|${T})(?= )`)))) m[1].split(' ').forEach(w => none.add(/^cramp/.test(w) ? 'pain' : w));
  if (none.has('blood')) { pre.blood = 0; set.push('no blood'); }
  if (none.has('mucus')) { pre.mucusLvl = 0; set.push('no mucus'); }
  if (none.has('pain')) { pre.pain = 0; set.push('no pain'); }
  if (none.has('urgency')) { pre.urgency = 0; set.push('no urgency'); }
  if (none.has('gas')) set.push('no gas');
  const LOT = 'a lot of|lots of|loads of|plenty of|heavy|too much|much', SOME = 'some|moderate', BIT = 'a little bit of|a little|little|a bit of|a small amount of|slight|small', TRACE = 'a trace of|traces of|trace';
  const size = w => (!w ? 0 : new RegExp(`^(?:${LOT})$`).test(w) ? 4 : new RegExp(`^(?:${SOME})$`).test(w) ? 3 : new RegExp(`^(?:${BIT})$`).test(w) ? 2 : 1);
  const how = `(?:(${LOT}|${SOME}|${BIT}|${TRACE}) )?`;
  // Stool type
  if ((m = take(/ type (\d+(?:\.\d+)?|for|to|too)(?= )/))) {
    const n = { for: 4, to: 2, too: 2 }[m[1]] || Number(m[1]);
    if (Number.isInteger(n) && n >= 1 && n <= 7) { pre.bristol = n; set.push(`stool type ${n}`); } else ask.push('Stool type goes from 1 to 7. Choose one.');
  } else if (take(/ (?:watery|liquid|all liquid)(?= )/)) { pre.bristol = 7; set.push('stool type 7, watery'); take(/ (?:loose|diarrhea|diarrhoea)(?= )/); }
  else if (take(/ (?:loose|mushy|diarrhea|diarrhoea)(?= )/)) { pre.bristol = 6; set.push('stool type 6'); ask.push('Stool type: you said it was loose, so I set 6. Choose 7 if it was all liquid.'); }
  else if (take(/ (?:hard|lumpy|normal|soft|formed|solid)(?= )/)) ask.push('Stool type: choose the closest one.');
  // Blood
  if ((m = take(/ (?:mostly|all|mainly|only) blood(?= )/))) { pre.blood = 3; set.push('mostly blood'); }
  else if ((m = take(new RegExp(` ${how}(?:(?:streaks?|spots?|specks?) of blood|blood (?:streaks?|spots?|specks?)|blood streaked)(?= )`)))) { pre.blood = 1; if (size(m[1])) pre.bloodAmt = size(m[1]); set.push(`blood: streaks${size(m[1]) ? ` (${AMOUNT[size(m[1])].toLowerCase()})` : ''}`); }
  else if ((m = take(new RegExp(` ${how}(?:(?:visible|bright|fresh|dark|red) )*(?:blood|bloody|bleeding)(?= )`)))) {
    pre.blood = size(m[1]) === 1 ? 1 : 2; if (size(m[1])) pre.bloodAmt = size(m[1]);
    set.push(`blood: ${BLOOD[pre.blood].toLowerCase()}${size(m[1]) ? ` (${AMOUNT[size(m[1])].toLowerCase()})` : ''}`);
    ask.push(`Blood: I set ${BLOOD[pre.blood]}. Change it if another level fits better.`);
  }
  // Mucus
  if ((m = take(new RegExp(` (?:streaks? of mucus|mucus streaks?)(?= )`)))) { pre.mucusLvl = 1; set.push('mucus: streaks'); }
  else if ((m = take(new RegExp(` ${how}mucus(?= )`)))) { pre.mucusLvl = size(m[1]) === 4 ? 3 : 2; set.push(`mucus: ${MUCUS[pre.mucusLvl].toLowerCase()}`); if (pre.mucusLvl === 2) ask.push('Mucus: I set Visible. Change it if another level fits better.'); }
  // Pain: only a number is filled in. "Mild" or "bad" is left for the person to rate.
  const P = '(?:(?:belly|stomach|tummy|abdominal|abdomen) )?(?:pain|cramps|cramping|cramp)', askPain = 'Pain: set the slider from 0 to 10.';
  if ((m = take(new RegExp(` ${P}(?: (?:level|score|of|is|was|at|about))* (\\d+(?:\\.\\d+)?)(?: out of 10)?( (?:to|or) \\d+)?(?= )`))) || (m = take(new RegExp(` (\\d+(?:\\.\\d+)?) out of 10( )?(?:of )?${P}(?= )`)))) {
    const n = Number(m[1]);
    if (Number.isInteger(n) && n <= 10 && !(m[2] || '').trim()) { pre.pain = n; set.push(`pain ${n} out of 10`); } else ask.push(askPain);
  } else if ((m = take(new RegExp(` ${P}(?: (?:level|score))? (for|to|too)(?= (?:and |with |but |$)| $)`)))) {
    // "Pain four" is often heard as "pain for".
    pre.pain = m[1] === 'for' ? 4 : 2; set.push(`pain ${pre.pain} out of 10`); ask.push(`Pain: I heard “${m[1]}” and took it as ${pre.pain}.`);
  } else if (take(new RegExp(` (?:(?:${LOT}|${SOME}|${BIT}|mild|severe|bad|strong|sharp|very|really) )*(?:${P}|painful|crampy)(?= )`))) ask.push(askPain);
  // Urgency
  if (take(/ (?:(?:had |an |i )*accident|didnt make it)(?= )/)) { pre.urgency = 3; set.push('urgency: accident'); }
  else if (take(/ (?:not urgent|could wait)(?= )/)) { pre.urgency = 0; set.push('no urgency'); }
  else if (take(/ (?:(?:had to go )?(?:right away|immediately|straight away)|could ?(?:not|nt) (?:wait|hold it)|very urgent|extremely urgent|barely made it)(?= )/)) { pre.urgency = 2; set.push('urgency: had to go right away'); take(/ (?:urgent|urgency)(?= )/); }
  else if (take(/ (?:(?:had to |i )*(?:hurry|hurried|rush|rushed))(?= )/)) { pre.urgency = 1; set.push('urgency: had to hurry'); take(/ (?:urgent|urgency)(?= )/); }
  else if (take(/ (?:urgent|urgently|urgency)(?= )/)) ask.push('Urgency: choose Had to hurry or Had to go right away.');
  // Night, urge, gas
  if (take(/ (?:it )?(?:woke me up|woke me|woke up)(?= )/)) { pre.night = true; set.push('woke you up'); }
  if (take(/ (?:nothing came(?: out)?|just an urge|only an urge|urge)(?= )/)) { kind = 'urge'; set.push('nothing came'); }
  else if (take(/ (?:just|only) gas(?= )/)) { kind = 'gas'; set.push('just gas'); }
  else if (take(/ (?:passed |some |a lot of |lots of )*(?:gas|gassy)(?= )/)) { pre.gas = true; set.push('passed gas too'); }
  if (take(/ (?:at|around) \d{1,2}(?: \d{2})?(?= )/)) timed = true;
  if (timed) ask.push('Time: voice can\'t set it. Change it below if it wasn\'t now.');
  return { pre, set, ask, kind, rest: s.replace(/ +/g, ' ') };
}
function parseVoice(text) {
  let s = ' ' + text.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9. ]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  const has = re => re.test(s);
  // A bathroom trip: read its details first, so "no blood" or "pain 4" isn't mistaken for something else.
  const trip = has(BM_WORDS) ? parseBmVoice(s) : null;
  if (trip) s = trip.rest;
  if (has(/ (no|not|didnt|havent|dont|wasnt|never|remove|delete|undo|cancel|skip|skipped|forgot|missed) /)) return { no: 'I can only add entries by voice. Change or delete them on the screen.' };
  if (has(/ yesterday| last night| tomorrow/)) return { no: 'Voice only logs things for right now. For another day, use the arrows next to the date.' };
  const words = t => t.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter(Boolean);
  const meds = Object.values(D().meds).filter(m => medActiveOn(m, today()) && words(m.name).some(w => w.length >= 4 && !KIND_WORDS.has(w) && s.includes(` ${w} `)));
  const hits = [];
  if (has(/ water /)) hits.push('water');
  if (trip) hits.push('bm');
  if (has(/ (beer|beers|wine|wines|whisky|whiskey|alcohol|alcoholic) /)) hits.push('drinks');
  if (has(/ (cigarette|cigarettes|smoked) /)) hits.push('cigs');
  if (meds.length || has(/ (medicine|medicines|medication|medications|meds|tablet|tablets|pill|pills|dose) /)) hits.push('dose');
  if (has(/ (meal|food|ate|eaten|breakfast|lunch|dinner|snack) /)) hits.push('meal');
  if (has(/ nap /)) hits.push('nap'); else if (has(/ (sleep|slept) /)) hits.push('sleep');
  if (has(/ (exercise|exercised|walk|walked|workout|yoga|run|ran|gym) /)) hits.push('ex');
  if (has(/ (check in|checkin|symptoms|feeling) /)) hits.push('checkin');
  if (!hits.length) return null;
  if (hits.length > 1 || meds.length > 1) return { no: 'I heard more than one thing. Say one at a time.' };
  const k = hits[0], nums = s.trim().split(' ').map(w => (/^\d+(\.\d+)?$/.test(w) ? Number(w) : ({ two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, half: 0.5, couple: 2, few: 99, several: 99, many: 99, dozen: 99, hundred: 99 }[w] ?? (/(teen|ty|eleven|twelve)$/.test(w) && /^(eleven|twelve|thir|four|fif|six|seven|eigh|nine|twen|for)/.test(w) ? 99 : null)))).filter(n => n != null);
  if (nums.length > 1) return { no: 'I heard more than one number. Say one thing at a time.' };
  const n = nums.length ? nums[0] : 1;
  if (['water', 'drinks', 'cigs'].includes(k)) {
    if (has(/ (ml|millilitres?|milliliters?|litres?|liters?|bottles?|oz|ounces?) /) || !Number.isInteger(n) || n < 1 || n > 10) return { no: 'I can add 1 to 10 whole glasses, drinks or cigarettes at a time.' };
    return { k, n };
  }
  if (k === 'bm') {
    // Any detail goes to the form, filled in, so it can be checked. Only a plain single trip gets the short question.
    const many = n !== 1;
    if (many) trip.ask.unshift('This form logs one trip. Log the others one by one.');
    return many || trip.set.length || trip.ask.length ? { k, form: 'bm', trip } : { k };
  }
  if (k === 'dose') return meds.length && !nums.length ? { k, med: meds[0] } : { k, form: 'dose', med: meds[0] };
  return { k, form: k };
}
const BM_WORDS = / (bathroom|toilet|loo|poo|poop|pooped|bowel|stool|stools|diarrhea|diarrhoea) /;
const KIND_WORDS = new Set(['tablet', 'tablets', 'capsule', 'capsules', 'vitamin', 'vitamins', 'supplement', 'injection', 'oral', 'extended', 'release', 'acid', 'with', 'dose']);
function voiceHeard(alts) {
  // Use the first version of what was heard that makes sense.
  let text = alts[0] || '', p = null;
  for (const a of alts) { const r = parseVoice(a); if (r) { p = r; text = a; break; } }
  if (!p) return voiceProblem(`I heard “${text}”. I can't log that by voice.`);
  if (p.no) return voiceProblem(`I heard “${text}”. ${p.no}`);
  const date = today();
  if (S.date !== date || S.tab !== 'day') { S.date = date; S.followToday = true; S.tab = 'day'; S.tlKind = null; render(); }
  if (p.form === 'dose') return sheetDose(date, p.med ? { medId: p.med.id, extra: true } : {});
  if (p.trip) return sheetBm(date, null, p.trip.kind, { heard: text, pre: p.trip.pre, set: p.trip.set, ask: p.trip.ask });
  if (p.form) return openNew(p.form, date);
  const ask = (what, hint, save, foot = '') => openSheet({
    title: 'Log this?',
    body: `<p class="voice-text">${esc(what)}</p><p class="hint">I heard “${esc(text)}”.</p>${hint ? `<p class="hint">${hint}</p>` : ''}`,
    saveLabel: 'Yes, log it', extraFoot: foot, onSave: save,
  });
  const undoLast = (k, n) => () => mutDay(date, d => { if (k === 'water') d.water = Math.max(0, (d.water || 0) - n); else d[k] = (d[k] || []).slice(0, -n); });
  if (p.k === 'water') return ask(`${p.n} ${plural(p.n, 'glass', 'glasses')} of water`, '', () => { mutDay(date, d => { d.water = clamp((d.water || 0) + p.n, 0, 40); }); toast('Water added', 'Undo', undoLast('water', p.n)); });
  if (p.k === 'drinks' || p.k === 'cigs') {
    const u = p.k === 'drinks' ? ['alcoholic drink', 'alcoholic drinks'] : ['cigarette', 'cigarettes'];
    return ask(`${p.n} ${plural(p.n, u[0], u[1])}`, '', () => { mutDay(date, d => { d[p.k] = (d[p.k] || []).concat(Array(p.n).fill(nowHM())).slice(0, 99); }); toast('Added', 'Undo', undoLast(p.k, p.n)); });
  }
  if (p.k === 'bm') {
    const t = nowHM(), night = isNightTime(t, date);
    return ask(`1 bathroom trip at ${fmtTime(t)}`, `No details are saved. ${scoreKind() === 'hbi' ? 'Stool type stays empty, so your score won\'t count it as loose' : 'Your score will count this trip as having no blood and no urgency'}.${night ? ' It is marked as a night trip.' : ''} If that\'s wrong, tap Add details.`, () => {
      const id = uid();
      upsertEntry(date, 'bm', { id, t, bristol: null, blood: 0, mucus: false, urgency: 0, pain: 0, night, note: '' });
      toast('Bathroom trip logged', 'Undo', () => mutDay(date, d => { d.bm = d.bm.filter(x => x.id !== id); }));
    }, '<button type="button" class="btn" data-act="voiceForm" data-kind="bm">Add details</button>');
  }
  // A medicine by name: today's nearest dose that isn't logged yet. If there is none, open the extra dose form.
  const m = p.med, doses = getDay(date).doses || [], now = toMin(nowHM());
  const slot = slotsFor(m, date).map(x => x.time).filter(x => !doses.some(d => d.medId === m.id && d.slot === x)).sort((a, b) => Math.abs(toMin(a) - now) - Math.abs(toMin(b) - now))[0];
  if (!slot) return sheetDose(date, { medId: m.id, extra: true });
  return ask(`${m.name}, ${fmtTime(slot)} dose`, `Marks it as taken now. ${esc(doseText(m, date) || '')}`, () => { takeDose(date, m.id, slot); if (m.form === 'injection') return false; });
}

/* ---------- toast ---------- */
function toast(msg, actLabel, fn, act2, fn2) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${actLabel ? `<button type="button">${esc(actLabel)}</button>` : ''}${act2 ? `<button type="button">${esc(act2)}</button>` : ''}`;
  el.hidden = false;
  clearTimeout(toast.t);
  const hide = () => { el.hidden = true; };
  if (actLabel) el.querySelector('button').onclick = () => { hide(); fn(); };
  if (act2) el.querySelectorAll('button')[1].onclick = () => { hide(); fn2(); };
  toast.t = setTimeout(hide, actLabel ? 6000 : 2800);
}

/* ---------- sample mode ---------- */
function enterSample() { SAMPLE = makeSample(); S.date = today(); S.followToday = true; S.histMonth = today().slice(0, 7); S.tab = 'today'; window.scrollTo(0, 0); render(); }
function exitSample() { SAMPLE = null; S.date = today(); S.followToday = true; S.tab = 'today'; window.scrollTo(0, 0); render(); }
function markReady() { if (S.ready) return; S.ready = true; applyScheme(R.settings.scheme, R.settings.theme); applyTextSize(R.settings.textSize); render(); }

/* ---------- export / import ---------- */
// On phones the share menu lets people save straight to Google Drive, iCloud Drive or Files.
// On computers the file goes to Downloads.
// Calendar files skip the share sheet (share = false): opening the download lets the calendar add the events.
async function saveFile(filename, text, mime, share = true) {
  let touch = false;
  try { touch = window.matchMedia('(pointer: coarse)').matches; } catch (e) { /* ignore */ }
  if (share && touch && navigator.canShare) {
    try {
      const file = new File([text], filename, { type: mime });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: filename });
        return 'shared';
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: mime }));
    a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    return 'downloaded';
  } catch (e) { toast("Couldn't save the file on this device."); return 'failed'; }
}
function gatherAll() {
  const days = clone(Object.values(D().days)).sort((a, b) => (a.date > b.date ? 1 : -1));
  return { app: 'ibd-tracker', version: 1, exportedAt: new Date().toISOString(), settings: clone(D().settings), meds: clone(Object.values(D().meds)), days };
}
async function exportJson() {
  const res = await saveFile(`ibd-tracker-backup-${today()}.json`, JSON.stringify(gatherAll(), null, 1), 'application/json');
  if ((res === 'shared' || res === 'downloaded') && !SAMPLE) {
    R.settings.lastBackup = new Date().toISOString(); R.settings.backupSnooze = null; saveSettings(); render();
    toast(res === 'shared' ? 'Backup saved' : 'Backup saved to your Downloads folder');
  }
}
async function exportCsv() {
  const all = gatherAll();
  const meds = Object.fromEntries(all.meds.map(m => [m.id, m]));
  const rows = [['Date', 'Time', 'Category', 'Item', 'Amount', 'Details', 'Note']];
  const add = (...r) => rows.push(r);
  for (const d of all.days) {
    const date = d.date;
    if (d.sleep) { const c = sleepCalc(date, d.sleep); add(date, d.sleep.wake, 'Sleep', 'Night', c ? fmtDur(c.total) : '', `In bed ${d.sleep.inBed}; asleep ${d.sleep.asleep}; woke ${d.sleep.wake}; up ${d.sleep.up}; quality ${d.sleep.quality ?? ''}/5; woke up feeling ${morningScore(d.sleep) ?? ''}/10; bathroom trips ${c ? c.trips : ''}; woke from pain ${d.sleep.pain || 0}; other ${d.sleep.other || 0}; ${(d.sleep.factors || []).map(sleepFactorLabel).join(', ')}`, d.sleep.note); }
    for (const x of d.naps || []) add(date, x.t, 'Nap', 'Nap', `${x.mins} min`, '', x.note);
    if (d.quick) { const b = bmDay(d); add(date, '', 'Bathroom, whole day', `${b.n} ${plural(b.n, 'trip', 'trips')}`, '', `${b.night} at night; ${QBLOOD_SAY[b.pts]}; worst urgency: ${URGENCY[b.urg]}`, ''); }
    for (const b of d.bm || []) add(date, b.t, 'Bathroom', b.tap ? 'Trip' : `Bristol type ${b.bristol ?? ''}`, '', b.tap ? 'Details not recorded' : `Blood: ${BLOOD[b.blood || 0]}${b.bloodAmt ? ` (${AMOUNT[b.bloodAmt].toLowerCase()})` : ''}${b.mucus ? `; mucus: ${MUCUS[mucusLevel(b)].toLowerCase()}` : ''}${b.watery != null ? `; ${WATERY[b.watery].toLowerCase()}` : ''}${b.gas ? '; passed gas too' : ''}; urgency: ${URGENCY[b.urgency || 0]}; pain ${b.pain || 0}/10${b.night ? '; at night' : ''}`, b.note);
    for (const x of d.meals || []) add(date, x.t, 'Meal', x.desc, x.portion, `${x.type}; carbs ${x.carbs ?? '–'}/10; protein ${x.protein ?? '–'}/10; fat ${x.fat ?? '–'}/10; fibre ${x.fiber ?? '–'}/10; tags: ${(x.tags || []).map(tagLabel).join(', ')}`, x.note);
    for (const x of d.doses || []) { const m = meds[x.medId]; add(date, x.t, m ? KINDS[m.kind] : 'Medicine', m ? m.name : x.name, x.amount != null ? `${x.amount} ${x.unit || ''}` : '', x.status === 'taken' ? `Taken${x.slot ? ` (scheduled ${x.slot})` : ''}${x.why ? `; for: ${x.why}` : ''}${x.site ? `; site: ${x.site}` : ''}` : `Skipped: ${x.reason || ''}`, x.note); }
    for (const x of d.exercise || []) add(date, x.t, 'Exercise', x.type, `${x.mins} min`, `${x.intensity}; steps ${x.steps ?? ''}; energy ${x.before ?? ''}→${x.after ?? ''}; symptoms: ${x.symptoms}`, x.note);
    const dsc = dayScore(d);
    if (dsc) add(date, '', 'Activity score', scoreDef().short, String(dsc.score), dsc.partial ? 'No check-in that day' : '', '');
    for (const c of d.checkins || []) add(date, c.t, 'Check-in', WELLBEING[c.wellbeing ?? 0], '', `Belly pain ${c.pain ?? ''}/10; tiredness ${c.fatigue ?? ''}/10; stress ${stressOf(c) ?? ''}/10; mood ${moodOf(c) ?? ''}/10; bloating ${SEVERITY[c.bloating || 0].toLowerCase()}; nausea ${SEVERITY[c.nausea || 0].toLowerCase()}${c.tenesmus ? '; felt the need, nothing came' : ''}; ${(c.extra || []).map(extraLabel).join(', ')}${c.weight ? `; weight ${c.weight} ${c.weightUnit || ''}` : ''}`, c.note);
    for (const u of d.urges || []) add(date, u.t, 'Urge (nothing came)', '', '', `Urgency: ${URGENCY[u.urgency || 0]}; pain ${u.pain || 0}/10${u.night ? '; at night' : ''}`, u.note);
    for (const g of d.gas || []) add(date, g.t, 'Gas', '', '', `Urgency: ${URGENCY[g.urgency || 0]}; pain ${g.pain || 0}/10${g.night ? '; at night' : ''}`, g.note);
    if (d.period) add(date, '', 'Period', FLOW[d.period.flow || 0], '', (d.period.symptoms || []).join(', '), d.period.note);
    if (d.flagged) add(date, '', 'Flag', 'Flagged for your doctor', '', '', '');
    for (const n of d.notes || []) add(date, n.t, 'Note', '', '', '', n.text);
    if (d.water) add(date, '', 'Water', 'Glasses', String(d.water), '', '');
    if ((d.drinks || []).length) add(date, '', 'Alcohol', 'Drinks', String(d.drinks.length), `At ${d.drinks.join(', ')}`, '');
    if ((d.cigs || []).length) add(date, '', 'Smoking', 'Cigarettes', String(d.cigs.length), `At ${d.cigs.join(', ')}`, '');
  }
  const csvCell = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const res = await saveFile(`ibd-tracker-${today()}.csv`, '﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n'), 'text/csv');
  if (res === 'downloaded') toast('Spreadsheet saved to your Downloads folder');
}
function mergeDay(a, b) {
  b = normDay(clone(b));
  const out = normDay(Object.assign(blankDay(b.date), clone(a || {})));
  for (const k of ['bm', 'urges', 'gas', 'meals', 'doses', 'exercise', 'naps', 'checkins', 'notes']) {
    const map = new Map((out[k] || []).map(x => [x.id, x]));
    for (const x of b[k] || []) map.set(x.id, x);
    out[k] = [...map.values()];
  }
  out.sleep = out.sleep || b.sleep || null;
  for (const k of ['quick', 'foodTags', 'skipped', 'waterT']) if (!out[k] && b[k]) out[k] = b[k];
  out.period = out.period || b.period || null;
  out.flagged = !!(out.flagged || b.flagged);
  for (const k of ['drinks', 'cigs']) out[k] = (b[k] || []).length > (out[k] || []).length ? b[k] : out[k] || [];
  out.water = Math.max(out.water || 0, b.water || 0);
  out.date = b.date; out.updatedAt = Date.now();
  return out;
}
async function importFile(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch (e) { toast("That file isn't an IBD Tracker backup."); return; }
  if (!data || !['ibd-tracker', 'uc-daybook'].includes(data.app) || !Array.isArray(data.days)) { toast("That file isn't an IBD Tracker backup."); return; }
  toast(`Restoring ${data.days.length} days…`);
  let n = 0;
  try {
    for (const m of data.meds || []) if (m && m.id && !R.meds[m.id]) { R.meds[m.id] = m; await Store.putNow('meds/' + m.id, m); }
    for (const d of data.days) {
      if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) continue;
      const merged = mergeDay(R.days[d.date], d);
      R.days[d.date] = merged;
      await Store.putNow('days/' + d.date, merged);
      n++;
    }
    const favs = (R.settings.favorites || []).concat((data.settings && data.settings.favorites) || []);
    R.settings.favorites = favs.filter((f, i) => favs.findIndex(g => g.desc === f.desc) === i).slice(-24);
    R.settings.started = true;
    if (!R.settings.condition && data.settings && data.settings.condition) R.settings.condition = data.settings.condition;
    if (!R.settings.condition && data.app === 'uc-daybook') R.settings.condition = 'uc';
    await Store.putNow('meta/settings', R.settings);
    toast(`Restored ${n} days and ${(data.meds || []).length} medicines`);
  } catch (e) { toast(`Restored ${n} days, then stopped. Try the restore again.`); }
  render();
}

/* ---------- actions ---------- */
function openNew(kind, date = S.date) {
  if (S.tlKind && S.tlKind !== kind) { S.tlKind = null; scheduleRender(); }
  if (kind === 'bm') return sheetBm(date);
  if (kind === 'meal') return sheetMeal(date);
  if (kind === 'dose') return sheetDose(date);
  if (kind === 'ex') return sheetEx(date);
  if (kind === 'nap') return sheetNap(date);
  if (kind === 'checkin') return sheetCheckin(date);
  if (kind === 'period') return sheetPeriod(date);
  if (kind === 'sleep') {
    const pend = D().settings.sleepPending;
    if (pend && pend.date === date && !getDay(date).sleep) return A.awake();
    return sheetSleep(date);
  }
}
function setDate(d) { S.tlKind = null; S.date = d > today() ? today() : d; S.followToday = S.date === today(); render(); }
const A = {
  noop() {},
  tile(el) {
    const k = el.dataset.kind;
    if (k === 'dose') return goToCard('card-meds');
    if (!tileHasEntries(k, S.date)) return openNew(k);
    S.tlKind = k; render(); goToCard('card-timeline');
  },
  tlAll() { S.tlKind = null; render(); goToCard('card-timeline'); },
  extraDose(el) { sheetDose(S.date, { medId: el.dataset.med, extra: true }); },
  mic() { startVoice(); },
  voiceAgain() { listen(); },
  voiceForm(el) { openNew(el.dataset.kind, today()); },
  dismissSheet() { requestCloseSheet(); },
  keepEditing() { askDiscard(false); },
  discardSheet() { closeSheet(); },
  tab(el) { S.tlKind = null; S.tab = el.dataset.tab; if (S.tab === 'today') { S.date = today(); S.followToday = true; S.histMonth = today().slice(0, 7); } render(); window.scrollTo(0, 0); },
  quick(el) { openQuick(el.dataset.kind, el.dataset.date || S.date); },
  q(el) { quickAct(el); },
  pickDay(el) { S.date = el.dataset.date; S.followToday = S.date === today(); render(); const b = document.querySelector(`.q-day[data-date="${S.date}"]`); if (b) b.focus({ preventScroll: true }); },
  backToday() { S.date = today(); S.followToday = true; S.histMonth = today().slice(0, 7); render(); },
  tapTrip() {
    if (S.tapAt && Date.now() - S.tapAt < 900) return; // a shaky double tap counts once
    S.tapAt = Date.now();
    const date = today(), old = D().days[date] ? clone(D().days[date]) : null, t = nowHM(), id = uid();
    mutDay(date, d => {
      const n = bmDay(d).n;
      d.bm.push({ id, t, tap: true, bristol: null, night: isNightTime(t, date), note: '' });
      if (d.quick) d.quick.trips = n + 1; // the day was already logged: add this one to its total
    });
    try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) { /* not supported */ }
    toast(`Trip logged at ${fmtTime(t)}`, 'Undo', () => putDay(date, old), 'Add details', () => { const b = findEntry(date, 'bm', id); if (b) sheetBm(date, b); });
    refocus('tapTrip');
  },
  tapWater() {
    const date = today(), n = Math.min(40, (getDay(date).water || 0) + 1);
    mutDay(date, d => { d.water = n; d.waterT = (d.waterT || []).concat(nowHM()); });
    toast(`${n} ${plural(n, 'glass', 'glasses')} today`, 'Undo', () => mutDay(date, d => { d.water = Math.max(0, (d.water || 0) - 1); d.waterT = (d.waterT || []).slice(0, -1); }));
    refocus('tapWater');
  },
  fullDay() { S.tab = 'day'; S.tlKind = null; render(); window.scrollTo(0, 0); },
  openHistory() { S.tab = 'history'; S.histMonth = today().slice(0, 7); render(); window.scrollTo(0, 0); },
  scheme(el) { R.settings.scheme = el.dataset.v; applyScheme(R.settings.scheme, R.settings.theme); if (SAMPLE) Store.write('meta/settings', R.settings); else saveSettings(); render(); const b = document.querySelector(`[data-act="scheme"][data-v="${R.settings.scheme}"]`); if (b) b.focus({ preventScroll: true }); },
  rmQuick(el) { const date = el.dataset.date, old = clone(D().days[date]); mutDay(date, d => { delete d.quick; d.checkins = d.checkins.filter(c => c.id !== 'quick'); }); toast('Deleted the quick symptom log', 'Undo', () => putDay(date, old)); },
  prevDay() { setDate(addDays(S.date, -1)); },
  nextDay() { setDate(addDays(S.date, 1)); },
  goToday() { setDate(today()); },
  new(el) { openNew(el.dataset.kind); },
  edit(el) {
    const k = el.dataset.kind, id = el.dataset.id, d = S.date;
    if (k === 'bm') sheetBm(d, findEntry(d, 'bm', id));
    else if (k === 'meal') sheetMeal(d, findEntry(d, 'meals', id));
    else if (k === 'ex') sheetEx(d, findEntry(d, 'exercise', id));
    else if (k === 'nap') sheetNap(d, findEntry(d, 'naps', id));
    else if (k === 'checkin') { const c = findEntry(d, 'checkins', id); if (c) sheetCheckin(d, c); }
    else if (k === 'urge') { const u = findEntry(d, 'urges', id); if (u) sheetBm(d, u, 'urge'); }
    else if (k === 'gas') { const g = findEntry(d, 'gas', id); if (g) sheetBm(d, g, 'gas'); }
    else if (k === 'period') sheetPeriod(d);
  },
  editSleep(el) { sheetSleep(el.dataset.date || S.date); },
  water(el) { const delta = Number(el.dataset.d); mutDay(S.date, d => { d.water = clamp((d.water || 0) + delta, 0, 40); d.waterT = delta > 0 && S.date === today() ? (d.waterT || []).concat(nowHM()) : (d.waterT || []).slice(0, d.water); }); },
  count(el) {
    const k = el.dataset.k, add = Number(el.dataset.d) > 0;
    mutDay(S.date, d => { const list = (d[k] || []).slice(); if (add) { if (list.length < 99) list.push(S.date === today() ? nowHM() : '12:00'); } else list.pop(); d[k] = list; });
  },
  take(el) { takeDose(S.date, el.dataset.med, el.dataset.time); },
  takeAll(el) { takeAll(S.date, el.dataset.time); },
  doseMore(el) { sheetDose(S.date, { medId: el.dataset.med, slot: el.dataset.time }); },
  editDose(el) { const x = findEntry(S.date, 'doses', el.dataset.id); if (x) sheetDose(S.date, { dose: x }); },
  doseGroup(el) { sheetDoseGroup(S.date, el.dataset.ids.split(',')); },
  toBed() {
    const h = new Date().getHours();
    D().settings.sleepPending = { date: h >= 15 ? addDays(today(), 1) : today(), inBed: nowHM() };
    saveSettings(); render(); toast('Good night. Tap “I\'m awake” when you get up.');
  },
  cancelBed() { D().settings.sleepPending = null; saveSettings(); render(); },
  awake() {
    const pend = D().settings.sleepPending;
    if (!pend) return sheetSleep(S.date);
    const now = nowHM();
    sheetSleep(pend.date, { inBed: pend.inBed, asleep: fromMin(toMin(pend.inBed) + 15), wake: now, up: now });
  },
  addMed() { if (S.tab !== 'meds') { S.tab = 'meds'; render(); } sheetMed(); },
  editMed(el) { const m = D().meds[el.dataset.id]; if (m) sheetMed(m); },
  logMed(el) { sheetDose(today(), { medId: el.dataset.id }); },
  refill(el) { const m = D().meds[el.dataset.id]; if (m) sheetRefill(m); },
  restartMed(el) { const m = clone(D().meds[el.dataset.id]); if (!m) return; m.endDate = ''; saveMed(m); toast(`${m.name} is active again`); },
  stopMed() {
    const m = sheetCtx && D().meds[sheetCtx.medId];
    if (!m) return;
    const old = clone(m), x = clone(m);
    x.endDate = today();
    saveMed(x); closeSheet();
    toast(`Stopped ${m.name}`, 'Undo', () => saveMed(old));
  },
  preset(el) { applyPreset(el.closest('form'), PRESETS[Number(el.dataset.i)]); },
  addTime(el) {
    const box = el.closest('form').querySelector('[data-times]');
    const last = [...box.querySelectorAll('input')].map(i => i.value).filter(Boolean).sort().pop();
    box.insertAdjacentHTML('beforeend', timeRow(last ? fromMin(Math.min(toMin(last) + 720, 1380)) : '08:00'));
    initWheels(box);
    sheetCtx && sheetCtx.onInput && sheetCtx.onInput(sheetCtx.form, null);
  },
  rmTime(el) {
    const box = el.closest('[data-times]');
    if (box.children.length > 1) el.closest('.time-row').remove();
    sheetCtx && sheetCtx.onInput && sheetCtx.onInput(sheetCtx.form, null);
  },
  useFav(el) {
    const f = (D().settings.favorites || [])[Number(el.dataset.i)], form = el.closest('form');
    if (f && form) fillMeal(form, f, form._date || S.date);
  },
  useYday(el) {
    const form = el.closest('form'), date = (form && form._date) || S.date;
    const m = ((D().days[addDays(date, -1)] || {}).meals || []).find(x => x.id === el.dataset.id);
    if (m && form) fillMeal(form, m, date);
  },
  alcAdd(el) {
    const box = el.closest('[data-alc]'), form = el.closest('form'), n = Number(box.dataset.n) || 1, date = form._date || S.date;
    mutDay(date, d => { const list = (d.drinks || []).slice(); for (let i = 0; i < n && list.length < 99; i++) list.push(date === today() ? nowHM() : '12:00'); d.drinks = list; });
    form._alcDone = true; box.hidden = true;
    toast(`Added ${n} ${plural(n, 'drink', 'drinks')} to the alcohol counter`);
  },
  addRTime() {
    const st = D().settings, times = (st.reminderTimes || []).slice();
    if (times.length >= 6) return;
    times.push(['09:00', '13:00', '18:00', '21:00', '07:30', '15:30'].find(t => !times.includes(t)) || '12:00');
    st.reminderTimes = times; saveSettings(); render();
  },
  rmRTime(el) {
    const st = D().settings, times = (st.reminderTimes || []).slice();
    times.splice(Number(el.dataset.i), 1);
    st.reminderTimes = times; saveSettings(); render();
  },
  icsReminders() {
    const times = (D().settings.reminderTimes || []).filter(t => toMin(t) != null);
    if (times.length) saveFile('ibd-tracker-check-in-reminders.ics', remindersIcs(times), 'text/calendar', false);
  },
  whyScore() { S.why = !S.why; render(); },
  toggleSlot(el) { const k = el.dataset.k; S.open[k] = !S.open[k]; render(); },
  foldCard(el) {
    const st = D().settings, k = el.dataset.k, list = (st.foldedTrends || []).filter(x => x !== k);
    st.foldedTrends = list.length === (st.foldedTrends || []).length ? list.concat(k) : list;
    saveSettings(); render();
  },
  jumpCard(el) {
    const st = D().settings, k = el.dataset.k;
    if ((st.foldedTrends || []).includes(k)) { st.foldedTrends = st.foldedTrends.filter(x => x !== k); saveSettings(); render(); }
    const card = document.getElementById('tr-' + k);
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  },
  tipDone(el) { const st = R.settings; st.tipsSeen = (st.tipsSeen || []).concat(el.dataset.k); saveSettings(); render(); },
  sameNight(el) {
    const date = el.dataset.date, prev = lastNight(date);
    if (!prev) return;
    const p = prev.sleep, x = { inBed: p.inBed, asleep: p.asleep || p.inBed, wake: p.wake, up: p.wake, quality: null, morning: null, pain: 0, other: 0, factors: [], note: '' };
    const c = sleepCalc(date, x);
    mutDay(date, d => { d.sleep = x; });
    const pend = D().settings.sleepPending;
    if (pend && pend.date <= date) { D().settings.sleepPending = null; saveSettings(); }
    toast(`Logged ${c ? fmtDur(c.total) : ''} of sleep. Tap Edit night to add how you slept.`, 'Undo', () => mutDay(date, d => { d.sleep = null; }));
  },
  timeOpen(el) {
    const strip = el.parentElement.querySelector('.tw-cols'), open = strip.hidden;
    strip.hidden = !open; el.setAttribute('aria-expanded', open);
    if (open) syncWheels(strip);
  },
  allFlags() { S.allFlags = true; render(); },
  doctorSummary() { sheetDoctor(); },
  docRange(el) { sheetDoctor(Number(el.dataset.n)); },
  docPrint() { printSummary(); },
  docText() { if (S.doc) saveFile(`ibd-tracker-summary-${today()}.txt`, summaryText(S.doc), 'text/plain'); },
  actSlide(el) { const box = el.closest('.act-side').querySelector('[data-slides]'), i = Number(el.dataset.i); S.actSlide = i; box.scrollTo({ left: i * (box.children[1].offsetLeft - box.children[0].offsetLeft), behavior: 'smooth' }); el.parentElement.querySelectorAll('.act-dot').forEach((d, k) => d.setAttribute('aria-current', k === i)); },
  alcNo(el) { el.closest('form')._alcDone = true; el.closest('[data-alc]').hidden = true; },
  rmFav(el) {
    const st = D().settings, list = (st.favorites || []).slice(), [gone] = list.splice(Number(el.dataset.i), 1);
    st.favorites = list;
    if (gone) st.favDismissed = (st.favDismissed || []).filter(k => k !== mealKey(gone.desc)).concat(mealKey(gone.desc)).slice(-200);
    saveSettings(); render();
  },
  ack(el) {
    const k = el.dataset.k, key = `${today()}:${k}`, on = !S.acks[key];
    S.acks[key] = on;
    el.classList.toggle('on', on); el.setAttribute('aria-pressed', on);
    if (on) { showReply(el, ACK_REPLIES[k][Math.floor(Math.random() * 3)]); burst(el, k); try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.isActive)) navigator.vibrate(12); } catch (e) { /* not supported */ } }
    else showReply(el, '');
  },
  flagDay() {
    const d = today(), on = !getDay(d).flagged;
    S.amReply = { text: on ? 'Flagged for your doctor. This day now shows a flag on the calendar.' : 'Flag removed.', until: Date.now() + 6000 };
    mutDay(d, x => { x.flagged = on; });
  },
  unflag(el) { const d = el.dataset.date || S.date; mutDay(d, x => { x.flagged = false; }); toast('Flag removed', 'Undo', () => mutDay(d, x => { x.flagged = true; })); },
  noteBox(el) {
    const box = el.closest('.activity').querySelector('.am-notebox');
    if (!box) return;
    box.hidden = !box.hidden; el.classList.toggle('on', !box.hidden);
    if (!box.hidden) box.querySelector('input').focus();
  },
  saveNote(el) {
    const box = el.closest('.am-notebox'), input = box.querySelector('input'), text = input.value.trim();
    if (!text) { showReply(el, 'Write a few words first.'); input.focus(); return; }
    S.amReply = { text: 'Saved to today\'s notes.', until: Date.now() + 6000 };
    mutDay(today(), x => { x.notes.push({ id: uid(), t: nowHM(), text }); });
  },
  hideMsgs() { D().settings.showMessages = false; saveSettings(); render(); toast('Messages hidden. You can turn them back on in More › Settings.'); },
  addOwnMsg(el) { addOwnMessage(el.closest('form')); },
  rmOwnMsg(el) { const st = D().settings; st.ownMessages = (st.ownMessages || []).filter((m, i) => i !== Number(el.dataset.i)); saveSettings(); render(); },
  rmDose(el) { removeEntry(S.date, 'doses', el.dataset.id, 'dose log'); },
  rmEntry(el) { removeEntry(S.date, el.dataset.list, el.dataset.id, { bm: 'bathroom trip', urges: 'urge', gas: 'gas entry', meals: 'meal', exercise: 'exercise', naps: 'nap', checkins: 'check-in', notes: 'note' }[el.dataset.list]); },
  rmSleep(el) { const date = el.dataset.date, old = getDay(date).sleep; if (!old) return; mutDay(date, d => { d.sleep = null; }); toast('Deleted night', 'Undo', () => mutDay(date, d => { d.sleep = old; })); },

  rmPeriod() { const date = S.date, old = getDay(date).period; if (!old) return; mutDay(date, d => { d.period = null; }); toast('Deleted period entry', 'Undo', () => mutDay(date, d => { d.period = old; })); },
  addTag(el) { addCustomTag(el.closest('form')); },
  addSym(el) { addCustomSymptom(el.closest('form')); },
  rmSym(el) { const st = D().settings; st.customSymptoms = (st.customSymptoms || []).filter(t => t !== el.dataset.tag); saveSettings(); render(); },
  rmTag(el) { const st = D().settings; st.customTags = (st.customTags || []).filter(t => t !== el.dataset.tag); saveSettings(); render(); },
  openDay(el) { S.tlKind = null; S.date = el.dataset.date; S.followToday = S.date === today(); S.tab = 'day'; render(); window.scrollTo(0, 0); },
  month(el) {
    const [y, m] = S.histMonth.split('-').map(Number);
    const d = new Date(y, m - 1 + Number(el.dataset.d), 1);
    const ym = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    if (ym <= today().slice(0, 7)) { S.histMonth = ym; render(); }
  },
  closeSheet() { closeSheet(); },
  sheetDelete(el) {
    if (!el.dataset.armed) {
      el.dataset.armed = '1'; el.classList.add('armed'); el.textContent = 'Tap again to delete';
      setTimeout(() => { if (el.isConnected) { delete el.dataset.armed; el.classList.remove('armed'); el.textContent = 'Delete'; } }, 4000);
      return;
    }
    const fn = sheetCtx && sheetCtx.onDelete;
    closeSheet();
    if (fn) fn();
  },
  enterSample() { enterSample(); },
  startApp() {
    const f = $('#welcome-form'), c = f ? formVal(f, 'condition') : '';
    R.settings.condition = c || 'unsure'; R.settings.started = true;
    R.settings.trackCycle = !!(f && f.elements.trackCycle && f.elements.trackCycle.checked);
    saveSettings(); Store.checkPersist(true); S.tab = 'today'; S.date = today(); render();
  },
  trendRange(el) { S.trendDays = Number(el.dataset.n) || 30; render(); },
  snoozeBackup() { R.settings.backupSnooze = today(); saveSettings(); render(); },
  showInstall() { S.tab = 'more'; render(); window.scrollTo(0, 0); },
  hideInstallTip() { R.settings.installTipHidden = true; saveSettings(); render(); },
  async install() {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    try { await deferredInstall.userChoice; } catch (e) { /* ignore */ }
    deferredInstall = null; render();
  },
  async deleteAll(el) {
    if (!el.dataset.armed) {
      el.dataset.armed = '1'; el.classList.add('armed'); el.textContent = 'Tap again to erase everything';
      setTimeout(() => { if (el.isConnected) { delete el.dataset.armed; el.classList.remove('armed'); el.textContent = 'Delete everything on this device'; } }, 5000);
      return;
    }
    await Store.clearAll(); SAMPLE = null; S.tab = 'today'; S.date = today(); render(); toast('All data on this device was deleted');
  },
  clearSlider(el) { setOptSlider(el.closest('form'), el.dataset.k, null); },
  clearMacros(el) { const f = el.closest('form'); for (const [k] of MACROS) setOptSlider(f, k, null); f.querySelectorAll('.oslider.auto').forEach(b => b.classList.remove('auto', 'sugpill')); },
  mealSym(el) { S.mealSym = el.dataset.k; render(); },
  exitSample() { exitSample(); },
  exportJson() { exportJson(); },
  applyUpdate() { if (waitingWorker) waitingWorker.postMessage('skipWaiting'); },
  exportCsv() { exportCsv(); },
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = A[el.dataset.act];
  if (fn) { e.preventDefault(); fn(el, e); }
});
// Sliders that start "Not rated" count as soon as they're touched, even if left in the middle.
function markSlider(t) {
  const box = t.closest('[data-oslider]');
  if (!box) return;
  box.querySelector('input[type=hidden]').value = t.value;
  box.classList.remove('unset', 'auto', 'sugpill');
  box.querySelector('.oval').textContent = box.dataset.words ? sliderWord(box.dataset.words.split('|'), t.value) : t.value;
}
document.addEventListener('click', e => { if (e.target.matches && e.target.matches('[data-oslider-input]')) markSlider(e.target); });
// Optional one-tap choices (.seg.clearable): tapping the chosen one again clears it.
document.addEventListener('pointerdown', e => { const l = e.target.closest && e.target.closest('.seg.clearable label'); if (l) l.dataset.was = l.querySelector('input').checked ? '1' : ''; });
document.addEventListener('click', e => {
  const l = e.target.closest && e.target.closest('.seg.clearable label');
  if (!l || !l.dataset.was) return;
  e.preventDefault(); l.dataset.was = '';
  const input = l.querySelector('input'); input.checked = false;
  input.dispatchEvent(new Event('change', { bubbles: true }));
});
// A reminder time changed on its wheels: save it and update its Google Calendar link (no re-render, so the wheel keeps going).
function reminderTimeChanged(t) {
  if (toMin(t.value) == null) return;
  const st = D().settings, times = (st.reminderTimes || []).slice(), i = Number(t.dataset.i);
  times[i] = t.value; st.reminderTimes = times; saveSettings();
  const a = t.form.querySelector(`[data-gcal="${i}"]`); if (a) a.href = gcalLink(t.value);
}
document.addEventListener('input', e => {
  const t = e.target;
  if (t.form && t.form.id === 'reminders-form' && t.name === 'rtime') { reminderTimeChanged(t); return; }
  if (t.dataset && t.dataset.osliderInput) markSlider(t);
  if (t.type === 'range' && t.dataset.out) { const o = document.getElementById(t.dataset.out); if (o) o.textContent = t.value; }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'f-import' && t.files && t.files[0]) { importFile(t.files[0]); t.value = ''; return; }
  if (t.form && t.form.id === 'messages-form') {
    const st = D().settings;
    if (t.name === 'showMessages') st.showMessages = t.checked;
    if (t.name === 'keepSafetyNotes') st.keepSafetyNotes = t.checked;
    if (t.name === 'ownMode') st.ownMode = t.value === 'only' ? 'only' : 'mix';
    if (t.name) { saveSettings(); toast('Settings saved'); }
    return;
  }
  if (t.form && t.form.id === 'settings-form') {
    const st = D().settings;
    if (t.name === 'condition') st.condition = t.value;
    if (t.name === 'trackCycle') st.trackCycle = t.checked;
    if (t.name === 'showMic') { st.showMic = t.checked; }
    if (t.name === 'showAlcohol') st.showAlcohol = t.checked;
    if (t.name === 'showSmoking') st.showSmoking = t.checked;
    if (t.name === 'celebrate') st.celebrate = t.checked;
    if (t.name === 'theme') { R.settings.theme = ['light', 'dark'].includes(t.value) ? t.value : 'system'; applyTheme(R.settings.theme); if (SAMPLE) { Store.write('meta/settings', R.settings); toast('Settings saved'); return; } }
    if (t.name === 'textSize') { R.settings.textSize = TEXT_SIZES.includes(t.value) ? t.value : 'standard'; applyTextSize(R.settings.textSize); if (SAMPLE) { Store.write('meta/settings', R.settings); toast('Settings saved'); return; } }
    if (t.name === 'backupEvery') st.backupEvery = Number(t.value) || 7;
    if (t.name === 'waterGoal') st.waterGoal = clamp(Math.round(num(t.value) || 8), 1, 30);
    if (t.name === 'glassMl') st.glassMl = clamp(Math.round(num(t.value) || 250), 50, 1000);
    if (t.name === 'weightUnit') st.weightUnit = t.value === 'lb' ? 'lb' : 'kg';
    saveSettings(); toast('Settings saved');
    if (['condition', 'trackCycle', 'showAlcohol', 'showSmoking'].includes(t.name)) render();
  }
});
document.addEventListener('submit', e => { if (['settings-form', 'messages-form', 'reminders-form'].includes(e.target.id)) e.preventDefault(); });
document.addEventListener('toggle', e => { const k = e.target.dataset && e.target.dataset.key; if (k) S.open[k] = e.target.open; }, true);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && S.q) return closeQuick();
  if (e.key === 'Escape' && sheetCtx && !sheetCtx.watcher) requestCloseSheet(true);
  const chart = e.target && e.target.closest && e.target.closest('.chart[tabindex]');
  if (chart && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) { e.preventDefault(); stepChart(chart, e.key); }
  if (e.key === 'Enter' && e.target && e.target.id === 'f-newtag') { e.preventDefault(); addCustomTag(e.target.closest('form')); }
  if (e.key === 'Enter' && e.target && e.target.id === 'f-ownmsg') { e.preventDefault(); addOwnMessage(e.target.closest('form')); }
  if (e.key === 'Enter' && e.target && e.target.id === 'f-quicknote') { e.preventDefault(); A.saveNote(e.target); }
  if (e.key === 'Enter' && e.target && e.target.id === 'f-newsym') { e.preventDefault(); addCustomSymptom(e.target.closest('form')); }
});

/* tooltip for calendar cells (mouse only) */
const tip = $('#tip');
function placeTip(el, text) {
  tip.textContent = text; tip.hidden = false;
  const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = clamp(r.left + r.width / 2 - w / 2, 8, window.innerWidth - w - 8) + 'px';
  tip.style.top = (r.top - h - 8 < 8 ? r.bottom + 8 : r.top - h - 8) + 'px';
}
document.addEventListener('focusout', e => {
  const el = e.target && e.target.closest && e.target.closest('.chart[tabindex]');
  if (!el) return;
  tip.hidden = true; el._i = null;
  el.querySelectorAll('.hit.on').forEach(h => h.classList.remove('on'));
});
document.addEventListener('pointerover', e => {
  const el = e.target.closest && e.target.closest('[data-tip]');
  if (!el || e.pointerType !== 'mouse') return;
  tip.textContent = el.dataset.tip; tip.hidden = false;
  const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = clamp(r.left + r.width / 2 - w / 2, 8, window.innerWidth - w - 8) + 'px';
  tip.style.top = (r.top - h - 8 < 8 ? r.bottom + 8 : r.top - h - 8) + 'px';
});
document.addEventListener('pointerout', e => { if (e.pointerType === 'mouse' && e.target.closest && e.target.closest('[data-tip]')) tip.hidden = true; });
document.addEventListener('pointerdown', e => {
  const el = e.target.closest && e.target.closest('.chart [data-tip], .impact [data-tip], .tod [data-tip]');
  if (!el || e.pointerType === 'mouse') return;
  tip.textContent = el.dataset.tip; tip.hidden = false;
  const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = clamp(r.left + r.width / 2 - w / 2, 8, window.innerWidth - w - 8) + 'px';
  tip.style.top = Math.max(8, r.top - h - 8) + 'px';
  clearTimeout(tip.t); tip.t = setTimeout(() => { tip.hidden = true; }, 2500);
});
let resizeT = 0;
window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if (!document.querySelector('.chart')) return; drawCharts(); }, 150); });

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') Store.flushAll();
  else if (S.followToday && S.date !== today()) { S.date = today(); render(); }
});
window.addEventListener('pagehide', () => Store.flushAll());

/* ---------- install + offline ---------- */
let deferredInstall = null, waitingWorker = null, swReg = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; if (S.tab === 'more') render(); });
window.addEventListener('appinstalled', () => { deferredInstall = null; Store.checkPersist(true); render(); });
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
  // A new version waits until the person taps "Update now" on the banner, so nothing reloads mid-entry.
  const offer = w => { waitingWorker = w; scheduleRender(); };
  navigator.serviceWorker.register('sw.js').then(reg => {
    swReg = reg;
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      if (!w) return;
      w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
    });
  }).catch(() => {});
  // Installed apps can stay open for days, so check again whenever the app comes back to the screen.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && swReg) swReg.update().catch(() => {}); });
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloading) { reloading = true; Store.flush().then(() => location.reload()); } });
}

/* ---------- boot ---------- */
render();
// A calendar reminder opens the app with ?checkin: start a new check-in for today.
Store.init().then(() => {
  let want = false;
  try { want = new URLSearchParams(location.search).has('checkin'); } catch (e) { /* ignore */ }
  if (!want) return;
  try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) { /* ignore */ }
  if (!R.settings.started || SAMPLE) return;
  S.tab = 'today'; S.date = today(); render();
  openQuick('log', today());
});
})();
