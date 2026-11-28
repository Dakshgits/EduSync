/** Reusable authorization checks. The server never trusts ids sent by the browser: every id is re-checked here. */
const ApiError = require('../utils/ApiError');
const courseModel = require('../models/courseModel');

/** Professor must own the course. */
async function ownedCourse(user, courseId, db) {
  const course = await courseModel.findRaw(courseId, db);
  if (!course) throw ApiError.notFound('Course not found');
  if (user.role !== 'ADMIN' || course.professor_id !== user.id) throw ApiError.forbidden('You can only manage your own courses');
  return course;
}

/** Student must be enrolled; professor must own the course. */
async function visibleCourse(user, courseId, db) {
  const course = await courseModel.findRaw(courseId, db);
  if (!course) throw ApiError.notFound('Course not found');
  if (user.role === 'ADMIN') {
    if (course.professor_id !== user.id) throw ApiError.forbidden('You can only view your own courses');
  } else if (!(await courseModel.isEnrolled(courseId, user.id, db))) {
    throw ApiError.notFound('Course not found'); // do not reveal courses a student is not part of
  }
  return course;
}

module.exports = { ownedCourse, visibleCourse };
