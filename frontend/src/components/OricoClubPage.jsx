import React, { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Camera,
  CheckCircle2,
  CloudSun,
  MapPin,
  ScanLine,
  ShieldCheck,
  Ticket,
  Users,
  X,
} from 'lucide-react';
import { CLUBS } from '../data/eventCheckData';
import { EventCheckLogo } from './EventCheckBrand';
import '../styles/orico-club.css';

const ORIGO_GALLERY = [
  {
    id: 'og1',
    category: 'Planting',
    title: 'Amizour Ridge Planting',
    meta: 'Portrait photo',
    frameSrc: '/assets/clubs/orico/frames/frame-baroque-olive.png',
    aspect: '3 / 4',
    windowStyle: { top: '16%', right: '18%', bottom: '16%', left: '18%', borderRadius: '4px' },
    tilt: '-2deg',
    width: 280,
  },
  {
    id: 'og2',
    category: 'Cleanups',
    title: 'Tichy Coastline Crew',
    meta: 'Landscape photo',
    frameSrc: '/assets/clubs/orico/frames/frame-botanical-scrap.png',
    aspect: '4 / 3',
    windowStyle: { top: '18%', right: '14%', bottom: '24%', left: '16%', borderRadius: '3px' },
    tilt: '1.8deg',
    width: 340,
  },
  {
    id: 'og3',
    category: 'Green AI',
    title: 'Eco-Compute Hackathon',
    meta: 'Square / 4:3 photo',
    frameSrc: '/assets/clubs/orico/frames/frame-moss-monitor.png',
    aspect: '10 / 9',
    windowStyle: { top: '15%', right: '12%', bottom: '24%', left: '10%', borderRadius: '4px' },
    tilt: '-1.5deg',
    width: 315,
  },
  {
    id: 'og4',
    category: 'Planting',
    title: 'Native Olive Saplings',
    meta: 'Portrait photo',
    frameSrc: '/assets/clubs/orico/frames/frame-kraft-polaroid.png',
    aspect: '6 / 7',
    windowStyle: { top: '11%', right: '12%', bottom: '23%', left: '12%', borderRadius: '2px' },
    tilt: '2.4deg',
    width: 265,
  },
  {
    id: 'og5',
    category: 'Cleanups',
    title: 'Sorting & Zero-Waste',
    meta: 'Landscape group photo',
    frameSrc: '/assets/clubs/orico/frames/frame-wood-wide.png',
    aspect: '4 / 3',
    windowStyle: { top: '11%', right: '10%', bottom: '11%', left: '10%', borderRadius: '2px' },
    tilt: '-1.2deg',
    width: 330,
  },
  {
    id: 'og6',
    category: 'Green AI',
    title: 'Edge Sensor Prototype',
    meta: 'Oval portrait photo',
    frameSrc: '/assets/clubs/orico/frames/frame-oval-gold.png',
    aspect: '4 / 5',
    windowStyle: { top: '14%', right: '17%', bottom: '14%', left: '17%', borderRadius: '50%' },
    tilt: '1.6deg',
    width: 255,
  },
  {
    id: 'og7',
    category: 'Planting',
    title: 'Campus Green Courtyard',
    meta: 'Portrait photo',
    frameSrc: '/assets/clubs/orico/frames/frame-wood-green.png',
    aspect: '3 / 4',
    windowStyle: { top: '10%', right: '11%', bottom: '10%', left: '11%', borderRadius: '2px' },
    tilt: '-2.2deg',
    width: 260,
  },
];

function DoodleStar({ size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path
        d="M16 3 L19.4 11.4 L28.5 12.2 L21.6 18.2 L23.8 27 L16 22.1 L8.2 27 L10.4 18.2 L3.5 12.2 L12.6 11.4 Z"
        stroke="#E87424"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

function DoodleLoop({ width = 120 }) {
  return (
    <svg width={width} height={42} viewBox="0 0 140 46" fill="none" aria-hidden="true">
      <path
        d="M4 36 C 34 8, 78 6, 98 20 C 114 31, 90 42, 74 30 C 58 18, 96 4, 136 14"
        stroke="#E87424"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function DeterministicQrSvg({ seed, fg = '#242F12', bg = '#ffffff', size = 104 }) {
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

export function OrigoClubPage({ club: propClub, allClubs, onBack, onSelectClub }) {
  const clubList = allClubs && allClubs.length > 0 ? allClubs : CLUBS;
  const club = useMemo(
    () =>
      propClub ||
      clubList.find((c) => c.slug === 'toucan' || c.slug === 'origo') ||
      CLUBS.find((c) => c.slug === 'toucan') ||
      CLUBS[0],
    [propClub, clubList]
  );
  const pageRef = useRef(null);

  const [following, setFollowing] = useState(false);
  const [eventFilter, setEventFilter] = useState('upcoming');
  const [galleryFilter, setGalleryFilter] = useState('All');

  const [selectedEvent, setSelectedEvent] = useState(null);
  const [showMyPasses, setShowMyPasses] = useState(false);
  const [registeredTickets, setRegisteredTickets] = useState({});
  const [scanNotice, setScanNotice] = useState(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [teamName, setTeamName] = useState('');

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from('.origo-reveal', {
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

  const upcomingEvents = club.events.filter((e) => e.status === 'upcoming');
  const pastEvents = club.events.filter((e) => e.status === 'past');
  const visibleEvents =
    eventFilter === 'all' ? club.events : eventFilter === 'upcoming' ? upcomingEvents : pastEvents;

  const filteredGallery =
    galleryFilter === 'All'
      ? ORIGO_GALLERY
      : ORIGO_GALLERY.filter((g) => g.category === galleryFilter);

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
    const ticketId = `EC-ORI-${Math.floor(100000 + Math.random() * 900000)}`;
    setRegisteredTickets((prev) => ({
      ...prev,
      [selectedEvent.id]: {
        ticketId,
        clubSlug: club.slug,
        clubName: club.name,
        event: selectedEvent,
        holder: fullName.trim(),
        email: email.trim(),
        teamName: isTeam ? teamName.trim() || 'Green Squad' : null,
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
        text: `200 OK · Entry granted. Pass marked VALID → USED at ${nowTime}.`,
      });
    } else if (tk.state === 'USED') {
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

  return (
    <div ref={pageRef} className="origo-page">
      {/* Sticky Olive Glass Topbar */}
      <header className="origo-topbar">
        <div className="origo-wrap origo-topbar-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <button type="button" className="origo-btn" onClick={onBack}>
              <ArrowLeft size={15} />
              EventCheck
            </button>
            <EventCheckLogo variant="light" height={20} />
          </div>

          <button
            type="button"
            className="origo-btn origo-btn--gold"
            onClick={() => setShowMyPasses(true)}
          >
            <Ticket size={15} />
            My Passes ({myClubTickets.length})
          </button>
        </div>
      </header>

      {/* Club Switcher Rail */}
      <nav className="origo-switcher" aria-label="Campus clubs">
        <div className="origo-wrap origo-switcher-inner">
          <span
            className="origo-mono"
            style={{ fontSize: 11, fontWeight: 700, color: 'rgba(242,240,230,0.65)', marginRight: 4 }}
          >
            Clubs:
          </span>
          {clubList.map((c) => (
            <button
              key={c.slug}
              type="button"
              onClick={() => onSelectClub(c.slug)}
              className={`origo-chip ${c.slug === 'toucan' || c.slug === 'origo' ? 'is-active' : ''}`}
            >
              <img src={c.logo} alt="" style={{ width: 18, height: 18, objectFit: 'contain' }} />
              {c.shortName}
            </button>
          ))}
        </div>
      </nav>

      {/* Poster Masthead Hero */}
      <section className="origo-hero">
        <div className="origo-wrap">
          <div className="origo-eyebrow origo-mono origo-reveal">
            <span>The Experience · ESTIN Eco Club</span>
            <span>@origo.estin</span>
          </div>

          <div className="origo-masthead-row origo-reveal">
            <h1 className="origo-condensed origo-title-big">ORIGO CLUB</h1>
            <div className="origo-hero-logo-badge">
              <img src={club.logo} alt="Origo Club toucan logo" />
            </div>
            <p className="origo-hero-blurb-right">
              Overall, Origo brings together students who care about planting trees, restoring
              coastlines, and building technology that respects the planet.
            </p>
          </div>

          <div className="origo-script-row origo-reveal">
            <p className="origo-hero-blurb-left">
              From early-morning reforestation drives to low-carbon AI hackathons, every project
              we launch is designed to leave a lighter footprint.
            </p>
            <div className="origo-script origo-script-title">For living nature</div>
          </div>

          <div className="origo-hero-meta-bar origo-reveal">
            <div className="origo-stat-group">
              <span>
                <strong>380</strong> members
              </span>
              <span>
                <strong>1,240</strong> trees planted
              </span>
              <span>
                <strong>180 kg</strong> recycled
              </span>
              <span>
                <strong>{upcomingEvents.length}</strong> upcoming events
              </span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button
                type="button"
                className="origo-btn origo-btn--gold"
                onClick={() => scrollToSection('origo-upcoming')}
              >
                Join Next Event
              </button>
              <button
                type="button"
                className={`origo-btn ${following ? 'origo-btn--orange' : ''}`}
                onClick={() => setFollowing((f) => !f)}
              >
                {following ? 'Following ✓' : '+ Follow'}
              </button>
            </div>
          </div>
        </div>

        {/* Full-Bleed Forest Canopy Photo Band with Torn White Paper Edge */}
        <div className="origo-landscape-band">
          <svg
            className="origo-torn-top"
            viewBox="0 0 1200 40"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d="M0 0 L1200 0 L1200 18 L1160 28 L1115 14 L1065 25 L1012 12 L960 22 L900 10 L842 24 L780 14 L718 28 L655 12 L595 25 L535 13 L470 29 L405 14 L340 24 L278 11 L215 26 L152 13 L88 27 L38 15 L0 22 Z"
              fill="#556735"
            />
          </svg>

          <img
            src="/assets/clubs/orico/origo-valley-hero.jpg"
            alt="Sunlit Mediterranean mountain valley and pine forest"
            className="origo-landscape-photo"
          />

          <svg
            className="origo-torn-bottom"
            viewBox="0 0 1200 48"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d="M0 24 L36 16 L84 26 L132 14 L188 24 L245 12 L305 26 L360 15 L418 25 L478 11 L536 23 L594 14 L650 28 L712 15 L770 24 L828 11 L892 26 L948 15 L1010 24 L1068 12 L1132 25 L1200 16 L1200 48 L0 48 Z"
              fill="#EBEAE2"
            />
            <path
              d="M0 32 L45 25 L96 34 L152 24 L208 32 L268 22 L328 34 L388 24 L446 33 L506 20 L566 31 L624 23 L682 36 L742 25 L802 32 L860 22 L922 34 L980 24 L1042 32 L1102 22 L1162 33 L1200 26 L1200 48 L0 48 Z"
              fill="#556735"
            />
          </svg>
        </div>
      </section>

      {/* "WHAT'S GOOD" — Staggered Editorial Collage (unboxed PNGs directly on olive canvas) */}
      <section id="origo-good" className="origo-good-section">
        {/* Scattered transparent PNGs tucked organically into page margins */}
        <img
          src="/assets/clubs/orico/vine.png"
          alt=""
          className="origo-scatter-img"
          style={{ top: 28, right: 16, width: 138, transform: 'rotate(14deg)' }}
        />
        <img
          src="/assets/clubs/orico/moss-fingerprint.png"
          alt=""
          className="origo-scatter-img"
          style={{ top: 380, left: 18, width: 112, transform: 'rotate(-11deg)' }}
        />
        <img
          src="/assets/clubs/orico/bulb-white.png"
          alt=""
          className="origo-scatter-img"
          style={{ bottom: 110, right: 26, width: 120, transform: 'rotate(9deg)' }}
        />

        <div className="origo-wrap">
          <div className="origo-marker-heading-wrap">
            <div className="origo-marker-oval">
              <svg viewBox="0 0 420 120" fill="none" aria-hidden="true">
                <ellipse
                  cx="210"
                  cy="60"
                  rx="192"
                  ry="44"
                  transform="rotate(-3 210 60)"
                  stroke="#E87424"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <ellipse
                  cx="214"
                  cy="62"
                  rx="184"
                  ry="38"
                  transform="rotate(2 214 62)"
                  stroke="#E87424"
                  strokeWidth="1.2"
                  opacity="0.7"
                />
              </svg>
              <h2 className="origo-marker origo-marker-title">WHAT&apos;S GOOD</h2>
            </div>
          </div>

          <div className="origo-collage-grid">
            {/* Row 1: Connection with Nature */}
            <div className="origo-story-block col-left-text">
              <div className="origo-story-label">Connection with Nature</div>
              <p className="origo-story-text">
                Planting trees brings students out of lecture halls and straight into the soil.
                Together we restore olive groves, green our campus courtyard, and learn directly
                from local forestry guides.
              </p>
              <ul className="origo-story-list">
                <li>Amizour Olive Grove Drive — 300 saplings</li>
                <li>Gouraya Post-Fire Recovery — 420 trees</li>
                <li>ESTIN Green Courtyard Day — 85 volunteers</li>
              </ul>
            </div>

            <div className="origo-story-block col-right-art">
              <img
                src="/assets/clubs/orico/hand-sprout.png"
                alt="Hand holding living sprout"
                className="origo-inline-png"
                style={{ width: 220, transform: 'rotate(-4deg)' }}
              />
              <DoodleLoop width={120} />
            </div>

            {/* Row 2: Ocean & Coastline Care */}
            <div className="origo-story-block col-left-art">
              <img
                src="/assets/clubs/orico/earth-felt.png"
                alt="Earth felt globe"
                className="origo-inline-png"
                style={{ width: 176, transform: 'rotate(7deg)' }}
              />
              <img
                src="/assets/clubs/orico/recycle-bottles.png"
                alt="Plastic bottle recycle"
                className="origo-inline-png"
                style={{ width: 126, transform: 'rotate(-10deg)', marginTop: 48 }}
              />
            </div>

            <div className="origo-story-block col-center-text">
              <div className="origo-story-label">
                <DoodleStar size={20} /> Ocean &amp; Coastline Care
              </div>
              <p className="origo-story-text">
                Living beside the Mediterranean means protecting it. Our weekend shoreline sweeps
                recover plastic before it enters the sea and turn cleanup logs into open student
                environmental data.
              </p>
              <ul className="origo-story-list">
                <li>Tichy Beach Zero-Waste Drive — 104 volunteers</li>
                <li>Souk El Tenine Shoreline Sweep — 62 students</li>
                <li>180+ kg of plastic sorted &amp; recycled</li>
              </ul>
            </div>

            {/* Row 3: Zero Waste & Green AI */}
            <div className="origo-story-block col-left-text">
              <div className="origo-story-label">Circular Campus &amp; Recycling</div>
              <p className="origo-story-text">
                From plastic bottle recovery triangles to student e-waste repair nights, Origo
                turns everyday campus waste into reusable materials and practical habits.
              </p>
              <ul className="origo-story-list">
                <li>Bottle recovery &amp; sorting stations across ESTIN</li>
                <li>Student e-waste drop week — 68 devices saved</li>
                <li>Paperless digital event ticketing via EventCheck</li>
              </ul>
            </div>

            <div className="origo-story-block col-mid-art">
              <img
                src="/assets/clubs/orico/recycle-leaves.png"
                alt="Botanical recycle icon"
                className="origo-inline-png"
                style={{ width: 146, transform: 'rotate(-6deg)' }}
              />
              <img
                src="/assets/clubs/orico/vintage-globe.png"
                alt="Vintage engraved globe"
                className="origo-inline-png"
                style={{ width: 132, transform: 'rotate(8deg)', marginTop: 28 }}
              />
            </div>

            <div className="origo-story-block col-right-text">
              <div className="origo-story-label">Green AI Hackathons</div>
              <p className="origo-story-text">
                Even our hackathons respect nature. Teams build small, quantized AI models with
                strict compute budgets for wildfire detection, smart irrigation, and ocean care.
              </p>
            </div>

            {/* Row 4: Green AI Visual Anchor */}
            <div className="origo-story-block col-left-art">
              <img
                src="/assets/clubs/orico/bulb-kraft.png"
                alt="Eco kraft lightbulb"
                className="origo-inline-png"
                style={{ width: 148, transform: 'rotate(-7deg)' }}
              />
              <img
                src="/assets/clubs/orico/vine.png"
                alt=""
                className="origo-inline-png"
                style={{ width: 88, transform: 'rotate(16deg) scaleX(-1)', marginTop: -12 }}
              />
            </div>

            <div className="origo-story-block col-center-text">
              <div className="origo-story-label">
                <DoodleStar size={20} /> Peace, Impact &amp; Real Action
              </div>
              <p className="origo-story-text">
                We believe student engineering should serve the living world. Whether you show up
                with gardening gloves or a laptop running edge inference, there is a place for you
                in Origo Club.
              </p>
            </div>
          </div>

          <div className="origo-doodle-divider">
            <DoodleStar size={22} />
            <span className="origo-marker" style={{ fontSize: 28, color: '#f5c400' }}>
              join the next chapter
            </span>
            <DoodleStar size={22} />
          </div>
        </div>
      </section>

      {/* Upcoming Events & Green AI Hackathon Registration (Full Ocean Waves Background) */}
      <section id="origo-upcoming" className="origo-events-section">
        <div className="origo-events-ocean-bg" aria-hidden="true">
          <img
            src="/assets/clubs/orico/ocean-waves.gif"
            alt=""
            className="origo-events-ocean-gif"
          />
          <div className="origo-events-ocean-tint" />
        </div>

        <svg
          className="origo-torn-top"
          viewBox="0 0 1200 40"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M0 0 L1200 0 L1200 18 L1158 29 L1110 14 L1058 26 L1005 12 L950 24 L892 11 L835 25 L775 13 L712 28 L648 12 L588 26 L528 14 L465 29 L400 13 L336 25 L272 11 L210 27 L148 13 L84 26 L36 14 L0 22 Z"
            fill="#556735"
          />
        </svg>

        <div className="origo-wrap">
          <div className="origo-section-head">
            <h2 className="origo-condensed">UPCOMING EVENTS</h2>
            <p>
              Reserve a free QR pass for outdoor planting days or apply as a team for our
              low-carbon Green AI hackathon.
            </p>
          </div>

          <div className="origo-filter-bar">
            {[
              { key: 'upcoming', label: `Upcoming (${upcomingEvents.length})` },
              { key: 'all', label: `All (${club.events.length})` },
              { key: 'past', label: `Past (${pastEvents.length})` },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setEventFilter(tab.key)}
                className={`origo-filter-pill ${eventFilter === tab.key ? 'is-active' : ''}`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="origo-events-grid">
            {visibleEvents.map((ev) => {
              const registered = registeredTickets[ev.id];
              const isPast = ev.status === 'past';
              const isTeam = ev.mode === 'TEAM';
              const taken = ev.seatsTaken + (registered ? 1 : 0);
              const seatsLeft = Math.max(0, ev.seatsTotal - taken);
              const fillPct = Math.min(100, Math.round((taken / ev.seatsTotal) * 100));

              return (
                <article key={ev.id} className={`origo-event-card ${isPast ? 'is-past' : ''}`}>
                  <div>
                    <div className="origo-event-top">
                      <span className="origo-date-badge">
                        <Calendar size={13} /> {ev.date}
                      </span>
                      <span className="origo-mode-badge origo-mono">
                        {isPast ? 'Completed' : isTeam ? 'Team · Green AI' : 'Outdoor'}
                      </span>
                    </div>

                    <h3 className="origo-condensed origo-event-title">{ev.title}</h3>
                    <p className="origo-event-desc">{ev.description}</p>

                    <div className="origo-event-meta">
                      <div className="origo-event-meta-row">
                        <MapPin size={14} color="#F5C400" />
                        <span>{ev.venue}</span>
                      </div>
                      <div className="origo-event-meta-row">
                        <Users size={14} color="#E87424" />
                        <span>
                          {isPast
                            ? `${ev.seatsTaken} volunteers joined`
                            : `${seatsLeft} of ${ev.seatsTotal} spots open`}
                        </span>
                      </div>
                      {ev.outdoor && ev.weather && (
                        <div className="origo-event-meta-row">
                          <CloudSun size={14} color="#9FD3F2" />
                          <span>{ev.weather}</span>
                        </div>
                      )}
                    </div>

                    {!isPast && (
                      <div className="origo-seat-bar" aria-hidden="true">
                        <div className="origo-seat-bar-fill" style={{ width: `${fillPct}%` }} />
                      </div>
                    )}

                    {ev.forecast && !isPast && (
                      <div className="origo-forecast-row">
                        {ev.forecast.map((f) => (
                          <div key={f.day} className="origo-forecast-day">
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
                      className={`origo-btn ${
                        registered ? 'origo-btn--orange' : 'origo-btn--gold'
                      }`}
                      style={{ width: '100%', justifyContent: 'center', padding: '12px 18px' }}
                      onClick={() => openRegistration(ev)}
                    >
                      <Ticket size={15} />
                      {registered
                        ? 'View My Pass'
                        : isTeam
                          ? 'Apply as Team'
                          : 'Reserve Free Spot'}
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Vintage Botanical Framed Gallery Wall */}
      <section id="origo-gallery" className="origo-gallery-section">
        <div className="origo-wrap">
          <div className="origo-section-head">
            <div className="origo-script" style={{ fontSize: 'clamp(42px, 5vw, 60px)', color: '#e87424', marginBottom: 4 }}>
              Curated Memories
            </div>
            <h2 className="origo-condensed">GALLERY WALL</h2>
            <p>
              Antique botanical &amp; eco-tech frames waiting for Origo&apos;s real planting,
              coastline cleanup, and Green AI photos.
            </p>
          </div>

          <div className="origo-filter-bar">
            {['All', 'Planting', 'Cleanups', 'Green AI'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setGalleryFilter(cat)}
                className={`origo-filter-pill ${galleryFilter === cat ? 'is-active' : ''}`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="origo-wall">
            {filteredGallery.map((slot) => (
              <figure
                key={slot.id}
                className="origo-framed-item"
                style={{ width: slot.width, '--frame-tilt': slot.tilt }}
              >
                <div className="origo-frame-stage" style={{ aspectRatio: slot.aspect }}>
                  {/* Photo slot sits cleanly BEHIND the transparent PNG frame */}
                  <div className="origo-photo-window" style={slot.windowStyle}>
                    <Camera size={22} color="rgba(245, 196, 0, 0.72)" />
                    <span className="origo-photo-window-meta">{slot.meta}</span>
                  </div>

                  {/* Transparent botanical PNG frame overlay */}
                  <img
                    src={slot.frameSrc}
                    alt={`${slot.title} decorative frame`}
                    className="origo-frame-overlay"
                  />
                </div>

                <figcaption className="origo-frame-caption">
                  <span className="origo-frame-cat origo-mono">{slot.category}</span>
                  <span className="origo-marker origo-frame-title">{slot.title}</span>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="origo-footer">
        <div className="origo-wrap origo-footer-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: '50%',
                background: '#faf8f0',
                padding: 6,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <img
                src={club.logo}
                alt="Origo Club"
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
              />
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 14, color: '#f5c400' }}>{club.name}</div>
              <div className="origo-mono" style={{ fontSize: 11, color: 'rgba(242,240,230,0.75)' }}>
                {club.motto}
              </div>
            </div>
          </div>

          <button type="button" className="origo-btn" onClick={onBack}>
            <ArrowLeft size={14} /> Back to EventCheck Home
          </button>
        </div>
      </footer>

      {/* Registration / Team Application Modal */}
      {selectedEvent && (
        <div className="origo-modal-backdrop" onClick={() => setSelectedEvent(null)}>
          <div className="origo-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 16 }}>
              <div>
                <div className="origo-mono" style={{ fontSize: 11, fontWeight: 700, color: '#F5C400' }}>
                  {selectedEvent.date} · {selectedEvent.time}
                </div>
                <h3 className="origo-condensed" style={{ fontSize: 28, margin: '4px 0 0', color: '#fff' }}>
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
                  border: '1px solid rgba(242,240,230,0.35)',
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
                <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 700 }}>
                  Full Name
                  <input
                    required
                    type="text"
                    className="origo-input"
                    placeholder="e.g., Lina Haddad"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </label>
                <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 700 }}>
                  ESTIN Email
                  <input
                    required
                    type="email"
                    className="origo-input"
                    placeholder="student@estin.dz"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>
                {selectedEvent.mode === 'TEAM' && (
                  <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 700 }}>
                    Team Name
                    <input
                      required
                      type="text"
                      className="origo-input"
                      placeholder="e.g., GreenBits Squad"
                      value={teamName}
                      onChange={(e) => setTeamName(e.target.value)}
                    />
                  </label>
                )}
                <button
                  type="submit"
                  className="origo-btn origo-btn--gold"
                  style={{ width: '100%', justifyContent: 'center', padding: '13px 18px', marginTop: 4 }}
                >
                  <CheckCircle2 size={16} />
                  {selectedEvent.mode === 'TEAM'
                    ? 'Submit Team Application'
                    : 'Confirm Free Spot & Issue QR Pass'}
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
                    background: 'rgba(34, 43, 18, 0.55)',
                    border: '1px solid rgba(242,240,230,0.22)',
                    flexWrap: 'wrap',
                  }}
                >
                  <DeterministicQrSvg seed={currentTicket.ticketId} />
                  <div style={{ flex: 1, minWidth: 160 }}>
                    <div className="origo-mono" style={{ fontSize: 11, fontWeight: 700, color: '#F5C400' }}>
                      <ShieldCheck size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                      {currentTicket.state}
                    </div>
                    <div style={{ fontWeight: 800, fontSize: 16, marginTop: 4 }}>
                      {currentTicket.holder}
                    </div>
                    {currentTicket.teamName && (
                      <div style={{ fontSize: 12, color: '#ffb17a', marginTop: 2 }}>
                        Team: {currentTicket.teamName}
                      </div>
                    )}
                    <div style={{ fontSize: 12, opacity: 0.78, marginTop: 2 }}>
                      {currentTicket.email}
                    </div>
                    <div className="origo-mono" style={{ fontSize: 12, fontWeight: 700, marginTop: 8 }}>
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
                      background:
                        scanNotice.type === 'success'
                          ? 'rgba(118, 189, 34, 0.22)'
                          : 'rgba(232, 116, 36, 0.22)',
                      color: '#ffffff',
                      border: `1px solid ${scanNotice.type === 'success' ? '#76BD22' : '#E87424'}`,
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
                    className="origo-btn origo-btn--orange"
                    style={{ width: '100%', justifyContent: 'center', padding: '12px 18px' }}
                    onClick={() => simulateDoorScan(selectedEvent.id)}
                  >
                    <ScanLine size={15} />
                    {currentTicket.state === 'USED'
                      ? 'Test Repeat Scan (409)'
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
        <div className="origo-modal-backdrop" onClick={() => setShowMyPasses(false)}>
          <div className="origo-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3 className="origo-condensed" style={{ fontSize: 28, margin: 0, color: '#F5C400' }}>
                My Origo Passes ({myClubTickets.length})
              </h3>
              <button
                type="button"
                aria-label="Close passes"
                onClick={() => setShowMyPasses(false)}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  border: '1px solid rgba(242,240,230,0.35)',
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
              <p style={{ fontSize: 14, opacity: 0.82, margin: 0 }}>
                No Origo passes yet. Reserve a spot at a planting day or apply for our Green AI
                hackathon.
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
                      border: '1px solid rgba(242,240,230,0.22)',
                      background: 'rgba(34, 43, 18, 0.55)',
                    }}
                  >
                    <DeterministicQrSvg seed={tk.ticketId} size={74} />
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 14 }}>{tk.event.title}</div>
                      <div style={{ fontSize: 12, opacity: 0.78, marginTop: 2 }}>
                        {tk.event.date} · {tk.state}
                      </div>
                      <div className="origo-mono" style={{ fontSize: 11, fontWeight: 700, marginTop: 4, color: '#F5C400' }}>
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

export default OrigoClubPage;
