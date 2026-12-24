export function isTeamLeader(team, user) {
  if (!team || !user) return false;
  return team.leader_user_id === user.id;
}

export function canReviewTeamApplications({ isUniversityAdmin = false, isClubManager = false } = {}) {
  return Boolean(isUniversityAdmin) || Boolean(isClubManager);
}

/**
 * Resolve published TEAM events that a ClubManager or UniversityAdmin is authorized to review.
 */
export function getAuthorizedTeamEventsForReviewer({
  isUniversityAdmin = false,
  isClubManager = false,
  managedClubs = [],
  events = [],
} = {}) {
  if (!canReviewTeamApplications({ isUniversityAdmin, isClubManager })) {
    return [];
  }

  const managedClubIds = new Set((managedClubs || []).map((c) => c.id));
  return (events || []).filter((ev) => {
    if (!ev || !ev.isLiveApi) return false;
    const isTeamEvent = ev.registration_type === 'TEAM' || ev.mode === 'TEAM' || ev.tier === 'hackathon';
    if (!isTeamEvent) return false;
    if (isUniversityAdmin) return true;
    return managedClubIds.has(ev.clubId || ev.club_id);
  });
}

/**
 * Evaluate whether a team satisfies client-visible submission readiness rules.
 * Backend remains authoritative for all submission checks.
 */
export function evaluateTeamSubmissionReadiness(team, event, user) {
  const reasons = [];
  if (!team) {
    return { ready: false, reasons: ['Team not found.'] };
  }
  if (!isTeamLeader(team, user)) {
    reasons.push('Only the team leader can submit the team application.');
  }
  if (team.application) {
    reasons.push(`Application already submitted (${team.application.status}).`);
  }

  const members = Array.isArray(team.members) ? team.members : [];
  const minSize = event?.minimum_team_size ?? event?.minimumTeamSize ?? null;
  const maxSize = event?.maximum_team_size ?? event?.maximumTeamSize ?? null;

  if (minSize != null && members.length < minSize) {
    reasons.push(`Team needs at least ${minSize} members (currently ${members.length}).`);
  }
  if (maxSize != null && members.length > maxSize) {
    reasons.push(`Team exceeds maximum size of ${maxSize} members.`);
  }

  const unaccepted = members.filter((m) => m.invitation_status !== 'ACCEPTED');
  if (unaccepted.length > 0) {
    reasons.push(
      `All members must accept their invitations before submission (${unaccepted.length} pending/unaccepted).`
    );
  }

  return {
    ready: reasons.length === 0,
    reasons,
  };
}

/**
 * Extract only safe eventId query param from #teams?event=<id> (never reads/parses raw tokens from URLs).
 */
export function parseTeamsQueryEventId(hash = '') {
  const raw = typeof hash === 'string' ? hash : '';
  const idx = raw.indexOf('?');
  if (idx === -1) return null;
  const params = new URLSearchParams(raw.slice(idx + 1));
  const eventId = params.get('event');
  if (!eventId || !/^[0-9a-f-]{36}$/i.test(eventId.trim())) {
    return null;
  }
  return eventId.trim();
}
