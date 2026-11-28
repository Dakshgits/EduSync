import Modal from '../modals/Modal';
import useAsync from '../../hooks/useAsync';
import { submissionApi } from '../../services';
import { AsyncBoundary, Skeleton } from '../common/Feedback';
import { Badge, RoleBadge, StudentStateBadge, TypeBadge } from '../common/Badges';
import ProgressBar from '../common/ProgressBar';
import CheckCircle from '../common/CheckCircle';
import { fmtDateTime, recordState } from '../../utils/format';

/** Professor view of one submission record: who acknowledged, when, and which members it covers. */
export default function InspectSubmissionModal({ submissionId, onClose }) {
  const state = useAsync(() => (submissionId ? submissionApi.get(submissionId) : Promise.resolve(null)), [submissionId]);
  return (
    <Modal open={!!submissionId} onClose={onClose} title="Submission record" size="lg">
      <AsyncBoundary state={state} skeleton={<div className="space-y-3"><Skeleton className="h-6 w-2/3" /><Skeleton className="h-2 w-full" /><Skeleton className="h-40 w-full" /></div>}>
        {(s) => s && (
          <div>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-ink">{s.assignment_title}</p>
                <p className="text-sm text-slate-500">{s.course_code} · due {fmtDateTime(s.due_date)}</p>
              </div>
              <div className="flex items-center gap-2"><TypeBadge type={s.submission_type} /><StudentStateBadge state={recordState(s)} /></div>
            </div>
            <div className="mt-4 flex items-center gap-3 rounded-lg bg-slate-50 p-4">
              {s.acknowledged_at ? <CheckCircle className="h-9 w-9" animate={false} /> : <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border-2 border-dashed border-slate-300" aria-hidden="true" />}
              <div>
                <p className="text-sm font-medium">{s.group_id ? s.group_name : s.student_name}</p>
                <p className="text-xs text-slate-500">{s.acknowledged_at ? `Acknowledged by ${s.acknowledged_by_name} on ${fmtDateTime(s.acknowledged_at)}${s.late ? ' (after the deadline)' : ''}` : 'Not acknowledged yet'}</p>
              </div>
            </div>
            {s.group_id ? (
              <div className="mt-4">
                <p className="mb-2 text-sm text-slate-600">{s.confirmed_members} of {s.total_members} members represented by the leader’s acknowledgement ({s.percent}%)</p>
                <ProgressBar value={s.percent} segments={s.members.map(() => !!s.acknowledged_at)} />
                <ul className="mt-3 divide-y divide-slate-100" aria-label="Group members">
                  {s.members.map((m) => (
                    <li key={m.id} className="flex items-center gap-3 py-2.5"><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{m.full_name}</p><p className="truncate text-xs text-slate-500">{m.student_id} · {m.email}</p></div>
                      {m.acknowledged_for_group && <Badge tone="emerald">Acknowledged</Badge>}<RoleBadge role={m.member_role} /></li>
                  ))}
                </ul>
              </div>
            ) : <p className="mt-4 text-sm text-slate-600">{s.student_name} · {s.student_number} · {s.student_email}</p>}
            <p className="mt-3 text-xs text-slate-500">Acknowledgements are self-reported. OneDrive uploads are not verified by EduSync.</p>
          </div>
        )}
      </AsyncBoundary>
    </Modal>
  );
}
