/**
 * UI integration tests: the real React app rendered in jsdom, talking to a REAL running backend + PostgreSQL
 * (seeded demo data). Start the backend first:  cd backend && npm run seed && npm start
 * These tests change data (acknowledge, enrol, create): run `npm run seed` again before re-running them.
 */
import { describe, expect, test, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AxiosError } from 'axios';
import api from '../services/api';
import App from '../App';
import { ToastProvider } from '../context/ToastContext';
import { AuthProvider } from '../context/AuthContext';

const BACKEND = process.env.TEST_BACKEND || 'http://localhost:5000';
let cookie = '';

// Axios adapter that forwards every request to the live backend and keeps the httpOnly cookie in a jar
api.defaults.adapter = async (config) => {
  const url = new URL(`${BACKEND}${config.baseURL}${config.url}`);
  Object.entries(config.params || {}).forEach(([k, v]) => url.searchParams.set(k, v));
  const res = await fetch(url, { method: config.method.toUpperCase(), headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: config.data });
  const set = res.headers.getSetCookie();
  if (set.length) { const c = set.map((s) => s.split(';')[0]).join('; '); cookie = c.endsWith('=') || /=;?$/.test(c) ? '' : c; }
  const text = await res.text();
  const response = { data: text ? JSON.parse(text) : null, status: res.status, statusText: res.statusText, headers: {}, config, request: {} };
  if (res.status >= 200 && res.status < 300) return response;
  throw new AxiosError(`HTTP ${res.status}`, 'ERR_BAD_REQUEST', config, {}, response);
};

const mount = (path) => render(
  <MemoryRouter initialEntries={[path]}><ToastProvider><AuthProvider><App /></AuthProvider></ToastProvider></MemoryRouter>
);
const PW = 'Student@12345';
const stu = (n) => `${n}@student.edusync.demo`;
async function signIn(email, password) {
  const user = userEvent.setup();
  mount('/login');
  await user.type(await screen.findByLabelText('Email'), email);
  await user.type(screen.getByLabelText('Password'), password);
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  return user;
}
const nav = () => within(screen.getByRole('navigation', { name: 'Main' }));
const heading = (name) => screen.findByRole('heading', { name });
beforeEach(() => { cookie = ''; });

describe('authentication pages', () => {
  test('login validation, wrong password, show/hide password', async () => {
    const user = userEvent.setup();
    mount('/login');
    await user.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Email'), stu('aarav.sharma'));
    await user.type(screen.getByLabelText('Password'), 'WrongPass1');
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Incorrect email or password')).toBeInTheDocument();
  });
  test('registration validation and live password checklist', async () => {
    const user = userEvent.setup();
    mount('/register');
    await user.click(await screen.findByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('Enter your full name')).toBeInTheDocument();
    expect(screen.getByText('Use 3–30 letters, numbers, - or _')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Password'), 'abc12345');
    await user.type(screen.getByLabelText('Confirm password'), 'abc12346');
    const list = screen.getByRole('list', { name: 'Password requirements' });
    expect(within(list).getByText(/8 or more characters/).textContent).toContain('(met)');
    expect(within(list).getByText(/Both passwords match/).textContent).toContain('(not met)');
    expect(screen.queryByLabelText(/role/i)).not.toBeInTheDocument(); // nothing lets a student choose to be a professor
  });
  test('protected routes redirect to login; unknown routes show 404', async () => {
    mount('/assignments');
    expect(await heading('Sign in')).toBeInTheDocument();
  });
  test('404 page', async () => { mount('/nope'); expect(await screen.findByText('Page not found')).toBeInTheDocument(); });
  test('role-based redirection: professor lands on the professor dashboard, student on the student dashboard', async () => {
    await signIn('admin@edusync.demo', 'Admin@12345');
    expect(await screen.findByText('Courses taught')).toBeInTheDocument();
  });
});

describe('student: courses, assignments and acknowledgement', () => {
  test('dashboard shows backend data; a course card opens its assignment page', async () => {
    const user = await signIn(stu('aarav.sharma'), PW);
    expect(await heading('Welcome back, Aarav')).toBeInTheDocument();
    expect(screen.getByText('Courses')).toBeInTheDocument();
    const card = await screen.findByRole('link', { name: /Open CS301/ });
    expect(within(card).getByText('Prof. Admin')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Open CS410/ })).not.toBeInTheDocument(); // not enrolled
    await user.click(card);
    expect(await heading('Database Systems')).toBeInTheDocument();
    expect(await screen.findByText('SQL Query Practice')).toBeInTheDocument();
    expect(screen.getByText('Database Design Case Study')).toBeInTheDocument();
    expect(screen.queryByText('Algorithms Problem Set')).not.toBeInTheDocument(); // other course
    expect(screen.getByText(/Your group in CS301/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Submitted' })); // status filter: Aarav has acknowledged all three
    expect(screen.getByText('Normalization Worksheet')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Pending' }));
    expect(await screen.findByText('No assignments match')).toBeInTheDocument();
  });

  test('individual assignment: cancel, then two-step confirmation; only my own status changes', async () => {
    // Ananya has not acknowledged "SQL Query Practice" (7 of 10 have)
    const user = await signIn(stu('ananya.iyer'), PW);
    await heading('Welcome back, Ananya');
    await user.click(await screen.findByRole('link', { name: /Open CS301/ }));
    await user.click(await screen.findByRole('link', { name: 'SQL Query Practice' }));
    expect(await screen.findByText('Individual', { selector: 'span' })).toBeInTheDocument();
    expect(await screen.findByText(/7 of 10 students/)).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /Open OneDrive link/ });
    expect(link).toHaveAttribute('target', '_blank'); expect(link.getAttribute('rel')).toContain('noopener');
    await user.click(screen.getByRole('button', { name: 'Yes, I have submitted' }));
    expect(await screen.findByText('Have you successfully uploaded your assignment to the provided OneDrive link?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText(/Have you successfully uploaded/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Yes, I have submitted' }));
    await user.click(await screen.findByRole('button', { name: 'Confirm Submission' }));
    expect(await screen.findByText('You have acknowledged this submission')).toBeInTheDocument();
    expect(await screen.findByText(/8 of 10 students/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Yes, I have submitted' })).not.toBeInTheDocument();
  });

  test('group assignment: a regular member cannot acknowledge (button disabled, leader named)', async () => {
    const user = await signIn(stu('ishita.rao'), PW); // member of Beta Builders; leader is Vihaan Gupta
    await heading('Welcome back, Ishita');
    await user.click(await screen.findByRole('link', { name: /Open CS301/ }));
    await user.click(await screen.findByRole('link', { name: 'Database Design Case Study' }));
    expect(await screen.findByText(/Waiting for your group leader/)).toBeInTheDocument();
    const btn = screen.getByRole('button', { name: 'Yes, I have submitted' });
    expect(btn).toBeDisabled();
    expect(screen.getByText(/Only your group leader \(Vihaan Gupta\) can acknowledge/)).toBeInTheDocument();
  });

  test('group assignment: the leader acknowledges once for every member', async () => {
    const user = await signIn(stu('vihaan.gupta'), PW); // leader of Beta Builders (3 members)
    await heading('Welcome back, Vihaan');
    await user.click(await screen.findByRole('link', { name: /Open CS301/ }));
    await user.click(await screen.findByRole('link', { name: 'Database Design Case Study' }));
    await user.click(await screen.findByRole('button', { name: 'Yes, I have submitted' }));
    expect(await screen.findByText(/acknowledging for all 3 members of Beta Builders/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirm Submission' }));
    expect(await screen.findByText('Acknowledged for all 3 members')).toBeInTheDocument();
    expect(screen.getAllByText('Counted')).toHaveLength(3);
    // ...and a member now sees it as done
    cookie = '';
    document.body.innerHTML = '';
    const u2 = await signIn(stu('ishita.rao'), PW);
    await heading('Welcome back, Ishita');
    await u2.click(await screen.findByRole('link', { name: /Open CS301/ }));
    await u2.click(await screen.findByRole('link', { name: 'Database Design Case Study' }));
    expect(await screen.findByText('Acknowledged for all 3 members')).toBeInTheDocument();
  });

  test('student with no course group sees the prompt; can join a course with a code', async () => {
    const user = await signIn(stu('neha.joshi'), PW); // enrolled only in CS410, no group
    await heading('Welcome back, Neha');
    await user.click(nav().getByText('Invitations'));
    expect(await screen.findByText(/Delta Team/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Accept/ })).toBeInTheDocument();
    await user.click(nav().getByText('Courses'));
    await user.click(await screen.findByRole('button', { name: /Join a course/ }));
    await user.type(await screen.findByLabelText('Join code'), 'WRONGCODE');
    await user.click(screen.getByRole('button', { name: 'Join course' }));
    expect(await screen.findByText('No course matches that join code')).toBeInTheDocument();
    await user.clear(screen.getByLabelText('Join code'));
    await user.type(screen.getByLabelText('Join code'), 'DEMO3010');
    await user.click(screen.getByRole('button', { name: 'Join course' }));
    expect(await screen.findByRole('link', { name: /Open CS301/ })).toBeInTheDocument();
  });

  test('students cannot open professor pages', async () => {
    await signIn(stu('aarav.sharma'), PW);
    await heading('Welcome back, Aarav');
    document.body.innerHTML = '';
    mount('/admin/analytics');
    expect(await screen.findByText('You don’t have access to this page')).toBeInTheDocument();
  });
});

describe('professor: courses, monitoring and ownership', () => {
  test('dashboard shows only own courses and totals; course card opens the course page with students, assignments, groups', async () => {
    const user = await signIn('admin@edusync.demo', 'Admin@12345');
    expect(await screen.findByText('Courses taught')).toBeInTheDocument();
    expect(await screen.findByText('Enrolled students')).toBeInTheDocument();
    expect(screen.getByText('Course-wise analytics')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Open CS410/ })).not.toBeInTheDocument(); // belongs to Dr. Menon
    await user.click(await screen.findByRole('link', { name: /Open CS301/ }));
    expect(await heading('Database Systems')).toBeInTheDocument();
    expect(screen.getByText('Student join code')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /Students/ }));
    expect(await screen.findByText('Ananya Iyer')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /Assignments/ }));
    expect(await screen.findByText('Normalization Worksheet')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /Groups/ }));
    expect(await screen.findByText('Alpha Squad')).toBeInTheDocument();
  });

  test('assignment monitoring: totals, individual rows and status filters agree with each other', async () => {
    const user = await signIn('admin@edusync.demo', 'Admin@12345');
    await screen.findByText('Courses taught');
    await user.click(nav().getByText('Assignments'));
    await user.click(await screen.findByRole('link', { name: 'Monitor Normalization Worksheet' }));
    // seeded: 8 of 10 students (10 -> 11 when an earlier test enrols one more student, so read the numbers from the page)
    await waitFor(() => expect(document.body.textContent).toMatch(/\d+\/\d+ students acknowledged/));
    const [, done, total] = document.body.textContent.match(/(\d+)\/(\d+) students acknowledged/).map(Number);
    expect(done).toBe(8); expect(total).toBeGreaterThanOrEqual(10);
    const rows = () => screen.queryAllByRole('button', { name: /Inspect/ }).length;
    await waitFor(() => expect(rows()).toBe(total));
    await user.click(screen.getByRole('button', { name: 'Pending' }));
    await waitFor(() => expect(rows()).toBe(total - done));
    await user.click(screen.getByRole('button', { name: 'Submitted' }));
    await waitFor(() => expect(rows()).toBe(done));
    await user.click(screen.getByRole('button', { name: 'Overdue' }));   // deadline passed, so every pending record is overdue
    await waitFor(() => expect(rows()).toBe(total - done));
  });

  test('group assignment monitoring shows groups and the leader who acknowledged', async () => {
    const user = await signIn('admin@edusync.demo', 'Admin@12345');
    await screen.findByText('Courses taught');
    await user.click(nav().getByText('Submissions'));
    await user.selectOptions(await screen.findByLabelText('Filter by assignment'), (await screen.findByRole('option', { name: 'Database Design Case Study' })));
    await waitFor(() => expect(screen.getAllByRole('button', { name: /Inspect/ })).toHaveLength(3));
    await user.click(screen.getByRole('button', { name: /Inspect Alpha Squad/ }));
    expect(await screen.findByText('Submission record')).toBeInTheDocument();
    expect(await screen.findByText(/Acknowledged by Aarav Sharma/)).toBeInTheDocument();
    expect(await screen.findByLabelText('Group members')).toBeInTheDocument();
  });

  test('another professor cannot open this course (server-side 403 shown to the user)', async () => {
    await signIn('prof.menon@edusync.demo', 'Admin@12345');
    expect(await screen.findByText('Courses taught')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: /Open CS410/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Open CS301/ })).not.toBeInTheDocument();
    document.body.innerHTML = '';
    mount('/admin/courses/1');
    expect(await screen.findByText('You can only view your own courses')).toBeInTheDocument();
  });

  test('create a course, enrol a student, and create a group assignment for selected groups', async () => {
    const user = await signIn('admin@edusync.demo', 'Admin@12345');
    await screen.findByText('Courses taught');
    await user.click(nav().getByText('Courses'));
    await user.click(await screen.findByRole('button', { name: /New course/ }));
    await user.click(await screen.findByRole('button', { name: 'Create course' }));
    expect(await screen.findByText('Use 2–20 letters, numbers, space, - or _')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Code'), 'UI100');
    await user.type(screen.getByLabelText('Title'), 'UI Test Course');
    await user.click(screen.getByRole('button', { name: 'Create course' }));
    await user.click(await screen.findByRole('link', { name: /Open UI100/ }));
    await user.click(await screen.findByRole('tab', { name: /Students/ }));
    await user.type(await screen.findByLabelText('Enrol students'), 'S2024013, nobody@nowhere.dev');
    await user.click(screen.getByRole('button', { name: 'Enrol' }));
    expect(await screen.findByText('Neha Joshi')).toBeInTheDocument();
    expect(await screen.findByText(/No student found for: nobody@nowhere.dev/)).toBeInTheDocument();

    document.body.innerHTML = '';
    mount('/admin/assignments/new?course=2'); // CS305 has groups Web Wizards and Pixel Pioneers
    await user.click(await screen.findByRole('button', { name: 'Create assignment' }));
    expect(await screen.findByText('Title must be at least 3 characters')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Title'), 'UI Group Task');
    await user.type(screen.getByLabelText('Deadline'), '2031-01-15T10:00');
    await user.type(screen.getByLabelText('OneDrive submission link'), 'https://onedrive.live.com/?id=UITEST');
    await user.click(screen.getByLabelText(/^Group/));
    await user.click(screen.getByLabelText(/Selected groups/));
    await user.click(await screen.findByRole('button', { name: 'Create assignment' }));
    expect(await screen.findByText('Select at least one group')).toBeInTheDocument();
    await user.click(await screen.findByLabelText('Pixel Pioneers', { exact: false }));
    await user.click(screen.getByRole('button', { name: 'Create assignment' }));
    expect(await heading('UI Group Task')).toBeInTheDocument();
    expect(await screen.findByText('0/1')).toBeInTheDocument(); // one group targeted, none acknowledged
  });
});

describe('registration and group creation (UI)', () => {
  test('a new student registers, joins a course, creates a group, invites a classmate, then dissolves it', async () => {
    const user = userEvent.setup();
    const n = Date.now();
    mount('/register');
    await user.type(await screen.findByLabelText('Full name'), 'UI Tester');
    await user.type(screen.getByLabelText('Email'), `ui${n}@test.dev`);
    await user.type(screen.getByLabelText('Student ID'), `UI${n}`.slice(0, 20));
    await user.type(screen.getByLabelText('Password'), 'Passw0rdX');
    await user.type(screen.getByLabelText('Confirm password'), 'Passw0rdX');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await heading('Welcome back, UI')).toBeInTheDocument();
    expect(await screen.findByText('You’re not enrolled in any course yet')).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: /Join a course/ })[0]);
    await user.type(await screen.findByLabelText('Join code'), 'DEMO4102'); // CS410
    await user.click(screen.getByRole('button', { name: 'Join course' }));
    await user.click(await screen.findByRole('link', { name: /Open CS410/ }));
    await user.click(await screen.findByRole('link', { name: 'Create a group' }));
    await user.type(await screen.findByLabelText('Group name'), `UI Group ${n}`);
    await user.click(screen.getByRole('button', { name: 'Create group' }));
    expect(await heading(`UI Group ${n}`)).toBeInTheDocument();

    await user.type(screen.getByLabelText('Email or student ID'), 'aarav.sharma@student.edusync.demo'); // not enrolled in CS410
    await user.click(screen.getByRole('button', { name: 'Send invitation' }));
    expect(await screen.findByText(/is not enrolled in CS410/)).toBeInTheDocument();
    await user.clear(screen.getByLabelText('Email or student ID'));
    await user.type(screen.getByLabelText('Email or student ID'), 'S2024012'); // Priya, enrolled in CS410, already in a group
    await user.click(screen.getByRole('button', { name: 'Send invitation' }));
    expect(await screen.findByText(/already belongs to a group/)).toBeInTheDocument();
    await user.clear(screen.getByLabelText('Email or student ID'));
    await user.type(screen.getByLabelText('Email or student ID'), 'S2024008'); // Meera: enrolled in CS410, no group
    await user.click(screen.getByRole('button', { name: 'Send invitation' }));
    expect(await screen.findByText('Meera Nair')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Dissolve group|Leave group/ }));
    await user.click(await screen.findByRole('button', { name: 'Dissolve' }));
    expect(await screen.findByText('You’re not in a group for this course')).toBeInTheDocument();
  });
});
