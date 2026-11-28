const { query } = require('../config/db');
const courseModel = require('../models/courseModel');
const groupModel = require('../models/groupModel');
const { STUDENT_ASSIGNMENTS } = require('../models/sql');
const { ownedCourse } = require('./access');

/**
 * Counting rule used everywhere: ONE submission record = one student (INDIVIDUAL) or one group (GROUP).
 * A group acknowledgement is a single record, so members are never counted a second time.
 */

async function professor(profId) {
  const [courses, totals, recent, upcoming] = await Promise.all([
    courseModel.listForProfessor(profId),
    query(`SELECT (SELECT COUNT(DISTINCT cs.student_id)::int FROM course_students cs JOIN courses c ON c.id = cs.course_id WHERE c.professor_id = $1) AS students,
                  (SELECT COUNT(*)::int FROM assignments a JOIN courses c ON c.id = a.course_id WHERE c.professor_id = $1) AS assignments,
                  (SELECT COUNT(*)::int FROM groups g JOIN courses c ON c.id = g.course_id WHERE c.professor_id = $1) AS groups`, [profId]),
    query(`SELECT sc.id, sc.confirmed_at, u.full_name AS user_name, a.title AS assignment_title, a.id AS assignment_id, a.submission_type,
                  c.code AS course_code, g.group_name, (sc.confirmed_at > a.due_date) AS late
           FROM submission_confirmations sc
           JOIN submissions s ON s.id = sc.submission_id JOIN assignments a ON a.id = s.assignment_id JOIN courses c ON c.id = a.course_id
           JOIN users u ON u.id = sc.student_id LEFT JOIN groups g ON g.id = s.group_id
           WHERE c.professor_id = $1 ORDER BY sc.confirmed_at DESC LIMIT 8`, [profId]),
    query(`SELECT a.id, a.title, a.due_date, a.submission_type, c.code AS course_code,
                  COUNT(sp.submission_id)::int AS total, COUNT(*) FILTER (WHERE sp.acknowledged_at IS NOT NULL)::int AS acknowledged
           FROM assignments a JOIN courses c ON c.id = a.course_id LEFT JOIN submission_progress sp ON sp.assignment_id = a.id
           WHERE c.professor_id = $1 AND a.due_date >= now() GROUP BY a.id, c.code ORDER BY a.due_date LIMIT 5`, [profId]),
  ]);
  const sum = (k) => courses.reduce((n, c) => n + c[k], 0);
  const total = sum('total_submissions'); const submitted = sum('submitted');
  return {
    totals: { courses: courses.length, ...totals.rows[0] },
    submissions: { total, submitted, pending: sum('pending'), overdue: sum('overdue'), completion_percent: total ? Math.round((100 * submitted) / total) : 0 },
    courses, recent_activity: recent.rows, upcoming_deadlines: upcoming.rows,
  };
}

const assignments = (profId, courseId) => require('../models/assignmentModel').listForProfessor(profId, { courseId });

async function groups(profId, courseId) {
  if (courseId) await ownedCourse({ id: profId, role: 'ADMIN' }, courseId);
  return groupModel.listForProfessor(profId, courseId);
}

/** Every (student, course) enrolment of this professor with progress (a student in two courses appears twice). */
async function students(profId, courseId) {
  const rows = [];
  const courses = await courseModel.listForProfessor(profId, courseId || null);
  for (const c of courses) {
    for (const s of await courseModel.roster(c.id)) rows.push({ ...s, course_id: c.id, course_code: c.code, course_title: c.title });
  }
  return rows;
}

async function student(userId) {
  const [courses, upcoming, recent, pendingAcks, groupRows] = await Promise.all([
    courseModel.listForStudent(userId),
    query(`WITH ${STUDENT_ASSIGNMENTS}
           SELECT a.id, a.title, a.due_date, a.submission_type, c.code AS course_code, c.id AS course_id, sa.acked
           FROM student_assignments sa JOIN assignments a ON a.id = sa.assignment_id JOIN courses c ON c.id = a.course_id
           WHERE NOT sa.acked AND a.due_date >= now() ORDER BY a.due_date LIMIT 5`, [userId]),
    query(`WITH ${STUDENT_ASSIGNMENTS}
           SELECT a.id, a.title, a.due_date, a.created_at, a.submission_type, c.code AS course_code, sa.acked, (NOT sa.acked AND a.due_date < now()) AS is_overdue
           FROM student_assignments sa JOIN assignments a ON a.id = sa.assignment_id JOIN courses c ON c.id = a.course_id
           ORDER BY a.created_at DESC LIMIT 5`, [userId]),
    // things this student must acknowledge themselves: own individual work, or group work where they are the leader
    query(`WITH ${STUDENT_ASSIGNMENTS}
           SELECT a.id, a.title, a.due_date, a.submission_type, c.code AS course_code, g.group_name, (a.due_date < now()) AS is_overdue
           FROM student_assignments sa JOIN assignments a ON a.id = sa.assignment_id JOIN courses c ON c.id = a.course_id
           LEFT JOIN groups g ON g.id = sa.my_group_id
           WHERE NOT sa.acked AND sa.submission_id IS NOT NULL AND (a.submission_type = 'INDIVIDUAL' OR sa.my_role = 'LEADER')
           ORDER BY a.due_date LIMIT 8`, [userId]),
    groupModel.listForStudent(userId),
  ]);
  const sum = (k) => courses.reduce((n, c) => n + c[k], 0);
  const total = sum('total_assignments'); const completed = sum('completed');
  return {
    totals: { courses: courses.length, assignments: total, completed, pending: sum('pending'), overdue: sum('overdue'),
      progress_percent: total ? Math.round((100 * completed) / total) : 0 },
    courses, upcoming_deadlines: upcoming.rows, recent_assignments: recent.rows, pending_acknowledgements: pendingAcks.rows, groups: groupRows,
  };
}

module.exports = { professor, assignments, groups, students, student };
