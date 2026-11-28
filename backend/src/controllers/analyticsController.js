const { asyncHandler, ok } = require('../utils/helpers');
const svc = require('../services/analyticsService');

module.exports = {
  admin: asyncHandler(async (req, res) => ok(res, await svc.professor(req.user.id))),
  assignments: asyncHandler(async (req, res) => ok(res, await svc.assignments(req.user.id, req.query.course_id))),
  groups: asyncHandler(async (req, res) => ok(res, await svc.groups(req.user.id, req.query.course_id))),
  students: asyncHandler(async (req, res) => ok(res, await svc.students(req.user.id, req.query.course_id))),
  student: asyncHandler(async (req, res) => ok(res, await svc.student(req.user.id))),
};
