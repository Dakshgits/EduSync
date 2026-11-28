import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Info, Lock, Users } from 'lucide-react';
import ProgressBar from '../common/ProgressBar';
import CheckCircle from '../common/CheckCircle';
import { Badge, RoleBadge, StudentStateBadge } from '../common/Badges';
import ConfirmationModal from '../modals/ConfirmationModal';
import { submissionApi } from '../../services';
import { errorMessage } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { fmtDateTime, initials, studentState } from '../../utils/format';

/**
 * Student-side submission flow.
 *  INDIVIDUAL: every student acknowledges their own work.
 *  GROUP: only the group leader can acknowledge; the result applies to every member.
 * The server enforces this; the UI only reflects it.
 */
export default function SubmissionPanel({ assignment: a, submission, meId, onChanged }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [justDone, setJustDone] = useState(false);
  const isGroup = a.submission_type === 'GROUP';

  if (isGroup && !a.group_id) {
    return (
      <section className="card p-5">
        <h2 className="text-base font-semibold">Group submission</h2>
        <p className="mt-2 text-sm text-slate-600">This is a group assignment. Your group leader acknowledges the submission for everyone, so you need to be in a group for {a.course_code} first.</p>
        <div className="mt-4 flex flex-wrap gap-2"><Link to={`/courses/${a.course_id}/group/create`} className="btn btn-primary btn-sm">Create a group</Link><Link to="/invitations" className="btn btn-secondary btn-sm">View invitations</Link></div>
      </section>
    );
  }
  if (!submission) return null;

  const members = submission.members || [];
  const me = members.find((m) => m.id === meId);
  const isLeader = me?.member_role === 'LEADER';
  const leader = members.find((m) => m.member_role === 'LEADER');
  const done = !!submission.acknowledged_at;
  const state = studentState({ acknowledged: done, late: submission.late, is_overdue: submission.is_overdue });

  const acknowledge = async () => {
    setBusy(true);
    try {
      await submissionApi.confirm(submission.id);
      toast.success(isGroup ? 'Group submission acknowledged for all members' : 'Submission acknowledged');
      setJustDone(true); setOpen(false);
      await onChanged();
    } catch (e) { toast.error(errorMessage(e)); setOpen(false); await onChanged(); } finally { setBusy(false); }
  };

  return (
    <section className={`card p-5 ${justDone ? 'done-pulse' : ''}`} aria-labelledby="sub-h">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="sub-h" className="text-base font-semibold">{isGroup ? 'Group submission' : 'Your submission'}</h2>
        <StudentStateBadge state={state} />
      </div>

      <div className="mt-4 flex items-center gap-3 rounded-lg bg-slate-50 p-4" aria-live="polite">
        {done ? <CheckCircle className="h-10 w-10" animate={justDone} /> : <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border-2 border-dashed border-slate-300 text-slate-400"><Info className="h-5 w-5" aria-hidden="true" /></span>}
        <div className="min-w-0">
          <p className="text-sm font-medium text-ink">{done ? (isGroup ? `Acknowledged for all ${members.length} members` : 'You have acknowledged this submission') : isGroup ? 'Waiting for your group leader' : 'Not acknowledged yet'}</p>
          <p className="text-xs text-slate-500">{done ? `${submission.acknowledged_by_name} · ${fmtDateTime(submission.acknowledged_at)}${submission.late ? ' · after the deadline' : ''}` : isGroup ? `${leader?.full_name || 'The leader'} acknowledges once the work is uploaded.` : 'Upload your work to OneDrive, then acknowledge here.'}</p>
        </div>
      </div>

      <div className="mt-4">
        <div className="mb-1.5 flex items-baseline justify-between text-sm">
          <span className="text-slate-600">{isGroup ? <><span className="text-base font-semibold text-ink">{submission.confirmed_members}/{submission.total_members}</span> members represented</> : <><span className="text-base font-semibold text-ink">{done ? '1/1' : '0/1'}</span> acknowledged</>}</span>
          <span className="font-medium text-ink">{submission.percent}%</span>
        </div>
        <ProgressBar value={submission.percent} segments={isGroup ? members.map(() => done) : undefined} tall label="Submission progress" />
        {!isGroup && a.class_total > 1 && <p className="mt-2 text-xs text-slate-500">{a.class_acknowledged} of {a.class_total} students in this assignment have acknowledged.</p>}
      </div>

      {!done && (
        <div className="mt-5 rounded-lg border border-slate-200 p-4">
          <ol className="space-y-3 text-sm text-slate-700">
            <li className="flex items-start gap-3"><span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary-600 text-xs font-semibold text-white">1</span>
              <span>Upload {isGroup ? 'your group’s work' : 'your work'} to the professor’s OneDrive folder.
                <a href={a.onedrive_link} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm mt-2 flex w-fit"><ExternalLink className="h-3.5 w-3.5" />Open OneDrive link</a></span></li>
            <li className="flex items-start gap-3"><span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary-600 text-xs font-semibold text-white">2</span>
              <span>{isGroup ? 'The group leader confirms the upload here.' : 'Come back and confirm that you uploaded it.'}</span></li>
          </ol>
          <div className="mt-4">
            {(!isGroup || isLeader) ? (
              <button className="btn btn-primary" onClick={() => setOpen(true)}>Yes, I have submitted</button>
            ) : (
              <>
                <button className="btn btn-secondary" disabled aria-describedby="leader-only"><Lock className="h-4 w-4" />Yes, I have submitted</button>
                <p id="leader-only" className="mt-2 flex items-start gap-1.5 text-xs text-slate-600"><Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />Only your group leader ({leader?.full_name}) can acknowledge this submission. It will then count for every member.</p>
              </>
            )}
          </div>
          <p className="mt-3 flex items-start gap-1.5 text-xs text-slate-500"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />EduSync records the acknowledgement. It does not check OneDrive for the file.</p>
        </div>
      )}

      {isGroup && (
        <div className="mt-5">
          <h3 className="flex items-center gap-1.5 text-sm font-medium text-slate-700"><Users className="h-4 w-4" aria-hidden="true" />Group members</h3>
          <ul className="mt-1 divide-y divide-slate-100" aria-label="Group members">
            {members.map((m) => (
              <li key={m.id} className="flex items-center gap-3 py-2.5">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary-100 text-xs font-semibold text-primary-700">{initials(m.full_name)}</span>
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{m.full_name}{m.id === meId && <span className="ml-1.5 text-xs font-normal text-slate-500">(you)</span>}</p><p className="truncate text-xs text-slate-500">{m.student_id}</p></div>
                {done && <Badge tone="emerald">Counted</Badge>}
                <RoleBadge role={m.member_role} />
              </li>
            ))}
          </ul>
        </div>
      )}

      <ConfirmationModal open={open} busy={busy} title="Confirm submission"
        message="Have you successfully uploaded your assignment to the provided OneDrive link?"
        cancelLabel="Cancel" confirmLabel="Confirm Submission" onClose={() => setOpen(false)} onConfirm={acknowledge}>
        {isGroup && <p className="mt-3 rounded-lg bg-primary-50 px-3 py-2 text-xs text-primary-800">As group leader you are acknowledging for all {members.length} members of {a.group_name}. This cannot be undone.</p>}
      </ConfirmationModal>
    </section>
  );
}
