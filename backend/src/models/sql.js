/**
 * Shared SQL fragment: "what does student $1 see and owe?"
 * One row per assignment visible to the student, joined to the right submission record:
 *   INDIVIDUAL -> the student's own submission,  GROUP -> the submission of the student's group in that course.
 */
const STUDENT_ASSIGNMENTS = `
  student_assignments AS (
    SELECT a.id AS assignment_id, a.course_id, a.due_date, a.submission_type, a.created_at,
           s.id AS submission_id, (s.acknowledged_at IS NOT NULL) AS acked, s.acknowledged_at,
           gm.group_id AS my_group_id, gm.member_role AS my_role
    FROM course_students cs
    JOIN assignments a ON a.course_id = cs.course_id
    LEFT JOIN group_members gm ON gm.user_id = cs.student_id AND gm.course_id = cs.course_id
    LEFT JOIN submissions s ON s.assignment_id = a.id
         AND ((a.submission_type = 'INDIVIDUAL' AND s.student_id = cs.student_id)
           OR (a.submission_type = 'GROUP' AND s.group_id = gm.group_id))
    WHERE cs.student_id = $1
      AND ((a.submission_type = 'INDIVIDUAL' AND s.id IS NOT NULL)
        OR (a.submission_type = 'GROUP' AND (a.target_type = 'ALL' OR s.id IS NOT NULL)))
  )`;
module.exports = { STUDENT_ASSIGNMENTS };
