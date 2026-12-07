// Router, render loop and event wiring.
import { init, S } from './store.js';
import { viewer, can, homeFor } from './perm.js';
import { html, raw, U, ACT, FORMS, route, setRenderer, isB, flash, go, btn } from './ui.js';
import * as Site from './site.js';
import * as P from './portal.js';
import * as E from './employer.js';
import * as A from './admin.js';

const site = (cur, fn) => (params) => html`${Site.siteHeader(cur)}<main id="main">${flash()}${fn(params)}</main>${Site.siteFooter()}`;
const bare = (fn) => (params) => html`${flash()}${fn(params)}`;

// [pattern, render, rule needed, version]
const ROUTES = [
  ['/', site('home', Site.pageHome)], ['/coach', site('coach', Site.pageCoach)], ['/collective', site('collective', Site.pageCollective)],
  ['/consult', site('consult', Site.pageConsult)], ['/about', site('about', Site.pageAbout)], ['/contact', site('contact', (p) => Site.pageContact(route.query))],
  ['/career', site('career', Site.pageCareer), null, 'b'], ['/serv', site('serv', Site.pageServ), null, 'b'],
  ['/login', bare(P.pageLogin), null, 'b'], ['/join', bare(P.pageJoin), null, 'b'], ['/join/employer', bare(P.pageJoinEmployer), null, 'b'],
  ['/jobs', P.pageJobs, 'browse_jobs', 'b'], ['/jobs/:id', (p) => P.pageJob(p.id), 'browse_jobs', 'b'],
  ['/events', P.pageEvents, 'browse_events', 'b'], ['/events/:id', (p) => P.pageEvent(p.id), 'browse_events', 'b'],
  ['/home', P.pageMemberHome, 'member_portal', 'b'], ['/profile', P.pageProfile, 'member_portal', 'b'],
  ['/members', P.pageMembers, 'member_portal', 'b'], ['/members/:id', (p) => P.pageMember(p.id), 'member_portal', 'b'],
  ['/employer', E.pageDashboard, 'employer_portal', 'b'], ['/employer/company', E.pageCompany, 'employer_portal', 'b'],
  ['/employer/post', E.pagePost, 'post_job', 'b'], ['/employer/plan', E.pagePlan, 'post_job', 'b'], ['/employer/checkout', E.pageCheckout, 'post_job', 'b'],
  ['/employer/receipt/:id', (p) => E.pageReceipt(p.id), 'employer_portal', 'b'], ['/employer/applicants', E.pageApplicants, 'manage_applicants', 'b'],
  ['/admin', A.pageOverview, 'admin', 'b'], ['/admin/members', A.pageAdmMembers, 'admin', 'b'], ['/admin/jobs', A.pageAdmJobs, 'admin', 'b'],
  ['/admin/events', A.pageAdmEvents, 'admin', 'b'], ['/admin/revenue', A.pageAdmRevenue, 'admin_revenue', 'b'], ['/admin/submissions', A.pageSubmissions, 'submissions', 'b'],
];

function match(path) {
  for (const [pat, fn, rule, ver] of ROUTES) {
    if (ver && ver !== (isB ? 'b' : 'a')) continue;
    const a = pat.split('/'), b = path.split('/');
    if (a.length !== b.length) continue;
    const params = {};
    if (a.every((seg, i) => (seg.startsWith(':') ? ((params[seg.slice(1)] = decodeURIComponent(b[i])), true) : seg === b[i]))) return { fn, rule, params };
  }
  return null;
}

function parseHash() {
  const h = location.hash.startsWith('#/') ? location.hash.slice(1) : '/';
  const [path, qs] = h.split('?');
  route.path = path.replace(/\/+$/, '') || '/';
  route.rawQuery = qs || '';
  route.query = Object.fromEntries(new URLSearchParams(qs || ''));
}

const app = document.getElementById('app');
let lastPath = null;
const PAGE_FLAGS = ['menuOpen', 'orgOpen', 'acctOpen', 'contactDone', 'contactErr', 'contactVals', 'nlDone', 'nlError', 'servOpen', 'servDone', 'servErr',
  'ticketFor', 'ticketReceipt', 'job', 'app', 'editProfile', 'editCompany', 'profErr', 'coErr', 'postErr', 'loginErr', 'joinErr', 'jeErr', 'confirmReset', 'fOpen', 'newPhoto'];

function render() {
  parseHash();
  const changed = route.path !== lastPath;
  if (changed) { for (const k of PAGE_FLAGS) delete U[k]; U.co = {}; }
  const m = match(route.path);
  let out;
  if (!m) out = site('', Site.pageNotFound)();
  else if (m.rule && !can(m.rule)) {
    const v = viewer();
    if (v.role === 'visitor') { location.replace(`#/login?next=${encodeURIComponent('#' + route.path + (route.rawQuery ? '?' + route.rawQuery : ''))}`); return; }
    out = site('', () => [html`<section class="sec sec--top"><div class="wrap stack16"><h1 class="h1">This part of GEM &amp; Co. is for another kind of account.</h1><p class="body">You are signed in as ${v.account.name}.</p><div class="btns">${btn('Go to my home', homeFor(v))}</div></div></section>`])();
  } else out = m.fn(m.params);
  // keep focus and caret in a field that triggered a re-render (search boxes, filters)
  const ae = document.activeElement;
  const keep = ae && ae.id && !changed ? { id: ae.id, s: ae.selectionStart, e: ae.selectionEnd } : null;
  const y = window.scrollY;
  app.innerHTML = String(out || '');
  document.body.dataset.route = route.path;
  if (changed) {
    lastPath = route.path;
    const target = route.query.s && document.getElementById(route.query.s);
    if (target) requestAnimationFrame(() => target.scrollIntoView({ block: 'start' }));
    else window.scrollTo(0, 0);
    const h1 = app.querySelector('h1');
    document.title = `${h1 ? h1.textContent.trim() + ' · ' : ''}GEM & Co.`;
  } else window.scrollTo(0, y);
  if (keep) {
    const el = document.getElementById(keep.id);
    if (el) { el.focus({ preventScroll: true }); try { if (keep.s != null) el.setSelectionRange(keep.s, keep.e); } catch (e) { /* not a text field */ } }
  }
}
setRenderer(render);

// ---------- events ----------
document.addEventListener('click', (ev) => {
  const a = ev.target.closest('a[href^="#"]');
  if (a && !a.getAttribute('href').startsWith('#/')) {
    const id = a.getAttribute('href').slice(1);
    const el = id && document.getElementById(id);
    if (el) { ev.preventDefault(); U.menuOpen = false; el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    return;
  }
  const t = ev.target.closest('[data-act]');
  if (t && ACT[t.dataset.act]) { ev.preventDefault(); ACT[t.dataset.act](t.dataset.arg, t); return; }
  if (!ev.target.closest('.nav__drop') && U.orgOpen) { U.orgOpen = false; render(); }
  if (!ev.target.closest('.ph__r') && U.acctOpen) { U.acctOpen = false; render(); }
});
document.addEventListener('submit', (ev) => {
  const f = ev.target.closest('form[data-form]');
  if (!f) return;
  ev.preventDefault();
  const fn = FORMS[f.dataset.form];
  if (fn) fn(new FormData(f), f);
});
function setFilter(el) {
  const [scope, key] = el.dataset.filter.split('.');
  U[scope] = U[scope] || {};
  U[scope][key] = el.value;
  if (scope === 'jobs') U.job = null;
  render();
}
document.addEventListener('input', (ev) => {
  const el = ev.target;
  if (el.matches('input[data-filter]')) setFilter(el);
  if (el.matches('[data-cardnum]')) {
    const digits = el.value.replace(/\D/g, '').slice(0, 16);
    const amex = /^3[47]/.test(digits);
    el.value = amex ? digits.replace(/^(\d{0,4})(\d{0,6})(\d{0,5}).*/, (m, a, b, c) => [a, b, c].filter(Boolean).join(' ')) : digits.replace(/(\d{4})(?=\d)/g, '$1 ');
    const b = el.parentElement.querySelector('[data-brand]');
    if (b) b.textContent = digits ? (amex ? 'Amex' : /^4/.test(digits) ? 'Visa' : /^(5[1-5]|2[2-7])/.test(digits) ? 'Mastercard' : /^6(011|5)/.test(digits) ? 'Discover' : '') : '';
  }
  if (el.matches('[data-expiry]') && ev.inputType !== 'deleteContentBackward') {
    const d = el.value.replace(/\D/g, '').slice(0, 4);
    el.value = d.length > 2 ? `${d.slice(0, 2)} / ${d.slice(2)}` : d;
  }
});
document.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.matches('select[data-filter]')) setFilter(el);
  if (el.matches('[data-change]') && ACT[el.dataset.change]) ACT[el.dataset.change](el.value, el);
  if (el.matches('[data-photo]') && el.files && el.files[0]) {
    const r = new FileReader();
    r.onload = () => {
      const img = new Image();
      img.onload = () => {
        const s = 240, c = document.createElement('canvas');
        c.width = s; c.height = s;
        const k = Math.min(img.width, img.height);
        c.getContext('2d').drawImage(img, (img.width - k) / 2, (img.height - k) / 2, k, k, 0, 0, s, s);
        U.newPhoto = c.toDataURL('image/jpeg', 0.82);
        const row = el.closest('.photorow');
        const old = row && row.querySelector('.av');
        if (old) old.outerHTML = `<img class="av" src="${U.newPhoto}" alt="New photo" width="80" height="80" style="width:80px;height:80px">`;
      };
      img.src = r.result;
    };
    r.readAsDataURL(el.files[0]);
  }
});
window.addEventListener('hashchange', render);
let wide = window.matchMedia('(min-width: 900px)').matches;
window.addEventListener('resize', () => { const w = window.matchMedia('(min-width: 900px)').matches; if (w !== wide) { wide = w; render(); } });

init().then(render).catch((e) => {
  app.innerHTML = '<main class="wrap sec"><h1 class="h1">We could not load GEM &amp; Co.</h1><p class="body">Refresh the page to try again.</p></main>';
  console.error(e);
});
