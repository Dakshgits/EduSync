import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import useAsync from '../../hooks/useAsync';
import { assignmentApi, courseApi, groupApi } from '../../services';
import { errorMessage, fieldErrors } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import PageHeader from '../../components/common/PageHeader';
import Field from '../../components/common/Field';
import { AsyncBoundary, Spinner } from '../../components/common/Feedback';
import { toLocalInput } from '../../utils/format';

const blank = (course) => ({ course_id: course || '', title: '', description: '', due_date: '', onedrive_link: '', submission_type: 'INDIVIDUAL', target_type: 'ALL', student_ids: [], group_ids: [] });

/** Create (/admin/assignments/new?course=ID) and edit (/admin/assignments/:id/edit). */
export default function AssignmentForm() {
  const { id } = useParams();
  const editing = !!id;
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const state = useAsync(async () => ({ courses: await courseApi.list(), existing: editing ? await assignmentApi.get(id) : null }), [id]);
  const [form, setForm] = useState(blank(params.get('course') || ''));
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('');
  const [targets, setTargets] = useState({ students: [], groups: [], loading: false });

  useEffect(() => {
    const a = state.data?.existing;
    if (a) setForm({ course_id: a.course_id, title: a.title, description: a.description || '', due_date: toLocalInput(a.due_date), onedrive_link: a.onedrive_link,
      submission_type: a.submission_type, target_type: a.target_type, student_ids: a.student_ids || [], group_ids: a.group_ids || [] });
  }, [state.data]);
  // load the course's students / groups for the "selected" picker
  useEffect(() => {
    if (!form.course_id) { setTargets({ students: [], groups: [], loading: false }); return undefined; }
    let alive = true;
    setTargets((t) => ({ ...t, loading: true }));
    Promise.all([courseApi.students(form.course_id), groupApi.list(form.course_id)])
      .then(([students, groups]) => alive && setTargets({ students, groups, loading: false }))
      .catch(() => alive && setTargets({ students: [], groups: [], loading: false }));
    return () => { alive = false; };
  }, [form.course_id]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const isGroup = form.submission_type === 'GROUP';
  const key = isGroup ? 'group_ids' : 'student_ids';
  const pool = isGroup ? targets.groups : targets.students;
  const label = (x) => (isGroup ? x.group_name : x.full_name);
  const toggle = (v) => setForm((f) => ({ ...f, [key]: f[key].includes(v) ? f[key].filter((x) => x !== v) : [...f[key], v] }));
  const visible = useMemo(() => pool.filter((x) => label(x).toLowerCase().includes(filter.toLowerCase())), [pool, filter, isGroup]); // eslint-disable-line react-hooks/exhaustive-deps

  const validate = () => {
    const e = {};
    if (!form.course_id) e.course_id = 'Choose a course';
    if (form.title.trim().length < 3) e.title = 'Title must be at least 3 characters';
    if (!form.due_date || Number.isNaN(new Date(form.due_date).getTime())) e.due_date = 'Choose a deadline';
    else if (!editing && new Date(form.due_date) < new Date()) e.due_date = 'The deadline must be in the future';
    if (!/^https:\/\//i.test(form.onedrive_link.trim())) e.onedrive_link = 'Enter a full https:// OneDrive link';
    if (form.target_type === 'SELECTED' && form[key].length === 0) e[key] = isGroup ? 'Select at least one group' : 'Select at least one student';
    return e;
  };

  const submit = async (ev) => {
    ev.preventDefault();
    const local = validate(); setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    const body = { course_id: Number(form.course_id), title: form.title.trim(), description: form.description, due_date: new Date(form.due_date).toISOString(), onedrive_link: form.onedrive_link.trim(),
      submission_type: form.submission_type, target_type: form.target_type, student_ids: !isGroup && form.target_type === 'SELECTED' ? form.student_ids : [], group_ids: isGroup && form.target_type === 'SELECTED' ? form.group_ids : [] };
    try {
      const saved = editing ? await assignmentApi.update(id, body) : await assignmentApi.create(body);
      toast.success(editing ? 'Assignment updated' : 'Assignment created and assigned');
      navigate(`/admin/assignments/${saved.id}`, { replace: true });
    } catch (err) { const fe = fieldErrors(err); setErrors(Object.keys(fe).length ? fe : { form: errorMessage(err) }); } finally { setBusy(false); }
  };

  const inp = (k, extra = {}) => (p) => <input {...p} {...extra} className={`input ${errors[k] ? 'input-error' : ''}`} value={form[k]} onChange={set(k)} />;
  const Radio = ({ name, value, current, onChange, title, hint, disabled }) => (
    <label className={`flex items-start gap-3 rounded-lg border p-3 ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'} ${current === value ? 'border-primary-500 bg-primary-50/50' : 'border-slate-200 hover:bg-slate-50'}`}>
      <input type="radio" name={name} className="mt-1 accent-primary-600" checked={current === value} disabled={disabled} onChange={() => onChange(value)} />
      <span><span className="block text-sm font-medium">{title}</span><span className="block text-xs text-slate-500">{hint}</span></span>
    </label>
  );

  return (
    <>
      <PageHeader title={editing ? 'Edit assignment' : 'New assignment'} subtitle="Students upload to OneDrive, then acknowledge in EduSync. Group assignments are acknowledged by the group leader." />
      <AsyncBoundary state={state}>
        {({ courses }) => (
          <form onSubmit={submit} className="grid gap-6 lg:grid-cols-5" noValidate>
            <div className="card space-y-5 p-6 lg:col-span-3">
              {errors.form && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">{errors.form}</div>}
              <Field label="Course" error={errors.course_id} hint={editing ? 'An assignment cannot be moved to another course.' : undefined}>
                {(p) => <select {...p} className={`input ${errors.course_id ? 'input-error' : ''}`} value={form.course_id} onChange={(e) => setForm((f) => ({ ...f, course_id: e.target.value, student_ids: [], group_ids: [] }))} disabled={editing}>
                  <option value="">Select a course…</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}</select>}
              </Field>
              <Field label="Title" error={errors.title}>{inp('title', { maxLength: 200 })}</Field>
              <Field label="Description" error={errors.description} hint="Instructions, marking criteria, file naming rules.">
                {(p) => <textarea {...p} rows={5} className="input" value={form.description} onChange={set('description')} maxLength={5000} />}
              </Field>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Deadline" error={errors.due_date}>{inp('due_date', { type: 'datetime-local' })}</Field>
                <Field label="OneDrive submission link" error={errors.onedrive_link}>{inp('onedrive_link', { type: 'url', placeholder: 'https://1drv.ms/…' })}</Field>
              </div>
            </div>

            <div className="card space-y-5 p-6 lg:col-span-2">
              <fieldset>
                <legend className="text-sm font-medium text-slate-700">Submission type</legend>
                {errors.submission_type && <p className="mt-1 text-xs text-rose-600" role="alert">{errors.submission_type}</p>}
                <div className="mt-2 grid gap-2">
                  <Radio name="stype" value="INDIVIDUAL" current={form.submission_type} onChange={(v) => setForm((f) => ({ ...f, submission_type: v, student_ids: [], group_ids: [] }))} disabled={editing} title="Individual" hint="Every student acknowledges their own submission." />
                  <Radio name="stype" value="GROUP" current={form.submission_type} onChange={(v) => setForm((f) => ({ ...f, submission_type: v, student_ids: [], group_ids: [] }))} disabled={editing} title="Group" hint="One submission per group, acknowledged by the group leader only." />
                </div>
                {editing && <p className="mt-1.5 text-xs text-slate-500">The type is fixed after creation.</p>}
              </fieldset>
              <fieldset>
                <legend className="text-sm font-medium text-slate-700">Assign to</legend>
                <div className="mt-2 grid gap-2">
                  <Radio name="target" value="ALL" current={form.target_type} onChange={(v) => setForm((f) => ({ ...f, target_type: v }))} title={isGroup ? 'All groups in the course' : 'All enrolled students'} hint={isGroup ? 'Includes groups created later.' : 'Includes students who enrol later.'} />
                  <Radio name="target" value="SELECTED" current={form.target_type} onChange={(v) => setForm((f) => ({ ...f, target_type: v }))} title={isGroup ? 'Selected groups' : 'Selected students'} hint="Choose recipients below." />
                </div>
              </fieldset>

              {form.target_type === 'SELECTED' && (
                <div>
                  <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input aria-label={isGroup ? 'Search groups' : 'Search students'} className="input pl-9" placeholder={isGroup ? 'Search groups' : 'Search students'} value={filter} onChange={(e) => setFilter(e.target.value)} /></div>
                  <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                    <span>{form[key].length} selected</span>
                    <span className="flex gap-3">
                      <button type="button" className="font-medium text-primary-600 hover:underline" onClick={() => setForm((f) => ({ ...f, [key]: pool.map((x) => (isGroup ? x.id : x.id)) }))}>Select all</button>
                      <button type="button" className="font-medium text-primary-600 hover:underline" onClick={() => setForm((f) => ({ ...f, [key]: [] }))}>Clear</button>
                    </span>
                  </div>
                  <ul className="mt-2 max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200" aria-label={isGroup ? 'Groups' : 'Students'}>
                    {targets.loading && <li className="px-3 py-6 text-center text-sm text-slate-500"><Spinner /></li>}
                    {!targets.loading && !form.course_id && <li className="px-3 py-6 text-center text-sm text-slate-500">Choose a course first.</li>}
                    {!targets.loading && form.course_id && visible.length === 0 && <li className="px-3 py-6 text-center text-sm text-slate-500">{pool.length ? 'No matches.' : isGroup ? 'No groups exist in this course yet.' : 'No students are enrolled yet.'}</li>}
                    {visible.map((x) => (
                      <li key={x.id}><label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-slate-50">
                        <input type="checkbox" className="h-4 w-4 accent-primary-600" checked={form[key].includes(x.id)} onChange={() => toggle(x.id)} />
                        <span className="flex-1 text-sm">{label(x)}</span><span className="text-xs text-slate-500">{isGroup ? `${x.member_count} members` : x.student_id}</span>
                      </label></li>
                    ))}
                  </ul>
                  {errors[key] && <p className="mt-1.5 text-xs text-rose-600" role="alert">{errors[key]}</p>}
                </div>
              )}
            </div>

            <div className="flex gap-2 lg:col-span-5">
              <button className="btn btn-primary" disabled={busy}>{busy && <Spinner className="!text-white" />}{editing ? 'Save changes' : 'Create assignment'}</button>
              <Link to={editing ? `/admin/assignments/${id}` : '/admin/assignments'} className="btn btn-secondary">Cancel</Link>
            </div>
          </form>
        )}
      </AsyncBoundary>
    </>
  );
}
