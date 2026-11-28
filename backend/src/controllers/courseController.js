const { asyncHandler, ok } = require('../utils/helpers');
const svc = require('../services/courseService');

module.exports = {
  list: asyncHandler(async (req, res) => ok(res, await svc.list(req.user))),
  get: asyncHandler(async (req, res) => ok(res, await svc.get(req.user, req.params.id))),
  create: asyncHandler(async (req, res) => { const c = await svc.create(req.user, req.body); ok(res, await svc.get(req.user, c.id), 'Course created', 201); }),
  update: asyncHandler(async (req, res) => { await svc.update(req.user, req.params.id, req.body); ok(res, await svc.get(req.user, req.params.id), 'Course updated'); }),
  remove: asyncHandler(async (req, res) => { await svc.remove(req.user, req.params.id); ok(res, null, 'Course deleted'); }),
  students: asyncHandler(async (req, res) => ok(res, await svc.students(req.user, req.params.id))),
  enroll: asyncHandler(async (req, res) => ok(res, await svc.enroll(req.user, req.params.id, req.body.identifiers), 'Enrolment processed')),
  unenroll: asyncHandler(async (req, res) => { await svc.unenroll(req.user, req.params.id, req.params.studentId); ok(res, null, 'Student removed from course'); }),
  join: asyncHandler(async (req, res) => ok(res, await svc.join(req.user, req.body.code), 'You joined the course', 201)),
};
