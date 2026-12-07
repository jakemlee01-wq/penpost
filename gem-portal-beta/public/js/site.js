// Marketing site pages. Version A (launch) and Version B (full) share these.
import { S, lab, values, companyOf, submit, todayISO, personOf } from './store.js';
import { viewer, can, homeFor } from './perm.js';
import { html, raw, icon, wm, chip, chips, mono, btn, eyebrow, field, input, select, checkChips, fDate, fTimeRange, fPay, ACT, FORMS, U, isB, rerender, logo, flash, avatar } from './ui.js';

const FN = { coach: 'COACH', collective: 'COLLECTIVE', consult: 'CONSULT', career: 'CAREER', serv: 'SERV' };

// ---------- header and footer ----------
export function siteHeader(cur) {
  const v = viewer();
  const signedIn = v.role !== 'visitor';
  const seasons = cur === 'home' ? '#seasons' : '#/?s=seasons';
  const joinHref = isB ? '#/join' : (cur === 'home' ? '#join' : '#/?s=join');
  const navLink = (t, href, key) => html`<a class="nav__a ${cur === key ? 'is-on' : ''}" href="${href}">${t}</a>`;
  let org;
  if (isB) {
    org = html`<div class="nav__drop"><button type="button" class="nav__a ${['consult', 'serv'].includes(cur) ? 'is-on' : ''}" data-act="toggleOrg" aria-expanded="${U.orgOpen ? 'true' : 'false'}">For organizations ${icon('down', 14)}</button>
      ${U.orgOpen ? html`<div class="drop">${[['Consulting', '#/consult', 'CONSULT'], ['Hiring', '#/career?s=hiring', 'CAREER'], ['Volunteering', '#/serv', 'SERV']].map(([t, h, f]) => html`<a href="${h}"><span>${t}</span>${wm(f, 'wm--xs')}</a>`)}</div>` : ''}</div>`;
  } else org = navLink('For organizations', '#/consult', 'consult');
  const acct = signedIn
    ? html`<a class="nav__login" href="${homeFor(v)}">${avatar(personOf(v.account), 28)}<span>${v.account.name.split(' ')[0]}</span></a>`
    : (isB ? html`<a class="nav__login" href="#/login">Log in</a>` : '');
  const cta = signedIn ? '' : btn('Join free', joinHref, 'primary', 'btn--sm');
  const menu = [
    ['Find your season', seasons, ''], ['Coaching', '#/coach', 'COACH'], ['Community and events', '#/collective', 'COLLECTIVE'],
    ...(isB ? [['Jobs', '#/jobs', 'CAREER']] : []),
  ];
  const orgs = [['Consulting', '#/consult', 'CONSULT'], ...(isB ? [['Hiring', '#/career?s=hiring', 'CAREER'], ['Volunteering', '#/serv', 'SERV']] : [])];
  const row = (t, h, f, indent) => html`<a class="mrow ${indent ? 'mrow--in' : ''}" href="${h}"><span><b>${t}</b>${f ? wm(f, 'wm--xs') : ''}</span>${icon('arrow', 16)}</a>`;
  return html`<header class="sh">
    <div class="wrap sh__bar">
      ${logo('#/')}
      <nav class="nav" aria-label="Main">
        ${navLink('Find your season', seasons, '')}${navLink('Coaching', '#/coach', 'coach')}${navLink('Community and events', '#/collective', 'collective')}
        ${isB ? navLink('Jobs', '#/jobs', 'jobs') : ''}${org}${navLink('About Greta', '#/about', 'about')}${navLink('Contact', '#/contact', 'contact')}
      </nav>
      <div class="sh__right">${acct}${cta}</div>
      <button type="button" class="sh__menu" data-act="toggleMenu" aria-expanded="${U.menuOpen ? 'true' : 'false'}" aria-controls="phone-menu" aria-label="Menu">${icon(U.menuOpen ? 'close' : 'menu', 26)}</button>
    </div>
    ${U.menuOpen ? html`<nav id="phone-menu" class="pmenu" aria-label="Main"><div class="wrap">
      ${menu.map(([t, h, f]) => row(t, h, f))}
      <p class="pmenu__h">For organizations</p>${orgs.map(([t, h, f]) => row(t, h, f, true))}
      ${row('About Greta', '#/about', '')}${row('Contact', '#/contact', '')}
      ${isB ? (signedIn ? row('My account', homeFor(v), '') : row('Log in', '#/login', '')) : ''}
      ${signedIn ? '' : html`<div class="pmenu__cta">${btn('Join free', joinHref, 'primary', 'btn--full')}</div>`}
    </div></nav>` : ''}
  </header>`;
}

export function siteFooter() {
  const col = (h, links) => html`<div class="sf__col"><p class="label label--lg">${h}</p><ul>${links.map(([t, href]) => html`<li><a href="${href}">${t}</a></li>`)}</ul></div>`;
  const women = [['Find your season', '#/?s=seasons'], ['Coaching', '#/coach'], ['Community and events', '#/collective'], ...(isB ? [['Jobs', '#/jobs']] : [])];
  const orgs = [['Consulting', '#/consult'], ...(isB ? [['Hiring', '#/career?s=hiring'], ['Volunteering', '#/serv']] : [])];
  const co = [['About Greta', '#/about'], ['Contact', '#/contact'], ...(isB ? [['Log in', '#/login']] : [])];
  return html`<footer class="sf"><div class="wrap">
    <div class="sf__cols">${col('For women', women)}${col('For organizations', orgs)}${col('GEM & Co.', co)}</div>
    <div class="sf__rule"></div>
    <div class="sf__base"><p>Based in the Twin Cities. Working virtually and in person.</p><p class="muted">© GEM &amp; Co.</p></div>
  </div></footer>`;
}

const head = (eb, title, line) => html`<div class="shead">${eyebrow(eb)}<h2 class="h2">${title}</h2>${line ? html`<p class="lede">${line}</p>` : ''}</div>`;

// ---------- home ----------
const SEASONS = [
  { id: 'launch', name: 'Launch', range: '21–28', needs: ['A first job', 'Confidence', 'A mentor'], routes: [['coach', 'Coaching for your first 90 days'], ['collective', 'Meet women a few seasons ahead']], b: [], img: 'img/scene-9365.jpg' },
  { id: 'grow', name: 'Grow', range: '28–40', needs: ['A promotion', 'Visibility', 'A sponsor'], routes: [['coach', 'Coaching for a new manager'], ['collective', 'Peers who made the same climb']], b: [] },
  { id: 'shift', name: 'Shift', range: '32–55', needs: ['Flexible work', 'A pivot plan', 'A way back in'], routes: [['coach', 'Coaching for re-entry or a pivot'], ['collective', 'Women who made the same trade-offs']], b: [['jobs', 'CAREER', 'Part-time, flexible and returnship roles']] },
  { id: 'lead', name: 'Lead', range: '40–60', needs: ['Executive presence', 'A board seat', 'A peer circle'], routes: [['coach', 'Coaching for executive presence'], ['collective', 'A peer circle at your level']], b: [['serv', 'SERV', 'Board matching and readiness']] },
  { id: 'legacy', name: 'Legacy', range: '55+', needs: ['Encore work', 'Nonprofit boards', 'Purpose'], routes: [['coach', 'Coaching for an encore career'], ['collective', 'Mentor a woman who is launching']], b: [['serv', 'SERV', 'Give your skills to a nonprofit'], ['jobs', 'CAREER', 'Encore, fractional and part-time work']] },
];
ACT.season = (id) => { U.season = id; rerender(); };

function hero() {
  return html`<section class="hero"><div class="wrap hero__grid">
    <div class="hero__text">
      <h1 class="display">You put everyone else first. <em>Here, you are back on the list.</em></h1>
      <p class="lede">Coaching, community and work sized to the season of life you are in.</p>
      <div class="btns btns--hero">${btn('Find your season', '#seasons')}${btn('Join free', isB ? '#/join' : '#join', 'secondary')}</div>
    </div>
    <div class="hero__img"><img src="/img/scene-9364.jpg" alt="A woman working on a laptop at home while her baby plays nearby"></div>
  </div></section>`;
}

function seasonPicker() {
  const cur = SEASONS.find((s) => s.id === (U.season || 'launch'));
  const routes = [...cur.routes.map(([b, t]) => [`#/${b}`, FN[b], t]), ...(isB ? cur.b.map(([h, f, t]) => [`#/${h}`, f, t]) : [])];
  return html`<section id="seasons" class="sec sec--panel"><div class="wrap">
    <div class="seasons__top"><div>${eyebrow('Find your season')}<h2 class="h2">Which season are you in?</h2></div><p class="accent">Seasons are not only ages.</p></div>
    <div class="schips" role="group" aria-label="Seasons">${SEASONS.map((s) => html`<button type="button" class="schip ${s.id === cur.id ? 'is-on' : ''}" aria-pressed="${s.id === cur.id ? 'true' : 'false'}" data-act="season" data-arg="${s.id}"><b>${s.name}</b><span>${s.range}</span></button>`)}</div>
    <div class="scard">
      <div class="scard__body">
        <p class="scard__name">${cur.name}</p>
        <div class="scard__cols">
          <div><p class="label">What she needs</p><ul class="dots">${cur.needs.map((n) => html`<li>${n}</li>`)}</ul></div>
          <div><p class="label">Where to go next</p><div class="routes">${routes.map(([h, f, t]) => html`<a class="route" href="${h}"><span>${wm(f, 'wm--on')}<span>${t}</span></span>${icon('arrow', 18)}</a>`)}</div></div>
        </div>
      </div>
      ${cur.img ? html`<div class="scard__img"><img src="/${cur.img}" alt="A young woman smiling at her laptop in a cafe"></div>` : ''}
    </div>
  </div></section>`;
}

function twoPaths() {
  const women = [['Find your season', '#seasons'], ['Coaching', '#/coach'], ['Community and events', '#/collective'], ...(isB ? [['Jobs that fit your season', '#/jobs']] : [])];
  const orgs = [['Consulting', '#/consult'], ...(isB ? [['Hire flexible talent', '#/career?s=hiring'], ['Find skilled volunteers', '#/serv']] : [])];
  const tile = (dark, eb, t, line, links) => html`<div class="path ${dark ? 'path--dark' : ''}"><p class="label">${eb}</p><h2 class="h3x">${t}</h2><p>${line}</p>
    <div class="path__links">${links.map(([l, h]) => html`<a href="${h}">${l}${icon('arrow', 16)}</a>`)}</div></div>`;
  return html`<section class="sec"><div class="wrap paths">
    ${tile(true, 'For women', 'Start with your season.', 'Coaching and community for every season of life.', women)}
    ${tile(false, 'For organizations', 'Work with us.', isB ? 'Finance help, flexible hires and skilled volunteers.' : 'Finance help for mission-driven teams.', orgs)}
  </div></section>`;
}

export function upcoming(n) {
  const t = todayISO();
  return S.db.events.filter((e) => e.date >= t).sort((a, b) => (a.date + a.start_time).localeCompare(b.date + b.start_time)).slice(0, n || 99);
}
export const rsvpCount = (eid) => S.db.rsvps.filter((r) => r.event === eid && r.status === 'confirmed').reduce((s, r) => s + r.quantity, 0);

export function eventCard(e, href) {
  const c = companyOf(e.sponsor.company);
  return html`<a class="ecard" href="${href}">
    <img src="/${e.image}" alt="">
    <div class="ecard__b">
      <div class="ecard__top"><span class="kicker">${lab(e.type)}</span>${e.ticket_price ? chip(`Ticketed · $${e.ticket_price}`, 'chip--gold') : chip('Free', 'chip--tint')}</div>
      <h3 class="h4s">${e.title}</h3>
      <p class="meta">${icon('events', 16)}${fDate(e.date)} · ${fTimeRange(e.start_time, e.end_time)}</p>
      <p class="meta">${icon('pin', 16)}${e.venue.name}, ${e.venue.area}</p>
      <div class="ecard__sp">${mono(c, 26)}<span>Sponsored by ${c.name}</span></div>
    </div></a>`;
}

function eventsSection() {
  const more = isB ? '#/events' : '#/collective';
  return html`<section class="sec sec--line"><div class="wrap">
    <div class="rowhead"><div>${eyebrow('gemCOLLECTIVE')}<h2 class="h2">Upcoming events</h2></div><a class="morelink" href="${more}">See all events</a></div>
    <div class="grid3">${upcoming(3).map((e) => eventCard(e, isB ? `#/events/${e.id}` : '#/collective'))}</div>
  </div></section>`;
}

export function jobCard(j, href) {
  const c = companyOf(j.company);
  return html`<a class="jcard" href="${href}">
    <div class="jcard__top">${mono(c, 40)}<div><h3 class="t16">${j.title}</h3><p class="muted s13">${c.name}</p></div></div>
    ${chips([lab(j.type), lab(j.arrangement), fPay(j.pay)])}
    <p class="fits">Fits ${j.seasons.map(lab).join(' · ')}</p></a>`;
}

function jobsSection() {
  const pick = ['j04', 'j14', 'j17'].map((id) => S.db.jobs.find((j) => j.id === id)).filter(Boolean);
  const list = pick.length === 3 ? pick : S.db.jobs.slice(0, 3);
  return html`<section class="sec sec--panel"><div class="wrap">
    <div class="rowhead"><div>${eyebrow('gemCAREER')}<h2 class="h2">Jobs that fit your season</h2></div><a class="morelink" href="#/jobs">See all jobs</a></div>
    <div class="grid3">${list.map((j) => jobCard(j, `#/jobs/${j.id}`))}</div>
    <p class="muted s14 mt16">Candidates never pay.</p>
  </div></section>`;
}

function why() {
  return html`<section class="sec sec--green why"><div class="wrap why__row">
    <p class="why__n">455,000+</p>
    <div><p class="label label--lg">Why it matters</p><p class="why__t">women left the US workforce from January to August 2025. <span>42%</span> of those who left by choice named caregiving as the main reason.</p><p class="why__s">Source: Catalyst</p></div>
  </div></section>`;
}

function greta() {
  return html`<section class="sec"><div class="wrap greta">
    <img class="greta__img" src="/img/greta.jpg" alt="Greta Menozzi, founder of GEM &amp; Co.">
    <div>${eyebrow('Founder')}<h2 class="h2">Greta Menozzi</h2>
      <p class="body">Greta spent twenty years in finance, from audit to fractional CFO work. She built GEM &amp; Co. to connect women with work and community that fit their season.</p>
      <a class="morelink" href="#/about">About Greta</a></div>
  </div></section>`;
}

FORMS.newsletter = (fd) => {
  const email = String(fd.get('email') || '').trim();
  if (!/^\S+@\S+\.\S+$/.test(email)) { U.nlError = 'Enter an email address like name@example.com.'; return rerender(); }
  U.nlError = null; U.nlDone = true;
  submit('newsletter', { email, page: isB ? 'Full site' : 'Launch site' });
  rerender();
};

function join() {
  return html`<section id="join" class="sec sec--panel"><div class="wrap join">
    <div>${eyebrow('Join free')}<h2 class="h2">The Every Season newsletter</h2><p class="body muted">${isB ? 'Events, new jobs and members, once a month.' : 'Events and news, once a month.'}</p></div>
    <div>${U.nlDone ? html`<p class="done" role="status">You are on the list.</p>` : html`<form class="join__form" data-form="newsletter" novalidate>
        ${field('nl-email', 'Email', input('nl-email', { name: 'email', type: 'email', autocomplete: 'email', required: true }), { error: U.nlError })}
        <button class="btn btn--gold" type="submit">Join free</button></form>`}
      ${isB && viewer().role === 'visitor' ? html`<p class="muted s14 mt12">Want jobs and the member directory? <a href="#/join">Create a free member account</a>.</p>` : ''}</div>
  </div></section>`;
}

export function pageHome() {
  return [hero(), seasonPicker(), twoPaths(), eventsSection(), isB ? jobsSection() : '', why(), greta(), join()];
}

// ---------- branch pages ----------
function branchHero(fn, title, line, cta, href, img, alt, pos = '50% 50%') {
  return html`<section class="bhero"><div class="wrap bhero__grid">
    <div class="bhero__text"><span class="tile">${wm(fn, 'wm--on wm--lg')}</span><h1 class="h1">${title}</h1><p class="lede">${line}</p><div class="btns">${btn(cta, href)}</div></div>
    <img class="bhero__img" src="/${img}" alt="${alt}" style="object-position:${pos}">
  </div></section>`;
}
const rows = (items) => html`<div class="rows">${items.map(([t, s, tag]) => html`<div class="rowi"><div><h3 class="t17">${t}</h3>${s ? html`<p class="muted s14">${s}</p>` : ''}</div>${tag ? chip(tag, 'chip--tint') : ''}</div>`)}</div>`;

export function pageCoach() {
  return [branchHero('COACH', 'Coaching through every transition', 'One-to-one coaching built around life seasons, not job titles.', 'Book a free intro call', '#/contact?b=gemCOACH', 'img/scene-9360.jpg', 'A woman leading a workshop for a group of women', '60% 40%'),
    html`<section class="sec sec--line"><div class="wrap">${head('Programs', 'One program for each season')}${rows([['The first 90 days', '', 'Launch'], ['Promotion and the new manager', '', 'Grow'], ['Re-entry, pivot or caregiving transition', '', 'Shift'], ['Executive presence and board readiness', '', 'Lead'], ['Encore career and retirement design', '', 'Legacy']])}</div></section>`,
    html`<section class="sec sec--panel"><div class="wrap">${head('Formats', 'Two ways to work together', 'Virtual or in person in the Twin Cities.')}
      <div class="grid2">${[['Single sessions', 'One-to-one, three-session minimum.'], ['Three-month package', 'Six one-to-one sessions over three months.']].map(([t, d]) => html`<div class="card"><h3 class="h3s">${t}</h3><p class="muted s15">${d}</p></div>`)}</div>
      <div class="mt28">${btn('Book a free intro call', '#/contact?b=gemCOACH')}</div></div></section>`];
}

export function eventRows(list) {
  return html`<div class="rows">${list.map((e) => {
    const act = isB ? (e.ticket_price ? 'Get tickets' : 'RSVP') : 'Ask about this event';
    const href = isB ? `#/events/${e.id}` : '#/contact?b=gemCOLLECTIVE';
    return html`<div class="erow"><div class="datebox"><span>${fDate(e.date).split(' ')[0].toUpperCase()}</span><b>${fDate(e.date).split(' ')[1]}</b></div>
      <div class="erow__t"><span class="kicker">${lab(e.type)}</span><h3 class="t17">${e.title}</h3><p class="muted s13">${fTimeRange(e.start_time, e.end_time)} · ${e.venue.name}, ${e.venue.area}</p></div>
      <div class="erow__a">${e.ticket_price ? chip(`Ticketed · $${e.ticket_price}`, 'chip--gold') : chip('Free', 'chip--tint')}<a class="morelink" href="${href}">${act}</a></div></div>`;
  })}</div>`;
}

export function pageCollective() {
  return [branchHero('COLLECTIVE', 'Community for all seasons of life', 'Where women from every season meet, mentor and support each other.', 'See upcoming events', '#/collective?s=events', 'img/scene-9362.jpg', 'An older woman and a younger woman talking over coffee', '50% 40%'),
    html`<section class="sec sec--line"><div class="wrap">${head('Ways to gather', 'Come to what fits your season.', 'No membership. No dues.')}${rows([['Monthly gatherings and open networking', 'Virtual, every month.', 'Free'], ['Workshops and dinners', 'Small rooms, one skill or season.', 'Ticketed'], ['Signature events', 'Four times a year.', 'Quarterly'], ['The Every Season summit', 'Every season in one room.', 'Annual']])}</div></section>`,
    html`<section id="events" class="sec sec--panel"><div class="wrap">${head('Calendar', 'Upcoming events')}${eventRows(upcoming())}${isB ? html`<div class="mt24">${btn('See all events', '#/events', 'secondary')}</div>` : ''}</div></section>`];
}

export function pageConsult() {
  return [branchHero('CONSULT', 'Consultants for organizations of purpose', 'Finance and accounting help for nonprofits, associations and mission-driven companies.', 'Schedule a conversation', '#/contact?b=gemCONSULT', 'img/scene-9363.jpg', 'A consultant presenting to a nonprofit board', '55% 35%'),
    html`<section class="sec sec--line"><div class="wrap">${head('Services', 'Finance help for organizations of purpose')}${rows([['Fractional controller or CFO support'], ['Month-end close and bookkeeping cleanup'], ['Budgeting and cash-flow forecasting'], ['Audit and Form 990 preparation support'], ['Grant and restricted-fund tracking']])}
      <div class="mt28"><p class="label">Who we work with</p>${chips(['Executive directors', 'Board treasurers', 'Finance committees', 'Finance leaders'], 'chip--tint')}</div></div></section>`,
    html`<section class="sec sec--green"><div class="wrap ctaband"><div>${eyebrow('How it works', true)}<h2 class="h2 on-green">Hourly, billed monthly for the hours worked.</h2>
      <p class="on-green s15">Led by Greta Menozzi: twenty years across audit, nonprofit and fractional CFO work. <a class="gold" href="#/about">About Greta</a></p></div>${btn('Schedule a conversation', '#/contact?b=gemCONSULT', 'gold')}</div></section>`];
}

export function pageCareer() {
  const tile = (lab2, t, line, b, h) => html`<div class="etile"><p class="label">${lab2}</p><h3 class="h3x">${t}</h3><p>${line}</p><div>${btn(b, h, 'gold')}</div></div>`;
  return [html`<section class="bhero"><div class="wrap">
      <div class="bhero__solo"><span class="tile">${wm('CAREER', 'wm--on wm--lg')}</span><h1 class="h1">Matching people to the right opportunity</h1>
      <p class="lede">Search and placement that starts from what she needs.</p>${chips(['Flexibility', 'Hours', 'Purpose', 'Pay'], 'chip--green')}<p class="accent">Candidates never pay.</p>
      <div class="btns">${btn('Browse jobs', '#/jobs')}</div></div></div></section>`,
    html`<section id="hiring" class="sec sec--line"><div class="wrap">${head('Two ways in', 'For candidates and employers')}
      <div class="grid2">${tile('Candidates', 'I’m looking', 'Tell us your hours, pay and the flexibility you need. Candidates never pay.', 'Join free', '#/join')}
      ${tile('Employers', 'I’m hiring', 'Post a role and meet women whose terms you can meet. $375 for a 30-day post or $350 a month.', 'Create an employer account', '#/join/employer')}</div></div></section>`,
    html`<section class="sec sec--panel"><div class="wrap">${head('What we do', 'Four kinds of search')}${rows([['Professional role searches'], ['Returnship and re-entry path'], ['Fractional and part-time placements'], ['Nonprofit leadership searches']])}</div></section>`];
}

ACT.openServ = () => { U.servOpen = true; rerender(); };
FORMS.serv = (fd) => {
  const f = Object.fromEntries(fd.entries());
  const errs = {};
  if (!String(f.name || '').trim()) errs.name = 'Add your name.';
  if (!/^\S+@\S+\.\S+$/.test(f.email || '')) errs.email = 'Enter an email address like name@example.com.';
  if (!String(f.skills || '').trim()) errs.skills = 'Add at least one skill.';
  U.servErr = errs;
  if (Object.keys(errs).length) return rerender();
  submit('serv_invitation', { name: f.name.trim(), email: f.email.trim(), skills: f.skills.trim(), hours_per_month: f.hours, causes: (f.causes || '').trim() });
  U.servDone = true; rerender();
};

export function pageServ() {
  const e = U.servErr || {};
  const form = U.servDone
    ? html`<div class="success" role="status"><h3 class="h3s on-green">Thank you.</h3><p class="on-green">We will be in touch by email when a spot opens.</p></div>`
    : html`<form class="card formcard" data-form="serv" novalidate><h3 class="h3s">Request an invitation</h3>
      <div class="g2">${field('rq-name', 'Name', input('rq-name', { name: 'name', autocomplete: 'name' }), { error: e.name })}${field('rq-email', 'Email', input('rq-email', { name: 'email', type: 'email', autocomplete: 'email' }), { error: e.email })}</div>
      ${field('rq-skills', 'Skills', input('rq-skills', { name: 'skills', placeholder: 'For example: budgeting, grant writing, HR' }), { error: e.skills })}
      <div class="g2">${field('rq-hours', 'Hours per month', select('rq-hours', ['Up to 5', '5 to 10', '10 to 20', '20 or more'], '5 to 10', { name: 'hours' }))}${field('rq-causes', 'Causes you care about', input('rq-causes', { name: 'causes', placeholder: 'For example: literacy, youth, housing' }))}</div>
      <div><button class="btn btn--primary" type="submit">Send request</button></div></form>`;
  return [html`<section class="bhero"><div class="wrap"><div class="bhero__solo">
      <span class="tile">${wm('SERV', 'wm--on wm--lg')}</span><h1 class="h1">Connecting volunteers with nonprofits</h1>
      <p class="lede">We match women’s skills to nonprofits that need them. Free for volunteers, by invitation to start.</p>
      ${U.servOpen ? form : html`<div class="btns"><button class="btn btn--primary" type="button" data-act="openServ">Request an invitation</button>${btn('We’re a nonprofit', '#/contact?b=gemSERV', 'secondary')}</div>`}
    </div></div></section>`,
    html`<section class="sec sec--panel"><div class="wrap">${head('How matching works', 'Mutual, from the first step.')}
      <div class="grid3 steps">${[['Nonprofits post needs', 'A project or role and the skills it takes.'], ['Volunteers say what they will give', 'For example, five hours a week for a month.'], ['Both say yes', 'Only then does a conversation open.']].map(([t, d], i) => html`<div class="step"><span>${i + 1}</span><h3 class="t17">${t}</h3><p class="muted s14">${d}</p></div>`)}</div>
      <p class="label mt28">Ways to serve</p>${chips(['Skills-based volunteer matching', 'Pro-bono project teams', 'Board matching and readiness training', 'Corporate volunteer days'], 'chip--tint')}</div></section>`];
}

function hub() {
  const tiles = isB ? [['consult', 'tl'], ['coach', 'tr'], ['career', 'bl'], ['serv', 'br']] : [['consult', 'tl'], ['coach', 'tr']];
  const href = (b) => (b === 'career' ? '#/career' : `#/${b}`);
  return html`<div class="hub ${isB ? 'hub--5' : 'hub--3'}" role="group" aria-label="GEM &amp; Co. branches">
    <svg class="hub__lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      ${raw(isB ? '<path d="M18 22 C18 42 26 46 36 46"/><path d="M82 22 C82 42 74 46 64 46"/><path d="M18 78 C18 58 26 54 36 54"/><path d="M82 78 C82 58 74 54 64 54"/>'
    : '<path d="M18 30 C18 62 26 68 36 68"/><path d="M82 30 C82 62 74 68 64 68"/>')}
    </svg>
    ${tiles.map(([b, pos]) => html`<a class="hub__t hub__t--${pos}" href="${href(b)}">${wm(FN[b], 'wm--on')}</a>`)}
    <a class="hub__c" href="#/collective">${wm('COLLECTIVE', 'wm--on wm--lg')}<em>the home base</em></a>
  </div>`;
}

const CREDS = [['Audit, Deloitte & Touche', '2005 to 2009'], ['Volunteer board treasurer, ImpactLives, Inc.', '2007 to 2010'], ['Senior Analyst, Best Buy', '2010 to 2013'], ['Director of Finance, Woodridge Church', '2013 to 2018'], ['Outsourced CFO, nonprofit sector, CliftonLarsonAllen (CLA)', '2018 to 2019'], ['Fractional CFO and controller, Redpath and Company', '2019 to 2021'], ['Managing Director, Elevate program, Brillect', '2022 to 2026']];

export function pageAbout() {
  return [html`<section class="sec sec--top"><div class="wrap about">
      <img class="about__img" src="/img/greta.jpg" alt="Greta Menozzi, founder of GEM &amp; Co.">
      <div class="stack18">${eyebrow('About the founder')}<h1 class="h1">Greta Menozzi</h1>
        <p class="body">Greta Menozzi has spent twenty years in finance: audit at Deloitte &amp; Touche, corporate accounting at Best Buy, nonprofit finance leadership and fractional CFO work.</p>
        <p class="body">Most recently she led the Elevate program at Brillect, connecting accounting and finance talent with clients. That thread, putting talented people in front of organizations that need them, runs through GEM &amp; Co.</p>
        <ul class="creds">${CREDS.map(([t, y]) => html`<li><span>${y}</span><b>${t}</b></li>`)}</ul>
        <p class="muted s13">University of Minnesota Carlson School of Management. Based in Minneapolis.</p></div>
    </div></section>`,
    html`<section class="sec sec--panel"><div class="wrap idea">
      <div class="ideacard"><p class="label label--lg">The idea</p><p>In every season of life, women give something up. We help them find the pockets that fill their bucket.</p></div>
      <div>${eyebrow('Values')}<div class="values">${[['People first.', 'We listen before we advise, and recommend what fits her season.'], ['Genuine and honest.', 'We are open about fees, fit and limits.'], ['Community focused.', 'We build connection, not dependence.'], ['Always learning.', 'We practice what we coach and ask for feedback.']].map(([t, d]) => html`<div><h3 class="h4s">${t}</h3><p class="muted s14">${d}</p></div>`)}</div></div>
    </div></section>`,
    html`<section class="sec"><div class="wrap">${head('How it fits together', 'One home base. Every branch connects to it.')}${hub()}</div></section>`];
}

FORMS.contact = (fd) => {
  const f = Object.fromEntries(fd.entries());
  const errs = {};
  if (!String(f.name || '').trim()) errs.name = 'Add your name.';
  if (!/^\S+@\S+\.\S+$/.test(f.email || '')) errs.email = 'Enter an email address like name@example.com.';
  if (!String(f.message || '').trim()) errs.message = 'Add a short message.';
  U.contactErr = errs; U.contactVals = f;
  if (Object.keys(errs).length) return rerender();
  submit('contact', { name: f.name.trim(), email: f.email.trim(), organization: (f.organization || '').trim(), branch: f.branch, message: f.message.trim(), site: isB ? 'Full site' : 'Launch site' });
  U.contactDone = true; rerender();
};

export function pageContact(q) {
  const opts = ['Not sure yet', 'gemCOACH', 'gemCOLLECTIVE', 'gemCONSULT', ...(isB ? ['gemCAREER', 'gemSERV'] : [])];
  const e = U.contactErr || {}, v = U.contactVals || {};
  const form = U.contactDone
    ? html`<div class="success" role="status"><h3 class="h3s on-green">Thank you.</h3><p class="on-green">We have your message and will reply by email.</p></div>`
    : html`<form data-form="contact" class="stack18" novalidate>
      <div class="g2">${field('c-name', 'Name', input('c-name', { name: 'name', autocomplete: 'name', value: v.name }), { error: e.name })}${field('c-email', 'Email', input('c-email', { name: 'email', type: 'email', autocomplete: 'email', value: v.email }), { error: e.email })}
      ${field('c-org', 'Organization', input('c-org', { name: 'organization', autocomplete: 'organization', value: v.organization }), { optional: true })}${field('c-branch', 'Which branch', select('c-branch', opts, v.branch || (opts.includes(q.b) ? q.b : 'Not sure yet'), { name: 'branch' }))}</div>
      ${field('c-msg', 'Message', raw(`<textarea id="c-msg" name="message" rows="5">${(v.message || '').replace(/</g, '&lt;')}</textarea>`), { error: e.message })}
      <div><button class="btn btn--primary" type="submit">Send message</button></div></form>`;
  return [html`<section class="sec sec--top"><div class="wrap contact">
    <div class="stack16">${eyebrow('Contact')}<h1 class="h1">Start a conversation</h1><p class="body muted">Tell us where you are and what you need. We reply by email.</p><p class="body strong">Based in the Twin Cities. Working virtually and in person.</p></div>
    <div class="contact__form">${form}</div></div></section>`];
}

export function pageNotFound() {
  return [html`<section class="sec sec--top"><div class="wrap stack16"><h1 class="h1">That page is not here.</h1><p class="body">${btn('Go to the home page', '#/')}</p></div></section>`];
}

ACT.toggleMenu = () => { U.menuOpen = !U.menuOpen; rerender(); };
ACT.toggleOrg = () => { U.orgOpen = !U.orgOpen; rerender(); };
