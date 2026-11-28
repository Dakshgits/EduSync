/* End-to-end API tests against a real PostgreSQL database (a throw-away "<db>_test" database). */
process.env.NODE_ENV = 'test';
process.env.DB_NAME = `${process.env.POSTGRES_DB || 'edusync'}_test`;

const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const env = require('../src/config/env');
const { ensureTestDatabase, createClient, future, past, mkAssignment } = require('./helpers');

let server; let url; let pool;
const { api, register, login } = createClient(() => url);
const PROF2 = { name: 'Dr Second', email: 'prof2@test.dev', password: 'ProfPass1' };

before(async () => {
  await ensureTestDatabase(env);
  ({ pool } = require('../src/config/db'));
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await require('../src/database/migrate')({ log: () => {} });
  const createAdmin = require('../src/database/createAdmin');
  await createAdmin();
  await createAdmin(PROF2);
  server = require('../src/app')().listen(0);
  url = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await login('prof', env.admin.email, env.admin.password)).status, 200);
  assert.equal((await login('prof2', PROF2.email, PROF2.password)).status, 200);
});
after(async () => { server?.close(); await pool?.end(); });

const mkCourse = async (as, code, title = 'Test Course') => {
  const r = await api('POST', '/courses', { as, body: { code, title, description: 'x' } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.data;
};
const enroll = async (courseId, identifiers, as = 'prof') => {
  const r = await api('POST', `/courses/${courseId}/students`, { as, body: { identifiers } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.data;
};
/** leader creates a group in a course and the others join through invitations */
async function makeGroup(courseId, name, leaderKey, memberKeys) {
  const g = await api('POST', '/groups', { as: leaderKey, body: { course_id: courseId, group_name: name } });
  assert.equal(g.status, 201, JSON.stringify(g.body));
  for (const k of memberKeys) {
    const inv = await api('POST', `/groups/${g.data.id}/invitations`, { as: leaderKey, body: { identifier: `${k}@test.dev` } });
    assert.equal(inv.status, 201, JSON.stringify(inv.body));
    assert.equal((await api('POST', `/invitations/${inv.data.id}/accept`, { as: k })).status, 200);
  }
  return g.data.id;
}

describe('authentication & authorization', () => {
  test('registers a student and ignores a smuggled role', async () => {
    const r = await api('POST', '/auth/register', { body: { full_name: 'Eve Evil', email: 'eve@test.dev', student_id: 'E0001', password: 'Passw0rdX', confirm_password: 'Passw0rdX', role: 'ADMIN' } });
    assert.equal(r.status, 201);
    assert.equal(r.data.user.role, 'STUDENT');
    assert.equal(r.data.user.password_hash, undefined);
    assert.ok(r.setCookie.some((c) => /HttpOnly/i.test(c)), 'cookie must be HttpOnly');
  });
  test('rejects duplicate email and duplicate student id', async () => {
    let r = await api('POST', '/auth/register', { body: { full_name: 'Dup', email: 'EVE@test.dev', student_id: 'E0002', password: 'Passw0rdX', confirm_password: 'Passw0rdX' } });
    assert.equal(r.status, 409); assert.ok(r.body.error.details.email);
    r = await api('POST', '/auth/register', { body: { full_name: 'Dup', email: 'dup@test.dev', student_id: 'e0001', password: 'Passw0rdX', confirm_password: 'Passw0rdX' } });
    assert.equal(r.status, 409); assert.ok(r.body.error.details.student_id);
  });
  test('validates input (weak password, mismatch, bad email)', async () => {
    const r = await api('POST', '/auth/register', { body: { full_name: 'X', email: 'nope', student_id: '!', password: 'short', confirm_password: 'different' } });
    assert.equal(r.status, 422);
    for (const f of ['full_name', 'email', 'student_id', 'password', 'confirm_password']) assert.ok(r.body.error.details[f], f);
  });
  test('login: student ok, professor ok (role returned), wrong password 401, unknown user 401', async () => {
    const s = await login('eve', 'eve@test.dev', 'Passw0rdX');
    assert.equal(s.status, 200); assert.equal(s.data.user.role, 'STUDENT');
    assert.equal((await login('x', env.admin.email, env.admin.password)).data.user.role, 'ADMIN');
    assert.equal((await login('x', 'eve@test.dev', 'wrongpass1')).status, 401);
    assert.equal((await login('x', 'ghost@test.dev', 'Passw0rdX')).status, 401);
  });
  test('protected routes need a valid token', async () => {
    assert.equal((await api('GET', '/auth/me')).status, 401);
    assert.equal((await api('GET', '/courses')).status, 401);
    assert.equal((await api('GET', '/assignments', { headers: { Authorization: 'Bearer garbage' } })).status, 401);
    const me = await api('GET', '/auth/me', { as: 'eve' });
    assert.equal(me.status, 200); assert.equal(me.data.user.email, 'eve@test.dev');
  });
  test('students cannot use professor endpoints; professors cannot use student endpoints', async () => {
    assert.equal((await api('POST', '/courses', { as: 'eve', body: { code: 'ZZ1', title: 'Hack course' } })).status, 403);
    assert.equal((await api('POST', '/assignments', { as: 'eve', body: mkAssignment(1) })).status, 403);
    assert.equal((await api('GET', '/analytics/admin', { as: 'eve' })).status, 403);
    assert.equal((await api('POST', '/groups', { as: 'prof', body: { course_id: 1, group_name: 'Nope' } })).status, 403);
    assert.equal((await api('POST', '/courses/join', { as: 'prof', body: { code: 'ABCDEFGH' } })).status, 403);
  });
  test('logout clears the cookie', async () => {
    const r = await api('POST', '/auth/logout');
    assert.equal(r.status, 200);
    assert.ok(r.setCookie.some((c) => c.startsWith('edusync_token=;')));
  });
});

describe('courses & enrolment', () => {
  let c1; let c2; let other;
  before(async () => { for (let i = 1; i <= 4; i += 1) await register(`cs${i}`, 100 + i); });

  test('professor creates a course; validation and duplicate code are rejected', async () => {
    c1 = await mkCourse('prof', 'cs101', 'Intro to Testing');
    assert.equal(c1.code, 'CS101'); assert.ok(c1.join_code.length >= 6); assert.equal(c1.student_count, 0);
    let r = await api('POST', '/courses', { as: 'prof', body: { code: 'X', title: 'No' } });
    assert.equal(r.status, 422); assert.ok(r.body.error.details.code && r.body.error.details.title);
    r = await api('POST', '/courses', { as: 'prof2', body: { code: 'CS101', title: 'Clash course' } });
    assert.equal(r.status, 422); assert.ok(r.body.error.details.code);
    other = await mkCourse('prof2', 'CS201', 'Other Prof Course');
  });
  test('enrol by email and student ID; unknown and repeated identifiers are reported', async () => {
    const r = await enroll(c1.id, ['cs1@test.dev', 'T0102', 'nobody@test.dev', 'cs1@test.dev']);
    assert.equal(r.enrolled.length, 2); assert.deepEqual(r.not_found, ['nobody@test.dev']);
    const again = await enroll(c1.id, ['cs1@test.dev']);
    assert.equal(again.enrolled.length, 0); assert.equal(again.already_enrolled.length, 1);
    assert.equal((await api('POST', `/courses/${c1.id}/students`, { as: 'prof', body: { identifiers: [] } })).status, 422);
  });
  test('student sees only enrolled courses, with the professor name and progress fields', async () => {
    const mine = await api('GET', '/courses', { as: 'cs1' });
    assert.deepEqual(mine.data.map((c) => c.code), ['CS101']);
    const c = mine.data[0];
    for (const k of ['professor_name', 'total_assignments', 'completed', 'pending', 'progress_percent']) assert.ok(k in c, k);
    assert.deepEqual((await api('GET', '/courses', { as: 'cs3' })).data, []);
  });
  test('unauthorised course access is rejected (student not enrolled, other professor)', async () => {
    assert.equal((await api('GET', `/courses/${c1.id}`, { as: 'cs3' })).status, 404);
    assert.equal((await api('GET', `/courses/${c1.id}`, { as: 'prof2' })).status, 403);
    assert.equal((await api('PUT', `/courses/${c1.id}`, { as: 'prof2', body: { code: 'CS101', title: 'Hijacked title' } })).status, 403);
    assert.equal((await api('DELETE', `/courses/${c1.id}`, { as: 'prof2' })).status, 403);
    assert.equal((await api('GET', `/courses/${c1.id}/students`, { as: 'prof2' })).status, 403);
    assert.equal((await api('POST', `/courses/${c1.id}/students`, { as: 'prof2', body: { identifiers: ['cs3@test.dev'] } })).status, 403);
    assert.equal((await api('GET', `/courses/${c1.id}/students`, { as: 'cs1' })).status, 403);
    assert.equal((await api('GET', `/courses/${c1.id}/students`, { as: 'prof' })).data.length, 2);
    const profId = (await api('GET', '/auth/me', { as: 'prof' })).data.user.id;
    assert.equal((await api('GET', '/courses', { as: 'prof' })).data.every((c) => c.professor_id === profId), true);
  });
  test('student joins with the join code; duplicates and bad codes fail', async () => {
    assert.equal((await api('POST', '/courses/join', { as: 'cs3', body: { code: c1.join_code.toLowerCase() } })).status, 201);
    assert.equal((await api('POST', '/courses/join', { as: 'cs3', body: { code: c1.join_code } })).status, 409);
    assert.equal((await api('POST', '/courses/join', { as: 'cs4', body: { code: 'ZZZZZZZZ' } })).status, 404);
    assert.equal((await api('POST', '/courses/join', { as: 'cs4', body: { code: 'x' } })).status, 422);
  });
  test('course edit and roster', async () => {
    const r = await api('PUT', `/courses/${c1.id}`, { as: 'prof', body: { code: 'CS101', title: 'Intro to Testing II', description: 'new' } });
    assert.equal(r.status, 200); assert.equal(r.data.title, 'Intro to Testing II');
    const roster = (await api('GET', `/courses/${c1.id}/students`, { as: 'prof' })).data;
    assert.equal(roster.length, 3); assert.ok(roster.every((s) => 'assigned' in s && 'completed' in s));
  });
  test('removing a student works only when they have no group or acknowledged work', async () => {
    assert.equal((await api('DELETE', `/courses/${c1.id}/students/999999`, { as: 'prof' })).status, 404);
    const me = (await api('GET', '/auth/me', { as: 'cs3' })).data.user;
    assert.equal((await api('DELETE', `/courses/${c1.id}/students/${me.id}`, { as: 'prof2' })).status, 403);
    assert.equal((await api('DELETE', `/courses/${c1.id}/students/${me.id}`, { as: 'prof' })).status, 200);
    assert.deepEqual((await api('GET', '/courses', { as: 'cs3' })).data, []);
  });
});

describe('groups are per course', () => {
  let ca; let cb;
  before(async () => {
    for (let i = 1; i <= 3; i += 1) await register(`g${i}`, 200 + i);
    ca = await mkCourse('prof', 'GRP1'); cb = await mkCourse('prof', 'GRP2');
    await enroll(ca.id, ['g1@test.dev', 'g2@test.dev', 'g3@test.dev']);
    await enroll(cb.id, ['g1@test.dev']);
  });
  test('a student must be enrolled to create a group; names are unique per course; one group per course', async () => {
    assert.equal((await api('POST', '/groups', { as: 'eve', body: { course_id: ca.id, group_name: 'Outsiders' } })).status, 403);
    const g = await api('POST', '/groups', { as: 'g1', body: { course_id: ca.id, group_name: 'Team One' } });
    assert.equal(g.status, 201); assert.equal(g.data.my_role, 'LEADER'); assert.equal(g.data.course_id, ca.id);
    assert.equal((await api('POST', '/groups', { as: 'g1', body: { course_id: ca.id, group_name: 'Another' } })).status, 409);
    assert.equal((await api('POST', '/groups', { as: 'g2', body: { course_id: ca.id, group_name: 'team one' } })).status, 409);
    assert.equal((await api('POST', '/groups', { as: 'g1', body: { course_id: cb.id, group_name: 'Team One' } })).status, 201, 'same student, different course, same name: allowed');
    assert.equal((await api('POST', '/groups', { as: 'g1', body: { group_name: 'No course' } })).status, 422);
  });
  test('invitations: leader only, invitee must be enrolled in the same course, accept/reject', async () => {
    const mine = (await api('GET', `/groups/me?course_id=${ca.id}`, { as: 'g1' })).data;
    assert.equal((await api('POST', `/groups/${mine.id}/invitations`, { as: 'g1', body: { identifier: 'eve@test.dev' } })).status, 409, 'not enrolled');
    assert.equal((await api('POST', `/groups/${mine.id}/invitations`, { as: 'g1', body: { identifier: 'nobody@x.dev' } })).status, 404);
    const inv = await api('POST', `/groups/${mine.id}/invitations`, { as: 'g1', body: { identifier: 'T0202' } });
    assert.equal(inv.status, 201);
    assert.equal((await api('POST', `/groups/${mine.id}/invitations`, { as: 'g2', body: { identifier: 'g3@test.dev' } })).status, 403, 'a non-member/non-leader cannot invite');
    assert.equal((await api('POST', `/invitations/${inv.data.id}/accept`, { as: 'g3' })).status, 404, 'only the invitee may respond');
    assert.equal((await api('POST', `/invitations/${inv.data.id}/accept`, { as: 'g2' })).status, 200);
    assert.equal((await api('POST', `/invitations/${inv.data.id}/accept`, { as: 'g2' })).status, 409);
    const g = (await api('GET', `/groups/me?course_id=${ca.id}`, { as: 'g2' })).data;
    assert.equal(g.members.length, 2); assert.equal(g.my_role, 'MEMBER');
    assert.equal((await api('GET', `/groups/${mine.id}`, { as: 'g3' })).status, 403);
    assert.equal((await api('GET', `/groups/${mine.id}`, { as: 'prof2' })).status, 403, 'another professor cannot view it');
    assert.equal((await api('GET', `/groups/${mine.id}`, { as: 'prof' })).status, 200);
  });
  test('leaving: members may leave; the leader leaving passes leadership on; unauthorised removal blocked', async () => {
    const g = (await api('GET', `/groups/me?course_id=${ca.id}`, { as: 'g1' })).data;
    const g2 = (await api('GET', '/auth/me', { as: 'g2' })).data.user;
    assert.equal((await api('DELETE', `/groups/${g.id}/members/${(await api('GET', '/auth/me', { as: 'g1' })).data.user.id}`, { as: 'g2' })).status, 403);
    const r = await api('DELETE', `/groups/${g.id}/members/${(await api('GET', '/auth/me', { as: 'g1' })).data.user.id}`, { as: 'g1' }); // leader leaves
    assert.equal(r.status, 200); assert.equal(r.data.dissolved, false);
    const after = (await api('GET', `/groups/me?course_id=${ca.id}`, { as: 'g2' })).data;
    assert.equal(after.my_role, 'LEADER'); assert.equal(after.members.length, 1); assert.equal(after.members[0].id, g2.id);
  });
});

describe('assignments', () => {
  let course; let other; let ids = {};
  before(async () => {
    for (let i = 1; i <= 4; i += 1) await register(`a${i}`, 300 + i);
    course = await mkCourse('prof', 'ASG1'); other = await mkCourse('prof2', 'ASG2');
    await enroll(course.id, ['a1@test.dev', 'a2@test.dev', 'a3@test.dev']);
    await enroll(other.id, ['a4@test.dev'], 'prof2');
    ids.groupA = await makeGroup(course.id, 'A-Team', 'a1', ['a2']);
  });
  const post = (as, body) => api('POST', '/assignments', { as, body });

  test('rejects invalid input: link host, protocol, past/invalid deadline, missing selection, foreign students/groups', async () => {
    const bad = async (extra, field) => { const r = await post('prof', mkAssignment(course.id, extra)); assert.equal(r.status, 422, JSON.stringify(extra)); assert.ok(r.body.error.details[field], field); };
    await bad({ onedrive_link: 'https://evil.example.com/x' }, 'onedrive_link');
    await bad({ onedrive_link: 'http://onedrive.live.com/x' }, 'onedrive_link');
    await bad({ onedrive_link: 'javascript:alert(1)' }, 'onedrive_link');
    await bad({ due_date: past(2) }, 'due_date');
    await bad({ due_date: 'not-a-date' }, 'due_date');
    await bad({ title: 'x' }, 'title');
    await bad({ submission_type: 'TEAM' }, 'submission_type');
    await bad({ target_type: 'SELECTED', student_ids: [] }, 'student_ids');
    await bad({ target_type: 'SELECTED', student_ids: [(await api('GET', '/auth/me', { as: 'a4' })).data.user.id] }, 'student_ids'); // enrolled elsewhere
    await bad({ submission_type: 'GROUP', target_type: 'SELECTED', group_ids: [] }, 'group_ids');
    await bad({ submission_type: 'GROUP', target_type: 'SELECTED', group_ids: [999999] }, 'group_ids');
  });
  test('a professor can only create assignments in their own courses', async () => {
    assert.equal((await post('prof2', mkAssignment(course.id))).status, 403);
    assert.equal((await post('prof', mkAssignment(other.id))).status, 403);
    assert.equal((await post('prof', mkAssignment(999999))).status, 404);
  });
  test('INDIVIDUAL + ALL creates one record per enrolled student; later enrolments receive one too', async () => {
    const r = await post('prof', mkAssignment(course.id, { title: 'Indiv all' }));
    assert.equal(r.status, 201); ids.indAll = r.data.id;
    assert.equal(r.data.total, 3); assert.equal(r.data.submission_type, 'INDIVIDUAL');
    assert.ok(r.data.submissions.every((s) => s.student_id && !s.group_id));
    await register('a5', 305); await enroll(course.id, ['a5@test.dev']);
    assert.equal((await api('GET', `/assignments/${ids.indAll}`, { as: 'prof' })).data.total, 4);
    assert.equal((await api('GET', '/assignments', { as: 'a5' })).data.some((x) => x.id === ids.indAll), true);
  });
  test('INDIVIDUAL + SELECTED only reaches the chosen students', async () => {
    const a1 = (await api('GET', '/auth/me', { as: 'a1' })).data.user.id;
    const r = await post('prof', mkAssignment(course.id, { title: 'Indiv selected', target_type: 'SELECTED', student_ids: [a1] }));
    assert.equal(r.status, 201); ids.indSel = r.data.id; assert.equal(r.data.total, 1);
    const titles = async (k) => (await api('GET', '/assignments', { as: k })).data.map((x) => x.title);
    assert.ok((await titles('a1')).includes('Indiv selected'));
    assert.ok(!(await titles('a2')).includes('Indiv selected'));
    assert.equal((await api('GET', `/assignments/${ids.indSel}`, { as: 'a2' })).status, 404);
  });
  test('GROUP + ALL / SELECTED_GROUPS; a group created later receives "all" group assignments', async () => {
    let r = await post('prof', mkAssignment(course.id, { title: 'Group all', submission_type: 'GROUP' }));
    assert.equal(r.status, 201); ids.grpAll = r.data.id; assert.equal(r.data.total, 1);
    r = await post('prof', mkAssignment(course.id, { title: 'Group selected', submission_type: 'GROUP', target_type: 'SELECTED', group_ids: [ids.groupA] }));
    assert.equal(r.status, 201); ids.grpSel = r.data.id; assert.deepEqual(r.data.group_ids, [ids.groupA]);
    ids.groupB = await makeGroup(course.id, 'B-Team', 'a3', []);
    assert.equal((await api('GET', `/assignments/${ids.grpAll}`, { as: 'prof' })).data.total, 2);
    assert.equal((await api('GET', `/assignments/${ids.grpSel}`, { as: 'prof' })).data.total, 1);
    const b = (await api('GET', '/assignments', { as: 'a3' })).data.map((x) => x.title);
    assert.ok(b.includes('Group all')); assert.ok(!b.includes('Group selected'));
  });
  test('student visibility: only own courses; filter by course; group assignments without a group are visible but not actionable', async () => {
    const a4 = (await api('GET', '/assignments', { as: 'a4' })).data; assert.equal(a4.length, 0);
    assert.equal((await api('GET', `/assignments?course_id=${course.id}`, { as: 'a4' })).status, 404);
    const a2 = (await api('GET', `/assignments?course_id=${course.id}`, { as: 'a2' })).data;
    assert.ok(a2.every((x) => x.course_id === course.id));
    const ng = (await api('GET', '/assignments', { as: 'a5' })).data.find((x) => x.title === 'Group all'); // a5 has no group
    assert.ok(ng); assert.equal(ng.submission_id, null); assert.equal(ng.can_acknowledge, false);
  });
  test('professor ownership on edit / delete / view', async () => {
    const body = mkAssignment(course.id, { title: 'Indiv all (edited)', due_date: future(9) });
    assert.equal((await api('PUT', `/assignments/${ids.indAll}`, { as: 'prof2', body })).status, 403);
    assert.equal((await api('DELETE', `/assignments/${ids.indAll}`, { as: 'prof2' })).status, 403);
    assert.equal((await api('GET', `/assignments/${ids.indAll}`, { as: 'prof2' })).status, 403);
    assert.equal((await api('PUT', `/assignments/${ids.indAll}`, { as: 'a1', body })).status, 403);
    const r = await api('PUT', `/assignments/${ids.indAll}`, { as: 'prof', body });
    assert.equal(r.status, 200); assert.equal(r.data.title, 'Indiv all (edited)');
  });
  test('edit rules: course and type are fixed; deadline must be in the future when changed', async () => {
    let r = await api('PUT', `/assignments/${ids.indAll}`, { as: 'prof', body: mkAssignment(course.id, { submission_type: 'GROUP' }) });
    assert.equal(r.status, 422); assert.ok(r.body.error.details.submission_type);
    r = await api('PUT', `/assignments/${ids.indAll}`, { as: 'prof', body: mkAssignment(other.id) });
    assert.equal(r.status, 422); assert.ok(r.body.error.details.course_id);
    r = await api('PUT', `/assignments/${ids.indAll}`, { as: 'prof', body: mkAssignment(course.id, { due_date: past(1) }) });
    assert.equal(r.status, 422); assert.ok(r.body.error.details.due_date);
  });
  test('retargeting: new recipients are added; removing a recipient who already acknowledged is blocked', async () => {
    const [a1, a2] = [(await api('GET', '/auth/me', { as: 'a1' })).data.user.id, (await api('GET', '/auth/me', { as: 'a2' })).data.user.id];
    const sub = (await api('GET', '/assignments', { as: 'a1' })).data.find((x) => x.id === ids.indSel).submission_id;
    assert.equal((await api('POST', `/submissions/${sub}/confirm`, { as: 'a1' })).status, 201);
    let r = await api('PUT', `/assignments/${ids.indSel}`, { as: 'prof', body: mkAssignment(course.id, { title: 'Indiv selected', target_type: 'SELECTED', student_ids: [a2] }) });
    assert.equal(r.status, 409);
    r = await api('PUT', `/assignments/${ids.indSel}`, { as: 'prof', body: mkAssignment(course.id, { title: 'Indiv selected', target_type: 'SELECTED', student_ids: [a1, a2] }) });
    assert.equal(r.status, 200); assert.equal(r.data.total, 2);
  });
  test('deleting an assignment cascades to its submissions and acknowledgements', async () => {
    const before = (await api('GET', `/assignments/${ids.indSel}`, { as: 'prof' })).data;
    assert.equal(before.acknowledged, 1);
    const r = await api('DELETE', `/assignments/${ids.indSel}`, { as: 'prof' });
    assert.equal(r.status, 200); assert.equal(r.data.acknowledgements, 1);
    assert.equal((await pool.query('SELECT COUNT(*)::int n FROM submissions WHERE assignment_id = $1', [ids.indSel])).rows[0].n, 0);
    assert.equal((await api('GET', `/assignments/${ids.indSel}`, { as: 'prof' })).status, 404);
  });
});

describe('individual workflow: independent acknowledgements and progress', () => {
  let course; let aid; const keys = Array.from({ length: 10 }, (_, i) => `ind${i + 1}`);
  const subOf = async (k) => (await api('GET', '/assignments', { as: k })).data.find((x) => x.id === aid).submission_id;
  before(async () => {
    course = await mkCourse('prof', 'IND1');
    for (const [i, k] of keys.entries()) await register(k, 400 + i);
    await enroll(course.id, keys.map((k) => `${k}@test.dev`));
    aid = (await api('POST', '/assignments', { as: 'prof', body: mkAssignment(course.id, { title: 'Ten students' }) })).data.id;
  });
  test('one student acknowledging never changes anyone else', async () => {
    const r = await api('POST', `/submissions/${await subOf('ind1')}/confirm`, { as: 'ind1' });
    assert.equal(r.status, 201); assert.equal(r.data.status, 'SUBMITTED'); assert.equal(r.data.percent, 100);
    for (const k of keys.slice(1)) assert.equal((await api('GET', '/assignments', { as: k })).data.find((x) => x.id === aid).acknowledged, false, k);
    assert.equal((await api('GET', '/assignments', { as: 'ind1' })).data.find((x) => x.id === aid).acknowledged, true);
  });
  test('duplicates and other students’ records are refused', async () => {
    assert.equal((await api('POST', `/submissions/${await subOf('ind1')}/confirm`, { as: 'ind1' })).status, 409);
    assert.equal((await api('POST', `/submissions/${await subOf('ind2')}/confirm`, { as: 'ind3' })).status, 403, 'cannot acknowledge for someone else');
    assert.equal((await api('GET', `/submissions/${await subOf('ind2')}`, { as: 'ind3' })).status, 403);
    assert.equal((await api('POST', `/submissions/${await subOf('ind2')}/confirm`, { as: 'prof' })).status, 403, 'professors cannot acknowledge');
    assert.equal((await api('POST', '/submissions/999999/confirm', { as: 'ind2' })).status, 404);
  });
  test('concurrent double-clicks produce exactly one acknowledgement', async () => {
    const s = await subOf('ind2');
    const res = await Promise.all([1, 2, 3, 4, 5].map(() => api('POST', `/submissions/${s}/confirm`, { as: 'ind2' })));
    assert.equal(res.filter((r) => r.status === 201).length, 1);
    assert.equal(res.filter((r) => r.status === 409).length, 4);
    assert.equal((await pool.query('SELECT COUNT(*)::int n FROM submission_confirmations WHERE submission_id = $1', [s])).rows[0].n, 1);
  });
  test('7 of 10 acknowledged = 70% (assignment, course, professor overview) and student roll-up', async () => {
    for (const k of ['ind3', 'ind4', 'ind5', 'ind6', 'ind7']) assert.equal((await api('POST', `/submissions/${await subOf(k)}/confirm`, { as: k })).status, 201);
    const a = (await api('GET', `/assignments/${aid}`, { as: 'prof' })).data;
    assert.equal(a.total, 10); assert.equal(a.acknowledged, 7); assert.equal(a.pending, 3); assert.equal(a.progress_percent, 70);
    const c = (await api('GET', `/courses/${course.id}`, { as: 'prof' })).data;
    assert.equal(c.student_count, 10); assert.equal(c.submitted, 7); assert.equal(c.completion_percent, 70);
    const mine = (await api('GET', `/courses/${course.id}`, { as: 'ind1' })).data;
    assert.equal(mine.total_assignments, 1); assert.equal(mine.completed, 1); assert.equal(mine.progress_percent, 100);
    assert.equal((await api('GET', `/courses/${course.id}`, { as: 'ind9' })).data.progress_percent, 0);
    const d = (await api('GET', '/analytics/student', { as: 'ind1' })).data;
    assert.equal(d.totals.completed, 1); assert.equal(d.totals.pending, 0);
    assert.equal((await api('GET', '/analytics/student', { as: 'ind9' })).data.pending_acknowledgements.length, 1);
  });
  test('professor monitoring: submitted / pending lists and filters', async () => {
    const q = async (s) => (await api('GET', `/submissions?assignment_id=${aid}${s ? `&status=${s}` : ''}`, { as: 'prof' })).data;
    assert.equal((await q()).length, 10);
    const done = await q('SUBMITTED'); assert.equal(done.length, 7); assert.ok(done.every((r) => r.acknowledged_at && r.student_name));
    const pend = await q('PENDING'); assert.equal(pend.length, 3);
    assert.equal((await q('OVERDUE')).length, 0, 'not yet overdue');
    assert.equal((await api('GET', `/submissions?assignment_id=${aid}&status=BOGUS`, { as: 'prof' })).status, 422);
    assert.equal((await api('GET', `/submissions?assignment_id=${aid}`, { as: 'prof2' })).data.length, 0, 'another professor sees nothing of it');
    assert.equal((await api('GET', `/submissions?course_id=${course.id}`, { as: 'prof2' })).status, 403);
  });
  test('overdue filter', async () => {
    await pool.query("UPDATE assignments SET due_date = now() - interval '1 day' WHERE id = $1", [aid]);
    const over = (await api('GET', `/submissions?assignment_id=${aid}&status=OVERDUE`, { as: 'prof' })).data;
    assert.equal(over.length, 3); assert.ok(over.every((r) => r.is_overdue));
    const late = (await api('POST', `/submissions/${await subOf('ind8')}/confirm`, { as: 'ind8' }));
    assert.equal(late.status, 201); assert.equal(late.data.late, true, 'late acknowledgements are flagged');
    assert.equal((await api('GET', `/submissions?assignment_id=${aid}&status=OVERDUE`, { as: 'prof' })).data.length, 2);
  });
});

describe('group workflow: leader-only acknowledgement', () => {
  let course; let gid; let aid; let leaderSub; let ids = {};
  before(async () => {
    course = await mkCourse('prof', 'GRPW');
    for (const [i, k] of ['gl', 'gm1', 'gm2', 'gx', 'gl2', 'gm3'].entries()) await register(k, 500 + i);
    await enroll(course.id, ['gl', 'gm1', 'gm2', 'gx', 'gl2', 'gm3'].map((k) => `${k}@test.dev`));
    gid = await makeGroup(course.id, 'Group One', 'gl', ['gm1', 'gm2']);
    ids.g2 = await makeGroup(course.id, 'Group Two', 'gl2', ['gm3']);
    aid = (await api('POST', '/assignments', { as: 'prof', body: mkAssignment(course.id, { title: 'Group project', submission_type: 'GROUP' }) })).data.id;
    leaderSub = (await api('GET', '/assignments', { as: 'gl' })).data.find((x) => x.id === aid).submission_id;
  });
  test('members see the group record and who may acknowledge it', async () => {
    const lead = (await api('GET', '/assignments', { as: 'gl' })).data.find((x) => x.id === aid);
    const member = (await api('GET', '/assignments', { as: 'gm1' })).data.find((x) => x.id === aid);
    assert.equal(lead.submission_id, member.submission_id, 'one record per group');
    assert.equal(lead.can_acknowledge, true); assert.equal(member.can_acknowledge, false);
    assert.equal(member.group_role, 'MEMBER'); assert.equal(member.group_size, 3);
  });
  test('a regular member cannot acknowledge (server-side); neither can outsiders, other groups or professors', async () => {
    for (const [who, expected] of [['gm1', 403], ['gm2', 403], ['gx', 403], ['gl2', 403], ['gm3', 403], ['prof', 403]]) {
      const r = await api('POST', `/submissions/${leaderSub}/confirm`, { as: who });
      assert.equal(r.status, expected, who);
    }
    assert.match((await api('POST', `/submissions/${leaderSub}/confirm`, { as: 'gm1' })).body.error.message, /leader/i);
    assert.equal((await pool.query('SELECT acknowledged_at FROM submissions WHERE id = $1', [leaderSub])).rows[0].acknowledged_at, null);
    assert.equal((await api('GET', `/submissions/${leaderSub}`, { as: 'gx' })).status, 403);
  });
  test('the leader acknowledges once; every member then sees it; duplicates are blocked', async () => {
    const r = await api('POST', `/submissions/${leaderSub}/confirm`, { as: 'gl' });
    assert.equal(r.status, 201); assert.equal(r.data.status, 'SUBMITTED'); assert.equal(r.data.percent, 100);
    assert.equal(r.data.total_members, 3); assert.equal(r.data.confirmed_members, 3, 'all 3 members represented by one acknowledgement');
    for (const k of ['gl', 'gm1', 'gm2']) {
      const a = (await api('GET', '/assignments', { as: k })).data.find((x) => x.id === aid);
      assert.equal(a.acknowledged, true, k); assert.equal(a.acknowledged_by_name, 'Test gl');
      assert.equal((await api('GET', `/submissions/${leaderSub}`, { as: k })).data.status, 'SUBMITTED');
    }
    const other = (await api('GET', '/assignments', { as: 'gm3' })).data.find((x) => x.id === aid);
    assert.equal(other.acknowledged, false, 'the other group is unaffected');
    assert.equal((await api('POST', `/submissions/${leaderSub}/confirm`, { as: 'gl' })).status, 409);
    assert.equal((await pool.query('SELECT COUNT(*)::int n FROM submission_confirmations WHERE submission_id = $1', [leaderSub])).rows[0].n, 1);
  });
  test('progress counts groups once: 1 of 2 groups = 50%, members are not double-counted', async () => {
    const a = (await api('GET', `/assignments/${aid}`, { as: 'prof' })).data;
    assert.equal(a.total, 2); assert.equal(a.acknowledged, 1); assert.equal(a.progress_percent, 50);
    const c = (await api('GET', `/courses/${course.id}`, { as: 'prof' })).data;
    assert.equal(c.total_submissions, 2, 'records, not students'); assert.equal(c.submitted, 1);
    const rows = (await api('GET', `/submissions?assignment_id=${aid}&status=SUBMITTED`, { as: 'prof' })).data;
    assert.equal(rows.length, 1); assert.equal(rows[0].group_name, 'Group One'); assert.equal(rows[0].leader_name, 'Test gl'); assert.equal(rows[0].total_members, 3);
    const detail = (await api('GET', `/submissions/${leaderSub}`, { as: 'prof' })).data;
    assert.equal(detail.members.length, 3); assert.equal(detail.members.filter((m) => m.acknowledged_for_group).length, 1);
    const roster = (await api('GET', `/courses/${course.id}/students`, { as: 'prof' })).data;
    assert.equal(roster.find((s) => s.full_name === 'Test gm2').completed, 1);
    assert.equal(roster.find((s) => s.full_name === 'Test gx').assigned, 0, 'a student without a group has no group record');
  });
  test('after a leadership change only the NEW leader can acknowledge; a new member inherits the acknowledgement', async () => {
    const leaderId = (await api('GET', '/auth/me', { as: 'gl2' })).data.user.id;
    const sub2 = (await api('GET', '/assignments', { as: 'gl2' })).data.find((x) => x.id === aid).submission_id;
    assert.equal((await api('DELETE', `/groups/${ids.g2}/members/${leaderId}`, { as: 'gl2' })).status, 200); // gl2 leaves; gm3 becomes leader
    assert.equal((await api('POST', `/submissions/${sub2}/confirm`, { as: 'gl2' })).status, 403, 'former leader');
    assert.equal((await api('POST', `/submissions/${sub2}/confirm`, { as: 'gm3' })).status, 201, 'new leader');
    const inv = await api('POST', `/groups/${gid}/invitations`, { as: 'gl', body: { identifier: 'gx@test.dev' } });
    await api('POST', `/invitations/${inv.data.id}/accept`, { as: 'gx' });
    const joined = (await api('GET', '/assignments', { as: 'gx' })).data.find((x) => x.id === aid);
    assert.equal(joined.acknowledged, true); assert.equal(joined.group_size, 4);
  });
  test('concurrent leader double-click: one acknowledgement', async () => {
    const aid2 = (await api('POST', '/assignments', { as: 'prof', body: mkAssignment(course.id, { title: 'Group two', submission_type: 'GROUP' }) })).data.id;
    const s = (await api('GET', '/assignments', { as: 'gl' })).data.find((x) => x.id === aid2).submission_id;
    const res = await Promise.all([1, 2, 3, 4].map(() => api('POST', `/submissions/${s}/confirm`, { as: 'gl' })));
    assert.equal(res.filter((r) => r.status === 201).length, 1);
  });
  test('a group with an acknowledged submission cannot be dissolved by its last member', async () => {
    const lone = (await api('GET', '/auth/me', { as: 'gm3' })).data.user.id;
    const r = await api('DELETE', `/groups/${ids.g2}/members/${lone}`, { as: 'gm3' });
    assert.equal(r.status, 409);
  });
});

describe('professor scoping & analytics', () => {
  test('a professor only ever sees their own courses, students, groups and numbers', async () => {
    const own = (await api('GET', '/courses', { as: 'prof2' })).data;
    assert.ok(own.every((c) => ['CS201', 'ASG2'].includes(c.code)), JSON.stringify(own.map((c) => c.code)));
    assert.equal((await api('GET', '/analytics/students', { as: 'prof2' })).data.every((s) => ['CS201', 'ASG2'].includes(s.course_code)), true);
    assert.equal((await api('GET', '/groups', { as: 'prof2' })).data.length, 0);
    assert.equal((await api('GET', '/analytics/assignments', { as: 'prof2' })).data.length, 0);
    const o = (await api('GET', '/analytics/admin', { as: 'prof2' })).data;
    assert.equal(o.totals.assignments, 0); assert.equal(o.submissions.total, 0); assert.equal(o.submissions.completion_percent, 0);
  });
  test('professor overview equals independent SQL', async () => {
    const o = (await api('GET', '/analytics/admin', { as: 'prof' })).data;
    const profId = (await api('GET', '/auth/me', { as: 'prof' })).data.user.id;
    const sql = (await pool.query(
      `SELECT COUNT(*)::int total, COUNT(*) FILTER (WHERE s.acknowledged_at IS NOT NULL)::int submitted
       FROM submissions s JOIN assignments a ON a.id = s.assignment_id JOIN courses c ON c.id = a.course_id WHERE c.professor_id = $1`, [profId])).rows[0];
    assert.equal(o.submissions.total, sql.total); assert.equal(o.submissions.submitted, sql.submitted);
    assert.equal(o.submissions.submitted + o.submissions.pending, o.submissions.total);
    assert.equal(o.submissions.completion_percent, Math.round((100 * sql.submitted) / sql.total));
    assert.equal(o.totals.courses, o.courses.length);
    const stu = (await pool.query('SELECT COUNT(DISTINCT cs.student_id)::int n FROM course_students cs JOIN courses c ON c.id = cs.course_id WHERE c.professor_id = $1', [profId])).rows[0].n;
    assert.equal(o.totals.students, stu);
    assert.ok(o.courses.every((c) => c.total_submissions === c.submitted + c.pending));
    const per = (await api('GET', '/analytics/assignments', { as: 'prof' })).data;
    assert.equal(per.reduce((n, a) => n + a.total, 0), sql.total);
    assert.ok(per.every((a) => a.total === a.acknowledged + a.pending));
  });
  test('deleting a course removes its data and is owner-only', async () => {
    const c = await mkCourse('prof', 'DEL1');
    await enroll(c.id, ['eve@test.dev']);
    await api('POST', '/assignments', { as: 'prof', body: mkAssignment(c.id, { title: 'Doomed' }) });
    assert.equal((await api('DELETE', `/courses/${c.id}`, { as: 'prof2' })).status, 403);
    assert.equal((await api('DELETE', `/courses/${c.id}`, { as: 'prof' })).status, 200);
    assert.equal((await pool.query('SELECT COUNT(*)::int n FROM assignments WHERE course_id = $1', [c.id])).rows[0].n, 0);
  });
});
