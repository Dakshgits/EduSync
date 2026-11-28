/* Shared helpers for the API tests (real HTTP calls against the Express app + a real PostgreSQL test database). */
const assert = require('node:assert/strict');
const { Client } = require('pg');

async function ensureTestDatabase(env) {
  const admin = new Client({ host: env.db.host, port: env.db.port, user: env.db.user, password: env.db.password, database: 'postgres' });
  await admin.connect();
  const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [env.db.database]);
  if (!exists.rowCount) await admin.query(`CREATE DATABASE "${env.db.database}"`);
  await admin.end();
}

function createClient(getUrl) {
  const jar = {};
  async function api(method, path, { body, as, headers = {} } = {}) {
    const h = { 'Content-Type': 'application/json', ...headers };
    if (as && jar[as]) h.Cookie = jar[as];
    const res = await fetch(`${getUrl()}/api${path}`, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
    const set = res.headers.getSetCookie?.() || [];
    const json = await res.json().catch(() => ({}));
    return { status: res.status, body: json, data: json.data, setCookie: set };
  }
  const keep = (key, r) => { jar[key] = r.setCookie.map((c) => c.split(';')[0]).join('; '); };
  async function register(key, n, name = `Test ${key}`) {
    const r = await api('POST', '/auth/register', { body: { full_name: name, email: `${key}@test.dev`, student_id: `T${String(n).padStart(4, '0')}`, password: 'Passw0rdX', confirm_password: 'Passw0rdX' } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    keep(key, r);
    return r.data.user;
  }
  async function login(key, email, password) {
    const r = await api('POST', '/auth/login', { body: { email, password } });
    if (r.status === 200) keep(key, r);
    return r;
  }
  return { api, register, login, jar };
}

const future = (d) => new Date(Date.now() + d * 864e5).toISOString();
const past = (d) => new Date(Date.now() - d * 864e5).toISOString();
const link = 'https://onedrive.live.com/?id=TEST';
const mkAssignment = (course_id, extra = {}) => ({ course_id, title: 'Test assignment', description: 'd', due_date: future(7), onedrive_link: link, submission_type: 'INDIVIDUAL', target_type: 'ALL', ...extra });

module.exports = { ensureTestDatabase, createClient, future, past, link, mkAssignment };
