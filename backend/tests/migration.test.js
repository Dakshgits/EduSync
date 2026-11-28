/* Upgrade test: a database that holds ROUND 1 data (migration 001 only) must upgrade in place without losing anything. */
process.env.NODE_ENV = 'test';
process.env.DB_NAME = `${process.env.POSTGRES_DB || 'edusync'}_mig_test`;

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'); const os = require('os'); const path = require('path');
const env = require('../src/config/env');
const { ensureTestDatabase } = require('./helpers');

let pool;
before(async () => { await ensureTestDatabase(env); ({ pool } = require('../src/config/db')); await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;'); });
after(async () => { await pool?.end(); });

test('Round 1 data survives the Round 2 migrations', async () => {
  const migrate = require('../src/database/migrate');
  const only001 = fs.mkdtempSync(path.join(os.tmpdir(), 'mig001-'));
  fs.copyFileSync(path.join(env.migrationsDir, '001_init.sql'), path.join(only001, '001_init.sql'));
  await migrate({ log: () => {}, dir: only001 });

  // ---- Round 1 data: 1 professor, 3 students, 1 group (leader + member), 2 assignments, member confirmations ----
  const q = async (sql, p) => (await pool.query(sql, p)).rows;
  const [prof] = await q("INSERT INTO users (full_name,email,password_hash,role) VALUES ('Prof','p@x.dev','h','ADMIN') RETURNING id");
  const st = [];
  for (const n of ['a', 'b', 'c']) st.push((await q("INSERT INTO users (full_name,email,student_id,password_hash,role) VALUES ($1,$2,$3,'h','STUDENT') RETURNING id", [n, `${n}@x.dev`, `S${n}1`]))[0].id);
  const [g] = await q('INSERT INTO groups (group_name, created_by) VALUES ($1,$2) RETURNING id', ['Old Group', st[0]]);
  await q("INSERT INTO group_members (group_id,user_id,member_role) VALUES ($1,$2,'LEADER'),($1,$3,'MEMBER')", [g.id, st[0], st[1]]);
  const [a1] = await q("INSERT INTO assignments (title,due_date,onedrive_link,created_by,target_type) VALUES ('Old all', now()+interval '3 days','https://1drv.ms/x',$1,'ALL') RETURNING id", [prof.id]);
  const [a2] = await q("INSERT INTO assignments (title,due_date,onedrive_link,created_by,target_type) VALUES ('Old selected', now()+interval '5 days','https://1drv.ms/y',$1,'SELECTED_GROUPS') RETURNING id", [prof.id]);
  await q('INSERT INTO assignment_groups (assignment_id, group_id) VALUES ($1,$2)', [a2.id, g.id]);
  const subs = await q('INSERT INTO submissions (assignment_id, group_id) VALUES ($1,$3),($2,$3) RETURNING id, assignment_id', [a1.id, a2.id, g.id]);
  const s1 = subs.find((s) => s.assignment_id === a1.id).id; const s2 = subs.find((s) => s.assignment_id === a2.id).id;
  await q('INSERT INTO submission_confirmations (submission_id, student_id) VALUES ($1,$2),($1,$3),($4,$3)', [s1, st[0], st[1], s2]); // a1: leader + member; a2: member only

  // ---- upgrade ----
  await migrate({ log: () => {} });

  const count = async (t) => (await q(`SELECT COUNT(*)::int n FROM ${t}`))[0].n;
  assert.equal(await count('users'), 4);
  assert.equal(await count('groups'), 1); assert.equal(await count('group_members'), 2);
  assert.equal(await count('assignments'), 2); assert.equal(await count('submissions'), 2);
  assert.equal(await count('submission_confirmations'), 3, 'confirmation history is kept');

  const [course] = await q('SELECT * FROM courses');
  assert.equal(await count('courses'), 1); assert.equal(course.professor_id, prof.id); assert.ok(course.join_code);
  assert.equal(await count('course_students'), 3, 'all existing students enrolled');
  assert.equal((await q('SELECT COUNT(*)::int n FROM groups WHERE course_id = $1', [course.id]))[0].n, 1);
  assert.equal((await q('SELECT COUNT(*)::int n FROM assignments WHERE course_id = $1 AND submission_type = $2', [course.id, 'GROUP']))[0].n, 2);
  assert.equal((await q("SELECT target_type FROM assignments WHERE id = $1", [a2.id]))[0].target_type, 'SELECTED', 'SELECTED_GROUPS is migrated to SELECTED');
  assert.equal((await q('SELECT COUNT(*)::int n FROM group_members WHERE course_id = $1', [course.id]))[0].n, 2);

  // legacy leader-confirmed submission becomes acknowledged; the member-only one stays pending (history kept)
  const p1 = (await q('SELECT * FROM submission_progress WHERE submission_id = $1', [s1]))[0];
  assert.equal(p1.computed_status, 'SUBMITTED'); assert.equal(p1.acknowledged_by, st[0]); assert.equal(p1.total_members, 2); assert.equal(p1.confirmed_members, 2);
  assert.equal((await q('SELECT computed_status FROM submission_progress WHERE submission_id = $1', [s2]))[0].computed_status, 'PENDING');

  // new constraints are active
  await assert.rejects(pool.query('INSERT INTO course_students (course_id, student_id) VALUES ($1,$2)', [course.id, st[0]]), /uq_course_student/);
  await assert.rejects(pool.query('INSERT INTO submissions (assignment_id) VALUES ($1)', [a1.id]), /chk_submission_owner/);
  // a member must be enrolled in the course the group belongs to
  const [other] = await q("INSERT INTO users (full_name,email,student_id,password_hash,role) VALUES ('z','z@x.dev','Sz1','h','STUDENT') RETURNING id");
  await assert.rejects(pool.query("INSERT INTO group_members (group_id,course_id,user_id,member_role) VALUES ($1,$2,$3,'MEMBER')", [g.id, course.id, other.id]), /fk_member_enrolled/);

  // running migrations again is a no-op
  await migrate({ log: () => {} });
  assert.equal(await count('courses'), 1);
});
