import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ClipboardCopy,
  KeyRound,
  Mail,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import {
  acceptTeamInvitation,
  addTeamMember,
  createTeam,
  createTeamInvitation,
  declineTeamInvitation,
  listMyTeams,
  removeTeamMember,
  submitTeamApplication,
} from '../api/teams';
import { useAuth } from '../context/AuthContext';
import { usePublicCatalog } from '../context/PublicCatalogContext';
import { canSubmitTeamFormResponse } from '../context/formHelpers';
import { evaluateTeamSubmissionReadiness, isTeamLeader } from '../context/teamHelpers';
import { EventCheckLogo, EventCheckSymbol } from './EventCheckBrand';
import { EventRegistrationFormPanel } from './EventRegistrationFormPanel';
import { ScrlText } from './ScrlText';

const INVITATION_BADGE_STYLES = {
  ACCEPTED: { bg: '#e6f6ec', color: '#135c31' },
  PENDING: { bg: '#fff7d6', color: '#735100' },
  DECLINED: { bg: '#fdecea', color: '#9c231b' },
  EXPIRED: { bg: '#f1f3f5', color: '#495057' },
  NOT_SENT: { bg: '#eaedff', color: '#10164f' },
};

const APP_BADGE_STYLES = {
  ACCEPTED: { bg: '#e6f6ec', color: '#135c31' },
  PENDING: { bg: '#fff7d6', color: '#735100' },
  REJECTED: { bg: '#fdecea', color: '#9c231b' },
};

export function TeamsPage({ initialEventId = null, onBackHome, onOpenPasses, onNavigateHash }) {
  const { token, user, logout } = useAuth();
  const { scheduleEvents, loading: catalogLoading } = usePublicCatalog();

  const teamEvents = useMemo(
    () =>
      (scheduleEvents || []).filter(
        (ev) =>
          ev &&
          ev.isLiveApi &&
          (ev.registrationType === 'TEAM' || ev.tier === 'hackathon' || ev.mode === 'TEAM')
      ),
    [scheduleEvents]
  );

  const eventById = useMemo(() => {
    const map = new Map();
    for (const ev of teamEvents) {
      map.set(ev.id, ev);
    }
    return map;
  }, [teamEvents]);

  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busyKey, setBusyKey] = useState(null);

  // Create team form
  const [selectedEventId, setSelectedEventId] = useState('');
  const [newTeamName, setNewTeamName] = useState('');

  // Invitation response form (manual entry only; never persisted or put in URLs)
  const [inviteTokenInput, setInviteTokenInput] = useState('');

  // Add member forms keyed by team id
  const [memberDrafts, setMemberDrafts] = useState({});

  // Ephemeral one-time generated invitation token (kept only in React memory)
  const [generatedInvite, setGeneratedInvite] = useState(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  useEffect(() => {
    if (teamEvents.length === 0) {
      setSelectedEventId('');
      return;
    }
    if (initialEventId && teamEvents.some((ev) => ev.id === initialEventId)) {
      setSelectedEventId(initialEventId);
      return;
    }
    if (!teamEvents.some((ev) => ev.id === selectedEventId)) {
      setSelectedEventId(teamEvents[0].id);
    }
  }, [teamEvents, initialEventId, selectedEventId]);

  const handleApiError = useCallback(
    (err, fallback) => {
      if (err?.isUnauthorized || err?.status === 401) {
        logout();
        return;
      }
      setError(err?.message || fallback);
    },
    [logout]
  );

  const loadTeams = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const data = await listMyTeams(token);
      setTeams(Array.isArray(data) ? data : []);
    } catch (err) {
      handleApiError(err, 'Unable to load your hackathon teams.');
    } finally {
      setLoading(false);
    }
  }, [token, handleApiError]);

  useEffect(() => {
    loadTeams();
  }, [loadTeams]);

  const handleCreateTeam = async (e) => {
    e.preventDefault();
    if (!token || !selectedEventId || newTeamName.trim().length < 2 || busyKey) return;
    setError(null);
    setNotice(null);
    setBusyKey('create-team');
    try {
      const created = await createTeam(token, selectedEventId, newTeamName);
      setTeams((prev) => [created, ...prev.filter((t) => t.id !== created.id)]);
      setNewTeamName('');
      setNotice(`Team "${created.name}" created. Add teammates and send invitations to apply.`);
    } catch (err) {
      handleApiError(err, 'Unable to create team.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRespondInvitation = async (action) => {
    const raw = inviteTokenInput.trim();
    if (!token || raw.length < 16 || busyKey) return;
    setError(null);
    setNotice(null);
    setBusyKey(`invite-${action}`);
    try {
      if (action === 'accept') {
        await acceptTeamInvitation(token, raw);
        setNotice('Invitation accepted! You are now a confirmed team member.');
      } else {
        await declineTeamInvitation(token, raw);
        setNotice('Invitation declined.');
      }
      setInviteTokenInput('');
      await loadTeams();
    } catch (err) {
      handleApiError(err, `Unable to ${action} invitation.`);
    } finally {
      setBusyKey(null);
    }
  };

  const getDraft = (teamId) => memberDrafts[teamId] || { fullName: '', email: '' };
  const updateDraft = (teamId, patch) => {
    setMemberDrafts((prev) => ({
      ...prev,
      [teamId]: { ...getDraft(teamId), ...patch },
    }));
  };

  const handleAddMember = async (e, teamId) => {
    e.preventDefault();
    const draft = getDraft(teamId);
    if (!token || draft.fullName.trim().length < 2 || !draft.email.trim() || busyKey) return;
    setError(null);
    setNotice(null);
    setBusyKey(`add-member-${teamId}`);
    try {
      await addTeamMember(token, teamId, {
        fullName: draft.fullName,
        email: draft.email,
      });
      updateDraft(teamId, { fullName: '', email: '' });
      setNotice('Team member added. Send them an invitation token so they can accept.');
      await loadTeams();
    } catch (err) {
      handleApiError(err, 'Unable to add team member.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRemoveMember = async (teamId, member) => {
    if (!token || busyKey) return;
    const confirmed = window.confirm(`Remove ${member.full_name} from the team?`);
    if (!confirmed) return;
    setError(null);
    setNotice(null);
    setBusyKey(`remove-${member.id}`);
    try {
      await removeTeamMember(token, teamId, member.id);
      if (generatedInvite?.memberId === member.id) {
        setGeneratedInvite(null);
      }
      setNotice(`${member.full_name} was removed from the team.`);
      await loadTeams();
    } catch (err) {
      handleApiError(err, 'Unable to remove team member.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateInvitation = async (teamId, member) => {
    if (!token || busyKey) return;
    setError(null);
    setNotice(null);
    setCopiedInvite(false);
    setBusyKey(`send-inv-${member.id}`);
    try {
      const created = await createTeamInvitation(token, teamId, member.id, { expiresInHours: 72 });
      setGeneratedInvite({
        teamId,
        memberId: member.id,
        memberEmail: member.email,
        invitationToken: created.invitation_token,
        expiresAt: created.expires_at,
      });
      setNotice(`Invitation token generated for ${member.email}. Copy and share it securely now.`);
      await loadTeams();
    } catch (err) {
      handleApiError(err, 'Unable to create invitation token.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCopyInviteToken = async () => {
    if (!generatedInvite?.invitationToken || !navigator?.clipboard) return;
    try {
      await navigator.clipboard.writeText(generatedInvite.invitationToken);
      setCopiedInvite(true);
    } catch {
      setCopiedInvite(false);
    }
  };

  const handleSubmitApplication = async (teamId, teamName) => {
    if (!token || busyKey) return;
    setError(null);
    setNotice(null);
    setBusyKey(`submit-${teamId}`);
    try {
      await submitTeamApplication(token, teamId);
      setNotice(
        `Application submitted for "${teamName}". Status is PENDING club review (0 seats reserved until accepted).`
      );
      await loadTeams();
    } catch (err) {
      handleApiError(err, 'Unable to submit team application.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="account-shell">
      <header className="auth-topbar">
        <button type="button" onClick={onBackHome} className="auth-back-btn">
          <ArrowLeft size={16} />
          <ScrlText>Back to EventCheck</ScrlText>
        </button>

        <EventCheckLogo variant="dark" height={28} />

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          <button type="button" onClick={loadTeams} disabled={loading} className="account-action-btn">
            <RefreshCw size={14} /> Refresh
          </button>
          <button
            type="button"
            onClick={() => onNavigateHash?.('#account')}
            className="account-action-btn"
          >
            Account
          </button>
        </div>
      </header>

      <main className="account-container">
        <section style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <EventCheckSymbol size={28} arcColor="#10164f" barColor="#304ffe" />
            <span className="account-badge account-badge--primary">
              Hackathon Teams ({teams.length})
            </span>
          </div>
          <h1 className="title" style={{ fontSize: 'clamp(40px, 5vw, 72px)' }}>
            MY TEAMS
          </h1>
          <p style={{ fontSize: 15, opacity: 0.82, maxWidth: 680 }}>
            Create a team for TEAM-mode hackathons, invite teammates with single-use tokens, and
            submit for club review. Pending applications reserve 0 seats and QR passes are issued
            individually only after acceptance.
          </p>
        </section>

        {notice && (
          <div
            className="auth-banner auth-banner--success"
            role="status"
            style={{ backgroundColor: '#e6f6ec', borderColor: '#86cfa2', color: '#135c31' }}
          >
            {notice}
          </div>
        )}

        {error && (
          <div
            className="auth-banner auth-banner--error"
            role="alert"
            style={{ color: '#9c231b' }}
          >
            {error}
          </div>
        )}

        {generatedInvite && (
          <section
            className="account-panel"
            style={{ borderColor: '#304ffe', backgroundColor: '#f5f7ff' }}
            aria-label="One-time invitation token"
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800 }}>
                <KeyRound size={18} color="#304ffe" />
                <span>One-Time Invitation Token for {generatedInvite.memberEmail}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setGeneratedInvite(null);
                  setCopiedInvite(false);
                }}
                className="account-action-btn"
                style={{ padding: '6px 10px', fontSize: 11 }}
              >
                Dismiss
              </button>
            </div>
            <p style={{ fontSize: 13, color: '#735100', fontWeight: 600 }}>
              This token is shown only once and is not stored in the browser. Share it directly
              with your teammate so they can accept it on their Teams page before{' '}
              {new Date(generatedInvite.expiresAt).toLocaleString()}.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
              <code
                style={{
                  flex: '1 1 280px',
                  padding: '10px 12px',
                  borderRadius: 8,
                  border: '1px solid var(--c9)',
                  backgroundColor: '#ffffff',
                  fontSize: 12,
                  wordBreak: 'break-all',
                }}
              >
                {generatedInvite.invitationToken}
              </code>
              <button type="button" onClick={handleCopyInviteToken} className="account-action-btn">
                {copiedInvite ? <Check size={14} /> : <ClipboardCopy size={14} />}
                <span>{copiedInvite ? 'Copied' : 'Copy Token'}</span>
              </button>
            </div>
          </section>
        )}

        <section className="account-grid">
          <form onSubmit={handleCreateTeam} className="account-panel account-panel--accent">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Users size={19} color="#304ffe" />
              <h2 className="title" style={{ fontSize: 26 }}>
                Create a Hackathon Team
              </h2>
            </div>

            {catalogLoading && teamEvents.length === 0 ? (
              <p style={{ fontSize: 14, opacity: 0.78 }}>Loading published TEAM events...</p>
            ) : teamEvents.length === 0 ? (
              <p style={{ fontSize: 14, opacity: 0.78 }}>
                No published TEAM registration events are currently available from the API.
              </p>
            ) : (
              <>
                <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700 }}>
                  <span>TEAM Event</span>
                  <select
                    value={selectedEventId}
                    onChange={(e) => setSelectedEventId(e.target.value)}
                    disabled={busyKey === 'create-team'}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 8,
                      border: '1px solid var(--c9)',
                      backgroundColor: '#ffffff',
                      color: 'var(--c1)',
                      fontFamily: 'inherit',
                      fontSize: 13,
                    }}
                  >
                    {teamEvents.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.title}
                        {ev.minimumTeamSize != null && ev.maximumTeamSize != null
                          ? ` (${ev.minimumTeamSize}-${ev.maximumTeamSize} members)`
                          : ''}
                      </option>
                    ))}
                  </select>
                </label>

                <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700 }}>
                  <span>Team Name</span>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={150}
                    value={newTeamName}
                    onChange={(e) => setNewTeamName(e.target.value)}
                    placeholder="e.g. Neural Pioneers"
                    style={{
                      padding: '10px 12px',
                      borderRadius: 8,
                      border: '1px solid var(--c9)',
                      backgroundColor: '#ffffff',
                      color: 'var(--c1)',
                      fontFamily: 'inherit',
                      fontSize: 13,
                    }}
                  />
                </label>

                <button
                  type="submit"
                  disabled={busyKey === 'create-team' || newTeamName.trim().length < 2}
                  className="button button__main"
                  style={{ height: 46, padding: '0 20px' }}
                >
                  <span
                    className="button-text"
                    style={{ fontSize: 14, display: 'inline-flex', alignItems: 'center', gap: 8 }}
                  >
                    <Plus size={15} />
                    <span>{busyKey === 'create-team' ? 'Creating...' : 'Create Team'}</span>
                  </span>
                </button>
              </>
            )}
          </form>

          <section className="account-panel" aria-label="Respond to Team Invitation">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Mail size={19} color="#304ffe" />
              <h2 className="title" style={{ fontSize: 26 }}>
                Respond to an Invitation
              </h2>
            </div>
            <p style={{ fontSize: 13, opacity: 0.82, lineHeight: 1.5 }}>
              Paste the single-use invitation token sent by your team leader. Your account email
              must match the invited email address.
            </p>

            <input
              type="text"
              value={inviteTokenInput}
              onChange={(e) => setInviteTokenInput(e.target.value)}
              minLength={16}
              maxLength={256}
              autoComplete="off"
              spellCheck={false}
              placeholder="Paste single-use invitation token"
              style={{
                padding: '10px 12px',
                borderRadius: 8,
                border: '1px solid var(--c9)',
                fontFamily: 'var(--font-tech)',
                fontSize: 13,
                color: 'var(--c1)',
              }}
            />

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button
                type="button"
                disabled={inviteTokenInput.trim().length < 16 || Boolean(busyKey)}
                onClick={() => handleRespondInvitation('accept')}
                className="account-action-btn"
              >
                <CheckCircle2 size={14} />
                <span>{busyKey === 'invite-accept' ? 'Accepting...' : 'Accept Invitation'}</span>
              </button>
              <button
                type="button"
                disabled={inviteTokenInput.trim().length < 16 || Boolean(busyKey)}
                onClick={() => handleRespondInvitation('decline')}
                className="account-action-btn"
              >
                <XCircle size={14} />
                <span>{busyKey === 'invite-decline' ? 'Declining...' : 'Decline'}</span>
              </button>
            </div>
          </section>
        </section>

        {loading && teams.length === 0 ? (
          <div className="account-panel">
            <p style={{ opacity: 0.78 }}>Loading your teams...</p>
          </div>
        ) : teams.length === 0 ? (
          <div className="account-panel">
            <h2 className="title" style={{ fontSize: 26 }}>
              No Teams Yet
            </h2>
            <p style={{ fontSize: 14, opacity: 0.8 }}>
              You are not leading or belonging to any hackathon team yet. Create a team above or
              accept an invitation from your team leader.
            </p>
          </div>
        ) : (
          <section style={{ display: 'grid', gap: 18 }} aria-label="Team Roster List">
            {teams.map((team) => {
              const leader = isTeamLeader(team, user);
              const eventInfo = eventById.get(team.event_id) || null;
              const readiness = evaluateTeamSubmissionReadiness(team, eventInfo, user);
              const app = team.application;
              const appBadge = app ? APP_BADGE_STYLES[app.status] || APP_BADGE_STYLES.PENDING : null;
              const draft = getDraft(team.id);
              const canEditRoster = leader && !app;

              return (
                <article key={team.id} className="account-panel">
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <div>
                      <h2 className="title" style={{ fontSize: 32 }}>
                        {team.name}
                      </h2>
                      <div style={{ fontSize: 13, opacity: 0.78, marginTop: 4 }}>
                        {eventInfo ? eventInfo.title : `Event ${team.event_id}`}
                        {eventInfo?.minimumTeamSize != null && eventInfo?.maximumTeamSize != null
                          ? ` · Team Size: ${eventInfo.minimumTeamSize}–${eventInfo.maximumTeamSize}`
                          : ''}
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      <span className="account-badge">
                        {leader ? 'LEADER' : 'MEMBER'}
                      </span>
                      {app ? (
                        <span
                          className="account-badge"
                          style={{ backgroundColor: appBadge.bg, color: appBadge.color }}
                        >
                          APPLICATION: {app.status}
                        </span>
                      ) : (
                        <span className="account-badge">DRAFT (NOT SUBMITTED)</span>
                      )}
                    </div>
                  </div>

                  {app?.status === 'REJECTED' && app.rejection_reason && (
                    <div
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        backgroundColor: '#fdecea',
                        color: '#9c231b',
                        fontSize: 13,
                      }}
                    >
                      <strong>Rejection Reason:</strong> {app.rejection_reason}
                    </div>
                  )}

                  {app?.status === 'ACCEPTED' && (
                    <div
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        backgroundColor: '#e6f6ec',
                        color: '#135c31',
                        fontSize: 13,
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                      }}
                    >
                      <span>
                        Team accepted! Individual Standard QR passes have been issued to each
                        accepted team member.
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenPasses?.()}
                        className="account-action-btn"
                        style={{ borderColor: '#135c31', color: '#135c31' }}
                      >
                        Open My Passes
                      </button>
                    </div>
                  )}

                  <div style={{ display: 'grid', gap: 8 }}>
                    <div
                      style={{
                        fontFamily: 'var(--font-tech)',
                        fontSize: 12,
                        fontWeight: 700,
                        textTransform: 'uppercase',
                      }}
                    >
                      Members ({(team.members || []).length})
                    </div>
                    {(team.members || []).map((member) => {
                      const invBadge =
                        INVITATION_BADGE_STYLES[member.invitation_status] ||
                        INVITATION_BADGE_STYLES.NOT_SENT;
                      return (
                        <div
                          key={member.id}
                          style={{
                            padding: 12,
                            borderRadius: 10,
                            border: '1px solid var(--c9)',
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: 700 }}>
                              {member.full_name}{' '}
                              <span style={{ fontSize: 12, opacity: 0.7 }}>({member.role})</span>
                            </div>
                            <div style={{ fontSize: 12, opacity: 0.78 }}>{member.email}</div>
                          </div>

                          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                            <span
                              className="account-badge"
                              style={{ backgroundColor: invBadge.bg, color: invBadge.color }}
                            >
                              {member.invitation_status}
                            </span>

                            {canEditRoster &&
                              member.role !== 'LEADER' &&
                              member.invitation_status !== 'ACCEPTED' && (
                                <button
                                  type="button"
                                  disabled={Boolean(busyKey)}
                                  onClick={() => handleCreateInvitation(team.id, member)}
                                  className="account-action-btn"
                                  style={{ padding: '6px 10px', fontSize: 11 }}
                                >
                                  <KeyRound size={12} />
                                  <span>
                                    {busyKey === `send-inv-${member.id}`
                                      ? 'Generating...'
                                      : 'Generate Invite'}
                                  </span>
                                </button>
                              )}

                            {canEditRoster && member.role !== 'LEADER' && (
                              <button
                                type="button"
                                disabled={Boolean(busyKey)}
                                onClick={() => handleRemoveMember(team.id, member)}
                                className="account-action-btn"
                                style={{ padding: '6px 10px', fontSize: 11 }}
                                aria-label={`Remove ${member.full_name}`}
                              >
                                <Trash2 size={12} /> Remove
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {canEditRoster && (
                    <form
                      onSubmit={(e) => handleAddMember(e, team.id)}
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 10,
                        paddingTop: 10,
                        borderTop: '1px solid rgba(16,22,79,0.08)',
                      }}
                    >
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={150}
                        value={draft.fullName}
                        onChange={(e) => updateDraft(team.id, { fullName: e.target.value })}
                        placeholder="Teammate full name"
                        style={{
                          flex: '1 1 180px',
                          padding: '9px 12px',
                          borderRadius: 8,
                          border: '1px solid var(--c9)',
                          fontSize: 13,
                        }}
                      />
                      <input
                        type="email"
                        required
                        value={draft.email}
                        onChange={(e) => updateDraft(team.id, { email: e.target.value })}
                        placeholder="teammate@estin.dz"
                        style={{
                          flex: '1 1 200px',
                          padding: '9px 12px',
                          borderRadius: 8,
                          border: '1px solid var(--c9)',
                          fontSize: 13,
                        }}
                      />
                      <button
                        type="submit"
                        disabled={Boolean(busyKey)}
                        className="account-action-btn"
                      >
                        <UserPlus size={14} />
                        <span>
                          {busyKey === `add-member-${team.id}` ? 'Adding...' : 'Add Member'}
                        </span>
                      </button>
                    </form>
                  )}

                  {canEditRoster && (
                    <div
                      style={{
                        paddingTop: 12,
                        borderTop: '1px solid rgba(16,22,79,0.08)',
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                      }}
                    >
                      <div style={{ fontSize: 13, opacity: 0.85 }}>
                        {readiness.ready ? (
                          <span style={{ color: '#135c31', fontWeight: 700 }}>
                            Ready to submit for club review.
                          </span>
                        ) : (
                          <span>{readiness.reasons.join(' ')}</span>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={!readiness.ready || Boolean(busyKey)}
                        onClick={() => handleSubmitApplication(team.id, team.name)}
                        className="button button__main"
                        style={{
                          height: 44,
                          padding: '0 20px',
                          opacity: readiness.ready ? 1 : 0.55,
                        }}
                      >
                        <span
                          className="button-text"
                          style={{
                            fontSize: 14,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 8,
                          }}
                        >
                          <Send size={14} />
                          <span>
                            {busyKey === `submit-${team.id}`
                              ? 'Submitting...'
                              : 'Submit Application'}
                          </span>
                        </span>
                      </button>
                    </div>
                  )}

                  {app?.id &&
                    app.status !== 'REJECTED' &&
                    canSubmitTeamFormResponse(team, user) && (
                      <EventRegistrationFormPanel
                        eventId={team.event_id}
                        eventTitle={eventInfo?.title || `Event ${team.event_id}`}
                        teamApplicationId={app.id}
                        onUnauthorized={logout}
                      />
                    )}
                </article>
              );
            })}
          </section>
        )}
      </main>
    </div>
  );
}
