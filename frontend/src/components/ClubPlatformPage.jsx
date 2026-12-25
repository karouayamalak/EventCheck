import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Globe,
  Plus,
  RefreshCw,
  Rocket,
  Save,
  ShieldAlert,
  Trash2,
  Users,
} from 'lucide-react';
import { listClubs, listMyManagedClubs } from '../api/clubs';
import {
  addClubLeadershipMember,
  CLUB_TEMPLATE_KEYS,
  deleteClubLeadershipMember,
  getClubWebsite,
  LEADERSHIP_ROLE_TIERS,
  listClubLeadership,
  publishClubWebsite,
  saveClubWebsiteDraft,
  updateClubLeadershipMember,
  WEBSITE_SECTION_TYPES,
} from '../api/clubPlatform';
import { useAuth } from '../context/AuthContext';
import { canAccessClubManagement } from '../context/clubManagementHelpers';
import {
  createEmptyWebsiteSection,
  reorderItems,
  sortLeadershipMembers,
  validateLeadershipPayload,
  validateWebsiteDraftPayload,
} from '../context/clubPlatformHelpers';
import { createRequestGuard } from '../context/formHelpers';
import { createApiErrorHandler } from '../context/managementShared';
import { EventCheckSymbol } from './EventCheckBrand';
import { StatusBadge } from './StatusBadge';
import { WorkspaceHeader } from './WorkspaceHeader';

const EMPTY_MEMBER_DRAFT = {
  fullName: '',
  roleTitle: '',
  roleTier: 'BOARD',
  bio: '',
  photoUrl: '',
  contactEmail: '',
  displayOrder: '0',
  isActive: true,
};

export function ClubPlatformPage({ onBackHome, onOpenClub, onNavigateHash }) {
  const { token, isUniversityAdmin, isClubManager, logout } = useAuth();
  const authorized = canAccessClubManagement({ isUniversityAdmin, isClubManager });

  const [clubs, setClubs] = useState([]);
  const [selectedClubId, setSelectedClubId] = useState('');
  const [activeTab, setActiveTab] = useState('website'); // 'website' | 'leadership'
  const [showPreview, setShowPreview] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busyKey, setBusyKey] = useState(null);

  // Website editor state
  const [templateKey, setTemplateKey] = useState('minimal');
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [socialLinks, setSocialLinks] = useState({ instagram: '', linkedin: '', github: '' });
  const [sections, setSections] = useState([]);
  const [publishedAt, setPublishedAt] = useState(null);
  const [websiteErrors, setWebsiteErrors] = useState([]);

  // Leadership state
  const [members, setMembers] = useState([]);
  const [memberDraft, setMemberDraft] = useState(EMPTY_MEMBER_DRAFT);
  const [editingMemberId, setEditingMemberId] = useState(null);
  const [memberErrors, setMemberErrors] = useState([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const guardRef = useRef(createRequestGuard());

  const handleApiError = useMemo(
    () => createApiErrorHandler({ logout, setError }),
    [logout]
  );

  const loadClubs = useCallback(async () => {
    if (!authorized || !token) return;
    try {
      const data = isUniversityAdmin
        ? await listClubs(token)
        : await listMyManagedClubs(token);
      const safe = Array.isArray(data) ? data : [];
      setClubs(safe);
      setSelectedClubId((prev) =>
        prev && safe.some((c) => c.id === prev) ? prev : safe[0]?.id || ''
      );
    } catch (err) {
      handleApiError(err, 'Unable to load authorized clubs.');
    }
  }, [authorized, token, isUniversityAdmin, handleApiError]);

  useEffect(() => {
    loadClubs();
  }, [loadClubs]);

  const loadClubStudioData = useCallback(
    async (clubId) => {
      const guard = guardRef.current;
      const reqId = guard.next();
      if (!authorized || !token || !clubId) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const [site, leadership] = await Promise.all([
          getClubWebsite(clubId, { token }),
          listClubLeadership(clubId, { token, includeInactive: true }),
        ]);
        if (!guard.isLatest(reqId)) return;
        setTemplateKey(site?.template_key || 'minimal');
        setCoverImageUrl(site?.cover_image_url || '');
        setContactEmail(site?.contact_email || '');
        const sl = site?.social_links || {};
        setSocialLinks({
          instagram: sl.instagram || '',
          linkedin: sl.linkedin || '',
          github: sl.github || '',
        });
        const nextSections =
          Array.isArray(site?.draft_sections) && site.draft_sections.length > 0
            ? site.draft_sections
            : Array.isArray(site?.published_sections)
              ? site.published_sections
              : [];
        setSections(nextSections);
        setPublishedAt(site?.published_at || null);
        setMembers(sortLeadershipMembers(Array.isArray(leadership) ? leadership : []));
      } catch (err) {
        if (!guard.isLatest(reqId)) return;
        handleApiError(err, 'Unable to load club website and leadership data.');
      } finally {
        if (guard.isLatest(reqId)) {
          setLoading(false);
        }
      }
    },
    [authorized, token, handleApiError]
  );

  useEffect(() => {
    const guard = guardRef.current;
    loadClubStudioData(selectedClubId);
    return () => guard.invalidate();
  }, [selectedClubId, loadClubStudioData]);

  const selectedClub = clubs.find((c) => c.id === selectedClubId) || null;

  const handleSaveDraft = async () => {
    if (!token || !selectedClubId || busyKey) return;
    setError(null);
    setNotice(null);
    const check = validateWebsiteDraftPayload({
      templateKey,
      coverImageUrl,
      contactEmail,
      socialLinks,
      sections,
    });
    if (!check.valid) {
      setWebsiteErrors(check.errors);
      return;
    }
    setWebsiteErrors([]);
    setBusyKey('save-draft');
    try {
      const updated = await saveClubWebsiteDraft(token, selectedClubId, check.payload);
      setSections(updated.draft_sections || []);
      setPublishedAt(updated.published_at || null);
      setNotice('Website draft saved.');
    } catch (err) {
      handleApiError(err, 'Unable to save website draft.');
    } finally {
      setBusyKey(null);
    }
  };

  const handlePublishWebsite = async () => {
    if (!token || !selectedClubId || busyKey) return;
    setError(null);
    setNotice(null);
    setBusyKey('publish-site');
    try {
      const updated = await publishClubWebsite(token, selectedClubId);
      setPublishedAt(updated.published_at || new Date().toISOString());
      setNotice('Club website published successfully.');
    } catch (err) {
      handleApiError(err, 'Unable to publish club website.');
    } finally {
      setBusyKey(null);
    }
  };

  const updateSection = (idx, patch) => {
    setSections((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const handleSaveMember = async (e) => {
    e.preventDefault();
    if (!token || !selectedClubId || busyKey) return;
    setError(null);
    setNotice(null);
    const check = validateLeadershipPayload(memberDraft);
    if (!check.valid) {
      setMemberErrors(check.errors);
      return;
    }
    setMemberErrors([]);
    setBusyKey('save-member');
    try {
      if (editingMemberId) {
        await updateClubLeadershipMember(token, selectedClubId, editingMemberId, check.payload);
        setNotice(`Updated leadership member "${check.payload.full_name}".`);
      } else {
        await addClubLeadershipMember(token, selectedClubId, check.payload);
        setNotice(`Added "${check.payload.full_name}" to club leadership.`);
      }
      setMemberDraft(EMPTY_MEMBER_DRAFT);
      setEditingMemberId(null);
      await loadClubStudioData(selectedClubId);
    } catch (err) {
      handleApiError(err, 'Unable to save leadership member.');
    } finally {
      setBusyKey(null);
    }
  };

  const startEditMember = (m) => {
    setEditingMemberId(m.id);
    setMemberErrors([]);
    setMemberDraft({
      fullName: m.full_name || '',
      roleTitle: m.role_title || '',
      roleTier: m.role_tier || 'BOARD',
      bio: m.bio || '',
      photoUrl: m.photo_url || '',
      contactEmail: m.contact_email || '',
      displayOrder: String(m.display_order ?? 0),
      isActive: Boolean(m.is_active),
    });
  };

  const handleConfirmDeleteMember = async () => {
    if (!token || !selectedClubId || !confirmDeleteId || busyKey) return;
    setError(null);
    setNotice(null);
    setBusyKey(`del-${confirmDeleteId}`);
    try {
      await deleteClubLeadershipMember(token, selectedClubId, confirmDeleteId);
      setConfirmDeleteId(null);
      setNotice('Leadership member removed.');
      await loadClubStudioData(selectedClubId);
    } catch (err) {
      handleApiError(err, 'Unable to remove leadership member.');
    } finally {
      setBusyKey(null);
    }
  };

  if (!authorized) {
    return (
      <div className="account-shell">
        <WorkspaceHeader onBackHome={onBackHome} onNavigate={onNavigateHash}>
          <button type="button" onClick={() => onNavigateHash?.('#account')} className="account-action-btn">
            Account
          </button>
        </WorkspaceHeader>
        <main className="account-container">
          <section className="account-panel" role="alert">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <ShieldAlert size={22} color="#9c231b" />
              <h1 className="title" style={{ fontSize: 32 }}>Access Restricted</h1>
            </div>
            <p style={{ fontSize: 14, opacity: 0.85 }}>
              Club Website Studio & Leadership Management are restricted to verified{' '}
              <strong>University Administrators</strong> and active <strong>Club Managers</strong>.
            </p>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="account-shell">
      <WorkspaceHeader onBackHome={onBackHome} onNavigate={onNavigateHash}>
        <button
          type="button"
          onClick={() => loadClubStudioData(selectedClubId)}
          disabled={loading}
          className="account-action-btn"
        >
          <RefreshCw size={14} /> Refresh
        </button>
        <button
          type="button"
          onClick={() => onNavigateHash?.('#clubs-manage')}
          className="account-action-btn"
        >
          Clubs
        </button>
      </WorkspaceHeader>

      <main className="account-container">
        <section style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            <EventCheckSymbol size={28} arcColor="#10164f" barColor="#304ffe" />
            <span className="account-badge account-badge--primary">
              Club Studio · Website & Leadership
            </span>
          </div>
          <h1 className="title" style={{ fontSize: 'clamp(36px, 5vw, 68px)' }}>
            CLUB WEBSITE STUDIO
          </h1>
          <p style={{ fontSize: 15, opacity: 0.82, maxWidth: 680 }}>
            Customize your club&apos;s controlled sections, save drafts, preview safely, publish live,
            and manage your President, Managers, and Board.
          </p>
        </section>

        <section className="account-panel account-panel--accent">
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
            <label style={{ flex: '1 1 260px', maxWidth: 420, display: 'grid', gap: 6, fontSize: 12, fontWeight: 700 }}>
              <span>Select Club</span>
              <select
                value={selectedClubId}
                onChange={(e) => {
                  setSelectedClubId(e.target.value);
                  setNotice(null);
                  setError(null);
                  setEditingMemberId(null);
                  setConfirmDeleteId(null);
                }}
                className="ec-select"
              >
                {clubs.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.status})
                  </option>
                ))}
              </select>
            </label>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                aria-pressed={activeTab === 'website'}
                onClick={() => setActiveTab('website')}
                className="ec-btn-sm"
                style={activeTab === 'website' ? { backgroundColor: '#304ffe', borderColor: '#304ffe', color: '#ffffff' } : undefined}
              >
                <Globe size={14} /> Website Builder
              </button>
              <button
                type="button"
                aria-pressed={activeTab === 'leadership'}
                onClick={() => setActiveTab('leadership')}
                className="ec-btn-sm"
                style={activeTab === 'leadership' ? { backgroundColor: '#304ffe', borderColor: '#304ffe', color: '#ffffff' } : undefined}
              >
                <Users size={14} /> Leadership ({members.length})
              </button>
              {selectedClub && (
                <button
                  type="button"
                  onClick={() => onOpenClub?.(selectedClub.slug)}
                  className="ec-btn-sm"
                >
                  Open Public Page
                </button>
              )}
            </div>
          </div>
        </section>

        {notice && <div className="ec-banner ec-banner--success" role="status">{notice}</div>}
        {error && <div className="ec-banner ec-banner--error" role="alert">{error}</div>}

        {activeTab === 'website' && selectedClubId && (
          <section style={{ display: 'grid', gap: 14 }}>
            <div className="account-panel" style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <h2 className="title" style={{ fontSize: 26 }}>Template & Metadata</h2>
                  <StatusBadge status={publishedAt ? 'PUBLISHED' : 'DRAFT'} />
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button type="button" onClick={() => setShowPreview((p) => !p)} className="ec-btn-sm">
                    <Eye size={14} /> {showPreview ? 'Hide Preview' : 'Preview'}
                  </button>
                  <button type="button" disabled={Boolean(busyKey)} onClick={handleSaveDraft} className="ec-btn-sm">
                    <Save size={14} /> {busyKey === 'save-draft' ? 'Saving...' : 'Save Draft'}
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyKey)}
                    onClick={handlePublishWebsite}
                    className="ec-btn-sm"
                    style={{ backgroundColor: '#135c31', borderColor: '#135c31', color: '#ffffff' }}
                  >
                    <Rocket size={14} /> {busyKey === 'publish-site' ? 'Publishing...' : 'Publish'}
                  </button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
                <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                  <span>Approved Template</span>
                  <select value={templateKey} onChange={(e) => setTemplateKey(e.target.value)} className="ec-select">
                    {CLUB_TEMPLATE_KEYS.map((k) => (
                      <option key={k} value={k}>{k.toUpperCase()}</option>
                    ))}
                  </select>
                </label>
                <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                  <span>Cover Image URL (Optional)</span>
                  <input type="url" value={coverImageUrl} onChange={(e) => setCoverImageUrl(e.target.value)} placeholder="https://..." className="ec-input" />
                </label>
                <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                  <span>Contact Email (Optional)</span>
                  <input type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} placeholder="club@estin.dz" className="ec-input" />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
                {['instagram', 'linkedin', 'github'].map((platform) => (
                  <label key={platform} style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                    <span>{platform[0].toUpperCase() + platform.slice(1)} URL</span>
                    <input
                      type="url"
                      value={socialLinks[platform] || ''}
                      onChange={(e) => setSocialLinks((prev) => ({ ...prev, [platform]: e.target.value }))}
                      placeholder="https://..."
                      className="ec-input"
                    />
                  </label>
                ))}
              </div>
            </div>

            {websiteErrors.length > 0 && (
              <div className="ec-banner ec-banner--error" role="alert">
                <ul style={{ paddingLeft: 18, listStyle: 'disc' }}>
                  {websiteErrors.map((msg) => <li key={msg}>{msg}</li>)}
                </ul>
              </div>
            )}

            <div className="account-panel" style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <h2 className="title" style={{ fontSize: 26 }}>Sections ({sections.length})</h2>
                <button
                  type="button"
                  onClick={() => setSections((prev) => [...prev, createEmptyWebsiteSection(prev.length)])}
                  className="ec-btn-sm"
                >
                  <Plus size={14} /> Add Section
                </button>
              </div>

              {sections.length === 0 ? (
                <p style={{ fontSize: 14, opacity: 0.78 }}>
                  No custom sections yet. Newly created clubs display a minimal white page with logo and name until published.
                </p>
              ) : (
                sections.map((sec, idx) => (
                  <div
                    key={sec.id || idx}
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      border: '1px solid var(--c9)',
                      backgroundColor: '#f8f9ff',
                      display: 'grid',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <strong style={{ fontSize: 13 }}>Section {idx + 1} · {sec.type}</strong>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        <button type="button" aria-label="Move section up" disabled={idx === 0} onClick={() => setSections((prev) => reorderItems(prev, idx, idx - 1))} className="ec-btn-sm"><ArrowUp size={13} /></button>
                        <button type="button" aria-label="Move section down" disabled={idx === sections.length - 1} onClick={() => setSections((prev) => reorderItems(prev, idx, idx + 1))} className="ec-btn-sm"><ArrowDown size={13} /></button>
                        <button type="button" onClick={() => updateSection(idx, { visible: !sec.visible })} className="ec-btn-sm">
                          {sec.visible ? <><Eye size={13} /> Visible</> : <><EyeOff size={13} /> Hidden</>}
                        </button>
                        <button type="button" onClick={() => setSections((prev) => prev.filter((_, i) => i !== idx))} className="ec-btn-sm" style={{ borderColor: '#9c231b', color: '#9c231b' }}>
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8 }}>
                      <select value={sec.type} onChange={(e) => updateSection(idx, { type: e.target.value })} className="ec-select">
                        {WEBSITE_SECTION_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                      </select>
                      <input type="text" value={sec.title || ''} onChange={(e) => updateSection(idx, { title: e.target.value })} placeholder="Section title" className="ec-input" />
                      <input type="url" value={sec.image_url || ''} onChange={(e) => updateSection(idx, { image_url: e.target.value })} placeholder="Image URL (optional)" className="ec-input" />
                    </div>
                    <textarea rows={2} value={sec.body || ''} onChange={(e) => updateSection(idx, { body: e.target.value })} placeholder="Section description (plain text, safe rendering)" className="ec-textarea" />
                  </div>
                ))
              )}
            </div>

            {showPreview && (
              <section className="account-panel" aria-label="Safe website preview" style={{ display: 'grid', gap: 14, backgroundColor: '#ffffff' }}>
                <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', opacity: 0.65 }}>
                  Safe Draft Preview · Template: {templateKey.toUpperCase()}
                </div>
                <h2 className="title" style={{ fontSize: 32 }}>{selectedClub?.name}</h2>
                {sections.filter((s) => s.visible).map((s) => (
                  <article key={s.id} style={{ padding: 14, borderRadius: 10, border: '1px solid var(--c9)', display: 'grid', gap: 6 }}>
                    <h3 style={{ fontSize: 18, fontWeight: 800 }}>{s.title}</h3>
                    {s.body && <p style={{ fontSize: 14, lineHeight: 1.55, opacity: 0.86 }}>{s.body}</p>}
                  </article>
                ))}
              </section>
            )}
          </section>
        )}

        {activeTab === 'leadership' && selectedClubId && (
          <section style={{ display: 'grid', gap: 14 }}>
            <form onSubmit={handleSaveMember} className="account-panel" style={{ display: 'grid', gap: 12 }}>
              <h2 className="title" style={{ fontSize: 26 }}>
                {editingMemberId ? 'Edit Leadership Member' : 'Add Leadership Member'}
              </h2>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 }}>
                <input type="text" placeholder="Full name *" value={memberDraft.fullName} onChange={(e) => setMemberDraft((p) => ({ ...p, fullName: e.target.value }))} className="ec-input" />
                <input type="text" placeholder="Role title (e.g. President) *" value={memberDraft.roleTitle} onChange={(e) => setMemberDraft((p) => ({ ...p, roleTitle: e.target.value }))} className="ec-input" />
                <select value={memberDraft.roleTier} onChange={(e) => setMemberDraft((p) => ({ ...p, roleTier: e.target.value }))} className="ec-select">
                  {LEADERSHIP_ROLE_TIERS.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
                <input type="url" placeholder="Photo URL (optional)" value={memberDraft.photoUrl} onChange={(e) => setMemberDraft((p) => ({ ...p, photoUrl: e.target.value }))} className="ec-input" />
              </div>
              <textarea rows={2} placeholder="Short bio (optional)" value={memberDraft.bio} onChange={(e) => setMemberDraft((p) => ({ ...p, bio: e.target.value }))} className="ec-textarea" />
              {memberErrors.length > 0 && (
                <div className="ec-banner ec-banner--error" role="alert">
                  <ul style={{ paddingLeft: 18, listStyle: 'disc' }}>{memberErrors.map((m) => <li key={m}>{m}</li>)}</ul>
                </div>
              )}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button type="submit" disabled={Boolean(busyKey)} className="ec-btn-sm" style={{ backgroundColor: '#304ffe', borderColor: '#304ffe', color: '#ffffff' }}>
                  {busyKey === 'save-member' ? 'Saving...' : editingMemberId ? 'Update Member' : 'Add Member'}
                </button>
                {editingMemberId && (
                  <button type="button" onClick={() => { setEditingMemberId(null); setMemberDraft(EMPTY_MEMBER_DRAFT); }} className="ec-btn-sm">
                    Cancel Edit
                  </button>
                )}
              </div>
            </form>

            <div style={{ display: 'grid', gap: 10 }}>
              {members.length === 0 ? (
                <div className="account-panel"><p style={{ fontSize: 14, opacity: 0.78 }}>No leadership members added yet.</p></div>
              ) : (
                members.map((m) => (
                  <article key={m.id} className="account-panel" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                    <div style={{ display: 'grid', gap: 4 }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                        <strong style={{ fontSize: 16 }}>{m.full_name}</strong>
                        <span className="account-badge account-badge--primary">{m.role_tier}</span>
                      </div>
                      <div style={{ fontSize: 13, opacity: 0.8 }}>{m.role_title}</div>
                      {m.bio && <p style={{ fontSize: 13, opacity: 0.78 }}>{m.bio}</p>}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      <button type="button" onClick={() => startEditMember(m)} className="ec-btn-sm">Edit</button>
                      {confirmDeleteId === m.id ? (
                        <>
                          <button type="button" disabled={Boolean(busyKey)} onClick={handleConfirmDeleteMember} className="ec-btn-sm" style={{ backgroundColor: '#9c231b', borderColor: '#9c231b', color: '#ffffff' }}>
                            Confirm Remove
                          </button>
                          <button type="button" onClick={() => setConfirmDeleteId(null)} className="ec-btn-sm">Cancel</button>
                        </>
                      ) : (
                        <button type="button" onClick={() => setConfirmDeleteId(m.id)} className="ec-btn-sm" style={{ borderColor: '#9c231b', color: '#9c231b' }}>
                          Remove
                        </button>
                      )}
                    </div>
                  </article>
                ))
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
