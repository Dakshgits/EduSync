import { useState } from 'react';
import Modal from './Modal';
import Field from '../common/Field';
import { Spinner } from '../common/Feedback';
import { courseApi } from '../../services';
import { errorMessage, fieldErrors } from '../../services/api';
import { useToast } from '../../context/ToastContext';

/** A student enters the join code their professor shared. */
export default function JoinCourseModal({ open, onClose, onJoined }) {
  const toast = useToast();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (code.trim().length < 4) { setError('Enter the join code from your professor'); return; }
    setBusy(true); setError('');
    try { const c = await courseApi.join(code.trim()); toast.success(`You joined ${c.code}: ${c.title}`); setCode(''); onClose(); await onJoined?.(c); }
    catch (err) { setError(fieldErrors(err).code || errorMessage(err)); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Join a course" size="sm" busy={busy}
      footer={<><button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button><button className="btn btn-primary" form="join-form" disabled={busy}>{busy && <Spinner className="!text-white" />}Join course</button></>}>
      <form id="join-form" onSubmit={submit} noValidate>
        <Field label="Join code" error={error} hint="Your professor shares this code (for example 8 letters and numbers).">
          {(p) => <input {...p} className={`input uppercase tracking-widest ${error ? 'input-error' : ''}`} value={code} onChange={(e) => setCode(e.target.value)} maxLength={12} autoFocus autoComplete="off" />}
        </Field>
      </form>
    </Modal>
  );
}
