import React, { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Camera,
  CheckCircle2,
  Layers,
  MapPin,
  ScanLine,
  ShieldCheck,
  Target,
  Terminal,
  Ticket,
  Users,
  X,
} from 'lucide-react';
import { CLUBS } from '../data/eventCheckData';
import { EventCheckLogo } from './EventCheckBrand';
import '../styles/nexus-club.css';

const TERMINAL_PRESETS = {
  help: `Available commands:
  whoami            → club identity & mission
  ls events/        → upcoming CTF & security ops
  cat stats.json    → live collective telemetry
  nmap --campus     → scan ESTIN security labs
  clear             → clear console output`,
  whoami: `nexus@estin — Cybersecurity, Systems Engineering & Open Source
Base:    ESTIN · Centre de Calcul (Lab 02)
Members: 390 ethical hackers, Linux builders & defenders
Motto:   "We protect what you can't see."`,
  'ls events/': `drwxr-xr-x  oct-22  campus-appsec-ctf-night/      [OPEN · 18 seats left]
drwxr-xr-x  nov-25  netsec-defense-marathon/      [TEAM · 24 seats left]
dr-xr-xr-x  sep-24  nixos-container-install-fest/ [COMPLETED · 98 attended]`,
  'cat stats.json': `{
  "active_members": 390,
  "ctf_challenges_authored": 64,
  "open_source_repos": 14,
  "labs_online": "24/7",
  "campus_location": "36.6638 N, 4.9134 E"
}`,
  'nmap --campus': `Starting Nmap 7.95 at ESTIN Amizour...
PORT      STATE  SERVICE      LOCATION
22/tcp    open   ctf-ssh      Centre de Calcul · Lab 02
443/tcp   open   scoreboard   nexus.estin.local
8080/tcp  open   crypto-lab   West Engineering Wing
MAC: 00:NX:5E:C0:DE:26 (Nexus Collective) — All nodes nominal.`,
};

const BOARD_PHOTOS = [
  {
    id: 'nx1',
    category: 'CTF',
    title: 'AppSec CTF Night',
    sub: 'Drop landscape photo',
    caption: 'Lab 02 · CTF Finals',
    x: 19,
    y: 24,
    pinY: 14,
    tilt: '-4deg',
  },
  {
    id: 'nx2',
    category: 'Workshops',
    title: 'NixOS Install Fest',
    sub: 'Drop workshop photo',
    caption: 'Linux & Kernel Clinic',
    x: 80,
    y: 22,
    pinY: 12,
    tilt: '3.5deg',
  },
  {
    id: 'nx3',
    category: 'Defense',
    title: 'Blue vs. Red Defense',
    sub: 'Drop squad photo',
    caption: 'Bunker Defense Ops',
    x: 18,
    y: 74,
    pinY: 64,
    tilt: '3deg',
  },
  {
    id: 'nx4',
    category: 'CTF',
    title: 'Crypto Walkthrough',
    sub: 'Drop event photo',
    caption: 'RSA & Hash Audit',
    x: 49,
    y: 79,
    pinY: 69,
    tilt: '-2.5deg',
  },
  {
    id: 'nx5',
    category: 'Workshops',
    title: 'Binary Reversing',
    sub: 'Drop terminal photo',
    caption: 'GDB & Exploit Lab',
    x: 81,
    y: 73,
    pinY: 63,
    tilt: '-3.5deg',
  },
];

const KRAFT_NOTES = [
  { id: 'kn1', text: 'Suspect: Port 22\nCheck Lab 02!', x: '34%', y: '10%', rot: '-5deg', w: 122 },
  { id: 'kn2', text: 'Verify HMAC\nSHA-256 key!', x: '62%', y: '14%', rot: '6deg', w: 118 },
  { id: 'kn3', text: 'Red-Team\nEntry -> 409', x: '29%', y: '56%', rot: '4deg', w: 114 },
  { id: 'kn4', text: 'Trace IP:\n10.42.0.19', x: '64%', y: '54%', rot: '-6deg', w: 120 },
  { id: 'kn5', text: 'CTF Flag #3\nFound!', x: '87%', y: '44%', rot: '5deg', w: 112 },
];

/**
 * High-DPI 3D Emerald Dot-Matrix Globe rising from the bottom horizon (inspired by Ref #1).
 */
function DotMatrixGlobeCanvas() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let raf = 0;
    let rotLon = -0.35; // Center roughly on Mediterranean / Europe / North Africa

    // Lightweight continent mask (lat, lon in degrees) for recognizable dot-matrix landmass
    const isLand = (lat, lon) => {
      // Europe
      if (lat > 36 && lat < 70 && lon > -10 && lon < 42) {
        if (lat < 42 && lon < -5) return true; // Iberia
        if (lat > 43 && lat < 54 && lon > -5 && lon < 28) return true; // Central Europe
        if (lat > 54 && lon > 5 && lon < 32) return true; // Scandinavia
        if (lat > 41 && lat < 47 && lon > 8 && lon < 18) return true; // Italy/Balkans
        if (lat > 46 && lon > 24 && lon < 42) return true; // East Europe
        return false;
      }
      // Africa (especially North Africa / Algeria prominent at horizon!)
      if (lat > -34 && lat < 37 && lon > -17 && lon < 51) {
        if (lat > 14 && lat < 36 && lon > -16 && lon < 36) return true; // North Africa
        if (lat > -5 && lat <= 14 && lon > -12 && lon < 48) return true; // Central/Horn
        if (lat > -34 && lat <= -5 && lon > 12 && lon < 40) return true; // Southern Africa
        return false;
      }
      // Middle East / Western Asia
      if (lat > 12 && lat < 65 && lon >= 36 && lon < 95) {
        if (lat > 14 && lat < 34 && lon > 36 && lon < 58) return true;
        if (lat > 34 && lon > 36 && lon < 95) return true;
        return false;
      }
      // Americas hint on edges
      if (lat > 10 && lat < 65 && lon > -115 && lon < -55) return true;
      if (lat > -50 && lat < 10 && lon > -78 && lon < -35) return true;
      return false;
    };

    // Precompute sphere lattice points once
    const points = [];
    const latStep = 3.6;
    for (let lat = -60; lat <= 80; lat += latStep) {
      const cosLat = Math.cos((lat * Math.PI) / 180);
      const lonStep = Math.max(3.6, latStep / Math.max(0.25, cosLat));
      for (let lon = -180; lon < 180; lon += lonStep) {
        points.push({
          lat: (lat * Math.PI) / 180,
          lon: (lon * Math.PI) / 180,
          land: isLand(lat, lon),
        });
      }
    }

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const draw = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      rotLon += 0.0018;

      ctx.clearRect(0, 0, w, h);

      const radius = Math.min(w * 0.62, 620);
      const cx = w / 2;
      const cy = radius + h * 0.12; // Rises majestically from bottom
      const tiltLat = 0.56; // Tilt slightly forward so North Africa / Europe face viewer
      const cosTilt = Math.cos(tiltLat);
      const sinTilt = Math.sin(tiltLat);

      // Subtle emerald atmospheric rim glow behind horizon
      const glow = ctx.createRadialGradient(cx, cy, radius * 0.88, cx, cy, radius * 1.12);
      glow.addColorStop(0, 'rgba(34, 197, 94, 0.22)');
      glow.addColorStop(0.55, 'rgba(34, 197, 94, 0.06)');
      glow.addColorStop(1, 'rgba(3, 6, 4, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.12, Math.PI, Math.PI * 2);
      ctx.fill();

      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        const lon = p.lon + rotLon;
        const x0 = Math.cos(p.lat) * Math.sin(lon);
        const y0 = Math.sin(p.lat);
        const z0 = Math.cos(p.lat) * Math.cos(lon);

        // Rotate around X axis for camera tilt
        const y = y0 * cosTilt - z0 * sinTilt;
        const z = y0 * sinTilt + z0 * cosTilt;
        if (z < 0.02) continue;

        const sx = cx + x0 * radius;
        const sy = cy - y * radius;
        if (sy > h + 8 || sx < -8 || sx > w + 8) continue;

        const depthAlpha = Math.pow(z, 0.72);
        if (p.land) {
          ctx.fillStyle = `rgba(74, 222, 128, ${0.28 + depthAlpha * 0.68})`;
          const dotR = 1.3 + depthAlpha * 2.1;
          ctx.beginPath();
          ctx.arc(sx, sy, dotR, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = `rgba(34, 120, 68, ${0.08 + depthAlpha * 0.14})`;
          ctx.beginPath();
          ctx.arc(sx, sy, 0.9, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="nx-globe-canvas" />;
}

function DeterministicQrSvg({ seed, fg = '#06150b', bg = '#69e28c', size = 104 }) {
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

export function NexusClubPage({ club: propClub, allClubs, onBack, onSelectClub }) {
  const clubList = allClubs && allClubs.length > 0 ? allClubs : CLUBS;
  const club = useMemo(
    () =>
      propClub ||
      clubList.find((c) => c.slug === 'nexus') ||
      CLUBS.find((c) => c.slug === 'nexus') ||
      CLUBS[0],
    [propClub, clubList]
  );
  const pageRef = useRef(null);
  const termEndRef = useRef(null);
  const boardRef = useRef(null);
  const [boardSize, setBoardSize] = useState({ width: 1120, height: 700 });

  const [eventFilter, setEventFilter] = useState('upcoming');
  const [galleryFilter, setGalleryFilter] = useState('All');

  const [cmdInput, setCmdInput] = useState('');
  const [history, setHistory] = useState([
    {
      cmd: 'whoami',
      out: TERMINAL_PRESETS.whoami,
    },
    {
      cmd: 'ls events/',
      out: TERMINAL_PRESETS['ls events/'],
    },
  ]);

  const [selectedEvent, setSelectedEvent] = useState(null);
  const [showMyPasses, setShowMyPasses] = useState(false);
  const [registeredTickets, setRegisteredTickets] = useState({});
  const [scanNotice, setScanNotice] = useState(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [teamName, setTeamName] = useState('');

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from('.nx-reveal', {
        y: 22,
        opacity: 0,
        duration: 0.6,
        stagger: 0.07,
        ease: 'power2.out',
        clearProps: 'transform',
      });
    }, pageRef);
    return () => ctx.revert();
  }, []);

  useEffect(() => {
    termEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [history]);

  useEffect(() => {
    const updateSize = () => {
      if (!boardRef.current) return;
      setBoardSize({
        width: boardRef.current.clientWidth || 1120,
        height: boardRef.current.clientHeight || 700,
      });
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  const runCommand = (raw) => {
    const cmd = raw.trim().toLowerCase();
    if (!cmd) return;
    if (cmd === 'clear') {
      setHistory([]);
      setCmdInput('');
      return;
    }
    const out =
      TERMINAL_PRESETS[cmd] ||
      `nexus: command not found: "${cmd}". Type "help" for available commands.`;
    setHistory((prev) => [...prev, { cmd: raw.trim(), out }]);
    setCmdInput('');
  };

  const upcomingEvents = club.events.filter((e) => e.status === 'upcoming');
  const pastEvents = club.events.filter((e) => e.status === 'past');
  const visibleEvents =
    eventFilter === 'all' ? club.events : eventFilter === 'upcoming' ? upcomingEvents : pastEvents;

  const filteredGallery = BOARD_PHOTOS;

  const myClubTickets = Object.values(registeredTickets).filter((tk) => tk.clubSlug === club.slug);
  const currentTicket = selectedEvent ? registeredTickets[selectedEvent.id] : null;

  const openRegistration = (ev) => {
    setSelectedEvent(ev);
    setScanNotice(null);
    setFullName('');
    setEmail('');
    setTeamName('');
  };

  const handleRegister = (e) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim() || !selectedEvent) return;
    const isTeam = selectedEvent.mode === 'TEAM';
    const ticketId = `EC-NX-${Math.floor(100000 + Math.random() * 900000)}`;
    setRegisteredTickets((prev) => ({
      ...prev,
      [selectedEvent.id]: {
        ticketId,
        clubSlug: club.slug,
        clubName: club.name,
        event: selectedEvent,
        holder: fullName.trim(),
        email: email.trim(),
        teamName: isTeam ? teamName.trim() || 'ZeroDay Squad' : null,
        state: isTeam ? 'PENDING_APPROVAL' : 'VALID',
        checkedInAt: null,
      },
    }));
    setScanNotice(null);
  };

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
        text: `200 OK · Clearance granted. Pass marked VALID → USED at ${nowTime}.`,
      });
    } else if (tk.state === 'USED') {
      setScanNotice({
        type: 'conflict',
        text: `409 Conflict · Duplicate badge scan rejected (used at ${tk.checkedInAt}).`,
      });
    }
  };

  const scrollToSection = (id) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div ref={pageRef} className="nx-page">
      {/* Sticky Obsidian Header with Floating Pill Nav */}
      <header className="nx-topbar">
        <div className="nx-wrap nx-topbar-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <button type="button" className="nx-btn" onClick={onBack}>
              <ArrowLeft size={15} />
              EventCheck
            </button>
            <EventCheckLogo variant="light" height={20} />
          </div>

          <nav className="nx-pill-nav" aria-label="Nexus sections">
            <button type="button" className="nx-pill-link is-active" onClick={() => scrollToSection('nx-hero')}>
              Overview
            </button>
            <button type="button" className="nx-pill-link" onClick={() => scrollToSection('nx-intel')}>
              Intel
            </button>
            <button type="button" className="nx-pill-link" onClick={() => scrollToSection('nx-terminal')}>
              Terminal
            </button>
            <button type="button" className="nx-pill-link" onClick={() => scrollToSection('nx-ops')}>
              Ops
            </button>
            <button type="button" className="nx-pill-link" onClick={() => scrollToSection('nx-archive')}>
              Archive
            </button>
          </nav>

          <button type="button" className="nx-btn nx-btn--neon" onClick={() => setShowMyPasses(true)}>
            <Ticket size={15} />
            Passes ({myClubTickets.length})
          </button>
        </div>
      </header>

      {/* Club Switcher Strip */}
      <nav className="nx-switcher" aria-label="Campus clubs">
        <div className="nx-wrap nx-switcher-inner">
          <span
            className="nx-mono"
            style={{ fontSize: 11, fontWeight: 600, color: 'rgba(105,226,140,0.65)', marginRight: 4 }}
          >
            CLUBS:
          </span>
          {clubList.map((c) => (
            <button
              key={c.slug}
              type="button"
              onClick={() => onSelectClub(c.slug)}
              className={`nx-chip ${c.slug === 'nexus' ? 'is-active' : ''}`}
            >
              <img src={c.logo} alt="" style={{ width: 18, height: 18, objectFit: 'contain' }} />
              {c.shortName}
            </button>
          ))}
        </div>
      </nav>

      {/* HERO — Sentinel Labs Bold Masked Typography + Biometric Fingerprint Scanner */}
      <section id="nx-hero" className="nx-hero-section">
        <div className="nx-wrap">
          <div className="nx-hero-panel">
            <div className="nx-hero-grid-bg" aria-hidden="true" />

            <div className="nx-hero-copy">
              <h1 className="nx-hero-title nx-reveal">
                WE <span className="nx-tape">PROTECT</span>
                <br />
                WHAT <span className="nx-tape nx-tape--alt">YOU</span> CAN&apos;T
                <br />
                SEE<span className="nx-exclaim">!</span>
              </h1>

              <p className="nx-hero-desc nx-reveal">
                Nexus brings together ethical hackers, systems engineers, and Linux builders at
                ESTIN for Capture The Flag nights, red-vs-blue defense sprints, and open-source
                security audits.
              </p>

              <div className="nx-hero-actions nx-reveal">
                <button
                  type="button"
                  className="nx-btn nx-btn--solid"
                  onClick={() => scrollToSection('nx-ops')}
                >
                  Join Next CTF Night
                </button>
                <button
                  type="button"
                  className="nx-btn"
                  onClick={() => scrollToSection('nx-terminal')}
                >
                  <Terminal size={15} /> Open Live Terminal
                </button>
              </div>
            </div>

            <div className="nx-scanner-wrap">
              <img src={club.logo} alt="Nexus fingerprint emblem" className="nx-scanner-logo" />
            </div>
          </div>
        </div>
      </section>

      {/* INTELLIGENCE & LIVE EMERALD DOT-MATRIX GLOBE (Reference #1) */}
      <section id="nx-intel" className="nx-intel-section">
        <div className="nx-wrap">
          <div className="nx-intel-head">
            <h2 className="nx-intel-title">
              Cyber Security <strong>Research</strong>
            </h2>
            <div className="nx-intel-pill">
              <span className="nx-dot-live" />
              Threat Intelligence
            </div>
          </div>

          <div className="nx-intel-row">
            <p className="nx-intel-copy">
              Modern defenders don&apos;t rely on guesswork.
              <br />
              They rely on systems, packet analysis, cryptography, and disciplined engineering.
              <br />
              <br />
              <strong>NEXUS</strong> turns campus curiosity into real-world offensive and
              defensive security skills.
            </p>

            <div className="nx-metric-pair">
              <div className="nx-metric-card">
                <div className="nx-metric-top">
                  <span className="nx-metric-val">14 Tracks</span>
                  <Layers size={22} color="#4ade80" strokeWidth={1.6} />
                </div>
                <div className="nx-metric-label">
                  Structured CTF &amp;
                  <br />
                  Systems Framework
                </div>
              </div>

              <div className="nx-metric-card">
                <div className="nx-metric-top">
                  <span className="nx-metric-val">390 Agents</span>
                  <Target size={22} color="#4ade80" strokeWidth={1.6} />
                </div>
                <div className="nx-metric-label">
                  Active Students &amp;
                  <br />
                  Security Builders
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="nx-globe-stage">
          <DotMatrixGlobeCanvas />
          <div className="nx-globe-pin">
            <MapPin size={15} color="#4ade80" />
            ESTIN · Béjaïa
          </div>
        </div>
      </section>

      {/* INTERACTIVE NEXUS TERMINAL */}
      <section id="nx-terminal" className="nx-terminal-section">
        <div className="nx-wrap">
          <div className="nx-section-head">
            <h2>Interactive Shell</h2>
            <p>
              Click a quick command or type <span className="nx-mono" style={{ color: '#69e28c' }}>help</span> to inspect
              Nexus operations, stats, and campus security labs.
            </p>
          </div>

          <div className="nx-terminal">
            <div className="nx-term-bar">
              <div className="nx-term-dots" aria-hidden="true">
                <span style={{ background: '#ef4444' }} />
                <span style={{ background: '#f59e0b' }} />
                <span style={{ background: '#22c55e' }} />
              </div>
              <div className="nx-term-title nx-mono">nexus@estin-lab02: ~</div>
              <Terminal size={15} color="#69e28c" />
            </div>

            <div className="nx-term-quick">
              {['whoami', 'ls events/', 'cat stats.json', 'nmap --campus', 'help', 'clear'].map(
                (c) => (
                  <button
                    key={c}
                    type="button"
                    className="nx-cmd-chip nx-mono"
                    onClick={() => runCommand(c)}
                  >
                    {c}
                  </button>
                )
              )}
            </div>

            <div className="nx-term-body nx-mono">
              {history.map((item, idx) => (
                <div key={`${item.cmd}-${idx}`} className="nx-term-line">
                  <div>
                    <span className="nx-prompt">nexus@estin:~$</span> {item.cmd}
                  </div>
                  <div style={{ color: 'rgba(220, 248, 226, 0.86)', marginTop: 4 }}>{item.out}</div>
                </div>
              ))}
              <div ref={termEndRef} />
            </div>

            <form
              className="nx-term-form"
              onSubmit={(e) => {
                e.preventDefault();
                runCommand(cmdInput);
              }}
            >
              <span className="nx-prompt nx-mono">nexus@estin:~$</span>
              <input
                type="text"
                className="nx-term-input nx-mono"
                placeholder="Type a command (help, whoami, ls events/)..."
                value={cmdInput}
                onChange={(e) => setCmdInput(e.target.value)}
              />
            </form>
          </div>
        </div>
      </section>

      {/* UPCOMING EVENTS / OPERATIONS */}
      <section id="nx-ops" className="nx-events-section">
        <div className="nx-wrap">
          <div className="nx-section-head">
            <h2>Active Operations</h2>
            <p>
              Reserve an instant HMAC-signed QR badge for individual CTF nights or apply as a
              3-student squad for defense marathons.
            </p>
          </div>

          <div className="nx-filter-bar">
            {[
              { key: 'upcoming', label: `Upcoming (${upcomingEvents.length})` },
              { key: 'all', label: `All (${club.events.length})` },
              { key: 'past', label: `Archived (${pastEvents.length})` },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setEventFilter(tab.key)}
                className={`nx-filter-pill ${eventFilter === tab.key ? 'is-active' : ''}`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="nx-events-grid">
            {visibleEvents.map((ev) => {
              const registered = registeredTickets[ev.id];
              const isPast = ev.status === 'past';
              const isTeam = ev.mode === 'TEAM';
              const taken = ev.seatsTaken + (registered ? 1 : 0);
              const seatsLeft = Math.max(0, ev.seatsTotal - taken);
              const fillPct = Math.min(100, Math.round((taken / ev.seatsTotal) * 100));

              return (
                <article key={ev.id} className={`nx-event-card ${isPast ? 'is-past' : ''}`}>
                  <div>
                    <div className="nx-event-top">
                      <span className="nx-date-tag nx-mono">
                        <Calendar size={13} /> {ev.date}
                      </span>
                      <span className="nx-mode-tag nx-mono">
                        {isPast ? 'Archived' : isTeam ? 'Team Defense' : 'CTF / Lab'}
                      </span>
                    </div>

                    <h3 className="nx-event-title">{ev.title}</h3>
                    <p className="nx-event-desc">{ev.description}</p>

                    <div className="nx-event-meta">
                      <div className="nx-event-meta-row">
                        <MapPin size={14} color="#69e28c" />
                        <span>{ev.venue}</span>
                      </div>
                      <div className="nx-event-meta-row">
                        <Users size={14} color="#4ade80" />
                        <span>
                          {isPast
                            ? `${ev.seatsTaken} agents attended`
                            : `${seatsLeft} of ${ev.seatsTotal} slots open`}
                        </span>
                      </div>
                    </div>

                    {!isPast && (
                      <div className="nx-seat-bar" aria-hidden="true">
                        <div className="nx-seat-bar-fill" style={{ width: `${fillPct}%` }} />
                      </div>
                    )}
                  </div>

                  {!isPast && (
                    <button
                      type="button"
                      className={`nx-btn ${registered ? 'nx-btn--solid' : 'nx-btn--neon'}`}
                      style={{ width: '100%', justifyContent: 'center', padding: '12px 18px' }}
                      onClick={() => openRegistration(ev)}
                    >
                      <Ticket size={15} />
                      {registered
                        ? 'View QR Clearance'
                        : isTeam
                          ? 'Submit Squad Application'
                          : 'Issue Free QR Badge'}
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* INVESTIGATION BOARD GALLERY (Corkboard + Papers + Red Threads + Pinned Photos) */}
      <section id="nx-archive" className="nx-gallery-section">
        <div className="nx-wrap">
          <div className="nx-section-head">
            <h2>Investigation Board</h2>
            <p>
              Pinned evidence from Nexus CTF nights, defense marathons, and campus security
              clinics. Filter by operation to trace the red threads.
            </p>
          </div>

          <div className="nx-filter-bar">
            {['All', 'CTF', 'Workshops', 'Defense'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setGalleryFilter(cat)}
                className={`nx-filter-pill ${galleryFilter === cat ? 'is-active' : ''}`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div ref={boardRef} className="nx-board-frame">
            {/* Dense Background Dossiers, Newspaper Clippings & Central Map */}
            <img
              src="/assets/clubs/nexus/board/paper-news.png"
              alt=""
              className="nx-board-prop"
              style={{ top: '4%', left: '2%', width: 245, transform: 'rotate(-5deg)', zIndex: 1 }}
            />
            <img
              src="/assets/clubs/nexus/board/paper-dossier.png"
              alt=""
              className="nx-board-prop"
              style={{ top: '5%', left: '25%', width: 175, transform: 'rotate(2deg)', zIndex: 1 }}
            />
            <img
              src="/assets/clubs/nexus/board/paper-dossier.png"
              alt=""
              className="nx-board-prop"
              style={{ top: '7%', right: '2%', width: 205, transform: 'rotate(5deg)', zIndex: 1 }}
            />
            <img
              src="/assets/clubs/nexus/board/paper-dossier.png"
              alt=""
              className="nx-board-prop"
              style={{ bottom: '4%', left: '3%', width: 195, transform: 'rotate(4deg)', zIndex: 1 }}
            />
            <img
              src="/assets/clubs/nexus/board/paper-news.png"
              alt=""
              className="nx-board-prop"
              style={{ bottom: '5%', right: '3%', width: 230, transform: 'rotate(-4deg)', zIndex: 1 }}
            />
            <img
              src="/assets/clubs/nexus/board/paper-dossier.png"
              alt=""
              className="nx-board-prop"
              style={{ bottom: '6%', left: '62%', width: 170, transform: 'rotate(-3deg)', zIndex: 1 }}
            />
            <img
              src="/assets/clubs/nexus/board/map-center.png"
              alt="Campus network map"
              className="nx-board-prop"
              style={{
                top: '46%',
                left: '50%',
                width: 400,
                transform: 'translate(-50%, -50%) rotate(-1deg)',
                zIndex: 2,
              }}
            />

            {/* Sticky Notes */}
            <img
              src="/assets/clubs/nexus/board/sticky-yellow.png"
              alt=""
              className="nx-board-prop"
              style={{ top: '34%', left: '5%', width: 84, transform: 'rotate(-8deg)', zIndex: 4 }}
            />
            <img
              src="/assets/clubs/nexus/board/sticky-green.png"
              alt=""
              className="nx-board-prop"
              style={{ top: '42%', left: '31%', width: 78, transform: 'rotate(6deg)', zIndex: 4 }}
            />
            <img
              src="/assets/clubs/nexus/board/sticky-yellow.png"
              alt=""
              className="nx-board-prop"
              style={{ bottom: '18%', left: '33%', width: 82, transform: 'rotate(-5deg)', zIndex: 4 }}
            />

            {/* Realistic Kraft Pinned Notes (converted from uploaded PNG) */}
            {KRAFT_NOTES.map((kn) => (
              <div
                key={kn.id}
                className="nx-kraft-note"
                style={{
                  left: kn.x,
                  top: kn.y,
                  width: kn.w,
                  transform: `rotate(${kn.rot})`,
                }}
              >
                <img src="/assets/clubs/nexus/board/kraft-pinned-note.png" alt="" />
                <div className="nx-kraft-note-text">
                  {kn.text.split('\n').map((line, i) => (
                    <span key={i}>{line}</span>
                  ))}
                </div>
              </div>
            ))}

            {/* Real Fuzzy Red-Yarn PNG Threads Connecting Pushpins */}
            <div className="nx-yarn-layer" aria-hidden="true">
              {filteredGallery.map((slot) => {
                const active = galleryFilter === 'All' || galleryFilter === slot.category;
                const x1 = 0.5 * boardSize.width;
                const y1 = 0.46 * boardSize.height;
                const x2 = (slot.x / 100) * boardSize.width;
                const y2 = (slot.pinY / 100) * boardSize.height;
                const len = Math.hypot(x2 - x1, y2 - y1);
                const deg = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
                return (
                  <img
                    key={`y-${slot.id}`}
                    src="/assets/clubs/nexus/board/red-yarn.png"
                    alt=""
                    className={`nx-yarn-segment ${active ? '' : 'is-dimmed'}`}
                    style={{
                      left: x1,
                      top: y1 - 5,
                      width: len,
                      transform: `rotate(${deg.toFixed(2)}deg)`,
                    }}
                  />
                );
              })}

              {/* Extra realistic cross-links between evidence notes & photos */}
              {[
                { x1: 19, y1: 14, x2: 39, y2: 12 },
                { x1: 67, y1: 16, x2: 80, y2: 12 },
                { x1: 18, y1: 64, x2: 34, y2: 58 },
                { x1: 69, y1: 56, x2: 81, y2: 63 },
              ].map((link, i) => {
                const ax = (link.x1 / 100) * boardSize.width;
                const ay = (link.y1 / 100) * boardSize.height;
                const bx = (link.x2 / 100) * boardSize.width;
                const by = (link.y2 / 100) * boardSize.height;
                const len = Math.hypot(bx - ax, by - ay);
                const deg = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
                return (
                  <img
                    key={`xlink-${i}`}
                    src="/assets/clubs/nexus/board/red-yarn.png"
                    alt=""
                    className="nx-yarn-segment"
                    style={{
                      left: ax,
                      top: ay - 5,
                      width: len,
                      opacity: 0.85,
                      transform: `rotate(${deg.toFixed(2)}deg)`,
                    }}
                  />
                );
              })}
            </div>

            {/* Central Red Hub Pushpin */}
            <img
              src="/assets/clubs/nexus/board/pushpin-red.png"
              alt=""
              className="nx-center-pin"
            />

            {/* Unframed Pinned Glossy Photo Prints */}
            {filteredGallery.map((slot) => {
              const isDimmed = galleryFilter !== 'All' && galleryFilter !== slot.category;
              return (
                <div
                  key={slot.id}
                  className={`nx-photo-pin ${isDimmed ? 'is-dimmed' : ''}`}
                  style={{
                    left: `${slot.x}%`,
                    top: `${slot.y}%`,
                    '--pin-tilt': slot.tilt,
                  }}
                >
                  <img
                    src="/assets/clubs/nexus/board/pushpin-red.png"
                    alt=""
                    className="nx-pin-head"
                  />
                  <div className="nx-photo-surface">
                    <Camera size={20} color="#69e28c" />
                    <div className="nx-photo-title">{slot.title}</div>
                    <div className="nx-photo-sub nx-mono">{slot.sub}</div>
                  </div>
                  <div className="nx-photo-caption">{slot.caption}</div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="nx-footer">
        <div className="nx-wrap nx-footer-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <img src={club.logo} alt="Nexus" style={{ width: 32, height: 32, objectFit: 'contain' }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 14, color: '#ffffff' }}>{club.name}</div>
              <div className="nx-mono" style={{ fontSize: 11, color: '#69e28c' }}>
                {club.motto}
              </div>
            </div>
          </div>

          <button type="button" className="nx-btn" onClick={onBack}>
            <ArrowLeft size={14} /> Back to EventCheck Home
          </button>
        </div>
      </footer>

      {/* Registration / Squad Clearance Modal */}
      {selectedEvent && (
        <div className="nx-modal-backdrop" onClick={() => setSelectedEvent(null)}>
          <div className="nx-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 16 }}>
              <div>
                <div className="nx-mono" style={{ fontSize: 11, fontWeight: 700, color: '#69e28c' }}>
                  {selectedEvent.date} · {selectedEvent.time}
                </div>
                <h3 style={{ fontSize: 22, fontWeight: 700, margin: '4px 0 0', color: '#fff' }}>
                  {selectedEvent.title}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setSelectedEvent(null)}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  border: '1px solid rgba(105,226,140,0.35)',
                  background: 'transparent',
                  color: '#fff',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <X size={16} />
              </button>
            </div>

            {!currentTicket ? (
              <form onSubmit={handleRegister} style={{ display: 'grid', gap: 14 }}>
                <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 600 }}>
                  Full Name
                  <input
                    required
                    type="text"
                    className="nx-input"
                    placeholder="e.g., Sami Khelifi"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </label>
                <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 600 }}>
                  ESTIN Email
                  <input
                    required
                    type="email"
                    className="nx-input"
                    placeholder="student@estin.dz"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>
                {selectedEvent.mode === 'TEAM' && (
                  <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 600 }}>
                    Squad Name
                    <input
                      required
                      type="text"
                      className="nx-input"
                      placeholder="e.g., ZeroDay Squad"
                      value={teamName}
                      onChange={(e) => setTeamName(e.target.value)}
                    />
                  </label>
                )}
                <button
                  type="submit"
                  className="nx-btn nx-btn--neon"
                  style={{ width: '100%', justifyContent: 'center', padding: '13px 18px', marginTop: 4 }}
                >
                  <CheckCircle2 size={16} />
                  {selectedEvent.mode === 'TEAM'
                    ? 'Submit Squad Application'
                    : 'Confirm Seat & Issue QR Badge'}
                </button>
              </form>
            ) : (
              <div style={{ display: 'grid', gap: 16 }}>
                <div
                  style={{
                    display: 'flex',
                    gap: 16,
                    alignItems: 'center',
                    padding: 16,
                    borderRadius: 14,
                    background: '#050b07',
                    border: '1px solid rgba(105,226,140,0.28)',
                    flexWrap: 'wrap',
                  }}
                >
                  <DeterministicQrSvg seed={currentTicket.ticketId} />
                  <div style={{ flex: 1, minWidth: 160 }}>
                    <div className="nx-mono" style={{ fontSize: 11, fontWeight: 700, color: '#69e28c' }}>
                      <ShieldCheck size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                      {currentTicket.state}
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 16, marginTop: 4 }}>
                      {currentTicket.holder}
                    </div>
                    {currentTicket.teamName && (
                      <div style={{ fontSize: 12, color: '#9bf2b3', marginTop: 2 }}>
                        Squad: {currentTicket.teamName}
                      </div>
                    )}
                    <div style={{ fontSize: 12, opacity: 0.72, marginTop: 2 }}>
                      {currentTicket.email}
                    </div>
                    <div className="nx-mono" style={{ fontSize: 12, fontWeight: 700, marginTop: 8, color: '#69e28c' }}>
                      {currentTicket.ticketId}
                    </div>
                  </div>
                </div>

                {scanNotice && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '10px 14px',
                      borderRadius: 10,
                      fontSize: 13,
                      fontWeight: 600,
                      background:
                        scanNotice.type === 'success'
                          ? 'rgba(34, 197, 94, 0.16)'
                          : 'rgba(239, 68, 68, 0.16)',
                      color: '#ffffff',
                      border: `1px solid ${scanNotice.type === 'success' ? '#22c55e' : '#ef4444'}`,
                    }}
                  >
                    {scanNotice.type === 'success' ? (
                      <CheckCircle2 size={16} />
                    ) : (
                      <AlertTriangle size={16} />
                    )}
                    {scanNotice.text}
                  </div>
                )}

                {currentTicket.state !== 'PENDING_APPROVAL' && (
                  <button
                    type="button"
                    className="nx-btn nx-btn--solid"
                    style={{ width: '100%', justifyContent: 'center', padding: '12px 18px' }}
                    onClick={() => simulateDoorScan(selectedEvent.id)}
                  >
                    <ScanLine size={15} />
                    {currentTicket.state === 'USED'
                      ? 'Test Duplicate Scan (409)'
                      : 'Simulate Door Check-In'}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* My Passes Modal */}
      {showMyPasses && (
        <div className="nx-modal-backdrop" onClick={() => setShowMyPasses(false)}>
          <div className="nx-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3 style={{ fontSize: 22, fontWeight: 700, margin: 0, color: '#69e28c' }}>
                My Nexus Badges ({myClubTickets.length})
              </h3>
              <button
                type="button"
                aria-label="Close passes"
                onClick={() => setShowMyPasses(false)}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  border: '1px solid rgba(105,226,140,0.35)',
                  background: 'transparent',
                  color: '#fff',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <X size={16} />
              </button>
            </div>

            {myClubTickets.length === 0 ? (
              <p style={{ fontSize: 14, opacity: 0.78, margin: 0 }}>
                No Nexus badges issued yet. Register for an upcoming CTF night or defense sprint to
                generate your QR badge.
              </p>
            ) : (
              <div style={{ display: 'grid', gap: 12 }}>
                {myClubTickets.map((tk) => (
                  <div
                    key={tk.ticketId}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 14,
                      padding: 14,
                      borderRadius: 12,
                      border: '1px solid rgba(105,226,140,0.24)',
                      background: '#050b07',
                    }}
                  >
                    <DeterministicQrSvg seed={tk.ticketId} size={74} />
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14 }}>{tk.event.title}</div>
                      <div style={{ fontSize: 12, opacity: 0.72, marginTop: 2 }}>
                        {tk.event.date} · {tk.state}
                      </div>
                      <div className="nx-mono" style={{ fontSize: 11, fontWeight: 700, marginTop: 4, color: '#69e28c' }}>
                        {tk.ticketId}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default NexusClubPage;
