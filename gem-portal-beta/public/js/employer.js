// Employer portal: dashboard, company page, posting, plan, checkout, receipt, applicants.
import * as St from './store.js';
import { S, lab, values, companyOf, memberOf, jobOf, todayISO, addDays, daysBetween } from './store.js';
import { viewer, can, applicationsFor, canChangeStatus, memberView } from './perm.js';
import { html, raw, icon, chip, chips, tchips, avatar, mono, pill, btn, back, field, input, select, checkChips, statTile,
  fDate, fDateY, fPay, money, money2, plural, ACT, FORMS, U, route, rerender, go } from './ui.js';
import { shell, ptitle, sect } from './portal.js';
import { cardForm, runCheckout, receiptRows } from './checkout.js';

const PRICE = { one_time: 375, monthly: 350 };
const PLAN_NAME = { one_time: 'One 30-day post', monthly: 'Monthly post' };

export function billingOf(j) {
  const t = todayISO();
  if (j.plan.type === 'one_time') {
    const end = addDays(j.posted, 30);
    return { label: '30-day post', when: end >= t ? `Ends ${fDate(end)}` : `Ended ${fDate(end)}`, next: null };
  }
  let d = j.posted;
  while (d <= t) d = addDays(d, 30);
  return { label: 'Monthly', when: `Renews ${fDate(d)}`, next: d };
}

const myCompany = () => companyOf(viewer().company);
const myJobs = () => S.db.jobs.filter((j) => j.company === viewer().company && j.status === 'active').sort((a, b) => b.posted.localeCompare(a.posted));

// ---------- dashboard ----------
export function pageDashboard() {
  const v = viewer();
  const c = myCompany();
  const ct = c.contacts.find((x) => x.id === v.contact);
  const jobs = myJobs();
  const apps = applicationsFor(v);
  const n = (s) => apps.filter((a) => a.status === s).length;
  const tiles = html`<div class="tiles">${statTile('Active posts', jobs.length, '', true)}${statTile('Applicants', apps.length)}${statTile('New', n('new'))}${statTile('Interviews', n('interview'))}</div>`;
  const posts = html`<section>${sect('Your posts')}<div class="tablewrap"><table class="tbl tbl--stack"><thead><tr><th>Post</th><th>Plan</th><th>Billing</th><th class="r">Applicants</th><th><span class="sr">Action</span></th></tr></thead><tbody>
    ${jobs.map((j) => { const b = billingOf(j); const k = apps.filter((a) => a.job === j.id).length; return html`<tr><td data-l="Job"><b>${j.title}</b><p class="muted s13">${j.hours_note} · ${lab(j.arrangement)}</p></td><td data-l="Plan">${chip(b.label, 'chip--tint')}</td><td data-l="Billing">${b.when}</td><td data-l="Applicants" class="r">${k}</td><td data-l="Action" class="r"><a class="morelink" href="#/employer/applicants?job=${j.id}">View applicants</a></td></tr>`; })}
    ${jobs.length ? '' : html`<tr><td colspan="5"><p class="muted">No active posts yet. ${btn('Post a job', '#/employer/post', 'primary', 'btn--sm')}</p></td></tr>`}
    </tbody></table></div></section>`;
  const recent = apps.slice().sort((a, b) => b.applied.localeCompare(a.applied)).slice(0, 4);
  const rec = html`<section>${sect('Recent applicants', 'All', '#/employer/applicants')}<div class="list">${recent.map((a) => { const m = memberOf(a.member); return html`<a class="li li--p" href="#/employer/applicants?app=${a.id}">${avatar(m, 40)}<div><b>${m.name}</b><p class="muted s13">${jobOf(a.job).title}</p></div>${pill(a.status)}</a>`; })}${recent.length ? '' : html`<p class="muted s14 pad12">No applicants yet.</p>`}</div></section>`;
  let billing = '';
  if (can('see_billing', v)) {
    const charges = jobs.map((j) => ({ j, b: billingOf(j) })).filter((x) => x.b.next).sort((a, b) => a.b.next.localeCompare(b.b.next));
    const card = S.db.payments.filter((p) => p.payer.company === c.id && p.card).slice(-1)[0];
    billing = html`<section>${sect('Upcoming charges')}<div class="list">${charges.map(({ j, b }) => html`<div class="li"><span>${fDate(b.next)} · ${j.title}</span><b>${money(350)}</b></div>`)}${charges.length ? '' : html`<p class="muted s14 pad12">No monthly posts renewing.</p>`}</div>
      <p class="muted s13 mt8">${card ? `${card.card.brand} ending ${card.card.last4}. ` : ''}Monthly posts renew until you close them.</p></section>`;
  }
  return shell('employer', 'dashboard', html`${ptitle(c.name, `Welcome back, ${ct ? ct.name.split(' ')[0] : ''}.`, btn('Post a job', '#/employer/post'))}${tiles}
    <div class="two"><div>${posts}</div><div class="stack32">${rec}${billing}</div></div>`);
}

// ---------- company page ----------
ACT.editCompany = () => { U.editCompany = true; rerender(); };
ACT.cancelCompany = () => { U.editCompany = false; rerender(); };
FORMS.company = (fd) => {
  const c = myCompany();
  const name = String(fd.get('name') || '').trim();
  if (!name) { U.coErr = { name: 'Add the company name.' }; return rerender(); }
  U.coErr = {};
  St.updateCompany(c.id, { name, industry: fd.get('industry'), employees: Number(fd.get('employees')) || c.employees, location: fd.get('location'),
    culture: String(fd.get('culture') || '').split('\n').map((s) => s.trim()).filter(Boolean), flexibility: fd.getAll('flexibility'),
    monogram: (String(fd.get('monogram') || '').trim().toUpperCase().slice(0, 2)) || c.monogram });
  U.editCompany = false; U.flash = 'Company page saved.';
  rerender();
};

export function pageCompany() {
  const v = viewer();
  const c = myCompany();
  const canEdit = can('edit_company', v);
  if (route.query.edit) { U.editCompany = true; route.query.edit = null; history.replaceState(null, '', '#/employer/company'); }
  if (U.editCompany && canEdit) {
    const e = U.coErr || {};
    return shell('employer', 'company', html`<form class="card form" data-form="company" novalidate><h1 class="h1p">Edit company page</h1>
      <div class="photorow">${mono(c, 72)}<div class="stack6">${field('co-mono', 'Logo letters', input('co-mono', { name: 'monogram', value: c.monogram, maxlength: 2 }))}<p class="hint">We draw your logo as a monogram for now.</p></div></div>
      ${field('co-name', 'Company name', input('co-name', { name: 'name', value: c.name }), { error: e.name })}
      <div class="g3">${field('co-ind', 'Industry', select('co-ind', values('industry').map((x) => [x.id, x.label]), c.industry, { name: 'industry' }))}
        ${field('co-size', 'Employees', input('co-size', { name: 'employees', type: 'number', min: 1, value: c.employees }))}
        ${field('co-loc', 'Location', select('co-loc', values('location').map((x) => [x.id, x.label]), c.location, { name: 'location' }))}</div>
      ${field('co-culture', 'Culture notes', raw(`<textarea id="co-culture" name="culture" rows="4">${c.culture.join('\n').replace(/</g, '&lt;')}</textarea>`), { hint: 'One note per line.' })}
      <fieldset class="fs"><legend>Flexibility offered</legend>${checkChips('flexibility', values('flexibility').map((x) => [x.id, x.label]), c.flexibility)}</fieldset>
      <div class="btns"><button class="btn btn--primary" type="submit">Save company page</button><button class="btn btn--secondary" type="button" data-act="cancelCompany">Cancel</button></div></form>`);
  }
  const roles = myJobs();
  const contacts = c.contacts;
  return shell('employer', 'company', html`
    <div class="cohero">${mono(c, 96)}<div><h1 class="h1 on-green">${c.name}</h1><p class="gold s15">${lab(c.industry)} · ${c.employees.toLocaleString('en-US')} employees · ${lab(c.location)}</p></div>
      ${canEdit ? html`<div><button class="btn btn--gold" type="button" data-act="editCompany">Edit company page</button></div>` : ''}</div>
    <div class="two mt28"><div class="stack32">
      <section>${sect('Culture')}${c.culture.length ? html`<ul class="dots">${c.culture.map((x) => html`<li>${x}</li>`)}</ul>` : html`<p class="muted s14">Add a few notes about how your teams work.</p>`}</section>
      <section>${sect('Flexibility offered')}${c.flexibility.length ? tchips(c.flexibility, 'chip--tint') : html`<p class="muted s14">Not added yet.</p>`}</section>
      <section>${sect('Open roles', 'Post a job', '#/employer/post')}<div class="list">${roles.map((j) => html`<div class="li"><div><b>${j.title}</b><p class="muted s13">${j.hours_note} · ${lab(j.arrangement)} · ${fPay(j.pay)}</p></div></div>`)}${roles.length ? '' : html`<p class="muted s14 pad12">No open roles.</p>`}</div></section>
    </div><div class="stack18">
      <div class="card stack12"><p class="label">Hiring team</p>${contacts.map((ct) => html`<div class="person">${avatar({ ...ct, initials: ct.name.split(' ').map((w) => w[0]).join('') }, 56)}<div><b>${ct.name}</b><p class="muted s13">${ct.title}</p></div></div>`)}</div>
      <div class="card stack8"><p class="label">How members see you</p><p class="s14">Your page appears on every post and on event pages you sponsor.</p></div>
    </div></div>`);
}

// ---------- post a job ----------
function stepper(n) {
  return html`<ol class="stepper" aria-label="Step ${n} of 3">${['Details', 'Plan', 'Payment'].map((t, i) => html`<li class="${i + 1 <= n ? 'is-on' : ''} ${i + 1 === n ? 'is-cur' : ''}"><span>${i + 1}</span>${t}</li>`)}</ol>`;
}

const DEFAULT_DRAFT = () => ({ title: '', description: '', location: 'location.minneapolis', arrangement: 'arrangement.hybrid', type: 'job_type.part_time', hours: 24,
  payMin: '', payMax: '', payUnit: 'hour', industry: (myCompany() || {}).industry || 'industry.healthcare', skills: [], seasons: [], experience: 'experience.experienced', plan: 'one_time' });

FORMS.postJob = (fd) => {
  const f = Object.fromEntries(fd.entries());
  const d = { ...(S.session.draft || DEFAULT_DRAFT()), ...f, skills: fd.getAll('skills'), seasons: fd.getAll('seasons') };
  const e = {};
  if (!d.title.trim()) e.title = 'Add a job title.';
  if (!d.description.trim()) e.description = 'Add a short description.';
  if (!(Number(d.hours) > 0)) e.hours = 'Add hours per week.';
  if (!(Number(d.payMin) > 0)) e.payMin = 'Add the low end of the range.';
  if (!(Number(d.payMax) >= Number(d.payMin))) e.payMax = 'The high end must be at least the low end.';
  if (!d.seasons.length) e.seasons = 'Pick at least one season.';
  U.postErr = e;
  St.setDraft(d);
  if (Object.keys(e).length) return rerender();
  go('#/employer/plan');
};

export function pagePost() {
  const d = S.session.draft || DEFAULT_DRAFT();
  const e = U.postErr || {};
  const vals = (cat) => values(cat).map((x) => [x.id, x.label]);
  return shell('employer', 'post', html`${ptitle('Post a job', 'Members see your post on the job board and in their season matches.')}${stepper(1)}
    <form class="card form" data-form="postJob" novalidate>
      ${field('jp-title', 'Job title', input('jp-title', { name: 'title', value: d.title, placeholder: 'For example: Medical Billing Specialist' }), { error: e.title })}
      ${field('jp-desc', 'Description', raw(`<textarea id="jp-desc" name="description" rows="5" placeholder="What the role does and who it suits.">${String(d.description).replace(/</g, '&lt;')}</textarea>`), { error: e.description })}
      <div class="g3">${field('jp-type', 'Job type', select('jp-type', vals('job_type'), d.type, { name: 'type' }))}${field('jp-loc', 'Location', select('jp-loc', vals('location'), d.location, { name: 'location' }))}${field('jp-hours', 'Hours per week', input('jp-hours', { name: 'hours', type: 'number', min: 1, max: 60, value: d.hours }), { error: e.hours })}</div>
      <fieldset class="fs"><legend>Arrangement</legend>${checkChips('arrangement', vals('arrangement'), [d.arrangement], 'radio')}</fieldset>
      <div class="g3">${field('jp-min', 'Pay from ($)', input('jp-min', { name: 'payMin', type: 'number', min: 0, value: d.payMin }), { error: e.payMin })}${field('jp-max', 'Pay to ($)', input('jp-max', { name: 'payMax', type: 'number', min: 0, value: d.payMax }), { error: e.payMax })}${field('jp-unit', 'Per', select('jp-unit', [['hour', 'Hour'], ['year', 'Year']], d.payUnit, { name: 'payUnit' }))}</div>
      <div class="g2">${field('jp-ind', 'Industry', select('jp-ind', vals('industry'), d.industry, { name: 'industry' }))}${field('jp-exp', 'Experience', select('jp-exp', vals('experience'), d.experience, { name: 'experience' }))}</div>
      <fieldset class="fs"><legend>Skills</legend><details class="sgroup" open><summary>Choose skills</summary>${checkChips('skills', vals('skill'), d.skills)}</details></fieldset>
      <fieldset class="fs"><legend>Season fit</legend>${checkChips('seasons', vals('season'), d.seasons)}<p class="hint">Members in these seasons see this post first.</p>${e.seasons ? html`<p class="err" role="alert">${e.seasons}</p>` : ''}</fieldset>
      <div class="btns"><button class="btn btn--primary" type="submit">Continue to plan</button></div>
    </form>`);
}

function draftSummary(d) {
  return html`<div class="card stack10"><p class="label">Your post</p><p class="t17">${d.title}</p>${chips([`${d.hours} hrs/week`, lab(d.arrangement), fPay({ min: Number(d.payMin), max: Number(d.payMax), unit: d.payUnit })])}<p class="fits">Fits ${d.seasons.map(lab).join(' · ')}</p></div>`;
}
ACT.plan = (p) => { St.setDraft({ ...S.session.draft, plan: p }); rerender(); };

function planCards(cur) {
  const one = (id, t, price, unit, pts) => html`<button type="button" role="radio" aria-checked="${cur === id ? 'true' : 'false'}" class="plan ${cur === id ? 'is-on' : ''}" data-act="plan" data-arg="${id}">
    <span class="plan__top"><span><b>${t}</b><span class="plan__p">${price}<em> ${unit}</em></span></span><span class="radio" aria-hidden="true"></span></span>
    <span class="plan__pts">${pts.map((x) => html`<span>${icon('check', 16)}${x}</span>`)}</span></button>`;
  return html`<div class="plans" role="radiogroup" aria-label="Posting plan">${one('one_time', 'One 30-day post', '$375', 'once', ['Live for 30 days', 'Season matching included', 'No renewal'])}${one('monthly', 'Keep it live', '$350', 'per month', ['Renews monthly', 'Stays at the top of matches', 'Close any month'])}</div>`;
}

export function pagePlan() {
  const d = S.session.draft;
  if (!d || !d.title) { go('#/employer/post'); return ''; }
  return shell('employer', 'post', html`${ptitle('Choose a plan', 'Pay only to post. Applicants and messaging are included.')}${stepper(2)}
    <div class="two two--plan"><div class="stack18">${planCards(d.plan)}<div class="btns">${btn('Continue to payment', '#/employer/checkout')}${btn('Back', '#/employer/post', 'secondary')}</div></div>${draftSummary(d)}</div>`);
}

FORMS.payPost = (fd) => {
  const v = viewer();
  const d = S.session.draft;
  runCheckout('post', fd, (card) => {
    const { payment } = St.postJob(d, d.plan, v.company, v.contact, card);
    go(`#/employer/receipt/${payment.id}`);
  });
};

export function pageCheckout() {
  const v = viewer();
  const d = S.session.draft;
  if (!d || !d.title) { go('#/employer/post'); return ''; }
  if (!can('pay', v)) return shell('employer', 'post', html`<div class="card"><p class="t16">Only your account admin can pay for posts.</p></div>`);
  const price = PRICE[d.plan];
  const c = myCompany();
  const radio = (id, t, p) => html`<button type="button" role="radio" aria-checked="${d.plan === id ? 'true' : 'false'}" class="sumradio" data-act="plan" data-arg="${id}"><span class="radio ${d.plan === id ? 'is-on' : ''}" aria-hidden="true"></span><span>${t}</span><b>${p}</b></button>`;
  const summary = html`<aside class="card summary"><p class="label">Order summary</p><div class="person">${mono(c, 44)}<div><b>${d.title}</b><p class="muted s13">${c.name}</p></div></div>
    <div role="radiogroup" aria-label="Plan">${radio('one_time', 'One 30-day post', '$375')}${radio('monthly', 'Monthly post', '$350/mo')}</div>
    <p class="muted s13">${d.plan === 'one_time' ? 'One charge. Your post closes after 30 days.' : 'Charged today, then every month until you close the post.'}</p>
    <div class="sumrow"><span>Subtotal</span><span>${money2(price)}</span></div><div class="sumrow"><span>Tax</span><span>$0.00</span></div>
    <div class="sumrow sumrow--total"><span>Due today</span><b>${money2(price)}</b></div></aside>`;
  const ct = c.contacts.find((x) => x.id === v.contact);
  return shell('employer', 'post', html`${ptitle('Payment')}${stepper(3)}<div class="two two--co">${cardForm('post', 'payPost', `Pay ${money2(price)}`, { name: ct ? ct.name : '' })}${summary}</div>`);
}

export function pageReceipt(pid) {
  const p = S.db.payments.find((x) => x.id === pid);
  const v = viewer();
  if (!p || p.payer.company !== v.company) return shell('employer', 'post', html`<div class="card"><p class="t16">Receipt not found.</p></div>`);
  const j = jobOf(p.ref.job);
  const until = p.ref.plan === 'one_time' ? fDateY(addDays(j.posted, 30)) : `Renews ${fDateY(addDays(j.posted, 30))}`;
  return shell('employer', 'post', html`<div class="card confirm">
    <span class="okdot">${icon('check', 32)}</span><h1 class="h1">Your post is live.</h1>
    <p class="body muted">Members in the ${j.seasons.map(lab).join(' and ')} season${j.seasons.length > 1 ? 's' : ''} will see it first. We will email you when someone applies.</p>
    ${receiptRows([['Post', j.title], ['Plan', PLAN_NAME[p.ref.plan]], [p.ref.plan === 'one_time' ? 'Live until' : 'Billing', until], ['Paid', money2(p.amount)], ['Card', `${p.card.brand} ending ${p.card.last4}`], ['Date', fDateY(p.paid)], ['Receipt', p.receipt]])}
    <div class="btns">${btn('View it on the job board', `#/jobs/${j.id}`)}${btn('Go to dashboard', '#/employer', 'secondary')}</div></div>`);
}

// ---------- applicants ----------
ACT.appTab = (t) => { U.appTab = t; rerender(); };
ACT.openApp = (id) => { U.app = id; rerender(); };
ACT.closeApp = () => { U.app = null; U.appClosed = true; rerender(); };
ACT.setStatus = (value, el) => {
  const id = el.dataset.app;
  if (!canChangeStatus(id)) return;
  St.setStatus(id, value);
  U.flash = `Status changed to ${value[0].toUpperCase() + value.slice(1)}.`;
  rerender();
};
ACT.invite = (id) => { if (canChangeStatus(id)) { St.setStatus(id, 'interview'); U.flash = 'Moved to Interview.'; rerender(); } };
ACT.appJob = (value) => { U.appJob = value; U.app = null; rerender(); };

export function pageApplicants() {
  const v = viewer();
  if (route.query.job) { U.appJob = route.query.job; route.query.job = null; }
  if (route.query.app) { U.app = route.query.app; route.query.app = null; }
  const all = applicationsFor(v).slice().sort((a, b) => b.applied.localeCompare(a.applied));
  const jobs = [...new Set(all.map((a) => a.job))].map(jobOf);
  const inJob = all.filter((a) => !U.appJob || a.job === U.appJob);
  const tab = U.appTab || 'all';
  const list = inJob.filter((a) => tab === 'all' || a.status === tab);
  const wide = window.matchMedia('(min-width: 900px)').matches;
  const selId = U.app || (wide && list[0] ? list[0].id : null);
  const sel = all.find((a) => a.id === selId);
  const tabs = html`<div class="schips schips--sm" role="tablist" aria-label="Status">${[['all', 'All'], ['new', 'New'], ['reviewed', 'Reviewed'], ['interview', 'Interview'], ['declined', 'Declined']].map(([k, t]) => {
    const n = k === 'all' ? inJob.length : inJob.filter((a) => a.status === k).length;
    return html`<button type="button" role="tab" aria-selected="${tab === k ? 'true' : 'false'}" class="schip ${tab === k ? 'is-on' : ''}" data-act="appTab" data-arg="${k}"><b>${t}</b><span>${n}</span></button>`;
  })}</div>`;
  const row = (a) => { const m = memberView(memberOf(a.member), v); const j = jobOf(a.job); return html`<button type="button" class="jrow ${a.id === selId ? 'is-on' : ''}" data-act="openApp" data-arg="${a.id}">${avatar(m, 44)}<span class="jrow__b"><b>${m.name}</b><span class="s13">${m.headline}</span><span class="muted s12">${j.title} · Applied ${fDate(a.applied)}</span></span>${pill(a.status)}</button>`; };
  const detail = (a) => {
    const m = memberView(memberOf(a.member), v);
    const j = jobOf(a.job);
    return html`<article class="card detail">${wide ? '' : html`<button type="button" class="backlink" data-act="closeApp">${icon('back', 18)}All applicants</button>`}
      <div class="detail__head">${avatar(m, 80)}<div><h2 class="h2d">${m.name}</h2><p class="s15">${m.headline}</p><p class="muted s13">${lab(m.location)}</p></div></div>
      <div class="chips">${chip(`For ${j.title}`)}${chip(`Applied ${fDate(a.applied)}`)}${pill(a.status)}</div>
      <div class="statusrow"><label class="fsel"><span>Status</span>${select('st-sel', [['new', 'New'], ['reviewed', 'Reviewed'], ['interview', 'Interview'], ['declined', 'Declined']], a.status, { 'data-change': 'setStatus', 'data-app': a.id })}</label>
        ${a.status !== 'interview' ? html`<button type="button" class="btn btn--primary" data-act="invite" data-arg="${a.id}">Invite to interview</button>` : ''}</div>
      ${m.bio ? html`<p class="body">${m.bio}</p>` : ''}
      <div class="g2 gap18"><div class="stack8"><p class="label">Seasons</p>${tchips(m.seasons, 'chip--tint')}</div><div class="stack8"><p class="label">Open to</p>${tchips(m.open_to)}</div>
        <div class="stack8"><p class="label">Skills</p>${tchips(m.skills)}</div><div class="stack8"><p class="label">Work arrangement</p>${chips([lab(m.arrangement)])}</div></div>
      <p class="muted s12">You see the public profile only. Roles, availability and life transitions stay private to the member.</p></article>`;
  };
  const controls = html`<div class="controls"><label class="fsel"><span>Post</span>${select('fj', [['', 'All posts'], ...jobs.map((j) => [j.id, j.title])], U.appJob || '', { 'data-change': 'appJob' })}</label></div>`;
  const listCol = html`<div class="jlist">${list.map(row)}${list.length ? '' : html`<div class="card"><p class="muted s14">No applicants in this view.</p></div>`}</div>`;
  const body = !wide && U.app && sel ? detail(sel)
    : html`${controls}${tabs}<div class="split">${listCol}${wide ? html`<div class="split__d">${sel ? detail(sel) : html`<div class="card"><p class="muted s14">Choose an applicant.</p></div>`}</div>` : ''}</div>`;
  return shell('employer', 'inbox', html`${ptitle('Applicants', `${plural(all.length, 'applicant')} across your ${plural(myJobs().length, 'post')}.`)}${body}`);
}
