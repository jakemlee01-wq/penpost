// Every access rule in one place. Screens ask these functions; they never check roles themselves.
import { S, account, memberOf, jobOf } from './store.js';

export const ROLES = {
  visitor: 'Visitor', member: 'Member', employer: 'Employer', employer_admin: 'Employer admin', admin: 'Admin', staff: 'Staff',
};

export function viewer() {
  const a = account();
  if (!a) return { role: 'visitor', account: null };
  return { role: a.role, account: a, member: a.member || null, company: a.company || null, contact: a.contact || null };
}

const RULES = {
  browse_jobs: ['visitor', 'member', 'employer', 'employer_admin', 'admin', 'staff'],
  browse_events: ['visitor', 'member', 'employer', 'employer_admin', 'admin', 'staff'],
  apply: ['member'],
  rsvp: ['member'],
  member_portal: ['member'],
  directory: ['member', 'admin', 'staff'],
  employer_portal: ['employer', 'employer_admin'],
  manage_applicants: ['employer', 'employer_admin'],
  post_job: ['employer', 'employer_admin'],
  pay: ['employer', 'employer_admin'],
  edit_company: ['employer_admin'],
  see_billing: ['employer_admin'],
  admin: ['admin', 'staff'],
  admin_revenue: ['admin'],
  admin_reset: ['admin'],
  submissions: ['admin', 'staff'],
};

export function can(action, v = viewer()) {
  return (RULES[action] || []).includes(v.role);
}

// Home screen for each role after signing in.
export function homeFor(v = viewer()) {
  return { member: '#/home', employer: '#/employer', employer_admin: '#/employer', admin: '#/admin', staff: '#/admin' }[v.role] || '#/';
}

// A member record as this viewer may see it. Private fields only for the member herself, admin and staff.
export function memberView(m, v = viewer()) {
  if (!m) return null;
  const self = v.role === 'member' && v.member === m.id;
  if (self || v.role === 'admin' || v.role === 'staff') return m;
  const { private: _hidden, email: _email, ...pub } = m;
  return pub;
}

export function seesPrivate(m, v = viewer()) {
  return (v.role === 'member' && v.member === m.id) || v.role === 'admin' || v.role === 'staff';
}

// Applications this viewer may see.
export function applicationsFor(v = viewer()) {
  const all = S.db.applications;
  if (v.role === 'admin' || v.role === 'staff') return all;
  if (v.role === 'employer' || v.role === 'employer_admin') return all.filter((a) => { const j = jobOf(a.job); return j && j.company === v.company; });
  if (v.role === 'member') return all.filter((a) => a.member === v.member);
  return [];
}

export function canChangeStatus(appId, v = viewer()) {
  if (!can('manage_applicants', v)) return false;
  return applicationsFor(v).some((a) => a.id === appId);
}

// Members other members can browse: everyone active except yourself.
export function directoryFor(v = viewer()) {
  if (!can('directory', v)) return [];
  return S.db.members.filter((m) => m.account_status === 'active' && m.id !== v.member).map((m) => memberView(m, v));
}

export function me(v = viewer()) { return v.member ? memberOf(v.member) : null; }
