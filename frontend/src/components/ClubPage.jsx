import React, { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronDown,
  CloudSun,
  MapPin,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Ticket,
  Users,
  X,
} from 'lucide-react';
import { usePublicCatalog } from '../context/PublicCatalogContext';
import { EventCheckLogo, EventCheckSymbol } from './EventCheckBrand';
import { EventWeatherBadge } from './EventWeatherBadge';
import { ScrlText } from './ScrlText';
import { TicketReservationPanel } from './TicketReservationPanel';
import { LdcClubPage } from './LdcClubPage';
import { OrigoClubPage } from './OricoClubPage';
import { NexusClubPage } from './NexusClubPage';
import { RasaClubPage } from './RasaClubPage';
import { MinimalClubPage } from './MinimalClubPage';

/**
 * Generates a deterministic crisp SVG QR matrix from a ticketId string.
 */
function DeterministicQrSvg({ seed, fg = '#10164f', bg = '#ffffff', size = 112 }) {
  const grid = 15;
  const cells = [];
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const isFinder = (r, c) =>
    (r < 5 && c < 5) || (r < 5 && c >= grid - 5) || (r >= grid - 5 && c < 5);

  for (let r = 0; r < grid; r++) {
    for (let c = 0; c < grid; c++) {
      if (isFinder(r, c)) continue;
      const bit = ((hash >>> ((r * grid + c) % 24)) ^ (r * 7 + c * 13)) & 1;
      if (bit === 1) {
        cells.push(<rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill={fg} />);
      }
    }
  }

  const renderFinder = (ox, oy) => (
    <g key={`f-${ox}-${oy}`}>
      <rect x={ox} y={oy} width={5} height={5} rx={0.6} fill={fg} />
      <rect x={ox + 1} y={oy + 1} width={3} height={3} rx={0.3} fill={bg} />
      <rect x={ox + 2} y={oy + 2} width={1} height={1} fill={fg} />
    </g>
  );

  return (
    <svg
      width={size}
      height={size}
      viewBox={`-1 -1 ${grid + 2} ${grid + 2}`}
      style={{ backgroundColor: bg, borderRadius: 10, display: 'block', flexShrink: 0 }}
    >
      {renderFinder(0, 0)}
      {renderFinder(grid - 5, 0)}
      {renderFinder(0, grid - 5)}
      {cells}
    </svg>
  );
}

/**
 * Per-Club Signature Interactive Canvas (Neural Net for SOAI, Radar for Nexus, Contours for LDC, etc.)
 */
function ClubSignatureBackdrop({ slug, accent, secondary }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let raf = 0;
    let t = 0;

    const nodes = Array.from({ length: 26 }, (_, i) => ({
      x: ((i * 73) % 100) / 100,
      y: ((i * 41) % 100) / 100,
      vx: (((i % 5) - 2) * 0.00045) || 0.0003,
      vy: ((((i + 2) % 5) - 2) * 0.00045) || -0.00025,
    }));

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(r.width * dpr));
      canvas.height = Math.max(1, Math.floor(r.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const draw = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      t += 0.015;
      ctx.clearRect(0, 0, w, h);

      if (slug === 'soai' || slug === 'bytecraft') {
        // Neural network / Engineering node constellation
        nodes.forEach((n) => {
          n.x = (n.x + n.vx + 1) % 1;
          n.y = (n.y + n.vy + 1) % 1;
        });

        ctx.lineWidth = 1.1;
        for (let i = 0; i < nodes.length; i++) {
          for (let j = i + 1; j < nodes.length; j++) {
            const dx = (nodes[i].x - nodes[j].x) * w;
            const dy = (nodes[i].y - nodes[j].y) * h;
            const dist = Math.hypot(dx, dy);
            if (dist < 190) {
              ctx.strokeStyle = accent;
              ctx.globalAlpha = (1 - dist / 190) * 0.28;
              ctx.beginPath();
              ctx.moveTo(nodes[i].x * w, nodes[i].y * h);
              ctx.lineTo(nodes[j].x * w, nodes[j].y * h);
              ctx.stroke();
            }
          }
        }
        ctx.globalAlpha = 0.55;
        nodes.forEach((n, idx) => {
          ctx.fillStyle = idx % 3 === 0 ? secondary || accent : accent;
          ctx.beginPath();
          ctx.arc(n.x * w, n.y * h, idx % 4 === 0 ? 3.5 : 2, 0, Math.PI * 2);
          ctx.fill();
        });
      } else if (slug === 'ldc' || slug === 'toucan') {
        // Flowing topographic contour waves / creative arcs
        ctx.lineWidth = 2;
        for (let i = 0; i < 6; i++) {
          ctx.strokeStyle = i % 2 === 0 ? accent : secondary || accent;
          ctx.globalAlpha = 0.14;
          ctx.beginPath();
          const y0 = h * (0.2 + i * 0.13);
          for (let x = 0; x <= w; x += 24) {
            const y = y0 + Math.sin(x * 0.005 + t + i) * 32 + Math.cos(x * 0.01 - t) * 14;
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      } else {
        // Nexus cyber radar / Flame kinetic pulse rings
        const cx = w * 0.72;
        const cy = h * 0.48;
        for (let r = 0; r < 5; r++) {
          const radius = ((t * 45 + r * 95) % 460) + 40;
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1.6;
          ctx.globalAlpha = Math.max(0, 0.25 * (1 - radius / 500));
          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [slug, accent, secondary]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
      }}
    />
  );
}

export function ClubPage({ clubSlug, onBack, onSelectClub, onOpenLogin, onOpenPasses, onOpenTeams }) {
  const { clubs, loading, error, reload, getClubBySlug } = usePublicCatalog();

  if (loading && clubs.length === 0) {
    return (
      <div className="auth-page">
        <header className="auth-topbar">
          <button type="button" onClick={onBack} className="auth-back-btn">
            <ArrowLeft size={16} />
            <ScrlText>Back to EventCheck</ScrlText>
          </button>
          <EventCheckLogo variant="dark" height={28} />
        </header>
        <main className="account-container" style={{ placeItems: 'center', flex: 1 }}>
          <div style={{ display: 'grid', gap: 12, justifyItems: 'center', textAlign: 'center' }}>
            <EventCheckSymbol size={36} arcColor="#10164f" barColor="#304ffe" />
            <div className="title" style={{ fontSize: 32 }}>
              Loading Club Directory
            </div>
            <p style={{ opacity: 0.75 }}>Fetching active club details and published events...</p>
          </div>
        </main>
      </div>
    );
  }

  if (error) {
    return (
      <div className="auth-page">
        <header className="auth-topbar">
          <button type="button" onClick={onBack} className="auth-back-btn">
            <ArrowLeft size={16} />
            <ScrlText>Back to EventCheck</ScrlText>
          </button>
          <EventCheckLogo variant="dark" height={28} />
        </header>
        <main className="account-container" style={{ maxWidth: 640, margin: '0 auto', width: '100%' }}>
          <div className="account-panel">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#E44A42' }}>
              <AlertTriangle size={22} />
              <span className="account-badge">Directory Unavailable</span>
            </div>
            <h1 className="title" style={{ fontSize: 34 }}>
              Unable to Load Club Page
            </h1>
            <p style={{ lineHeight: 1.5, opacity: 0.85 }}>{error}</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <button type="button" onClick={reload} className="account-action-btn">
                <RefreshCw size={15} /> Retry
              </button>
              <button type="button" onClick={onBack} className="account-action-btn">
                <ArrowLeft size={15} /> Back to EventCheck
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const resolvedClub = getClubBySlug(clubSlug);
  const normalized = String(clubSlug || '').toLowerCase();
  const bespokeClubProp = resolvedClub.isUnknownClub ? undefined : resolvedClub;

  // Always render authentic bespoke club pages even when missing from the live backend directory.
  if (normalized === 'ldc') {
    return (
      <LdcClubPage
        club={bespokeClubProp}
        allClubs={clubs}
        onBack={onBack}
        onSelectClub={onSelectClub}
      />
    );
  }
  if (normalized === 'toucan' || normalized === 'origo') {
    return (
      <OrigoClubPage
        club={bespokeClubProp}
        allClubs={clubs}
        onBack={onBack}
        onSelectClub={onSelectClub}
      />
    );
  }
  if (normalized === 'nexus') {
    return (
      <NexusClubPage
        club={bespokeClubProp}
        allClubs={clubs}
        onBack={onBack}
        onSelectClub={onSelectClub}
      />
    );
  }
  if (normalized === 'flame' || normalized === 'rasa') {
    return (
      <RasaClubPage
        club={bespokeClubProp}
        allClubs={clubs}
        onBack={onBack}
        onSelectClub={onSelectClub}
      />
    );
  }

  // Newly created clubs without a bespoke template or legacy showcase theme render the minimal white page.
  if (
    resolvedClub.isUnknownClub &&
    normalized !== 'soai' &&
    normalized !== 'bytecraft' &&
    !resolvedClub.website_published_at &&
    resolvedClub.template_key !== 'default'
  ) {
    return <MinimalClubPage club={resolvedClub} onBack={onBack} />;
  }

  return (
    <DefaultClubPage
      clubSlug={clubSlug}
      club={resolvedClub}
      allClubs={clubs}
      onBack={onBack}
      onSelectClub={onSelectClub}
      onOpenLogin={onOpenLogin}
      onOpenPasses={onOpenPasses}
      onOpenTeams={onOpenTeams}
    />
  );
}

function DefaultClubPage({
  clubSlug,
  club: propClub,
  allClubs = [],
  onBack,
  onSelectClub,
  onOpenLogin,
  onOpenPasses,
  onOpenTeams,
}) {
  const club = propClub;
  const t = club.theme;

  const heroRef = useRef(null);
  const [filter, setFilter] = useState('upcoming');
  const [expandedEventId, setExpandedEventId] = useState(null);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [registeredTickets, setRegisteredTickets] = useState({});
  const [showMyPasses, setShowMyPasses] = useState(false);
  const [scanNotice, setScanNotice] = useState(null);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [teamName, setTeamName] = useState('');
  const [teammates, setTeammates] = useState('');

  // Crisp GSAP entrance animation whenever switching clubs
  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from('.club-hero-reveal', {
        y: 36,
        opacity: 0,
        duration: 0.7,
        stagger: 0.08,
        ease: 'power3.out',
      });
      gsap.from('.club-logo-pedestal', {
        scale: 0.88,
        opacity: 0,
        duration: 0.75,
        ease: 'power3.out',
      });
    }, heroRef);
    return () => ctx.revert();
  }, [club.slug]);

  const upcomingEvents = club.events.filter((e) => e.status === 'upcoming');
  const pastEvents = club.events.filter((e) => e.status === 'past');
  const filteredEvents =
    filter === 'all' ? club.events : filter === 'upcoming' ? upcomingEvents : pastEvents;

  const totalOpenSeats = upcomingEvents.reduce(
    (acc, ev) => acc + Math.max(0, ev.seatsTotal - ev.seatsTaken),
    0
  );
  const outdoorEvent = upcomingEvents.find((e) => e.outdoor && e.forecast);
  const myClubTickets = Object.values(registeredTickets).filter(
    (tk) => tk.clubSlug === club.slug
  );

  const openRegistration = (ev) => {
    setSelectedEvent(ev);
    setScanNotice(null);
    setFullName('');
    setEmail('');
    setTeamName('');
    setTeammates('');
  };

  const handleRegister = (e) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim() || !selectedEvent) return;

    const isTeam = selectedEvent.mode === 'TEAM';
    const ticketId = `EC-${club.shortName.slice(0, 3)}-${Math.floor(100000 + Math.random() * 900000)}`;

    setRegisteredTickets((prev) => ({
      ...prev,
      [selectedEvent.id]: {
        ticketId,
        clubSlug: club.slug,
        clubName: club.name,
        event: selectedEvent,
        holder: fullName.trim(),
        email: email.trim(),
        teamName: isTeam ? teamName.trim() || 'Campus Squad' : null,
        teammates: isTeam ? teammates.trim() : null,
        state: isTeam ? 'PENDING_APPROVAL' : 'VALID',
        checkedInAt: null,
      },
    }));
    setScanNotice(null);
  };

  // Interactive UML Door Check-In Scan Simulator (VALID -> USED, repeat -> 409 Conflict)
  const simulateDoorScan = (eventId) => {
    const tk = registeredTickets[eventId];
    if (!tk) return;
    if (tk.state === 'VALID') {
      const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setRegisteredTickets((prev) => ({
        ...prev,
        [eventId]: { ...tk, state: 'USED', checkedInAt: nowTime },
      }));
      setScanNotice({
        type: 'success',
        text: `200 OK · Entry Granted! Atomic transition VALID → USED recorded at ${nowTime}.`,
      });
    } else if (tk.state === 'USED') {
      setScanNotice({
        type: 'conflict',
        text: `409 Conflict · Already scanned at ${tk.checkedInAt}. Repeat entry rejected.`,
      });
    }
  };

  const currentTicket = selectedEvent ? registeredTickets[selectedEvent.id] : null;

  return (
    <div
      ref={heroRef}
      style={{
        minHeight: '100vh',
        backgroundColor: t.bg,
        color: t.text,
        transition: 'background-color 0.35s ease, color 0.35s ease',
        overflowX: 'hidden',
      }}
    >
      {/* Editorial Sticky Header */}
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 60,
          backgroundColor: t.isLight ? 'rgba(255,255,255,0.9)' : 'rgba(10, 14, 22, 0.86)',
          backdropFilter: 'blur(12px)',
          borderBottom: `1px solid ${t.cardBorder}`,
        }}
      >
        <div
          className="wrapper"
          style={{
            minHeight: 72,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            paddingTop: 10,
            paddingBottom: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
            <button
              type="button"
              onClick={onBack}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '9px 16px',
                borderRadius: 999,
                border: `1px solid ${t.cardBorder}`,
                fontWeight: 700,
                fontSize: 13,
              }}
            >
              <ArrowLeft size={16} />
              <ScrlText>EventCheck</ScrlText>
            </button>

            <EventCheckLogo variant={t.isLight ? 'dark' : 'light'} height={22} />
          </div>

          <button
            type="button"
            onClick={() => setShowMyPasses(true)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 18px',
              borderRadius: 999,
              backgroundColor: t.accent,
              color: t.accentText,
              fontWeight: 700,
              fontSize: 13,
            }}
          >
            <Ticket size={15} />
            <ScrlText>{`My Passes (${myClubTickets.length})`}</ScrlText>
          </button>
        </div>
      </header>

      {/* Visual Club Switcher Rail */}
      <div
        style={{
          borderBottom: `1px solid ${t.cardBorder}`,
          overflowX: 'auto',
          WebkitOverflowScrolling: 'touch',
        }}
      >
        <div
          className="wrapper"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            paddingTop: 12,
            paddingBottom: 12,
            width: 'max-content',
            minWidth: '100%',
          }}
        >
          <span
            style={{
              fontFamily: 'Space Grotesk',
              fontSize: 11,
              fontWeight: 700,
              opacity: 0.6,
              letterSpacing: '0.08em',
            }}
          >
            CAMPUS CLUBS:
          </span>
          {allClubs.map((c) => {
            const active = c.slug === club.slug;
            return (
              <button
                key={c.slug}
                type="button"
                onClick={() => {
                  setSelectedEvent(null);
                  setExpandedEventId(null);
                  setFilter('upcoming');
                  onSelectClub(c.slug);
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '6px 14px',
                  borderRadius: 999,
                  backgroundColor: active ? t.accent : 'transparent',
                  color: active ? t.accentText : t.text,
                  border: `1px solid ${active ? t.accent : t.cardBorder}`,
                  fontSize: 12,
                  fontWeight: 700,
                  whiteSpace: 'nowrap',
                  transition: 'transform 0.2s ease',
                }}
              >
                <img src={c.logo} alt="" style={{ width: 20, height: 20, objectFit: 'contain' }} />
                {c.shortName}
              </button>
            );
          })}
        </div>
      </div>

      {/* Monumental Editorial Club Hero */}
      <section
        style={{
          position: 'relative',
          background: t.heroGradient,
          borderBottom: `1px solid ${t.cardBorder}`,
          padding: 'clamp(44px, 6vw, 96px) 0 0',
          overflow: 'hidden',
        }}
      >
        <ClubSignatureBackdrop slug={club.slug} accent={t.accent} secondary={t.secondary} />

        <div className="wrapper" style={{ position: 'relative', zIndex: 2 }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
              gap: 'clamp(28px, 4vw, 60px)',
              alignItems: 'center',
            }}
          >
            <div>
              <div
                className="club-hero-reveal"
                style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginBottom: 16 }}
              >
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '6px 12px',
                    borderRadius: 999,
                    backgroundColor: t.badgeBg,
                    color: t.isLight ? t.text : t.accent,
                    fontFamily: 'Space Grotesk',
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: '0.08em',
                  }}
                >
                  <Sparkles size={13} /> {upcomingEvents.length} UPCOMING · FREE REGISTRATION
                </span>
                <span
                  style={{
                    padding: '6px 12px',
                    borderRadius: 999,
                    border: `1px solid ${t.cardBorder}`,
                    fontSize: 12,
                    fontWeight: 600,
                  }}
                >
                  {club.membersCount}
                </span>
              </div>

              <h1
                className="title club-hero-reveal"
                style={{ fontSize: 'clamp(54px, 8.2vw, 146px)', lineHeight: 0.86 }}
              >
                {club.name}
              </h1>

              <p
                className="club-hero-reveal"
                style={{
                  fontSize: 'clamp(17px, 1.35vw, 24px)',
                  fontWeight: 700,
                  marginTop: 18,
                  color: t.isLight ? t.secondary || t.accent : t.accent,
                }}
              >
                {club.tagline}
              </p>

              <p
                className="club-hero-reveal"
                style={{
                  maxWidth: 620,
                  fontSize: 15,
                  lineHeight: 1.6,
                  opacity: 0.84,
                  marginTop: 12,
                }}
              >
                {club.description}
              </p>

              <div
                className="club-hero-reveal"
                style={{ marginTop: 24, display: 'flex', flexWrap: 'wrap', gap: 12 }}
              >
                <a
                  href="#club-events"
                  className="button button__main"
                  style={{ backgroundColor: t.accent, color: t.accentText, height: 54 }}
                >
                  <span className="button-text">Explore Upcoming Events</span>
                </a>
                <button
                  type="button"
                  onClick={() => setShowMyPasses(true)}
                  style={{
                    height: 54,
                    padding: '0 24px',
                    borderRadius: 14,
                    border: `1px solid ${t.cardBorder}`,
                    fontWeight: 700,
                    fontSize: 14,
                  }}
                >
                  <ScrlText>View My QR Passes</ScrlText>
                </button>
              </div>
            </div>

            {/* Rotating Architectural Wheel + Floating Club Emblem Showcase */}
            <div
              className="club-logo-pedestal"
              style={{
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: 'clamp(280px, 28vw, 420px)',
              }}
            >
              <img
                src="/assets/svg/eventcheck-wheel.svg"
                alt=""
                className="club-wheel-spin"
                style={{
                  position: 'absolute',
                  width: 'min(390px, 84vw)',
                  opacity: t.isLight ? 0.14 : 0.2,
                  filter: t.isLight ? 'none' : 'brightness(0) invert(1)',
                  pointerEvents: 'none',
                }}
              />

              <div
                style={{
                  position: 'relative',
                  width: 'min(260px, 62vw)',
                  aspectRatio: '1 / 1',
                  borderRadius: 32,
                  backgroundColor: t.isLight ? '#FFFFFF' : 'rgba(255,255,255,0.08)',
                  backdropFilter: 'blur(16px)',
                  border: `1.5px solid ${t.cardBorder}`,
                  boxShadow: '0 32px 68px rgba(0, 0, 0, 0.25)',
                  padding: 32,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <img
                  src={club.logo}
                  alt={club.name}
                  style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                />
              </div>
            </div>
          </div>

          {/* 4-Cell Editorial Club Telemetry Strip */}
          <div
            className="club-telemetry-grid"
            style={{
              marginTop: 'clamp(36px, 5vw, 72px)',
              borderTop: `1px solid ${t.cardBorder}`,
              '--club-border': t.cardBorder,
            }}
          >
            {[
              { label: 'NEXT DROP', val: upcomingEvents[0]?.date || 'Coming Soon' },
              { label: 'OPEN SEATS', val: `${totalOpenSeats} Free Passes` },
              { label: 'CLUB LEAD', val: club.manager.split('·')[0].trim() },
              { label: 'CAMPUS BASE', val: club.campusBase || 'Main Campus' },
            ].map((cell) => (
              <div key={cell.label} className="club-telemetry-cell">
                <div
                  style={{
                    fontFamily: 'Space Grotesk',
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: '0.09em',
                    opacity: 0.6,
                  }}
                >
                  {cell.label}
                </div>
                <div className="title" style={{ fontSize: 'clamp(22px, 2vw, 28px)', marginTop: 4 }}>
                  {cell.val}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Outdoor 7-Day Open-Meteo Forecast Strip (automatically shown when club hosts an outdoor event) */}
      {outdoorEvent && (
        <section style={{ padding: '24px 0', borderBottom: `1px solid ${t.cardBorder}` }}>
          <div className="wrapper">
            <div
              style={{
                borderRadius: 16,
                backgroundColor: t.surface,
                border: `1px solid ${t.cardBorder}`,
                padding: '18px 24px',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 18,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: '1 1 280px' }}>
                <CloudSun size={26} color={t.accent} />
                <div style={{ width: '100%' }}>
                  <div style={{ fontSize: 11, fontWeight: 800, color: t.accent, letterSpacing: '0.08em' }}>
                    {outdoorEvent.isLiveApi ? 'OPEN-METEO OUTDOOR EVENT SYNC' : 'OUTDOOR EVENT PREVIEW'}
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>
                    {outdoorEvent.title}
                  </div>
                  {outdoorEvent.isLiveApi ? (
                    <EventWeatherBadge
                      eventId={outdoorEvent.id}
                      isOutdoor={Boolean(outdoorEvent.outdoor)}
                      accentColor={t.accent}
                      backgroundColor="rgba(48, 79, 254, 0.08)"
                      compact
                    />
                  ) : (
                    <div style={{ fontSize: 12, opacity: 0.78, marginTop: 4 }}>
                      Live Open-Meteo forecasts appear automatically for published outdoor events.
                    </div>
                  )}
                </div>
              </div>

              {!outdoorEvent.isLiveApi && Array.isArray(outdoorEvent.forecast) && (
                <div
                  style={{
                    display: 'flex',
                    gap: 10,
                    overflowX: 'auto',
                    maxWidth: '100%',
                    paddingBottom: 4,
                    WebkitOverflowScrolling: 'touch',
                  }}
                >
                  {outdoorEvent.forecast.map((f) => (
                    <div
                      key={f.day}
                      style={{
                        padding: '8px 14px',
                        borderRadius: 10,
                        backgroundColor: t.bg,
                        border: `1px solid ${t.cardBorder}`,
                        textAlign: 'center',
                        minWidth: 68,
                      }}
                    >
                      <div style={{ fontSize: 11, opacity: 0.65, fontWeight: 700 }}>{f.day}</div>
                      <div style={{ fontWeight: 800, fontSize: 14, color: t.accent }}>{f.temp}</div>
                      <div style={{ fontSize: 10, opacity: 0.7 }}>{f.cond}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* World-Cup-Inspired Tiered Club Schedule Rows + Expandable Speakers & Details */}
      <section id="club-events" style={{ padding: 'clamp(48px, 6vw, 90px) 0' }}>
        <div className="wrapper">
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'flex-end',
              justifyContent: 'space-between',
              gap: 18,
              marginBottom: 32,
            }}
          >
            <div>
              <h2 className="title" style={{ fontSize: 'clamp(42px, 5.5vw, 92px)' }}>
                {club.shortName} SCHEDULE
              </h2>
              <p style={{ fontSize: 14, opacity: 0.72, marginTop: 6 }}>
                Reserve instant QR passes for individual talks, or submit a team application for
                club hackathons.
              </p>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {[
                { key: 'upcoming', label: `Upcoming (${upcomingEvents.length})` },
                { key: 'all', label: `All (${club.events.length})` },
                { key: 'past', label: `Past (${pastEvents.length})` },
              ].map((tab) => {
                const active = filter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setFilter(tab.key)}
                    style={{
                      padding: '10px 18px',
                      borderRadius: 999,
                      backgroundColor: active ? t.accent : t.surface,
                      color: active ? t.accentText : t.text,
                      border: `1px solid ${active ? t.accent : t.cardBorder}`,
                      fontWeight: 700,
                      fontSize: 13,
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'grid', gap: 12 }}>
            {filteredEvents.map((ev, idx) => {
              const registered = registeredTickets[ev.id];
              const isPast = ev.status === 'past';
              const isTeam = ev.mode === 'TEAM';
              const taken = ev.seatsTaken + (registered ? 1 : 0);
              const seatsLeft = Math.max(0, ev.seatsTotal - taken);
              const expanded = expandedEventId === ev.id;

              const rowBg = isPast
                ? t.surface
                : isTeam
                  ? t.accent
                  : idx === 0
                    ? t.surface
                    : t.surface;
              const rowInk = isTeam && !isPast ? t.accentText : t.text;

              return (
                <div
                  key={ev.id}
                  style={{
                    borderRadius: 16,
                    backgroundColor: rowBg,
                    color: rowInk,
                    border: `1px solid ${registered ? t.accent : t.cardBorder}`,
                    overflow: 'hidden',
                    opacity: isPast ? 0.75 : 1,
                  }}
                >
                  <div className="club-event-row">
                    {/* Col 1: Date, Time & Venue */}
                    <div>
                      <div
                        className="title"
                        style={{ fontSize: 'clamp(22px, 1.8vw, 30px)', display: 'flex', gap: 14, flexWrap: 'wrap' }}
                      >
                        <span>{ev.date}</span>
                        <span style={{ opacity: 0.78 }}>{ev.time}</span>
                      </div>
                      <div style={{ fontSize: 12, opacity: 0.78, marginTop: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <MapPin size={13} /> {ev.venue}
                      </div>
                    </div>

                    {/* Col 2: Title, Mode & Capacity */}
                    <div style={{ textAlign: 'left' }}>
                      <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', opacity: 0.8 }}>
                        {isPast
                          ? 'COMPLETED'
                          : isTeam
                            ? 'TEAM HACKATHON · MANAGER APPROVAL'
                            : 'INDIVIDUAL · FREE QR PASS'}{' '}
                        · {ev.capacityType === 'UNLIMITED' ? 'UNLIMITED' : `${seatsLeft} SEATS LEFT`}
                      </div>
                      <h3 className="title" style={{ fontSize: 'clamp(26px, 2.3vw, 38px)', marginTop: 4 }}>
                        {ev.title}
                      </h3>
                    </div>

                    {/* Col 3: Expand Details + Register CTA */}
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'flex-end',
                        gap: 10,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedEventId(expanded ? null : ev.id)}
                        style={{
                          padding: '10px 14px',
                          borderRadius: 10,
                          border: `1px solid ${isTeam && !isPast ? 'rgba(255,255,255,0.35)' : t.cardBorder}`,
                          fontSize: 12,
                          fontWeight: 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        Details
                        <ChevronDown
                          size={14}
                          style={{
                            transform: expanded ? 'rotate(180deg)' : 'none',
                            transition: 'transform 0.2s',
                          }}
                        />
                      </button>

                      {!isPast && (
                        <button
                          type="button"
                          onClick={() => openRegistration(ev)}
                          className="button"
                          style={{
                            height: 48,
                            padding: '0 22px',
                            borderRadius: 12,
                            backgroundColor: isTeam ? t.bg : t.accent,
                            color: isTeam ? t.text : t.accentText,
                            fontFamily: 'Antonio, Anton, sans-serif',
                            fontSize: 18,
                            fontWeight: 700,
                            textTransform: 'uppercase',
                          }}
                        >
                          <ScrlText>
                            {registered
                              ? registered.state === 'PENDING_APPROVAL'
                                ? 'Application Pending'
                                : 'View QR Ticket'
                              : isTeam
                                ? 'Apply as Team'
                                : 'Get Free Ticket'}
                          </ScrlText>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Expanded Club Event Details (Description + Speakers/Mentors) */}
                  {expanded && (
                    <div
                      style={{
                        padding: '18px clamp(20px, 2.6vw, 44px) 24px',
                        borderTop: `1px solid ${isTeam && !isPast ? 'rgba(255,255,255,0.2)' : t.cardBorder}`,
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        gap: 18,
                        fontSize: 14,
                        lineHeight: 1.55,
                      }}
                    >
                      <p style={{ maxWidth: 660, opacity: 0.9 }}>{ev.description}</p>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                        {(ev.speakers || [club.manager, `${club.shortName} Organizers`]).map(
                          (sp) => (
                            <span
                              key={sp}
                              style={{
                                padding: '6px 12px',
                                borderRadius: 999,
                                border: `1px solid ${isTeam && !isPast ? 'rgba(255,255,255,0.35)' : t.cardBorder}`,
                                fontSize: 12,
                                fontWeight: 600,
                              }}
                            >
                              {sp}
                            </span>
                          )
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Editorial Club Atmosphere Bento Photo Strip */}
      <section style={{ padding: '0 0 clamp(56px, 6vw, 96px)' }}>
        <div className="wrapper">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: 16,
            }}
          >
            <div
              style={{
                borderRadius: 18,
                overflow: 'hidden',
                position: 'relative',
                minHeight: 280,
                border: `1px solid ${t.cardBorder}`,
              }}
            >
              <img
                src={club.heroPhoto || '/assets/photos/hero-campus-summit.jpg'}
                alt={club.name}
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: 'linear-gradient(to top, rgba(10,14,22,0.85), transparent 60%)',
                  display: 'flex',
                  alignItems: 'flex-end',
                  padding: 22,
                  color: '#ffffff',
                }}
              >
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.75 }}>CLUB ATMOSPHERE</div>
                  <div className="title" style={{ fontSize: 30 }}>
                    {club.campusBase}
                  </div>
                </div>
              </div>
            </div>

            <div
              style={{
                borderRadius: 18,
                backgroundColor: t.surface,
                border: `1px solid ${t.cardBorder}`,
                padding: 28,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 16,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: t.accent }}>
                  EVENTCHECK VERIFIED ENTRY
                </span>
                <ShieldCheck size={22} color={t.accent} />
              </div>
              <div>
                <h3 className="title" style={{ fontSize: 'clamp(30px, 2.8vw, 44px)' }}>
                  SIGNED QR PASSES · ZERO PAPER TICKETS
                </h3>
                <p style={{ fontSize: 14, opacity: 0.78, marginTop: 10, lineHeight: 1.55 }}>
                  Every {club.shortName} registration locks capacity atomically and issues a
                  cryptographically signed HMAC-SHA256 pass ready for sub-second door scanning.
                </p>
              </div>
              <div style={{ fontSize: 12, fontWeight: 700, opacity: 0.7 }}>
                MAX 1 TICKET PER USER PER EVENT · ALWAYS FREE
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Club-Branded Continuous Marquee Footer */}
      <footer
        style={{
          backgroundColor: t.accent,
          color: t.accentText,
          padding: '28px 0',
          overflow: 'hidden',
        }}
      >
        <div className="marquee">
          <div className="runner-track">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  fontFamily: 'Antonio, Anton, sans-serif',
                  fontSize: 'clamp(44px, 7vw, 110px)',
                  fontWeight: 700,
                  lineHeight: 0.95,
                  textTransform: 'uppercase',
                  whiteSpace: 'nowrap',
                }}
              >
                <span>
                  {club.shortName} · {club.motto || 'EVERY EVENT. ONE CHECK.'}
                </span>
                <span
                  style={{
                    width: 16,
                    height: 16,
                    borderRadius: '50%',
                    backgroundColor: 'currentColor',
                    margin: '0 40px',
                    display: 'inline-block',
                  }}
                />
              </div>
            ))}
          </div>
        </div>
      </footer>

      {/* Ticket Registration + Live Door Check-In Scan Simulator Modal */}
      {selectedEvent && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedEvent(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 300,
            backgroundColor: 'rgba(8, 12, 20, 0.82)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 18,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 490,
              borderRadius: 20,
              backgroundColor: t.surface,
              color: t.text,
              border: `1px solid ${t.cardBorder}`,
              padding: 26,
              boxShadow: '0 32px 72px rgba(0, 0, 0, 0.55)',
              maxHeight: '92vh',
              overflowY: 'auto',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 18,
              }}
            >
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                <img src={club.logo} alt="" style={{ width: 28, height: 28, objectFit: 'contain' }} />
                <span style={{ fontWeight: 700, fontSize: 13 }}>{club.name}</span>
              </div>
              <button type="button" onClick={() => setSelectedEvent(null)} aria-label="Close">
                <X size={20} />
              </button>
            </div>

            {selectedEvent.isLiveApi ? (
              <div>
                <div style={{ fontSize: 11, fontWeight: 800, color: t.accent }}>
                  {selectedEvent.mode === 'TEAM'
                    ? 'TEAM HACKATHON APPLICATION'
                    : 'FREE INDIVIDUAL TICKET'}
                </div>
                <h3 className="title" style={{ fontSize: 32, marginTop: 4 }}>
                  {selectedEvent.title}
                </h3>
                <p style={{ fontSize: 13, opacity: 0.75, marginTop: 4 }}>
                  {selectedEvent.date} · {selectedEvent.venue}
                </p>
                <TicketReservationPanel
                  event={selectedEvent}
                  returnHash={`#club/${club.slug}`}
                  onOpenLogin={(nextHash) => {
                    setSelectedEvent(null);
                    onOpenLogin?.(nextHash);
                  }}
                  onOpenPasses={() => {
                    setSelectedEvent(null);
                    onOpenPasses?.();
                  }}
                  onOpenTeams={(eventId) => {
                    setSelectedEvent(null);
                    onOpenTeams?.(eventId);
                  }}
                />
              </div>
            ) : currentTicket ? (
              <div>
                <div
                  style={{
                    padding: 20,
                    borderRadius: 16,
                    border: `2px dashed ${t.accent}`,
                    backgroundColor: t.isLight ? '#FFFFFF' : 'rgba(255,255,255,0.04)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 10,
                    }}
                  >
                    <span
                      style={{
                        padding: '4px 10px',
                        borderRadius: 999,
                        backgroundColor:
                          currentTicket.state === 'USED' ? '#10B981' : t.accent,
                        color: currentTicket.state === 'USED' ? '#ffffff' : t.accentText,
                        fontSize: 11,
                        fontWeight: 800,
                      }}
                    >
                      {currentTicket.state === 'VALID'
                        ? 'VALID QR PASS'
                        : currentTicket.state === 'USED'
                          ? `USED · ${currentTicket.checkedInAt}`
                          : 'PENDING APPROVAL'}
                    </span>
                    <span style={{ fontSize: 12, fontWeight: 700, opacity: 0.7 }}>
                      {currentTicket.ticketId}
                    </span>
                  </div>

                  <h3 className="title" style={{ fontSize: 32 }}>
                    {currentTicket.event.title}
                  </h3>
                  <p style={{ fontSize: 13, opacity: 0.78, marginTop: 6 }}>
                    {currentTicket.event.date} · {currentTicket.event.time} ·{' '}
                    {currentTicket.event.venue}
                  </p>

                  <div
                    style={{
                      marginTop: 18,
                      padding: 16,
                      borderRadius: 12,
                      backgroundColor: '#FFFFFF',
                      color: '#10164f',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 14,
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 800 }}>{currentTicket.holder}</div>
                      <div style={{ fontSize: 12, opacity: 0.75 }}>{currentTicket.email}</div>
                      {currentTicket.teamName && (
                        <div style={{ fontSize: 12, fontWeight: 700, marginTop: 4, color: '#304ffe' }}>
                          Team: {currentTicket.teamName}
                        </div>
                      )}
                      <div style={{ fontSize: 11, marginTop: 8, opacity: 0.75 }}>
                        {currentTicket.state === 'PENDING_APPROVAL'
                          ? 'Consumes 0 seats until Club Manager approves.'
                          : 'HMAC-SHA256 Signed · Single-Use Door Pass'}
                      </div>
                    </div>

                    {currentTicket.state === 'PENDING_APPROVAL' ? (
                      <Users size={48} color="#304ffe" />
                    ) : (
                      <div style={{ position: 'relative' }}>
                        <DeterministicQrSvg seed={currentTicket.ticketId} fg="#10164f" bg="#ffffff" size={96} />
                        {currentTicket.state === 'VALID' && (
                          <div className="qr-scan-beam" style={{ color: '#304ffe', backgroundColor: '#304ffe' }} />
                        )}
                      </div>
                    )}
                  </div>

                  {/* Interactive Door Scan Check-In Test */}
                  {currentTicket.state !== 'PENDING_APPROVAL' && (
                    <div style={{ marginTop: 14 }}>
                      <button
                        type="button"
                        onClick={() => simulateDoorScan(currentTicket.event.id)}
                        style={{
                          width: '100%',
                          padding: '11px 14px',
                          borderRadius: 10,
                          border: `1px solid ${t.accent}`,
                          backgroundColor: t.badgeBg,
                          color: t.text,
                          fontWeight: 700,
                          fontSize: 13,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 8,
                        }}
                      >
                        <ScanLine size={16} color={t.accent} />
                        {currentTicket.state === 'VALID'
                          ? 'Simulate Organizer Door Scan (VALID → USED)'
                          : 'Test Repeat Scan (409 Anti-Duplicate Check)'}
                      </button>

                      {scanNotice && (
                        <div
                          style={{
                            marginTop: 10,
                            padding: '10px 12px',
                            borderRadius: 8,
                            backgroundColor:
                              scanNotice.type === 'success'
                                ? 'rgba(16, 185, 129, 0.16)'
                                : 'rgba(228, 74, 66, 0.18)',
                            borderLeft: `3px solid ${
                              scanNotice.type === 'success' ? '#10B981' : '#E44A42'
                            }`,
                            fontSize: 12,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                          }}
                        >
                          {scanNotice.type === 'success' ? (
                            <CheckCircle2 size={16} color="#10B981" />
                          ) : (
                            <AlertTriangle size={16} color="#E44A42" />
                          )}
                          <span>{scanNotice.text}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedEvent(null)}
                  style={{
                    marginTop: 16,
                    width: '100%',
                    padding: '12px 16px',
                    borderRadius: 10,
                    backgroundColor: t.accent,
                    color: t.accentText,
                    fontWeight: 700,
                  }}
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleRegister} style={{ display: 'grid', gap: 14 }}>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 800, color: t.accent }}>
                    {selectedEvent.mode === 'TEAM'
                      ? 'TEAM HACKATHON APPLICATION'
                      : 'FREE INDIVIDUAL TICKET'}
                  </div>
                  <h3 className="title" style={{ fontSize: 32, marginTop: 4 }}>
                    {selectedEvent.title}
                  </h3>
                  <p style={{ fontSize: 13, opacity: 0.75, marginTop: 4 }}>
                    {selectedEvent.date} · {selectedEvent.venue}
                  </p>
                </div>

                <input
                  type="text"
                  required
                  placeholder={
                    selectedEvent.mode === 'TEAM' ? 'Team Leader Full Name' : 'Your Full Name'
                  }
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  style={{
                    padding: '14px 16px',
                    borderRadius: 10,
                    border: `1px solid ${t.cardBorder}`,
                    backgroundColor: t.bg,
                    color: t.text,
                    fontSize: 16,
                  }}
                />

                <input
                  type="email"
                  required
                  placeholder="University Email (@estin.dz / .edu)"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  style={{
                    padding: '14px 16px',
                    borderRadius: 10,
                    border: `1px solid ${t.cardBorder}`,
                    backgroundColor: t.bg,
                    color: t.text,
                    fontSize: 16,
                  }}
                />

                {selectedEvent.mode === 'TEAM' && (
                  <>
                    <input
                      type="text"
                      required
                      placeholder="Team Name"
                      value={teamName}
                      onChange={(e) => setTeamName(e.target.value)}
                      style={{
                        padding: '14px 16px',
                        borderRadius: 10,
                        border: `1px solid ${t.cardBorder}`,
                        backgroundColor: t.bg,
                        color: t.text,
                        fontSize: 16,
                      }}
                    />
                    <input
                      type="text"
                      placeholder="Teammate Emails (comma separated)"
                      value={teammates}
                      onChange={(e) => setTeammates(e.target.value)}
                      style={{
                        padding: '14px 16px',
                        borderRadius: 10,
                        border: `1px solid ${t.cardBorder}`,
                        backgroundColor: t.bg,
                        color: t.text,
                        fontSize: 16,
                      }}
                    />
                  </>
                )}

                <button
                  type="submit"
                  style={{
                    padding: '14px 18px',
                    borderRadius: 10,
                    backgroundColor: t.accent,
                    color: t.accentText,
                    fontWeight: 800,
                    fontSize: 14,
                    textTransform: 'uppercase',
                  }}
                >
                  {selectedEvent.mode === 'TEAM'
                    ? 'Submit Team Application'
                    : 'Confirm Free Registration & Issue QR'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* My Passes Drawer */}
      {showMyPasses && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setShowMyPasses(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 300,
            backgroundColor: 'rgba(8, 12, 20, 0.82)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 18,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 460,
              borderRadius: 20,
              backgroundColor: t.surface,
              color: t.text,
              border: `1px solid ${t.cardBorder}`,
              padding: 26,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <EventCheckSymbol size={24} arcColor={t.text} barColor={t.accent} />
                <span style={{ fontWeight: 700 }}>My {club.shortName} Passes</span>
              </div>
              <button type="button" onClick={() => setShowMyPasses(false)}>
                <X size={20} />
              </button>
            </div>

            {myClubTickets.length === 0 ? (
              <p style={{ fontSize: 14, opacity: 0.75, lineHeight: 1.5 }}>
                You haven&apos;t registered for any {club.name} events yet. Pick an upcoming event
                and click <strong>Get Free Ticket</strong> to generate your QR pass!
              </p>
            ) : (
              <div style={{ display: 'grid', gap: 12 }}>
                {myClubTickets.map((tk) => (
                  <button
                    key={tk.ticketId}
                    type="button"
                    onClick={() => {
                      setShowMyPasses(false);
                      setSelectedEvent(tk.event);
                    }}
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      border: `1px solid ${t.cardBorder}`,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 12,
                      textAlign: 'left',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 800, color: t.accent }}>
                        {tk.ticketId} · {tk.state}
                      </div>
                      <div style={{ fontWeight: 700, fontSize: 15, marginTop: 2 }}>
                        {tk.event.title}
                      </div>
                      <div style={{ fontSize: 12, opacity: 0.7 }}>{tk.holder}</div>
                    </div>
                    <DeterministicQrSvg seed={tk.ticketId} fg="#10164f" bg="#ffffff" size={46} />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
