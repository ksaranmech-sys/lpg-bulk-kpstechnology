// Stored corporation is "<corporation>-<state>" (e.g. 'IOC-KA'); split on the last dash.
export function splitCorporation(value) {
  const text = String(value || '').trim();
  const dash = text.lastIndexOf('-');
  if (dash <= 0) return { corporation: text, state: '' };
  return { corporation: text.slice(0, dash).trim(), state: text.slice(dash + 1).trim() };
}

export function joinCorporation(corporation, state) {
  const base = String(corporation || '').trim();
  const stateCode = String(state || '').trim();
  return stateCode ? `${base}-${stateCode}` : base;
}
