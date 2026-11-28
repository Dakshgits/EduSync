import { useState } from 'react';
import { BookOpen, Plus } from 'lucide-react';
import useAsync from '../../hooks/useAsync';
import { courseApi } from '../../services';
import PageHeader from '../../components/common/PageHeader';
import { AsyncBoundary, CardSkeletons, EmptyState } from '../../components/common/Feedback';
import { StudentCourseCard } from '../../components/dashboard/CourseCard';
import JoinCourseModal from '../../components/modals/JoinCourseModal';

export default function Courses() {
  const state = useAsync(() => courseApi.list(), []);
  const [joinOpen, setJoinOpen] = useState(false);
  return (
    <>
      <PageHeader title="My courses" subtitle="Open a course to see its assignments, deadlines and your group."
        actions={<button className="btn btn-primary" onClick={() => setJoinOpen(true)}><Plus className="h-4 w-4" />Join a course</button>} />
      <AsyncBoundary state={state} skeleton={<CardSkeletons count={3} className="h-44" />}>
        {(list) => list.length === 0
          ? <EmptyState icon={BookOpen} title="No courses yet" message="Ask your professor for the join code, or to enrol you by email or student ID." action={<button className="btn btn-primary btn-sm" onClick={() => setJoinOpen(true)}>Join a course</button>} />
          : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{list.map((c) => <StudentCourseCard key={c.id} c={c} />)}</div>}
      </AsyncBoundary>
      <JoinCourseModal open={joinOpen} onClose={() => setJoinOpen(false)} onJoined={state.reload} />
    </>
  );
}
