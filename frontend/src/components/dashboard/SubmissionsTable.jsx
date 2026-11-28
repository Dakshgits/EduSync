import { Eye } from 'lucide-react';
import DataTable from '../common/DataTable';
import { StudentStateBadge, TypeBadge } from '../common/Badges';
import { fmtDate, fmtDateTime, recordState } from '../../utils/format';

/** Submission records for professors: one row per student (INDIVIDUAL) or per group (GROUP). */
export default function SubmissionsTable({ rows, showAssignment = true, onInspect, empty }) {
  const columns = [
    ...(showAssignment ? [{ key: 'assignment', header: 'Assignment', render: (r) => <div className="min-w-[160px]"><p className="font-medium text-ink">{r.assignment_title}</p><p className="text-xs text-slate-500">{r.course_code} · due {fmtDate(r.due_date)}</p></div> }] : []),
    { key: 'type', header: 'Type', render: (r) => <TypeBadge type={r.submission_type} /> },
    { key: 'who', header: 'Student / group', render: (r) => (r.group_id
      ? <div className="min-w-[140px]"><p className="font-medium">{r.group_name}</p><p className="text-xs text-slate-500">{r.total_members} members · leader {r.leader_name || '—'}</p></div>
      : <div className="min-w-[140px]"><p className="font-medium">{r.student_name}</p><p className="text-xs text-slate-500">{r.student_number}</p></div>) },
    { key: 'status', header: 'Status', render: (r) => <StudentStateBadge state={recordState(r)} /> },
    { key: 'ack', header: 'Acknowledged', render: (r) => (r.acknowledged_at
      ? <div className="whitespace-nowrap"><p className="text-xs text-slate-700">{fmtDateTime(r.acknowledged_at)}</p><p className="text-xs text-slate-500">by {r.acknowledged_by_name}{r.group_id ? ` for ${r.total_members} members` : ''}</p></div>
      : <span className="text-xs text-slate-400">Not yet</span>) },
    { key: 'act', header: <span className="sr-only">Inspect</span>, render: (r) => <button className="btn btn-secondary btn-sm" onClick={() => onInspect(r.id)} aria-label={`Inspect ${r.group_name || r.student_name} for ${r.assignment_title}`}><Eye className="h-3.5 w-3.5" />Inspect</button> },
  ];
  return <DataTable columns={columns} rows={rows} empty={empty} />;
}
