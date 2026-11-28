const opts = { day: 'numeric', month: 'short', year: 'numeric' };
export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString(undefined, opts) : '—');
export const fmtDateTime = (d) =>
  d ? new Date(d).toLocaleString(undefined, { ...opts, hour: 'numeric', minute: '2-digit' }) : '—';

/** "in 3 days", "due today", "2 days overdue" */
export function dueLabel(d) {
  const diff = new Date(d).getTime() - Date.now();
  const days = Math.ceil(diff / 864e5);
  if (diff < 0) { const o = Math.floor(-diff / 864e5); return o === 0 ? 'due earlier today' : `${o} day${o === 1 ? '' : 's'} overdue`; }
  if (days <= 1) return 'due within a day';
  return `due in ${days} days`;
}

export const toLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** Badge state for a student's assignment: pending | overdue | submitted | late. */
export function studentState(a) {
  if (a.acknowledged) return a.late ? 'late' : 'submitted';
  return a.is_overdue ? 'overdue' : 'pending';
}

/** Badge state for a professor's submission record. */
export const recordState = (r) => (r.acknowledged_at ? (r.late ? 'late' : 'submitted') : r.is_overdue ? 'overdue' : 'pending');

export const initials = (name = '') => name.split(' ').filter(Boolean).slice(0, 2).map((s) => s[0].toUpperCase()).join('');

/** "Aarav Sharma" -> "Aarav"; titles are kept ("Prof. Admin" stays whole). */
export const greetName = (full = '') => { const [first, ...rest] = full.trim().split(/\s+/); return /\.$/.test(first) && rest.length ? `${first} ${rest[0]}` : first; };
