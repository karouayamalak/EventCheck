import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  ClipboardList,
  RefreshCw,
  RotateCcw,
  ScanLine,
  ShieldAlert,
} from 'lucide-react';
import {
  checkInTicket,
  getEventAttendanceStatistics,
  listEventAttendance,
} from '../api/attendance';
import { useAuth } from '../context/AuthContext';
import { usePublicCatalog } from '../context/PublicCatalogContext';
import {
  canAccessAttendance,
  canAccessScanner,
  classifyCheckInOutcome,
  createScanGate,
  getAuthorizedEventsForPermission,
  SCAN_RESULT_OPTIONS,
} from '../context/attendanceHelpers';
import { EventCheckSymbol } from './EventCheckBrand';
import { QrCameraScanner } from './QrCameraScanner';
import { WorkspaceHeader } from './WorkspaceHeader';

const PAGE_LIMIT = 20;

export function ScannerAttendancePage({
  mode = 'scanner',
  onBackHome,
  onNavigateHash,
}) {
  const {
    token,
    isUniversityAdmin,
    isClubManager,
    managedClubs,
    organizerAssignments,
    logout,
  } = useAuth();
  const { scheduleEvents } = usePublicCatalog();

  const isScannerMode = mode === 'scanner';
  const requiredPermission = isScannerMode ? 'SCAN_TICKETS' : 'VIEW_ATTENDANCE';

  const hasAccess = isScannerMode
    ? canAccessScanner({ isUniversityAdmin, isClubManager, organizerAssignments })
    : canAccessAttendance({ isUniversityAdmin, isClubManager, organizerAssignments });

  const authorizedEvents = useMemo(
    () =>
      getAuthorizedEventsForPermission({
        permissionCode: requiredPermission,
        isUniversityAdmin,
        isClubManager,
        managedClubs,
        organizerAssignments,
        publishedEvents: scheduleEvents,
      }),
    [
      requiredPermission,
      isUniversityAdmin,
      isClubManager,
      managedClubs,
      organizerAssignments,
      scheduleEvents,
    ]
  );

  const [selectedEventId, setSelectedEventId] = useState('');
  useEffect(() => {
    if (authorizedEvents.length === 0) {
      setSelectedEventId('');
      return;
    }
    if (!authorizedEvents.some((ev) => ev.id === selectedEventId)) {
      setSelectedEventId(authorizedEvents[0].id);
    }
  }, [authorizedEvents, selectedEventId]);

  // Scanner state
  const scanGateRef = useRef(null);
  if (!scanGateRef.current) {
    scanGateRef.current = createScanGate();
  }
  const [scanPending, setScanPending] = useState(false);
  const [scanOutcome, setScanOutcome] = useState(null);
  const [scanApiError, setScanApiError] = useState(null);
  const [awaitingReset, setAwaitingReset] = useState(false);

  useEffect(() => {
    scanGateRef.current.resetForNextScan();
    setScanOutcome(null);
    setScanApiError(null);
    setAwaitingReset(false);
  }, [selectedEventId, isScannerMode]);

  const submitScan = useCallback(
    async (rawQrToken, { isManual = false } = {}) => {
      if (!selectedEventId || !token) return;
      if (isManual) {
        scanGateRef.current.resetForNextScan();
      }
      if (!scanGateRef.current.begin(rawQrToken)) {
        return;
      }

      setScanPending(true);
      setScanApiError(null);
      try {
        const res = await checkInTicket(token, selectedEventId, rawQrToken);
        setScanOutcome(classifyCheckInOutcome(res));
      } catch (err) {
        if (err?.isUnauthorized || err?.status === 401) {
          logout();
          return;
        }
        setScanOutcome(null);
        setScanApiError(err?.message || 'Unable to verify QR ticket.');
      } finally {
        scanGateRef.current.complete();
        setScanPending(false);
        setAwaitingReset(true);
      }
    },
    [selectedEventId, token, logout]
  );

  const handleResetScanGate = () => {
    scanGateRef.current.resetForNextScan();
    setScanOutcome(null);
    setScanApiError(null);
    setAwaitingReset(false);
  };

  // Attendance state
  const [stats, setStats] = useState(null);
  const [logsData, setLogsData] = useState({ total: 0, limit: PAGE_LIMIT, offset: 0, items: [] });
  const [scanFilter, setScanFilter] = useState('');
  const [offset, setOffset] = useState(0);
  const [attLoading, setAttLoading] = useState(false);
  const [attError, setAttError] = useState(null);

  useEffect(() => {
    setOffset(0);
  }, [selectedEventId, scanFilter]);

  const loadAttendance = useCallback(async () => {
    if (isScannerMode || !hasAccess || !selectedEventId || !token) return;
    setAttLoading(true);
    setAttError(null);
    try {
      const [statsRes, logsRes] = await Promise.all([
        getEventAttendanceStatistics(token, selectedEventId),
        listEventAttendance(token, selectedEventId, {
          scanResult: scanFilter || undefined,
          limit: PAGE_LIMIT,
          offset,
        }),
      ]);
      setStats(statsRes);
      setLogsData(logsRes);
    } catch (err) {
      if (err?.isUnauthorized || err?.status === 401) {
        logout();
        return;
      }
      setAttError(err?.message || 'Unable to load attendance data.');
    } finally {
      setAttLoading(false);
    }
  }, [isScannerMode, hasAccess, selectedEventId, token, scanFilter, offset, logout]);

  useEffect(() => {
    loadAttendance();
  }, [loadAttendance]);

  if (!hasAccess) {
    return (
      <div className="account-shell">
        <WorkspaceHeader onBackHome={onBackHome} onNavigate={onNavigateHash} />
        <main className="account-container" style={{ maxWidth: 640, margin: '0 auto', width: '100%' }}>
          <div className="account-panel">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#E44A42' }}>
              <ShieldAlert size={22} />
              <span className="account-badge">403 · Forbidden</span>
            </div>
            <h1 className="title" style={{ fontSize: 36 }}>
              {isScannerMode ? 'Scanner Access Required' : 'Attendance Access Required'}
            </h1>
            <p style={{ lineHeight: 1.5, opacity: 0.85 }}>
              {isScannerMode
                ? 'You do not hold SCAN_TICKETS permission, active club manager scope, or UNIVERSITY_ADMIN privileges.'
                : 'You do not hold VIEW_ATTENDANCE permission, active club manager scope, or UNIVERSITY_ADMIN privileges.'}
            </p>
            <div>
              <button
                type="button"
                onClick={() => onNavigateHash?.('#account')}
                className="account-action-btn"
              >
                Return to Account Overview
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const canAlsoViewOther = isScannerMode
    ? canAccessAttendance({ isUniversityAdmin, isClubManager, organizerAssignments })
    : canAccessScanner({ isUniversityAdmin, isClubManager, organizerAssignments });

  return (
    <div className="account-shell">
      <WorkspaceHeader onBackHome={onBackHome} onNavigate={onNavigateHash}>
        {canAlsoViewOther && (
          <button
            type="button"
            onClick={() => onNavigateHash?.(isScannerMode ? '#attendance' : '#scanner')}
            className="account-action-btn"
          >
            {isScannerMode ? <ClipboardList size={14} /> : <ScanLine size={14} />}
            <span>{isScannerMode ? 'Attendance Logs' : 'QR Scanner'}</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => onNavigateHash?.('#account')}
          className="account-action-btn"
        >
          Account
        </button>
      </WorkspaceHeader>

      <main className="account-container">
        <section style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <EventCheckSymbol size={28} arcColor="#10164f" barColor="#304ffe" />
            <span className="account-badge account-badge--primary">
              {isScannerMode ? 'SCAN_TICKETS' : 'VIEW_ATTENDANCE'}
            </span>
          </div>
          <h1 className="title" style={{ fontSize: 'clamp(38px, 5vw, 68px)' }}>
            {isScannerMode ? 'DOOR QR CHECK-IN' : 'EVENT ATTENDANCE'}
          </h1>
        </section>

        <section className="account-panel">
          <label style={{ display: 'grid', gap: 8, maxWidth: 520 }}>
            <span style={{ fontFamily: 'var(--font-tech)', fontSize: 12, fontWeight: 700, textTransform: 'uppercase' }}>
              Select Authorized Event
            </span>
            {authorizedEvents.length === 0 ? (
              <div style={{ fontSize: 14, opacity: 0.8 }}>
                No authorized {isScannerMode ? 'published ' : ''}events were found for your current
                role scope.
              </div>
            ) : (
              <select
                value={selectedEventId}
                onChange={(e) => setSelectedEventId(e.target.value)}
                style={{
                  padding: '11px 14px',
                  borderRadius: 8,
                  border: '1px solid var(--c9)',
                  fontFamily: 'inherit',
                  fontSize: 14,
                  fontWeight: 600,
                  color: 'var(--c1)',
                }}
              >
                {authorizedEvents.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title} ({ev.status})
                  </option>
                ))}
              </select>
            )}
          </label>
        </section>

        {selectedEventId && isScannerMode && (
          <section style={{ display: 'grid', gap: 18 }}>
            <QrCameraScanner
              disabled={!selectedEventId}
              paused={scanPending}
              onDetectToken={(tok) => submitScan(tok, { isManual: false })}
              onManualSubmit={(tok) => submitScan(tok, { isManual: true })}
            />

            {scanApiError && (
              <div className="auth-banner auth-banner--error" style={{ color: '#9c231b' }} role="alert">
                {scanApiError}
              </div>
            )}

            {scanOutcome && (
              <div
                role="status"
                style={{
                  padding: 18,
                  borderRadius: 12,
                  border: '1px solid var(--c9)',
                  backgroundColor:
                    scanOutcome.tone === 'success'
                      ? '#e6f6ec'
                      : scanOutcome.tone === 'warning'
                        ? '#fff7d6'
                        : '#fdecea',
                  color:
                    scanOutcome.tone === 'success'
                      ? '#135c31'
                      : scanOutcome.tone === 'warning'
                        ? '#735100'
                        : '#9c231b',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div style={{ display: 'grid', gap: 4 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800 }}>
                    {scanOutcome.tone === 'success' ? (
                      <CheckCircle2 size={18} />
                    ) : (
                      <ShieldAlert size={18} />
                    )}
                    <span>{scanOutcome.title}</span>
                  </div>
                  <div style={{ fontSize: 14 }}>{scanOutcome.detail}</div>
                </div>

                {awaitingReset && (
                  <button
                    type="button"
                    onClick={handleResetScanGate}
                    className="account-action-btn"
                  >
                    <RotateCcw size={14} /> Scan Next Ticket
                  </button>
                )}
              </div>
            )}
          </section>
        )}

        {selectedEventId && !isScannerMode && (
          <section style={{ display: 'grid', gap: 20 }}>
            {attError && (
              <div className="auth-banner auth-banner--error" style={{ color: '#9c231b' }} role="alert">
                {attError}
              </div>
            )}

            {stats && (
              <div className="account-grid" aria-label="Attendance Statistics">
                <article className="account-panel account-panel--accent">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                    <BarChart3 size={18} color="#304ffe" /> Checked In
                  </div>
                  <div className="title" style={{ fontSize: 44 }}>
                    {stats.checked_in_count} / {stats.total_active_tickets}
                  </div>
                  <div style={{ fontSize: 13 }}>
                    Attendance Rate: <strong>{(stats.attendance_rate * 100).toFixed(1)}%</strong>
                  </div>
                </article>

                <article className="account-panel">
                  <div style={{ fontWeight: 700 }}>Ticket Breakdown</div>
                  <div style={{ display: 'grid', gap: 4, fontSize: 14 }}>
                    <div>Valid (Not Yet Scanned): {stats.valid_tickets}</div>
                    <div>Used (Checked In): {stats.used_tickets}</div>
                    <div>Cancelled: {stats.cancelled_tickets}</div>
                    <div>Expired: {stats.expired_tickets}</div>
                  </div>
                </article>

                <article className="account-panel">
                  <div style={{ fontWeight: 700 }}>Scan Attempts by Outcome</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {Object.entries(stats.scan_counts || {}).length === 0 ? (
                      <span style={{ fontSize: 13, opacity: 0.75 }}>No scan attempts yet.</span>
                    ) : (
                      Object.entries(stats.scan_counts || {}).map(([code, count]) => (
                        <span key={code} className="account-badge">
                          {code}: {count}
                        </span>
                      ))
                    )}
                  </div>
                </article>
              </div>
            )}

            <article className="account-panel">
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <h2 className="title" style={{ fontSize: 28 }}>
                  Attendance Logs ({logsData.total})
                </h2>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  <select
                    value={scanFilter}
                    onChange={(e) => setScanFilter(e.target.value)}
                    aria-label="Filter logs by scan result"
                    style={{
                      padding: '8px 12px',
                      borderRadius: 8,
                      border: '1px solid var(--c9)',
                      fontFamily: 'inherit',
                      fontSize: 13,
                      color: 'var(--c1)',
                    }}
                  >
                    <option value="">All Outcomes</option>
                    {SCAN_RESULT_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={attLoading}
                    onClick={loadAttendance}
                    className="account-action-btn"
                  >
                    <RefreshCw size={14} /> Refresh
                  </button>
                </div>
              </div>

              {attLoading && logsData.items.length === 0 ? (
                <p style={{ opacity: 0.78 }}>Loading attendance logs...</p>
              ) : logsData.items.length === 0 ? (
                <p style={{ opacity: 0.78 }}>No scan logs match the current filter.</p>
              ) : (
                <>
                  <div className="ec-att-table" style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                      <thead>
                        <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--c9)' }}>
                          <th style={{ padding: '10px 8px' }}>Result</th>
                          <th style={{ padding: '10px 8px' }}>Holder</th>
                          <th style={{ padding: '10px 8px' }}>Scanned At</th>
                          <th style={{ padding: '10px 8px' }}>Note</th>
                        </tr>
                      </thead>
                      <tbody>
                        {logsData.items.map((item) => (
                          <tr key={item.id} style={{ borderBottom: '1px solid rgba(16,22,79,0.08)' }}>
                            <td style={{ padding: '10px 8px' }}>
                              <span className="account-badge">{item.scan_result}</span>
                            </td>
                            <td style={{ padding: '10px 8px' }}>{item.holder_email || '—'}</td>
                            <td style={{ padding: '10px 8px' }}>
                              {new Date(item.scanned_at).toLocaleString()}
                            </td>
                            <td style={{ padding: '10px 8px', opacity: 0.85 }}>
                              {item.rejection_reason || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="ec-att-cards" aria-label="Attendance logs mobile view">
                    {logsData.items.map((item) => (
                      <div key={item.id} className="ec-att-card">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span className="account-badge">{item.scan_result}</span>
                          <span style={{ fontSize: 11, opacity: 0.75 }}>
                            {new Date(item.scanned_at).toLocaleString()}
                          </span>
                        </div>
                        <div style={{ fontWeight: 700, wordBreak: 'break-word' }}>
                          {item.holder_email || '—'}
                        </div>
                        {item.rejection_reason && (
                          <div style={{ fontSize: 12, opacity: 0.85 }}>{item.rejection_reason}</div>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, opacity: 0.75 }}>
                  Showing {logsData.items.length} of {logsData.total}
                </span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    disabled={offset === 0 || attLoading}
                    onClick={() => setOffset((v) => Math.max(0, v - PAGE_LIMIT))}
                    className="account-action-btn"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={offset + PAGE_LIMIT >= logsData.total || attLoading}
                    onClick={() => setOffset((v) => v + PAGE_LIMIT)}
                    className="account-action-btn"
                  >
                    Next
                  </button>
                </div>
              </div>
            </article>
          </section>
        )}
      </main>
    </div>
  );
}
