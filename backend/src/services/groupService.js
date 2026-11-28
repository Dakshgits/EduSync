const { withTransaction } = require('../config/db');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const groupModel = require('../models/groupModel');
const userModel = require('../models/userModel');
const courseModel = require('../models/courseModel');
const submissionModel = require('../models/submissionModel');
const { ownedCourse } = require('./access');

/** A student creates a group inside a course they are enrolled in and becomes its leader. */
async function createGroup(user, courseId, name) {
  return withTransaction(async (c) => {
    if (!(await courseModel.isEnrolled(courseId, user.id, c))) throw ApiError.forbidden('You are not enrolled in this course');
    if (await groupModel.getMembership(user.id, courseId, c)) throw ApiError.conflict('You already belong to a group in this course. Leave it before creating a new one.');
    const group = await groupModel.createGroup(courseId, name.trim(), user.id, c);
    await groupModel.addMember(group.id, courseId, user.id, 'LEADER', c);
    await submissionModel.syncForGroup(group.id, c); // "all groups" group assignments now include this group
    return group;
  });
}

/** Professor of the course, or a member of the group. */
async function assertCanView(user, group) {
  if (user.role === 'ADMIN') {
    if (group.professor_id !== user.id) throw ApiError.forbidden('This group belongs to another professor’s course');
    return;
  }
  if (!(await groupModel.getMembershipInGroup(user.id, group.id))) throw ApiError.forbidden('You can only view your own group');
}

async function assertLeader(user, groupId, db) {
  const m = await groupModel.getMembershipInGroup(user.id, groupId, db);
  if (!m || m.member_role !== 'LEADER') throw ApiError.forbidden('Only the group leader can do this');
}

async function getGroupDetail(user, groupId) {
  const group = await groupModel.getGroup(groupId);
  if (!group) throw ApiError.notFound('Group not found');
  await assertCanView(user, group);
  const members = await groupModel.listMembers(groupId);
  const me = members.find((m) => m.id === user.id);
  const detail = { ...group, members, max_size: env.groupMaxSize, my_role: me ? me.member_role : null };
  if ((me && me.member_role === 'LEADER') || user.role === 'ADMIN') detail.invitations = await groupModel.listGroupInvitations(groupId);
  if (user.role === 'ADMIN') {
    const rows = await submissionModel.listForProfessor(user.id, { groupId });
    detail.submissions = rows;
  }
  return detail;
}

async function getMyGroup(user, courseId) {
  const m = await groupModel.getMembership(user.id, courseId);
  return m ? getGroupDetail(user, m.group_id) : null;
}

async function invite(user, groupId, identifier) {
  return withTransaction(async (c) => {
    const group = await groupModel.getGroup(groupId, c, true); // lock to serialise capacity checks
    if (!group) throw ApiError.notFound('Group not found');
    await assertLeader(user, groupId, c);
    const target = await userModel.findStudentByIdentifier(identifier, c);
    if (!target) throw ApiError.notFound('No student found with that email or student ID');
    if (target.id === user.id) throw ApiError.badRequest('You are already the leader of this group');
    if (!(await courseModel.isEnrolled(group.course_id, target.id, c))) throw ApiError.conflict(`${target.full_name} is not enrolled in ${group.course_code}`);
    if (await groupModel.getMembership(target.id, group.course_id, c)) throw ApiError.conflict(`${target.full_name} already belongs to a group in this course`);
    if (await groupModel.hasPendingInvite(groupId, target.id, c)) throw ApiError.conflict(`${target.full_name} already has a pending invitation`);
    const used = (await groupModel.countMembers(groupId, c)) + (await groupModel.countPendingInvites(groupId, c));
    if (used >= env.groupMaxSize) throw ApiError.conflict(`Groups can have at most ${env.groupMaxSize} members (including pending invitations)`);
    const inv = await groupModel.createInvitation(groupId, target.id, user.id, c);
    return { ...inv, full_name: target.full_name, email: target.email, student_id: target.student_id };
  });
}

async function cancelInvitation(user, groupId, invitationId) {
  return withTransaction(async (c) => {
    await assertLeader(user, groupId, c);
    const inv = await groupModel.getInvitation(invitationId, c, true);
    if (!inv || inv.group_id !== groupId) throw ApiError.notFound('Invitation not found');
    if (inv.status !== 'PENDING') throw ApiError.conflict('Only pending invitations can be cancelled');
    await groupModel.deleteInvitation(invitationId, c);
  });
}

/** Leader removes a member, or a member leaves (userId === own id). A leaving leader hands leadership on. */
async function removeMember(user, groupId, userId) {
  return withTransaction(async (c) => {
    const group = await groupModel.getGroup(groupId, c, true);
    if (!group) throw ApiError.notFound('Group not found');
    const me = await groupModel.getMembershipInGroup(user.id, groupId, c);
    if (!me) throw ApiError.forbidden('You are not a member of this group');
    const self = userId === user.id;
    if (!self && me.member_role !== 'LEADER') throw ApiError.forbidden('Only the group leader can remove other members');
    const target = await groupModel.getMembershipInGroup(userId, groupId, c);
    if (!target) throw ApiError.notFound('That student is not a member of this group');

    if (self && target.member_role === 'LEADER') {
      const next = await groupModel.nextLeaderCandidate(groupId, userId, c);
      if (!next) {
        if (await groupModel.hasAcknowledgements(groupId, c)) throw ApiError.conflict('This group has acknowledged submissions and cannot be dissolved. Ask your professor.');
        await groupModel.deleteGroup(groupId, c);
        return { dissolved: true };
      }
      await groupModel.removeMember(groupId, userId, c);
      await groupModel.setLeader(groupId, next, c);
    } else {
      await groupModel.removeMember(groupId, userId, c);
    }
    return { dissolved: false };
  });
}

/** Student: their groups. Professor: groups of their own courses (optionally one course). */
async function listForUser(user, courseId) {
  if (user.role === 'ADMIN') {
    if (courseId) await ownedCourse(user, courseId);
    return groupModel.listForProfessor(user.id, courseId);
  }
  return groupModel.listForStudent(user.id, courseId);
}

module.exports = { createGroup, getGroupDetail, getMyGroup, invite, cancelInvitation, removeMember, listForUser };
