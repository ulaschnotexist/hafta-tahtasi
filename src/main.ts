import '@fontsource/anton/latin-ext-400.css';
import '@fontsource/anton/latin-400.css';
import '@fontsource-variable/space-grotesk/wght.css';
import '@fontsource/space-mono/latin-ext-400.css';
import '@fontsource/space-mono/latin-400.css';
import '@fontsource/space-mono/latin-ext-700.css';
import '@fontsource/space-mono/latin-700.css';
import './style.css';

/* ------------------------------------------------------------------ */
/* Sabitler                                                            */
/* ------------------------------------------------------------------ */

const DAYS = [
  { short: 'PZT', name: 'Pazartesi' },
  { short: 'SAL', name: 'Salı' },
  { short: 'ÇAR', name: 'Çarşamba' },
  { short: 'PER', name: 'Perşembe' },
  { short: 'CUM', name: 'Cuma' },
  { short: 'CMT', name: 'Cumartesi' },
  { short: 'PAZ', name: 'Pazar' },
] as const;

const MONTHS = [
  'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
  'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık',
] as const;

const MONTHS_SHORT = [
  'Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz',
  'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara',
] as const;

const CATEGORIES = [
  { id: 'is', name: 'İş' },
  { id: 'odak', name: 'Odak' },
  { id: 'spor', name: 'Spor' },
  { id: 'kisisel', name: 'Kişisel' },
  { id: 'sosyal', name: 'Sosyal' },
  { id: 'dinlenme', name: 'Dinlenme' },
] as const;

type CategoryId = (typeof CATEGORIES)[number]['id'];

const CATEGORY_BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c])) as Record<
  CategoryId,
  (typeof CATEGORIES)[number]
>;

const SUGGESTIONS: { title: string; cat: CategoryId }[] = [
  { title: 'Derin çalışma', cat: 'odak' },
  { title: 'Toplantı', cat: 'is' },
  { title: 'Spor', cat: 'spor' },
  { title: 'Kitap oku', cat: 'kisisel' },
  { title: 'Arkadaşlarla buluş', cat: 'sosyal' },
  { title: 'Kahve molası', cat: 'dinlenme' },
];

const SLOT_COUNT = 18; // 06:00 – 24:00
const FIRST_HOUR = 6;
const STORAGE_KEY = 'hafta-tahtasi:v1';
const MOBILE_MQ = window.matchMedia('(max-width: 900px)');

/* ------------------------------------------------------------------ */
/* Tipler                                                              */
/* ------------------------------------------------------------------ */

interface Cell {
  title: string;
  cat: CategoryId;
  done: boolean;
}

interface WeekData {
  cells: Record<string, Cell>;
}

interface Store {
  version: 1;
  weeks: Record<string, WeekData>;
  updatedAt?: string;
}

type ViewMode = 'week' | 'day';

interface Selection {
  day: number;
  start: number;
  end: number;
}

interface CellEntry {
  slot: number;
  cell: Cell;
}

interface SelectionMeta {
  entries: CellEntry[];
  count: number;
  filled: number;
  allFilled: boolean;
  anyFilled: boolean;
  allDone: boolean;
}

/* ------------------------------------------------------------------ */
/* Tarih & biçim yardımcıları                                          */
/* ------------------------------------------------------------------ */

const pad2 = (n: number): string => String(n).padStart(2, '0');

function ymd(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function startOfWeek(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
  const offset = (d.getDay() + 6) % 7; // Pazartesi = 0
  d.setDate(d.getDate() - offset);
  return d;
}

function parseKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1, 12);
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 12);
}

function todayKey(): string {
  return ymd(startOfWeek(new Date()));
}

function isoWeekNumber(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
}

function formatWeekRange(monday: Date): string {
  const sunday = addDays(monday, 6);
  const d1 = monday.getDate();
  const d2 = sunday.getDate();
  const m1 = MONTHS[monday.getMonth()];
  const m2 = MONTHS[sunday.getMonth()];
  const y1 = monday.getFullYear();
  const y2 = sunday.getFullYear();
  if (y1 === y2 && monday.getMonth() === sunday.getMonth()) return `${d1}–${d2} ${m1} ${y1}`;
  if (y1 === y2) return `${d1} ${m1} – ${d2} ${m2} ${y1}`;
  return `${d1} ${m1} ${y1} – ${d2} ${m2} ${y2}`;
}

function hourLabel(hour: number): string {
  return `${pad2(hour)}:00`;
}

function clockLabel(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function isTodayDate(date: Date): boolean {
  return ymd(date) === ymd(new Date());
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      default: return '&#39;';
    }
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCategoryId(value: unknown): value is CategoryId {
  return typeof value === 'string' && CATEGORIES.some((c) => c.id === value);
}

/* ------------------------------------------------------------------ */
/* DOM referansları                                                    */
/* ------------------------------------------------------------------ */

function $<T extends HTMLElement>(selector: string, root: ParentNode = document): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`Eksik DOM öğesi: ${selector}`);
  return el;
}

const menuBtn = $<HTMLButtonElement>('#menuBtn');
const menuPop = $<HTMLDivElement>('#menuPop');
const menuMeta = $<HTMLParagraphElement>('#menuMeta');
const boardTitle = $<HTMLHeadingElement>('#boardTitle');
const weekRange = $<HTMLSpanElement>('#weekRange');
const weekStatus = $<HTMLSpanElement>('#weekStatus');
const prevWeekBtn = $<HTMLButtonElement>('#prevWeek');
const nextWeekBtn = $<HTMLButtonElement>('#nextWeek');
const todayBtn = $<HTMLButtonElement>('#todayBtn');
const kpi = $<HTMLDivElement>('#kpi');
const kpiPct = $<HTMLSpanElement>('#kpiPct');
const kpiLabel = $<HTMLSpanElement>('#kpiLabel');
const kpiPlanned = $<HTMLElement>('#kpiPlanned');
const kpiDone = $<HTMLElement>('#kpiDone');
const progressBar = $<HTMLDivElement>('#progressBar');
const progressFill = $<HTMLSpanElement>('#progressFill');
const viewWeekBtn = $<HTMLButtonElement>('#viewWeekBtn');
const viewDayBtn = $<HTMLButtonElement>('#viewDayBtn');
const exportBtn = $<HTMLButtonElement>('#exportBtn');
const importBtn = $<HTMLButtonElement>('#importBtn');
const clearBtn = $<HTMLButtonElement>('#clearBtn');
const hintHelp = $<HTMLButtonElement>('#hintHelp');
const saveState = $<HTMLParagraphElement>('#saveState');
const saveText = $<HTMLSpanElement>('#saveText');
const dayTabs = $<HTMLDivElement>('#dayTabs');
const gridScroll = $<HTMLDivElement>('#gridScroll');
const grid = $<HTMLDivElement>('#grid');
const dayCards = $<HTMLDivElement>('#dayCards');
const editorLayer = $<HTMLDivElement>('#editorLayer');
const editor = $<HTMLElement>('#editor');
const editorSwatch = $<HTMLSpanElement>('#editorSwatch');
const editorEyebrow = $<HTMLParagraphElement>('#editorEyebrow');
const editorTitle = $<HTMLHeadingElement>('#editorTitle');
const endSelect = $<HTMLSelectElement>('#endSelect');
const editorClose = $<HTMLButtonElement>('#editorClose');
const editorForm = $<HTMLFormElement>('#editorForm');
const activityInput = $<HTMLInputElement>('#activityInput');
const activityCount = $<HTMLSpanElement>('#activityCount');
const editorCats = $<HTMLDivElement>('#editorCats');
const editorSubmit = $<HTMLButtonElement>('#editorSubmit');
const suggestions = $<HTMLDivElement>('#suggestions');
const editorExtra = $<HTMLDivElement>('#editorExtra');
const toggleDoneBtn = $<HTMLButtonElement>('#toggleDoneBtn');
const toggleDoneLabel = $<HTMLSpanElement>('#toggleDoneLabel');
const deleteBtn = $<HTMLButtonElement>('#deleteBtn');
const guideDialog = $<HTMLDialogElement>('#guideDialog');
const confirmDialog = $<HTMLDialogElement>('#confirmDialog');
const confirmText = $<HTMLParagraphElement>('#confirmText');
const confirmClearBtn = $<HTMLButtonElement>('#confirmClearBtn');
const importFile = $<HTMLInputElement>('#importFile');
const toastEl = $<HTMLDivElement>('#toast');
const yearEl = $<HTMLSpanElement>('#year');
const heroStart = $<HTMLButtonElement>('#heroStart');

/* ------------------------------------------------------------------ */
/* Uygulama durumu                                                     */
/* ------------------------------------------------------------------ */

let store: Store = { version: 1, weeks: {} };
let weekKey = todayKey();
let view: ViewMode = MOBILE_MQ.matches ? 'day' : 'week';
let viewTouched = false;
let focusDay = (new Date().getDay() + 6) % 7;
let selection: Selection | null = null;
let draft: { title: string; cat: CategoryId } = { title: '', cat: 'odak' };
let lastCategory: CategoryId = 'odak';
let focusCell = { day: focusDay, slot: 0 };
let drag: { day: number; anchor: number; current: number; moved: boolean; pointerId: number } | null = null;
let lastTap: { day: number; slot: number; time: number } | null = null;
let lastPointerType = 'mouse';
let lastSavedAt: Date | null = null;
let storageBroken = false;
let saveWarned = false;
let toastTimer: number | undefined;

/* ------------------------------------------------------------------ */
/* Depolama                                                            */
/* ------------------------------------------------------------------ */

function parseStore(raw: unknown, allowEmpty: boolean): Store | null {
  if (!isRecord(raw)) return null;
  const weeksRaw = 'weeks' in raw ? raw.weeks : raw;
  if (!isRecord(weeksRaw)) return null;

  const weeks: Record<string, WeekData> = {};

  for (const [rawKey, weekRaw] of Object.entries(weeksRaw)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rawKey)) continue;
    const parsedDate = parseKey(rawKey);
    if (Number.isNaN(parsedDate.getTime()) || ymd(parsedDate) !== rawKey) continue;
    if (!isRecord(weekRaw) || !isRecord(weekRaw.cells)) continue;

    const cells: Record<string, Cell> = {};
    for (const [rawCellKey, cellRaw] of Object.entries(weekRaw.cells)) {
      const match = /^([0-6])-(1[0-7]|[0-9])$/.exec(rawCellKey);
      if (!match || !isRecord(cellRaw)) continue;
      const title = typeof cellRaw.title === 'string' ? cellRaw.title.trim().slice(0, 60) : '';
      const cat = isCategoryId(cellRaw.cat) ? cellRaw.cat : null;
      if (!title || !cat) continue;
      cells[rawCellKey] = { title, cat, done: cellRaw.done === true };
    }
    if (Object.keys(cells).length === 0) continue;

    const normalizedKey = ymd(startOfWeek(parsedDate));
    if (!weeks[normalizedKey]) weeks[normalizedKey] = { cells: {} };
    Object.assign(weeks[normalizedKey].cells, cells);
  }

  if (!allowEmpty && Object.keys(weeks).length === 0) return null;

  let updatedAt: string | undefined;
  if ('updatedAt' in raw && typeof raw.updatedAt === 'string') {
    const t = new Date(raw.updatedAt);
    if (!Number.isNaN(t.getTime())) updatedAt = raw.updatedAt;
  }
  return { version: 1, weeks, updatedAt };
}

function loadStore(): { store: Store; error: boolean } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { store: { version: 1, weeks: {} }, error: false };
    const parsed: unknown = JSON.parse(raw);
    const cleaned = parseStore(parsed, true);
    if (!cleaned) return { store: { version: 1, weeks: {} }, error: true };
    return { store: cleaned, error: false };
  } catch {
    return { store: { version: 1, weeks: {} }, error: true };
  }
}

function persist(): void {
  store.version = 1;
  store.updatedAt = new Date().toISOString();
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    lastSavedAt = new Date();
    storageBroken = false;
  } catch {
    storageBroken = true;
    if (!saveWarned) {
      saveWarned = true;
      toast('Tarayıcı hafızasına yazılamadı. Verilerini dışa aktararak sakla.');
    }
  }
  updateSaveState();
  updateMenuMeta();
}

function updateSaveState(): void {
  saveState.classList.toggle('is-error', storageBroken);
  if (storageBroken) {
    saveText.textContent = 'Kaydedilemedi — yedek al';
  } else if (lastSavedAt) {
    saveText.textContent = `Kaydedildi · ${clockLabel(lastSavedAt)}`;
  } else {
    saveText.textContent = 'Otomatik kayıt açık';
  }
}

function updateMenuMeta(): void {
  const count = Object.keys(store.weeks).length;
  menuMeta.textContent = count === 0 ? 'Bu tarayıcıda henüz kayıt yok' : `Bu tarayıcıda ${count} hafta kayıtlı`;
}

/* ------------------------------------------------------------------ */
/* Veri yardımcıları                                                   */
/* ------------------------------------------------------------------ */

function cellKey(day: number, slot: number): string {
  return `${day}-${slot}`;
}

function cellsOf(key: string = weekKey): Record<string, Cell> {
  return store.weeks[key]?.cells ?? {};
}

function getCell(day: number, slot: number): Cell | undefined {
  return cellsOf()[cellKey(day, slot)];
}

function ensureWeek(key: string): WeekData {
  let week = store.weeks[key];
  if (!week) {
    week = { cells: {} };
    store.weeks[key] = week;
  }
  return week;
}

function sameBlock(a: Cell | undefined, b: Cell | undefined): boolean {
  return Boolean(a && b && a.title === b.title && a.cat === b.cat);
}

function blockBounds(day: number, slot: number): { start: number; end: number } {
  const origin = getCell(day, slot);
  if (!origin) return { start: slot, end: slot };
  let start = slot;
  let end = slot;
  while (start > 0 && sameBlock(origin, getCell(day, start - 1))) start--;
  while (end < SLOT_COUNT - 1 && sameBlock(origin, getCell(day, end + 1))) end++;
  return { start, end };
}

function selectionEntries(sel: Selection): CellEntry[] {
  const cells = cellsOf();
  const entries: CellEntry[] = [];
  for (let slot = sel.start; slot <= sel.end; slot++) {
    const cell = cells[cellKey(sel.day, slot)];
    if (cell) entries.push({ slot, cell });
  }
  return entries;
}

function selectionMeta(sel: Selection): SelectionMeta {
  const count = sel.end - sel.start + 1;
  const entries = selectionEntries(sel);
  const allFilled = entries.length === count;
  return {
    entries,
    count,
    filled: entries.length,
    allFilled,
    anyFilled: entries.length > 0,
    allDone: allFilled && entries.every((e) => e.cell.done),
  };
}

interface DayStats {
  planned: number;
  done: number;
  cats: { cat: CategoryId; count: number }[];
}

function dayStats(data: Record<string, Cell>, day: number): DayStats {
  let planned = 0;
  let done = 0;
  const counts = new Map<CategoryId, number>();
  for (let slot = 0; slot < SLOT_COUNT; slot++) {
    const cell = data[cellKey(day, slot)];
    if (!cell) continue;
    planned++;
    if (cell.done) done++;
    counts.set(cell.cat, (counts.get(cell.cat) ?? 0) + 1);
  }
  const cats = CATEGORIES.filter((c) => counts.has(c.id)).map((c) => ({ cat: c.id, count: counts.get(c.id) ?? 0 }));
  return { planned, done, cats };
}

function deriveDraft(sel: Selection, emptyCat: CategoryId = lastCategory): void {
  const entries = selectionEntries(sel);
  if (entries.length === 0) {
    draft = { title: '', cat: emptyCat };
    return;
  }
  const first = entries[0].cell;
  const uniformTitle = entries.every((e) => e.cell.title === first.title);
  const uniformCat = entries.every((e) => e.cell.cat === first.cat);
  draft = {
    title: uniformTitle ? first.title : '',
    cat: first.cat,
  };
  if (uniformCat) lastCategory = first.cat;
}

/* ------------------------------------------------------------------ */
/* Toast & modal yardımcıları                                          */
/* ------------------------------------------------------------------ */

function toast(message: string): void {
  toastEl.textContent = message;
  toastEl.classList.remove('is-visible');
  void toastEl.offsetWidth;
  toastEl.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('is-visible'), 2800);
}

function openDialog(dialog: HTMLDialogElement): void {
  if (dialog.open) return;
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
}

function closeDialog(dialog: HTMLDialogElement): void {
  if (!dialog.open) return;
  if (typeof dialog.close === 'function') dialog.close();
  else dialog.removeAttribute('open');
}

/* ------------------------------------------------------------------ */
/* Menü                                                               */
/* ------------------------------------------------------------------ */

function openMenu(): void {
  menuPop.hidden = false;
  menuBtn.setAttribute('aria-expanded', 'true');
  updateMenuMeta();
}

function closeMenu(returnFocus = false): void {
  if (menuPop.hidden) return;
  menuPop.hidden = true;
  menuBtn.setAttribute('aria-expanded', 'false');
  if (returnFocus) menuBtn.focus();
}

/* ------------------------------------------------------------------ */
/* Render: hafta başlığı                                               */
/* ------------------------------------------------------------------ */

const currentWeekKey = (): string => todayKey();

function renderWeekHeader(): void {
  const monday = parseKey(weekKey);
  boardTitle.textContent = `${isoWeekNumber(monday)}. Hafta`;
  weekRange.textContent = formatWeekRange(monday);

  const nowKey = currentWeekKey();
  if (weekKey === nowKey) {
    weekStatus.textContent = 'Bu haftaya bakıyorsun';
  } else if (weekKey < nowKey) {
    weekStatus.textContent = 'Geçmiş hafta · kayıtlar yerinde';
  } else {
    weekStatus.textContent = 'Gelecek hafta · şimdiden planla';
  }
  todayBtn.disabled = weekKey === nowKey;

  // Görünüm düğmeleri
  viewWeekBtn.setAttribute('aria-pressed', String(view === 'week'));
  viewDayBtn.setAttribute('aria-pressed', String(view === 'day'));
  viewWeekBtn.classList.toggle('is-active', view === 'week');
  viewDayBtn.classList.toggle('is-active', view === 'day');
}

/* ------------------------------------------------------------------ */
/* Render: KPI                                                         */
/* ------------------------------------------------------------------ */

function renderKpi(data: Record<string, Cell>): void {
  const values = Object.values(data);
  const planned = values.length;
  const done = values.filter((c) => c.done).length;
  const pct = planned === 0 ? 0 : Math.round((done / planned) * 100);

  kpiPct.textContent = `%${pct}`;
  kpiPlanned.textContent = String(planned);
  kpiDone.textContent = String(done);
  progressFill.style.width = `${pct}%`;
  progressBar.setAttribute('aria-valuenow', String(pct));

  if (planned === 0) kpiLabel.textContent = 'Henüz plan yok';
  else if (done === planned) kpiLabel.textContent = 'Hafta tamam, alkışlar!';
  else if (done === 0) kpiLabel.textContent = `${planned} saat seni bekliyor`;
  else kpiLabel.textContent = `${planned - done} saat kaldı`;

  kpi.dataset.state = planned === 0 ? 'empty' : done === planned ? 'complete' : 'active';
}

/* ------------------------------------------------------------------ */
/* Render: tahta                                                       */
/* ------------------------------------------------------------------ */

function keepActiveDayTabVisible(): void {
  const active = dayTabs.querySelector<HTMLElement>('.day-tab.is-active');
  if (!active) return;
  const box = dayTabs.getBoundingClientRect();
  if (box.width === 0) return;
  const tab = active.getBoundingClientRect();
  const pad = 10;
  if (tab.left < box.left + pad) dayTabs.scrollLeft -= box.left + pad - tab.left;
  else if (tab.right > box.right - pad) dayTabs.scrollLeft += tab.right - box.right + pad;
}

function renderDayTabs(data: Record<string, Cell>): void {
  const monday = parseKey(weekKey);
  dayTabs.innerHTML = DAYS.map((day, i) => {
    const date = addDays(monday, i);
    const stats = dayStats(data, i);
    const active = i === focusDay;
    const today = isTodayDate(date);
    return `<button type="button" role="tab" id="dayTab${i}" class="day-tab d${i}${active ? ' is-active' : ''}${today ? ' is-today' : ''}" data-day-tab="${i}" aria-selected="${active}" aria-controls="grid" tabindex="${active ? 0 : -1}" aria-label="${day.name} ${date.getDate()} ${MONTHS[date.getMonth()]}, ${stats.planned} saat planlandı">
      <i class="day-tab-dot" aria-hidden="true"></i>
      <span class="day-tab-name">${day.short}</span>
      <b>${date.getDate()}</b>
    </button>`;
  }).join('');
}

function renderBoard(): void {
  const data = cellsOf();
  const monday = parseKey(weekKey);
  const isDay = view === 'day';
  const dayList = isDay ? [focusDay] : [0, 1, 2, 3, 4, 5, 6];

  grid.classList.toggle('is-week', !isDay);
  grid.classList.toggle('is-day', isDay);
  grid.style.setProperty('--cols', String(dayList.length));
  grid.setAttribute('aria-colcount', String(dayList.length + 1));
  grid.setAttribute('aria-rowcount', String(SLOT_COUNT + 1));
  grid.setAttribute('aria-label', `${boardTitle.textContent ?? ''} haftalık saat tahtası`);

  dayTabs.hidden = !isDay;
  if (isDay) renderDayTabs(data);

  // Odak hücresini görünür güne sabitle
  if (isDay && focusCell.day !== focusDay) focusCell = { day: focusDay, slot: 0 };

  const parts: string[] = [];

  // Başlık satırı
  parts.push('<div class="grid-row grid-head" role="row">');
  parts.push('<div class="corner" role="columnheader"><span class="corner-main">Saat</span><span class="corner-sub">06–24</span></div>');
  for (const d of dayList) {
    const day = DAYS[d];
    const date = addDays(monday, d);
    const stats = dayStats(data, d);
    const pct = stats.planned ? Math.round((stats.done / stats.planned) * 100) : 0;
    const today = isTodayDate(date);
    const aria = `${day.name}, ${date.getDate()} ${MONTHS[date.getMonth()]}. ${stats.planned} saat planlandı, ${stats.done} saat tamamlandı. Gün görünümünde aç.`;
    parts.push(`<div class="day-head-wrap" role="columnheader">
      <button type="button" class="day-head d${d} day-fill${today ? ' is-today' : ''}" data-day-head="${d}" title="${day.name} gününü aç" aria-label="${escapeHtml(aria)}">
        ${today ? '<span class="today-chip">Bugün</span>' : ''}
        <span class="day-head-main">
          <span class="day-abbr">${day.short}</span>
          <span class="day-month">${MONTHS_SHORT[date.getMonth()]}</span>
        </span>
        <span class="day-date">${date.getDate()}</span>
        <span class="day-meta">
          <span class="day-count">${stats.done}/${stats.planned} sa</span>
          <span class="day-bar" aria-hidden="true"><i style="width:${pct}%"></i></span>
        </span>
      </button>
    </div>`);
  }
  parts.push('</div>');

  // Saat satırları
  for (let slot = 0; slot < SLOT_COUNT; slot++) {
    const hour = FIRST_HOUR + slot;
    parts.push('<div class="grid-row" role="row">');
    parts.push(`<div class="time-cell" role="rowheader"><span class="time-label">${hourLabel(hour)}</span>${slot === SLOT_COUNT - 1 ? '<span class="time-end">24:00</span>' : ''}</div>`);

    for (const d of dayList) {
      const cell = data[cellKey(d, slot)];
      const prev = slot > 0 ? data[cellKey(d, slot - 1)] : undefined;
      const next = slot < SLOT_COUNT - 1 ? data[cellKey(d, slot + 1)] : undefined;
      const samePrev = sameBlock(cell, prev);
      const sameNext = sameBlock(cell, next);
      const selected = Boolean(selection && selection.day === d && slot >= selection.start && slot <= selection.end);
      const selectedStart = selected && slot === selection?.start;
      const selectedEnd = selected && slot === selection?.end;
      const classes = ['cell'];
      if (!isDay && d >= 5) classes.push('is-weekend');

      if (cell) {
        classes.push('is-filled', `cat-${cell.cat}`);
        if (!samePrev) classes.push('block-start');
        if (!sameNext) classes.push('block-end');
        if (!samePrev && !sameNext) classes.push('block-single');
        if (cell.done) classes.push('is-done');
        if (cell.done && !samePrev) classes.push('has-check');
      }
      if (selected) {
        classes.push('is-selected');
        if (selectedStart) classes.push('sel-start');
        if (selectedEnd) classes.push('sel-end');
      }

      const isFocus = focusCell.day === d && focusCell.slot === slot;
      const date = addDays(monday, d);
      const ariaParts = [`${DAYS[d].name} ${date.getDate()} ${MONTHS[date.getMonth()]}`, `${hourLabel(hour)}–${hourLabel(hour + 1)}`];
      if (cell) {
        ariaParts.push(cell.title, CATEGORY_BY_ID[cell.cat].name, cell.done ? 'tamamlandı' : 'tamamlanmadı');
      } else {
        ariaParts.push('boş');
      }
      const titleAttr = cell
        ? ` title="${escapeHtml(`${cell.title} — ${CATEGORY_BY_ID[cell.cat].name}${cell.done ? ' · tamamlandı' : ''}`)}"`
        : '';

      // Blok başlığı yalnızca bloğun ilk saatinde görünür; diğer saatler renkli dolguyu sürdürür.
      const showTitle = !samePrev;
      const inner = cell
        ? `${showTitle ? `<span class="cell-title">${escapeHtml(cell.title)}</span>` : ''}${cell.done && !samePrev ? '<span class="cell-check" aria-hidden="true"><svg><use href="#i-check"></use></svg></span>' : ''}`
        : '<span class="cell-plus" aria-hidden="true">+</span>';

      parts.push(`<button type="button" class="${classes.join(' ')}" role="gridcell" data-day="${d}" data-slot="${slot}" tabindex="${isFocus ? 0 : -1}" aria-label="${escapeHtml(ariaParts.join(', '))}"${titleAttr}>${inner}</button>`);
    }
    parts.push('</div>');
  }

  grid.innerHTML = parts.join('');

  // Izgara kaydırmasını yeni görünüme göre sıfırla
  gridScroll.scrollLeft = 0;
  if (isDay) keepActiveDayTabVisible();
  renderKpi(data);
  renderDayCards(data);
}

/* ------------------------------------------------------------------ */
/* Render: gün kartları                                                */
/* ------------------------------------------------------------------ */

function renderDayCards(data: Record<string, Cell>): void {
  const monday = parseKey(weekKey);
  dayCards.innerHTML = DAYS.map((day, d) => {
    const date = addDays(monday, d);
    const stats = dayStats(data, d);
    const pct = stats.planned ? Math.round((stats.done / stats.planned) * 100) : 0;
    const today = isTodayDate(date);
    const catHtml = stats.cats.length
      ? stats.cats.map(({ cat, count }) => `<span class="dc-cat cat-${cat}" title="${CATEGORY_BY_ID[cat].name}: ${count} saat"><i aria-hidden="true"></i>${CATEGORY_BY_ID[cat].name} ${count}</span>`).join('')
      : '<span class="dc-empty">Boş, şimdilik</span>';
    const status = stats.planned === 0
      ? 'Henüz plan yok'
      : stats.done === stats.planned
        ? `Tamamlandı · %${pct}`
        : `${stats.done} sa tamamlandı · %${pct}`;
    const aria = `${day.name} ${date.getDate()} ${MONTHS[date.getMonth()]}. ${stats.planned} saat planlandı, ${stats.done} saat tamamlandı. Gün görünümünde aç.`;

    return `<button type="button" class="day-card d${d} day-fill${today ? ' is-today' : ''}${stats.planned > 0 && stats.done === stats.planned ? ' is-complete' : ''}" data-day-card="${d}" aria-label="${escapeHtml(aria)}">
      <span class="dc-top">
        <span class="dc-day">${day.short}</span>
        <span class="dc-date">${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}</span>
        ${today ? '<span class="dc-today">Bugün</span>' : ''}
      </span>
      <span class="dc-hours">${stats.planned}<small>saat</small></span>
      <span class="dc-status">${status}</span>
      <span class="dc-bar" aria-hidden="true"><i style="width:${pct}%"></i></span>
      <span class="dc-foot">
        <span class="dc-cats">${catHtml}</span>
        <span class="dc-arrow" aria-hidden="true"><svg><use href="#i-arrow-right"></use></svg></span>
      </span>
    </button>`;
  }).join('');
}

/* ------------------------------------------------------------------ */
/* Render: düzenleyici                                                 */
/* ------------------------------------------------------------------ */

function buildCategories(): void {
  editorCats.innerHTML = CATEGORIES.map(
    (c) => `<button type="button" class="cat-pill cat-${c.id}" data-cat="${c.id}" aria-pressed="false"><span class="cat-dot" aria-hidden="true"></span>${c.name}</button>`,
  ).join('');
}

function paintCategories(): void {
  editorCats.querySelectorAll<HTMLButtonElement>('.cat-pill').forEach((btn) => {
    const active = btn.dataset.cat === draft.cat;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
}

function buildSuggestions(): void {
  suggestions.innerHTML = SUGGESTIONS.map(
    (s, i) => `<button type="button" class="suggestion cat-${s.cat}" data-suggestion="${i}"><i aria-hidden="true"></i>${s.title}</button>`,
  ).join('');
}

function updateCharCount(): void {
  activityCount.textContent = `${activityInput.value.length}/60`;
}

function renderEditor(): void {
  if (!selection) {
    editorLayer.hidden = true;
    document.body.classList.remove('has-editor');
    return;
  }

  editorLayer.hidden = false;
  document.body.classList.add('has-editor');

  const meta = selectionMeta(selection);
  const startHour = FIRST_HOUR + selection.start;
  const endHour = FIRST_HOUR + selection.end + 1;
  const dayName = DAYS[selection.day].name;

  editorSwatch.dataset.day = String(selection.day);
  editorEyebrow.textContent = meta.anyFilled ? 'Aktivitiyi düzenle' : 'Yeni aktivite';
  editorTitle.textContent = `${dayName} · ${hourLabel(startHour)}–${hourLabel(endHour)}${meta.count > 1 ? ` · ${meta.count} saat` : ''}`;

  // Bitiş saati seçenekleri
  const options: string[] = [];
  for (let slot = selection.start; slot < SLOT_COUNT; slot++) {
    const duration = slot - selection.start + 1;
    options.push(`<option value="${slot}">${hourLabel(FIRST_HOUR + slot + 1)}${duration > 1 ? ` · ${duration} saat` : ''}</option>`);
  }
  endSelect.innerHTML = options.join('');
  endSelect.value = String(selection.end);

  activityInput.value = draft.title;
  updateCharCount();
  editorSubmit.disabled = draft.title.trim().length === 0;
  editorSubmit.textContent = meta.anyFilled ? 'Güncelle' : 'Yerleştir';

  paintCategories();

  // Alt satır: yeni kayıtta öneriler, mevcut kayıtta işlemler
  suggestions.hidden = meta.anyFilled;
  editorExtra.hidden = !meta.anyFilled;
  toggleDoneBtn.hidden = !meta.allFilled;
  deleteBtn.hidden = !meta.anyFilled;
  toggleDoneBtn.classList.toggle('is-on', meta.allDone);
  toggleDoneBtn.setAttribute('aria-pressed', String(meta.allDone));
  toggleDoneLabel.textContent = meta.allDone ? 'Tamamlanmışı geri al' : 'Tamamlandı işaretle';
  editorLayer.classList.toggle('has-existing', meta.anyFilled);
}

function refreshBoardAndEditor(): void {
  renderBoard();
  renderEditor();
}

function focusEditorInput(): void {
  activityInput.focus({ preventScroll: true });
}

function focusCellEl(day: number, slot: number): void {
  const el = grid.querySelector<HTMLElement>(`.cell[data-day="${day}"][data-slot="${slot}"]`);
  if (!el) return;
  grid.querySelectorAll<HTMLElement>('.cell[tabindex="0"]').forEach((cell) => {
    cell.tabIndex = -1;
  });
  el.tabIndex = 0;
  el.focus({ preventScroll: false });
}

/* ------------------------------------------------------------------ */
/* Seçim & düzenleme işlemleri                                         */
/* ------------------------------------------------------------------ */

function selectCell(day: number, slot: number, expandBlock: boolean): void {
  const cell = getCell(day, slot);
  if (cell && expandBlock) {
    const bounds = blockBounds(day, slot);
    selection = { day, start: bounds.start, end: bounds.end };
  } else {
    selection = { day, start: slot, end: slot };
  }
  deriveDraft(selection);
  focusCell = { day, slot: selection.start };
  refreshBoardAndEditor();
}

function deselect(restoreFocus: boolean): void {
  if (!selection) return;
  focusCell = { day: selection.day, slot: selection.start };
  selection = null;
  refreshBoardAndEditor();
  if (restoreFocus) focusCellEl(focusCell.day, focusCell.slot);
}

function applyDraft(): void {
  if (!selection) return;
  const title = draft.title.trim();
  if (!title) {
    editorSubmit.disabled = true;
    return;
  }

  const week = ensureWeek(weekKey);
  const previousMeta = selectionMeta(selection);
  for (let slot = selection.start; slot <= selection.end; slot++) {
    const key = cellKey(selection.day, slot);
    const previous = week.cells[key];
    week.cells[key] = {
      title,
      cat: draft.cat,
      done: previous ? previous.done : false,
    };
  }

  draft.title = title;
  lastCategory = draft.cat;
  persist();
  refreshBoardAndEditor();
  focusEditorInput();

  const dayName = DAYS[selection.day].name;
  if (previousMeta.anyFilled) {
    toast(`“${title}” güncellendi.`);
  } else if (previousMeta.count === 1) {
    toast(`“${title}” ${dayName} ${hourLabel(FIRST_HOUR + selection.start)} saatine yerleşti.`);
  } else {
    toast(`“${title}” ${previousMeta.count} saate yerleşti.`);
  }
}

function toggleDoneForSelection(): void {
  if (!selection) return;
  const meta = selectionMeta(selection);
  if (!meta.allFilled) return;
  const nextDone = !meta.allDone;
  for (const entry of meta.entries) entry.cell.done = nextDone;
  persist();
  renderBoard();
  renderEditor();
  toast(nextDone ? `${meta.count} saat tamamlandı olarak işaretlendi.` : 'Tamamlandı işareti kaldırıldı.');
}

function toggleBlockAt(day: number, slot: number, restoreFocus = false): void {
  const origin = getCell(day, slot);
  if (!origin) return;
  const bounds = blockBounds(day, slot);
  const entries: Cell[] = [];
  for (let s = bounds.start; s <= bounds.end; s++) {
    const cell = getCell(day, s);
    if (cell) entries.push(cell);
  }
  const nextDone = !entries.every((c) => c.done);
  for (const cell of entries) cell.done = nextDone;

  selection = { day, start: bounds.start, end: bounds.end };
  focusCell = { day, slot: bounds.start };
  deriveDraft(selection);
  persist();
  refreshBoardAndEditor();

  if (restoreFocus) focusCellEl(day, bounds.start);
  toast(nextDone ? `${entries.length} saat tamamlandı olarak işaretlendi.` : 'Tamamlandı işareti kaldırıldı.');
}

function deleteSelection(): void {
  if (!selection) return;
  const week = store.weeks[weekKey];
  if (!week) return;
  let removed = 0;
  for (let slot = selection.start; slot <= selection.end; slot++) {
    const key = cellKey(selection.day, slot);
    if (week.cells[key]) {
      delete week.cells[key];
      removed++;
    }
  }
  if (Object.keys(week.cells).length === 0) delete store.weeks[weekKey];
  if (removed === 0) return;

  draft = { title: '', cat: draft.cat };
  persist();
  refreshBoardAndEditor();
  focusEditorInput();
  toast(removed === 1 ? 'Saat temizlendi.' : `${removed} saatlik aralık temizlendi.`);
}

/* ------------------------------------------------------------------ */
/* Hafta & görünüm geçişleri                                           */
/* ------------------------------------------------------------------ */

function goToWeek(key: string): void {
  if (key === weekKey) return;
  weekKey = key;
  selection = null;
  drag = null;
  lastTap = null;
  focusDay = key === currentWeekKey() ? (new Date().getDay() + 6) % 7 : 0;
  focusCell = { day: focusDay, slot: 0 };
  draft = { title: '', cat: lastCategory };
  renderWeekHeader();
  refreshBoardAndEditor();
}

function setView(nextView: ViewMode, focusDayOverride?: number): void {
  viewTouched = true;
  selection = null;
  drag = null;
  lastTap = null;
  view = nextView;
  if (typeof focusDayOverride === 'number') focusDay = focusDayOverride;
  if (view === 'day' && focusCell.day !== focusDay) focusCell = { day: focusDay, slot: 0 };
  renderWeekHeader();
  refreshBoardAndEditor();
}

function scrollToBoard(): void {
  const target = document.getElementById('tahta');
  if (!target) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
}

function openGuide(): void {
  closeMenu();
  openDialog(guideDialog);
}

function openClearConfirm(): void {
  closeMenu();
  const count = Object.keys(cellsOf()).length;
  if (count === 0) {
    toast('Bu hafta zaten boş.');
    return;
  }
  confirmText.textContent = `${boardTitle.textContent} (${weekRange.textContent}) içindeki ${count} saatlik plan ve ilerleme silinecek. Bu işlem geri alınamaz.`;
  openDialog(confirmDialog);
}

function clearCurrentWeek(): void {
  const removed = Object.keys(cellsOf()).length;
  if (removed === 0) return;
  delete store.weeks[weekKey];
  selection = null;
  drag = null;
  lastTap = null;
  draft = { title: '', cat: lastCategory };
  persist();
  refreshBoardAndEditor();
  closeDialog(confirmDialog);
  toast(`${boardTitle.textContent} temizlendi.`);
}

/* ------------------------------------------------------------------ */
/* Dışa / içe aktarma                                                  */
/* ------------------------------------------------------------------ */

function exportData(): void {
  closeMenu();
  const payload = {
    app: 'hafta-tahtasi',
    version: 1,
    exportedAt: new Date().toISOString(),
    weeks: store.weeks,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `hafta-tahtasi-${ymd(new Date())}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  const weekCount = Object.keys(store.weeks).length;
  toast(weekCount > 0 ? `${weekCount} hafta JSON yedeğine indirildi.` : 'Boş tahta da olsa yedeğin indirildi.');
}

async function handleImportFile(file: File): Promise<void> {
  if (file.size > 2_000_000) {
    toast('Dosya çok büyük. Hafta Tahtası yedeği en fazla 2 MB olmalı.');
    return;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    toast('Dosya okunamadı. Geçerli bir JSON yedeği seç.');
    return;
  }
  const imported = parseStore(parsed, false);
  if (!imported) {
    toast('Bu dosya geçerli bir Hafta Tahtası yedeği değil.');
    return;
  }
  const importedWeeks = Object.keys(imported.weeks).length;
  for (const [key, week] of Object.entries(imported.weeks)) {
    store.weeks[key] = week;
  }
  selection = null;
  drag = null;
  lastTap = null;
  draft = { title: '', cat: lastCategory };
  persist();
  refreshBoardAndEditor();
  toast(`${importedWeeks} hafta içe aktarıldı.`);
}

/* ------------------------------------------------------------------ */
/* Izgara etkileşimleri                                                */
/* ------------------------------------------------------------------ */

function cellFromEvent(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const el = target.closest<HTMLElement>('.cell');
  return el && grid.contains(el) ? el : null;
}

function paintPreview(sel: Selection): void {
  grid.querySelectorAll<HTMLElement>('.cell').forEach((el) => {
    const day = Number(el.dataset.day);
    const slot = Number(el.dataset.slot);
    const inside = day === sel.day && slot >= sel.start && slot <= sel.end;
    el.classList.toggle('is-selected', inside);
    el.classList.toggle('sel-start', inside && slot === sel.start);
    el.classList.toggle('sel-end', inside && slot === sel.end);
  });
}

function onGridPointerDown(event: PointerEvent): void {
  const el = cellFromEvent(event.target);
  if (!el) return;
  lastPointerType = event.pointerType || 'mouse';
  const day = Number(el.dataset.day);
  const slot = Number(el.dataset.slot);

  if (event.pointerType === 'touch') {
    // Dokunmatikte sayfa kaydırma doğal kalsın; seçim click olayında yapılır.
    return;
  }
  if (event.button !== 0) return;

  event.preventDefault();
  focusCell = { day, slot };
  drag = { day, anchor: slot, current: slot, moved: false, pointerId: event.pointerId };
  paintPreview({ day, start: slot, end: slot });
}

function onWindowPointerMove(event: PointerEvent): void {
  if (!drag || event.pointerId !== drag.pointerId) return;
  const pointEl = document.elementFromPoint(event.clientX, event.clientY);
  const cellEl = pointEl instanceof Element ? pointEl.closest<HTMLElement>('.cell') : null;
  if (!cellEl || !grid.contains(cellEl)) return;
  const day = Number(cellEl.dataset.day);
  const slot = Number(cellEl.dataset.slot);
  if (day !== drag.day || slot === drag.current) return;
  drag.current = slot;
  if (slot !== drag.anchor) drag.moved = true;
  paintPreview({ day, start: Math.min(drag.anchor, slot), end: Math.max(drag.anchor, slot) });
}

function finishDrag(event: PointerEvent): void {
  if (!drag || event.pointerId !== drag.pointerId) return;
  if (event.type === 'pointercancel') {
    drag = null;
    renderBoard();
    return;
  }

  const finished = drag;
  drag = null;

  if (finished.moved) {
    lastTap = null;
    const next: Selection = {
      day: finished.day,
      start: Math.min(finished.anchor, finished.current),
      end: Math.max(finished.anchor, finished.current),
    };
    selection = next;
    deriveDraft(next);
    focusCell = { day: next.day, slot: next.start };
    refreshBoardAndEditor();
    focusEditorInput();
    return;
  }

  // Tek tık / çift tık ayrımı: yeniden çizim native dblclick'i bölebildiği için kendimiz ölçüyoruz.
  const now = performance.now();
  const existing = getCell(finished.day, finished.anchor);
  if (
    existing &&
    lastTap &&
    lastTap.day === finished.day &&
    lastTap.slot === finished.anchor &&
    now - lastTap.time < 450
  ) {
    lastTap = null;
    toggleBlockAt(finished.day, finished.anchor, false);
    return;
  }

  selectCell(finished.day, finished.anchor, true);
  lastTap = { day: finished.day, slot: finished.anchor, time: now };
  focusEditorInput();
}

function onGridClick(event: MouseEvent): void {
  if (lastPointerType !== 'touch') return;
  const el = cellFromEvent(event.target);
  if (!el) return;
  const day = Number(el.dataset.day);
  const slot = Number(el.dataset.slot);
  lastTap = null;
  selectCell(day, slot, true);
  focusEditorInput();
}

function onGridKeyDown(event: KeyboardEvent): void {
  const el = cellFromEvent(event.target);
  if (!el) return;
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const day = Number(el.dataset.day);
  const slot = Number(el.dataset.slot);

  if (event.key === 'Enter') {
    event.preventDefault();
    lastTap = null;
    selectCell(day, slot, true);
    focusEditorInput();
    return;
  }

  if (event.key === ' ' || event.key === 'Spacebar') {
    event.preventDefault();
    lastTap = null;
    if (getCell(day, slot)) {
      toggleBlockAt(day, slot, true);
    } else {
      selectCell(day, slot, true);
      focusEditorInput();
    }
    return;
  }

  let nextDay = day;
  let nextSlot = slot;
  switch (event.key) {
    case 'ArrowUp':
      nextSlot = Math.max(0, slot - 1);
      break;
    case 'ArrowDown':
      nextSlot = Math.min(SLOT_COUNT - 1, slot + 1);
      break;
    case 'ArrowLeft':
      nextDay = view === 'week' ? Math.max(0, day - 1) : Math.max(0, focusDay - 1);
      break;
    case 'ArrowRight':
      nextDay = view === 'week' ? Math.min(6, day + 1) : Math.min(6, focusDay + 1);
      break;
    case 'Home':
      nextSlot = 0;
      break;
    case 'End':
      nextSlot = SLOT_COUNT - 1;
      break;
    default:
      return;
  }

  event.preventDefault();
  lastTap = null;

  if (view === 'day' && nextDay !== focusDay) {
    focusDay = nextDay;
    selection = null;
    focusCell = { day: focusDay, slot: nextSlot };
    refreshBoardAndEditor();
    focusCellEl(focusDay, nextSlot);
  } else {
    focusCell = { day: nextDay, slot: nextSlot };
    focusCellEl(nextDay, nextSlot);
  }
}

/* ------------------------------------------------------------------ */
/* Olay bağlamaları                                                    */
/* ------------------------------------------------------------------ */

function bindEvents(): void {
  // Menü
  menuBtn.addEventListener('click', () => {
    if (menuPop.hidden) openMenu();
    else closeMenu();
  });
  document.addEventListener('pointerdown', (event) => {
    if (menuPop.hidden) return;
    const target = event.target;
    if (target instanceof Node && !menuPop.contains(target) && !menuBtn.contains(target)) closeMenu();
  });
  menuPop.addEventListener('click', (event) => {
    const btn = (event.target as Element).closest<HTMLButtonElement>('[data-menu]');
    if (!btn) return;
    const action = btn.dataset.menu;
    if (action === 'guide') openGuide();
    else if (action === 'export') exportData();
    else if (action === 'import') {
      closeMenu();
      importFile.click();
    } else if (action === 'clear') openClearConfirm();
  });

  // Hafta gezinme
  prevWeekBtn.addEventListener('click', () => goToWeek(ymd(addDays(parseKey(weekKey), -7))));
  nextWeekBtn.addEventListener('click', () => goToWeek(ymd(addDays(parseKey(weekKey), 7))));
  todayBtn.addEventListener('click', () => goToWeek(currentWeekKey()));

  // Görünüm
  viewWeekBtn.addEventListener('click', () => {
    if (view === 'week') return;
    setView('week');
  });
  viewDayBtn.addEventListener('click', () => {
    if (view === 'day') return;
    setView('day');
  });

  // Araç çubuğu
  exportBtn.addEventListener('click', exportData);
  importBtn.addEventListener('click', () => importFile.click());
  clearBtn.addEventListener('click', openClearConfirm);
  hintHelp.addEventListener('click', openGuide);

  // Hero
  heroStart.addEventListener('click', () => {
    scrollToBoard();
    const target = findFirstEmptySlot(focusDay);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.setTimeout(() => {
      if (view === 'day') focusDay = target.day;
      selectCell(target.day, target.slot, false);
      focusEditorInput();
      // Seçilen saat, açılan düzenleyicinin altında kalıyorsa görünür alana kaydır.
      const el = grid.querySelector<HTMLElement>(`.cell[data-day="${target.day}"][data-slot="${target.slot}"]`);
      if (el) {
        const cellBox = el.getBoundingClientRect();
        // Düzenleyici giriş animasyonu sırasında ölçmemek için nihai üst kenarı hesapla.
        const layerPadBottom = parseFloat(getComputedStyle(editorLayer).paddingBottom) || 0;
        const sheetTop = window.innerHeight - layerPadBottom - editor.offsetHeight;
        const gap = 18;
        if (sheetTop > 80 && cellBox.bottom > sheetTop - gap) {
          const delta = cellBox.bottom - (sheetTop - gap) + 8;
          window.scrollBy({ top: delta, left: 0, behavior: reduce ? 'auto' : 'smooth' });
        }
      }
    }, reduce ? 60 : 480);
  });

  // Izgara
  grid.addEventListener('pointerdown', onGridPointerDown);
  grid.addEventListener('click', onGridClick);
  grid.addEventListener('keydown', onGridKeyDown);
  window.addEventListener('pointermove', onWindowPointerMove);
  window.addEventListener('pointerup', finishDrag);
  window.addEventListener('pointercancel', finishDrag);

  // Gün başlıkları & gün sekmeleri (delegasyon)
  grid.addEventListener('click', (event) => {
    const head = (event.target as Element).closest<HTMLButtonElement>('[data-day-head]');
    if (!head) return;
    const day = Number(head.dataset.dayHead);
    focusDay = day;
    setView('day', day);
    grid.querySelector<HTMLElement>(`[data-day-head="${day}"]`)?.focus({ preventScroll: true });
  });
  const chooseDayTab = (day: number): void => {
    focusDay = day;
    selection = null;
    drag = null;
    lastTap = null;
    focusCell = { day, slot: 0 };
    refreshBoardAndEditor();
    keepActiveDayTabVisible();
    dayTabs.querySelector<HTMLElement>(`[data-day-tab="${day}"]`)?.focus({ preventScroll: true });
  };
  dayTabs.addEventListener('click', (event) => {
    const tab = (event.target as Element).closest<HTMLButtonElement>('[data-day-tab]');
    if (!tab) return;
    chooseDayTab(Number(tab.dataset.dayTab));
  });
  dayTabs.addEventListener('keydown', (event) => {
    const tab = (event.target as Element).closest<HTMLButtonElement>('[data-day-tab]');
    if (!tab) return;
    const current = Number(tab.dataset.dayTab);
    let next = current;
    if (event.key === 'ArrowRight') next = (current + 1) % 7;
    else if (event.key === 'ArrowLeft') next = (current + 6) % 7;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = 6;
    else return;
    event.preventDefault();
    chooseDayTab(next);
  });

  // Gün kartları
  dayCards.addEventListener('click', (event) => {
    const card = (event.target as Element).closest<HTMLButtonElement>('[data-day-card]');
    if (!card) return;
    const day = Number(card.dataset.dayCard);
    focusDay = day;
    focusCell = { day, slot: 0 };
    setView('day', day);
    scrollToBoard();
  });

  // Düzenleyici
  editorForm.addEventListener('submit', (event) => {
    event.preventDefault();
    applyDraft();
  });
  activityInput.addEventListener('input', () => {
    draft.title = activityInput.value;
    updateCharCount();
    editorSubmit.disabled = draft.title.trim().length === 0;
  });
  editorClose.addEventListener('click', () => deselect(true));
  endSelect.addEventListener('change', () => {
    if (!selection) return;
    const nextEnd = Number(endSelect.value);
    if (!Number.isFinite(nextEnd) || nextEnd < selection.start) return;
    const typedTitle = draft.title;
    const typedCat = draft.cat;
    selection = { ...selection, end: Math.min(SLOT_COUNT - 1, nextEnd) };
    if (typedTitle.trim()) {
      // Kullanıcının yazdığı başlık ve seçtiği renk, aralık uzatılıp kısaltılırken korunur.
      draft = { title: typedTitle, cat: typedCat };
    } else {
      deriveDraft(selection, typedCat);
    }
    refreshBoardAndEditor();
  });
  editorCats.addEventListener('click', (event) => {
    const btn = (event.target as Element).closest<HTMLButtonElement>('[data-cat]');
    if (!btn) return;
    const cat = btn.dataset.cat;
    if (!isCategoryId(cat)) return;
    draft.cat = cat;
    lastCategory = cat;
    paintCategories();
    focusEditorInput();
  });
  suggestions.addEventListener('click', (event) => {
    const btn = (event.target as Element).closest<HTMLButtonElement>('[data-suggestion]');
    if (!btn) return;
    const suggestion = SUGGESTIONS[Number(btn.dataset.suggestion)];
    if (!suggestion) return;
    draft = { title: suggestion.title, cat: suggestion.cat };
    lastCategory = suggestion.cat;
    activityInput.value = draft.title;
    updateCharCount();
    editorSubmit.disabled = false;
    paintCategories();
    focusEditorInput();
  });
  toggleDoneBtn.addEventListener('click', toggleDoneForSelection);
  deleteBtn.addEventListener('click', deleteSelection);

  // Modallar
  document.querySelectorAll<HTMLButtonElement>('[data-close-dialog]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dialog = document.getElementById(btn.dataset.closeDialog ?? '');
      if (dialog instanceof HTMLDialogElement) closeDialog(dialog);
    });
  });
  [guideDialog, confirmDialog].forEach((dialog) => {
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) closeDialog(dialog);
    });
  });
  confirmClearBtn.addEventListener('click', clearCurrentWeek);

  // İçe aktarma
  importFile.addEventListener('change', () => {
    const file = importFile.files?.[0];
    importFile.value = '';
    if (file) void handleImportFile(file);
  });

  // Footer
  document.querySelectorAll<HTMLButtonElement>('[data-footer="export"]').forEach((btn) => {
    btn.addEventListener('click', exportData);
  });

  // Klavye: Esc
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (guideDialog.open || confirmDialog.open) return;
    if (!menuPop.hidden) {
      closeMenu(true);
      return;
    }
    if (selection) {
      event.preventDefault();
      deselect(true);
    }
  });

  // Duyarlı görünüm: kullanıcı kendisi seçmediyse telefon/tablette gün görünümüne geç
  const onMediaChange = (event: MediaQueryListEvent): void => {
    if (viewTouched) return;
    const next: ViewMode = event.matches ? 'day' : 'week';
    if (next === view) return;
    view = next;
    selection = null;
    drag = null;
    if (view === 'day' && focusCell.day !== focusDay) focusCell = { day: focusDay, slot: 0 };
    renderWeekHeader();
    refreshBoardAndEditor();
  };
  if (typeof MOBILE_MQ.addEventListener === 'function') MOBILE_MQ.addEventListener('change', onMediaChange);
  else if (typeof MOBILE_MQ.addListener === 'function') MOBILE_MQ.addListener(onMediaChange);

  // Sekmeler arası eşitleme
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY || !event.newValue) return;
    try {
      const parsed = parseStore(JSON.parse(event.newValue), true);
      if (!parsed) return;
      store = parsed;
      const updated = store.updatedAt ? new Date(store.updatedAt) : null;
      lastSavedAt = updated && !Number.isNaN(updated.getTime()) ? updated : null;
      if (selection) deriveDraft(selection);
      renderWeekHeader();
      refreshBoardAndEditor();
      updateSaveState();
      updateMenuMeta();
    } catch {
      /* bozuk bir yazma işlemini yok say */
    }
  });

  // Topbar dışına tıklayınca menüyü kapat (pointerdown yakalayıcısı yeterli olmadıysa)
  window.addEventListener('blur', () => closeMenu());
}

function findFirstEmptySlot(day: number): { day: number; slot: number } {
  const data = cellsOf();
  for (let slot = 0; slot < SLOT_COUNT; slot++) {
    if (!data[cellKey(day, slot)]) return { day, slot };
  }
  for (let d = 0; d < 7; d++) {
    if (d === day) continue;
    for (let slot = 0; slot < SLOT_COUNT; slot++) {
      if (!data[cellKey(d, slot)]) return { day: d, slot };
    }
  }
  return { day, slot: 0 };
}

/* ------------------------------------------------------------------ */
/* Başlat                                                              */
/* ------------------------------------------------------------------ */

function init(): void {
  const loaded = loadStore();
  store = loaded.store;
  if (store.updatedAt) {
    const saved = new Date(store.updatedAt);
    if (!Number.isNaN(saved.getTime())) lastSavedAt = saved;
  }

  weekKey = currentWeekKey();
  focusDay = (new Date().getDay() + 6) % 7;
  focusCell = { day: focusDay, slot: 0 };
  view = MOBILE_MQ.matches ? 'day' : 'week';

  buildCategories();
  buildSuggestions();
  bindEvents();
  yearEl.textContent = String(new Date().getFullYear());
  renderWeekHeader();
  refreshBoardAndEditor();
  updateSaveState();
  updateMenuMeta();

  if (loaded.error) {
    window.setTimeout(() => toast('Kayıtlı veriler okunamadı; boş bir tahtayla başladın.'), 500);
  }
}

init();
