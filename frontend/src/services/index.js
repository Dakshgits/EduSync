import api from './api';

const data = (p) => p.then((r) => {
  const response = r.data;
  const payload = response && typeof response === 'object' && Object.prototype.hasOwnProperty.call(response, 'data')
    ? response.data
    : response;

  if (payload === undefined || payload === null) {
    throw new Error('The server returned an empty response. Please try again.');
  }

  return payload;
});

export const authApi = {
  me: () => data(api.get('/auth/me')),
  login: (b) => data(api.post('/auth/login', b)),
  register: (b) => data(api.post('/auth/register', b)),
  logout: () => data(api.post('/auth/logout')),
  updateProfile: (b) => data(api.patch('/auth/profile', b)),
  changePassword: (b) => data(api.post('/auth/change-password', b)),
};
export const courseApi = {
  list: () => data(api.get('/courses')),
  get: (id) => data(api.get(`/courses/${id}`)),
  create: (b) => data(api.post('/courses', b)),
  update: (id, b) => data(api.put(`/courses/${id}`, b)),
  remove: (id) => data(api.delete(`/courses/${id}`)),
  students: (id) => data(api.get(`/courses/${id}/students`)),
  enroll: (id, identifiers) => data(api.post(`/courses/${id}/students`, { identifiers })),
  unenroll: (id, studentId) => data(api.delete(`/courses/${id}/students/${studentId}`)),
  join: (code) => data(api.post('/courses/join', { code })),
};
export const groupApi = {
  mine: (courseId) => data(api.get('/groups/me', { params: { course_id: courseId } })),
  list: (courseId) => data(api.get('/groups', { params: courseId ? { course_id: courseId } : {} })),
  get: (id) => data(api.get(`/groups/${id}`)),
  create: (course_id, group_name) => data(api.post('/groups', { course_id, group_name })),
  invite: (id, identifier) => data(api.post(`/groups/${id}/invitations`, { identifier })),
  cancelInvite: (id, invId) => data(api.delete(`/groups/${id}/invitations/${invId}`)),
  removeMember: (id, userId) => data(api.delete(`/groups/${id}/members/${userId}`)),
};
export const invitationApi = {
  list: () => data(api.get('/invitations')),
  accept: (id) => data(api.post(`/invitations/${id}/accept`)),
  reject: (id) => data(api.post(`/invitations/${id}/reject`)),
};
export const assignmentApi = {
  list: (courseId) => data(api.get('/assignments', { params: courseId ? { course_id: courseId } : {} })),
  get: (id) => data(api.get(`/assignments/${id}`)),
  create: (b) => data(api.post('/assignments', b)),
  update: (id, b) => data(api.put(`/assignments/${id}`, b)),
  remove: (id) => data(api.delete(`/assignments/${id}`)),
};
export const submissionApi = {
  list: (params) => data(api.get('/submissions', { params })),
  get: (id) => data(api.get(`/submissions/${id}`)),
  confirm: (id) => data(api.post(`/submissions/${id}/confirm`)), // acknowledge
};
export const analyticsApi = {
  admin: () => data(api.get('/analytics/admin')), // professor overview
  assignments: (courseId) => data(api.get('/analytics/assignments', { params: courseId ? { course_id: courseId } : {} })),
  groups: (courseId) => data(api.get('/analytics/groups', { params: courseId ? { course_id: courseId } : {} })),
  students: (courseId) => data(api.get('/analytics/students', { params: courseId ? { course_id: courseId } : {} })),
  student: () => data(api.get('/analytics/student')),
};
