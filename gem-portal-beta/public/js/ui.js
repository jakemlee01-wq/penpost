// Shared UI: safe HTML templating, formatting, icons and small components.
import { S, lab, companyOf } from './store.js';

// ---------- templating (everything interpolated is escaped unless it came from html``) ----------
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const show = (v) => (v == null || v === false ? '' : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(show).join('') : esc(v));
export const html = (str, ...vals) => new Raw(str.reduce((a, s, i) => a + s + (i < vals.length ? show(vals[i]) : ''), ''));
export const raw = (s) => new Raw(s);

// ---------- app-wide UI registries (filled by page modules, used by app.js) ----------
export const ACT = {};    // click actions: data-act="name" data-arg="..."
export const FORMS = {};  // form submits: data-form="name"
export const U = { flash: null, co: {} };  // screen state that is not saved: filters, selections, open panels
export const VERSION = document.documentElement.dataset.version || 'b';
export const isB = VERSION === 'b';
export const route = { path: '/', parts: [], query: {} };
let _render = () => {};
export function setRenderer(fn) { _render = fn; }
export function rerender() { _render(); }
export function go(hash) { if (location.hash === hash) rerender(); else location.hash = hash; }

// ---------- formatting ----------
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const parse = (iso) => { const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
export const fDate = (iso) => { const d = parse(iso); return `${MON[d.getMonth()]} ${d.getDate()}`; };
export const fDateY = (iso) => { const d = parse(iso); return `${MON[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`; };
export const fDateLong = (iso) => { const d = parse(iso); return `${DAY[d.getDay()]}, ${MONTH[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`; };
export const fDayShort = (iso) => { const d = parse(iso); return `${DAY[d.getDay()].slice(0, 3)}, ${MON[d.getMonth()]} ${d.getDate()}`; };
export const fMon = (iso) => MON[parse(iso).getMonth()].toUpperCase();
export const fDay = (iso) => String(parse(iso).getDate());
export const fMonthYear = (iso) => { const d = parse(iso); return `${MONTH[d.getMonth()]} ${d.getFullYear()}`; };
function clock(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return { t: `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')}`, ap: h < 12 ? 'am' : 'pm' };
}
export const fTime = (hhmm) => { const c = clock(hhmm); return `${c.t} ${c.ap}`; };
export function fTimeRange(a, b) {
  const x = clock(a), y = clock(b);
  return x.ap === y.ap ? `${x.t} to ${y.t} ${y.ap}` : `${x.t} ${x.ap} to ${y.t} ${y.ap}`;
}
export const money = (n) => '$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 0 });
export const money2 = (n) => '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function fPay(p) {
  if (p.unit === 'hour') return p.min === p.max ? `$${p.min}/hr` : `$${p.min} to $${p.max}/hr`;
  return `$${p.min.toLocaleString('en-US')} to $${p.max.toLocaleString('en-US')}`;
}
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;

// ---------- icons (simple line drawings) ----------
const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
  jobs: '<rect x="3" y="7" width="18" height="13" rx="1.5"/><path d="M9 7V4h6v3M3 12.5h18"/>',
  events: '<rect x="3" y="5" width="18" height="16" rx="1.5"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  members: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><circle cx="17.5" cy="9" r="2.5"/><path d="M16.5 14.2c2.9.3 5 2.3 5 5.8"/>',
  profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>',
  dashboard: '<rect x="3" y="3" width="7.5" height="7.5" rx="1"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1"/>',
  post: '<rect x="3" y="3" width="18" height="18" rx="1.5"/><path d="M12 8v8M8 12h8"/>',
  inbox: '<path d="M3 13.5 6 4h12l3 9.5V20H3z"/><path d="M3 13.5h5l1.5 3h5l1.5-3h5"/>',
  company: '<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M9.5 21v-4h5v4M8 7h2M14 7h2M8 11h2M14 11h2"/>',
  overview: '<path d="M4 20V11M10 20V5M16 20v-7M2.5 20.5h19"/>',
  revenue: '<circle cx="12" cy="12" r="9"/><path d="M15 9.3c-.6-1.1-1.7-1.8-3-1.8-1.7 0-3 .9-3 2.2 0 3 6 1.6 6 4.6 0 1.3-1.3 2.2-3 2.2-1.4 0-2.6-.7-3.1-1.9M12 6v1.5M12 16.5V18"/>',
  forms: '<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="1.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  save: '<path d="M6 3h12v18l-6-4.2L6 21z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
  filter: '<path d="M3 6h18M6 12h12M10 18h4"/>',
  pin: '<path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  back: '<path d="M15 5 8 12l7 7"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  menu: '<path d="M3 6h18M3 12h18M9 18h12"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M2.5 10h19M6 15h4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  out: '<path d="M15 4h4v16h-4M10 16l4-4-4-4M14 12H4"/>',
};
export const icon = (name, size = 20, cls = '') => raw(`<svg class="ic ${cls}" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`);

// ---------- components ----------
export const wm = (fn, cls = '') => html`<span class="wm ${cls}"><b>gem</b><span>${fn}</span></span>`;
export const chip = (t, kind = '') => html`<span class="chip ${kind}">${t}</span>`;
export const chips = (list, kind = '') => html`<span class="chips">${list.map((t) => chip(t, kind))}</span>`;
export const tchips = (ids, kind = '') => chips(ids.map(lab), kind);
export function avatar(p, size = 48) {
  if (p && p.photo) return html`<img class="av" src="${p.photo.startsWith('data:') ? p.photo : '/' + p.photo}" alt="${p.name}" width="${size}" height="${size}" style="width:${size}px;height:${size}px">`;
  return html`<span class="av av--i" aria-hidden="true" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.36)}px">${(p && p.initials) || '?'}</span>`;
}
export function mono(c, size = 44) {
  if (typeof c === 'string') c = companyOf(c);
  return html`<span class="mono" role="img" aria-label="${c.name} logo" style="width:${size}px;height:${size}px;border-radius:${Math.round(size * 0.22)}px;background:${c.color};font-size:${Math.round(size * 0.44)}px">${c.monogram}</span>`;
}
export const pill = (status) => html`<span class="pill pill--${status}">${status[0].toUpperCase() + status.slice(1)}</span>`;
export const eyebrow = (t, light = false) => html`<div class="eyebrow ${light ? 'eyebrow--light' : ''}"><span></span>${t}</div>`;
export const btn = (t, href, kind = 'primary', extra = '') => html`<a class="btn btn--${kind} ${extra}" href="${href}">${t}</a>`;
export const back = (t, href) => html`<a class="backlink" href="${href}">${icon('back', 18)}${t}</a>`;
export function field(id, label, control, opts = {}) {
  return html`<div class="field"><label for="${id}">${label}${opts.optional ? html` <em>(optional)</em>` : ''}${opts.private ? html` <span class="private">${icon('lock', 13)}Private</span>` : ''}</label>${control}${opts.hint ? html`<p class="hint">${opts.hint}</p>` : ''}${opts.error ? html`<p class="err" role="alert">${opts.error}</p>` : ''}</div>`;
}
export const input = (id, attrs = {}) => html`<input id="${id}" name="${attrs.name || id}" type="${attrs.type || 'text'}" ${raw(Object.entries(attrs).filter(([k]) => !['name', 'type'].includes(k)).map(([k, v]) => v === true ? k : v === false || v == null ? '' : `${k}="${esc(v)}"`).join(' '))}>`;
export function select(id, options, value, attrs = {}) {
  return html`<select id="${id}" name="${attrs.name || id}" ${raw(Object.entries(attrs).filter(([k]) => k !== 'name').map(([k, v]) => `${k}="${esc(v)}"`).join(' '))}>${options.map((o) => {
    const [v, t] = Array.isArray(o) ? o : [o, o];
    return html`<option value="${v}" ${v === value ? raw('selected') : ''}>${t}</option>`;
  })}</select>`;
}
export function checkChips(name, items, selected = [], type = 'checkbox') {
  return html`<div class="cchips">${items.map(([v, t]) => html`<label class="cchip"><input type="${type}" name="${name}" value="${v}" ${selected.includes(v) ? raw('checked') : ''}><span>${t}</span></label>`)}</div>`;
}
export const privateNote = () => html`<p class="private-note">${icon('lock', 14)}Only you and GEM &amp; Co. see this.</p>`;
export function statTile(label, value, sub = '', dark = false) {
  return html`<div class="stat ${dark ? 'stat--dark' : ''}"><p class="stat__l">${label}</p><p class="stat__v">${value}</p>${sub ? html`<p class="stat__s">${sub}</p>` : ''}</div>`;
}
export function flash() {
  if (!U.flash) return '';
  const f = U.flash; U.flash = null;
  return html`<div class="flash" role="status">${icon('check', 18)}${f}</div>`;
}
export const logo = (href = '#/', light = false) => html`<a class="logo ${light ? 'logo--light' : ''}" href="${href}" aria-label="GEM &amp; Co. home"><b>GEM</b><i>&amp;</i><b>Co.</b></a>`;
