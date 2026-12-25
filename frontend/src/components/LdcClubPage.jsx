import React, { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Camera,
  CheckCircle2,
  CloudSun,
  Compass,
  Flag,
  MapPin,
  ScanLine,
  ShieldCheck,
  Ticket,
  Users,
  X,
} from 'lucide-react';
import { CLUBS } from '../data/eventCheckData';
import { EventCheckLogo } from './EventCheckBrand';
import '../styles/ldc-club.css';

// Winding road SVG paths in normalized coordinate space
const DESKTOP_ROAD_VIEWBOX = { width: 1000, height: 1760 };
const DESKTOP_ROAD_D =
  'M 500 0 C 500 100, 620 120, 635 235 C 650 360, 520 400, 485 520 C 445 655, 360 660, 360 795 C 360 935, 515 940, 610 1060 C 695 1170, 625 1295, 510 1370 C 410 1435, 420 1545, 495 1625 C 525 1660, 500 1715, 500 1760';

const MOBILE_ROAD_VIEWBOX = { width: 420, height: 1760 };
// Winding left-to-right S-curve path preserving the desktop road's character on mobile viewports.
const MOBILE_ROAD_D =
  'M 210 0 C 210 95, 345 120, 348 245 C 352 380, 110 410, 74 555 C 40 695, 95 795, 225 890 C 350 980, 365 1100, 315 1215 C 260 1340, 88 1365, 86 1500 C 84 1615, 210 1655, 210 1760';

const PAST_ROAD_STOPS = [
  {
    id: 'stop-trips',
    side: 'left',
    progress: 0.145,
    badge: 'STOP 01 · TRIPS & HIKING',
    year: '2025 – 2026',
    title: 'Mountain & Outdoor Trips',
    description:
      'Early morning bus departures from ESTIN toward ridges, beaches, and mountain trails across Béjaïa and Kabylia.',
    visualClass: 'ldc-stop-visual--sage',
    visualType: 'mountain',
    items: [
      { name: 'Gouraya Summit Welcome Hike', meta: '60 students · Sep 2026' },
      { name: 'Tikjda Winter Snow Escape', meta: '48 students · Feb 2026' },
      { name: 'Cap Carbon Sunrise Trail', meta: '42 students · Nov 2025' },
    ],
  },
  {
    id: 'stop-sports',
    side: 'right',
    progress: 0.39,
    badge: 'STOP 02 · SPORTS EVENTS',
    year: '2025 – 2026',
    title: 'Tournaments & Campus Games',
    description:
      'Friendly inter-club competitions bringing ESTIN students together around football, basketball, volleyball, and outdoor challenges.',
    visualClass: '',
    visualType: 'sports',
    items: [
      { name: 'ESTIN Inter-Club Football Cup', meta: '8 teams · May 2026' },
      { name: '3×3 Campus Basketball Showdown', meta: '12 squads · Mar 2026' },
      { name: 'Tichy Beach Volleyball Day', meta: '64 players · Apr 2026' },
    ],
  },
  {
    id: 'stop-campfires',
    side: 'left',
    progress: 0.645,
    badge: 'STOP 03 · COMMUNITY NIGHTS',
    year: '2025 – 2026',
    title: 'Campfires & Social Gatherings',
    description:
      'Acoustic sessions, warm campfires, board-game nights, and welcome evenings that turn classmates into a real crew.',
    visualClass: 'ldc-stop-visual--warm',
    visualType: 'campfire',
    items: [
      { name: 'Freshman Welcome Bonfire Night', meta: '95 students · Oct 2025' },
      { name: 'Sunset Acoustic & Tea Gathering', meta: '70 students · Apr 2026' },
      { name: 'Stargazing & Quiz Night', meta: '55 students · Dec 2025' },
    ],
  },
  {
    id: 'stop-expeditions',
    side: 'right',
    progress: 0.87,
    badge: 'STOP 04 · CULTURAL & TECH',
    year: '2025 – 2026',
    title: 'City & Cultural Expeditions',
    description:
      'Guided museum visits, heritage walks, and road trips to tech parks and partner universities across Algeria.',
    visualClass: 'ldc-stop-visual--slate',
    visualType: 'expedition',
    items: [
      { name: 'Béjaïa Old Casbah Heritage Walk', meta: '52 students · Jan 2026' },
      { name: 'Algiers Tech Studios Bus Visit', meta: '45 students · Mar 2026' },
      { name: 'Yemma Gouraya Photo Safari', meta: '38 students · May 2026' },
    ],
  },
];

const GALLERY_PLACEHOLDERS = [
  {
    id: 'g1',
    span: 'span-8',
    category: 'Trips',
    title: 'Gouraya Summit Group Photo',
    meta: 'Upload landscape photo (16:9 recommended)',
  },
  {
    id: 'g2',
    span: 'span-4',
    category: 'Sports',
    title: 'Football Cup Kickoff',
    meta: 'Upload photo (4:3)',
  },
  {
    id: 'g3',
    span: 'span-4',
    category: 'Campfires',
    title: 'Bonfire Acoustic Circle',
    meta: 'Upload photo (4:3)',
  },
  {
    id: 'g4',
    span: 'span-4',
    category: 'Trips',
    title: 'On the LDC Bus',
    meta: 'Upload road-trip snapshot',
  },
  {
    id: 'g5',
    span: 'span-4',
    category: 'Sports',
    title: 'Beach Volleyball Final',
    meta: 'Upload action photo',
  },
  {
    id: 'g6',
    span: 'span-6',
    category: 'Trips',
    title: 'Tikjda Winter Landscape',
    meta: 'Upload landscape photo',
  },
  {
    id: 'g7',
    span: 'span-6',
    category: 'Campfires',
    title: 'Sunset Tea & Memories',
    meta: 'Upload group photo',
  },
];

/**
 * Crisp deterministic SVG QR matrix for issued EventCheck tickets.
 */
function DeterministicQrSvg({ seed, fg = '#0F2B3A', bg = '#ffffff', size = 104 }) {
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
      style={{
        backgroundColor: bg,
        borderRadius: 10,
        display: 'block',
        flexShrink: 0,
        border: '1px solid #d5dfe7',
      }}
    >
      {renderFinder(0, 0)}
      {renderFinder(grid - 5, 0)}
      {renderFinder(0, grid - 5)}
      {cells}
    </svg>
  );
}

export function LdcClubPage({ club: propClub, allClubs, onBack, onSelectClub }) {
  const clubList = allClubs && allClubs.length > 0 ? allClubs : CLUBS;
  const club = useMemo(
    () =>
      propClub ||
      clubList.find((c) => c.slug === 'ldc') ||
      CLUBS.find((c) => c.slug === 'ldc') ||
      CLUBS[0],
    [propClub, clubList]
  );

  const pageRef = useRef(null);
  const roadStageRef = useRef(null);
  const roadPathRef = useRef(null);
  const roadProgressRef = useRef(null);
  const busRef = useRef(null);

  const [isMobile, setIsMobile] = useState(
    typeof window !== 'undefined' ? window.innerWidth <= 860 : false
  );
  const [pinPositions, setPinPositions] = useState([]);
  const [following, setFollowing] = useState(false);

  const [eventFilter, setEventFilter] = useState('upcoming');
  const [galleryFilter, setGalleryFilter] = useState('All');

  const [selectedEvent, setSelectedEvent] = useState(null);
  const [showMyPasses, setShowMyPasses] = useState(false);
  const [registeredTickets, setRegisteredTickets] = useState({});
  const [scanNotice, setScanNotice] = useState(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');

  // Keep viewport breakpoint synced for desktop winding road vs mobile rail road
  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 860);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Gentle grounded entrance reveal (no chaotic floating)
  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from('.ldc-reveal', {
        y: 18,
        opacity: 0,
        duration: 0.55,
        stagger: 0.06,
        ease: 'power2.out',
        clearProps: 'transform',
      });
    }, pageRef);
    return () => ctx.revert();
  }, []);

  // Compute exact SVG road stop pin positions & animate the yellow LDC bus smoothly on scroll
  useEffect(() => {
    const pathEl = roadPathRef.current;
    const progressEl = roadProgressRef.current;
    const stageEl = roadStageRef.current;
    const busEl = busRef.current;
    if (!pathEl || !stageEl || !busEl) return;

    const totalLen = pathEl.getTotalLength();
    const vb = isMobile ? MOBILE_ROAD_VIEWBOX : DESKTOP_ROAD_VIEWBOX;

    if (progressEl) {
      progressEl.style.strokeDasharray = `${totalLen}`;
      progressEl.style.strokeDashoffset = `${totalLen}`;
    }

    const updatePins = () => {
      const pts = PAST_ROAD_STOPS.map((stop) => {
        const pt = pathEl.getPointAtLength(totalLen * stop.progress);
        return {
          id: stop.id,
          leftPct: (pt.x / vb.width) * 100,
          topPct: (pt.y / vb.height) * 100,
        };
      });
      setPinPositions(pts);
    };
    updatePins();

    let currentProg = 0.02;
    let targetProg = 0.02;
    let rafId = 0;

    const computeTargetProgress = () => {
      const rect = stageEl.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      // Start moving as the road enters the middle of the viewport, finish near bottom
      const start = vh * 0.52;
      const totalScroll = Math.max(1, rect.height - vh * 0.15);
      const raw = (start - rect.top) / totalScroll;
      targetProg = Math.min(0.985, Math.max(0.015, raw));
    };

    const placeBus = (p) => {
      const rect = stageEl.getBoundingClientRect();
      const dist = p * totalLen;
      const pt = pathEl.getPointAtLength(dist);
      const ahead = pathEl.getPointAtLength(Math.min(totalLen, dist + 6));
      const behind = pathEl.getPointAtLength(Math.max(0, dist - 6));

      // Convert SVG coordinates into rendered pixel coordinates (preserveAspectRatio="none")
      const scaleX = rect.width / vb.width;
      const scaleY = rect.height / vb.height;
      const px = pt.x * scaleX;
      const py = pt.y * scaleY;

      const dx = (ahead.x - behind.x) * scaleX;
      const dy = (ahead.y - behind.y) * scaleY;
      const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;

      const bw = busEl.offsetWidth || (isMobile ? 68 : 96);
      const bh = busEl.offsetHeight || bw * 0.45;

      busEl.style.transform = `translate3d(${px - bw / 2}px, ${py - bh / 2}px, 0) rotate(${angleDeg.toFixed(2)}deg)`;

      if (progressEl) {
        progressEl.style.strokeDashoffset = `${totalLen * (1 - p)}`;
      }
    };

    computeTargetProgress();
    currentProg = targetProg;
    placeBus(currentProg);

    const tick = () => {
      const diff = targetProg - currentProg;
      if (Math.abs(diff) > 0.0002) {
        currentProg += diff * 0.12;
        placeBus(currentProg);
      }
      rafId = requestAnimationFrame(tick);
    };

    const onScroll = () => computeTargetProgress();
    const onResize = () => {
      updatePins();
      computeTargetProgress();
      placeBus(currentProg);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
    };
  }, [isMobile]);

  const upcomingEvents = club.events.filter((e) => e.status === 'upcoming');
  const pastEvents = club.events.filter((e) => e.status === 'past');
  const visibleEvents =
    eventFilter === 'all' ? club.events : eventFilter === 'upcoming' ? upcomingEvents : pastEvents;

  const filteredGallery =
    galleryFilter === 'All'
      ? GALLERY_PLACEHOLDERS
      : GALLERY_PLACEHOLDERS.filter((item) => item.category === galleryFilter);

  const myClubTickets = Object.values(registeredTickets).filter((tk) => tk.clubSlug === club.slug);
  const currentTicket = selectedEvent ? registeredTickets[selectedEvent.id] : null;

  const handleOpenRegistration = (ev) => {
    setSelectedEvent(ev);
    setScanNotice(null);
    setFullName('');
    setEmail('');
  };

  const handleRegister = (e) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim() || !selectedEvent) return;
    const ticketId = `EC-LDC-${Math.floor(100000 + Math.random() * 900000)}`;
    setRegisteredTickets((prev) => ({
      ...prev,
      [selectedEvent.id]: {
        ticketId,
        clubSlug: club.slug,
        clubName: club.name,
        event: selectedEvent,
        holder: fullName.trim(),
        email: email.trim(),
        state: 'VALID',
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
        text: `200 OK · Entry granted. Pass marked VALID → USED at ${nowTime}.`,
      });
    } else {
      setScanNotice({
        type: 'conflict',
        text: `409 Conflict · Pass already checked in at ${tk.checkedInAt}.`,
      });
    }
  };

  const scrollToSection = (id) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const renderStopVisual = (stop) => {
    if (stop.visualType === 'mountain') {
      return (
        <>
          <img
            src="/assets/clubs/ldc/mountain.png"
            alt="Mountain landscape"
            className="ldc-stop-sticker ldc-stop-sticker--lg"
          />
          <img
            src="/assets/clubs/ldc/signpost.png"
            alt="Adventure and Explore signpost"
            className="ldc-stop-sticker"
          />
        </>
      );
    }

    if (stop.visualType === 'sports') {
      return (
        <div className="ldc-ball-tray" aria-label="Club sports icons">
          <div className="ldc-ball-item">
            <img src="/assets/clubs/ldc/soccer-halftone.png" alt="Football" />
          </div>
          <div className="ldc-ball-item">
            <img src="/assets/clubs/ldc/basketball.png" alt="Basketball" />
          </div>
          <div className="ldc-ball-item">
            <img src="/assets/clubs/ldc/volleyball.png" alt="Volleyball" />
          </div>
          <div className="ldc-ball-item">
            <img src="/assets/clubs/ldc/wc-tennis.png" alt="Tennis" />
          </div>
          <div className="ldc-ball-item">
            <img src="/assets/clubs/ldc/wc-baseball.png" alt="Baseball" />
          </div>
          <div className="ldc-ball-item">
            <img src="/assets/clubs/ldc/wc-8ball.png" alt="Billiards" />
          </div>
        </div>
      );
    }

    if (stop.visualType === 'campfire') {
      return (
        <>
          <img
            src="/assets/clubs/ldc/campfire.png"
            alt="Campfire"
            className="ldc-stop-sticker ldc-stop-sticker--lg"
          />
          <div style={{ textAlign: 'right' }}>
            <div className="ldc-mono" style={{ fontSize: 11, fontWeight: 700, color: '#c94a1e' }}>
              EVENING EDITION
            </div>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#0f2b3a', marginTop: 4 }}>
              Music, tea &amp; open skies
            </div>
          </div>
        </>
      );
    }

    return (
      <>
        <img
          src="/assets/clubs/ldc/road-ref.png"
          alt="Winding road expedition"
          className="ldc-stop-sticker ldc-stop-sticker--lg"
        />
        <div style={{ textAlign: 'right' }}>
          <div className="ldc-mono" style={{ fontSize: 11, fontWeight: 700, color: '#4f6b7c' }}>
            ON THE ROAD
          </div>
          <div style={{ fontSize: 14, fontWeight: 700, color: '#0f2b3a', marginTop: 4 }}>
            Campus to coast &amp; beyond
          </div>
        </div>
      </>
    );
  };

  const vb = isMobile ? MOBILE_ROAD_VIEWBOX : DESKTOP_ROAD_VIEWBOX;
  const roadD = isMobile ? MOBILE_ROAD_D : DESKTOP_ROAD_D;

  return (
    <div ref={pageRef} className="ldc-page">
      {/* Minimal White Sticky Header */}
      <header className="ldc-topbar">
        <div className="ldc-container ldc-topbar-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <button type="button" className="ldc-pill-btn" onClick={onBack}>
              <ArrowLeft size={15} />
              EventCheck
            </button>
            <EventCheckLogo variant="dark" height={20} />
          </div>

          <button
            type="button"
            className="ldc-pill-btn ldc-pill-btn--primary"
            onClick={() => setShowMyPasses(true)}
          >
            <Ticket size={15} />
            My Passes ({myClubTickets.length})
          </button>
        </div>
      </header>

      {/* Clean Club Switcher Rail */}
      <nav className="ldc-switcher" aria-label="Campus clubs">
        <div className="ldc-container ldc-switcher-inner">
          <span
            className="ldc-mono"
            style={{ fontSize: 11, fontWeight: 700, color: '#6b8291', marginRight: 4 }}
          >
            Clubs:
          </span>
          {clubList.map((c) => (
            <button
              key={c.slug}
              type="button"
              onClick={() => onSelectClub(c.slug)}
              className={`ldc-switch-chip ${c.slug === 'ldc' ? 'is-active' : ''}`}
            >
              <img src={c.logo} alt="" style={{ width: 18, height: 18, objectFit: 'contain' }} />
              {c.shortName}
            </button>
          ))}
        </div>
      </nav>

      {/* Facebook / Instagram Style Centered Profile Header */}
      <section className="ldc-profile-section">
        <div className="ldc-container">
          <div className="ldc-cover ldc-reveal">
            <img src="/assets/clubs/ldc/cloud.png" alt="" className="ldc-cover-cloud-left" />
            <img src="/assets/clubs/ldc/cloud.png" alt="" className="ldc-cover-cloud-right" />
            <img
              src="/assets/clubs/ldc/mountain.png"
              alt="Mountain horizon"
              className="ldc-cover-mountain"
            />
            <span className="ldc-cover-tag ldc-mono">
              <Compass size={13} /> ESTIN · BÉJAÏA
            </span>
          </div>

          <div className="ldc-profile-center">
            <div className="ldc-avatar-ring ldc-reveal">
              <img src={club.logo} alt="LDC by ESTIN logo" />
            </div>

            <h1 className="ldc-display ldc-profile-name ldc-reveal">{club.name}</h1>
            <div className="ldc-profile-handle ldc-reveal">
              @ldc.estin · La Découverte Club
            </div>

            <p className="ldc-profile-bio ldc-reveal">
              Student-led discovery club at ESTIN connecting engineering students through
              outdoor trips, sports tournaments, campfires, and cultural road expeditions.
            </p>

            <div className="ldc-profile-stats ldc-reveal">
              <span className="ldc-stat-item">
                <strong>420</strong> members
              </span>
              <span className="ldc-stat-item">
                <strong>18</strong> past events
              </span>
              <span className="ldc-stat-item">
                <strong>{upcomingEvents.length}</strong> upcoming trips
              </span>
              <span className="ldc-stat-item">
                <strong>ESTIN</strong> campus
              </span>
            </div>

            <div className="ldc-profile-actions ldc-reveal">
              <button
                type="button"
                className="ldc-pill-btn ldc-pill-btn--yellow"
                onClick={() => scrollToSection('ldc-upcoming')}
              >
                <Ticket size={15} />
                Register for Next Trip
              </button>
              <button
                type="button"
                className="ldc-pill-btn"
                onClick={() => scrollToSection('ldc-journey')}
              >
                <MapPin size={15} />
                Our Road Map
              </button>
              <button
                type="button"
                className="ldc-pill-btn"
                onClick={() => scrollToSection('ldc-gallery')}
              >
                <Camera size={15} />
                Gallery
              </button>
              <button
                type="button"
                className={`ldc-pill-btn ${following ? 'ldc-pill-btn--primary' : ''}`}
                onClick={() => setFollowing((f) => !f)}
              >
                {following ? 'Following ✓' : '+ Follow Club'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Winding Road Journey — Previous Events */}
      <section id="ldc-journey" className="ldc-journey-section">
        <div className="ldc-container">
          <div className="ldc-section-heading">
            <span className="ldc-section-kicker ldc-mono">
              <Compass size={13} /> Scroll to drive the route
            </span>
            <h2 className="ldc-display ldc-section-title">Where We Have Been</h2>
            <p className="ldc-section-sub">
              Every chapter of LDC laid out along the road — trips, sports tournaments,
              campfires, and student expeditions.
            </p>
          </div>

          <div ref={roadStageRef} className="ldc-road-stage">
            {/* Winding Asphalt SVG Road */}
            <svg
              className="ldc-road-svg"
              viewBox={`0 0 ${vb.width} ${vb.height}`}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {/* Soft outer shoulder */}
              <path
                d={roadD}
                fill="none"
                stroke="#EDF2F6"
                strokeWidth={isMobile ? 48 : 88}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Dark crisp curb border */}
              <path
                d={roadD}
                fill="none"
                stroke="#0F2B3A"
                strokeWidth={isMobile ? 36 : 64}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Asphalt road body */}
              <path
                d={roadD}
                fill="none"
                stroke="#263038"
                strokeWidth={isMobile ? 30 : 54}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Subtle yellow progress centerline behind bus */}
              <path
                ref={roadProgressRef}
                d={roadD}
                fill="none"
                stroke="#F2CA27"
                strokeWidth={isMobile ? 4 : 6}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.9"
              />
              {/* Dashed white road lane divider */}
              <path
                ref={roadPathRef}
                d={roadD}
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={isMobile ? 2.5 : 3.5}
                strokeDasharray="16 18"
                strokeLinecap="round"
                opacity="0.88"
              />
            </svg>

            {/* Map Pins Anchored Directly On The Road */}
            {pinPositions.map((pin) => (
              <img
                key={pin.id}
                src="/assets/clubs/ldc/map-pin.png"
                alt=""
                className="ldc-stop-pin"
                style={{
                  left: `${pin.leftPct}%`,
                  top: `${pin.topPct}%`,
                }}
              />
            ))}

            {/* Scroll-Driven Yellow LDC Bus */}
            <img
              ref={busRef}
              src="/assets/clubs/ldc/ldc-bus.png"
              alt="LDC excursion bus"
              className="ldc-bus-actor"
            />

            {/* Alternating Grounded Previous Event Chapter Cards */}
            <div className="ldc-stops-layer">
              {PAST_ROAD_STOPS.map((stop) => (
                <div key={stop.id} className={`ldc-stop-row is-${stop.side}`}>
                  <article className="ldc-stop-card">
                    <div className={`ldc-stop-visual ${stop.visualClass}`}>
                      {renderStopVisual(stop)}
                    </div>
                    <div className="ldc-stop-body">
                      <div className="ldc-stop-meta">
                        <span className="ldc-stop-badge ldc-mono">
                          <MapPin size={12} /> {stop.badge}
                        </span>
                        <span className="ldc-stop-year">{stop.year}</span>
                      </div>
                      <h3 className="ldc-display ldc-stop-title">{stop.title}</h3>
                      <p className="ldc-stop-desc">{stop.description}</p>
                      <div className="ldc-stop-list">
                        {stop.items.map((item) => (
                          <div key={item.name} className="ldc-stop-list-item">
                            <span>{item.name}</span>
                            <span>{item.meta}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </article>
                </div>
              ))}
            </div>
          </div>

          <div className="ldc-station-banner ldc-mono">
            <Flag size={15} color="#F2CA27" />
            Next Station · Upcoming Events &amp; Registration
          </div>
        </div>
      </section>

      {/* Upcoming Events & Registration Section */}
      <section id="ldc-upcoming" className="ldc-events-section">
        <div className="ldc-container">
          <div className="ldc-section-heading" style={{ marginBottom: 28 }}>
            <h2 className="ldc-display ldc-section-title">Upcoming Events</h2>
            <p className="ldc-section-sub">
              Reserve your free digital QR pass below. Outdoor trips include a live 5-day
              weather outlook.
            </p>
          </div>

          <div className="ldc-filter-bar">
            {[
              { key: 'upcoming', label: `Upcoming (${upcomingEvents.length})` },
              { key: 'all', label: `All (${club.events.length})` },
              { key: 'past', label: `Past (${pastEvents.length})` },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setEventFilter(tab.key)}
                className={`ldc-filter-pill ${eventFilter === tab.key ? 'is-active' : ''}`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="ldc-events-grid">
            {visibleEvents.map((ev) => {
              const registered = registeredTickets[ev.id];
              const isPast = ev.status === 'past';
              const taken = ev.seatsTaken + (registered ? 1 : 0);
              const seatsLeft = Math.max(0, ev.seatsTotal - taken);
              const fillPct = Math.min(100, Math.round((taken / ev.seatsTotal) * 100));

              return (
                <article key={ev.id} className={`ldc-event-card ${isPast ? 'is-past' : ''}`}>
                  <div>
                    <div className="ldc-event-top-row">
                      <span className="ldc-event-date-chip">
                        <Calendar size={13} /> {ev.date}
                      </span>
                      <span className="ldc-event-mode-chip ldc-mono">
                        {isPast ? 'Completed' : ev.outdoor ? 'Outdoor Trip' : 'Club Event'}
                      </span>
                    </div>

                    <h3 className="ldc-display ldc-event-title">{ev.title}</h3>
                    <p className="ldc-event-desc">{ev.description}</p>

                    <div className="ldc-event-meta">
                      <div className="ldc-event-meta-row">
                        <MapPin size={14} color="#c94a1e" />
                        <span>{ev.venue}</span>
                      </div>
                      <div className="ldc-event-meta-row">
                        <Users size={14} color="#4f6b7c" />
                        <span>
                          {isPast
                            ? `${ev.seatsTaken} students attended`
                            : `${seatsLeft} of ${ev.seatsTotal} seats left`}
                        </span>
                      </div>
                      {ev.outdoor && ev.weather && (
                        <div className="ldc-event-meta-row">
                          <CloudSun size={14} color="#2e7ab8" />
                          <span>{ev.weather}</span>
                        </div>
                      )}
                    </div>

                    {!isPast && (
                      <div className="ldc-seat-bar" aria-hidden="true">
                        <div className="ldc-seat-bar-fill" style={{ width: `${fillPct}%` }} />
                      </div>
                    )}

                    {ev.forecast && !isPast && (
                      <div className="ldc-forecast-row">
                        {ev.forecast.map((f) => (
                          <div key={f.day} className="ldc-forecast-day">
                            <span>{f.day}</span>
                            <strong>{f.temp}</strong>
                            <span>{f.cond}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {!isPast && (
                    <button
                      type="button"
                      className={`ldc-pill-btn ${
                        registered ? 'ldc-pill-btn--primary' : 'ldc-pill-btn--yellow'
                      }`}
                      style={{ width: '100%', justifyContent: 'center', padding: '12px 18px' }}
                      onClick={() => handleOpenRegistration(ev)}
                    >
                      <Ticket size={15} />
                      {registered ? 'View My QR Pass' : 'Register & Get Free Pass'}
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Photo Gallery — Clean Placeholders Ready for Real Club Photos */}
      <section id="ldc-gallery" className="ldc-gallery-section">
        <div className="ldc-container">
          <div className="ldc-section-heading" style={{ marginBottom: 24 }}>
            <h2 className="ldc-display ldc-section-title">Photo Gallery</h2>
            <p className="ldc-section-sub">
              Frames prepared for real LDC moments. Swap any placeholder with your club photos
              whenever you are ready.
            </p>
          </div>

          <div className="ldc-filter-bar">
            {['All', 'Trips', 'Sports', 'Campfires'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setGalleryFilter(cat)}
                className={`ldc-filter-pill ${galleryFilter === cat ? 'is-active' : ''}`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="ldc-gallery-grid">
            {filteredGallery.map((slot) => (
              <div key={slot.id} className={`ldc-gallery-slot ${slot.span}`}>
                <span className="ldc-gallery-slot-tag ldc-mono">{slot.category}</span>
                <div className="ldc-gallery-icon-box">
                  <Camera size={20} />
                </div>
                <div className="ldc-gallery-slot-title">{slot.title}</div>
                <div className="ldc-gallery-slot-meta">{slot.meta}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Grounded White Footer */}
      <footer className="ldc-footer">
        <div className="ldc-container ldc-footer-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <img src={club.logo} alt="LDC" style={{ width: 34, height: 34, objectFit: 'contain' }} />
            <div>
              <div style={{ fontWeight: 800, fontSize: 14, color: '#0f2b3a' }}>{club.name}</div>
              <div className="ldc-mono" style={{ fontSize: 11, color: '#607988' }}>
                {club.motto}
              </div>
            </div>
          </div>

          <button type="button" className="ldc-pill-btn" onClick={onBack}>
            <ArrowLeft size={14} /> Back to EventCheck Home
          </button>
        </div>
      </footer>

      {/* Registration & QR Pass Modal */}
      {selectedEvent && (
        <div className="ldc-modal-backdrop" onClick={() => setSelectedEvent(null)}>
          <div className="ldc-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 16 }}>
              <div>
                <div className="ldc-mono" style={{ fontSize: 11, fontWeight: 700, color: '#c94a1e' }}>
                  {selectedEvent.date} · {selectedEvent.time}
                </div>
                <h3 className="ldc-display" style={{ fontSize: 26, margin: '4px 0 0' }}>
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
                  border: '1px solid #d5dfe7',
                  background: '#ffffff',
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
                <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 700 }}>
                  Full Name
                  <input
                    required
                    type="text"
                    className="ldc-input"
                    placeholder="e.g., Amine Benali"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </label>
                <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 700 }}>
                  ESTIN Email
                  <input
                    required
                    type="email"
                    className="ldc-input"
                    placeholder="student@estin.dz"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>
                <button
                  type="submit"
                  className="ldc-pill-btn ldc-pill-btn--yellow"
                  style={{ width: '100%', justifyContent: 'center', padding: '13px 18px', marginTop: 4 }}
                >
                  <CheckCircle2 size={16} />
                  Confirm Free Seat &amp; Issue QR Pass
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
                    borderRadius: 16,
                    background: '#f6f9fc',
                    border: '1px solid #d5dfe7',
                    flexWrap: 'wrap',
                  }}
                >
                  <DeterministicQrSvg seed={currentTicket.ticketId} />
                  <div style={{ flex: 1, minWidth: 160 }}>
                    <div
                      className="ldc-mono"
                      style={{ fontSize: 11, fontWeight: 700, color: '#2b7a3f' }}
                    >
                      <ShieldCheck size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                      {currentTicket.state}
                    </div>
                    <div style={{ fontWeight: 800, fontSize: 16, marginTop: 4 }}>
                      {currentTicket.holder}
                    </div>
                    <div style={{ fontSize: 12, color: '#5c7484', marginTop: 2 }}>
                      {currentTicket.email}
                    </div>
                    <div
                      className="ldc-mono"
                      style={{ fontSize: 12, fontWeight: 700, marginTop: 8, color: '#0f2b3a' }}
                    >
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
                      borderRadius: 12,
                      fontSize: 13,
                      fontWeight: 600,
                      background: scanNotice.type === 'success' ? '#edf8ef' : '#fef1ed',
                      color: scanNotice.type === 'success' ? '#1f6430' : '#a63318',
                      border: `1px solid ${scanNotice.type === 'success' ? '#b8e0c0' : '#f2c1b4'}`,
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

                <button
                  type="button"
                  className="ldc-pill-btn ldc-pill-btn--primary"
                  style={{ width: '100%', justifyContent: 'center', padding: '12px 18px' }}
                  onClick={() => simulateDoorScan(selectedEvent.id)}
                >
                  <ScanLine size={15} />
                  {currentTicket.state === 'USED' ? 'Test Repeat Scan (409)' : 'Simulate Door Check-In'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* My Passes Modal */}
      {showMyPasses && (
        <div className="ldc-modal-backdrop" onClick={() => setShowMyPasses(false)}>
          <div className="ldc-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3 className="ldc-display" style={{ fontSize: 26, margin: 0 }}>
                My LDC Passes ({myClubTickets.length})
              </h3>
              <button
                type="button"
                aria-label="Close passes"
                onClick={() => setShowMyPasses(false)}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  border: '1px solid #d5dfe7',
                  background: '#ffffff',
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
              <p style={{ fontSize: 14, color: '#5c7484', margin: 0 }}>
                No LDC passes yet. Register for an upcoming trip below to generate your free QR
                pass.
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
                      borderRadius: 14,
                      border: '1px solid #d5dfe7',
                      background: '#f8fbfd',
                    }}
                  >
                    <DeterministicQrSvg seed={tk.ticketId} size={74} />
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 14 }}>{tk.event.title}</div>
                      <div style={{ fontSize: 12, color: '#5c7484', marginTop: 2 }}>
                        {tk.event.date} · {tk.state}
                      </div>
                      <div className="ldc-mono" style={{ fontSize: 11, fontWeight: 700, marginTop: 4 }}>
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

export default LdcClubPage;
