/* Demo data for Round 2. Every OneDrive link is a clearly labelled PLACEHOLDER: no real uploads exist.
 * This script only runs when you ask for it (`npm run seed` WIPES the EduSync tables) or, with SEED_ON_START=true,
 * automatically but ONLY into a database that has no users yet. */
const env = require('../config/env');
const { pool, withTransaction } = require('../config/db');
const { hash } = require('../services/authService');
const submissionModel = require('../models/submissionModel');

const STUDENTS = [
  ['Aarav Sharma', 'aarav.sharma', 'S2024001'], ['Diya Patel', 'diya.patel', 'S2024002'], ['Rohan Mehta', 'rohan.mehta', 'S2024003'],
  ['Ananya Iyer', 'ananya.iyer', 'S2024004'], ['Vihaan Gupta', 'vihaan.gupta', 'S2024005'], ['Ishita Rao', 'ishita.rao', 'S2024006'],
  ['Kabir Singh', 'kabir.singh', 'S2024007'], ['Meera Nair', 'meera.nair', 'S2024008'], ['Arjun Reddy', 'arjun.reddy', 'S2024009'],
  ['Sneha Kulkarni', 'sneha.kulkarni', 'S2024010'], ['Rahul Verma', 'rahul.verma', 'S2024011'], ['Priya Desai', 'priya.desai', 'S2024012'],
  ['Neha Joshi', 'neha.joshi', 'S2024013'],
];
const PROFESSOR_2 = { name: 'Dr. Rahul Menon', email: 'prof.menon@edusync.demo' };

// students/groups are listed by index into STUDENTS
const COURSES = [
  { code: 'CS301', title: 'Database Systems', prof: 0, description: 'Relational modelling, SQL and transactions.', students: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    groups: [['Alpha Squad', 0, [1, 2, 3]], ['Beta Builders', 4, [5, 6]], ['Gamma Coders', 7, [8, 9]]] },
  { code: 'CS305', title: 'Web Engineering', prof: 0, description: 'Building and deploying full-stack web applications.', students: [0, 1, 2, 3, 4, 5, 6, 7],
    groups: [['Web Wizards', 1, [0, 2]], ['Pixel Pioneers', 3, [4, 5]]] },
  { code: 'CS410', title: 'Algorithms', prof: 1, description: 'Design and analysis of algorithms.', students: [4, 5, 6, 7, 8, 9, 10, 11, 12],
    groups: [['Delta Team', 10, [11, 9]], ['Echo Group', 4, [5, 6]]] },
];

const day = (n) => new Date(Date.now() + n * 864e5);
// course index, title, type, target, due(days), created(days), selected (student idx list | group names), acknowledgements
const ASSIGNMENTS = [
  [0, 'Database Design Case Study', 'GROUP', 'ALL', 10, -6, [], { 'Alpha Squad': 20 }],
  [0, 'SQL Query Practice', 'INDIVIDUAL', 'ALL', 4, -5, [], { 0: 40, 1: 36, 2: 30, 4: 22, 5: 15, 7: 9, 8: 3 }],          // 7 of 10 = 70%
  [0, 'Normalization Worksheet', 'INDIVIDUAL', 'ALL', -3, -14, [], { 0: 140, 1: 130, 2: 120, 3: 110, 4: 100, 5: 95, 6: 90, 7: 80 }], // overdue, 8 of 10
  [1, 'REST API Mini Project', 'GROUP', 'SELECTED', 6, -4, ['Web Wizards'], {}],
  [1, 'UI Wireframe Review', 'INDIVIDUAL', 'SELECTED', 8, -3, [0, 1, 2, 3], { 0: 12, 1: 5 }],
  [1, 'Frontend Quiz Reflection', 'INDIVIDUAL', 'ALL', 15, -1, [], {}],
  [2, 'Algorithms Problem Set', 'INDIVIDUAL', 'ALL', 5, -4, [], { 4: 30, 5: 22, 6: 12, 10: 6 }],
  [2, 'Graph Algorithms Project', 'GROUP', 'ALL', 12, -2, [], { 'Echo Group': 8 }],
];

async function seed({ reset }) {
  if (!env.admin.password || !env.demoPassword) throw new Error('Set ADMIN_PASSWORD and DEMO_STUDENT_PASSWORD in your .env before seeding');
  const existing = Number((await pool.query('SELECT COUNT(*) FROM users')).rows[0].count);
  if (existing > 0 && !reset) return { skipped: true };

  const [profHash, studentHash] = [await hash(env.admin.password), await hash(env.demoPassword)];
  await withTransaction(async (c) => {
    await c.query('TRUNCATE submission_confirmations, submissions, assignment_students, assignment_groups, assignments, group_invitations, group_members, groups, course_students, courses, users RESTART IDENTITY CASCADE');
    const prof = [];
    for (const [n, e] of [[env.admin.name, env.admin.email], [PROFESSOR_2.name, PROFESSOR_2.email]]) {
      prof.push((await c.query("INSERT INTO users (full_name, email, password_hash, role) VALUES ($1, lower($2), $3, 'ADMIN') RETURNING id", [n, e, profHash])).rows[0].id);
    }
    const uid = [];
    for (const [name, local, sid] of STUDENTS) {
      uid.push((await c.query("INSERT INTO users (full_name, email, student_id, password_hash, role) VALUES ($1, $2, $3, $4, 'STUDENT') RETURNING id",
        [name, `${local}@student.edusync.demo`, sid, studentHash])).rows[0].id);
    }

    const courseIds = []; const groupIds = []; // groupIds[courseIdx][groupName]
    for (const [ci, co] of COURSES.entries()) {
      const cid = (await c.query('INSERT INTO courses (code, title, description, professor_id, join_code) VALUES ($1,$2,$3,$4,$5) RETURNING id',
        [co.code, co.title, co.description, prof[co.prof], `DEMO${co.code.slice(-3)}${ci}`])).rows[0].id;
      courseIds.push(cid); groupIds.push({});
      for (const s of co.students) await c.query('INSERT INTO course_students (course_id, student_id) VALUES ($1,$2)', [cid, uid[s]]);
      for (const [gname, leader, members] of co.groups) {
        const gid = (await c.query('INSERT INTO groups (course_id, group_name, created_by) VALUES ($1,$2,$3) RETURNING id', [cid, gname, uid[leader]])).rows[0].id;
        groupIds[ci][gname] = gid;
        await c.query("INSERT INTO group_members (group_id, course_id, user_id, member_role) VALUES ($1,$2,$3,'LEADER')", [gid, cid, uid[leader]]);
        for (const m of members) await c.query("INSERT INTO group_members (group_id, course_id, user_id, member_role) VALUES ($1,$2,$3,'MEMBER')", [gid, cid, uid[m]]);
      }
    }
    // Neha (CS410, no group): one pending invitation from Delta Team and one earlier declined invitation from Echo Group
    await c.query("INSERT INTO group_invitations (group_id, invited_user_id, invited_by, status) VALUES ($1,$2,$3,'PENDING')", [groupIds[2]['Delta Team'], uid[12], uid[10]]);
    await c.query("INSERT INTO group_invitations (group_id, invited_user_id, invited_by, status, responded_at) VALUES ($1,$2,$3,'REJECTED', now() - interval '2 days')", [groupIds[2]['Echo Group'], uid[12], uid[4]]);

    for (const [i, [ci, title, type, target, due, created, selected, acks]] of ASSIGNMENTS.entries()) {
      const aid = (await c.query(
        `INSERT INTO assignments (course_id, title, description, due_date, onedrive_link, created_by, submission_type, target_type, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [courseIds[ci], title, `Demo assignment. Follow the instructions given in class and upload your work to the OneDrive folder.`, day(due),
          `https://onedrive.live.com/?id=DEMO-PLACEHOLDER-${i + 1}&note=sample-link-no-real-upload`, prof[COURSES[ci].prof], type, target, day(created)])).rows[0].id;
      if (target === 'SELECTED') {
        for (const sel of selected) {
          if (type === 'INDIVIDUAL') await c.query('INSERT INTO assignment_students (assignment_id, student_id) VALUES ($1,$2)', [aid, uid[sel]]);
          else await c.query('INSERT INTO assignment_groups (assignment_id, group_id) VALUES ($1,$2)', [aid, groupIds[ci][sel]]);
        }
      }
      await submissionModel.syncForAssignment(aid, c);
      for (const [who, hoursAgo] of Object.entries(acks)) {
        const owner = type === 'INDIVIDUAL' ? 'student_id' : 'group_id';
        const ownerId = type === 'INDIVIDUAL' ? uid[Number(who)] : groupIds[ci][who];
        const acker = type === 'INDIVIDUAL' ? ownerId : (await c.query("SELECT user_id FROM group_members WHERE group_id = $1 AND member_role = 'LEADER'", [ownerId])).rows[0].user_id; // groups: the leader
        const sub = (await c.query(
          `UPDATE submissions SET status = 'SUBMITTED', acknowledged_by = $3, acknowledged_at = now() - make_interval(hours => $4::int)
           WHERE assignment_id = $1 AND ${owner} = $2 RETURNING id, acknowledged_at`, [aid, ownerId, acker, hoursAgo])).rows[0];
        await c.query('INSERT INTO submission_confirmations (submission_id, student_id, confirmed_at) VALUES ($1,$2,$3)', [sub.id, acker, sub.acknowledged_at]);
      }
    }
  });
  return { skipped: false };
}

module.exports = seed;

if (require.main === module) {
  const allowed = !env.isProd || process.env.ALLOW_SEED_RESET === 'true';
  if (!allowed) { console.error('Refusing to wipe data in production. Set ALLOW_SEED_RESET=true if you really mean it.'); process.exit(1); }
  seed({ reset: true })
    .then(() => { console.log('Demo data loaded (all existing EduSync data was replaced).'); return pool.end(); })
    .catch((e) => { console.error(e.message); process.exit(1); });
}
