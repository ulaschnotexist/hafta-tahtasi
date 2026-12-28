import { initMobileEdge } from './mobile-edge';
import { getAndroidBridge } from './android-bridge';
import { initTheme } from './theme';
import '@fontsource/anton/latin-ext-400.css';
import '@fontsource/anton/latin-400.css';
import '@fontsource-variable/space-grotesk/wght.css';
import '@fontsource/space-mono/latin-ext-400.css';
import '@fontsource/space-mono/latin-400.css';
import '@fontsource/space-mono/latin-ext-700.css';
import '@fontsource/space-mono/latin-700.css';
import type {
  CloudRawWeek,
  CloudSharedWeek,
  CloudUser,
  CloudWeekPayload,
  ShareLinkRole,
  ShareRole,
  SharedMember,
} from './cloud';
import appShellHtml from './app-shell.html?raw';
import { applyI18n, getLang, getLocale, localeData, t } from './i18n';
import { applyLocalProfile, cacheAccount } from './user-profile';
import './style.css';
import './shared.css';

/* ------------------------------------------------------------------ */
/* Sayfa türü ve kabuk                                                 */
/* ------------------------------------------------------------------ */

const IS_SHARED_PAGE = document.body.dataset.page === 'shared';
const loginRequested = !IS_SHARED_PAGE && new URLSearchParams(window.location.search).get('login') === '1';
const syncRequested = !IS_SHARED_PAGE && new URLSearchParams(window.location.search).get('sync') === '1';
let pendingSyncToast = false;
const incomingShareParam = new URLSearchParams(window.location.search).get('share');
if (!IS_SHARED_PAGE && incomingShareParam) {
  // Eski/yanlış adrese gelen paylaşım bağlantılarını paylaşım sayfasına taşı.
  const target = new URL('paylasim.html', window.location.href);
  target.search = '';
  target.hash = '';
  target.searchParams.set('share', incomingShareParam);
  window.location.replace(target.href);
}
const appRoot = document.getElementById('appRoot');
if (appRoot) appRoot.innerHTML = appShellHtml;
applyI18n(document);

/* ------------------------------------------------------------------ */
/* Sabitler                                                            */
/* ------------------------------------------------------------------ */

const CATEGORY_IDS = ['is', 'odak', 'spor', 'kisisel', 'sosyal', 'dinlenme'] as const;
type CategoryId = (typeof CATEGORY_IDS)[number];

interface CategoryInfo {
  id: CategoryId;
  name: string;
}

let DAYS: { short: string; name: string }[] = [];
let MONTHS: string[] = [];
let MONTHS_SHORT: string[] = [];
let CATEGORIES: CategoryInfo[] = [];
let CATEGORY_BY_ID: Record<CategoryId, CategoryInfo> = {} as Record<CategoryId, CategoryInfo>;
let SUGGESTIONS: { title: string; cat: CategoryId }[] = [];

function refreshLocaleData(): void {
  const data = localeData();
  DAYS = data.days.map((day) => ({ ...day }));
  MONTHS = [...data.months];
  MONTHS_SHORT = [...data.monthsShort];
  CATEGORIES = CATEGORY_IDS.map((id) => ({ id, name: t(`cat.${id}`) }));
  CATEGORY_BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c])) as Record<CategoryId, CategoryInfo>;
  SUGGESTIONS = data.suggestions.map((item) => ({ title: item.title, cat: item.cat as CategoryId }));
}
refreshLocaleData();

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
  note?: string;
}

interface Draft {
  title: string;
  cat: CategoryId;
  note: string;
}

interface WeekData {
  cells: Record<string, Cell>;
  updatedAt?: string;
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

function weekLabel(n: number): string {
  return t('week.label', { n });
}

function formatWeekRange(monday: Date): string {
  const sunday = addDays(monday, 6);
  const d1 = monday.getDate();
  const d2 = sunday.getDate();
  const m1 = MONTHS[monday.getMonth()];
  const m2 = MONTHS[sunday.getMonth()];
  const y1 = monday.getFullYear();
  const y2 = sunday.getFullYear();
  const sameMonth = y1 === y2 && monday.getMonth() === sunday.getMonth();

  if (getLang() === 'de') {
    if (sameMonth) return `${d1}.–${d2}. ${m1} ${y1}`;
    if (y1 === y2) return `${d1}. ${m1} – ${d2}. ${m2} ${y1}`;
    return `${d1}. ${m1} ${y1} – ${d2}. ${m2} ${y2}`;
  }
  if (sameMonth) return `${d1}–${d2} ${m1} ${y1}`;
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
const kpiPlannedLabel = $<HTMLElement>('#kpiPlannedLabel');
const kpiDoneLabel = $<HTMLElement>('#kpiDoneLabel');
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
const endTrigger = $<HTMLButtonElement>('#endTrigger');
const endTriggerText = $<HTMLSpanElement>('#endTriggerText');
const endMenu = $<HTMLUListElement>('#endMenu');
const editorClose = $<HTMLButtonElement>('#editorClose');
const editorForm = $<HTMLFormElement>('#editorForm');
const activityInput = $<HTMLInputElement>('#activityInput');
const noteTrigger = $<HTMLButtonElement>('#noteTrigger');
const notePreview = $<HTMLSpanElement>('#notePreview');
const noteDialog = $<HTMLDialogElement>('#noteDialog');
const noteEditor = $<HTMLDivElement>('#noteEditor');
const noteToolbar = $<HTMLDivElement>('#noteToolbar');
const noteView = $<HTMLDivElement>('#noteView');
const noteViewContent = $<HTMLDivElement>('#noteViewContent');
const noteEditActions = $<HTMLDivElement>('#noteEditActions');
const noteViewActions = $<HTMLDivElement>('#noteViewActions');
const noteEditBtn = $<HTMLButtonElement>('#noteEditBtn');
const noteViewCloseBtn = $<HTMLButtonElement>('#noteViewCloseBtn');
const noteTextColor = $<HTMLInputElement>('#noteTextColor');
const noteHighlightColor = $<HTMLInputElement>('#noteHighlightColor');
const noteClearBtn = $<HTMLButtonElement>('#noteClearBtn');
const noteCancelBtn = $<HTMLButtonElement>('#noteCancelBtn');
const noteSaveBtn = $<HTMLButtonElement>('#noteSaveBtn');
const noteCloseBtn = $<HTMLButtonElement>('#noteCloseBtn');
const boardTitleEdit = $<HTMLSpanElement>('#weekTitleEdit');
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
const confirmEyebrow = $<HTMLParagraphElement>('#confirmEyebrow');
const confirmTitle = $<HTMLHeadingElement>('#confirmTitle');
const confirmText = $<HTMLParagraphElement>('#confirmText');
const confirmClearBtn = $<HTMLButtonElement>('#confirmClearBtn');
const importFile = $<HTMLInputElement>('#importFile');
const toastEl = $<HTMLDivElement>('#toast');
const yearEl = $<HTMLSpanElement>('#year');
const heroStart = document.getElementById('heroStart') as HTMLButtonElement | null;
const accountBtn = $<HTMLButtonElement>('#accountBtn');
const accountBtnIcon = $<HTMLSpanElement>('#accountBtnIcon');
const accountBtnLabel = $<HTMLSpanElement>('#accountBtnLabel');
const accountPop = $<HTMLDivElement>('#accountPop');
const accountGuest = $<HTMLDivElement>('#accountGuest');
const accountUser = $<HTMLDivElement>('#accountUser');
const signInBtn = $<HTMLButtonElement>('#signInBtn');
const signInBtnText = $<HTMLSpanElement>('#signInBtnText');
const accountAvatarWrap = $<HTMLSpanElement>('#accountAvatarWrap');
const accountName = $<HTMLElement>('#accountName');
const accountEmail = $<HTMLElement>('#accountEmail');
const accountCloud = $<HTMLParagraphElement>('#accountCloud');
const accountCloudText = $<HTMLSpanElement>('#accountCloudText');
const syncNowBtn = $<HTMLButtonElement>('#syncNowBtn');
const syncNowLabel = $<HTMLElement>('#syncNowLabel');
const signOutBtn = $<HTMLButtonElement>('#signOutBtn');

/* Sayfa düzeni & paylaşımlı haftalar */
const boardSection = $<HTMLElement>('#tahta');
const boardEyebrow = $<HTMLParagraphElement>('#boardEyebrow');
const boardHead = $<HTMLDivElement>('#boardHead');
const boardToolbar = $<HTMLDivElement>('#boardToolbar');
const boardFrame = $<HTMLDivElement>('#boardFrame');
const readonlyHint = $<HTMLSpanElement>('#readonlyHint');
const summarySection = $<HTMLElement>('#summarySection');
const sharedHub = $<HTMLDivElement>('#sharedHub');
const openCreateShareBtn = $<HTMLButtonElement>('#openCreateShareBtn');
const sharedList = $<HTMLDivElement>('#sharedList');
const sharedDetail = $<HTMLDivElement>('#sharedDetail');
const navSharedCount = $<HTMLSpanElement>('#navSharedCount');
const inviteDialog = $<HTMLDialogElement>('#inviteDialog');
const inviteCloseBtn = $<HTMLButtonElement>('#inviteCloseBtn');
const inviteCancelBtn = $<HTMLButtonElement>('#inviteCancelBtn');
const inviteSignInBtn = $<HTMLButtonElement>('#inviteSignInBtn');
const shareCreateDialog = $<HTMLDialogElement>('#shareCreateDialog');
const shareCreateForm = $<HTMLFormElement>('#shareCreateForm');
const shareWeekSelect = $<HTMLSelectElement>('#shareWeekSelect');
const shareTitleField = $<HTMLLabelElement>('#shareTitleField');
const shareTitleInput = $<HTMLInputElement>('#shareTitleInput');
const shareCreateNote = $<HTMLParagraphElement>('#shareCreateNote');
const shareCreateSubmit = $<HTMLButtonElement>('#shareCreateSubmit');

/* ------------------------------------------------------------------ */
/* Uygulama durumu                                                     */
/* ------------------------------------------------------------------ */

let store: Store = { version: 1, weeks: {} };
let weekKey = todayKey();
let view: ViewMode = MOBILE_MQ.matches ? 'day' : 'week';
let viewTouched = false;
let focusDay = (new Date().getDay() + 6) % 7;
let selection: Selection | null = null;
let draft: Draft = { title: '', cat: 'odak', note: '' };
let lastCategory: CategoryId = 'odak';
let focusCell = { day: focusDay, slot: 0 };
let drag: { day: number; anchor: number; current: number; moved: boolean; pointerId: number } | null = null;
let lastTap: { day: number; slot: number; time: number } | null = null;
let lastPointerType = 'mouse';
let lastSavedAt: Date | null = null;
let storageBroken = false;
let saveWarned = false;
let toastTimer: number | undefined;
let confirmHandler: (() => void | Promise<void>) | null = null;
let previewSelection: Selection | null = null;
let previewRaf = 0;

/* Bitiş saati menüsü */
let endMenuOpen = false;
let endHighlight = 0;
let endOptions: { slot: number; label: string; duration: number }[] = [];

/* Google girişi & bulut */
type CloudModule = typeof import('./cloud');
type CloudState = 'local' | 'syncing' | 'synced' | 'error';

let authUser: CloudUser | null = null;
let authBusy = false;
let explicitSignIn = false;
let cloudModule: CloudModule | null = null;
let cloudInitPromise: Promise<void> | null = null;
let activeUid: string | null = null;
let cloudReadyUid: string | null = null;
let cloudState: CloudState = 'local';
let cloudErrorText = '';
const dirtyWeeks = new Set<string>();
const pendingDeletes = new Set<string>();
let cloudFlushTimer: number | undefined;
let cloudRetryTimer: number | undefined;
let cloudFlushPromise: Promise<boolean> | null = null;
let fullSyncPromise: Promise<void> | null = null;
let lastCloudSyncAt = 0;

/* Paylaşımlı haftalar */
interface SharedRoom {
  id: string;
  ownerUid: string;
  weekKey: string;
  title: string;
  cells: Record<string, Cell>;
  updatedAt: number;
  createdAt: number;
  linkRole: ShareLinkRole;
  linkEnabled: boolean;
  memberUids: string[];
  roles: Record<string, ShareRole>;
  members: Record<string, SharedMember>;
  updatedBy: string;
}

let sharedRooms: Record<string, SharedRoom> = {};
let sharedUnsub: (() => void) | null = null;
let sharedLoaded = false;
let sharedLoadError = '';
let sharedRetryTimer: number | undefined;
let activeShareId: string | null = null;
let sharedWriteError = '';
let createShareBusy = false;
let createTitleDraft = t('share.defaultBlankTitle');
let recentlyJoined: { id: string; at: number } | null = null;
let shareSettingsOpen = false;
let renamingShareId: string | null = null;
let renameDraft = '';
let editingCardShareId: string | null = null;
let cardRenameDraft = '';
let lastReadonlyNoticeAt = 0;
let authResolved = false;

const BLANK_WEEK_VALUE = '__blank__';
const SHARE_LINK_RE = /^[A-Za-z0-9_-]{16,64}$/;
const invalidIncomingShare = Boolean(incomingShareParam && !SHARE_LINK_RE.test(incomingShareParam));
let pendingShareId: string | null = IS_SHARED_PAGE && incomingShareParam && SHARE_LINK_RE.test(incomingShareParam) ? incomingShareParam : null;
let inviteSigningIn = false;
let inviteDialogShown = false;

/* ------------------------------------------------------------------ */
/* Depolama                                                            */
/* ------------------------------------------------------------------ */

/* ---------- Zengin metin notları ---------- */

const NOTE_ALLOWED_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'H1', 'H2', 'H3', 'UL', 'OL', 'LI', 'BR', 'DIV', 'P', 'SPAN', 'FONT']);
const NOTE_DROP_TAGS = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'META', 'TEMPLATE', 'NOSCRIPT']);
const NOTE_COLOR_RE = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%]+\)|[a-z]{3,20})$/i;

function isSafeNoteColor(value: string): boolean {
  return NOTE_COLOR_RE.test(value.trim());
}

function cleanNoteNode(node: Node): void {
  if (node.nodeType === Node.TEXT_NODE) {
    if (node.nodeValue && node.nodeValue.includes('\u200b')) node.nodeValue = node.nodeValue.replace(/\u200b/g, '');
    return;
  }
  if (!(node instanceof HTMLElement)) {
    node.parentNode?.removeChild(node);
    return;
  }
  const tag = node.tagName;
  if (NOTE_DROP_TAGS.has(tag)) {
    node.remove();
    return;
  }
  if (!NOTE_ALLOWED_TAGS.has(tag)) {
    const parent = node.parentNode;
    if (!parent) return;
    const children = [...node.childNodes];
    for (const child of children) {
      cleanNoteNode(child);
      parent.insertBefore(child, node);
    }
    node.remove();
    return;
  }
  for (const attr of [...node.attributes]) {
    const name = attr.name.toLowerCase();
    if (name === 'style') {
      const style = node.style;
      const color = style.color;
      const bg = style.backgroundColor;
      const weight = style.fontWeight;
      const fontStyle = style.fontStyle;
      const decoration = `${style.textDecorationLine ?? ''} ${style.textDecoration ?? ''}`;
      node.removeAttribute('style');
      if (color && isSafeNoteColor(color)) node.style.color = color;
      if (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)' && isSafeNoteColor(bg)) node.style.backgroundColor = bg;
      if (weight === 'bold' || Number(weight) >= 600) node.style.fontWeight = 'bold';
      if (fontStyle === 'italic') node.style.fontStyle = 'italic';
      if (/underline/.test(decoration)) node.style.textDecorationLine = 'underline';
      if (/line-through/.test(decoration)) node.style.textDecorationLine = node.style.textDecorationLine ? `${node.style.textDecorationLine} line-through` : 'line-through';
    } else if (tag === 'FONT' && name === 'color') {
      const color = attr.value;
      node.removeAttribute(attr.name);
      if (isSafeNoteColor(color)) node.style.color = color;
    } else {
      node.removeAttribute(attr.name);
    }
  }
  for (const child of [...node.childNodes]) cleanNoteNode(child);
  if (['B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'SPAN', 'FONT'].includes(tag)
    && (node.textContent ?? '').replace(/\u200b/g, '').length === 0
    && !node.querySelector('br')) {
    node.remove();
  }
}

/** Not HTML'ini güvenli etiket ve renklerle sınırlar; girdi uzunluğunda kullanıcıya görünen bir sınır yoktur. */
function sanitizeRichNote(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  const template = document.createElement('template');
  template.innerHTML = raw;
  for (const child of [...template.content.childNodes]) cleanNoteNode(child);
  const text = (template.content.textContent ?? '').replace(/\u200b/g, '').trim();
  if (!text) return '';
  return template.innerHTML.trim();
}

function notePlainText(raw: string): string {
  if (!raw) return '';
  const template = document.createElement('template');
  template.innerHTML = sanitizeRichNote(raw);
  return (template.content.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function sanitizeCells(rawCells: unknown): Record<string, Cell> {
  const cells: Record<string, Cell> = {};
  if (!isRecord(rawCells)) return cells;
  for (const [rawCellKey, cellRaw] of Object.entries(rawCells)) {
    const match = /^([0-6])-(1[0-7]|[0-9])$/.exec(rawCellKey);
    if (!match || !isRecord(cellRaw)) continue;
    const title = typeof cellRaw.title === 'string' ? cellRaw.title.trim().slice(0, 60) : '';
    const cat = isCategoryId(cellRaw.cat) ? cellRaw.cat : null;
    if (!title || !cat) continue;
    const cell: Cell = { title, cat, done: cellRaw.done === true };
    const note = sanitizeRichNote(cellRaw.note);
    if (note) cell.note = note;
    cells[rawCellKey] = cell;
  }
  return cells;
}

function isoOrUndefined(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? undefined : value;
}

function parseStore(raw: unknown, allowEmpty: boolean): Store | null {
  if (!isRecord(raw)) return null;
  const weeksRaw = 'weeks' in raw ? raw.weeks : raw;
  if (!isRecord(weeksRaw)) return null;

  const weeks: Record<string, WeekData> = {};

  for (const [rawKey, weekRaw] of Object.entries(weeksRaw)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rawKey)) continue;
    const parsedDate = parseKey(rawKey);
    if (Number.isNaN(parsedDate.getTime()) || ymd(parsedDate) !== rawKey) continue;
    if (!isRecord(weekRaw)) continue;

    const cells = sanitizeCells(weekRaw.cells);
    if (Object.keys(cells).length === 0) continue;

    const weekUpdatedAt = isoOrUndefined(weekRaw.updatedAt);
    const normalizedKey = ymd(startOfWeek(parsedDate));
    const existing = weeks[normalizedKey];
    if (!existing) {
      weeks[normalizedKey] = { cells: { ...cells }, ...(weekUpdatedAt ? { updatedAt: weekUpdatedAt } : {}) };
    } else {
      Object.assign(existing.cells, cells);
      if (weekUpdatedAt && (!existing.updatedAt || Date.parse(weekUpdatedAt) > Date.parse(existing.updatedAt))) {
        existing.updatedAt = weekUpdatedAt;
      }
    }
  }

  if (!allowEmpty && Object.keys(weeks).length === 0) return null;

  const updatedAt = isoOrUndefined(raw.updatedAt);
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

interface PersistOptions {
  /** Görünen haftayı "değişti" olarak işaretle (varsayılan: true). */
  touchCurrent?: boolean;
  /** Buluta gönderilecek ek hafta anahtarları. */
  dirty?: string[];
  /** Buluttan silinecek hafta anahtarları. */
  deleted?: string[];
}

function writeStoreToLocal(savedAt: Date = new Date()): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    lastSavedAt = savedAt;
    storageBroken = false;
  } catch {
    storageBroken = true;
    if (!saveWarned) {
      saveWarned = true;
      toast(t('toast.storageBroken'));
    }
  }
  updateSaveState();
}

function persist(options: PersistOptions = {}): void {
  const now = new Date();
  const nowIso = now.toISOString();
  store.version = 1;
  store.updatedAt = nowIso;

  const dirty = [...(options.dirty ?? [])];
  if (options.touchCurrent !== false && store.weeks[weekKey]) {
    store.weeks[weekKey].updatedAt = nowIso;
    dirty.push(weekKey);
  }

  writeStoreToLocal(now);
  markCloudWork(dirty, options.deleted ?? []);
  updateMenuMeta();
}

function updateSaveState(): void {
  const sharedRoom = activeSharedRoom();
  if (sharedRoom) {
    saveState.classList.remove('is-error');
    saveState.classList.add('is-cloud', 'is-live');
    saveText.textContent = sharedWriteError
      ? t('save.liveError')
      : t(sharedRoom.memberUids.length === 1 ? 'share.liveOne' : 'save.live', { count: sharedRoom.memberUids.length });
    return;
  }

  saveState.classList.remove('is-live');
  const cloudError = Boolean(activeUid) && cloudState === 'error';
  saveState.classList.toggle('is-error', storageBroken || cloudError);
  saveState.classList.toggle('is-cloud', Boolean(activeUid) && cloudState === 'synced' && !storageBroken);

  if (storageBroken) {
    saveText.textContent = t('save.broken');
  } else if (activeUid) {
    if (cloudState === 'error') saveText.textContent = t('save.error');
    else if (cloudState === 'synced') saveText.textContent = lastSavedAt ? t('save.synced', { time: clockLabel(lastSavedAt) }) : t('cloud.synced');
    else if (cloudReadyUid !== activeUid) saveText.textContent = t('save.syncing');
    else saveText.textContent = t('save.saving');
  } else if (lastSavedAt) {
    saveText.textContent = t('save.local', { time: clockLabel(lastSavedAt) });
  } else {
    saveText.textContent = t('save.auto');
  }
}

function updateMenuMeta(): void {
  const count = Object.keys(store.weeks).length;
  menuMeta.textContent = count === 0 ? t('menu.meta.zero') : t(count === 1 ? 'menu.meta.one' : 'menu.meta.weeks', { count });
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
  return currentCells()[cellKey(day, slot)];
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
  const cells = currentCells();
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
    draft = { title: '', cat: emptyCat, note: '' };
    return;
  }
  const first = entries[0].cell;
  const uniformTitle = entries.every((e) => e.cell.title === first.title);
  const uniformCat = entries.every((e) => e.cell.cat === first.cat);
  draft = {
    title: uniformTitle ? first.title : '',
    cat: first.cat,
    note: first.note ?? '',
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

interface ConfirmOptions {
  eyebrow: string;
  title: string;
  text: string;
  confirmLabel: string;
  onConfirm: () => void | Promise<void>;
}

function openConfirm(options: ConfirmOptions): void {
  confirmEyebrow.textContent = options.eyebrow;
  confirmTitle.textContent = options.title;
  confirmText.textContent = options.text;
  confirmClearBtn.textContent = options.confirmLabel;
  confirmHandler = options.onConfirm;
  openDialog(confirmDialog);
}

/* ------------------------------------------------------------------ */
/* Menü                                                               */
/* ------------------------------------------------------------------ */

function openMenu(): void {
  closeAccountPopover();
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
/* Google girişi & bulut                                               */
/* ------------------------------------------------------------------ */

function friendlyCloudError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return t('auth.err.popupClosed');
    case 'auth/popup-blocked':
      return t('auth.err.popupBlocked');
    case 'auth/network-request-failed':
    case 'unavailable':
      return t('auth.err.network');
    case 'auth/unauthorized-domain':
      return t('auth.err.unauthorized');
    case 'permission-denied':
      return t('auth.err.permission');
    case 'auth/gis-error':
      return t('auth.err.gis');
    case 'auth/no-google-account':
      return t('auth.err.noAccount');
    case 'auth/android-config-error':
      return t('auth.err.androidConfig');
    default: {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('yapılandırması eksik')) return t('auth.err.config');
      return t('auth.err.generic');
    }
  }
}

function initialOf(user: CloudUser): string {
  const raw = (user.name || user.email || 'G').trim();
  const initial = Array.from(raw)[0] ?? 'G';
  return initial.toLocaleUpperCase(getLocale());
}

function paintAvatar(container: HTMLElement, user: CloudUser): void {
  container.replaceChildren();
  const fallback = document.createElement('span');
  fallback.className = 'avatar-fallback';
  fallback.textContent = initialOf(user);
  container.append(fallback);
  if (!user.photo) return;

  const img = document.createElement('img');
  img.alt = '';
  img.referrerPolicy = 'no-referrer';
  img.hidden = true;
  img.addEventListener('load', () => {
    if (authUser?.uid === user.uid) {
      img.hidden = false;
      fallback.hidden = true;
    }
  });
  img.addEventListener('error', () => {
    img.remove();
    fallback.hidden = false;
  });
  img.src = user.photo;
  container.append(img);
}

function renderAuthControls(): void {
  signInBtn.disabled = authBusy;
  signInBtnText.textContent = authBusy ? t('auth.busy') : t('auth.continueGoogle');
  accountBtn.setAttribute('aria-busy', String(authBusy));
}

function renderAuthUI(): void {
  const user = authUser;
  accountBtn.classList.toggle('is-guest', !user);
  accountBtn.classList.toggle('is-user', Boolean(user));
  accountGuest.hidden = Boolean(user);
  accountUser.hidden = !user;

  if (user) {
    paintAvatar(accountBtnIcon, user);
    const firstName = user.name.trim().split(/\s+/)[0] || t('profile.defaultName');
    accountBtnLabel.textContent = firstName;
    accountBtn.setAttribute('aria-label', t('auth.accountAria', { name: user.name, email: user.email }));
    accountName.textContent = user.name;
    accountEmail.textContent = user.email || '—';
    paintAvatar(accountAvatarWrap, user);
    renderCloudStatusUI();
  } else {
    accountBtnIcon.replaceChildren();
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', '#i-google');
    svg.append(use);
    accountBtnIcon.append(svg);
    accountBtnLabel.textContent = t('auth.login');
    accountBtn.setAttribute('aria-label', t('auth.accountAriaGuest'));
    accountCloud.classList.remove('is-syncing', 'is-error', 'is-synced');
    accountCloudText.textContent = '';
  }
  renderAuthControls();
}

function renderCloudStatusUI(): void {
  if (!authUser) return;
  accountCloud.classList.toggle('is-syncing', cloudState === 'syncing');
  accountCloud.classList.toggle('is-error', cloudState === 'error');
  accountCloud.classList.toggle('is-synced', cloudState === 'synced');

  const count = Object.keys(store.weeks).length;
  let text: string;
  if (cloudState === 'error') text = t('cloud.error');
  else if (cloudState === 'synced') text = count === 0 ? t('cloud.synced') : t(count === 1 ? 'cloud.syncedOne' : 'cloud.syncedWeeks', { count });
  else if (cloudReadyUid !== activeUid) text = t('cloud.loading');
  else text = t('cloud.saving');
  accountCloudText.textContent = text;

  const busy = cloudState === 'syncing';
  syncNowBtn.disabled = busy;
  syncNowBtn.setAttribute('aria-busy', String(busy));
  syncNowLabel.textContent = busy ? t('auth.syncing') : t('auth.syncNow');
}

function setCloudState(state: CloudState, errorText = ''): void {
  cloudState = state;
  cloudErrorText = errorText;
  renderCloudStatusUI();
  updateSaveState();
  updateMenuMeta();
}

function openAccountPopover(): void {
  closeMenu();
  accountPop.hidden = false;
  accountBtn.setAttribute('aria-expanded', 'true');
  renderAuthUI();
  if (cloudModule) void cloudModule.preloadGoogleIdentity();
}

function closeAccountPopover(returnFocus = false): void {
  if (accountPop.hidden) return;
  accountPop.hidden = true;
  accountBtn.setAttribute('aria-expanded', 'false');
  if (returnFocus) accountBtn.focus();
}

function ensureCloudModule(): Promise<CloudModule> {
  if (cloudModule) return Promise.resolve(cloudModule);
  if (!cloudInitPromise) {
    cloudInitPromise = import('./cloud')
      .then(async (mod) => {
        cloudModule = mod;
        await mod.initAuth(handleCloudUser);
      })
      .catch((error: unknown) => {
        cloudInitPromise = null;
        throw error;
      });
  }
  return cloudInitPromise.then(() => cloudModule as CloudModule);
}

function scheduleCloudInit(): void {
  const start = (): void => {
    void ensureCloudModule()
      .then((mod) => mod.preloadGoogleIdentity())
      .catch(() => {
        /* Çevrimdışıysa site yerel modda çalışmaya devam eder. */
      });
  };
  const idleWindow = window as Window & {
    requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
  };
  if (typeof idleWindow.requestIdleCallback === 'function') idleWindow.requestIdleCallback(start, { timeout: 1200 });
  else window.setTimeout(start, 350);
}

function clearCloudTimers(): void {
  window.clearTimeout(cloudFlushTimer);
  window.clearTimeout(cloudRetryTimer);
  cloudFlushTimer = undefined;
  cloudRetryTimer = undefined;
}

function handleCloudUser(user: CloudUser | null): void {
  authResolved = true;
  if (!user) {
    const hadUid = Boolean(activeUid);
    authUser = null;
    cacheAccount(null);
    // Oturum dışarıdan kapandıysa (ör. jeton iptali) bulut işlerini durdur, yerel veriyi koru.
    stopSharedSubscription();
    activeShareId = null;
    sharedWriteError = '';
    if (hadUid) {
      clearCloudTimers();
      activeUid = null;
      cloudReadyUid = null;
      cloudState = 'local';
      cloudErrorText = '';
      dirtyWeeks.clear();
      pendingDeletes.clear();
    }
    renderAuthUI();
    updateSharedCountBadge();
    if (IS_SHARED_PAGE) {
      resetSharedBoardSelection(false);
      renderSharedHub();
      applySharedLayout();
      maybeShowInviteDialog();
    } else {
      updateSaveState();
      updateMenuMeta();
      if (hadUid) {
        renderWeekHeader();
        refreshBoardAndEditor();
      }
    }
    return;
  }

  cacheAccount(user);
  const resolvedUser = applyLocalProfile(user);
  const sameUser = activeUid === resolvedUser.uid && authUser !== null;
  authUser = resolvedUser;
  renderAuthUI();
  if (sameUser) return;

  clearCloudTimers();
  activeUid = resolvedUser.uid;
  cloudReadyUid = null;
  cloudState = 'syncing';
  cloudErrorText = '';
  dirtyWeeks.clear();
  pendingDeletes.clear();
  renderAuthUI();
  updateSaveState();
  updateMenuMeta();
  if (IS_SHARED_PAGE) {
    startSharedSubscription(resolvedUser.uid);
    renderSharedHub();
    void consumePendingShare();
  }
  const manualSync = pendingSyncToast;
  pendingSyncToast = false;
  void runFullCloudSync({ manual: manualSync });
}

function scheduleCloudFlush(delay = 650): void {
  window.clearTimeout(cloudFlushTimer);
  cloudFlushTimer = window.setTimeout(() => {
    cloudFlushTimer = undefined;
    void flushScheduled();
  }, delay);
}

function scheduleCloudRetry(): void {
  window.clearTimeout(cloudRetryTimer);
  cloudRetryTimer = window.setTimeout(() => {
    cloudRetryTimer = undefined;
    if (!activeUid || !cloudModule) return;
    if (cloudReadyUid !== activeUid) {
      void runFullCloudSync();
    } else if (dirtyWeeks.size > 0 || pendingDeletes.size > 0) {
      setCloudState('syncing');
      void flushScheduled();
    } else {
      void runFullCloudSync();
    }
  }, 8000);
}

function markCloudWork(dirty: string[], deleted: string[]): void {
  if (!activeUid) return;
  for (const key of dirty) {
    pendingDeletes.delete(key);
    dirtyWeeks.add(key);
  }
  for (const key of deleted) {
    dirtyWeeks.delete(key);
    pendingDeletes.add(key);
  }
  cloudErrorText = '';
  if (cloudState !== 'syncing') setCloudState('syncing');
  if (cloudReadyUid === activeUid && !fullSyncPromise) scheduleCloudFlush(650);
}

/** Bekleyen silme ve kaydetme işlerini hemen buluta gönderir. */
async function flushCloudNow(): Promise<boolean> {
  if (cloudFlushPromise) await cloudFlushPromise;
  const mod = cloudModule;
  const uid = activeUid;
  if (!mod || !uid) return true;

  let failed = false;
  const run = (async () => {
    const deletes = [...pendingDeletes];
    for (const key of deletes) {
      if (activeUid !== uid) return;
      if (store.weeks[key]) {
        // Silme beklerken aynı hafta yeniden oluşturulmuşsa silmek yerine kaydet.
        pendingDeletes.delete(key);
        dirtyWeeks.add(key);
        continue;
      }
      try {
        await mod.removeCloudWeek(uid, key);
        pendingDeletes.delete(key);
      } catch (error) {
        failed = true;
        cloudErrorText = friendlyCloudError(error);
      }
    }

    const dirtyKeys = [...dirtyWeeks].filter((key) => !pendingDeletes.has(key));
    let stampsChanged = false;
    for (const key of dirtyKeys) {
      if (activeUid !== uid) return;
      const week = store.weeks[key];
      if (!week) {
        dirtyWeeks.delete(key);
        continue;
      }
      if (pendingDeletes.has(key)) continue;
      const stampIso = week.updatedAt ?? new Date().toISOString();
      if (!week.updatedAt) {
        week.updatedAt = stampIso;
        stampsChanged = true;
      }
      const payload: CloudWeekPayload = {
        cells: week.cells,
        updatedAt: Date.parse(stampIso) || Date.now(),
      };
      try {
        await mod.pushCloudWeek(uid, key, payload);
        if ((store.weeks[key]?.updatedAt ?? stampIso) === stampIso) dirtyWeeks.delete(key);
      } catch (error) {
        failed = true;
        dirtyWeeks.add(key);
        cloudErrorText = friendlyCloudError(error);
      }
    }

    if (stampsChanged) writeStoreToLocal();
  })();

  cloudFlushPromise = run
    .catch(() => {
      failed = true;
      cloudErrorText = t('auth.err.generic');
    })
    .then(() => !failed);
  const ok = await cloudFlushPromise;
  cloudFlushPromise = null;
  return ok;
}

async function flushScheduled(): Promise<void> {
  if (!activeUid || cloudReadyUid !== activeUid || fullSyncPromise) return;
  if (dirtyWeeks.size === 0 && pendingDeletes.size === 0) {
    if (cloudState === 'syncing') setCloudState('synced');
    return;
  }
  const ok = await flushCloudNow();
  if (!activeUid || cloudReadyUid !== activeUid) return;
  if (!ok) {
    setCloudState('error', cloudErrorText || t('auth.err.network'));
    scheduleCloudRetry();
    return;
  }
  if (dirtyWeeks.size > 0 || pendingDeletes.size > 0) {
    setCloudState('syncing');
    scheduleCloudFlush(90);
    return;
  }
  lastCloudSyncAt = Date.now();
  setCloudState('synced');
}

function cleanRemoteWeeks(remote: Record<string, CloudRawWeek>): Record<string, { cells: Record<string, Cell>; updatedAt: number }> {
  const cleaned: Record<string, { cells: Record<string, Cell>; updatedAt: number }> = {};
  for (const [key, rawWeek] of Object.entries(remote)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) continue;
    const date = parseKey(key);
    if (Number.isNaN(date.getTime()) || ymd(date) !== key) continue;
    const cells = sanitizeCells(rawWeek.cells);
    if (Object.keys(cells).length === 0) continue;
    cleaned[key] = { cells, updatedAt: rawWeek.updatedAt || 0 };
  }
  return cleaned;
}

/** Bulutla çift yönlü eşitleme: yeni olan kazanır, yalnızca yerelde olan yüklenir. */
function runFullCloudSync(options: { manual?: boolean } = {}): Promise<void> {
  if (fullSyncPromise) return fullSyncPromise;
  if (!cloudModule || !activeUid) return Promise.resolve();
  const mod = cloudModule;
  const uid = activeUid;

  fullSyncPromise = (async () => {
    setCloudState('syncing');

    if (dirtyWeeks.size > 0 || pendingDeletes.size > 0) {
      const ok = await flushCloudNow();
      if (!ok) {
        if (activeUid === uid) {
          setCloudState('error', cloudErrorText || t('auth.err.network'));
          scheduleCloudRetry();
        }
        return;
      }
    }

    let remoteRaw: Record<string, CloudRawWeek>;
    try {
      remoteRaw = await mod.fetchCloudWeeks(uid);
    } catch (error) {
      if (activeUid === uid) {
        setCloudState('error', friendlyCloudError(error));
        scheduleCloudRetry();
      }
      return;
    }
    if (activeUid !== uid) return;

    const remote = cleanRemoteWeeks(remoteRaw);
    const nowIso = new Date().toISOString();
    const uploadKeys = new Set<string>();
    let changedLocal = false;

    const allKeys = new Set([...Object.keys(store.weeks), ...Object.keys(remote)]);
    for (const key of allKeys) {
      if (pendingDeletes.has(key)) continue;
      const local = store.weeks[key];
      const remoteWeek = remote[key];
      const localTime = local?.updatedAt ? Date.parse(local.updatedAt) || 0 : 0;

      if (local && !remoteWeek) {
        uploadKeys.add(key);
      } else if (!local && remoteWeek) {
        store.weeks[key] = {
          cells: remoteWeek.cells,
          updatedAt: remoteWeek.updatedAt ? new Date(remoteWeek.updatedAt).toISOString() : nowIso,
        };
        changedLocal = true;
      } else if (local && remoteWeek) {
        if (localTime > remoteWeek.updatedAt) {
          uploadKeys.add(key);
        } else if (remoteWeek.updatedAt > localTime) {
          store.weeks[key] = {
            cells: remoteWeek.cells,
            updatedAt: new Date(remoteWeek.updatedAt || Date.now()).toISOString(),
          };
          changedLocal = true;
        }
      }
    }

    if (changedLocal) {
      selection = null;
      drag = null;
      lastTap = null;
      cancelPreview();
      writeStoreToLocal(new Date());
      renderWeekHeader();
      refreshBoardAndEditor();
      updateMenuMeta();
    }

    // İlk çekme ve birleştirme tamamlandı; bundan sonraki işler kuyruk üzerinden yürür.
    cloudReadyUid = uid;

    const toUpload = new Set<string>([...uploadKeys, ...dirtyWeeks]);
    for (const key of pendingDeletes) toUpload.delete(key);

    let failed = false;
    for (const key of toUpload) {
      if (activeUid !== uid) return;
      if (pendingDeletes.has(key)) continue;
      const week = store.weeks[key];
      if (!week) {
        dirtyWeeks.delete(key);
        continue;
      }
      if (!week.updatedAt) week.updatedAt = new Date().toISOString();
      const stampIso = week.updatedAt;
      const payload: CloudWeekPayload = { cells: week.cells, updatedAt: Date.parse(stampIso) || Date.now() };
      try {
        await mod.pushCloudWeek(uid, key, payload);
        if ((store.weeks[key]?.updatedAt ?? stampIso) === stampIso) dirtyWeeks.delete(key);
      } catch (error) {
        failed = true;
        dirtyWeeks.add(key);
        cloudErrorText = friendlyCloudError(error);
      }
    }

    if (activeUid !== uid) return;
    writeStoreToLocal();

    if (failed) {
      setCloudState('error', cloudErrorText || t('auth.err.network'));
      scheduleCloudRetry();
      return;
    }
    if (dirtyWeeks.size > 0 || pendingDeletes.size > 0) {
      setCloudState('syncing');
      scheduleCloudFlush(90);
      return;
    }

    lastCloudSyncAt = Date.now();
    cloudReadyUid = uid;
    setCloudState('synced');

    const total = Object.keys(store.weeks).length;
    if (options.manual) {
      toast(total === 0 ? t('toast.syncDone') : t(total === 1 ? 'toast.syncDoneOne' : 'toast.syncDoneWeeks', { count: total }));
    } else if (explicitSignIn) {
      explicitSignIn = false;
      toast(total === 0 ? t('toast.signedIn') : t(total === 1 ? 'toast.signedInOne' : 'toast.signedInWeeks', { count: total }));
    }
  })()
    .catch((error: unknown) => {
      if (activeUid === uid) {
        setCloudState('error', friendlyCloudError(error));
        scheduleCloudRetry();
      }
    })
    .finally(() => {
      fullSyncPromise = null;
    });

  return fullSyncPromise;
}

async function startGoogleSignIn(): Promise<void> {
  if (authBusy) return;
  authBusy = true;
  explicitSignIn = true;
  renderAuthControls();
  try {
    const mod = await ensureCloudModule();
    await mod.preloadGoogleIdentity();
    await mod.signInWithGoogle();
  } catch (error) {
    explicitSignIn = false;
    toast(friendlyCloudError(error));
  } finally {
    authBusy = false;
    renderAuthControls();
  }
}

function openSignOutConfirm(): void {
  if (!authUser) return;
  closeAccountPopover();
  const name = authUser.email || authUser.name;
  openConfirm({
    eyebrow: t('signout.eyebrow'),
    title: t('signout.title'),
    text: t('signout.text', { name }),
    confirmLabel: t('signout.confirm'),
    onConfirm: () => performSignOut(),
  });
}

async function performSignOut(): Promise<void> {
  const mod = cloudModule;
  const uid = activeUid;
  if (!mod || !uid) return;

  setCloudState('syncing');
  const flushed = dirtyWeeks.size > 0 || pendingDeletes.size > 0 ? await flushCloudNow() : true;
  if (!flushed || dirtyWeeks.size > 0 || pendingDeletes.size > 0) {
    setCloudState('error', cloudErrorText || t('signout.pendingFailed'));
    scheduleCloudRetry();
    toast(t('signout.pendingFailed'));
    return;
  }

  try {
    await mod.signOutCloud();
  } catch (error) {
    setCloudState('error', friendlyCloudError(error));
    toast(t('signout.failed'));
    return;
  }

  clearCloudTimers();
  stopSharedSubscription();
  activeShareId = null;
  sharedWriteError = '';
  pendingShareId = null;
  inviteDialogShown = false;
  inviteSigningIn = false;
  clearShareParamFromUrl();
  if (inviteDialog.open) closeDialog(inviteDialog);
  activeUid = null;
  cloudReadyUid = null;
  authUser = null;
  cacheAccount(null);
  cloudState = 'local';
  cloudErrorText = '';
  dirtyWeeks.clear();
  pendingDeletes.clear();
  cancelPreview();
  selection = null;
  drag = null;
  lastTap = null;
  endMenuOpen = false;
  endMenu.hidden = true;
  endTrigger.setAttribute('aria-expanded', 'false');
  closeAccountPopover();

  store = { version: 1, weeks: {} };
  weekKey = currentWeekKey();
  focusDay = (new Date().getDay() + 6) % 7;
  focusCell = { day: focusDay, slot: 0 };
  draft = { title: '', cat: lastCategory, note: '' };
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* depolama kapalıysa yoksay */
  }
  lastSavedAt = null;
  storageBroken = false;

  renderAuthUI();
  updateSharedCountBadge();
  renderWeekHeader();
  refreshBoardAndEditor();
  updateSaveState();
  updateMenuMeta();
  if (IS_SHARED_PAGE) {
    renderSharedHub();
    applySharedLayout();
  }
  toast(t('signout.done'));
}

/* ------------------------------------------------------------------ */
/* Render: hafta başlığı                                               */
/* ------------------------------------------------------------------ */

const currentWeekKey = (): string => todayKey();

function renderWeekHeader(): void {
  const room = activeSharedRoom();
  const monday = boardMonday();
  const nowKey = currentWeekKey();
  const isOwner = Boolean(room && room.ownerUid === activeUid);
  const editingTitle = Boolean(room && isOwner && renamingShareId === room.id);

  if (editingTitle && room) {
    if (document.activeElement !== boardTitle) boardTitle.textContent = renameDraft;
    boardTitle.contentEditable = 'true';
    boardTitle.spellcheck = false;
    boardTitle.classList.add('is-editing');
    boardTitle.setAttribute('role', 'textbox');
    boardTitle.setAttribute('aria-label', t('share.rename.inputAria'));
    boardTitle.setAttribute('aria-multiline', 'false');
  } else {
    boardTitle.removeAttribute('contenteditable');
    boardTitle.removeAttribute('spellcheck');
    boardTitle.removeAttribute('role');
    boardTitle.removeAttribute('aria-label');
    boardTitle.removeAttribute('aria-multiline');
    boardTitle.classList.remove('is-editing');
    if (room) boardTitle.textContent = shareDisplayTitle(room);
    else if (monday) boardTitle.textContent = weekLabel(isoWeekNumber(monday));
  }
  boardTitle.classList.toggle('is-editable', Boolean(room && isOwner && !editingTitle));

  if (room) {
    weekRange.textContent = monday ? formatWeekRange(monday) : t('share.blankSub');
    if (!monday) {
      weekStatus.textContent = t('status.blank');
      todayBtn.disabled = true;
    } else {
      const key = ymd(monday);
      if (key === nowKey) weekStatus.textContent = t('status.current');
      else if (key < nowKey) weekStatus.textContent = t('status.past');
      else weekStatus.textContent = t('status.future');
      todayBtn.disabled = key === nowKey;
    }
  } else if (monday) {
    weekRange.textContent = formatWeekRange(monday);
    if (weekKey === nowKey) weekStatus.textContent = t('status.current');
    else if (weekKey < nowKey) weekStatus.textContent = t('status.past');
    else weekStatus.textContent = t('status.future');
    todayBtn.disabled = weekKey === nowKey;
  }

  renderWeekTitleEdit(room);

  // Görünüm düğmeleri
  viewWeekBtn.setAttribute('aria-pressed', String(view === 'week'));
  viewDayBtn.setAttribute('aria-pressed', String(view === 'day'));
  viewWeekBtn.classList.toggle('is-active', view === 'week');
  viewDayBtn.classList.toggle('is-active', view === 'day');
}

/** Paylaşılan haftanın adı tahta başlığında yazar; sahibi buradan yeniden adlandırabilir. */
function renderWeekTitleEdit(room: SharedRoom | null): void {
  if (!room || room.ownerUid !== activeUid) {
    boardTitleEdit.hidden = true;
    boardTitleEdit.innerHTML = '';
    return;
  }
  boardTitleEdit.hidden = false;
  if (renamingShareId === room.id) {
    boardTitleEdit.innerHTML = `<span class="week-title-hint">${escapeHtml(t('share.rename.hint'))}</span>`;
  } else {
    boardTitleEdit.innerHTML = `<button type="button" class="sd-icon-btn" data-shared-action="rename-share" aria-label="${escapeHtml(t('share.rename.button'))}" title="${escapeHtml(t('share.rename.button'))}"><svg aria-hidden="true"><use href="#i-pencil"></use></svg></button>`;
  }
}

/** Tek satırlık başlık alanında düz metin yapıştırır ve en fazla 60 karakter tutar. */
function insertPlainTitleText(el: HTMLElement, raw: string, maxLength: number): boolean {
  const sel = window.getSelection();
  const active = sel && sel.rangeCount > 0 && el.contains(sel.getRangeAt(0).commonAncestorContainer)
    ? sel.getRangeAt(0)
    : null;
  const total = (el.textContent ?? '').length;
  const selectedLen = active ? active.toString().length : 0;
  const allowed = Math.max(0, maxLength - (total - selectedLen));
  const text = raw.replace(/[\r\n]+/g, ' ').slice(0, allowed);
  if (!text) return false;
  if (active) {
    active.deleteContents();
    const node = document.createTextNode(text);
    active.insertNode(node);
    active.setStartAfter(node);
    active.collapse(true);
    sel?.removeAllRanges();
    sel?.addRange(active);
  } else {
    el.textContent = `${(el.textContent ?? '').slice(0, Math.max(0, maxLength - text.length))}${text}`;
  }
  return true;
}

function truncateInlineTitle(el: HTMLElement, maxLength: number): void {
  const raw = (el.textContent ?? '').replace(/[\r\n]+/g, ' ');
  if (raw.length <= maxLength) return;
  el.textContent = raw.slice(0, maxLength);
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}

function focusInlineTitle(el: HTMLElement, selectAll = true): void {
  el.focus({ preventScroll: true });
  const range = document.createRange();
  range.selectNodeContents(el);
  if (!selectAll) range.collapse(false);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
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

  kpiPlannedLabel.textContent = t(planned === 1 ? 'kpi.plannedOne' : 'kpi.planned');
  kpiDoneLabel.textContent = t(done === 1 ? 'kpi.doneOne' : 'kpi.done');

  if (planned === 0) kpiLabel.textContent = t('kpi.empty');
  else if (done === planned) kpiLabel.textContent = t('kpi.complete');
  else if (done === 0) kpiLabel.textContent = t(planned === 1 ? 'kpi.pendingOne' : 'kpi.pending', { n: planned });
  else kpiLabel.textContent = t(planned - done === 1 ? 'kpi.leftOne' : 'kpi.left', { n: planned - done });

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
  const monday = boardMonday();
  dayTabs.innerHTML = DAYS.map((day, i) => {
    const date = monday ? addDays(monday, i) : null;
    const stats = dayStats(data, i);
    const active = i === focusDay;
    const today = date ? isTodayDate(date) : false;
    const aria = date
      ? t('grid.dayTabAria.dated', { day: day.name, date: `${date.getDate()} ${MONTHS[date.getMonth()]}`, planned: stats.planned })
      : t('grid.dayTabAria.blank', { day: day.name, planned: stats.planned });
    return `<button type="button" role="tab" id="dayTab${i}" class="day-tab d${i}${active ? ' is-active' : ''}${today ? ' is-today' : ''}${date ? '' : ' is-blank'}" data-day-tab="${i}" aria-selected="${active}" aria-controls="grid" tabindex="${active ? 0 : -1}" aria-label="${escapeHtml(aria)}">
      <i class="day-tab-dot" aria-hidden="true"></i>
      <span class="day-tab-name">${day.short}</span>
      ${date ? `<b>${date.getDate()}</b>` : ''}
    </button>`;
  }).join('');
}

function renderBoard(): void {
  const data = currentCells();
  const monday = boardMonday();
  const isDay = view === 'day';
  const dayList = isDay ? [focusDay] : [0, 1, 2, 3, 4, 5, 6];

  grid.classList.toggle('is-week', !isDay);
  grid.classList.toggle('is-day', isDay);
  grid.style.setProperty('--cols', String(dayList.length));
  grid.setAttribute('aria-colcount', String(dayList.length + 1));
  grid.setAttribute('aria-rowcount', String(SLOT_COUNT + 1));
  grid.setAttribute('aria-label', t('grid.aria', { title: boardTitle.textContent ?? '' }));

  dayTabs.hidden = !isDay;
  if (isDay) renderDayTabs(data);

  // Odak hücresini görünür güne sabitle
  if (isDay && focusCell.day !== focusDay) focusCell = { day: focusDay, slot: 0 };

  const parts: string[] = [];

  // Başlık satırı
  parts.push('<div class="grid-row grid-head" role="row">');
  parts.push(`<div class="corner" role="columnheader"><span class="corner-main">${escapeHtml(t('grid.time'))}</span><span class="corner-sub">06–24</span></div>`);
  for (const d of dayList) {
    const day = DAYS[d];
    const date = monday ? addDays(monday, d) : null;
    const stats = dayStats(data, d);
    const pct = stats.planned ? Math.round((stats.done / stats.planned) * 100) : 0;
    const today = date ? isTodayDate(date) : false;
    const aria = date
      ? t('grid.dayHeadAria.dated', { day: day.name, date: `${date.getDate()} ${MONTHS[date.getMonth()]}`, planned: stats.planned, done: stats.done })
      : t('grid.dayHeadAria.blank', { day: day.name, planned: stats.planned, done: stats.done });
    parts.push(`<div class="day-head-wrap" role="columnheader">
      <button type="button" class="day-head d${d} day-fill${today ? ' is-today' : ''}${date ? '' : ' is-blank'}" data-day-head="${d}" title="${escapeHtml(t('grid.openDayTitle', { day: day.name }))}" aria-label="${escapeHtml(aria)}">
        ${today ? `<span class="today-chip">${escapeHtml(t('common.today'))}</span>` : ''}
        <span class="day-head-main">
          <span class="day-abbr">${day.short}</span>
          ${date ? `<span class="day-month">${MONTHS_SHORT[date.getMonth()]}</span>` : ''}
        </span>
        ${date ? `<span class="day-date">${date.getDate()}</span>` : ''}
        <span class="day-meta">
          <span class="day-count">${escapeHtml(t('grid.dayCount', { done: stats.done, planned: stats.planned }))}</span>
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
        if (cell.note && !samePrev) classes.push('has-note');
      }
      if (selected) {
        classes.push('is-selected');
        if (selectedStart) classes.push('sel-start');
        if (selectedEnd) classes.push('sel-end');
      }

      const isFocus = focusCell.day === d && focusCell.slot === slot;
      const date = monday ? addDays(monday, d) : null;
      const ariaParts = [
        date
          ? t('grid.cellAria.dated', { day: DAYS[d].name, date: `${date.getDate()} ${MONTHS[date.getMonth()]}`, start: hourLabel(hour), end: hourLabel(hour + 1) })
          : t('grid.cellAria.blank', { day: DAYS[d].name, start: hourLabel(hour), end: hourLabel(hour + 1) }),
      ];
      if (cell) {
        ariaParts.push(cell.title, CATEGORY_BY_ID[cell.cat].name, cell.done ? t('grid.cellState.done') : t('grid.cellState.todo'));
        if (cell.note) ariaParts.push(t('grid.cellNote', { note: notePlainText(cell.note) }));
      } else {
        ariaParts.push(t('grid.cellState.empty'));
      }
      const titleAttr = cell
        ? ` title="${escapeHtml(`${cell.title} — ${CATEGORY_BY_ID[cell.cat].name}${cell.done ? ` · ${t('grid.cellState.done')}` : ''}${cell.note ? ` · ${notePlainText(cell.note)}` : ''}`)}"`
        : '';

      // Blok başlığı, onay ve not simgesi yalnızca bloğun ilk saatinde görünür; diğer saatler renkli dolguyu sürdürür.
      const showTitle = !samePrev;
      const inner = cell
        ? `${showTitle ? `<span class="cell-title">${escapeHtml(cell.title)}</span>` : ''}${cell.done && !samePrev ? '<span class="cell-check" aria-hidden="true"><svg><use href="#i-check"></use></svg></span>' : ''}${cell.note && !samePrev ? '<span class="cell-note" aria-hidden="true"><svg><use href="#i-note"></use></svg></span>' : ''}`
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
  const monday = boardMonday();
  dayCards.innerHTML = DAYS.map((day, d) => {
    const date = monday ? addDays(monday, d) : null;
    const stats = dayStats(data, d);
    const pct = stats.planned ? Math.round((stats.done / stats.planned) * 100) : 0;
    const today = date ? isTodayDate(date) : false;
    const catHtml = stats.cats.length
      ? stats.cats.map(({ cat, count }) => `<span class="dc-cat cat-${cat}" title="${escapeHtml(t('daycard.catTitle', { cat: CATEGORY_BY_ID[cat].name, count }))}"><i aria-hidden="true"></i>${escapeHtml(CATEGORY_BY_ID[cat].name)} ${count}</span>`).join('')
      : `<span class="dc-empty">${escapeHtml(t('daycard.emptyCats'))}</span>`;
    const status = stats.planned === 0
      ? t('daycard.empty')
      : stats.done === stats.planned
        ? t('daycard.complete', { pct })
        : t('daycard.progress', { done: stats.done, pct });
    const aria = date
      ? t('daycard.aria.dated', { day: day.name, date: `${date.getDate()} ${MONTHS[date.getMonth()]}`, planned: stats.planned, done: stats.done })
      : t('daycard.aria.blank', { day: day.name, planned: stats.planned, done: stats.done });

    return `<button type="button" class="day-card d${d} day-fill${today ? ' is-today' : ''}${stats.planned > 0 && stats.done === stats.planned ? ' is-complete' : ''}${date ? '' : ' is-blank'}" data-day-card="${d}" aria-label="${escapeHtml(aria)}">
      <span class="dc-top">
        <span class="dc-day">${day.short}</span>
        ${date ? `<span class="dc-date">${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}</span>` : ''}
        ${today ? `<span class="dc-today">${escapeHtml(t('common.today'))}</span>` : ''}
      </span>
      <span class="dc-hours">${stats.planned}<small>${escapeHtml(t(stats.planned === 1 ? 'kpi.hoursSmallOne' : 'kpi.hoursSmall'))}</small></span>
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

function renderEditor(options: { live?: boolean } = {}): void {
  if (endMenuOpen && !options.live) closeEndMenu(false);

  if (!selection) {
    editorLayer.hidden = true;
    document.body.classList.remove('has-editor');
    return;
  }

  editorLayer.hidden = false;
  document.body.classList.add('has-editor');
  syncAppViewport();

  const meta = selectionMeta(selection);
  const startHour = FIRST_HOUR + selection.start;
  const endHour = FIRST_HOUR + selection.end + 1;
  const dayName = DAYS[selection.day].name;

  editorSwatch.dataset.day = String(selection.day);
  editorEyebrow.textContent = meta.anyFilled ? t('editor.edit') : t('editor.new');
  editorTitle.textContent = meta.count > 1
    ? t('editor.titleCount', { day: dayName, start: hourLabel(startHour), end: hourLabel(endHour), count: meta.count })
    : `${dayName} · ${hourLabel(startHour)}–${hourLabel(endHour)}`;
  endTriggerText.textContent = hourLabel(endHour);

  // Canlı güncellemede kullanıcı yazarken imleç konumu ve açık bitiş menüsü korunur.
  const inputWasFocused = document.activeElement === activityInput;
  const caretStart = activityInput.selectionStart;
  const caretEnd = activityInput.selectionEnd;
  activityInput.value = draft.title;
  if (options.live && inputWasFocused && caretStart !== null && caretEnd !== null) {
    try {
      activityInput.setSelectionRange(caretStart, caretEnd);
    } catch {
      /* bazı tarayıcılarda input odaklı değilken hata verebilir */
    }
  }

  renderNotePreview();

  updateCharCount();
  editorSubmit.disabled = draft.title.trim().length === 0;
  editorSubmit.textContent = meta.anyFilled ? t('editor.update') : t('editor.submit');

  paintCategories();

  // Alt satır: yeni kayıtta öneriler, mevcut kayıtta işlemler
  suggestions.hidden = meta.anyFilled;
  editorExtra.hidden = !meta.anyFilled;
  toggleDoneBtn.hidden = !meta.allFilled;
  deleteBtn.hidden = !meta.anyFilled;
  toggleDoneBtn.classList.toggle('is-on', meta.allDone);
  toggleDoneBtn.setAttribute('aria-pressed', String(meta.allDone));
  toggleDoneLabel.textContent = meta.allDone ? t('editor.unmarkDone') : t('editor.markDone');
  editorLayer.classList.toggle('has-existing', meta.anyFilled);
}

/* ---------- Not önizlemesi & zengin metin not penceresi ---------- */

type NoteDialogMode = 'view' | 'edit';
type NoteFormat = 'bold' | 'italic' | 'underline' | 'strike';

const NOTE_FORMATS: NoteFormat[] = ['bold', 'italic', 'underline', 'strike'];
const NOTE_FORMAT_TAG: Record<NoteFormat, string> = { bold: 'B', italic: 'I', underline: 'U', strike: 'S' };
const NOTE_TAG_TO_FORMAT: Record<string, NoteFormat> = {
  B: 'bold', STRONG: 'bold', I: 'italic', EM: 'italic', U: 'underline', S: 'strike', STRIKE: 'strike',
};
const NOTE_WORD_RE = /[\p{L}\p{N}_'’-]/u;
const ZERO_WIDTH = '\u200b';

let noteDialogMode: NoteDialogMode = 'edit';
let noteSavedRange: Range | null = null;

interface NoteHistorySnapshot {
  html: string;
  start: number;
  end: number;
}
let noteHistory: NoteHistorySnapshot[] = [];
let noteHistoryIndex = -1;

/** Kaydedilmiş notu düzenleyicide tutarlı, anlamsal etiketlere (b/i/u/s) dönüştürür. */
function normalizeNoteContent(html: string): string {
  const template = document.createElement('template');
  template.innerHTML = sanitizeRichNote(html);
  const root = template.content;

  for (const el of [...root.querySelectorAll<HTMLElement>('span,font')]) {
    const style = el.style;
    const formats: NoteFormat[] = [];
    const weight = style.fontWeight;
    if (weight === 'bold' || Number(weight) >= 600) formats.push('bold');
    if (style.fontStyle === 'italic') formats.push('italic');
    const deco = `${style.textDecorationLine ?? ''} ${style.textDecoration ?? ''}`;
    if (/underline/.test(deco)) formats.push('underline');
    if (/line-through/.test(deco)) formats.push('strike');
    const color = style.color;
    const bg = style.backgroundColor;
    if (!formats.length && !color && !bg) {
      const parent = el.parentNode;
      if (!parent) continue;
      while (el.firstChild) parent.insertBefore(el.firstChild, el);
      parent.removeChild(el);
      continue;
    }
    const frag = document.createDocumentFragment();
    while (el.firstChild) frag.append(el.firstChild);
    let node: Node = frag;
    if (color || bg) {
      const span = document.createElement('span');
      if (color) span.style.color = color;
      if (bg) span.style.backgroundColor = bg;
      span.append(node);
      node = span;
    }
    for (const fmt of formats) {
      const tag = document.createElement(NOTE_FORMAT_TAG[fmt]);
      tag.append(node);
      node = tag;
    }
    el.replaceWith(node);
  }

  for (const [selector, tag] of [['strong', 'B'], ['em', 'I'], ['strike', 'S']] as const) {
    for (const el of [...root.querySelectorAll(selector)]) {
      const repl = document.createElement(tag);
      while (el.firstChild) repl.append(el.firstChild);
      el.replaceWith(repl);
    }
  }

  for (const el of [...root.querySelectorAll('b,i,u,s,span')].reverse()) {
    if ((el.textContent ?? '').replace(new RegExp(ZERO_WIDTH, 'g'), '').length === 0 && !el.querySelector('br')) el.remove();
  }

  const host = document.createElement('div');
  host.append(root);
  return host.innerHTML;
}

function noteTextLength(): number {
  return (noteEditor.textContent ?? '').length;
}

function notePointOffset(container: Node, offset: number): number {
  const pre = document.createRange();
  pre.selectNodeContents(noteEditor);
  pre.setEnd(container, offset);
  return pre.toString().length;
}

function rangeToNoteOffsets(range: Range): { start: number; end: number } | null {
  const sc = range.startContainer;
  const ec = range.endContainer;
  if (sc !== noteEditor && !noteEditor.contains(sc)) return null;
  if (ec !== noteEditor && !noteEditor.contains(ec)) return null;
  const start = notePointOffset(sc, range.startOffset);
  const end = notePointOffset(ec, range.endOffset);
  return end >= start ? { start, end } : { start: end, end: start };
}

function noteOffsetsToRange(start: number, end: number): Range {
  const range = document.createRange();
  const total = noteTextLength();
  const s = Math.max(0, Math.min(start, total));
  const e = Math.max(s, Math.min(end, total));
  const texts: Text[] = [];
  const walker = document.createTreeWalker(noteEditor, NodeFilter.SHOW_TEXT);
  let n: Node | null;
  while ((n = walker.nextNode())) texts.push(n as Text);
  if (!texts.length) {
    range.selectNodeContents(noteEditor);
    range.collapse(false);
    return range;
  }
  let pos = 0;
  let startNode: Text | null = null;
  let endNode: Text | null = null;
  let startOff = 0;
  let endOff = 0;
  for (const text of texts) {
    const len = text.data.length;
    if (!startNode && s < pos + len) {
      startNode = text;
      startOff = s - pos;
    }
    if (!endNode && e <= pos + len) {
      endNode = text;
      endOff = e - pos;
    }
    pos += len;
  }
  const last = texts[texts.length - 1];
  if (!startNode) {
    startNode = last;
    startOff = last.data.length;
  }
  if (s === e) {
    endNode = startNode;
    endOff = startOff;
  } else if (!endNode) {
    endNode = last;
    endOff = last.data.length;
  }
  range.setStart(startNode, Math.max(0, Math.min(startOff, startNode.data.length)));
  range.setEnd(endNode, Math.max(0, Math.min(endOff, endNode.data.length)));
  return range;
}

function setNoteSelectionOffsets(start: number, end: number): void {
  const range = noteOffsetsToRange(start, end);
  const sel = window.getSelection();
  if (sel) {
    sel.removeAllRanges();
    sel.addRange(range);
  }
  noteSavedRange = range.cloneRange();
}

function noteSelectionOffsets(): { start: number; end: number } {
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0) {
    const offs = rangeToNoteOffsets(sel.getRangeAt(0));
    if (offs) return offs;
  }
  const end = noteTextLength();
  return { start: end, end };
}

function saveNoteSelection(): void {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return;
  const range = sel.getRangeAt(0);
  const sc = range.startContainer;
  const ec = range.endContainer;
  if ((sc === noteEditor || noteEditor.contains(sc)) && (ec === noteEditor || noteEditor.contains(ec))) {
    noteSavedRange = range.cloneRange();
  }
}

function restoreNoteSelection(): void {
  noteEditor.focus({ preventScroll: true });
  const sel = window.getSelection();
  if (!sel) return;
  sel.removeAllRanges();
  if (noteSavedRange && (noteSavedRange.startContainer === noteEditor || noteEditor.contains(noteSavedRange.startContainer))) {
    try {
      sel.addRange(noteSavedRange);
      return;
    } catch {
      /* yoksay */
    }
  }
  const end = noteTextLength();
  sel.addRange(noteOffsetsToRange(end, end));
}

function currentNoteRange(): Range | null {
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0) {
    const range = sel.getRangeAt(0);
    const sc = range.startContainer;
    if (sc === noteEditor || noteEditor.contains(sc)) return range;
  }
  if (noteSavedRange && (noteSavedRange.startContainer === noteEditor || noteEditor.contains(noteSavedRange.startContainer))) {
    return noteSavedRange;
  }
  return null;
}

function noteElementHasFormat(el: HTMLElement, format: NoteFormat): boolean {
  const tagFmt = NOTE_TAG_TO_FORMAT[el.tagName];
  if (tagFmt === format) return true;
  if (el.tagName === 'SPAN') {
    const st = el.style;
    if (format === 'bold') return st.fontWeight === 'bold' || Number(st.fontWeight) >= 600;
    if (format === 'italic') return st.fontStyle === 'italic';
    const deco = `${st.textDecorationLine} ${st.textDecoration}`;
    if (format === 'underline') return /underline/.test(deco);
    if (format === 'strike') return /line-through/.test(deco);
  }
  return false;
}

function noteAncestorWithFormat(node: Node, format: NoteFormat): HTMLElement | null {
  let cur: Node | null = node;
  while (cur && cur !== noteEditor) {
    if (cur instanceof HTMLElement && noteElementHasFormat(cur, format)) return cur;
    cur = cur.parentNode;
  }
  return null;
}

function noteAncestorMatching(node: Node, tags: string[]): HTMLElement | null {
  let cur: Node | null = node;
  while (cur && cur !== noteEditor) {
    if (cur instanceof HTMLElement && tags.includes(cur.tagName)) return cur;
    cur = cur.parentNode;
  }
  return null;
}

/** Range sınırı bir öğe düğümüyse (ör. liste) içindeki ilk/son metin düğümüne iner. */
function noteBoundaryNode(container: Node, offset: number, preferPrevious = false): Node {
  let cur: Node | null = container;
  let off = offset;
  let guard = 0;
  while (cur && guard++ < 40) {
    if (cur.nodeType === Node.TEXT_NODE) return cur;
    if (!(cur instanceof HTMLElement)) break;
    const kids: NodeListOf<ChildNode> = cur.childNodes;
    if (!kids.length) return cur;
    let idx = Math.min(off, kids.length);
    if (preferPrevious) {
      if (idx > 0) idx -= 1;
    } else if (idx >= kids.length) {
      idx = kids.length - 1;
    }
    const child: ChildNode | undefined = kids[idx];
    if (!child) return cur;
    if (child.nodeType === Node.TEXT_NODE) return child;
    cur = child;
    off = 0;
  }
  return cur ?? container;
}

function noteLeafBlockAtNode(node: Node): HTMLElement | null {
  let cur: Node | null = node;
  while (cur && cur !== noteEditor) {
    if (cur instanceof HTMLElement && ['P', 'DIV', 'H1', 'H2', 'H3', 'LI'].includes(cur.tagName)) return cur;
    cur = cur.parentNode;
  }
  return null;
}

function noteSelectionAllFormatted(start: number, end: number, format: NoteFormat): boolean {
  if (end <= start) return false;
  const walker = document.createTreeWalker(noteEditor, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  let pos = 0;
  let checked = false;
  while ((node = walker.nextNode())) {
    const text = node as Text;
    const len = text.data.length;
    const nodeStart = pos;
    const nodeEnd = pos + len;
    pos = nodeEnd;
    if (nodeEnd <= start || nodeStart >= end) continue;
    const from = Math.max(start, nodeStart) - nodeStart;
    const to = Math.min(end, nodeEnd) - nodeStart;
    const slice = text.data.slice(from, to).replace(new RegExp(ZERO_WIDTH, 'g'), '');
    if (!slice) continue;
    checked = true;
    if (!noteAncestorWithFormat(text, format)) return false;
  }
  return checked;
}

function noteWordRangeAt(text: string, offset: number): { start: number; end: number } | null {
  const isWord = (ch: string): boolean => NOTE_WORD_RE.test(ch);
  let start = offset;
  let end = offset;
  while (start > 0 && isWord(text[start - 1] ?? '')) start--;
  while (end < text.length && isWord(text[end] ?? '')) end++;
  return end > start ? { start, end } : null;
}

/** İmlecin bulunduğu satır/blok içindeki kelimeyi döndürür; boş yeni satırda önceki satırın kelimesine uzanmaz. */
function noteWordRangeForCaret(range: Range, caretOffset: number): { start: number; end: number } | null {
  const anchor = noteBoundaryNode(range.startContainer, range.startOffset);
  const block = noteLeafBlockAtNode(anchor);
  if (block) {
    const blockStart = notePointOffset(block, 0);
    const blockText = block.textContent ?? '';
    const local = caretOffset - blockStart;
    if (local >= 0 && local <= blockText.length) {
      const word = noteWordRangeAt(blockText, local);
      return word ? { start: blockStart + word.start, end: blockStart + word.end } : null;
    }
  }
  if (anchor === noteEditor) return null;
  if (anchor instanceof Text && anchor.parentNode === noteEditor) {
    const base = notePointOffset(anchor, 0);
    const local = Math.min(range.startOffset, anchor.data.length);
    const word = noteWordRangeAt(anchor.data, local);
    return word ? { start: base + word.start, end: base + word.end } : null;
  }
  const text = noteEditor.textContent ?? '';
  return noteWordRangeAt(text, caretOffset);
}

function noteCaretRangeInBlock(block: HTMLElement, localOffset: number): Range {
  const range = document.createRange();
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  let n: Node | null;
  while ((n = walker.nextNode())) texts.push(n as Text);
  if (!texts.length) {
    const br = [...block.childNodes].find((c) => c instanceof HTMLElement && c.tagName === 'BR');
    if (br) {
      range.setStart(block, [...block.childNodes].indexOf(br));
      range.collapse(true);
      return range;
    }
    range.selectNodeContents(block);
    range.collapse(false);
    return range;
  }
  let pos = 0;
  let node = texts[texts.length - 1];
  let off = node.data.length;
  for (const text of texts) {
    const len = text.data.length;
    if (localOffset <= pos + len) {
      node = text;
      off = Math.max(0, localOffset - pos);
      break;
    }
    pos += len;
  }
  range.setStart(node, Math.min(off, node.data.length));
  range.collapse(true);
  return range;
}

function applyNoteSelectionRange(range: Range): void {
  const sel = window.getSelection();
  if (sel) {
    sel.removeAllRanges();
    sel.addRange(range);
  }
  noteSavedRange = range.cloneRange();
}

function setNoteCaretInBlock(block: HTMLElement, localOffset: number): void {
  applyNoteSelectionRange(noteCaretRangeInBlock(block, localOffset));
}

function unwrapNoteElement(el: HTMLElement): void {
  const parent = el.parentNode;
  if (!parent) return;
  while (el.firstChild) parent.insertBefore(el.firstChild, el);
  parent.removeChild(el);
}

const NOTE_INLINE_SELECTOR = 'b,strong,i,em,u,s,strike,span,font';

function noteSpanHasOnlyColors(span: HTMLElement): boolean {
  for (let i = 0; i < span.style.length; i++) {
    const prop = span.style.item(i);
    if (prop !== 'color' && prop !== 'background-color') return false;
  }
  return true;
}

function pruneEmptyNoteInline(container: Node): void {
  const list = container instanceof DocumentFragment
    ? container.querySelectorAll<HTMLElement>(NOTE_INLINE_SELECTOR)
    : (container as HTMLElement).querySelectorAll<HTMLElement>(NOTE_INLINE_SELECTOR);
  for (const el of [...list].reverse()) {
    if (!el.parentNode) continue;
    if (el.tagName === 'SPAN') {
      if (!noteSpanHasOnlyColors(el)) {
        const color = el.style.color;
        const bg = el.style.backgroundColor;
        el.removeAttribute('style');
        if (color) el.style.color = color;
        if (bg) el.style.backgroundColor = bg;
      }
      if (!el.getAttribute('style')) {
        unwrapNoteElement(el);
        continue;
      }
    } else if (el.tagName === 'B' || el.tagName === 'I' || el.tagName === 'U' || el.tagName === 'S' || el.tagName === 'STRIKE') {
      el.removeAttribute('style');
    }
    if ((el.textContent ?? '').length === 0 && !el.querySelector('br')) el.remove();
  }
}

/** Zero-width biçim işaretlerini, bulundukları metne gerçek harf eklenince temizler; imleç düğümünü korur. */
function cleanupNoteDomPreserveSelection(): void {
  const sel = window.getSelection();
  let live: Range | null = null;
  if (sel && sel.rangeCount > 0) {
    const r = sel.getRangeAt(0);
    if (r.startContainer === noteEditor || noteEditor.contains(r.startContainer)) live = r.cloneRange();
  }
  const origSC = live?.startContainer ?? null;
  const origSO = live?.startOffset ?? 0;
  const origEC = live?.endContainer ?? null;
  const origEO = live?.endOffset ?? 0;

  const walker = document.createTreeWalker(noteEditor, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  const updates: { text: Text; data: string; removed: number[] }[] = [];
  while ((node = walker.nextNode())) {
    const text = node as Text;
    if (!text.data.includes(ZERO_WIDTH)) continue;
    const real = text.data.replace(new RegExp(ZERO_WIDTH, 'g'), '');
    if (!real.length) continue;
    const removed: number[] = [];
    for (let i = 0; i < text.data.length; i++) {
      if (text.data[i] === ZERO_WIDTH) removed.push(i);
    }
    updates.push({ text, data: real, removed });
  }
  let mutated = false;
  if (updates.length) {
    mutated = true;
    let sc: Node | null = origSC;
    let so = origSO;
    let ec: Node | null = origEC;
    let eo = origEO;
    for (const u of updates) {
      if (sc === u.text) {
        let shift = 0;
        for (const pos of u.removed) if (pos < origSO) shift++;
        so = Math.max(0, origSO - shift);
      }
      if (ec === u.text) {
        let shift = 0;
        for (const pos of u.removed) if (pos < origEO) shift++;
        eo = Math.max(0, origEO - shift);
      }
      u.text.data = u.data;
    }
    if (live && sc && ec) {
      try {
        live.setStart(sc, Math.min(so, sc.textContent?.length ?? so));
        live.setEnd(ec, Math.min(eo, ec.textContent?.length ?? eo));
      } catch {
        live = null;
      }
    }
  }
  let needsPrune = false;
  for (const el of noteEditor.querySelectorAll<HTMLElement>(NOTE_INLINE_SELECTOR)) {
    if (el.tagName === 'SPAN' && !noteSpanHasOnlyColors(el)) { needsPrune = true; break; }
    if (el.tagName === 'SPAN' && !el.getAttribute('style')) { needsPrune = true; break; }
    if (el.tagName !== 'SPAN' && el.hasAttribute('style')) { needsPrune = true; break; }
    if ((el.textContent ?? '').length === 0 && !el.querySelector('br')) { needsPrune = true; break; }
  }
  if (needsPrune) {
    mutated = true;
    pruneEmptyNoteInline(noteEditor);
  }
  if (!mutated) return;
  if (live && sel && (live.startContainer === noteEditor || noteEditor.contains(live.startContainer))) {
    try {
      sel.removeAllRanges();
      sel.addRange(live);
      noteSavedRange = live.cloneRange();
    } catch {
      /* yoksay */
    }
  }
}

function stripAllNoteInline(container: Node): void {
  for (let pass = 0; pass < 6; pass++) {
    const els: HTMLElement[] = [];
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_ELEMENT);
    let n: Node | null;
    while ((n = walker.nextNode())) {
      const el = n as HTMLElement;
      if (['B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'SPAN', 'FONT'].includes(el.tagName)) els.push(el);
    }
    if (!els.length) break;
    for (const el of els) unwrapNoteElement(el);
  }
}

function noteTransformRange(start: number, end: number, transform: (fragment: DocumentFragment) => void): void {
  const range = noteOffsetsToRange(start, end);
  if (range.collapsed) return;
  const fragment = range.extractContents();
  transform(fragment);
  pruneEmptyNoteInline(fragment);
  range.insertNode(fragment);
  noteEditor.normalize();
}

function splitFormatAncestorAtCaret(el: HTMLElement, caret: number, sourceRange?: Range): void {
  const range = sourceRange ? sourceRange.cloneRange() : noteOffsetsToRange(caret, caret);
  range.collapse(true);
  const parent = el.parentNode;
  if (!parent) return;
  if (!el.contains(range.startContainer) && range.startContainer !== el) {
    setNoteSelectionOffsets(caret, caret);
    return;
  }
  const after = document.createRange();
  after.setStart(range.startContainer, range.startOffset);
  after.setEnd(el, el.childNodes.length);
  const suffix = after.extractContents();
  const marker = document.createTextNode(ZERO_WIDTH);
  parent.insertBefore(marker, el.nextSibling);
  if ((suffix.textContent ?? '').replace(new RegExp(ZERO_WIDTH, 'g'), '').length > 0 || suffix.querySelector('br')) {
    const right = el.cloneNode(false) as HTMLElement;
    right.append(suffix);
    parent.insertBefore(right, marker.nextSibling);
  }
  const caretRange = document.createRange();
  caretRange.setStart(marker, 1);
  caretRange.collapse(true);
  applyNoteSelectionRange(caretRange);
}

function insertZeroWidthMarker(format: NoteFormat, caret: number, sourceRange?: Range): void {
  const range = sourceRange && sourceRange.collapsed ? sourceRange.cloneRange() : noteOffsetsToRange(caret, caret);
  const tag = document.createElement(NOTE_FORMAT_TAG[format]);
  const text = document.createTextNode(ZERO_WIDTH);
  tag.append(text);
  range.insertNode(tag);
  const caretRange = document.createRange();
  caretRange.setStart(text, 1);
  caretRange.collapse(true);
  applyNoteSelectionRange(caretRange);
}

function noteFormatCommand(format: NoteFormat): string {
  return format === 'strike' ? 'strikeThrough' : format;
}

function runNativeNoteCommand(command: string, value?: string, useCss = false): boolean {
  try {
    document.execCommand('styleWithCSS', false, useCss ? 'true' : 'false');
  } catch {
    /* yoksay */
  }
  try {
    return document.execCommand(command, false, value);
  } catch {
    return false;
  }
}

function toggleInlineFormat(format: NoteFormat): void {
  restoreNoteSelection();
  const range = currentNoteRange();
  if (!range) return;
  const offs = rangeToNoteOffsets(range);
  if (!offs) return;
  if (offs.start === offs.end) {
    const word = noteWordRangeForCaret(range, offs.start);
    if (!word) {
      const ancestor = noteAncestorWithFormat(range.startContainer, format);
      if (ancestor) {
        splitFormatAncestorAtCaret(ancestor, offs.start, range);
        afterNoteEdit();
        return;
      }
      insertZeroWidthMarker(format, offs.start, range);
      afterNoteEdit();
      return;
    }
    const block = noteLeafBlockAtNode(noteBoundaryNode(range.startContainer, range.startOffset));
    const local = block ? offs.start - notePointOffset(block, 0) : null;
    const caret = offs.start;
    setNoteSelectionOffsets(word.start, word.end);
    noteEditor.focus({ preventScroll: true });
    runNativeNoteCommand(noteFormatCommand(format));
    if (block && block.isConnected && local !== null) setNoteCaretInBlock(block, local);
    else setNoteSelectionOffsets(caret, caret);
    afterNoteEdit();
    return;
  }
  noteEditor.focus({ preventScroll: true });
  runNativeNoteCommand(noteFormatCommand(format));
  afterNoteEdit();
}

function applyNoteColor(kind: 'color' | 'background', value: string): void {
  restoreNoteSelection();
  const range = currentNoteRange();
  if (!range) return;
  const offs = rangeToNoteOffsets(range);
  if (!offs) return;
  let start = offs.start;
  let end = offs.end;
  let caret: number | null = null;
  let caretBlock: HTMLElement | null = null;
  let caretLocal: number | null = null;
  if (start === end) {
    const word = noteWordRangeForCaret(range, start);
    if (!word) {
      const marker = document.createElement('span');
      if (kind === 'color') marker.style.color = value;
      else marker.style.backgroundColor = value;
      const markerText = document.createTextNode(ZERO_WIDTH);
      marker.append(markerText);
      const insertRange = range.cloneRange();
      insertRange.collapse(true);
      insertRange.insertNode(marker);
      const caretRange = document.createRange();
      caretRange.setStart(markerText, 1);
      caretRange.collapse(true);
      applyNoteSelectionRange(caretRange);
      afterNoteEdit();
      return;
    }
    caret = start;
    caretBlock = noteLeafBlockAtNode(noteBoundaryNode(range.startContainer, range.startOffset));
    caretLocal = caretBlock ? start - notePointOffset(caretBlock, 0) : null;
    start = word.start;
    end = word.end;
  }
  setNoteSelectionOffsets(start, end);
  noteEditor.focus({ preventScroll: true });
  if (kind === 'color') {
    runNativeNoteCommand('foreColor', value, true);
  } else {
    const ok = runNativeNoteCommand('hiliteColor', value, true);
    if (!ok) runNativeNoteCommand('backColor', value, true);
  }
  if (caret !== null) {
    if (caretBlock && caretBlock.isConnected && caretLocal !== null) setNoteCaretInBlock(caretBlock, caretLocal);
    else setNoteSelectionOffsets(caret, caret);
  }
  afterNoteEdit();
}

/** Tarayıcının başlık/paragraf içine hapsettiği listeleri bloğun dışına çıkarır. */
function fixNestedNoteLists(): void {
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (const list of [...noteEditor.querySelectorAll<HTMLElement>('ul,ol')]) {
      let parent = list.parentElement;
      while (parent && parent !== noteEditor && ['H1', 'H2', 'H3', 'P', 'DIV'].includes(parent.tagName)) {
        const grand = parent.parentNode;
        if (!grand) break;
        grand.insertBefore(list, parent.nextSibling);
        if ((parent.textContent ?? '').trim().length === 0 && !parent.querySelector('br')) parent.remove();
        moved = true;
        parent = grand instanceof HTMLElement && grand !== noteEditor && ['H1', 'H2', 'H3', 'P', 'DIV'].includes(grand.tagName) ? grand : null;
      }
    }
    if (!moved) break;
  }
}

function noteLeafBlocks(): { el: HTMLElement; start: number; end: number }[] {
  const out: { el: HTMLElement; start: number; end: number }[] = [];
  for (const el of noteEditor.querySelectorAll<HTMLElement>('p,div,h1,h2,h3,li')) {
    if (el.querySelector('p,div,h1,h2,h3,li')) continue;
    const start = notePointOffset(el, 0);
    out.push({ el, start, end: start + (el.textContent ?? '').length });
  }
  return out;
}

function noteRebuildListWithout(listEl: HTMLElement, selected: Set<HTMLElement>): Map<HTMLElement, HTMLElement> {
  const created = new Map<HTMLElement, HTMLElement>();
  const parent = listEl.parentNode;
  if (!parent) return created;
  const sequence: Node[] = [];
  let group: HTMLElement | null = null;
  for (const child of [...listEl.childNodes]) {
    if (child instanceof HTMLElement && child.tagName === 'LI' && selected.has(child)) {
      group = null;
      const block = document.createElement('div');
      while (child.firstChild) block.append(child.firstChild);
      if (!block.firstChild) block.append(document.createElement('br'));
      created.set(child, block);
      sequence.push(block);
    } else if (child instanceof HTMLElement && child.tagName === 'LI') {
      if (!group) {
        group = document.createElement(listEl.tagName.toLowerCase());
        sequence.push(group);
      }
      group.append(child);
    } else if (child.nodeType === Node.TEXT_NODE && !(child.textContent ?? '').trim()) {
      continue;
    } else {
      if (!group) {
        group = document.createElement(listEl.tagName.toLowerCase());
        sequence.push(group);
      }
      const li = document.createElement('li');
      li.append(child);
      group.append(li);
    }
  }
  for (const node of sequence) parent.insertBefore(node, listEl);
  listEl.remove();
  return created;
}

function runNoteListCommand(command: string): void {
  restoreNoteSelection();
  const range = currentNoteRange();
  if (!range) return;
  const offs = rangeToNoteOffsets(range);
  if (!offs) return;
  const target = command === 'insertOrderedList' ? 'OL' : 'UL';
  noteEditor.focus({ preventScroll: true });

  // Blok kapsayıcısı olmayan düz metni önce bir bloğa al.
  const hasBlock = noteEditor.querySelector('p,div,h1,h2,h3,li');
  if (!hasBlock) {
    const wrapper = document.createElement('div');
    while (noteEditor.firstChild) wrapper.append(noteEditor.firstChild);
    if (!wrapper.firstChild) wrapper.append(document.createElement('br'));
    noteEditor.append(wrapper);
  }

  const start = offs.start;
  const end = offs.end;
  const collapsed = start === end;
  let blocks: HTMLElement[];
  if (collapsed) {
    const anchor = noteBoundaryNode(range.startContainer, range.startOffset);
    const block = noteLeafBlockAtNode(anchor);
    blocks = block ? [block] : [];
  } else {
    blocks = noteLeafBlocks()
      .filter((b) => b.end > start && b.start < end)
      .map((b) => b.el);
  }
  if (!blocks.length) {
    const all = noteLeafBlocks();
    if (all.length) blocks = start === 0 && end === 0 ? [all[0].el] : [];
  }
  if (!blocks.length) return;

  const collapsedBlock = collapsed ? blocks[0] : null;
  const collapsedLocal = collapsedBlock ? start - notePointOffset(collapsedBlock, 0) : null;
  const finishCaret = (block: HTMLElement | null, mapping?: Map<HTMLElement, HTMLElement>): void => {
    if (collapsed && collapsedLocal !== null) {
      const targetBlock = block ? mapping?.get(block) ?? block : null;
      if (targetBlock && targetBlock.isConnected) {
        setNoteCaretInBlock(targetBlock, collapsedLocal);
        return;
      }
    }
    setNoteSelectionOffsets(start, end);
  };

  const firstLI = blocks.find((b) => b.tagName === 'LI') ?? null;
  const firstList = firstLI?.parentElement && ['UL', 'OL'].includes(firstLI.parentElement.tagName) ? firstLI.parentElement : null;

  if (firstList && firstList.tagName === target) {
    // Aktif listede: seçili maddeleri listeden çıkar.
    const selectedLIs = new Set<HTMLElement>(blocks.filter((b) => b.tagName === 'LI') as HTMLElement[]);
    if (!selectedLIs.size && firstLI) selectedLIs.add(firstLI);
    const lists = new Set<HTMLElement>();
    for (const li of selectedLIs) {
      if (li.parentElement && ['UL', 'OL'].includes(li.parentElement.tagName) && li.parentElement.tagName === target) lists.add(li.parentElement);
    }
    const mapping = new Map<HTMLElement, HTMLElement>();
    for (const list of lists) {
      const items = new Set([...selectedLIs].filter((li) => li.parentElement === list));
      if (items.size) {
        for (const [oldLi, newBlock] of noteRebuildListWithout(list, items)) mapping.set(oldLi, newBlock);
      }
    }
    finishCaret(collapsedBlock, mapping);
  } else if (firstList) {
    // Diğer liste türünden hedef türe çevir.
    const lists = new Set<HTMLElement>();
    for (const b of blocks) {
      if (b.tagName === 'LI' && b.parentElement && ['UL', 'OL'].includes(b.parentElement.tagName)) lists.add(b.parentElement);
    }
    for (const list of lists) {
      const repl = document.createElement(target.toLowerCase());
      while (list.firstChild) repl.append(list.firstChild);
      list.replaceWith(repl);
    }
    finishCaret(collapsedBlock);
  } else {
    // Düz blokları hedef listeye dönüştür; ardışık bloklar tek listede birleşir.
    const selected = new Set<HTMLElement>(blocks.filter((b) => b.tagName !== 'LI'));
    let currentList: HTMLElement | null = null;
    const itemByBlock = new Map<HTMLElement, HTMLElement>();
    for (const block of [...selected]) {
      if (!block.parentNode) continue;
      const list = document.createElement(target.toLowerCase());
      const li = document.createElement('li');
      while (block.firstChild) li.append(block.firstChild);
      if (!li.firstChild) li.append(document.createElement('br'));
      list.append(li);
      block.replaceWith(list);
      itemByBlock.set(block, li);
      if (currentList && currentList.nextSibling === list) {
        while (list.firstChild) currentList.append(list.firstChild);
        list.remove();
      } else {
        currentList = list;
      }
    }
    // Zaten başka listede olan seçili maddeler varsa türünü değiştir.
    const otherLists = new Set<HTMLElement>();
    for (const b of blocks) {
      if (b.tagName === 'LI' && b.parentElement && ['UL', 'OL'].includes(b.parentElement.tagName) && b.parentElement.tagName !== target) otherLists.add(b.parentElement);
    }
    for (const list of otherLists) {
      const repl = document.createElement(target.toLowerCase());
      while (list.firstChild) repl.append(list.firstChild);
      list.replaceWith(repl);
    }
    finishCaret(collapsedBlock, itemByBlock);
  }

  afterNoteEdit();
}

function applyNoteBlock(tag: string): void {
  restoreNoteSelection();
  const range = currentNoteRange();
  if (!range) return;
  const block = noteAncestorMatching(range.startContainer, ['H1', 'H2', 'H3']);
  const current = block ? block.tagName.toLowerCase() : 'p';
  const target = current === tag ? 'p' : tag;
  noteEditor.focus({ preventScroll: true });
  runNativeNoteCommand('formatBlock', target);
  afterNoteEdit();
}

function clearNoteFormatting(): void {
  restoreNoteSelection();
  const range = currentNoteRange();
  if (!range) return;
  const offs = rangeToNoteOffsets(range);
  if (!offs) return;
  let start = offs.start;
  let end = offs.end;
  let collapsedCaret: number | null = null;
  if (start === end) {
    collapsedCaret = start;
    const word = noteWordRangeForCaret(range, start);
    if (word) {
      start = word.start;
      end = word.end;
    }
  }
  noteEditor.focus({ preventScroll: true });

  const clearInlineRange = (s: number, e: number): void => {
    if (e <= s) return;
    setNoteSelectionOffsets(s, e);
    noteEditor.focus({ preventScroll: true });
    runNativeNoteCommand('removeFormat');
    setNoteSelectionOffsets(s, e);
    noteEditor.focus({ preventScroll: true });
    noteTransformRange(s, e, (fragment) => stripAllNoteInline(fragment));
  };

  if (end > start) {
    const targets = noteLeafBlocks()
      .map((b) => ({ el: b.el, start: Math.max(start, b.start), end: Math.min(end, b.end) }))
      .filter((t) => t.end > t.start);
    for (const t of targets) {
      const el = t.el;
      if (!el.parentNode) continue;
      if (el.tagName === 'LI' && el.parentElement && ['UL', 'OL'].includes(el.parentElement.tagName)) {
        noteRebuildListWithout(el.parentElement, new Set([el]));
      } else if (el.tagName === 'H1' || el.tagName === 'H2' || el.tagName === 'H3' || el.tagName === 'DIV') {
        const p = document.createElement('p');
        while (el.firstChild) p.append(el.firstChild);
        el.replaceWith(p);
      }
    }
    const ranges = targets.length ? targets.map((t) => ({ start: t.start, end: t.end })) : [{ start, end }];
    for (const r of ranges) clearInlineRange(r.start, r.end);
    for (const empty of [...noteEditor.querySelectorAll<HTMLElement>('p,div,ul,ol')]) {
      if ((empty.textContent ?? '').trim().length === 0 && !empty.querySelector('br')) empty.remove();
    }
    fixNestedNoteLists();
    if (collapsedCaret !== null) setNoteSelectionOffsets(collapsedCaret, collapsedCaret);
    else setNoteSelectionOffsets(start, end);
  } else if (collapsedCaret !== null) {
    const liveSel = window.getSelection();
    const origRange = liveSel && liveSel.rangeCount > 0 ? liveSel.getRangeAt(0).cloneRange() : noteOffsetsToRange(start, start);
    let block = noteLeafBlockAtNode(noteBoundaryNode(origRange.startContainer, origRange.startOffset));
    let targetBlock: HTMLElement | null = block;
    const local = block ? start - notePointOffset(block, 0) : null;
    if (block) {
      if (block.tagName === 'LI' && block.parentElement && ['UL', 'OL'].includes(block.parentElement.tagName)) {
        const mapping = noteRebuildListWithout(block.parentElement, new Set([block]));
        targetBlock = mapping.get(block) ?? null;
      } else if (block.tagName === 'H1' || block.tagName === 'H2' || block.tagName === 'H3' || block.tagName === 'DIV') {
        const p = document.createElement('p');
        while (block.firstChild) p.append(block.firstChild);
        block.replaceWith(p);
        targetBlock = p;
      }
    }
    if (targetBlock && targetBlock.isConnected && local !== null) {
      setNoteCaretInBlock(targetBlock, local);
      noteEditor.focus({ preventScroll: true });
      runNativeNoteCommand('removeFormat');
      setNoteCaretInBlock(targetBlock, local);
      const selNow = window.getSelection();
      const caretNode = selNow && selNow.rangeCount > 0 ? selNow.getRangeAt(0).startContainer : null;
      const anc = caretNode instanceof Text ? caretNode : null;
      if (anc && anc.data.replace(new RegExp(ZERO_WIDTH, 'g'), '').length === 0) {
        let cur: Node | null = anc.parentNode;
        while (cur && cur !== noteEditor) {
          const parent = cur.parentNode;
          if (cur instanceof HTMLElement && ['B', 'I', 'U', 'S', 'STRIKE', 'SPAN'].includes(cur.tagName)) {
            unwrapNoteElement(cur);
            cur = parent;
          } else {
            cur = cur.parentNode;
          }
        }
      }
      if (targetBlock.isConnected) setNoteCaretInBlock(targetBlock, local);
      else setNoteSelectionOffsets(collapsedCaret, collapsedCaret);
    } else {
      setNoteSelectionOffsets(collapsedCaret, collapsedCaret);
    }
  }
  afterNoteEdit();
}

function syncNoteEmptyState(): void {
  const text = (noteEditor.textContent ?? '').replace(new RegExp(ZERO_WIDTH, 'g'), '').trim();
  const empty = text.length === 0 && !noteEditor.querySelector('li, h1, h2, h3');
  noteEditor.classList.toggle('is-empty', empty);
  noteClearBtn.disabled = noteDialogMode === 'edit' && empty;
}

function updateNoteToolbar(): void {
  if (!noteDialog.open || noteDialogMode !== 'edit') return;
  const active = new Set<NoteFormat>();
  let blockTag = 'p';
  let listActive: 'UL' | 'OL' | null = null;
  let range: Range | null = null;
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0) {
    const live = sel.getRangeAt(0);
    if (live.startContainer === noteEditor || noteEditor.contains(live.startContainer)) range = live;
  }
  if (!range && noteSavedRange && (noteSavedRange.startContainer === noteEditor || noteEditor.contains(noteSavedRange.startContainer))) {
    range = noteSavedRange;
  }
  if (range) {
    const anchor = noteBoundaryNode(range.startContainer, range.startOffset);
    const offs = rangeToNoteOffsets(range);
    if (offs) {
      if (offs.start === offs.end) {
        for (const fmt of NOTE_FORMATS) {
          if (noteAncestorWithFormat(anchor, fmt)) active.add(fmt);
        }
      } else {
        for (const fmt of NOTE_FORMATS) {
          if (noteSelectionAllFormatted(offs.start, offs.end, fmt)) active.add(fmt);
        }
      }
    }
    const heading = noteAncestorMatching(anchor, ['H1', 'H2', 'H3']);
    if (heading) blockTag = heading.tagName.toLowerCase();
    const li = noteAncestorMatching(anchor, ['LI']);
    if (li?.parentElement?.tagName === 'UL') listActive = 'UL';
    else if (li?.parentElement?.tagName === 'OL') listActive = 'OL';
  }
  noteToolbar.querySelectorAll<HTMLButtonElement>('[data-note-cmd]').forEach((btn) => {
    const cmd = btn.dataset.noteCmd ?? '';
    let on = false;
    if (cmd === 'bold') on = active.has('bold');
    else if (cmd === 'italic') on = active.has('italic');
    else if (cmd === 'underline') on = active.has('underline');
    else if (cmd === 'strikeThrough') on = active.has('strike');
    else if (cmd === 'insertUnorderedList') on = listActive === 'UL';
    else if (cmd === 'insertOrderedList') on = listActive === 'OL';
    if (cmd === 'clearFormat') {
      btn.classList.remove('is-active');
      btn.setAttribute('aria-pressed', 'false');
      return;
    }
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-pressed', String(on));
  });
  noteToolbar.querySelectorAll<HTMLButtonElement>('[data-note-block]').forEach((btn) => {
    const on = (btn.dataset.noteBlock ?? 'p') === blockTag;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-pressed', String(on));
  });
}

function applyNoteCommand(command: string): void {
  if (command === 'bold') toggleInlineFormat('bold');
  else if (command === 'italic') toggleInlineFormat('italic');
  else if (command === 'underline') toggleInlineFormat('underline');
  else if (command === 'strikeThrough') toggleInlineFormat('strike');
  else if (command === 'insertUnorderedList' || command === 'insertOrderedList') runNoteListCommand(command);
  else if (command === 'clearFormat') clearNoteFormatting();
}

function captureNoteSnapshot(): NoteHistorySnapshot {
  const offs = noteSelectionOffsets();
  return { html: noteEditor.innerHTML, start: offs.start, end: offs.end };
}

function resetNoteHistory(): void {
  noteHistory = [captureNoteSnapshot()];
  noteHistoryIndex = 0;
}

function pushNoteHistory(): void {
  const snap = captureNoteSnapshot();
  const cur = noteHistory[noteHistoryIndex];
  if (cur && cur.html === snap.html) {
    cur.start = snap.start;
    cur.end = snap.end;
    return;
  }
  noteHistory = noteHistory.slice(0, noteHistoryIndex + 1);
  noteHistory.push(snap);
  if (noteHistory.length > 120) noteHistory.shift();
  noteHistoryIndex = noteHistory.length - 1;
}

function applyNoteSnapshot(index: number): void {
  if (index < 0 || index >= noteHistory.length) return;
  noteHistoryIndex = index;
  const snap = noteHistory[index];
  noteEditor.innerHTML = snap.html;
  noteEditor.normalize();
  setNoteSelectionOffsets(snap.start, snap.end);
  syncNoteEmptyState();
  updateNoteToolbar();
}

function undoNote(): void {
  if (noteHistoryIndex > 0) applyNoteSnapshot(noteHistoryIndex - 1);
}

function redoNote(): void {
  if (noteHistoryIndex < noteHistory.length - 1) applyNoteSnapshot(noteHistoryIndex + 1);
}

function afterNoteEdit(): void {
  cleanupNoteDomPreserveSelection();
  saveNoteSelection();
  pushNoteHistory();
  syncNoteEmptyState();
  updateNoteToolbar();
}

/* ---------- Not önizlemesi (postit) & görüntüleme/düzenleme modu ---------- */

function renderNotePreview(): void {
  const note = sanitizeRichNote(draft.note);
  const hasNote = note.length > 0;
  noteTrigger.classList.toggle('has-note', hasNote);
  notePreview.classList.toggle('is-empty', !hasNote);
  notePreview.classList.toggle('is-postit', hasNote);
  if (hasNote) {
    notePreview.innerHTML = note;
    const plain = notePlainText(note);
    noteTrigger.setAttribute('aria-label', `${t('note.openView')}: ${plain.slice(0, 140)} · ${t('note.editHint')}`);
  } else {
    notePreview.textContent = t('editor.notePlaceholder');
    noteTrigger.setAttribute('aria-label', t('editor.notePlaceholder'));
  }
}

function setNoteDialogMode(mode: NoteDialogMode): void {
  noteDialogMode = mode;
  const editing = mode === 'edit';
  noteToolbar.hidden = !editing;
  noteEditor.hidden = !editing;
  noteEditActions.hidden = !editing;
  noteView.hidden = editing;
  noteViewActions.hidden = editing;
  noteDialog.classList.toggle('is-view', !editing);
  noteDialog.classList.toggle('is-edit', editing);
  if (!editing) {
    noteClearBtn.disabled = false;
  }
}

function enterNoteEditMode(): void {
  noteEditor.innerHTML = normalizeNoteContent(draft.note);
  noteSavedRange = null;
  setNoteDialogMode('edit');
  syncNoteEmptyState();
  noteToolbar.querySelectorAll<HTMLButtonElement>('.note-tool').forEach((btn) => {
    btn.classList.remove('is-active');
    btn.setAttribute('aria-pressed', 'false');
  });
  window.requestAnimationFrame(() => {
    noteEditor.focus({ preventScroll: true });
    const end = noteTextLength();
    setNoteSelectionOffsets(end, end);
    resetNoteHistory();
    updateNoteToolbar();
    syncNoteEmptyState();
  });
}

function openNoteDialog(): void {
  if (!selection) return;
  const note = sanitizeRichNote(draft.note);
  if (note) {
    noteViewContent.innerHTML = note;
    setNoteDialogMode('view');
    openDialog(noteDialog);
    window.requestAnimationFrame(() => {
      noteCloseBtn.focus({ preventScroll: true });
    });
    return;
  }
  setNoteDialogMode('edit');
  openDialog(noteDialog);
  enterNoteEditMode();
}

function closeNoteDialog(): void {
  if (noteDialog.open) closeDialog(noteDialog);
  noteSavedRange = null;
}

function cancelNoteDialog(): void {
  closeNoteDialog();
  if (selection) focusEditorInput();
}

function saveNoteDialog(): void {
  draft.note = sanitizeRichNote(noteEditor.innerHTML);
  closeNoteDialog();
  renderNotePreview();
  if (selection) renderEditor({ live: true });
}

function clearNoteDialog(): void {
  if (noteDialogMode === 'view') {
    draft.note = '';
    closeNoteDialog();
    renderNotePreview();
    if (selection) renderEditor({ live: true });
    return;
  }
  noteEditor.innerHTML = '';
  noteSavedRange = null;
  noteEditor.focus({ preventScroll: true });
  setNoteSelectionOffsets(0, 0);
  resetNoteHistory();
  syncNoteEmptyState();
  updateNoteToolbar();
}

function insertNotePlainText(text: string): void {
  if (!text) return;
  restoreNoteSelection();
  let inserted = false;
  try {
    inserted = document.execCommand('insertText', false, text);
  } catch {
    inserted = false;
  }
  if (!inserted) {
    const offs = noteSelectionOffsets();
    const range = noteOffsetsToRange(offs.start, offs.end);
    range.deleteContents();
    const lines = text.split('\n');
    const frag = document.createDocumentFragment();
    lines.forEach((line, i) => {
      if (i > 0) frag.append(document.createElement('br'));
      frag.append(document.createTextNode(line));
    });
    range.insertNode(frag);
    setNoteSelectionOffsets(offs.start + text.length, offs.start + text.length);
  }
  saveNoteSelection();
  afterNoteEdit();
}

function handleNoteEditorKeyDown(event: KeyboardEvent): void {
  const mod = event.metaKey || event.ctrlKey;
  if (mod && !event.altKey) {
    const key = event.key.toLowerCase();
    if (key === 'z') {
      event.preventDefault();
      if (event.shiftKey) redoNote();
      else undoNote();
      return;
    }
    if (key === 'y') {
      event.preventDefault();
      redoNote();
      return;
    }
    if (key === 'b') {
      event.preventDefault();
      toggleInlineFormat('bold');
      return;
    }
    if (key === 'i') {
      event.preventDefault();
      toggleInlineFormat('italic');
      return;
    }
    if (key === 'u') {
      event.preventDefault();
      toggleInlineFormat('underline');
      return;
    }
  }
}

/* ---------- Bitiş saati menüsü (yukarı açılır, sayfaya bağlı) ---------- */

function buildEndOptions(sel: Selection): { slot: number; label: string; duration: number }[] {
  const list: { slot: number; label: string; duration: number }[] = [];
  for (let slot = sel.start; slot < SLOT_COUNT; slot++) {
    list.push({
      slot,
      label: hourLabel(FIRST_HOUR + slot + 1),
      duration: slot - sel.start + 1,
    });
  }
  return list;
}

function positionEndMenu(): void {
  if (!endMenuOpen) return;
  const rect = endTrigger.getBoundingClientRect();
  const viewportW = window.innerWidth;
  const viewportH = window.innerHeight;
  const width = Math.min(236, viewportW - 16);
  const left = Math.max(8, Math.min(rect.right - width, viewportW - width - 8));
  const spaceAbove = rect.top - 12;
  const spaceBelow = viewportH - rect.bottom - 12;

  endMenu.style.width = `${width}px`;
  endMenu.style.left = `${left}px`;

  if (spaceAbove >= 170 || spaceAbove >= spaceBelow) {
    endMenu.style.top = 'auto';
    endMenu.style.bottom = `${viewportH - rect.top + 8}px`;
    endMenu.style.maxHeight = `${Math.max(128, Math.min(304, spaceAbove - 6))}px`;
  } else {
    endMenu.style.bottom = 'auto';
    endMenu.style.top = `${rect.bottom + 8}px`;
    endMenu.style.maxHeight = `${Math.max(128, Math.min(304, spaceBelow - 6))}px`;
  }
}

function paintEndHighlight(scroll = true): void {
  const items = endMenu.querySelectorAll<HTMLElement>('.end-option');
  items.forEach((item, index) => item.classList.toggle('is-active', index === endHighlight));
  const active = endOptions[endHighlight];
  if (!active) return;
  endTrigger.setAttribute('aria-activedescendant', `endOpt-${active.slot}`);
  if (!scroll) return;
  const el = items[endHighlight];
  if (!el) return;
  const menuBox = endMenu.getBoundingClientRect();
  const optBox = el.getBoundingClientRect();
  if (optBox.top < menuBox.top + 6) endMenu.scrollTop -= menuBox.top + 6 - optBox.top;
  else if (optBox.bottom > menuBox.bottom - 6) endMenu.scrollTop += optBox.bottom - menuBox.bottom + 6;
}

function openEndMenu(): void {
  if (!selection || endMenuOpen) return;
  endOptions = buildEndOptions(selection);
  const selectedIndex = endOptions.findIndex((opt) => opt.slot === selection?.end);
  endHighlight = selectedIndex >= 0 ? selectedIndex : 0;

  endMenu.innerHTML = endOptions
    .map(
      (opt) =>
        `<li class="end-option" id="endOpt-${opt.slot}" role="option" data-end-slot="${opt.slot}" aria-label="${escapeHtml(opt.duration === 1 ? t('editor.optionAriaOne', { time: opt.label }) : t('editor.optionAria', { time: opt.label, count: opt.duration }))}" aria-selected="${opt.slot === selection?.end}"><span class="end-time">${opt.label}</span><span class="end-dur">${escapeHtml(t(opt.duration === 1 ? 'common.hourOne' : 'common.hoursCount', { count: opt.duration }))}</span><svg class="end-check" aria-hidden="true"><use href="#i-check"></use></svg></li>`,
    )
    .join('');

  endMenu.hidden = false;
  endMenuOpen = true;
  endTrigger.setAttribute('aria-expanded', 'true');
  positionEndMenu();
  paintEndHighlight();
}

function closeEndMenu(returnFocus = false): void {
  if (!endMenuOpen) return;
  endMenuOpen = false;
  endMenu.hidden = true;
  endTrigger.setAttribute('aria-expanded', 'false');
  endTrigger.removeAttribute('aria-activedescendant');
  if (returnFocus) endTrigger.focus({ preventScroll: true });
}

function pickEndOption(slot: number): void {
  if (!selection) {
    closeEndMenu(false);
    return;
  }
  const typedTitle = draft.title;
  const typedCat = draft.cat;
  const typedNote = draft.note;
  selection = { ...selection, end: Math.max(selection.start, Math.min(SLOT_COUNT - 1, slot)) };
  if (typedTitle.trim() || typedNote.trim()) {
    // Kullanıcının yazdığı başlık, renk ve not aralık uzatılıp kısaltılırken korunur.
    draft = { title: typedTitle, cat: typedCat, note: typedNote };
  } else {
    deriveDraft(selection, typedCat);
  }
  closeEndMenu(false);
  applySelectionToDom();
  renderEditor();
  // Bitiş saatini seçen kullanıcı büyük olasılıkla sıradaki adıma (başlığı yazmaya) geçecek.
  focusEditorInput();
}

function handleEndTriggerKeyDown(event: KeyboardEvent): void {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const key = event.key;

  if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Home' || key === 'End') {
    event.preventDefault();
    if (!endMenuOpen) {
      openEndMenu();
      return;
    }
    if (key === 'Home') endHighlight = 0;
    else if (key === 'End') endHighlight = endOptions.length - 1;
    else {
      const step = key === 'ArrowDown' ? 1 : -1;
      endHighlight = (endHighlight + step + endOptions.length) % endOptions.length;
    }
    paintEndHighlight();
    return;
  }

  if (key === 'Enter' || key === ' ') {
    event.preventDefault();
    if (!endMenuOpen) openEndMenu();
    else if (endOptions[endHighlight]) pickEndOption(endOptions[endHighlight].slot);
    return;
  }

  if (key === 'Escape' && endMenuOpen) {
    event.preventDefault();
    event.stopPropagation();
    closeEndMenu(true);
    return;
  }

  if (key === 'Tab' && endMenuOpen) closeEndMenu(false);
}

function refreshBoardAndEditor(): void {
  renderBoard();
  renderEditor();
}

/**
 * Görünür alanı (iOS/Android klavye açıldığında küçülen visualViewport) CSS değişkenlerine yazar.
 * Düzenleyici paneli klavyenin üstünde kalacak şekilde bu alana yaslanır.
 */
function syncAppViewport(): void {
  const vv = window.visualViewport;
  const height = Math.max(1, Math.round(vv ? vv.height : window.innerHeight));
  const top = Math.max(0, Math.round(vv ? vv.offsetTop : 0));
  const root = document.documentElement;
  root.style.setProperty('--app-vv-height', `${height}px`);
  root.style.setProperty('--app-vv-top', `${top}px`);
  const keyboardOpen = Boolean(vv && window.innerHeight - vv.height > 120);
  root.classList.toggle('keyboard-open', keyboardOpen);
}

function focusEditorInput(): void {
  activityInput.focus({ preventScroll: true });
  syncAppViewport();
  window.setTimeout(syncAppViewport, 120);
  window.setTimeout(syncAppViewport, 360);
}

function syncRovingTabindex(): void {
  grid.querySelectorAll<HTMLElement>('.cell[tabindex="0"]').forEach((cell) => {
    cell.tabIndex = -1;
  });
  const el = grid.querySelector<HTMLElement>(`.cell[data-day="${focusCell.day}"][data-slot="${focusCell.slot}"]`);
  if (el) el.tabIndex = 0;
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

/** Seçim sınıflarını yalnızca etkilenen hücrelerde günceller; tüm tahtayı yeniden çizmez. */
function paintSelectionClasses(sel: Selection | null): void {
  grid.querySelectorAll<HTMLElement>('.cell.is-selected').forEach((el) => {
    el.classList.remove('is-selected', 'sel-start', 'sel-end');
  });
  if (!sel) return;
  for (let slot = sel.start; slot <= sel.end; slot++) {
    const el = grid.querySelector<HTMLElement>(`.cell[data-day="${sel.day}"][data-slot="${slot}"]`);
    if (!el) continue;
    el.classList.add('is-selected');
    if (slot === sel.start) el.classList.add('sel-start');
    if (slot === sel.end) el.classList.add('sel-end');
  }
}

function cancelPreview(): void {
  if (previewRaf) {
    cancelAnimationFrame(previewRaf);
    previewRaf = 0;
  }
  previewSelection = null;
}

/** Aktif seçimi DOM'a yansıtır (hızlı yol: tablo yeniden kurulmaz). */
function applySelectionToDom(): void {
  cancelPreview();
  paintSelectionClasses(selection);
  syncRovingTabindex();
}

/* ------------------------------------------------------------------ */
/* Seçim & düzenleme işlemleri                                         */
/* ------------------------------------------------------------------ */

function selectCell(day: number, slot: number, expandBlock: boolean): void {
  if (!canEditBoard()) {
    showReadOnlyNotice();
    return;
  }
  const cell = getCell(day, slot);
  if (cell && expandBlock) {
    const bounds = blockBounds(day, slot);
    selection = { day, start: bounds.start, end: bounds.end };
  } else {
    selection = { day, start: slot, end: slot };
  }
  deriveDraft(selection);
  focusCell = { day, slot: selection.start };
  applySelectionToDom();
  renderEditor();
}

function deselect(restoreFocus: boolean): void {
  if (!selection) return;
  focusCell = { day: selection.day, slot: selection.start };
  selection = null;
  applySelectionToDom();
  renderEditor();
  if (restoreFocus) focusCellEl(focusCell.day, focusCell.slot);
}

function applyDraft(): void {
  if (!selection) return;
  if (!canEditBoard()) {
    showReadOnlyNotice();
    return;
  }
  const title = draft.title.trim();
  if (!title) {
    editorSubmit.disabled = true;
    return;
  }

  const sharedRoom = activeSharedRoom();
  const cells = sharedRoom ? sharedRoom.cells : ensureWeek(weekKey).cells;
  const previousMeta = selectionMeta(selection);
  const note = sanitizeRichNote(draft.note);
  for (let slot = selection.start; slot <= selection.end; slot++) {
    const key = cellKey(selection.day, slot);
    const previous = cells[key];
    const nextCell: Cell = {
      title,
      cat: draft.cat,
      done: previous ? previous.done : false,
    };
    if (note) nextCell.note = note;
    cells[key] = nextCell;
  }

  draft.title = title;
  draft.note = note;
  lastCategory = draft.cat;
  if (sharedRoom) commitSharedRoomChange(sharedRoom);
  else persist();
  refreshBoardAndEditor();
  focusEditorInput();

  const dayName = DAYS[selection.day].name;
  if (previousMeta.anyFilled) {
    toast(t('toast.updated', { title }));
  } else if (previousMeta.count === 1) {
    toast(t('toast.added.single', { title, day: dayName, time: hourLabel(FIRST_HOUR + selection.start) }));
  } else {
    toast(t('toast.added.multi', { title, count: previousMeta.count }));
  }
}

function toggleDoneForSelection(): void {
  if (!selection) return;
  if (!canEditBoard()) {
    showReadOnlyNotice();
    return;
  }
  const meta = selectionMeta(selection);
  if (!meta.allFilled) return;
  const nextDone = !meta.allDone;
  for (const entry of meta.entries) entry.cell.done = nextDone;
  const sharedRoom = activeSharedRoom();
  if (sharedRoom) commitSharedRoomChange(sharedRoom);
  else persist();
  renderBoard();
  renderEditor();
  toast(nextDone ? t(meta.count === 1 ? 'toast.doneMarkedOne' : 'toast.doneMarked', { count: meta.count }) : t('toast.doneCleared'));
}

function toggleBlockAt(day: number, slot: number, restoreFocus = false): void {
  if (!canEditBoard()) {
    showReadOnlyNotice();
    return;
  }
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
  const sharedRoom = activeSharedRoom();
  if (sharedRoom) commitSharedRoomChange(sharedRoom);
  else persist();
  refreshBoardAndEditor();

  if (restoreFocus) focusCellEl(day, bounds.start);
  toast(nextDone ? t(entries.length === 1 ? 'toast.doneMarkedOne' : 'toast.doneMarked', { count: entries.length }) : t('toast.doneCleared'));
}

function deleteSelection(): void {
  if (!selection) return;
  if (!canEditBoard()) {
    showReadOnlyNotice();
    return;
  }

  const sharedRoom = activeSharedRoom();
  if (sharedRoom) {
    let removed = 0;
    for (let slot = selection.start; slot <= selection.end; slot++) {
      const key = cellKey(selection.day, slot);
      if (sharedRoom.cells[key]) {
        delete sharedRoom.cells[key];
        removed++;
      }
    }
    if (removed === 0) return;
    draft = { title: '', cat: draft.cat, note: '' };
    commitSharedRoomChange(sharedRoom);
    refreshBoardAndEditor();
    focusEditorInput();
    toast(removed === 1 ? t('toast.deleted.single') : t('toast.deleted.multi', { count: removed }));
    return;
  }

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
  const weekEmptied = Object.keys(week.cells).length === 0;
  if (weekEmptied) delete store.weeks[weekKey];
  if (removed === 0) return;

  draft = { title: '', cat: draft.cat, note: '' };
  if (weekEmptied) persist({ touchCurrent: false, deleted: [weekKey] });
  else persist();
  refreshBoardAndEditor();
  focusEditorInput();
  toast(removed === 1 ? t('toast.deleted.single') : t('toast.deleted.multi', { count: removed }));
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
  draft = { title: '', cat: lastCategory, note: '' };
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
    toast(t('toast.weekAlreadyEmpty'));
    return;
  }
  openConfirm({
    eyebrow: t('confirm.clear.eyebrow'),
    title: t('confirm.clear.title'),
    text: t('confirm.clear.text', { week: boardTitle.textContent ?? '', range: weekRange.textContent ?? '', count }),
    confirmLabel: t('confirm.clear.confirm'),
    onConfirm: clearCurrentWeek,
  });
}

function clearCurrentWeek(): void {
  const removed = Object.keys(cellsOf()).length;
  if (removed === 0) return;
  delete store.weeks[weekKey];
  selection = null;
  drag = null;
  lastTap = null;
  cancelPreview();
  draft = { title: '', cat: lastCategory, note: '' };
  persist({ touchCurrent: false, deleted: [weekKey] });
  renderWeekHeader();
  refreshBoardAndEditor();
  toast(t('toast.weekCleared', { week: boardTitle.textContent ?? '' }));
}

/* ------------------------------------------------------------------ */
/* Dışa / içe aktarma                                                  */
/* ------------------------------------------------------------------ */

function exportData(): void {
  closeMenu();
  const payload = {
    app: 'weekkit',
    version: 1,
    exportedAt: new Date().toISOString(),
    weeks: store.weeks,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const filename = `weekkit-${ymd(new Date())}.json`;
  const androidBridge = getAndroidBridge();
  if (androidBridge) {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      const comma = dataUrl.indexOf(',');
      if (comma >= 0) {
        try {
          androidBridge.saveFile(dataUrl.slice(comma + 1), 'application/json', filename);
        } catch {
          /* yoksay */
        }
      }
    };
    reader.readAsDataURL(blob);
  } else {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const weekCount = Object.keys(store.weeks).length;
  toast(weekCount === 0 ? t('toast.exportedEmpty') : t(weekCount === 1 ? 'toast.exportedOne' : 'toast.exported', { count: weekCount }));
}

async function handleImportFile(file: File): Promise<void> {
  if (file.size > 2_000_000) {
    toast(t('toast.importTooLarge'));
    return;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    toast(t('toast.importUnreadable'));
    return;
  }
  const imported = parseStore(parsed, false);
  if (!imported) {
    toast(t('toast.importInvalid'));
    return;
  }
  const nowIso = new Date().toISOString();
  const importedKeys: string[] = [];
  for (const [key, week] of Object.entries(imported.weeks)) {
    week.updatedAt = nowIso;
    store.weeks[key] = week;
    importedKeys.push(key);
  }
  selection = null;
  drag = null;
  lastTap = null;
  cancelPreview();
  draft = { title: '', cat: lastCategory, note: '' };
  persist({ touchCurrent: false, dirty: importedKeys });
  refreshBoardAndEditor();
  const importedCount = Object.keys(imported.weeks).length;
  toast(t(importedCount === 1 ? 'toast.importedOne' : 'toast.imported', { count: importedCount }));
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
  previewSelection = sel;
  if (previewRaf) return;
  previewRaf = requestAnimationFrame(() => {
    previewRaf = 0;
    if (!previewSelection) return;
    paintSelectionClasses(previewSelection);
    const active = grid.querySelector<HTMLElement>(`.cell[data-day="${previewSelection.day}"][data-slot="${previewSelection.start}"]`);
    if (active) {
      grid.querySelectorAll<HTMLElement>('.cell[tabindex="0"]').forEach((cell) => {
        cell.tabIndex = -1;
      });
      active.tabIndex = 0;
    }
  });
}

function onGridPointerDown(event: PointerEvent): void {
  const el = cellFromEvent(event.target);
  if (!el) return;
  if (!canEditBoard()) {
    showReadOnlyNotice();
    return;
  }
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
    cancelPreview();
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
    applySelectionToDom();
    renderEditor();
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
    if (!canEditBoard()) {
      showReadOnlyNotice();
      return;
    }
    lastTap = null;
    selectCell(day, slot, true);
    focusEditorInput();
    return;
  }

  if (event.key === ' ' || event.key === 'Spacebar') {
    event.preventDefault();
    if (!canEditBoard()) {
      showReadOnlyNotice();
      return;
    }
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
    const target = event.target;
    if (!(target instanceof Node)) return;
    if (!menuPop.hidden && !menuPop.contains(target) && !menuBtn.contains(target)) closeMenu();
    if (!accountPop.hidden && !accountPop.contains(target) && !accountBtn.contains(target)) closeAccountPopover();
    if (endMenuOpen && !endMenu.contains(target) && !endTrigger.contains(target)) closeEndMenu(false);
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

  // Paylaşımlı haftalar (olay delegasyonu: kartlar ve detay çubuğu canlı yeniden çizilir)
  openCreateShareBtn.addEventListener('click', openCreateShareDialog);
  shareWeekSelect.addEventListener('change', syncShareCreateForm);
  shareCreateForm.addEventListener('change', (event) => {
    if (event.target instanceof HTMLInputElement && event.target.name === 'sharePermission') syncShareCreateForm();
  });
  shareTitleInput.addEventListener('input', () => {
    createTitleDraft = shareTitleInput.value;
  });
  shareCreateForm.addEventListener('submit', (event) => {
    event.preventDefault();
    void createShareFromForm();
  });

  sharedHub.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const target = event.target;
    const renameBtn = target.closest<HTMLButtonElement>('[data-share-rename]');
    if (renameBtn) {
      event.preventDefault();
      event.stopPropagation();
      startCardRename(renameBtn.dataset.shareRename ?? '');
      return;
    }
    if (target.closest('.share-card-title.is-editing')) return;
    const card = target.closest<HTMLButtonElement>('[data-share-id]');
    if (card) {
      selectSharedWeek(card.dataset.shareId ?? '');
      return;
    }
    const actionBtn = target.closest<HTMLElement>('[data-shared-action]');
    if (actionBtn) {
      const action = actionBtn.dataset.sharedAction;
      if (action === 'signin') {
        void startGoogleSignIn();
      } else if (action === 'open-create') {
        openCreateShareDialog();
      } else if (action === 'copy') {
        if (activeShareId) void copyShareLink(activeShareId, true);
      } else if (action === 'toggle-settings') {
        toggleShareSettings();
      } else if (action === 'delete-share') {
        confirmDeleteActiveShare();
      } else if (action === 'leave-share') {
        confirmLeaveActiveShare();
      } else if (action === 'retry-shared') {
        if (activeUid) startSharedSubscription(activeUid);
      }
      return;
    }
    const linkRoleBtn = target.closest<HTMLButtonElement>('[data-link-role]');
    if (linkRoleBtn) {
      void setActiveShareLinkRole(linkRoleBtn.dataset.linkRole);
      return;
    }
    const linkToggle = target.closest<HTMLButtonElement>('[data-link-toggle]');
    if (linkToggle) {
      void toggleActiveShareLink();
      return;
    }
    const removeMemberBtn = target.closest<HTMLButtonElement>('[data-remove-member]');
    if (removeMemberBtn) void removeActiveShareMember(removeMemberBtn.dataset.removeMember ?? '');
  });
  sharedHub.addEventListener('change', (event) => {
    const target = event.target;
    if (target instanceof HTMLSelectElement && target.dataset.memberRole) {
      void setActiveShareMemberRole(target.dataset.memberRole, target.value === 'editor' ? 'editor' : 'viewer');
    }
  });
  // Kart üzerindeki başlığı doğrudan düzenleme
  const cardTitleFromEvent = (event: Event): HTMLElement | null => {
    const target = event.target;
    if (target instanceof HTMLElement && target.classList.contains('share-card-title') && target.isContentEditable) return target;
    return null;
  };
  sharedHub.addEventListener('input', (event) => {
    const el = cardTitleFromEvent(event);
    if (!el) return;
    truncateInlineTitle(el, 60);
    cardRenameDraft = el.textContent ?? '';
  });
  sharedHub.addEventListener('paste', (event) => {
    const el = cardTitleFromEvent(event);
    if (!el) return;
    event.preventDefault();
    if (insertPlainTitleText(el, event.clipboardData?.getData('text/plain') ?? '', 60)) {
      cardRenameDraft = el.textContent ?? '';
    }
  });
  sharedHub.addEventListener('beforeinput', (event) => {
    const el = cardTitleFromEvent(event);
    if (!el) return;
    if (event.inputType === 'insertParagraph' || event.inputType === 'insertLineBreak') {
      event.preventDefault();
      const id = el.dataset.cardTitleEdit ?? '';
      void saveCardShareTitle(id);
    }
  });
  sharedHub.addEventListener('keydown', (event) => {
    const el = cardTitleFromEvent(event);
    if (!el) return;
    if (event.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      void saveCardShareTitle(el.dataset.cardTitleEdit ?? '');
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      cancelCardRename();
    }
  });
  sharedHub.addEventListener('focusout', (event) => {
    const el = cardTitleFromEvent(event);
    if (!el) return;
    const id = el.dataset.cardTitleEdit ?? '';
    if (editingCardShareId === id) void saveCardShareTitle(id, { fromBlur: true });
  });

  // Tahta başlığını doğrudan düzenleme
  boardTitleEdit.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const btn = event.target.closest<HTMLButtonElement>('[data-shared-action]');
    if (!btn) return;
    if (btn.dataset.sharedAction === 'rename-share') startRenameActiveShare();
  });
  boardTitle.addEventListener('click', () => {
    if (renamingShareId) return;
    const room = activeSharedRoom();
    if (room && room.ownerUid === activeUid && !boardTitle.isContentEditable) startRenameActiveShare();
  });
  boardTitle.addEventListener('input', () => {
    if (!renamingShareId) return;
    truncateInlineTitle(boardTitle, 60);
    renameDraft = boardTitle.textContent ?? '';
  });
  boardTitle.addEventListener('paste', (event) => {
    if (!renamingShareId) return;
    event.preventDefault();
    if (insertPlainTitleText(boardTitle, event.clipboardData?.getData('text/plain') ?? '', 60)) {
      renameDraft = boardTitle.textContent ?? '';
    }
  });
  boardTitle.addEventListener('beforeinput', (event) => {
    if (!renamingShareId) return;
    if (event.inputType === 'insertParagraph' || event.inputType === 'insertLineBreak') {
      event.preventDefault();
      void saveActiveShareTitle();
    }
  });
  boardTitle.addEventListener('keydown', (event) => {
    if (!renamingShareId) return;
    if (event.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      void saveActiveShareTitle();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      cancelRenameActiveShare();
    }
  });
  boardTitle.addEventListener('blur', () => {
    if (renamingShareId && boardTitle.isContentEditable) void saveActiveShareTitle({ fromBlur: true });
  });

  // Google hesabı
  accountBtn.addEventListener('click', () => {
    if (accountPop.hidden) openAccountPopover();
    else closeAccountPopover();
  });
  signInBtn.addEventListener('click', () => {
    void startGoogleSignIn();
  });
  syncNowBtn.addEventListener('click', () => {
    if (cloudState === 'syncing') return;
    void runFullCloudSync({ manual: true });
  });
  signOutBtn.addEventListener('click', openSignOutConfirm);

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

  // Hero (yalnızca ana sayfada; uygulama sayfalarında bulunmaz)
  heroStart?.addEventListener('click', () => {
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

  // Görünür alan / klavye takibi: düzenleyici klavyenin üstünde kalır.
  syncAppViewport();
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncAppViewport);
    window.visualViewport.addEventListener('scroll', syncAppViewport);
  }
  window.addEventListener('resize', syncAppViewport);
  window.addEventListener('orientationchange', () => {
    window.setTimeout(syncAppViewport, 180);
  });
  document.addEventListener('focusin', (event) => {
    if (!(event.target instanceof Element) || !event.target.closest('#editorLayer')) return;
    syncAppViewport();
    window.setTimeout(syncAppViewport, 120);
    window.setTimeout(syncAppViewport, 360);
  });
  document.addEventListener('focusout', (event) => {
    if (!(event.target instanceof Element) || !event.target.closest('#editorLayer')) return;
    window.setTimeout(syncAppViewport, 120);
    window.setTimeout(syncAppViewport, 360);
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
  // Not: önizleme tetikleyicisi ve zengin metin penceresi
  noteTrigger.addEventListener('click', openNoteDialog);
  noteSaveBtn.addEventListener('click', saveNoteDialog);
  noteCancelBtn.addEventListener('click', cancelNoteDialog);
  noteCloseBtn.addEventListener('click', cancelNoteDialog);
  noteViewCloseBtn.addEventListener('click', cancelNoteDialog);
  noteEditBtn.addEventListener('click', enterNoteEditMode);
  noteClearBtn.addEventListener('click', clearNoteDialog);
  noteDialog.addEventListener('click', (event) => {
    if (event.target === noteDialog) cancelNoteDialog();
  });
  noteDialog.addEventListener('close', () => {
    noteSavedRange = null;
  });
  noteToolbar.addEventListener('pointerdown', (event) => {
    // Düğmeye basmak düzenleyicideki seçimi kaybettirmesin.
    if (event.target instanceof Element && event.target.closest('button')) event.preventDefault();
  });
  noteToolbar.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const btn = event.target.closest<HTMLButtonElement>('button');
    if (!btn) return;
    const cmd = btn.dataset.noteCmd;
    if (cmd) {
      applyNoteCommand(cmd);
      return;
    }
    const block = btn.dataset.noteBlock;
    if (block) applyNoteBlock(block);
  });
  noteTextColor.addEventListener('input', () => applyNoteColor('color', noteTextColor.value));
  noteHighlightColor.addEventListener('input', () => applyNoteColor('background', noteHighlightColor.value));
  noteEditor.addEventListener('input', () => {
    cleanupNoteDomPreserveSelection();
    saveNoteSelection();
    pushNoteHistory();
    syncNoteEmptyState();
    updateNoteToolbar();
  });
  noteEditor.addEventListener('beforeinput', (event) => {
    if (event.inputType === 'historyUndo') {
      event.preventDefault();
      undoNote();
    } else if (event.inputType === 'historyRedo') {
      event.preventDefault();
      redoNote();
    }
  });
  noteEditor.addEventListener('keydown', handleNoteEditorKeyDown);
  noteEditor.addEventListener('paste', (event) => {
    event.preventDefault();
    const text = (event.clipboardData?.getData('text/plain') ?? '').replace(/\r\n?/g, '\n');
    if (text) insertNotePlainText(text);
  });
  noteEditor.addEventListener('drop', (event) => {
    event.preventDefault();
    const text = event.dataTransfer?.getData('text/plain') ?? '';
    if (text) insertNotePlainText(text);
  });
  noteEditor.addEventListener('keyup', () => {
    saveNoteSelection();
    updateNoteToolbar();
  });
  noteEditor.addEventListener('mouseup', () => {
    saveNoteSelection();
    updateNoteToolbar();
  });
  document.addEventListener('selectionchange', () => {
    if (!noteDialog.open) return;
    saveNoteSelection();
    if (noteDialogMode === 'edit') updateNoteToolbar();
  });

  editorClose.addEventListener('click', () => deselect(true));

  // Bitiş saati menüsü
  endTrigger.addEventListener('click', () => {
    if (endMenuOpen) closeEndMenu(false);
    else openEndMenu();
  });
  endTrigger.addEventListener('keydown', handleEndTriggerKeyDown);
  endMenu.addEventListener('click', (event) => {
    const option = (event.target as Element).closest<HTMLElement>('[data-end-slot]');
    if (!option) return;
    pickEndOption(Number(option.dataset.endSlot));
  });
  endMenu.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return;
    const option = (event.target as Element).closest<HTMLElement>('[data-end-slot]');
    if (!option) return;
    const index = endOptions.findIndex((opt) => opt.slot === Number(option.dataset.endSlot));
    if (index < 0 || index === endHighlight) return;
    endHighlight = index;
    paintEndHighlight(false);
  });
  window.addEventListener('resize', () => {
    if (endMenuOpen) closeEndMenu(false);
  });
  window.addEventListener(
    'scroll',
    (event) => {
      if (!endMenuOpen) return;
      if (event.target instanceof Node && endMenu.contains(event.target)) return;
      closeEndMenu(false);
    },
    true,
  );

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
    draft = { ...draft, title: suggestion.title, cat: suggestion.cat };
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
  confirmClearBtn.addEventListener('click', () => {
    const handler = confirmHandler;
    confirmHandler = null;
    closeDialog(confirmDialog);
    if (handler) void handler();
  });

  // Paylaşım daveti (giriş gerektiren bağlantılar)
  inviteDialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    cancelPendingInvite();
  });
  inviteDialog.addEventListener('click', (event) => {
    if (event.target === inviteDialog) cancelPendingInvite();
  });
  inviteDialog.addEventListener('close', () => {
    // Giriş butonuyla kapatılmadıysa davetten vazgeçilmiş sayılır.
    if (!inviteSigningIn && pendingShareId && !activeUid) cancelPendingInvite();
  });
  inviteCloseBtn.addEventListener('click', cancelPendingInvite);
  inviteCancelBtn.addEventListener('click', cancelPendingInvite);
  inviteSignInBtn.addEventListener('click', () => {
    inviteSigningIn = true;
    inviteDialogShown = false;
    closeDialog(inviteDialog);
    void startGoogleSignIn().finally(() => {
      inviteSigningIn = false;
    });
  });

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
    if (guideDialog.open || confirmDialog.open || inviteDialog.open || noteDialog.open) return;
    if (!menuPop.hidden) {
      closeMenu(true);
      return;
    }
    if (!accountPop.hidden) {
      closeAccountPopover(true);
      return;
    }
    if (endMenuOpen) {
      closeEndMenu(true);
      return;
    }
    if (selection) {
      event.preventDefault();
      deselect(true);
    }
  });

  // Çevrimiçi olunca bekleyen bulut işlerini hemen dene
  window.addEventListener('online', () => {
    if (!activeUid || !cloudModule) return;
    window.clearTimeout(cloudRetryTimer);
    cloudRetryTimer = undefined;
    if (cloudReadyUid !== activeUid) {
      void runFullCloudSync();
    } else if (dirtyWeeks.size > 0 || pendingDeletes.size > 0) {
      setCloudState('syncing');
      void flushScheduled();
    } else if (cloudState === 'error') {
      void runFullCloudSync();
    }
  });

  // Sekmeye geri dönüldüğünde (20 sn+) buluttaki değişiklikleri sessizce çek
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (!activeUid || !cloudModule || cloudReadyUid !== activeUid) return;
    if (fullSyncPromise || cloudFlushPromise || dirtyWeeks.size > 0 || pendingDeletes.size > 0) return;
    if (Date.now() - lastCloudSyncAt < 20_000) return;
    void runFullCloudSync();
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
    if (event.key !== STORAGE_KEY) return;
    if (event.newValue === null) {
      store = { version: 1, weeks: {} };
      lastSavedAt = null;
      if (selection) {
        selection = null;
        drag = null;
        cancelPreview();
      }
      renderWeekHeader();
      refreshBoardAndEditor();
      updateSaveState();
      updateMenuMeta();
      return;
    }
    try {
      const parsed = parseStore(JSON.parse(event.newValue), true);
      if (!parsed) return;
      store = parsed;
      const updated = store.updatedAt ? new Date(store.updatedAt) : null;
      lastSavedAt = updated && !Number.isNaN(updated.getTime()) ? updated : null;
      if (selection) {
        cancelPreview();
        deriveDraft(selection);
      }
      renderWeekHeader();
      refreshBoardAndEditor();
      updateSaveState();
      updateMenuMeta();
    } catch {
      /* bozuk bir yazma işlemini yok say */
    }
  });

  // Pencere odağını yitirince açık menüleri kapat
  window.addEventListener('blur', () => {
    closeMenu();
    closeAccountPopover();
    if (endMenuOpen) closeEndMenu(false);
  });
}

/* ------------------------------------------------------------------ */
/* Paylaşımlı haftalar: veri & yetki yardımcıları                      */
/* ------------------------------------------------------------------ */

function cloneCells(cells: Record<string, Cell>): Record<string, Cell> {
  const copy: Record<string, Cell> = {};
  for (const [key, cell] of Object.entries(cells)) copy[key] = { ...cell };
  return copy;
}

function roomIsBlank(room: SharedRoom): boolean {
  return !room.weekKey;
}

/** Paylaşımın görünen adı: özel başlık yoksa tarihli haftada "53. Hafta", boş haftada "Genel Hafta". */
function shareDisplayTitle(room: SharedRoom): string {
  if (room.title) return room.title;
  if (room.weekKey) return weekLabel(isoWeekNumber(parseKey(room.weekKey)));
  return t('share.defaultBlankTitle');
}

function activeSharedRoom(): SharedRoom | null {
  if (!IS_SHARED_PAGE || !activeShareId) return null;
  return sharedRooms[activeShareId] ?? null;
}

function currentCells(): Record<string, Cell> {
  const room = activeSharedRoom();
  return room ? room.cells : cellsOf();
}

/** Tahtanın bağlı olduğu pazartesi; tarihsiz genel haftada null döner. */
function boardMonday(): Date | null {
  const room = activeSharedRoom();
  if (room) return room.weekKey ? parseKey(room.weekKey) : null;
  return parseKey(weekKey);
}

function focusDayForRoom(room: SharedRoom): number {
  const today = (new Date().getDay() + 6) % 7;
  if (!room.weekKey) return today;
  return room.weekKey === currentWeekKey() ? today : 0;
}

function canEditActiveShared(): boolean {
  const room = activeSharedRoom();
  if (!room || !activeUid) return false;
  return room.ownerUid === activeUid || room.roles[activeUid] === 'editor';
}

function canEditBoard(): boolean {
  if (IS_SHARED_PAGE) return canEditActiveShared();
  return true;
}

function showReadOnlyNotice(): void {
  const now = performance.now();
  if (now - lastReadonlyNoticeAt < 2500) return;
  lastReadonlyNoticeAt = now;
  toast(t('share.toast.readonly'));
}

function sanitizeSharedRoom(raw: CloudSharedWeek): SharedRoom {
  let weekKeySafe = '';
  if (raw.weekKey) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw.weekKey) && !Number.isNaN(parseKey(raw.weekKey).getTime())) {
      weekKeySafe = ymd(startOfWeek(parseKey(raw.weekKey)));
    } else {
      weekKeySafe = currentWeekKey();
    }
  }
  const roles: Record<string, ShareRole> = { ...raw.roles };
  const members: Record<string, SharedMember> = {};
  for (const [uid, member] of Object.entries(raw.members)) {
    members[uid] = { ...member, role: roles[uid] ?? member.role };
  }
  const memberUids = [...raw.memberUids];
  for (const uid of memberUids) {
    if (!roles[uid]) roles[uid] = 'viewer';
    if (!members[uid]) {
      members[uid] = { uid, role: roles[uid], name: t('profile.defaultName'), email: '', photo: '', joinedAt: 0 };
    }
  }
  return {
    id: raw.id,
    ownerUid: raw.ownerUid,
    weekKey: weekKeySafe,
    title: (raw.title ?? '').trim().slice(0, 60),
    cells: sanitizeCells(raw.cells),
    updatedAt: raw.updatedAt || Date.now(),
    createdAt: raw.createdAt || raw.updatedAt || Date.now(),
    linkRole: raw.linkRole === 'editor' ? 'editor' : 'viewer',
    linkEnabled: raw.linkEnabled === true,
    memberUids,
    roles,
    members,
    updatedBy: raw.updatedBy,
  };
}

function ownedRoomsForWeek(key: string): SharedRoom[] {
  if (!activeUid || !key) return [];
  return Object.values(sharedRooms).filter((room) => room.ownerUid === activeUid && room.weekKey === key);
}

function updateSharedCountBadge(): void {
  const count = Object.keys(sharedRooms).length;
  navSharedCount.hidden = count === 0;
  navSharedCount.textContent = String(count);
}

function setActiveNav(): void {
  const current = IS_SHARED_PAGE ? 'shared' : 'planner';
  document.querySelectorAll<HTMLAnchorElement>('[data-nav]').forEach((link) => {
    const active = link.dataset.nav === current;
    link.classList.toggle('is-active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}

/**
 * Paylaşımlı tahtadaki değişikliği kaydeder. Kişisel "Hafta Tahtam" verisine hiç dokunmaz;
 * iki alan birbirinden tamamen bağımsızdır.
 */
function commitSharedRoomChange(room: SharedRoom): void {
  const stamp = Date.now();
  room.updatedAt = stamp;
  room.updatedBy = authUser?.name ?? '';
  sharedWriteError = '';
  updateSaveState();

  const mod = cloudModule;
  if (!mod || !activeUid) return;
  void mod.updateSharedWeekCells(room.id, cloneCells(room.cells), stamp, room.updatedBy).catch((error: unknown) => {
    sharedWriteError = friendlyShareError(error);
    updateSaveState();
    toast(t('share.toast.writeFailed'));
  });
}

/* ------------------------------------------------------------------ */
/* Paylaşımlı haftalar: canlı abonelik                                 */
/* ------------------------------------------------------------------ */

function stopSharedSubscription(): void {
  if (sharedUnsub) {
    try {
      sharedUnsub();
    } catch {
      /* abonelik zaten kapanmış olabilir */
    }
    sharedUnsub = null;
  }
  window.clearTimeout(sharedRetryTimer);
  sharedRetryTimer = undefined;
  sharedRooms = {};
  sharedLoaded = false;
  sharedLoadError = '';
}

function startSharedSubscription(uid: string): void {
  const mod = cloudModule;
  if (!mod || activeUid !== uid) return;
  if (sharedUnsub) {
    try {
      sharedUnsub();
    } catch {
      /* yoksay */
    }
    sharedUnsub = null;
  }
  window.clearTimeout(sharedRetryTimer);
  sharedRooms = {};
  sharedLoaded = false;
  sharedLoadError = '';
  updateSharedCountBadge();
  if (IS_SHARED_PAGE) renderSharedHub();

  sharedUnsub = mod.subscribeMySharedWeeks(
    uid,
    (weeks) => {
      if (activeUid !== uid) return;
      handleSharedRoomsSnapshot(weeks);
    },
    () => {
      if (activeUid !== uid) return;
      sharedLoadError = t('share.loadError');
      handleSharedRoomsChanged();
      scheduleSharedRetry(uid);
    },
  );
}

function scheduleSharedRetry(uid: string): void {
  window.clearTimeout(sharedRetryTimer);
  sharedRetryTimer = window.setTimeout(() => {
    sharedRetryTimer = undefined;
    if (activeUid !== uid || sharedLoaded) return;
    startSharedSubscription(uid);
  }, 6000);
}

function handleSharedRoomsSnapshot(rawRooms: Record<string, CloudSharedWeek>): void {
  const next: Record<string, SharedRoom> = {};
  for (const [id, raw] of Object.entries(rawRooms)) next[id] = sanitizeSharedRoom(raw);
  // Yeni katıldığımız/oluşturduğumuz paylaşım için gecikmiş boş bir anlık görüntü gelirse kısa süre koru.
  if (recentlyJoined && !next[recentlyJoined.id] && sharedRooms[recentlyJoined.id] && Date.now() - recentlyJoined.at < 6000) {
    next[recentlyJoined.id] = sharedRooms[recentlyJoined.id];
  } else if (recentlyJoined && next[recentlyJoined.id]) {
    recentlyJoined = null;
  }
  sharedRooms = next;
  sharedLoaded = true;
  sharedLoadError = '';
  window.clearTimeout(sharedRetryTimer);
  handleSharedRoomsChanged();
}

function resetSharedBoardSelection(closeEditor: boolean): void {
  selection = null;
  drag = null;
  lastTap = null;
  cancelPreview();
  if (endMenuOpen) closeEndMenu(false);
  draft = { title: '', cat: lastCategory, note: '' };
  if (closeEditor) renderEditor();
}

/** Paylaşım listesi, üyelikler veya oda verisi değiştiğinde hub'ı ve açık tahtayı tazeler. */
function handleSharedRoomsChanged(): void {
  updateSharedCountBadge();

  if (!IS_SHARED_PAGE) {
    updateSaveState();
    updateMenuMeta();
    return;
  }

  const joinGraceActive = Boolean(
    activeShareId && recentlyJoined && recentlyJoined.id === activeShareId && Date.now() - recentlyJoined.at < 6000,
  );
  if (activeShareId && !sharedRooms[activeShareId] && !joinGraceActive) {
    activeShareId = null;
    renamingShareId = null;
    editingCardShareId = null;
    shareSettingsOpen = false;
    recentlyJoined = null;
    resetSharedBoardSelection(true);
    toast(t('share.toast.removed'));
  }
  if (renamingShareId && renamingShareId !== activeShareId) renamingShareId = null;
  if (editingCardShareId && (!sharedRooms[editingCardShareId] || sharedRooms[editingCardShareId].ownerUid !== activeUid)) editingCardShareId = null;

  renderSharedHub();
  if (activeShareId && sharedRooms[activeShareId]) renderActiveSharedBoard({ initial: false });
  else applySharedLayout();
}

/* ------------------------------------------------------------------ */
/* Paylaşımlı haftalar: sayfa düzeni & tahta                           */
/* ------------------------------------------------------------------ */

function applySharedLayout(): void {
  if (!IS_SHARED_PAGE) return;
  sharedHub.hidden = false;

  const room = activeSharedRoom();
  const hasRoom = Boolean(room);
  boardSection.classList.toggle('is-shared-mode', hasRoom);
  boardSection.classList.toggle('is-blank-mode', Boolean(room && roomIsBlank(room)));
  boardHead.hidden = !hasRoom;
  boardToolbar.hidden = !hasRoom;
  boardFrame.hidden = !hasRoom;
  summarySection.hidden = !hasRoom;
  boardEyebrow.textContent = hasRoom
    ? t(room && roomIsBlank(room) ? 'board.eyebrow.blank' : 'board.eyebrow.shared')
    : t('board.eyebrow.personal');

  if (room) {
    const editable = canEditActiveShared();
    boardFrame.classList.toggle('is-readonly', !editable);
    readonlyHint.hidden = editable;
    boardToolbar.classList.toggle('is-readonly-toolbar', !editable);
  } else {
    boardFrame.classList.remove('is-readonly');
    readonlyHint.hidden = true;
    boardToolbar.classList.remove('is-readonly-toolbar');
  }
}

function renderActiveSharedBoard(options: { initial?: boolean } = {}): void {
  const room = activeSharedRoom();
  if (!room) {
    applySharedLayout();
    return;
  }

  const weekChanged = weekKey !== room.weekKey;
  if (weekChanged) {
    weekKey = room.weekKey;
    focusDay = focusDayForRoom(room);
    focusCell = { day: focusDay, slot: 0 };
    resetSharedBoardSelection(false);
  }

  const editable = canEditActiveShared();
  if (!editable && selection) {
    resetSharedBoardSelection(false);
    toast(t('share.toast.roleChangedToViewer'));
  }

  applySharedLayout();
  renderWeekHeader();

  if (options.initial || weekChanged) {
    drag = null;
    lastTap = null;
    renderBoard();
    renderEditor();
    updateSaveState();
    return;
  }

  // Canlı güncelleme: tahtayı tazele; açık düzenleyicideki taslak, imleç ve bitiş menüsü korunur.
  renderBoard();
  renderEditor({ live: true });
  if (endMenuOpen) positionEndMenu();
  updateSaveState();
}

function selectSharedWeek(shareId: string): void {
  if (!IS_SHARED_PAGE) return;
  const room = sharedRooms[shareId];
  if (!room) return;
  if (activeShareId === shareId) {
    scrollToBoard();
    return;
  }
  activeShareId = shareId;
  renamingShareId = null;
  editingCardShareId = null;
  shareSettingsOpen = false;
  resetSharedBoardSelection(false);
  weekKey = room.weekKey;
  focusDay = focusDayForRoom(room);
  focusCell = { day: focusDay, slot: 0 };
  renderSharedHub();
  renderActiveSharedBoard({ initial: true });
  scrollToBoard();
}

function openJoinedSharedRoom(room: SharedRoom, options: { openSettings?: boolean } = {}): void {
  sharedRooms[room.id] = room;
  activeShareId = room.id;
  recentlyJoined = { id: room.id, at: Date.now() };
  renamingShareId = null;
  editingCardShareId = null;
  shareSettingsOpen = Boolean(options.openSettings);
  resetSharedBoardSelection(false);
  weekKey = room.weekKey;
  focusDay = focusDayForRoom(room);
  focusCell = { day: focusDay, slot: 0 };
  renderSharedHub();
  renderActiveSharedBoard({ initial: true });
  scrollToBoard();
}

/* ------------------------------------------------------------------ */
/* Paylaşımlı haftalar: ortak yardımcılar                              */
/* ------------------------------------------------------------------ */

function friendlyShareError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  switch (code) {
    case 'auth/required':
      return t('share.toast.loginNeeded');
    case 'share/not-found':
      return t('share.err.notFound');
    case 'share/link-disabled':
      return t('share.err.linkDisabled');
    case 'permission-denied':
    case 'not-found':
      return t('share.err.invalid');
    case 'unavailable':
    case 'auth/network-request-failed':
      return t('share.err.network');
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return t('auth.err.popupClosed');
    case 'auth/popup-blocked':
      return t('auth.err.popupBlocked');
    case 'auth/unauthorized-domain':
      return t('auth.err.unauthorized');
    default: {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('yapılandırması eksik')) return t('auth.err.config');
      return t('share.err.generic');
    }
  }
}

function shareRoleFor(room: SharedRoom): ShareRole {
  if (!activeUid) return 'viewer';
  if (room.ownerUid === activeUid) return 'owner';
  return room.roles[activeUid] ?? 'viewer';
}

function roleShortLabel(role: ShareRole): string {
  return t(`share.role.${role}`);
}

function roleLongLabel(role: ShareRole): string {
  return t(`share.roleLong.${role}`);
}

function memberDisplayName(room: SharedRoom, uid: string): string {
  const member = room.members[uid];
  if (member?.name) return member.name;
  if (uid === authUser?.uid) return authUser.name;
  return t('profile.defaultName');
}

function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'G';
  const letters = words.slice(0, 2).map((word) => Array.from(word)[0] ?? '');
  return letters.join('').toLocaleUpperCase(getLocale());
}

function memberAvatarHtml(room: SharedRoom, uid: string): string {
  let hash = 0;
  for (let i = 0; i < uid.length; i++) hash = (hash * 31 + uid.charCodeAt(i)) >>> 0;
  const tone = hash % 6;
  return `<span class="sd-avatar avatar-tone-${tone}" aria-hidden="true">${escapeHtml(initialsOf(memberDisplayName(room, uid)))}</span>`;
}

function buildShareLink(shareId: string): string {
  const url = new URL('paylasim.html', window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('share', shareId);
  return url.href;
}

async function copyTextToClipboard(text: string, inputId: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* güvenli bağlam yoksa veya izin yoksa aşağıdaki yedeğe düş */
  }
  const input = document.getElementById(inputId) as HTMLInputElement | null;
  if (input) {
    input.focus();
    input.select();
    try {
      if (document.execCommand('copy')) return true;
    } catch {
      /* elle kopyalama kalır */
    }
  }
  const androidBridge = getAndroidBridge();
  if (androidBridge) {
    try {
      if (androidBridge.copyToClipboard(text)) return true;
    } catch {
      /* yoksay */
    }
  }
  return false;
}

async function copyShareLink(shareId: string, notify: boolean): Promise<void> {
  const ok = await copyTextToClipboard(buildShareLink(shareId), 'shareLinkInput');
  if (notify) toast(ok ? t('share.link.copied') : t('share.link.copyManual'));
}

function datedWeekOptions(): { key: string; label: string }[] {
  const nowKey = currentWeekKey();
  const nextKey = ymd(addDays(parseKey(nowKey), 7));
  const keys = new Set<string>([nowKey, nextKey, ...Object.keys(store.weeks)]);
  const valid = [...keys].filter((key) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
    const date = parseKey(key);
    return !Number.isNaN(date.getTime()) && ymd(startOfWeek(date)) === key;
  });
  valid.sort((a, b) => {
    if (a === nowKey) return -1;
    if (b === nowKey) return 1;
    return b.localeCompare(a);
  });
  return valid.map((key) => {
    const monday = parseKey(key);
    const count = Object.keys(cellsOf(key)).length;
    return {
      key,
      label: t('share.weeksOption', {
        week: weekLabel(isoWeekNumber(monday)),
        range: formatWeekRange(monday),
        extra: count > 0 ? t('share.weekCount', { count }) : t('share.weekEmpty'),
      }),
    };
  });
}

/* ------------------------------------------------------------------ */
/* Yeni paylaşım penceresi                                             */
/* ------------------------------------------------------------------ */

function sharePermFromForm(): ShareLinkRole {
  const checked = shareCreateForm.querySelector<HTMLInputElement>('input[name="sharePermission"]:checked');
  return checked?.value === 'viewer' ? 'viewer' : 'editor';
}

function syncShareCreateForm(): void {
  const blank = shareWeekSelect.value === BLANK_WEEK_VALUE;
  shareTitleField.hidden = !blank;
  if (blank) shareTitleInput.value = createTitleDraft;
  const perm = sharePermFromForm();
  if (blank) {
    shareCreateNote.textContent = t('share.create.note.blank');
  } else {
    shareCreateNote.textContent = t(perm === 'editor' ? 'share.create.note.editor' : 'share.create.note.viewer');
  }
}

function openCreateShareDialog(): void {
  if (!activeUid || !authUser) {
    toast(t('share.toast.loginNeeded'));
    return;
  }
  if (createShareBusy) return;
  createTitleDraft = t('share.defaultBlankTitle');
  const dated = datedWeekOptions();
  shareWeekSelect.innerHTML = `<option value="${BLANK_WEEK_VALUE}">${escapeHtml(t('share.blankOption'))}</option>${dated
    .map((option) => `<option value="${escapeHtml(option.key)}">${escapeHtml(option.label)}</option>`)
    .join('')}`;
  const nowKey = currentWeekKey();
  shareWeekSelect.value = dated.some((option) => option.key === nowKey) ? nowKey : BLANK_WEEK_VALUE;
  const editorRadio = shareCreateForm.querySelector<HTMLInputElement>('input[name="sharePermission"][value="editor"]');
  if (editorRadio) editorRadio.checked = true;
  shareCreateSubmit.disabled = false;
  shareCreateSubmit.textContent = t('share.create.submit');
  syncShareCreateForm();
  openDialog(shareCreateDialog);
}

async function createShareFromForm(): Promise<void> {
  if (!IS_SHARED_PAGE || createShareBusy) return;
  if (!authUser || !activeUid) {
    toast(t('share.toast.loginNeeded'));
    return;
  }

  const selectionValue = shareWeekSelect.value;
  const blank = selectionValue === BLANK_WEEK_VALUE;
  const weekKeyChoice = blank ? '' : selectionValue;
  const perm = sharePermFromForm();
  const title = blank
    ? createTitleDraft.trim().slice(0, 60) || t('share.defaultBlankTitle')
    : weekLabel(isoWeekNumber(parseKey(weekKeyChoice)));

  if (!blank) {
    const existing = ownedRoomsForWeek(weekKeyChoice)[0];
    if (existing) {
      closeDialog(shareCreateDialog);
      selectSharedWeek(existing.id);
      toast(t('share.toast.alreadyShared'));
      return;
    }
  }

  const mod = await ensureCloudModule().catch(() => null);
  if (!mod) {
    toast(t('share.err.network'));
    return;
  }

  createShareBusy = true;
  shareCreateSubmit.disabled = true;
  shareCreateSubmit.textContent = t('share.create.creating');
  try {
    // Kopyalama yalnızca burada, oluşturma anında yapılır; sonrasında iki hafta tamamen bağımsızdır.
    const raw = await mod.createSharedWeek({
      owner: authUser,
      weekKey: weekKeyChoice,
      title,
      cells: blank ? {} : cloneCells(cellsOf(weekKeyChoice)),
      linkRole: perm,
    });
    createShareBusy = false;
    shareCreateSubmit.disabled = false;
    shareCreateSubmit.textContent = t('share.create.submit');
    if (!activeUid) return;
    closeDialog(shareCreateDialog);
    const room = sanitizeSharedRoom(raw);
    openJoinedSharedRoom(room, { openSettings: true });
    const copied = await copyTextToClipboard(buildShareLink(room.id), 'shareLinkInput');
    toast(copied ? t('share.toast.copiedCreated') : t('share.toast.createdManual'));
  } catch (error) {
    createShareBusy = false;
    shareCreateSubmit.disabled = false;
    shareCreateSubmit.textContent = t('share.create.submit');
    toast(friendlyShareError(error));
  }
}

/* ------------------------------------------------------------------ */
/* Paylaşımlı haftalar: sade hub + detay                               */
/* ------------------------------------------------------------------ */

function sharedCardTone(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 33 + id.charCodeAt(i)) >>> 0;
  return ['pink', 'yellow', 'blue', 'green', 'lilac'][hash % 5] as string;
}

function renderSharedHub(): void {
  if (!IS_SHARED_PAGE) return;

  const signedIn = Boolean(authUser && activeUid);
  openCreateShareBtn.hidden = !signedIn;

  if (!authResolved && !activeUid && !sharedLoaded && !sharedLoadError) {
    sharedList.innerHTML = `<div class="shared-state shared-state-plain"><p>${escapeHtml(t('share.loading'))}</p></div>`;
    sharedDetail.hidden = true;
    sharedDetail.innerHTML = '';
    return;
  }

  if (!signedIn) {
    sharedList.innerHTML = `<div class="shared-state shared-state-guest">
      <span class="shared-state-icon" aria-hidden="true"><svg><use href="#i-users"></use></svg></span>
      <div class="shared-state-copy">
        <b>${escapeHtml(t('share.guest.title'))}</b>
        <p>${escapeHtml(t('share.guest.text'))}</p>
      </div>
      <button class="btn btn-ink" type="button" data-shared-action="signin">
        <svg class="account-google" aria-hidden="true"><use href="#i-google"></use></svg><span>${escapeHtml(t('share.guest.cta'))}</span>
      </button>
    </div>`;
    sharedDetail.hidden = true;
    sharedDetail.innerHTML = '';
    return;
  }

  if (sharedLoadError && !sharedLoaded) {
    sharedList.innerHTML = `<div class="shared-state shared-state-plain shared-state-error">
      <div class="shared-state-copy"><b>${escapeHtml(t('share.loadError'))}</b></div>
      <button class="btn btn-ghost" type="button" data-shared-action="retry-shared">${escapeHtml(t('share.retry'))}</button>
    </div>`;
    sharedDetail.hidden = true;
    sharedDetail.innerHTML = '';
    return;
  }

  const rooms = Object.values(sharedRooms).sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));

  if (rooms.length === 0) {
    sharedList.innerHTML = sharedLoaded
      ? `<div class="shared-state shared-state-empty">
          <span class="shared-state-icon" aria-hidden="true"><svg><use href="#i-link"></use></svg></span>
          <div class="shared-state-copy">
            <b>${escapeHtml(t('share.empty.title'))}</b>
            <p>${escapeHtml(t('share.empty.text'))}</p>
          </div>
          <button class="btn btn-ghost" type="button" data-shared-action="open-create">
            <svg aria-hidden="true"><use href="#i-plus"></use></svg><span>${escapeHtml(t('share.new'))}</span>
          </button>
        </div>`
      : `<div class="shared-state shared-state-plain"><p>${escapeHtml(t('share.loading'))}</p></div>`;
  } else {
    if (editingCardShareId) {
      const editingRoom = sharedRooms[editingCardShareId];
      if (!editingRoom || editingRoom.ownerUid !== activeUid) editingCardShareId = null;
    }
    sharedList.innerHTML = rooms
      .map((item) => {
        const role = shareRoleFor(item);
        const active = item.id === activeShareId;
        const sub = item.weekKey ? formatWeekRange(parseKey(item.weekKey)) : t('share.blankSub');
        const ownerName = memberDisplayName(item, item.ownerUid);
        const hours = Object.keys(item.cells).length;
        const isOwner = item.ownerUid === activeUid;
        const editingCard = isOwner && editingCardShareId === item.id;
        const titleText = shareDisplayTitle(item);
        const titleHtml = editingCard
          ? `<span class="share-card-title is-editing" contenteditable="true" role="textbox" spellcheck="false" aria-label="${escapeHtml(t('share.rename.inputAria'))}" data-card-title-edit="${escapeHtml(item.id)}">${escapeHtml(cardRenameDraft)}</span>`
          : `<span class="share-card-title">${escapeHtml(titleText)}</span>`;
        const cardInner = `<span class="share-card-head">
            ${titleHtml}
            <span class="role-pill role-${role}">${escapeHtml(roleShortLabel(role))}</span>
          </span>
          <span class="share-card-sub">${escapeHtml(sub)}</span>
          <span class="share-card-foot">
            <span class="share-card-meta">
              ${role === 'owner' ? '' : `<span class="share-owner">${escapeHtml(ownerName)}</span>`}
              <span><svg aria-hidden="true"><use href="#i-users"></use></svg>${escapeHtml(t(item.memberUids.length === 1 ? 'people.one' : 'share.people', { count: item.memberUids.length }))}</span>
              <span>${escapeHtml(t('share.weekHoursShort', { count: hours }))}</span>
            </span>
            <span class="share-live"><i aria-hidden="true"></i>${escapeHtml(t('share.live'))}</span>
          </span>`;
        const cardMain = editingCard
          ? `<div class="share-card-main is-editing">${cardInner}</div>`
          : `<button type="button" class="share-card-main" data-share-id="${escapeHtml(item.id)}" aria-pressed="${active}">${cardInner}</button>`;
        const editBtn = isOwner && !editingCard
          ? `<button type="button" class="share-card-edit" data-share-rename="${escapeHtml(item.id)}" aria-label="${escapeHtml(t('share.rename.cardAria', { name: titleText }))}" title="${escapeHtml(t('share.rename.button'))}"><svg aria-hidden="true"><use href="#i-pencil"></use></svg></button>`
          : '';
        return `<div class="share-card tone-${sharedCardTone(item.id)}${active ? ' is-active' : ''}${isOwner ? ' has-edit' : ''}${editingCard ? ' is-editing' : ''}">
          ${cardMain}
          ${editBtn}
        </div>`;
      })
      .join('');
  }

  const room = activeSharedRoom();
  if (room) renderSharedDetail(room);
  else {
    sharedDetail.hidden = true;
    sharedDetail.innerHTML = '';
  }
}

function renderSharedDetail(room: SharedRoom): void {
  const isOwner = room.ownerUid === activeUid;
  const myRole = shareRoleFor(room);
  const link = buildShareLink(room.id);
  const ownerName = memberDisplayName(room, room.ownerUid);

  const linkNote = !room.linkEnabled
    ? t('share.link.note.off')
    : room.linkRole === 'editor'
      ? t('share.link.note.editor')
      : t('share.link.note.viewer');

  const linkControl = room.linkEnabled || isOwner
    ? `<div class="sd-link-row">
        <input class="sd-link-input" id="shareLinkInput" type="text" readonly value="${escapeHtml(link)}" aria-label="${escapeHtml(t('share.link.aria'))}" spellcheck="false" />
        <button class="btn btn-ink sd-copy-btn" type="button" data-shared-action="copy" aria-label="${escapeHtml(t('share.link.copyAria'))}">
          <svg aria-hidden="true"><use href="#i-copy"></use></svg><span>${escapeHtml(t('share.link.copy'))}</span>
        </button>
      </div>`
    : `<p class="sd-link-off">${escapeHtml(linkNote)}</p>`;

  const settingsCol = isOwner
    ? `<div class="sd-col sd-col-settings">
        <span class="sd-label">${escapeHtml(t('share.settings.label'))}</span>
        <div class="sd-setting-line">
          <div class="sd-seg" role="group" aria-label="${escapeHtml(t('share.settings.groupAria'))}">
            <button type="button" class="sd-seg-btn${room.linkRole === 'viewer' ? ' is-active' : ''}" data-link-role="viewer" aria-pressed="${room.linkRole === 'viewer'}"><svg aria-hidden="true"><use href="#i-eye"></use></svg>${escapeHtml(t('share.settings.view'))}</button>
            <button type="button" class="sd-seg-btn${room.linkRole === 'editor' ? ' is-active' : ''}" data-link-role="editor" aria-pressed="${room.linkRole === 'editor'}"><svg aria-hidden="true"><use href="#i-pencil"></use></svg>${escapeHtml(t('share.settings.edit'))}</button>
          </div>
          <button type="button" class="sd-text-btn" data-link-toggle>${escapeHtml(t(room.linkEnabled ? 'share.link.turnOff' : 'share.link.turnOn'))}</button>
        </div>
        <p class="sd-link-note${room.linkEnabled ? '' : ' is-off'}">${escapeHtml(linkNote)}</p>
      </div>`
    : '';

  const ordered = [...room.memberUids].sort((a, b) => {
    if (a === room.ownerUid) return -1;
    if (b === room.ownerUid) return 1;
    return memberDisplayName(room, a).localeCompare(memberDisplayName(room, b), getLocale());
  });

  const membersHtml = ordered
    .map((uid) => {
      const role = room.roles[uid] ?? 'viewer';
      const name = memberDisplayName(room, uid);
      const isMe = uid === activeUid;
      const nameHtml = `<span class="sd-member-name">${escapeHtml(name)}${isMe ? ` <em>${escapeHtml(t('share.you'))}</em>` : ''}</span>`;
      let control = `<span class="sd-member-role-static">${escapeHtml(role === 'owner' ? t('share.people.owner') : roleShortLabel(role))}</span>`;
      if (isOwner && uid !== room.ownerUid) {
        control = `<select class="sd-member-role" data-member-role="${escapeHtml(uid)}" aria-label="${escapeHtml(t('share.people.memberRoleAria', { name }))}">
            <option value="editor"${role === 'editor' ? ' selected' : ''}>${escapeHtml(t('share.people.canEdit'))}</option>
            <option value="viewer"${role === 'viewer' ? ' selected' : ''}>${escapeHtml(t('share.people.canView'))}</option>
          </select>
          <button type="button" class="sd-remove" data-remove-member="${escapeHtml(uid)}" aria-label="${escapeHtml(t('share.people.removeAria', { name }))}" title="${escapeHtml(t('share.people.removeTitle'))}">
            <svg aria-hidden="true"><use href="#i-close"></use></svg>
          </button>`;
      }
      return `<div class="sd-member">${memberAvatarHtml(room, uid)}${nameHtml}${control}</div>`;
    })
    .join('');

  sharedDetail.hidden = false;
  sharedDetail.classList.toggle('is-settings-open', shareSettingsOpen);
  sharedDetail.innerHTML = `
    <div class="sd-head">
      <div class="sd-meta">
        <span class="sd-role-text role-${myRole}">${escapeHtml(roleLongLabel(myRole))}</span>
        ${isOwner ? '' : `<span class="sd-dot" aria-hidden="true">·</span><span>${escapeHtml(t('share.ownerLabel', { name: ownerName }))}</span>`}
      </div>
      <div class="sd-head-right">
        <span class="sd-live"><i aria-hidden="true"></i>${escapeHtml(t('share.liveConnected'))}</span>
        <button type="button" class="sd-settings-btn" id="sdSettingsToggle" data-shared-action="toggle-settings" aria-expanded="${shareSettingsOpen}" aria-controls="sdSettings">
          <svg aria-hidden="true"><use href="#i-settings"></use></svg><span>${escapeHtml(t('share.settings.button'))}</span>
        </button>
        ${isOwner
          ? `<button type="button" class="sd-delete-btn" data-shared-action="delete-share"><svg aria-hidden="true"><use href="#i-trash"></use></svg>${escapeHtml(t('share.delete.button'))}</button>`
          : `<button type="button" class="sd-delete-btn sd-leave-btn" data-shared-action="leave-share"><svg aria-hidden="true"><use href="#i-logout"></use></svg>${escapeHtml(t('share.leave.button'))}</button>`}
      </div>
    </div>
    <div class="sd-settings" id="sdSettings" aria-hidden="${String(!shareSettingsOpen)}"${shareSettingsOpen ? '' : ' inert'}>
      <div class="sd-settings-inner">
        <div class="sd-rows">
          <div class="sd-row sd-row-link${isOwner ? '' : ' sd-row-single'}">
            <div class="sd-col">
              <span class="sd-label">${escapeHtml(t('share.link.label'))}</span>
              ${linkControl}
            </div>
            ${settingsCol}
          </div>
          <div class="sd-row sd-row-people">
            <span class="sd-label">${escapeHtml(t('share.people.label'))} <span class="sd-count">${room.memberUids.length}</span></span>
            <div class="sd-members">${membersHtml}</div>
          </div>
        </div>
      </div>
    </div>`;
}

/* ------------------------------------------------------------------ */
/* Paylaşımlı haftalar: eylemler                                       */
/* ------------------------------------------------------------------ */

function clearShareParamFromUrl(): void {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('share')) return;
    url.searchParams.delete('share');
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    /* yoksay */
  }
}

function maybeShowInviteDialog(): void {
  if (!IS_SHARED_PAGE || !pendingShareId || activeUid || inviteDialogShown || !authResolved) return;
  inviteDialogShown = true;
  openDialog(inviteDialog);
}

function cancelPendingInvite(): void {
  inviteSigningIn = false;
  inviteDialogShown = false;
  pendingShareId = null;
  clearShareParamFromUrl();
  if (inviteDialog.open) closeDialog(inviteDialog);
}

async function consumePendingShare(): Promise<void> {
  const shareId = pendingShareId;
  if (!shareId || !IS_SHARED_PAGE || !activeUid || !authUser) return;
  const mod = cloudModule ?? (await ensureCloudModule().catch(() => null));
  if (!mod) return;

  pendingShareId = null;
  inviteDialogShown = false;
  clearShareParamFromUrl();
  if (inviteDialog.open) closeDialog(inviteDialog);

  try {
    const result = await mod.joinSharedWeek(shareId, {
      name: authUser.name,
      email: authUser.email,
      photo: authUser.photo,
    });
    if (!activeUid) return;
    const room = sanitizeSharedRoom(result.week);
    openJoinedSharedRoom(room);
    toast(result.joined ? t('share.toast.joined') : t('share.toast.opened'));
  } catch (error) {
    renderSharedHub();
    applySharedLayout();
    toast(friendlyShareError(error));
  }
}

function startRenameActiveShare(): void {
  const room = activeSharedRoom();
  if (!room || room.ownerUid !== activeUid) return;
  editingCardShareId = null;
  renamingShareId = room.id;
  renameDraft = shareDisplayTitle(room);
  renderWeekHeader();
  renderSharedHub();
  focusInlineTitle(boardTitle, true);
}

function cancelRenameActiveShare(): void {
  if (!renamingShareId) return;
  renamingShareId = null;
  renderWeekHeader();
}

async function saveActiveShareTitle(options: { fromBlur?: boolean } = {}): Promise<void> {
  const room = activeSharedRoom();
  const mod = cloudModule;
  if (!room || room.ownerUid !== activeUid || renamingShareId !== room.id) return;
  const raw = boardTitle.isContentEditable ? (boardTitle.textContent ?? '') : renameDraft;
  const title = raw.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!title) {
    toast(t('share.rename.empty'));
    if (options.fromBlur) {
      renamingShareId = null;
      renderWeekHeader();
    } else {
      window.requestAnimationFrame(() => focusInlineTitle(boardTitle, true));
    }
    return;
  }
  if (title === shareDisplayTitle(room)) {
    renamingShareId = null;
    renderWeekHeader();
    return;
  }
  if (!mod) {
    toast(t('share.err.network'));
    return;
  }
  const previous = room.title;
  room.title = title;
  renamingShareId = null;
  renderWeekHeader();
  renderSharedHub();
  try {
    await mod.updateShareTitle(room.id, title);
    toast(t('share.rename.done'));
  } catch (error) {
    room.title = previous;
    renderWeekHeader();
    renderSharedHub();
    toast(friendlyShareError(error));
  }
}

/* ---------- Paylaşım kartından doğrudan ad değiştirme ---------- */

function startCardRename(shareId: string): void {
  if (!IS_SHARED_PAGE) return;
  const room = sharedRooms[shareId];
  if (!room || room.ownerUid !== activeUid) return;
  if (renamingShareId) {
    renamingShareId = null;
    renderWeekHeader();
  }
  editingCardShareId = shareId;
  cardRenameDraft = shareDisplayTitle(room);
  renderSharedHub();
  const el = sharedList.querySelector<HTMLElement>('.share-card-title.is-editing');
  if (el) {
    el.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    focusInlineTitle(el, true);
  }
}

function cancelCardRename(): void {
  if (!editingCardShareId) return;
  editingCardShareId = null;
  renderSharedHub();
}

async function saveCardShareTitle(shareId: string, options: { fromBlur?: boolean } = {}): Promise<void> {
  if (!editingCardShareId || editingCardShareId !== shareId) return;
  const room = sharedRooms[shareId];
  const mod = cloudModule;
  if (!room || room.ownerUid !== activeUid) {
    editingCardShareId = null;
    renderSharedHub();
    return;
  }
  const el = sharedList.querySelector<HTMLElement>('.share-card-title.is-editing');
  const raw = el ? (el.textContent ?? '') : cardRenameDraft;
  const title = raw.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!title) {
    toast(t('share.rename.empty'));
    if (options.fromBlur) {
      editingCardShareId = null;
      renderSharedHub();
    } else if (el) {
      window.requestAnimationFrame(() => focusInlineTitle(el, true));
    }
    return;
  }
  if (title === shareDisplayTitle(room)) {
    editingCardShareId = null;
    renderSharedHub();
    return;
  }
  if (!mod) {
    toast(t('share.err.network'));
    return;
  }
  const previous = room.title;
  room.title = title;
  editingCardShareId = null;
  renderSharedHub();
  if (activeShareId === shareId) renderWeekHeader();
  try {
    await mod.updateShareTitle(room.id, title);
    toast(t('share.rename.done'));
  } catch (error) {
    room.title = previous;
    renderSharedHub();
    if (activeShareId === shareId) renderWeekHeader();
    toast(friendlyShareError(error));
  }
}

/** Paylaşım ayarlarını (bağlantı, izin, kişiler) aşağı kayarak açılan panelde gösterir/gizler. */
function toggleShareSettings(): void {
  const panel = document.getElementById('sdSettings');
  const btn = document.getElementById('sdSettingsToggle');
  if (!panel || !btn || !activeSharedRoom()) return;
  shareSettingsOpen = !shareSettingsOpen;
  sharedDetail.classList.toggle('is-settings-open', shareSettingsOpen);
  panel.toggleAttribute('inert', !shareSettingsOpen);
  panel.setAttribute('aria-hidden', String(!shareSettingsOpen));
  btn.setAttribute('aria-expanded', String(shareSettingsOpen));
}

function confirmLeaveActiveShare(): void {
  const room = activeSharedRoom();
  if (!room || room.ownerUid === activeUid) return;
  const title = shareDisplayTitle(room);
  const sub = room.weekKey ? formatWeekRange(parseKey(room.weekKey)) : t('share.blankSub');
  openConfirm({
    eyebrow: t('share.leave.eyebrow'),
    title: t('share.leave.title'),
    text: t('share.leave.text', { title, sub }),
    confirmLabel: t('share.leave.confirm'),
    onConfirm: leaveActiveShare,
  });
}

async function leaveActiveShare(): Promise<void> {
  const room = activeSharedRoom();
  const mod = cloudModule;
  if (!room || !mod || room.ownerUid === activeUid) return;
  try {
    await mod.leaveSharedWeek(room.id);
    delete sharedRooms[room.id];
    activeShareId = null;
    recentlyJoined = null;
    renamingShareId = null;
    editingCardShareId = null;
    shareSettingsOpen = false;
    resetSharedBoardSelection(false);
    renderSharedHub();
    applySharedLayout();
    updateSharedCountBadge();
    updateSaveState();
    toast(t('share.leave.done'));
  } catch (error) {
    toast(friendlyShareError(error));
  }
}

function confirmDeleteActiveShare(): void {
  const room = activeSharedRoom();
  if (!room || room.ownerUid !== activeUid) return;
  const title = shareDisplayTitle(room);
  const sub = room.weekKey ? formatWeekRange(parseKey(room.weekKey)) : t('share.blankSub');
  openConfirm({
    eyebrow: t('share.delete.eyebrow'),
    title: t('share.delete.title'),
    text: t('share.delete.text', { title, sub }),
    confirmLabel: t('share.delete.confirm'),
    onConfirm: deleteActiveShare,
  });
}

async function deleteActiveShare(): Promise<void> {
  const room = activeSharedRoom();
  const mod = cloudModule;
  if (!room || !mod || room.ownerUid !== activeUid) return;
  try {
    await mod.deleteSharedWeek(room.id);
    delete sharedRooms[room.id];
    activeShareId = null;
    recentlyJoined = null;
    renamingShareId = null;
    shareSettingsOpen = false;
    resetSharedBoardSelection(false);
    renderSharedHub();
    applySharedLayout();
    updateSharedCountBadge();
    updateSaveState();
    toast(t('share.delete.done'));
  } catch (error) {
    toast(friendlyShareError(error));
  }
}

async function setActiveShareLinkRole(value: string | undefined): Promise<void> {
  const room = activeSharedRoom();
  const mod = cloudModule;
  if (!room || !mod || room.ownerUid !== activeUid) return;
  const next: ShareLinkRole = value === 'editor' ? 'editor' : 'viewer';
  if (room.linkRole === next) return;
  const previous = room.linkRole;
  room.linkRole = next;
  renderSharedHub();
  try {
    await mod.updateShareLinkSettings(room.id, { linkRole: next });
    toast(t(next === 'editor' ? 'share.toast.linkEditor' : 'share.toast.linkViewer'));
  } catch (error) {
    room.linkRole = previous;
    renderSharedHub();
    toast(friendlyShareError(error));
  }
}

async function toggleActiveShareLink(): Promise<void> {
  const room = activeSharedRoom();
  const mod = cloudModule;
  if (!room || !mod || room.ownerUid !== activeUid) return;
  const previous = room.linkEnabled;
  room.linkEnabled = !previous;
  renderSharedHub();
  try {
    await mod.updateShareLinkSettings(room.id, { linkEnabled: room.linkEnabled });
    toast(t(room.linkEnabled ? 'share.toast.linkOpened' : 'share.toast.linkClosed'));
  } catch (error) {
    room.linkEnabled = previous;
    renderSharedHub();
    toast(friendlyShareError(error));
  }
}

async function setActiveShareMemberRole(uid: string, role: ShareLinkRole): Promise<void> {
  const room = activeSharedRoom();
  const mod = cloudModule;
  if (!room || !mod || room.ownerUid !== activeUid || !uid || uid === room.ownerUid) return;
  const previousRole = room.roles[uid];
  if (!previousRole || previousRole === 'owner' || previousRole === role) {
    renderSharedHub();
    return;
  }
  room.roles[uid] = role;
  if (room.members[uid]) room.members[uid].role = role;
  renderSharedHub();
  try {
    await mod.updateShareMemberRole(room.id, uid, role);
    toast(t(role === 'editor' ? 'share.toast.memberEditor' : 'share.toast.memberViewer', { name: memberDisplayName(room, uid) }));
  } catch (error) {
    room.roles[uid] = previousRole;
    if (room.members[uid]) room.members[uid].role = previousRole;
    renderSharedHub();
    toast(friendlyShareError(error));
  }
}

async function removeActiveShareMember(uid: string): Promise<void> {
  const room = activeSharedRoom();
  const mod = cloudModule;
  if (!room || !mod || room.ownerUid !== activeUid || !uid || uid === room.ownerUid) return;
  const name = memberDisplayName(room, uid);
  const previousMembers = { ...room.members };
  const previousRoles = { ...room.roles };
  const previousUids = [...room.memberUids];
  if (!previousUids.includes(uid)) return;

  room.memberUids = room.memberUids.filter((memberUid) => memberUid !== uid);
  delete room.members[uid];
  delete room.roles[uid];
  renderSharedHub();
  try {
    await mod.removeShareMember(room.id, uid);
    toast(t('share.toast.memberRemoved', { name }));
  } catch (error) {
    room.members = previousMembers;
    room.roles = previousRoles;
    room.memberUids = previousUids;
    renderSharedHub();
    toast(friendlyShareError(error));
  }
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

/** Dil değiştiğinde tüm dinamik arayüzü geçerli dille yeniden çizer. */
function refreshLanguage(): void {
  if (endMenuOpen) closeEndMenu(false);
  refreshLocaleData();
  applyI18n(document);
  initTheme();
  yearEl.textContent = String(new Date().getFullYear());
  buildCategories();
  buildSuggestions();
  renderAuthUI();
  updateMenuMeta();

  if (IS_SHARED_PAGE) {
    renderSharedHub();
    if (activeSharedRoom()) renderActiveSharedBoard({ initial: true });
    else applySharedLayout();
    updateSaveState();
    return;
  }

  // Kişisel sayfa: seçili aralıktaki taslak korunur; yalnızca etiketler ve kategori adları yenilenir.
  boardEyebrow.textContent = t('board.eyebrow.personal');
  renderWeekHeader();
  renderBoard();
  renderEditor({ live: true });
  updateSaveState();
}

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
  window.addEventListener('weekkit:langchange', refreshLanguage);
  applyI18n(document);
  initTheme();
  yearEl.textContent = String(new Date().getFullYear());
  setActiveNav();
  updateSharedCountBadge();
  renderAuthUI();
  initMobileEdge();

  if (IS_SHARED_PAGE) {
    applySharedLayout();
    renderSharedHub();
    updateMenuMeta();

    // Paylaşım sayfası açılır açılmaz bağlantıyı kur (davet bağlantısı bekliyorsa gecikmesin).
    void ensureCloudModule()
      .then((mod) => mod.preloadGoogleIdentity())
      .catch(() => {
        authResolved = true;
        sharedLoadError = t('share.loadError');
        renderSharedHub();
        applySharedLayout();
        if (pendingShareId) {
          pendingShareId = null;
          clearShareParamFromUrl();
          toast(t('share.err.network'));
        }
      });

    if (invalidIncomingShare) {
      clearShareParamFromUrl();
      window.setTimeout(() => toast(t('share.err.invalid')), 600);
    }
    return;
  }

  boardEyebrow.textContent = t('board.eyebrow.personal');
  renderWeekHeader();
  refreshBoardAndEditor();
  updateSaveState();
  updateMenuMeta();
  scheduleCloudInit();

  if (loginRequested) {
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('login');
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    } catch {
      /* yoksay */
    }
    window.setTimeout(() => openAccountPopover(), 450);
  }

  if (syncRequested) {
    pendingSyncToast = true;
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('sync');
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    } catch {
      /* yoksay */
    }
  }

  if (loaded.error) {
    window.setTimeout(() => toast(t('toast.corrupt')), 500);
  }
}

init();
