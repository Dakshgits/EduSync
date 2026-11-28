import { useState } from 'react';
import { BookOpen, Plus } from 'lucide-react';
import useAsync from '../../hooks/useAsync';
import { courseApi } from '../../services';
import PageHeader from '../../components/common/PageHeader';
import { AsyncBoundary, CardSkeletons, EmptyState } from '../../components/common/Feedback';
import { ProfessorCourseCard } from '../../components/dashboard/CourseCard';
import CourseFormModal from '../../components/modals/CourseFormModal';

export default function ProfessorCourses() {
  const state = useAsync(() => courseApi.list(), []);
  const [open, setOpen] = useState(false);
  return (
    <>
      <PageHeader title="Courses" subtitle="Courses you teach. Open one to manage students, assignments and groups."
        actions={<button className="btn btn-primary" onClick={() => setOpen(true)}><Plus className="h-4 w-4" />New course</button>} />
      <AsyncBoundary state={state} skeleton={<CardSkeletons count={3} className="h-52" />}>
        {(list) => list.length === 0
          ? <EmptyState icon={BookOpen} title="No courses yet" message="Create your first course, then enrol students by email or student ID." action={<button className="btn btn-primary btn-sm" onClick={() => setOpen(true)}>New course</button>} />
          : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{list.map((c) => <ProfessorCourseCard key={c.id} c={c} />)}</div>}
      </AsyncBoundary>
      <CourseFormModal open={open} course={null} onClose={() => setOpen(false)} onSaved={state.reload} />
    </>
  );
}
