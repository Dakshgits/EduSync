import { Check, Clock, AlertTriangle, User, Users } from 'lucide-react';

const TONES = {
  slate: 'bg-slate-100 text-slate-700 ring-slate-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  emerald: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  rose: 'bg-rose-50 text-rose-700 ring-rose-200',
  indigo: 'bg-primary-50 text-primary-700 ring-primary-200',
  violet: 'bg-violet-50 text-violet-700 ring-violet-200',
};

export function Badge({ tone = 'slate', children, className = '' }) {
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${TONES[tone]} ${className}`}>{children}</span>;
}

/** Status of a submission record: pending | submitted | late | overdue (used for students and professors). */
const STATES = {
  pending: ['amber', 'Pending', Clock],
  submitted: ['emerald', 'Submitted', Check],
  late: ['emerald', 'Submitted late', Check],
  overdue: ['rose', 'Overdue', AlertTriangle],
};
export function StudentStateBadge({ state }) {
  const [tone, label, Icon] = STATES[state] || STATES.pending;
  return <Badge tone={tone}><Icon className="h-3 w-3" aria-hidden="true" />{label}</Badge>;
}
export const StatusBadge = StudentStateBadge;

export function TypeBadge({ type }) {
  return type === 'GROUP'
    ? <Badge tone="violet"><Users className="h-3 w-3" aria-hidden="true" />Group</Badge>
    : <Badge tone="indigo"><User className="h-3 w-3" aria-hidden="true" />Individual</Badge>;
}

export const RoleBadge = ({ role }) => <Badge tone={role === 'LEADER' ? 'indigo' : 'slate'}>{role === 'LEADER' ? 'Leader' : 'Member'}</Badge>;
