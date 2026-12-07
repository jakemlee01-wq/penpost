// Member portal, sign in and sign up, job board, events, directory.
import * as St from './store.js';
import { S, lab, tax, values, companyOf, memberOf, jobOf, eventOf, todayISO, daysBetween, personOf } from './store.js';
import { viewer, can, homeFor, memberView, seesPrivate, applicationsFor, directoryFor, me } from './perm.js';
import { html, raw, icon, wm, chip, chips, tchips, avatar, mono, pill, btn, back, field, input, select, checkChips, privateNote, flash, logo,
  fDate, fDateY, fDateLong, fDayShort, fTime, fTimeRange, fPay, money, plural, ACT, FORMS, U, route, rerender, go } from './ui.js';
import { upcoming, rsvpCount, jobCard } from './site.js';
import { cardForm, runCheckout, receiptRows } from './checkout.js';

const loginNext = () => encodeURIComponent('#' + route.path + (route.rawQuery ? '?' + route.rawQuery : ''));

// ---------- shells ----------
export const TABS = {
  member: [['home', 'Home', '#/home'], ['jobs', 'Jobs', '#/jobs'], ['events', 'Events', '#/events'], ['members', 'Members', '#/members'], ['profile', 'Profile', '#/profile']],
  employer: [['dashboard', 'Dashboard', '#/employer'], ['post', 'Post a job', '#/employer/post'], ['inbox', 'Applicants', '#/employer/applicants'], ['company', 'Company page', '#/employer/company']],
  admin: [['overview', 'Overview', '#/admin'], ['members', 'Members', '#/admin/members'], ['jobs', 'Jobs', '#/admin/jobs'], ['events', 'Events', '#/admin/events'], ['revenue', 'Revenue', '#/admin/revenue'], ['forms', 'Submissions', '#/admin/submissions']],
};

export function shell(kind, cur, body) {
  const v = viewer();
  let tabs = TABS[kind];
  if (kind === 'admin' && !can('admin_revenue', v)) tabs = tabs.filter((t) => t[0] !== 'revenue');
  const who = personOf(v.account);
  const tag = { member: '', employer: 'Employer', admin: v.role === 'staff' ? 'Staff' : 'Admin' }[kind];
  const home = tabs[0][2];
  return html`<header class="ph"><div class="wrap wrap--app ph__bar">
      <div class="ph__l">${logo(home, true)}${tag ? html`<span class="ph__tag">${tag}</span>` : ''}</div>
      <nav class="ph__nav" aria-label="Portal">${tabs.map(([k, t, h]) => html`<a href="${h}" class="${k === cur ? 'is-on' : ''}" ${k === cur ? raw('aria-current="page"') : ''}>${icon(k === 'forms' ? 'forms' : k, 18)}${t}</a>`)}</nav>
      <div class="ph__r"><button type="button" class="ph__me" data-act="toggleAcct" aria-expanded="${U.acctOpen ? 'true' : 'false'}">${avatar(who, 34)}<span>${(who.name || '').split(' ')[0]}</span>${icon('down', 14)}</button>
        ${U.acctOpen ? html`<div class="drop drop--r"><a href="#/">Back to the site</a>${kind === 'member' ? html`<a href="#/profile">My profile</a>` : ''}<button type="button" data-act="signOut">${icon('out', 16)}Log out</button></div>` : ''}</div>
    </div></header>
    <main class="pmain"><div class="wrap wrap--app">${flash()}${body}</div></main>
    <nav class="tabbar tabbar--${tabs.length}" aria-label="Portal">${tabs.map(([k, t, h]) => html`<a href="${h}" class="${k === cur ? 'is-on' : ''}" ${k === cur ? raw('aria-current="page"') : ''}>${icon(k === 'forms' ? 'forms' : k, 22)}<span>${t}</span></a>`)}</nav>`;
}
ACT.toggleAcct = () => { U.acctOpen = !U.acctOpen; rerender(); };
ACT.signOut = () => { U.acctOpen = false; St.signOut(); U.flash = null; go('#/'); };

export const ptitle = (t, sub, actions) => html`<div class="ptitle"><div><h1 class="h1p">${t}</h1>${sub ? html`<p class="muted s14">${sub}</p>` : ''}</div>${actions ? html`<div class="btns">${actions}</div>` : ''}</div>`;
export const sect = (t, link, href) => html`<div class="sect"><h2 class="h3s">${t}</h2>${link ? html`<a class="morelink" href="${href}">${link}</a>` : ''}</div>`;

// ---------- auth ----------
function authLayout(img, pos, alt, inner) {
  return html`<div class="auth"><div class="auth__img"><img src="/${img}" alt="${alt}" style="object-position:${pos}"></div><div class="auth__form"><div class="auth__in">${logo('#/')}${inner}</div></div></div>`;
}

ACT.quick = (id) => {
  St.signIn(id);
  U.flash = null;
  const next = route.query.next ? decodeURIComponent(route.query.next) : homeFor();
  go(next);
};
ACT.acctType = (t) => { U.acctType = t; rerender(); };
FORMS.login = (fd) => {
  const email = String(fd.get('email') || '').trim();
  const pass = String(fd.get('password') || '');
  U.loginErr = {};
  if (!/^\S+@\S+\.\S+$/.test(email)) U.loginErr.email = 'Enter an email address like name@example.com.';
  if (!pass) U.loginErr.password = 'Enter your password.';
  if (Object.keys(U.loginErr).length) return rerender();
  const existing = S.db.accounts.find((a) => a.email.toLowerCase() === email.toLowerCase());
  if ((U.acctType || 'Member') === 'Employer' && (!existing || !existing.role.startsWith('employer'))) {
    U.loginErr.email = 'No employer account uses that email. Create one below.'; return rerender();
  }
  St.signInWithEmail(email);
  go(route.query.next ? decodeURIComponent(route.query.next) : homeFor());
};

export function pageLogin() {
  const quick = S.db.accounts.filter((a) => a.quick_sign_in);
  const order = ['member', 'employer_admin', 'employer', 'admin'];
  quick.sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role));
  const t = U.acctType || 'Member';
  const e = U.loginErr || {};
  const roleLabel = { member: 'Member', employer: 'Employer', employer_admin: 'Employer admin', admin: 'Admin' };
  return [authLayout('img/scene-9358.jpg', '55% 45%', 'A notebook, a gold pen and a cup of coffee on linen', html`
    <div class="stack8"><h1 class="h1">Welcome back</h1><p class="muted s15">Log in to your GEM &amp; Co. account.</p></div>
    <div class="seg" role="group" aria-label="Account type">${['Member', 'Employer'].map((x) => html`<button type="button" class="${t === x ? 'is-on' : ''}" aria-pressed="${t === x ? 'true' : 'false'}" data-act="acctType" data-arg="${x}">${x}</button>`)}</div>
    <form class="stack16" data-form="login" novalidate>
      ${field('li-email', 'Email', input('li-email', { name: 'email', type: 'email', autocomplete: 'email' }), { error: e.email })}
      ${field('li-pass', 'Password', input('li-pass', { name: 'password', type: 'password', autocomplete: 'current-password' }), { error: e.password })}
      <button class="btn btn--primary btn--full" type="submit">Log in</button>
    </form>
    <div class="quick"><p class="label">Quick sign in</p>
      ${quick.map((a) => html`<button type="button" class="quick__row" data-act="quick" data-arg="${a.id}">${avatar(personOf(a), 40)}<span class="qtext"><b>${a.name}</b><span class="muted s13">${roleLabel[a.role]} · ${a.note || ''}</span></span>${icon('arrow', 16)}</button>`)}
    </div>
    <div class="stack8 s14"><p>New here? <a href="#/join">Join free as a member</a></p><p>Hiring? <a href="#/join/employer">Create an employer account</a></p></div>`)];
}

FORMS.joinMember = (fd) => {
  const f = Object.fromEntries(fd.entries());
  const seasons = fd.getAll('seasons');
  const e = {};
  if (!String(f.first || '').trim()) e.first = 'Add your first name.';
  if (!String(f.last || '').trim()) e.last = 'Add your last name.';
  if (!/^\S+@\S+\.\S+$/.test(f.email || '')) e.email = 'Enter an email address like name@example.com.';
  else if (S.db.accounts.some((a) => a.email.toLowerCase() === f.email.trim().toLowerCase())) e.email = 'That email already has an account. Log in instead.';
  if (String(f.password || '').length < 10) e.password = 'Use at least 10 characters.';
  if (!seasons.length) e.seasons = 'Pick at least one season.';
  U.joinErr = e; U.joinVals = { ...f, seasons };
  if (Object.keys(e).length) return rerender();
  St.signUpMember({ name: `${f.first.trim()} ${f.last.trim()}`, email: f.email, seasons });
  U.joinVals = null;
  U.flash = 'Welcome to GEM & Co. Add a few details so the right jobs and members find you.';
  go('#/profile?edit=1');
};

export function pageJoin() {
  const e = U.joinErr || {}, v = U.joinVals || {};
  return [authLayout('img/scene-9365.jpg', '55% 35%', 'A young woman smiling at her laptop in a cafe', html`
    <div class="stack8"><h1 class="h1">Join free</h1><div class="chips">${chip('Member: free, always', 'chip--green')}${chip('Candidates never pay', 'chip--gold')}</div></div>
    <form class="stack16" data-form="joinMember" novalidate>
      <div class="g2">${field('jm-first', 'First name', input('jm-first', { name: 'first', autocomplete: 'given-name', value: v.first }), { error: e.first })}${field('jm-last', 'Last name', input('jm-last', { name: 'last', autocomplete: 'family-name', value: v.last }), { error: e.last })}</div>
      ${field('jm-email', 'Email', input('jm-email', { name: 'email', type: 'email', autocomplete: 'email', value: v.email }), { error: e.email })}
      ${field('jm-pass', 'Password', input('jm-pass', { name: 'password', type: 'password', autocomplete: 'new-password' }), { hint: 'At least 10 characters.', error: e.password })}
      <fieldset class="fs"><legend>Your season (one or more)</legend>${checkChips('seasons', values('season').map((s) => [s.id, s.label]), v.seasons || [])}${e.seasons ? html`<p class="err" role="alert">${e.seasons}</p>` : ''}</fieldset>
      <button class="btn btn--primary btn--full" type="submit">Create my free account</button>
    </form>
    <p class="s14">Already a member? <a href="#/login">Log in</a> · Hiring? <a href="#/join/employer">Employer account</a></p>`)];
}

FORMS.joinEmployer = (fd) => {
  const f = Object.fromEntries(fd.entries());
  const e = {};
  if (!String(f.company || '').trim()) e.company = 'Add your company name.';
  if (!String(f.name || '').trim()) e.name = 'Add your name.';
  if (!/^\S+@\S+\.\S+$/.test(f.email || '')) e.email = 'Enter a work email like name@company.com.';
  else if (S.db.accounts.some((a) => a.email.toLowerCase() === f.email.trim().toLowerCase())) e.email = 'That email already has an account. Log in instead.';
  if (String(f.password || '').length < 10) e.password = 'Use at least 10 characters.';
  U.jeErr = e; U.jeVals = f;
  if (Object.keys(e).length) return rerender();
  const sizes = { '1 to 50': 25, '51 to 200': 120, '201 to 1,000': 500, '1,000 or more': 1500 };
  St.signUpEmployer({ company: f.company, name: f.name, email: f.email, industry: f.industry, employees: sizes[f.size], sizeLabel: f.size });
  U.jeVals = null;
  U.flash = 'Your employer account is ready. Add your culture and flexibility, then post your first job.';
  go('#/employer/company?edit=1');
};

export function pageJoinEmployer() {
  const e = U.jeErr || {}, v = U.jeVals || {};
  return [authLayout('img/scene-9358.jpg', '55% 45%', 'A notebook, a gold pen and a cup of coffee on linen', html`
    <div class="stack8"><h1 class="h1">Create an employer account</h1><p class="muted s15">Free to set up. Employers pay only to post.</p></div>
    <div class="prices"><div><b>$375</b><span>One 30-day post</span></div><div><b>$350/mo</b><span>Keep a post live, renews monthly</span></div></div>
    <form class="stack16" data-form="joinEmployer" novalidate>
      ${field('je-co', 'Company name', input('je-co', { name: 'company', autocomplete: 'organization', value: v.company }), { error: e.company })}
      <div class="g2">${field('je-size', 'Company size', select('je-size', ['1 to 50', '51 to 200', '201 to 1,000', '1,000 or more'], v.size || '51 to 200', { name: 'size' }))}
      ${field('je-ind', 'Industry', select('je-ind', values('industry').map((x) => [x.id, x.label]), v.industry || 'industry.healthcare', { name: 'industry' }))}</div>
      <div class="g2">${field('je-name', 'Your name', input('je-name', { name: 'name', autocomplete: 'name', value: v.name }), { error: e.name })}${field('je-email', 'Work email', input('je-email', { name: 'email', type: 'email', autocomplete: 'email', value: v.email }), { error: e.email })}</div>
      ${field('je-pass', 'Password', input('je-pass', { name: 'password', type: 'password', autocomplete: 'new-password' }), { error: e.password })}
      <button class="btn btn--primary btn--full" type="submit">Create employer account</button>
    </form><p class="s14">Already have an account? <a href="#/login">Log in</a></p>`)];
}

// ---------- shared job logic ----------
const hourly = (p) => (p.unit === 'hour' ? p.min : Math.round(p.min / 2080));
const hoursB = (h) => (h < 20 ? 'lt20' : h <= 30 ? '20_30' : 'ft');
const payB = (p) => { const x = hourly(p); return x < 30 ? 'lt30' : x < 50 ? '30_50' : 'gt50'; };
const region = (loc) => tax(loc).region;
export const activeJobs = () => S.db.jobs.filter((j) => j.status === 'active').sort((a, b) => b.posted.localeCompare(a.posted));

const JOB_FILTERS = [
  ['season', 'Season fit', () => values('season').map((x) => [x.id, x.label])],
  ['arrangement', 'Arrangement', () => values('arrangement').map((x) => [x.id, x.label])],
  ['hours', 'Hours', () => [['lt20', 'Under 20 hrs/week'], ['20_30', '20 to 30 hrs/week'], ['ft', 'Full time']]],
  ['pay', 'Pay range', () => [['lt30', 'Under $30/hr'], ['30_50', '$30 to $50/hr'], ['gt50', '$50/hr and up']]],
  ['industry', 'Industry', () => values('industry').filter((x) => S.db.jobs.some((j) => j.industry === x.id)).map((x) => [x.id, x.label])],
  ['location', 'Location', () => [['minneapolis', 'Minneapolis'], ['st_paul', 'St. Paul'], ['suburbs', 'Suburbs'], ['remote', 'Remote']]],
];
function jobMatches(j, f) {
  if (f.season && !j.seasons.includes(f.season)) return false;
  if (f.arrangement && j.arrangement !== f.arrangement) return false;
  if (f.hours && hoursB(j.hours_per_week) !== f.hours) return false;
  if (f.pay && payB(j.pay) !== f.pay) return false;
  if (f.industry && j.industry !== f.industry) return false;
  if (f.location && region(j.location) !== f.location) return false;
  if (f.q) {
    const c = companyOf(j.company);
    const hay = [j.title, c.name, ...j.skills.map(lab)].join(' ').toLowerCase();
    if (!hay.includes(f.q.toLowerCase())) return false;
  }
  return true;
}
export function filterBar(scope, defs, f) {
  return html`<div class="filters">${defs.map(([k, l, opts]) => html`<label class="fsel"><span>${l}</span>${select(`f-${scope}-${k}`, [['', `Any`], ...opts()], f[k] || '', { 'data-filter': `${scope}.${k}` })}</label>`)}</div>`;
}
export const searchBox = (scope, ph, val) => html`<label class="search">${icon('search', 18)}<span class="sr">Search</span><input id="q-${scope}" type="search" placeholder="${ph}" value="${val || ''}" data-filter="${scope}.q"></label>`;
ACT.clearFilters = (scope) => { U[scope] = {}; rerender(); };
ACT.toggleFilters = () => { U.fOpen = !U.fOpen; rerender(); };

function jobDetail(j, opts = {}) {
  const v = viewer();
  const c = companyOf(j.company);
  const ct = c.contacts.find((x) => x.id === j.posted_by) || c.contacts[0];
  const mine = v.role === 'member' && S.db.applications.find((a) => a.job === j.id && a.member === v.member);
  const saved = v.role === 'member' && (S.session.saved || {})[j.id];
  let action;
  if (v.role === 'visitor') action = html`${btn('Log in to apply', `#/login?next=${encodeURIComponent('#/jobs/' + j.id)}`)}<a class="btn btn--secondary" href="#/join">Join free</a>`;
  else if (v.role === 'member') action = mine
    ? html`<span class="applied" role="status">${icon('check', 18)}Applied with your profile · ${pill(mine.status)}</span>`
    : html`<button class="btn btn--primary" type="button" data-act="apply" data-arg="${j.id}">Apply with my profile</button>`;
  else action = html`<p class="muted s14">Only member accounts can apply.</p>`;
  const save = v.role === 'member' ? html`<button class="btn ${saved ? 'btn--saved' : 'btn--secondary'}" type="button" data-act="saveJob" data-arg="${j.id}" aria-pressed="${saved ? 'true' : 'false'}">${icon('save', 16)}${saved ? 'Saved' : 'Save'}</button>` : '';
  return html`<article class="card detail">
    ${opts.back ? html`<button type="button" class="backlink" data-act="${opts.back}">${icon('back', 18)}All jobs</button>` : opts.backHref ? back('All jobs', opts.backHref) : ''}
    <div class="detail__head">${mono(c, 60)}<div>${opts.backHref ? html`<h1 class="h2d">${j.title}</h1>` : html`<h2 class="h2d">${j.title}</h2>`}<p class="muted s15">${c.name} · ${lab(j.location)}</p></div></div>
    ${chips([lab(j.type), j.hours_note, lab(j.arrangement), fPay(j.pay)])}
    <div class="btns">${action}${save}</div>
    ${mine ? html`<p class="muted s14">${c.name} sees your public profile. Private fields stay private.</p>` : ''}
    <div class="stack8"><p class="label">Season fit</p>${tchips(j.seasons, 'chip--tint')}</div>
    <div class="stack8"><p class="label">About the role</p><p class="body">${j.summary}</p>${j.highlights.length ? html`<ul class="dots">${j.highlights.map((h) => html`<li>${h}</li>`)}</ul>` : ''}</div>
    <div class="stack8"><p class="label">Skills</p>${tchips(j.skills)}</div>
    ${ct ? html`<div class="stack8"><p class="label">Hiring contact</p><div class="person">${avatar({ ...ct, initials: ct.name.split(' ').map((w) => w[0]).join('') }, 48)}<div><b>${ct.name}</b><p class="muted s13">${ct.title}</p></div></div></div>` : ''}
    <div class="detail__foot"><span class="muted s13">Posted ${fDate(j.posted)}</span><span class="fits">Candidates never pay.</span></div>
  </article>`;
}

ACT.apply = (jid) => {
  const v = viewer();
  if (!can('apply', v)) { go(`#/login?next=${encodeURIComponent('#/jobs/' + jid)}`); return; }
  St.apply(jid, v.member);
  U.flash = `Applied. ${companyOf(jobOf(jid).company).name} has your profile.`;
  rerender();
};
ACT.saveJob = (jid) => { S.session.saved = { ...(S.session.saved || {}), [jid]: !(S.session.saved || {})[jid] }; St.save(); rerender(); };
ACT.openJob = (jid) => { U.job = jid; rerender(); };
ACT.closeJob = () => { U.job = null; rerender(); };

export function pageJobs() {
  const f = U.jobs || (U.jobs = {});
  const list = activeJobs().filter((j) => jobMatches(j, f));
  const wide = window.matchMedia('(min-width: 900px)').matches;
  const selId = U.job || (wide ? (list[0] && list[0].id) : null);
  const sel = selId && jobOf(selId);
  const row = (j) => {
    const c = companyOf(j.company);
    const saved = (S.session.saved || {})[j.id];
    return html`<button type="button" class="jrow ${j.id === selId ? 'is-on' : ''}" data-act="openJob" data-arg="${j.id}" ${j.id === selId ? raw('aria-current="true"') : ''}>
      ${mono(c, 42)}<span class="jrow__b"><b>${j.title}</b><span class="muted s13">${c.name} · ${lab(j.location)}</span>
      <span class="chips">${chip(lab(j.type))}${chip(lab(j.arrangement))}${chip(fPay(j.pay))}</span><span class="fits">Fits ${j.seasons.map(lab).join(' · ')}</span></span>${saved ? icon('save', 18, 'gold') : ''}</button>`;
  };
  const banner = html`<div class="banner"><img src="/img/scene-9359.jpg" alt="A woman in a cream coat walking to work downtown"><div><h1 class="h1 on-green">Jobs that fit your season</h1><p class="on-green">${plural(activeJobs().length, 'open role')} from Twin Cities employers. Candidates never pay.</p></div></div>`;
  const listView = html`
    <div class="searchrow">${searchBox('jobs', 'Search by title, company or skill', f.q)}<button type="button" class="btn btn--secondary btn--filters" data-act="toggleFilters" aria-expanded="${U.fOpen ? 'true' : 'false'}">${icon('filter', 18)}Filters</button></div>
    <div class="fwrap ${U.fOpen ? 'is-open' : ''}">${filterBar('jobs', JOB_FILTERS, f)}</div>
    <div class="countrow"><p class="t14b">${plural(list.length, 'job')}</p><button type="button" class="linkbtn" data-act="clearFilters" data-arg="jobs">Clear filters</button></div>`;
  const listCol = html`<div class="jlist">${list.map(row)}${list.length ? '' : html`<div class="card"><p class="t16">No jobs match these filters.</p><p class="muted s14">Try a different season or clear the filters.</p></div>`}</div>`;
  const body = html`${banner}${!wide && sel ? jobDetail(sel, { back: 'closeJob' }) : html`${listView}<div class="split">${listCol}${wide ? html`<div class="split__d">${sel ? jobDetail(sel) : ''}</div>` : ''}</div>`}`;
  return layoutFor('jobs', body);
}

export function pageJob(id) {
  const j = jobOf(id);
  if (!j) return layoutFor('jobs', html`<div class="card"><p class="t16">This job is no longer posted.</p>${back('All jobs', '#/jobs')}</div>`);
  return layoutFor('jobs', jobDetail(j, { backHref: '#/jobs' }));
}

// Visitors and non-members browse jobs and events inside the site frame; members get the portal.
import { siteHeader, siteFooter } from './site.js';
export function layoutFor(tab, body) {
  const v = viewer();
  if (v.role === 'member') return shell('member', tab, body);
  if (v.role === 'employer' || v.role === 'employer_admin') return shell('employer', '', body);
  if (v.role === 'admin' || v.role === 'staff') return shell('admin', '', body);
  return html`${siteHeader(tab)}<main class="pmain pmain--site"><div class="wrap">${flash()}${body}</div></main>${siteFooter()}`;
}

// ---------- events ----------
const EV_KINDS = [['', 'All'], ['event_type.workshop', 'Workshops'], ['event_type.career_fair', 'Career fairs'], ['event_type.member_meetup', 'Member meetups']];
ACT.evKind = (k) => { U.evKind = k; rerender(); };

export function myRsvp(eid, v = viewer()) {
  return v.role === 'member' ? S.db.rsvps.find((r) => r.event === eid && r.member === v.member && r.status === 'confirmed') : null;
}

function eventCardP(e) {
  const going = myRsvp(e.id);
  return html`<a class="ecard" href="#/events/${e.id}"><img src="/${e.image}" alt="">
    <div class="ecard__b"><div class="ecard__top"><span class="kicker">${lab(e.type)}</span>${e.ticket_price ? chip(`Ticketed · $${e.ticket_price}`, 'chip--gold') : chip('Free', 'chip--tint')}</div>
    <h3 class="h4s">${e.title}</h3><p class="meta">${icon('events', 16)}${fDayShort(e.date)} · ${fTimeRange(e.start_time, e.end_time)}</p><p class="meta">${icon('pin', 16)}${e.venue.name}</p>
    ${going ? html`<p class="going">${icon('check', 16)}You are going</p>` : html`<p class="muted s13">${plural(rsvpCount(e.id), 'person', 'people')} going</p>`}</div></a>`;
}

export function pageEvents() {
  const k = U.evKind || '';
  const list = upcoming().filter((e) => !k || e.type === k);
  return layoutFor('events', html`
    <div class="banner"><img src="/img/scene-9361.jpg" alt="Women talking at a networking event"><div><h1 class="h1 on-green">Events</h1><p class="on-green">Workshops, career fairs and member meetups.</p></div></div>
    <div class="schips schips--sm" role="group" aria-label="Event type">${EV_KINDS.map(([id, t]) => html`<button type="button" class="schip ${k === id ? 'is-on' : ''}" aria-pressed="${k === id ? 'true' : 'false'}" data-act="evKind" data-arg="${id}"><b>${t}</b></button>`)}</div>
    <div class="grid3">${list.map(eventCardP)}</div>`);
}

ACT.rsvp = (eid) => {
  const v = viewer();
  if (!can('rsvp', v)) { go(`#/login?next=${encodeURIComponent('#/events/' + eid)}`); return; }
  if (myRsvp(eid)) return;
  St.rsvp(eid, v.member);
  U.flash = 'You are going. We added it to your events.';
  rerender();
};
ACT.cancelRsvp = (eid) => { St.cancelRsvp(eid, viewer().member); U.flash = 'Your RSVP is cancelled.'; rerender(); };
ACT.buyTicket = (eid) => {
  const v = viewer();
  if (!can('rsvp', v)) { go(`#/login?next=${encodeURIComponent('#/events/' + eid)}`); return; }
  U.ticketFor = eid; rerender();
};
ACT.closeTicket = () => { U.ticketFor = null; rerender(); };
FORMS.ticket = (fd, form) => {
  const eid = U.ticketFor;
  const ev = eventOf(eid);
  const v = viewer();
  runCheckout('ticket', fd, (card) => {
    const p = St.addPayment({ type: 'event_ticket', amount: ev.ticket_price, ref: { event: eid }, payer: { member: v.member }, card });
    St.rsvp(eid, v.member, p);
    U.ticketFor = null;
    U.ticketReceipt = { event: eid, payment: p.id };
  });
};

export function pageEvent(id) {
  const e = eventOf(id);
  if (!e) return layoutFor('events', html`<div class="card"><p class="t16">This event is not on the calendar.</p>${back('All events', '#/events')}</div>`);
  const v = viewer();
  const c = companyOf(e.sponsor.company);
  const going = myRsvp(e.id);
  const count = rsvpCount(e.id);
  const left = e.capacity - count;
  let action;
  if (U.ticketReceipt && U.ticketReceipt.event === e.id) {
    const p = byPay(U.ticketReceipt.payment);
    action = html`<div class="card ok"><p class="t16 flex6">${icon('check', 18)}Ticket confirmed.</p>${receiptRows([['Event', e.title], ['Date', fDateLong(e.date)], ['Paid', money(p.amount) + '.00'], ['Card', `${p.card.brand} ending ${p.card.last4}`], ['Receipt', p.receipt]])}</div>`;
  } else if (U.ticketFor === e.id) {
    action = html`<div class="ticketco"><div class="card summary"><p class="label">Order summary</p><p class="t16">${e.title}</p><p class="muted s14">${fDateLong(e.date)} · ${fTimeRange(e.start_time, e.end_time)}</p>
      <div class="sumrow"><span>1 ticket</span><b>${money(e.ticket_price)}.00</b></div><div class="sumrow sumrow--total"><span>Due today</span><b>${money(e.ticket_price)}.00</b></div>
      <button type="button" class="linkbtn" data-act="closeTicket">Cancel</button></div>
      ${cardForm('ticket', 'ticket', `Pay ${money(e.ticket_price)}.00`, { name: (memberOf(v.member) || {}).name })}</div>`;
  } else if (going) {
    action = e.ticket_price
      ? html`<span class="applied" role="status">${icon('check', 18)}Ticket confirmed</span>`
      : html`<span class="applied" role="status">${icon('check', 18)}You are going</span><button type="button" class="linkbtn" data-act="cancelRsvp" data-arg="${e.id}">Cancel RSVP</button>`;
  } else if (v.role === 'visitor') {
    action = html`${btn(e.ticket_price ? 'Log in to get tickets' : 'Log in to RSVP', `#/login?next=${encodeURIComponent('#/events/' + e.id)}`)}<a class="btn btn--secondary" href="#/join">Join free</a>`;
  } else if (v.role === 'member') {
    action = e.ticket_price
      ? html`<button type="button" class="btn btn--primary" data-act="buyTicket" data-arg="${e.id}">Get tickets · $${e.ticket_price}</button>`
      : html`<button type="button" class="btn btn--primary" data-act="rsvp" data-arg="${e.id}">RSVP</button>`;
  } else action = html`<p class="muted s14">RSVPs are for member accounts.</p>`;
  const facts = html`<div class="facts">
    <div>${icon('events', 20)}<div><b>${fDateLong(e.date)}</b><p class="muted s13">${fTimeRange(e.start_time, e.end_time)}</p></div></div>
    <div>${icon('pin', 20)}<div><b>${e.venue.name}</b><p class="muted s13">${e.venue.area}</p></div></div>
    <div>${icon('members', 20)}<div><b>${plural(count, 'person', 'people')} going</b><p class="muted s13">${left > 0 ? plural(left, 'spot') + ' left' : 'Waitlist'}</p></div></div></div>`;
  const sponsor = html`<div class="sponsor"><p class="label">Sponsored by</p><div class="person">${mono(c, 64)}<div><b>${c.name}</b><p class="muted s13">${lab(c.industry)}</p></div></div></div>`;
  return layoutFor('events', html`<article class="event">
    ${back('All events', '#/events')}
    <img class="event__img" src="/${e.image}" alt="">
    <div class="event__grid">
      <div class="stack18">
        <div class="flex10"><span class="kicker">${lab(e.type)}</span>${e.ticket_price ? chip(`Ticketed · $${e.ticket_price}`, 'chip--gold') : chip('Free', 'chip--tint')}</div>
        <h1 class="h1">${e.title}</h1><p class="body">${e.summary}</p>
        <div class="btns">${action}</div>
        <div class="stack8"><p class="label">Agenda</p><ul class="agenda">${e.agenda.map((a) => html`<li><span>${fTime(a.time)}</span>${a.item}</li>`)}</ul></div>
      </div>
      <aside class="card stack18">${facts}${sponsor}</aside>
    </div></article>`);
}
const byPay = (id) => S.db.payments.find((p) => p.id === id);

// ---------- member home ----------
export function completeness(m) {
  const checks = [['photo', 'Add a photo', !!m.photo], ['headline', 'Add a headline', m.headline && m.headline !== 'New member'], ['location', 'Add your location', !!m.location],
    ['seasons', 'Pick your seasons', m.seasons.length > 0], ['roles', 'Add roles you hold', m.private.roles.length > 0], ['skills', 'Add your skills', m.skills.length > 0],
    ['industries', 'Add your industries', m.industries.length > 0], ['arrangement', 'Choose a work arrangement', !!m.arrangement],
    ['availability', 'Set your availability', m.private.availability.length > 0], ['open_to', 'Say what you are open to', m.open_to.length > 0]];
  const done = checks.filter((c) => c[2]).length;
  return { pct: Math.round((done / checks.length) * 100), missing: checks.filter((c) => !c[2]).map((c) => c[1]) };
}

function compCard(m) {
  const c = completeness(m);
  return html`<div class="comp"><div class="comp__top"><p class="label label--lg">Profile completeness</p><b>${c.pct}%</b></div>
    <div class="bar" role="progressbar" aria-valuenow="${c.pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Profile completeness"><span style="width:${c.pct}%"></span></div>
    ${c.missing.length ? html`<p>${c.missing[0]} so employers and members can find you.</p><div>${btn(c.missing.length ? 'Finish my profile' : 'View profile', '#/profile?edit=1', 'gold', 'btn--sm')}</div>` : html`<p>Your profile is complete.</p>`}</div>`;
}

export function pageMemberHome() {
  const v = viewer();
  const m = me(v);
  const applied = new Set(S.db.applications.filter((a) => a.member === m.id).map((a) => a.job));
  const fits = activeJobs().filter((j) => j.seasons.some((s) => m.seasons.includes(s)) && !applied.has(j.id)).slice(0, 3);
  const apps = applicationsFor(v).slice().sort((a, b) => b.applied.localeCompare(a.applied));
  const like = S.db.members.filter((x) => x.id !== m.id && x.seasons.some((s) => m.seasons.includes(s))).sort((a, b) => (b.photo ? 1 : 0) - (a.photo ? 1 : 0)).slice(0, 3);
  const evs = upcoming(3);
  const first = m.name.split(' ')[0];
  const jobsB = html`<section>${sect('Jobs that fit your season', 'See all', '#/jobs')}<div class="stack10">${fits.length ? fits.map((j) => {
    const c = companyOf(j.company);
    return html`<a class="mini" href="#/jobs/${j.id}">${mono(c, 40)}<span><b>${j.title}</b><span class="muted s13">${c.name}</span><span class="chips">${chip(lab(j.type))}${chip(fPay(j.pay))}</span></span></a>`;
  }) : html`<p class="muted s14">${m.seasons.length ? 'You have applied to every match for now.' : 'Pick your seasons on your profile to see matches.'}</p>`}</div></section>`;
  const appsB = html`<section>${sect('Your applications')}<div class="list">${apps.length ? apps.map((a) => {
    const j = jobOf(a.job);
    return html`<a class="li" href="#/jobs/${j.id}"><div><b>${j.title}</b><p class="muted s13">${companyOf(j.company).name} · Applied ${fDate(a.applied)}</p></div>${pill(a.status)}</a>`;
  }) : html`<p class="muted s14 pad12">No applications yet.</p>`}</div></section>`;
  const likeB = html`<section>${sect('Members like you', 'Directory', '#/members')}<div class="list">${like.map((x) => html`<a class="li li--p" href="#/members/${x.id}">${avatar(x, 46)}<div><b>${x.name}</b><p class="s13">${x.headline}</p></div></a>`)}</div></section>`;
  const evB = html`<section>${sect('Upcoming events', 'All events', '#/events')}<div class="list">${evs.map((e) => html`<a class="li li--p" href="#/events/${e.id}"><span class="datebox datebox--sm"><span>${fDate(e.date).split(' ')[0].toUpperCase()}</span><b>${fDate(e.date).split(' ')[1]}</b></span><div><b>${e.title}</b><p class="muted s13">${lab(e.type)} · ${e.ticket_price ? 'Ticketed' : 'Free'}${myRsvp(e.id) ? ' · You are going' : ''}</p></div></a>`)}</div></section>`;
  return shell('member', 'home', html`
    <div class="greet">${avatar(m, 64)}<div><h1 class="h1p">Welcome back, ${first}</h1>${tchips(m.seasons, 'chip--tint')}</div></div>
    <div class="two"><div class="stack36">${jobsB}${appsB}</div><div class="stack36">${compCard(m)}${evB}${likeB}</div></div>`);
}

// ---------- profile ----------
ACT.editProfile = () => { U.editProfile = true; rerender(); };
ACT.cancelProfile = () => { U.editProfile = false; rerender(); };
FORMS.profile = (fd) => {
  const v = viewer();
  const m = me(v);
  const name = String(fd.get('name') || '').trim();
  const e = {};
  if (!name) e.name = 'Add your name.';
  if (!fd.getAll('seasons').length) e.seasons = 'Pick at least one season.';
  U.profErr = e;
  if (Object.keys(e).length) return rerender();
  const hours = String(fd.get('hours') || '').trim();
  St.updateMember(m.id, {
    public: { name, headline: String(fd.get('headline') || '').trim() || m.headline, location: fd.get('location'), bio: String(fd.get('bio') || '').trim(),
      seasons: fd.getAll('seasons'), skills: fd.getAll('skills'), industries: fd.getAll('industries'), arrangement: fd.get('arrangement'),
      open_to: fd.getAll('open_to'), experience: fd.get('experience'), ...(U.newPhoto ? { photo: U.newPhoto } : {}) },
    private: { roles: fd.getAll('roles'), transitions: fd.getAll('transitions'), availability: fd.getAll('availability'), hours_per_week: hours ? Number(hours) : null },
  });
  m.initials = name.split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
  St.save();
  U.newPhoto = null; U.editProfile = false;
  U.flash = 'Profile saved.';
  rerender();
};

function prow(label, content, priv = false) {
  return html`<div class="prow"><div class="prow__l"><p class="label">${label}</p>${priv ? html`<span class="private">${icon('lock', 13)}Private</span>` : ''}</div><div class="prow__v">${content}${priv ? privateNote() : ''}</div></div>`;
}

export function pageProfile() {
  const v = viewer();
  const m = me(v);
  if (route.query.edit) { U.editProfile = true; route.query.edit = null; history.replaceState(null, '', '#/profile'); }
  const c = completeness(m);
  if (!U.editProfile) {
    const empty = (t) => html`<button type="button" class="addbtn" data-act="editProfile">${icon('plus', 16)}${t}</button>`;
    return shell('member', 'profile', html`
      <div class="card phead">${avatar(m, 120)}<div class="phead__t"><h1 class="h1p">${m.name}</h1><p class="body">${m.headline}</p><p class="muted s14 flex6">${icon('pin', 15)}${lab(m.location)}</p>
        <div class="chips">${m.seasons.map((s) => chip(lab(s), 'chip--green'))}${chip('Candidates never pay', 'chip--gold')}</div></div>
        <div><button type="button" class="btn btn--secondary" data-act="editProfile">Edit profile</button></div></div>
      <div class="mt18">${compCard(m)}</div>
      <div class="card plist">
        ${prow('About', m.bio ? html`<p class="body">${m.bio}</p>` : empty('Add a short bio'))}
        ${prow('Seasons of life', m.seasons.length ? tchips(m.seasons, 'chip--tint') : empty('Pick your seasons'))}
        ${prow('Life transitions', m.private.transitions.length ? tchips(m.private.transitions) : html`<p class="muted s14">None added.</p>`, true)}
        ${prow('Roles held', m.private.roles.length ? tchips(m.private.roles) : empty('Add roles you hold'), true)}
        ${prow('Skills', m.skills.length ? tchips(m.skills) : empty('Add your skills'))}
        ${prow('Industries', m.industries.length ? tchips(m.industries) : empty('Add your industries'))}
        ${prow('Experience', chips([lab(m.experience)]))}
        ${prow('Work arrangement', chips([lab(m.arrangement)]))}
        ${prow('Availability', m.private.availability.length || m.private.hours_per_week ? chips([...(m.private.hours_per_week ? [`${m.private.hours_per_week} hrs/week`] : []), ...m.private.availability.map(lab)]) : empty('Set your availability'), true)}
        ${prow('Open to', m.open_to.length ? tchips(m.open_to, 'chip--tint') : empty('Say what you are open to'))}
      </div>`);
  }
  const e = U.profErr || {};
  const vals = (cat) => values(cat).map((x) => [x.id, x.label]);
  const groups = {};
  values('skill').forEach((s) => { (groups[s.group] = groups[s.group] || []).push([s.id, s.label]); });
  const gname = { finance: 'Finance', leadership: 'Leadership', operations: 'Operations', people: 'People and HR', health: 'Health care', education: 'Education', communication: 'Communication', marketing: 'Marketing', nonprofit: 'Nonprofit', legal: 'Legal', tech: 'Technology', tools: 'Tools' };
  return shell('member', 'profile', html`<form class="card form" data-form="profile" novalidate>
    <h1 class="h1p">Edit profile</h1>
    <div class="photorow">${avatar(U.newPhoto ? { photo: U.newPhoto, name: m.name } : m, 80)}<label class="btn btn--secondary btn--sm" for="pf-photo">Change photo</label><input id="pf-photo" class="sr" type="file" accept="image/*" data-photo="1"></div>
    <div class="g2">${field('pf-name', 'Name', input('pf-name', { name: 'name', value: m.name, autocomplete: 'name' }), { error: e.name })}${field('pf-head', 'Headline', input('pf-head', { name: 'headline', value: m.headline }))}</div>
    <div class="g2">${field('pf-loc', 'Location', select('pf-loc', vals('location'), m.location, { name: 'location' }))}${field('pf-exp', 'Experience', select('pf-exp', vals('experience'), m.experience, { name: 'experience' }))}</div>
    ${field('pf-bio', 'About', raw(`<textarea id="pf-bio" name="bio" rows="3">${(m.bio || '').replace(/</g, '&lt;')}</textarea>`))}
    <fieldset class="fs"><legend>Seasons of life</legend>${checkChips('seasons', vals('season'), m.seasons)}<p class="hint">Pick one or more. We never show your age.</p>${e.seasons ? html`<p class="err" role="alert">${e.seasons}</p>` : ''}</fieldset>
    <fieldset class="fs"><legend>Roles held <span class="private">${icon('lock', 13)}Private</span></legend>${checkChips('roles', vals('role'), m.private.roles)}${privateNote()}</fieldset>
    <fieldset class="fs"><legend>Life transitions <span class="private">${icon('lock', 13)}Private</span></legend>${checkChips('transitions', vals('transition'), m.private.transitions)}${privateNote()}</fieldset>
    <fieldset class="fs"><legend>Skills</legend>${Object.entries(groups).map(([g, items]) => html`<details class="sgroup" ${items.some(([id]) => m.skills.includes(id)) ? raw('open') : ''}><summary>${gname[g] || g} <span class="muted">${items.filter(([id]) => m.skills.includes(id)).length || ''}</span></summary>${checkChips('skills', items, m.skills)}</details>`)}</fieldset>
    <fieldset class="fs"><legend>Industries</legend>${checkChips('industries', vals('industry'), m.industries)}</fieldset>
    <fieldset class="fs"><legend>Work arrangement</legend>${checkChips('arrangement', vals('arrangement'), [m.arrangement], 'radio')}</fieldset>
    <fieldset class="fs"><legend>Availability <span class="private">${icon('lock', 13)}Private</span></legend>${checkChips('availability', vals('availability'), m.private.availability)}
      <div class="mt12 w200">${field('pf-hours', 'Hours per week', input('pf-hours', { name: 'hours', type: 'number', min: 0, max: 60, value: m.private.hours_per_week ?? '' }))}</div>${privateNote()}</fieldset>
    <fieldset class="fs"><legend>Open to</legend>${checkChips('open_to', vals('open_to'), m.open_to)}</fieldset>
    <div class="btns"><button class="btn btn--primary" type="submit">Save profile</button><button class="btn btn--secondary" type="button" data-act="cancelProfile">Cancel</button></div>
  </form>`);
}

// ---------- directory ----------
const DIR_FILTERS = [
  ['season', 'Season', () => values('season').map((x) => [x.id, x.label])],
  ['open_to', 'Open to', () => values('open_to').map((x) => [x.id, x.label])],
  ['arrangement', 'Work arrangement', () => values('arrangement').map((x) => [x.id, x.label])],
  ['industry', 'Industry', () => values('industry').filter((x) => S.db.members.some((m) => m.industries.includes(x.id))).map((x) => [x.id, x.label])],
  ['experience', 'Experience', () => values('experience').map((x) => [x.id, x.label])],
  ['location', 'Location', () => [['minneapolis', 'Minneapolis'], ['st_paul', 'St. Paul'], ['suburbs', 'Suburbs']]],
];
function memberMatches(m, f) {
  if (f.season && !m.seasons.includes(f.season)) return false;
  if (f.open_to && !m.open_to.includes(f.open_to)) return false;
  if (f.arrangement && m.arrangement !== f.arrangement) return false;
  if (f.industry && !m.industries.includes(f.industry)) return false;
  if (f.experience && m.experience !== f.experience) return false;
  if (f.location && region(m.location) !== f.location) return false;
  if (f.q && ![m.name, m.headline, ...m.skills.map(lab)].join(' ').toLowerCase().includes(f.q.toLowerCase())) return false;
  return true;
}
export function pageMembers() {
  const f = U.members || (U.members = {});
  const list = directoryFor().filter((m) => memberMatches(m, f));
  return shell('member', 'members', html`${ptitle('Members', 'Women across every season in the Twin Cities. Roles, availability and life transitions stay private.')}
    <div class="searchrow">${searchBox('members', 'Search by name, headline or skill', f.q)}<button type="button" class="btn btn--secondary btn--filters" data-act="toggleFilters" aria-expanded="${U.fOpen ? 'true' : 'false'}">${icon('filter', 18)}Filters</button></div>
    <div class="fwrap ${U.fOpen ? 'is-open' : ''}">${filterBar('members', DIR_FILTERS, f)}</div>
    <div class="countrow"><p class="t14b">${plural(list.length, 'member')}</p><button type="button" class="linkbtn" data-act="clearFilters" data-arg="members">Clear filters</button></div>
    <div class="mgrid">${list.map((m) => html`<a class="mcard" href="#/members/${m.id}"><span class="mcard__top">${avatar(m, 54)}<span><b>${m.name}</b><span class="s13">${m.headline}</span></span></span>
      ${tchips(m.seasons, 'chip--tint')}<span class="stack6"><span class="label label--xs">Open to</span>${tchips(m.open_to)}</span><span class="muted s13 flex6">${icon('pin', 14)}${lab(m.location)}</span></a>`)}</div>
    ${list.length ? '' : html`<div class="card"><p class="t16">No members match these filters.</p></div>`}`);
}

ACT.intro = (id) => { S.session.intros = { ...(S.session.intros || {}), [id]: true }; St.save(); rerender(); };
export function pageMember(id) {
  const v = viewer();
  const raw0 = memberOf(id);
  if (!raw0 || raw0.id === v.member) { go(raw0 ? '#/profile' : '#/members'); return ''; }
  const m = memberView(raw0, v);
  const asked = (S.session.intros || {})[id];
  return shell('member', 'members', html`<article class="card detail">${back('All members', '#/members')}
    <div class="phead phead--plain">${avatar(m, 96)}<div class="phead__t"><h1 class="h1p">${m.name}</h1><p class="body">${m.headline}</p><p class="muted s14 flex6">${icon('pin', 15)}${lab(m.location)}</p></div></div>
    ${asked ? html`<p class="applied" role="status">${icon('check', 18)}Intro requested. GEM &amp; Co. will connect you both by email.</p>` : html`<div><button type="button" class="btn btn--primary" data-act="intro" data-arg="${id}">Request an intro</button></div>`}
    ${m.bio ? html`<p class="body">${m.bio}</p>` : ''}
    <div class="g2 gap18">
      <div class="stack8"><p class="label">Seasons</p>${tchips(m.seasons, 'chip--tint')}</div>
      <div class="stack8"><p class="label">Open to</p>${tchips(m.open_to)}</div>
      <div class="stack8"><p class="label">Skills</p>${tchips(m.skills)}</div>
      <div class="stack8"><p class="label">Industries</p>${m.industries.length ? tchips(m.industries) : html`<p class="muted s14">Not added yet.</p>`}</div>
      <div class="stack8"><p class="label">Experience</p>${chips([lab(m.experience)])}</div>
      <div class="stack8"><p class="label">Work arrangement</p>${chips([lab(m.arrangement)])}</div>
    </div></article>`);
}
