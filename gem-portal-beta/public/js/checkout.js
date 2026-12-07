// Card form used for job posts and event tickets. Nothing is charged: a valid format succeeds after a short pause.
import { html, raw, icon, field, input, U, rerender, money2 } from './ui.js';

export function brandOf(num) {
  const n = num.replace(/\D/g, '');
  if (/^3[47]/.test(n)) return 'Amex';
  if (/^4/.test(n)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(n)) return 'Mastercard';
  if (/^6(011|5)/.test(n)) return 'Discover';
  return 'Card';
}

export function validateCard(f) {
  const e = {};
  const num = String(f.number || '').replace(/[\s-]/g, '');
  const brand = brandOf(num);
  if (!String(f.cardname || '').trim()) e.cardname = 'Add the name on the card.';
  if (!/^\d+$/.test(num) || (brand === 'Amex' ? num.length !== 15 : (num.length < 15 || num.length > 16))) e.number = 'Enter a card number with 15 or 16 digits.';
  const m = String(f.expiry || '').match(/^\s*(\d{1,2})\s*\/\s*(\d{2})\s*$/);
  if (!m) e.expiry = 'Use MM / YY.';
  else {
    const mo = Number(m[1]), yr = 2000 + Number(m[2]);
    const now = new Date();
    if (mo < 1 || mo > 12) e.expiry = 'Use a month from 01 to 12.';
    else if (yr < now.getFullYear() || (yr === now.getFullYear() && mo < now.getMonth() + 1)) e.expiry = 'This card has expired.';
  }
  const cvc = String(f.cvc || '').trim();
  if (!/^\d+$/.test(cvc) || cvc.length !== (brand === 'Amex' ? 4 : 3)) e.cvc = brand === 'Amex' ? 'Use the 4-digit code.' : 'Use the 3-digit code.';
  if (!/^\d{5}$/.test(String(f.zip || '').trim())) e.zip = 'Use a 5-digit ZIP.';
  return { errors: e, card: { brand, last4: num.slice(-4) } };
}

// key: which checkout (so two on one page never share state)
export function cardForm(key, formName, payLabel, opts = {}) {
  const st = U.co[key] || {};
  const e = st.errors || {}, v = st.values || {};
  if (st.processing) {
    return html`<div class="card co co--busy" role="status" aria-live="polite"><span class="spinner" aria-hidden="true"></span><p class="t16">Processing payment</p><p class="muted s14">This takes a moment.</p></div>`;
  }
  return html`<form class="card co" data-form="${formName}" data-key="${key}" novalidate>
    <div class="co__head"><h3 class="t18">Card details</h3><span class="muted s13 flex6">${icon('lock', 14)}Secure checkout</span></div>
    ${field(`${key}-name`, 'Name on card', input(`${key}-name`, { name: 'cardname', autocomplete: 'cc-name', value: v.cardname || opts.name || '' }), { error: e.cardname })}
    ${field(`${key}-num`, 'Card number', raw(`<div class="cardnum">${icon('card', 20)}<input id="${key}-num" name="number" inputmode="numeric" autocomplete="cc-number" placeholder="1234 1234 1234 1234" value="${(v.number || '').replace(/"/g, '')}" data-cardnum="1"><span class="brand" data-brand>${v.number ? brandOf(v.number) : ''}</span></div>`), { error: e.number })}
    <div class="g3">
      ${field(`${key}-exp`, 'Expiry', input(`${key}-exp`, { name: 'expiry', autocomplete: 'cc-exp', placeholder: 'MM / YY', inputmode: 'numeric', value: v.expiry || '', 'data-expiry': '1' }), { error: e.expiry })}
      ${field(`${key}-cvc`, 'CVC', input(`${key}-cvc`, { name: 'cvc', autocomplete: 'cc-csc', inputmode: 'numeric', placeholder: '123', value: v.cvc || '' }), { error: e.cvc })}
      ${field(`${key}-zip`, 'ZIP', input(`${key}-zip`, { name: 'zip', autocomplete: 'postal-code', inputmode: 'numeric', placeholder: '55401', value: v.zip || '' }), { error: e.zip })}
    </div>
    <button class="btn btn--primary btn--full" type="submit">${icon('lock', 16)}${payLabel}</button>
    <p class="muted s12">Charged by GEM &amp; Co. We email your receipt to the address on your account.</p>
  </form>`;
}

// Run validation, then a short processing pause, then the success callback.
export function runCheckout(key, fd, onSuccess) {
  const values = Object.fromEntries(fd.entries());
  const { errors, card } = validateCard(values);
  U.co[key] = { values, errors };
  if (Object.keys(errors).length) { rerender(); return; }
  U.co[key] = { processing: true };
  rerender();
  setTimeout(() => { U.co[key] = {}; onSuccess(card); rerender(); }, 1400);
}

export function receiptRows(rows) {
  return html`<div class="receipt">${rows.map(([a, b]) => html`<div><span>${a}</span><b>${b}</b></div>`)}</div>`;
}
export { money2 };
