// Browser-side data store. Seeds from /data/*.json, keeps every change in localStorage.
const KEY = 'gem-beta-db-v1';
const SKEY = 'gem-beta-session-v1';
const FILES = ['taxonomy', 'members', 'companies', 'accounts', 'jobs', 'events', 'applications', 'rsvps', 'payments', 'submissions'];

export const S = { db: null, session: { account: null, draft: null } };

// ---------- dates ----------
export function todayISO() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).toISOString().slice(0, 10);
}
export function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}
export function daysBetween(a, b) {
  const pa = a.split('-').map(Number), pb = b.split('-').map(Number);
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000);
}
function nowStamp() { return new Date().toISOString(); }

// fields that hold a date, per collection; used for seeding and for keeping dates relative to today
const DATE_FIELDS = {
  members: ['joined'], jobs: ['posted'], events: ['date'], applications: ['applied', 'status_changed'],
  rsvps: ['created'], payments: ['paid'], submissions: ['submitted_day'],
};

async function loadSeed() {
  const base = new URL('/data/', location.origin);
  const raw = {};
  await Promise.all(FILES.map(async (f) => {
    const r = await fetch(new URL(f + '.json', base), { cache: 'no-store' });
    raw[f] = await r.json();
  }));
  const t = todayISO();
  const back = (n) => addDays(t, -n);
  const db = {
    anchor: t,
    taxonomy: raw.taxonomy,
    members: raw.members.map(({ joined_days_ago, ...m }) => ({ ...m, joined: back(joined_days_ago) })),
    companies: raw.companies,
    accounts: raw.accounts,
    jobs: raw.jobs.map(({ posted_days_ago, ...j }) => ({ ...j, posted: back(posted_days_ago) })),
    events: raw.events.map(({ starts_in_days, ...e }) => ({ ...e, date: addDays(t, starts_in_days) })),
    applications: raw.applications.map(({ applied_days_ago, status_changed_days_ago, ...a }) => ({ ...a, applied: back(applied_days_ago), status_changed: back(status_changed_days_ago) })),
    rsvps: raw.rsvps.map(({ created_days_ago, ...r }) => ({ ...r, created: back(created_days_ago) })),
    payments: raw.payments.map(({ paid_days_ago, ...p }) => ({ ...p, paid: back(paid_days_ago) })),
    submissions: raw.submissions.map(({ submitted_days_ago, ...s }, i) => ({ ...s, submitted_day: back(submitted_days_ago), submitted_at: `${back(submitted_days_ago)}T${String(17 - (i % 8)).padStart(2, '0')}:${String((i * 7) % 60).padStart(2, '0')}:00` })),
    seq: 1,
  };
  return db;
}

// Keep the beta "live": if it was last opened on an earlier day, slide every date forward by the gap.
function keepRelative(db) {
  const t = todayISO();
  const gap = daysBetween(db.anchor, t);
  if (!gap) return;
  for (const [col, fields] of Object.entries(DATE_FIELDS)) {
    for (const rec of db[col]) {
      for (const f of fields) if (rec[f]) rec[f] = addDays(rec[f], gap);
      if (col === 'submissions' && rec.submitted_at) rec.submitted_at = addDays(rec.submitted_at.slice(0, 10), gap) + rec.submitted_at.slice(10);
    }
  }
  db.anchor = t;
}

export async function init() {
  try { S.session = JSON.parse(localStorage.getItem(SKEY)) || S.session; } catch (e) { /* fresh session */ }
  let db = null;
  try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) { db = null; }
  if (!db || !db.anchor) db = await loadSeed();
  keepRelative(db);
  S.db = db;
  indexTaxonomy();
  save();
}

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(S.db));
    localStorage.setItem(SKEY, JSON.stringify(S.session));
  } catch (e) { /* storage full or blocked: the beta keeps working for this visit */ }
}

export async function reset() {
  localStorage.removeItem(KEY);
  S.db = await loadSeed();
  indexTaxonomy();
  // keep the person signed in if their account still exists after the reset
  if (S.session.account && !S.db.accounts.some((a) => a.id === S.session.account)) S.session.account = null;
  S.session.draft = null;
  save();
}

// ---------- taxonomy ----------
let TAX = {};
function indexTaxonomy() {
  TAX = {};
  for (const [cat, c] of Object.entries(S.db.taxonomy.categories)) for (const v of c.values) TAX[v.id] = { ...v, cat };
}
export const tax = (id) => TAX[id] || { id, label: id };
export const lab = (id) => (TAX[id] ? TAX[id].label : id);
export const values = (cat) => S.db.taxonomy.categories[cat].values;

// ---------- lookups ----------
export const byId = (col, id) => S.db[col].find((x) => x.id === id);
export const companyOf = (id) => byId('companies', id);
export const memberOf = (id) => byId('members', id);
export const jobOf = (id) => byId('jobs', id);
export const eventOf = (id) => byId('events', id);
// The person behind an account, for avatars and names.
export function personOf(a) {
  if (!a) return null;
  if (a.member) return memberOf(a.member);
  const ini = a.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  if (a.company) {
    const c = companyOf(a.company);
    const ct = c && c.contacts.find((x) => x.id === a.contact);
    return { name: a.name, photo: ct ? ct.photo : null, initials: ini };
  }
  return { name: a.name, photo: a.photo || null, initials: ini };
}
export function account() { return S.session.account ? byId('accounts', S.session.account) : null; }

function nid(prefix) {
  S.db.seq = (S.db.seq || 1) + 1;
  return `${prefix}${Date.now().toString(36)}${S.db.seq}`;
}
function receiptNo() {
  const n = S.db.payments.length + 10480 + Math.floor(Math.random() * 9);
  return `GEM-${n}`;
}

// ---------- session ----------
export function signIn(accountId) { S.session.account = accountId; save(); }
export function signOut() { S.session.account = null; S.session.draft = null; save(); }
export function signInWithEmail(email, name) {
  const e = String(email || '').trim().toLowerCase();
  const found = S.db.accounts.find((a) => a.email.toLowerCase() === e);
  if (found) { signIn(found.id); return found; }
  // any email works: a new address becomes a new member
  const nm = name || e.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  return signUpMember({ name: nm, email: e, seasons: [] }, { silent: true });
}

// ---------- mutations ----------
export function submit(form, fields, accountId = S.session.account) {
  const at = new Date();
  const local = new Date(at.getTime() - at.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
  S.db.submissions.unshift({ id: nid('s'), form, account: accountId || null, fields, submitted_day: todayISO(), submitted_at: local });
  save();
}

export function signUpMember(f, opts = {}) {
  const parts = String(f.name || 'New Member').trim().split(/\s+/);
  const m = {
    id: nid('m'), name: f.name.trim(), initials: (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase(),
    email: f.email.trim().toLowerCase(), photo: null, headline: f.headline || 'New member', bio: '',
    location: f.location || 'location.minneapolis', seasons: f.seasons || [], skills: [], industries: [],
    arrangement: 'arrangement.hybrid', open_to: [], experience: 'experience.experienced',
    private: { roles: [], availability: [], hours_per_week: null, transitions: [] }, joined: todayISO(), account_status: 'active',
  };
  S.db.members.push(m);
  const a = { id: nid('acct_'), role: 'member', member: m.id, name: m.name, email: m.email, quick_sign_in: false };
  S.db.accounts.push(a);
  S.session.account = a.id;
  if (!opts.silent) submit('member_signup', { name: m.name, email: m.email, seasons: m.seasons }, a.id);
  save();
  return a;
}

export function signUpEmployer(f) {
  const words = f.company.trim().split(/\s+/);
  const colors = ['#6F7F62', '#5B7083', '#5E6B47', '#545F69', '#A0674B', '#4E5A66', '#74566A', '#9C7C3E', '#8B5B55', '#4F6E6A'];
  const c = {
    id: nid('c'), name: f.company.trim(), monogram: (words[0][0] + (words[1] ? words[1][0] : '')).toUpperCase(),
    color: colors[S.db.companies.length % colors.length], industry: f.industry, employees: Number(f.employees) || 50,
    location: 'location.minneapolis', culture: [], flexibility: [], contacts: [],
  };
  const contact = { id: nid('p_'), name: f.name.trim(), title: 'Hiring lead', photo: null, email: f.email.trim().toLowerCase(), role: 'employer_admin' };
  c.contacts.push(contact);
  S.db.companies.push(c);
  const a = { id: nid('acct_'), role: 'employer_admin', company: c.id, contact: contact.id, name: contact.name, email: contact.email, quick_sign_in: false };
  S.db.accounts.push(a);
  S.session.account = a.id;
  submit('employer_signup', { company: c.name, name: contact.name, email: contact.email, size: f.sizeLabel, industry: lab(f.industry) }, a.id);
  save();
  return a;
}

export function updateMember(id, patch) {
  const m = memberOf(id);
  Object.assign(m, patch.public || {});
  if (patch.private) Object.assign(m.private, patch.private);
  const acct = S.db.accounts.find((a) => a.member === id);
  if (acct && patch.public && patch.public.name) acct.name = patch.public.name;
  save();
}

export function updateCompany(id, patch) { Object.assign(companyOf(id), patch); save(); }

export function apply(jobId, memberId) {
  if (S.db.applications.some((a) => a.job === jobId && a.member === memberId)) return null;
  const a = { id: nid('a'), job: jobId, member: memberId, status: 'new', applied: todayISO(), status_changed: todayISO() };
  S.db.applications.push(a);
  save();
  return a;
}

export function setStatus(appId, status) {
  const a = byId('applications', appId);
  a.status = status; a.status_changed = todayISO();
  save();
}

export function rsvp(eventId, memberId, payment = null) {
  const ev = eventOf(eventId);
  const r = { id: nid('r'), event: eventId, member: memberId, kind: ev.ticket_price ? 'ticket' : 'rsvp', quantity: 1, created: todayISO(), status: 'confirmed', payment: payment ? payment.id : null };
  S.db.rsvps.push(r);
  if (payment) payment.ref.rsvp = r.id;
  const m = memberOf(memberId);
  submit('event_rsvp', { event: ev.title, name: m ? m.name : '', email: m ? m.email : '', kind: r.kind === 'ticket' ? `Ticket, $${ev.ticket_price}` : 'Free RSVP' });
  save();
  return r;
}

export function cancelRsvp(eventId, memberId) {
  const r = S.db.rsvps.find((x) => x.event === eventId && x.member === memberId && x.status === 'confirmed' && x.kind === 'rsvp');
  if (r) { S.db.rsvps = S.db.rsvps.filter((x) => x !== r); save(); }
}

export function addPayment({ type, amount, ref, payer, card }) {
  const p = { id: nid('pay'), type, amount, currency: 'USD', ref, payer, card, paid: todayISO(), receipt: receiptNo(), status: 'paid' };
  S.db.payments.push(p);
  save();
  return p;
}

export function postJob(draft, plan, companyId, contactId, card) {
  const j = {
    id: nid('j'), company: companyId, posted_by: contactId, title: draft.title, type: draft.type, hours_per_week: Number(draft.hours) || 20,
    hours_note: `${draft.hours} hrs/week`, arrangement: draft.arrangement, location: draft.location,
    pay: { min: Number(draft.payMin), max: Number(draft.payMax), unit: draft.payUnit, currency: 'USD' }, industry: draft.industry,
    seasons: draft.seasons, skills: draft.skills, experience: draft.experience || 'experience.experienced', summary: draft.description,
    highlights: [], posted: todayISO(), status: 'active', plan: { type: plan, price: plan === 'one_time' ? 375 : 350 },
  };
  S.db.jobs.unshift(j);
  const p = addPayment({ type: 'job_post', amount: j.plan.price, ref: { job: j.id, plan }, payer: { company: companyId }, card });
  S.session.draft = null;
  save();
  return { job: j, payment: p };
}

export function setDraft(d) { S.session.draft = d; save(); }
