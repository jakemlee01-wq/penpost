// Admin (Greta) and staff screens. Every number is computed from the stored data.
import * as St from './store.js';
import { S, lab, values, companyOf, memberOf, jobOf, eventOf, todayISO, addDays } from './store.js';
import { viewer, can } from './perm.js';
import { html, raw, icon, chip, chips, tchips, avatar, mono, pill, btn, statTile, select, fDate, fDateY, fTime, money, plural, ACT, U, rerender, go } from './ui.js';
import { shell, ptitle, sect } from './portal.js';
import { upcoming, rsvpCount } from './site.js';

export function metrics() {
  const t = todayISO();
  const since = addDays(t, -30);
  const sum = (type) => S.db.payments.filter((p) => p.status === 'paid' && p.type === type).reduce((s, p) => s + p.amount, 0);
  const posts = sum('job_post'), tickets = sum('event_ticket'), sponsors = sum('sponsorship');
  const evIds = new Set(upcoming().map((e) => e.id));
  return {
    newMembers: S.db.members.filter((m) => m.joined > since).length,
    members: S.db.members.length,
    activeJobs: S.db.jobs.filter((j) => j.status === 'active').length,
    employers: new Set(S.db.jobs.filter((j) => j.status === 'active').map((j) => j.company)).size,
    applications: S.db.applications.length,
    rsvps: S.db.rsvps.filter((r) => r.status === 'confirmed' && evIds.has(r.event)).reduce((s, r) => s + r.quantity, 0),
    upcomingEvents: evIds.size,
    posts, tickets, sponsors, events: tickets + sponsors, total: posts + tickets + sponsors,
    firstPay: S.db.payments.reduce((m, p) => (p.paid < m ? p.paid : m), t),
  };
}

function revenuePanel(M) {
  const parts = [['Job posts', M.posts, 'seg1'], ['Event tickets', M.tickets, 'seg2'], ['Sponsorships', M.sponsors, 'seg3']];
  const jp = S.db.payments.filter((p) => p.type === 'job_post');
  const once = jp.filter((p) => p.ref.plan === 'one_time').length, monthly = jp.filter((p) => p.ref.plan === 'monthly').length;
  const tix = S.db.payments.filter((p) => p.type === 'event_ticket').length;
  const notes = { 'Job posts': `${plural(once, 'one-time post')} × $375 + ${plural(monthly, 'monthly charge')} × $350`, 'Event tickets': `${plural(tix, 'ticket')} sold`, Sponsorships: `${plural(S.db.payments.filter((p) => p.type === 'sponsorship').length, 'event sponsor')}` };
  return html`<section class="card rev"><div class="rev__top"><div><p class="label">Revenue</p><p class="rev__n">${money(M.total)}</p></div><p class="muted s13">Since ${fDateY(M.firstPay)}</p></div>
    <div class="segbar" aria-hidden="true">${parts.map(([, v, c]) => html`<span class="${c}" style="width:${M.total ? (v / M.total) * 100 : 0}%"></span>`)}</div>
    <div class="list">${parts.map(([n, v, c]) => html`<div class="li"><span class="flex10"><span class="sw ${c}"></span><span><b>${n}</b><span class="muted s12 block">${notes[n]}</span></span></span><span class="r"><b>${money(v)}</b><span class="muted s12 block">${M.total ? Math.round((v / M.total) * 100) : 0}%</span></span></div>`)}</div>
    <p class="muted s13">Events bring in ${money(M.events)} (tickets plus sponsorships) against ${money(M.posts)} from job posts.</p></section>`;
}

ACT.askReset = () => { U.confirmReset = true; rerender(); };
ACT.cancelReset = () => { U.confirmReset = false; rerender(); };
ACT.doReset = async () => {
  U.confirmReset = false;
  await St.reset();
  for (const k of Object.keys(U)) if (!['co'].includes(k)) delete U[k];
  U.co = {};
  U.flash = 'Everything is back to the original data.';
  go(St.account() ? '#/admin' : '#/');
};

export function pageOverview() {
  const v = viewer();
  const M = metrics();
  const first = v.account.name.split(' ')[0];
  const fresh = S.db.members.filter((m) => m.joined > addDays(todayISO(), -30)).sort((a, b) => b.joined.localeCompare(a.joined)).slice(0, 8);
  const evs = upcoming();
  const tiles = html`<div class="tiles">${statTile('New members', M.newMembers, `Last 30 days · ${M.members} total`, true)}${statTile('Active jobs', M.activeJobs, plural(M.employers, 'employer'))}${statTile('Applications', M.applications, 'Across all jobs')}${statTile('Event RSVPs', M.rsvps, plural(M.upcomingEvents, 'upcoming event'))}</div>`;
  const right = html`<div class="stack32">
    <section>${sect('New in the last 30 days', 'All members', '#/admin/members')}<div class="list">${fresh.map((m) => html`<div class="li li--p">${avatar(m, 38)}<div><b>${m.name}</b><p class="muted s12">${m.seasons.map(lab).join(' · ')} · ${lab(m.location).split(',')[0]}</p></div><span class="muted s12">${fDate(m.joined)}</span></div>`)}</div></section>
    <section>${sect('Event RSVPs', 'Events', '#/admin/events')}<div class="list">${evs.map((e) => { const n = rsvpCount(e.id); return html`<div class="li li--col"><div class="li__row"><b>${e.title}</b><span class="s13">${n} / ${e.capacity}</span></div><div class="thin"><span style="width:${Math.min(100, (n / e.capacity) * 100)}%"></span></div><p class="muted s12">${fDate(e.date)} · ${lab(e.type)}</p></div>`; })}</div></section></div>`;
  const reset = can('admin_reset', v) ? html`<section class="resetbox">${U.confirmReset
    ? html`<p class="t16">Start over? Every sign-up, application, RSVP, post, payment and form entry made in this browser goes away, and the original data comes back.</p><div class="btns"><button type="button" class="btn btn--primary" data-act="doReset">Yes, start over</button><button type="button" class="btn btn--secondary" data-act="cancelReset">Keep my changes</button></div>`
    : html`<div><p class="t16">Start over</p><p class="muted s14">Restore the original members, jobs, events and payments.</p></div><button type="button" class="btn btn--secondary" data-act="askReset">Start over</button>`}</section>` : '';
  const photo = avatar(St.personOf(v.account), 64);
  return shell('admin', 'overview', html`<div class="greet">${photo}<div><h1 class="h1p">Welcome back, ${first}</h1><p class="muted s14">Here is GEM &amp; Co. today.</p></div></div>
    ${tiles}<div class="two">${can('admin_revenue', v) ? revenuePanel(M) : html`<div class="card"><p class="muted s14">Revenue is visible to the owner.</p></div>`}${right}</div>${reset}`);
}

ACT.admSeason = (s) => { U.admSeason = s; rerender(); };
export function pageAdmMembers() {
  const s = U.admSeason || '';
  const all = S.db.members.slice().sort((a, b) => b.joined.localeCompare(a.joined));
  const list = all.filter((m) => !s || m.seasons.includes(s));
  const M = metrics();
  const tabs = html`<div class="schips schips--sm" role="group" aria-label="Season">${[['', 'All'], ...values('season').map((x) => [x.id, x.label])].map(([id, t]) => html`<button type="button" class="schip ${s === id ? 'is-on' : ''}" aria-pressed="${s === id ? 'true' : 'false'}" data-act="admSeason" data-arg="${id}"><b>${t}</b><span>${id ? all.filter((m) => m.seasons.includes(id)).length : all.length}</span></button>`)}</div>`;
  return shell('admin', 'members', html`${ptitle('Members', `${M.members} members · ${M.newMembers} joined in the last 30 days`)}${tabs}
    <div class="tablewrap"><table class="tbl tbl--stack"><thead><tr><th>Member</th><th>Seasons</th><th>Location</th><th>Open to</th><th>Private details</th><th>Joined</th></tr></thead><tbody>
    ${list.map((m) => html`<tr><td data-l="Member"><span class="flex10">${avatar(m, 34)}<span><b>${m.name}</b><span class="muted s12 block">${m.headline}</span></span></span></td><td data-l="Seasons">${m.seasons.map(lab).join(' · ')}</td><td data-l="Location">${lab(m.location)}</td><td data-l="Open to">${m.open_to.map(lab).join(', ')}</td>
      <td data-l="Private">${[...m.private.roles.map(lab), ...m.private.transitions.map(lab)].join(', ') || html`<span class="muted">None</span>`}</td><td data-l="Joined" class="nowrap">${fDate(m.joined)}</td></tr>`)}
    </tbody></table></div>`);
}

export function pageAdmJobs() {
  const rev = (j) => S.db.payments.filter((p) => p.type === 'job_post' && p.ref.job === j.id).reduce((s, p) => s + p.amount, 0);
  const apps = (j) => S.db.applications.filter((a) => a.job === j.id).length;
  const jobs = S.db.jobs.slice().sort((a, b) => b.posted.localeCompare(a.posted));
  const M = metrics();
  const once = jobs.filter((j) => j.plan.type === 'one_time').length;
  return shell('admin', 'jobs', html`${ptitle('Jobs', `${M.activeJobs} active jobs · ${M.applications} applications`)}
    <div class="tablewrap"><table class="tbl tbl--stack"><thead><tr><th>Job</th><th>Employer</th><th>Plan</th><th>Posted</th><th class="r">Applications</th><th class="r">Revenue</th></tr></thead><tbody>
    ${jobs.map((j) => html`<tr><td data-l="Job"><b>${j.title}</b></td><td data-l="Employer">${companyOf(j.company).name}</td><td data-l="Plan">${j.plan.type === 'one_time' ? '30-day' : 'Monthly'}</td><td data-l="Posted" class="nowrap">${fDate(j.posted)}</td><td data-l="Applications" class="r">${apps(j)}</td><td data-l="Revenue" class="r">${can('admin_revenue') ? money(rev(j)) : ''}</td></tr>`)}
    </tbody><tfoot><tr><td>${plural(jobs.length, 'job')}</td><td>${plural(new Set(jobs.map((j) => j.company)).size, 'employer')}</td><td>${once} one-time · ${jobs.length - once} monthly</td><td></td><td class="r">${M.applications}</td><td class="r">${can('admin_revenue') ? money(M.posts) : ''}</td></tr></tfoot></table></div>`);
}

export function pageAdmEvents() {
  const evs = S.db.events.slice().sort((a, b) => a.date.localeCompare(b.date));
  const tix = (e) => S.db.payments.filter((p) => p.type === 'event_ticket' && p.ref.event === e.id).reduce((s, p) => s + p.amount, 0);
  const fee = (e) => S.db.payments.filter((p) => p.type === 'sponsorship' && p.ref.event === e.id).reduce((s, p) => s + p.amount, 0);
  const tot = (f) => evs.reduce((s, e) => s + f(e), 0);
  const showMoney = can('admin_revenue');
  return shell('admin', 'events', html`${ptitle('Events', `${plural(evs.length, 'event')} · ${tot(rsvpCount)} RSVPs and tickets`)}
    <div class="tablewrap"><table class="tbl tbl--stack"><thead><tr><th>Event</th><th>Date</th><th>Type</th><th class="r">RSVPs</th><th class="r">Price</th><th class="r">Tickets</th><th>Sponsor</th><th class="r">Sponsor fee</th></tr></thead><tbody>
    ${evs.map((e) => html`<tr><td data-l="Event"><b>${e.title}</b></td><td data-l="Date" class="nowrap">${fDate(e.date)}, ${fTime(e.start_time)}</td><td data-l="Type">${lab(e.type)}</td><td data-l="RSVPs" class="r">${rsvpCount(e.id)} / ${e.capacity}</td><td data-l="Price" class="r">${e.ticket_price ? '$' + e.ticket_price : 'Free'}</td><td data-l="Tickets" class="r">${showMoney ? money(tix(e)) : ''}</td><td data-l="Sponsor">${companyOf(e.sponsor.company).name}</td><td data-l="Sponsor fee" class="r">${showMoney ? money(fee(e)) : ''}</td></tr>`)}
    </tbody><tfoot><tr><td>${plural(evs.length, 'event')}</td><td></td><td></td><td class="r">${tot(rsvpCount)}</td><td></td><td class="r">${showMoney ? money(tot(tix)) : ''}</td><td></td><td class="r">${showMoney ? money(tot(fee)) : ''}</td></tr></tfoot></table></div>`);
}

export function pageAdmRevenue() {
  const M = metrics();
  const pays = S.db.payments.slice().sort((a, b) => b.paid.localeCompare(a.paid));
  const jp = pays.filter((p) => p.type === 'job_post');
  const once = jp.filter((p) => p.ref.plan === 'one_time'), mon = jp.filter((p) => p.ref.plan === 'monthly');
  const block = (t, total, rows) => html`<section class="card stack8"><div class="sect"><h2 class="t16">${t}</h2><span class="rev__m">${money(total)}</span></div><div class="list">${rows.map(([a, b, c]) => html`<div class="li"><div><b>${a}</b><p class="muted s12">${b}</p></div><b>${c}</b></div>`)}</div></section>`;
  const tixRows = S.db.events.filter((e) => e.ticket_price).map((e) => { const ps = pays.filter((p) => p.type === 'event_ticket' && p.ref.event === e.id); return [e.title, `${ps.length} × $${e.ticket_price}`, money(ps.reduce((s, p) => s + p.amount, 0))]; });
  const sponRows = pays.filter((p) => p.type === 'sponsorship').map((p) => [companyOf(p.payer.company).name, eventOf(p.ref.event).title, money(p.amount)]);
  const latest = pays.slice(0, 12);
  return shell('admin', 'revenue', html`${ptitle('Revenue', `Since ${fDateY(M.firstPay)}.`)}${revenuePanel(M)}
    <div class="grid3 mt18">${block('Job posts', M.posts, [['One-time posts', `${once.length} × $375`, money(once.reduce((s, p) => s + p.amount, 0))], ['Monthly posts', `${mon.length} charges × $350`, money(mon.reduce((s, p) => s + p.amount, 0))]])}
      ${block('Event tickets', M.tickets, tixRows)}${block('Sponsorships', M.sponsors, sponRows)}</div>
    <section class="mt28">${sect('Latest payments')}<div class="tablewrap"><table class="tbl tbl--stack"><thead><tr><th>Date</th><th>Type</th><th>From</th><th>Receipt</th><th class="r">Amount</th></tr></thead><tbody>
      ${latest.map((p) => { const from = p.payer.company ? companyOf(p.payer.company).name : p.payer.member ? memberOf(p.payer.member).name : p.payer.guest; return html`<tr><td data-l="Date" class="nowrap">${fDate(p.paid)}</td><td data-l="Type">${{ job_post: 'Job post', event_ticket: 'Event ticket', sponsorship: 'Sponsorship' }[p.type]}</td><td data-l="From">${from}</td><td data-l="Receipt">${p.receipt}</td><td data-l="Amount" class="r">${money(p.amount)}</td></tr>`; })}
    </tbody></table></div></section>`);
}

const FORM_NAMES = { member_signup: 'Member sign-up', employer_signup: 'Employer sign-up', newsletter: 'Newsletter', contact: 'Contact', serv_invitation: 'gemSERV invitation', event_rsvp: 'RSVP' };
ACT.subForm = (f) => { U.subForm = f; rerender(); };
function fmtVal(v) {
  if (Array.isArray(v)) return v.map((x) => (typeof x === 'string' && x.includes('.') ? lab(x) : x)).join(', ');
  return String(v ?? '');
}
export function pageSubmissions() {
  const f = U.subForm || '';
  const all = S.db.submissions.slice().sort((a, b) => b.submitted_at.localeCompare(a.submitted_at));
  const list = all.filter((s) => !f || s.form === f);
  const tabs = html`<div class="schips schips--sm" role="group" aria-label="Form">${[['', 'All'], ...Object.entries(FORM_NAMES)].map(([id, t]) => html`<button type="button" class="schip ${f === id ? 'is-on' : ''}" aria-pressed="${f === id ? 'true' : 'false'}" data-act="subForm" data-arg="${id}"><b>${t}</b><span>${id ? all.filter((s) => s.form === id).length : all.length}</span></button>`)}</div>`;
  const when = (s) => { const [d, t] = s.submitted_at.split('T'); const [h, m] = t.split(':'); return `${fDate(d)}, ${fTime(`${h}:${m}`)}`; };
  const label = (k) => ({ hours_per_month: 'Hours per month', email: 'Email', name: 'Name', organization: 'Organization', branch: 'Branch', message: 'Message', skills: 'Skills', causes: 'Causes', seasons: 'Seasons', company: 'Company', size: 'Size', industry: 'Industry', event: 'Event', kind: 'Type', page: 'Page', site: 'Site' }[k] || k);
  return shell('admin', 'forms', html`${ptitle('Submissions', 'Every form sent on the site and portal, newest first.')}${tabs}
    <div class="stack10">${list.map((s) => html`<article class="card sub"><div class="sub__top"><b>${FORM_NAMES[s.form] || s.form}</b><span class="muted s13">${when(s)}</span></div>
      <dl>${Object.entries(s.fields).filter(([, val]) => val !== '' && !(Array.isArray(val) && !val.length)).map(([k, val]) => html`<div><dt>${label(k)}</dt><dd>${fmtVal(val)}</dd></div>`)}</dl></article>`)}
    ${list.length ? '' : html`<div class="card"><p class="muted s14">No submissions of this kind yet.</p></div>`}</div>`);
}
