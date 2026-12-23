import { apiDelete, apiGet, apiPost } from './client.js';

export function createTeam(token, eventId, name) {
  return apiPost(
    `/events/${encodeURIComponent(eventId)}/teams`,
    { name: typeof name === 'string' ? name.trim() : '' },
    { token }
  );
}

export function listMyTeams(token) {
  return apiGet('/teams/me', { token });
}

export function getTeam(token, teamId) {
  return apiGet(`/teams/${encodeURIComponent(teamId)}`, { token });
}

export function addTeamMember(token, teamId, { fullName, email }) {
  return apiPost(
    `/teams/${encodeURIComponent(teamId)}/members`,
    {
      full_name: typeof fullName === 'string' ? fullName.trim() : '',
      email: typeof email === 'string' ? email.trim().toLowerCase() : '',
    },
    { token }
  );
}

export function removeTeamMember(token, teamId, memberId) {
  return apiDelete(
    `/teams/${encodeURIComponent(teamId)}/members/${encodeURIComponent(memberId)}`,
    { token }
  );
}

export function createTeamInvitation(token, teamId, memberId, { expiresInHours = 72 } = {}) {
  return apiPost(
    `/teams/${encodeURIComponent(teamId)}/members/${encodeURIComponent(memberId)}/invitations`,
    { expires_in_hours: expiresInHours },
    { token }
  );
}

export function acceptTeamInvitation(token, invitationToken) {
  return apiPost(
    '/team-invitations/accept',
    { token: typeof invitationToken === 'string' ? invitationToken.trim() : '' },
    { token }
  );
}

export function declineTeamInvitation(token, invitationToken) {
  return apiPost(
    '/team-invitations/decline',
    { token: typeof invitationToken === 'string' ? invitationToken.trim() : '' },
    { token }
  );
}

export function submitTeamApplication(token, teamId) {
  return apiPost(`/teams/${encodeURIComponent(teamId)}/submit`, undefined, { token });
}

export function listEventApplications(token, eventId, { status } = {}) {
  const params = new URLSearchParams();
  if (status) {
    params.set('status', status);
  }
  const query = params.toString();
  const suffix = query ? `?${query}` : '';
  return apiGet(`/events/${encodeURIComponent(eventId)}/applications${suffix}`, { token });
}

export function acceptTeamApplication(token, applicationId) {
  return apiPost(`/applications/${encodeURIComponent(applicationId)}/accept`, undefined, { token });
}

export function rejectTeamApplication(token, applicationId, rejectionReason) {
  return apiPost(
    `/applications/${encodeURIComponent(applicationId)}/reject`,
    { rejection_reason: typeof rejectionReason === 'string' ? rejectionReason.trim() : '' },
    { token }
  );
}
