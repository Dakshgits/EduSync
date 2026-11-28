import { useEffect, useState } from 'react';
import Modal from './Modal';
import Field from '../common/Field';
import { Spinner } from '../common/Feedback';
import { courseApi } from '../../services';
import { errorMessage, fieldErrors } from '../../services/api';
import { useToast } from '../../context/ToastContext';

/** Create (course = null) or edit a course. */
export default function CourseFormModal({ open, course, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({ code: '', title: '', description: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setForm(course ? { code: course.code, title: course.title, description: course.description || '' } : { code: '', title: '', description: '' }); setErrors({}); } }, [open, course]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const l = {};
    if (!/^[A-Za-z0-9][A-Za-z0-9 _-]{1,19}$/.test(form.code.trim())) l.code = 'Use 2–20 letters, numbers, space, - or _';
    if (form.title.trim().length < 3) l.title = 'Title must be at least 3 characters';
    setErrors(l);
    if (Object.keys(l).length) return;
    setBusy(true);
    try {
      const body = { code: form.code.trim(), title: form.title.trim(), description: form.description.trim() };
      const saved = course ? await courseApi.update(course.id, body) : await courseApi.create(body);
      toast.success(course ? 'Course updated' : 'Course created');
      onClose(); await onSaved?.(saved);
    } catch (err) { const fe = fieldErrors(err); setErrors(Object.keys(fe).length ? fe : { form: errorMessage(err) }); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title={course ? 'Edit course' : 'New course'} busy={busy}
      footer={<><button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button><button className="btn btn-primary" form="course-form" disabled={busy}>{busy && <Spinner className="!text-white" />}{course ? 'Save changes' : 'Create course'}</button></>}>
      <form id="course-form" onSubmit={submit} className="space-y-4" noValidate>
        {errors.form && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">{errors.form}</div>}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Code" error={errors.code} className="sm:col-span-1">{(p) => <input {...p} className={`input uppercase ${errors.code ? 'input-error' : ''}`} value={form.code} onChange={set('code')} maxLength={20} placeholder="CS301" autoFocus />}</Field>
          <Field label="Title" error={errors.title} className="sm:col-span-2">{(p) => <input {...p} className={`input ${errors.title ? 'input-error' : ''}`} value={form.title} onChange={set('title')} maxLength={150} placeholder="Database Systems" />}</Field>
        </div>
        <Field label="Description" error={errors.description}>{(p) => <textarea {...p} rows={3} className="input" value={form.description} onChange={set('description')} maxLength={2000} />}</Field>
      </form>
    </Modal>
  );
}
