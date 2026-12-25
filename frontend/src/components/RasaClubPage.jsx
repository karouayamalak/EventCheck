import React, { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Calendar,
  Camera,
  CheckCircle2,
  Heart,
  MapPin,
  Music,
  Palette,
  ScanLine,
  ShieldCheck,
  Ticket,
  Trophy,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { CLUBS } from '../data/eventCheckData';
import { EventCheckLogo } from './EventCheckBrand';
import '../styles/rasa-club.css';

const PIANO_NOTES = [
  { note: 'C4', freq: 261.63, label: 'C', sharp: { note: 'C#4', freq: 277.18 } },
  { note: 'D4', freq: 293.66, label: 'D', sharp: { note: 'D#4', freq: 311.13 } },
  { note: 'E4', freq: 329.63, label: 'E', sharp: null },
  { note: 'F4', freq: 349.23, label: 'F', sharp: { note: 'F#4', freq: 369.99 } },
  { note: 'G4', freq: 392.0, label: 'G', sharp: { note: 'G#4', freq: 415.3 } },
  { note: 'A4', freq: 440.0, label: 'A', sharp: { note: 'A#4', freq: 466.16 } },
  { note: 'B4', freq: 493.88, label: 'B', sharp: null },
  { note: 'C5', freq: 523.25, label: 'C5', sharp: null },
];

const INITIAL_CHESS_6X6 = [
  ['♜', '♞', '♝', '♛', '♚', '♜'],
  ['♟', '♟', '♟', '♟', '♟', '♟'],
  ['', '', '', '', '', ''],
  ['', '', '', '', '', ''],
  ['♙', '♙', '♙', '♙', '♙', '♙'],
  ['♖', '♘', '♗', '♕', '♔', '♖'],
];

const PAINT_SWATCHES = [
  { name: 'Flame Orange', bg: '#FFE0C7', accent: '#E8631B', quote: '“Create boldly, share warmly.”' },
  { name: 'Periwinkle Sky', bg: '#DCE9FC', accent: '#4C78C4', quote: '“Music is the shorthand of emotion.”' },
  { name: 'Butter Cream', bg: '#FFF7D6', accent: '#C68B22', quote: '“Every book opens a new sky.”' },
  { name: 'Crimson Berry', bg: '#FADBD5', accent: '#9E2B0E', quote: '“Chess is imagination in motion.”' },
];

const RASA_GALLERY = [
  { id: 'rg1', category: 'Music', title: 'Acoustic & Vinyl Jam', meta: 'Drop landscape photo', tilt: '-2.2deg' },
  { id: 'rg2', category: 'Chess', title: 'Rasa Blitz Chess Open', meta: 'Drop tournament photo', tilt: '1.8deg' },
  { id: 'rg3', category: 'Arts', title: 'Palette & Coloring Table', meta: 'Drop workshop photo', tilt: '-1.5deg' },
  { id: 'rg4', category: 'Literature', title: 'Poetry & Book Swap', meta: 'Drop reading photo', tilt: '2.1deg' },
  { id: 'rg5', category: 'Charity', title: 'Books & Warmth Drive', meta: 'Drop volunteer photo', tilt: '-1.8deg' },
];

function DeterministicQrSvg({ seed, fg = '#160C08', bg = '#ffffff', size = 104 }) {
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
        border: '2px solid #160C08',
      }}
    >
      {renderFinder(0, 0)}
      {renderFinder(grid - 5, 0)}
      {renderFinder(0, grid - 5)}
      {cells}
    </svg>
  );
}

export function RasaClubPage({ club: propClub, allClubs, onBack, onSelectClub }) {
  const clubList = allClubs && allClubs.length > 0 ? allClubs : CLUBS;
  const club = useMemo(
    () =>
      propClub ||
      clubList.find((c) => c.slug === 'flame' || c.slug === 'rasa') ||
      CLUBS.find((c) => c.slug === 'flame') ||
      CLUBS[0],
    [propClub, clubList]
  );
  const pageRef = useRef(null);
  const audioCtxRef = useRef(null);

  const [following, setFollowing] = useState(false);
  const [activeNote, setActiveNote] = useState(null);
  const [board, setBoard] = useState(() => INITIAL_CHESS_6X6.map((row) => [...row]));
  const [selectedSq, setSelectedSq] = useState(null);
  const [swatchIdx, setSwatchIdx] = useState(0);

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
      gsap.from('.rasa-reveal', {
        y: 20,
        opacity: 0,
        duration: 0.5,
        stagger: 0.06,
        ease: 'power2.out',
        clearProps: 'transform',
      });
    }, pageRef);
    return () => ctx.revert();
  }, []);

  const playPianoTone = (noteName, freq) => {
    setActiveNote(noteName);
    setTimeout(() => setActiveNote((cur) => (cur === noteName ? null : cur)), 240);

    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') ctx.resume();

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(freq * 2, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.22, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);

      osc.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc2.start(now);
      osc.stop(now + 0.7);
      osc2.stop(now + 0.7);
    } catch {
      // Ignore if blocked
    }
  };

  const handleSquareClick = (r, c) => {
    if (!selectedSq) {
      if (board[r][c]) setSelectedSq([r, c]);
      return;
    }
    const [sr, sc] = selectedSq;
    if (sr === r && sc === c) {
      setSelectedSq(null);
      return;
    }
    const next = board.map((row) => [...row]);
    next[r][c] = next[sr][sc];
    next[sr][sc] = '';
    setBoard(next);
    setSelectedSq(null);
  };

  const resetBoard = () => {
    setBoard(INITIAL_CHESS_6X6.map((row) => [...row]));
    setSelectedSq(null);
  };

  const upcomingEvents = club.events.filter((e) => e.status === 'upcoming');
  const pastEvents = club.events.filter((e) => e.status === 'past');
  const visibleEvents =
    eventFilter === 'all' ? club.events : eventFilter === 'upcoming' ? upcomingEvents : pastEvents;

  const filteredGallery =
    galleryFilter === 'All'
      ? RASA_GALLERY
      : RASA_GALLERY.filter((g) => g.category === galleryFilter);

  const myClubTickets = Object.values(registeredTickets).filter((tk) => tk.clubSlug === club.slug);
  const currentTicket = selectedEvent ? registeredTickets[selectedEvent.id] : null;
  const activeSwatch = PAINT_SWATCHES[swatchIdx];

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
    const ticketId = `EC-RSA-${Math.floor(100000 + Math.random() * 900000)}`;
    setRegisteredTickets((prev) => ({
      ...prev,
      [selectedEvent.id]: {
        ticketId,
        clubSlug: club.slug,
        clubName: club.name,
        event: selectedEvent,
        holder: fullName.trim(),
        email: email.trim(),
        teamName: isTeam ? teamName.trim() || 'Rasa Squad' : null,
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
    <div ref={pageRef} className="rasa-page">
      {/* Top Bar */}
      <header className="rasa-topbar">
        <div className="rasa-wrap rasa-topbar-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <button type="button" className="rasa-btn" onClick={onBack}>
              <ArrowLeft size={15} />
              EventCheck
            </button>
            <EventCheckLogo variant="light" height={20} />
          </div>

          <button
            type="button"
            className="rasa-btn rasa-btn--flame"
            onClick={() => setShowMyPasses(true)}
          >
            <Ticket size={15} />
            My Passes ({myClubTickets.length})
          </button>
        </div>
      </header>

      {/* Club Switcher Strip */}
      <nav className="rasa-switcher" aria-label="Campus clubs">
        <div className="rasa-wrap rasa-switcher-inner">
          <span
            className="rasa-mono"
            style={{ fontSize: 11, fontWeight: 700, color: '#f9f0c6', marginRight: 4 }}
          >
            Clubs:
          </span>
          {clubList.map((c) => (
            <button
              key={c.slug}
              type="button"
              onClick={() => onSelectClub(c.slug)}
              className={`rasa-chip ${c.slug === 'flame' || c.slug === 'rasa' ? 'is-active' : ''}`}
            >
              <img src={c.logo} alt="" style={{ width: 18, height: 18, objectFit: 'contain' }} />
              {c.shortName}
            </button>
          ))}
        </div>
      </nav>

      {/* HERO — Tilted Checkerboard Scrapbook Board */}
      <section className="rasa-hero">
        <div className="rasa-checker-bg" aria-hidden="true" />

        <div className="rasa-wrap">
          <div className="rasa-hero-grid">
            <div className="rasa-hero-panel rasa-reveal">
              <div className="rasa-sticker-badge rasa-mono">
                A+ RASA CLUB · ESTIN
              </div>

              <h1 className="rasa-chunky rasa-hero-title">
                RASA <span>CLUB!</span>
              </h1>

              <p className="rasa-hero-bio">
                Literature, fine arts, music, chess &amp; charity all colliding in one energetic
                campus crew — jam sessions, book swaps, blitz chess, and community drives.
              </p>

              <div className="rasa-stats-pills">
                <span className="rasa-stat-pill">
                  <strong>360</strong> members
                </span>
                <span className="rasa-stat-pill">
                  <strong>5</strong> creative circles
                </span>
                <span className="rasa-stat-pill">
                  <strong>400+</strong> books donated
                </span>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <button
                  type="button"
                  className="rasa-btn rasa-btn--flame"
                  onClick={() => scrollToSection('rasa-upcoming')}
                >
                  <Ticket size={15} /> Join Next Event
                </button>
                <button
                  type="button"
                  className="rasa-btn rasa-btn--sky"
                  onClick={() => scrollToSection('rasa-zine')}
                >
                  <Music size={15} /> Play Piano &amp; Chess
                </button>
                <button
                  type="button"
                  className="rasa-btn"
                  onClick={() => setFollowing((f) => !f)}
                >
                  {following ? 'Following ✓' : '+ Follow'}
                </button>
              </div>
            </div>

            {/* Scrapbook Cutout Cluster */}
            <div className="rasa-hero-collage rasa-reveal">
              <img
                src="/assets/clubs/rasa/rainbow-book.png"
                alt="Imagination book"
                className="rasa-hero-cutout"
                style={{ top: -18, left: -12, width: 158, transform: 'rotate(-8deg)', zIndex: 2 }}
              />
              <img
                src="/assets/clubs/rasa/guitar-watercolor.png"
                alt="Watercolor guitar"
                className="rasa-hero-cutout"
                style={{ top: -14, right: -10, width: 170, transform: 'rotate(8deg)', zIndex: 3 }}
              />
              <div className="rasa-logo-sticker">
                <img src={club.logo} alt="Rasa Club flame emblem" />
              </div>
              <img
                src="/assets/clubs/rasa/piano-sticker.png"
                alt="Piano keyboard sticker"
                className="rasa-hero-cutout"
                style={{ bottom: -16, right: 12, width: 176, transform: 'rotate(-6deg)', zIndex: 5 }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* BLUE & BEIGE CHECKERBOARD PIANO SOUNDSTAGE + SCRAPBOOK */}
      <section id="rasa-zine" className="rasa-zine-section">
        <div className="rasa-wrap">
          <div className="rasa-section-head">
            <h2 className="rasa-chunky rasa-circle-title">MUSIC, ART &amp; PLAY</h2>
            <div>
              <span className="rasa-section-sub-pill">
                Play the live salon piano, move pieces on the chessboard, or mix colors on our zine board!
              </span>
            </div>
          </div>

          {/* Full-Width Playable Piano & Vinyl Jam Stage */}
          <div className="rasa-piano-stage">
            <div>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  marginBottom: 12,
                }}
              >
                <span className="rasa-sticker-badge rasa-mono" style={{ marginBottom: 0 }}>
                  <Volume2 size={14} /> A+ MUSIC &amp; PIANO JAM
                </span>
                <span className="rasa-mono" style={{ fontSize: 12, fontWeight: 800, color: '#8eb1e6' }}>
                  {activeNote ? `PLAYING: ${activeNote}` : 'TAP ANY PIANO KEY'}
                </span>
              </div>

              <h3 className="rasa-chunky" style={{ fontSize: 'clamp(28px, 3.6vw, 42px)', margin: '0 0 8px', color: '#f9f0c6' }}>
                Vinyls, Guitar &amp; Live Salon Piano
              </h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#fff3d1', margin: '0 0 18px', maxWidth: 560 }}>
                Acoustic open mics, painted vinyl listening sessions, and spontaneous piano jams
                every week at ESTIN.
              </p>

              <div className="rasa-piano" role="group" aria-label="Interactive piano keyboard">
                {PIANO_NOTES.map((k) => (
                  <React.Fragment key={k.note}>
                    <button
                      type="button"
                      className={`rasa-key-white ${activeNote === k.note ? 'is-playing' : ''}`}
                      onClick={() => playPianoTone(k.note, k.freq)}
                    >
                      {k.label}
                    </button>
                    {k.sharp && (
                      <div className="rasa-key-black-wrap">
                        <button
                          type="button"
                          aria-label={k.sharp.note}
                          className={`rasa-key-black ${
                            activeNote === k.sharp.note ? 'is-playing' : ''
                          }`}
                          onClick={() => playPianoTone(k.sharp.note, k.sharp.freq)}
                        />
                      </div>
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
              <img
                src="/assets/clubs/rasa/vinyl-records.png"
                alt="Painted vinyl records"
                className="rasa-png-cutout"
                style={{ height: 220 }}
              />
            </div>
          </div>

          {/* Asymmetric Scrapbook Spread (Chess, Books & Charity, Color Studio) */}
          <div className="rasa-scrap-spread">
            <div className="rasa-scrap-stack">
              {/* Chess & Mind Games */}
              <article className="rasa-zine-card rasa-zine-card--sky">
                <div className="rasa-card-top-strip rasa-card-top-strip--flame">
                  <span>A+ STRATEGY</span>
                  <Trophy size={14} />
                </div>

                <div className="rasa-art-flex">
                  <div>
                    <h3 className="rasa-chunky rasa-card-title">Chess &amp; Mind Games</h3>
                    <p className="rasa-card-desc">
                      Click a piece, then tap any square to move.
                    </p>
                  </div>
                  <img
                    src="/assets/clubs/rasa/chess-collage.png"
                    alt="Surreal chess collage"
                    className="rasa-png-cutout"
                    style={{ height: 102, borderRadius: 10, border: '2px solid #160c08' }}
                  />
                </div>

                <div className="rasa-chess-row">
                  <div className="rasa-board" role="grid" aria-label="Interactive mini chessboard">
                    {board.map((row, r) =>
                      row.map((piece, c) => {
                        const isLight = (r + c) % 2 === 0;
                        const isSel = selectedSq && selectedSq[0] === r && selectedSq[1] === c;
                        return (
                          <button
                            key={`${r}-${c}`}
                            type="button"
                            onClick={() => handleSquareClick(r, c)}
                            className={`rasa-sq ${isLight ? 'is-light' : 'is-dark'} ${
                              isSel ? 'is-selected' : ''
                            }`}
                          >
                            {piece}
                          </button>
                        );
                      })
                    )}
                  </div>

                  <div style={{ flex: 1, minWidth: 110 }}>
                    <p style={{ fontSize: 12.5, fontWeight: 700, margin: '0 0 10px' }}>
                      {selectedSq ? 'Tap destination square!' : 'Weekly blitz & Swiss cups.'}
                    </p>
                    <button type="button" className="rasa-btn" onClick={resetBoard}>
                      Reset Board
                    </button>
                  </div>
                </div>
              </article>

              {/* Literature & Charity */}
              <article className="rasa-zine-card rasa-zine-card--tilt-right">
                <div className="rasa-card-top-strip">
                  <span>A+ READING &amp; CHARITY</span>
                  <BookOpen size={14} />
                </div>

                <div className="rasa-art-flex">
                  <div>
                    <h3 className="rasa-chunky rasa-card-title">Books, Poetry &amp; Giving</h3>
                    <p className="rasa-card-desc">
                      Novel clubs, spoken-word nights, and our winter book &amp; warm-coat
                      charity drives.
                    </p>
                  </div>
                  <img
                    src="/assets/clubs/rasa/books-stack.png"
                    alt="Vintage book stack"
                    className="rasa-png-cutout"
                  />
                </div>

                <div style={{ display: 'grid', gap: 8 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      padding: '10px 14px',
                      borderRadius: 10,
                      background: '#ffffff',
                      border: '2px solid #160c08',
                      fontSize: 13,
                      fontWeight: 800,
                    }}
                  >
                    <span>
                      <BookOpen size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                      Monthly Book Swap
                    </span>
                    <span style={{ color: '#e8631b' }}>400+ books</span>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      padding: '10px 14px',
                      borderRadius: 10,
                      background: '#ffffff',
                      border: '2px solid #160c08',
                      fontSize: 13,
                      fontWeight: 800,
                    }}
                  >
                    <span>
                      <Heart size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                      Winter Books &amp; Warmth
                    </span>
                    <span style={{ color: '#e8631b' }}>Annual Charity</span>
                  </div>
                </div>
              </article>
            </div>

            {/* Right Column: Fine Arts & Coloring + Guitar Cutout */}
            <div className="rasa-scrap-stack">
              <article className="rasa-zine-card rasa-zine-card--tilt-left">
                <div className="rasa-card-top-strip rasa-card-top-strip--flame">
                  <span>A+ COLOR STUDIO</span>
                  <Palette size={14} />
                </div>

                <div className="rasa-art-flex">
                  <div>
                    <h3 className="rasa-chunky rasa-card-title">Painting, Sketch &amp; Color</h3>
                    <p className="rasa-card-desc">
                      Pick a color dab below! Watercolor afternoons, tote-bag painting, and
                      collaborative canvas nights.
                    </p>
                  </div>
                  <img
                    src="/assets/clubs/rasa/paint-palette.png"
                    alt="Wooden paint palette"
                    className="rasa-png-cutout"
                  />
                </div>

                <div className="rasa-swatch-row">
                  {PAINT_SWATCHES.map((sw, idx) => (
                    <button
                      key={sw.name}
                      type="button"
                      aria-label={sw.name}
                      className={`rasa-swatch ${swatchIdx === idx ? 'is-active' : ''}`}
                      style={{ backgroundColor: sw.accent }}
                      onClick={() => setSwatchIdx(idx)}
                    />
                  ))}
                  <span style={{ fontSize: 12.5, fontWeight: 800 }}>{activeSwatch.name}</span>
                </div>

                <div
                  style={{
                    padding: '14px 16px',
                    borderRadius: 12,
                    border: '2px solid #160c08',
                    backgroundColor: activeSwatch.bg,
                    fontWeight: 700,
                    fontSize: 14,
                  }}
                >
                  {activeSwatch.quote}
                </div>
              </article>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-around',
                  padding: '12px 16px',
                }}
              >
                <img
                  src="/assets/clubs/rasa/piano-sticker.png"
                  alt="Torn halftone piano sticker"
                  className="rasa-png-cutout"
                  style={{ height: 155, transform: 'rotate(-5deg)' }}
                />
                <img
                  src="/assets/clubs/rasa/guitar-watercolor.png"
                  alt="Watercolor acoustic guitar"
                  className="rasa-png-cutout"
                  style={{ height: 165, transform: 'rotate(7deg)' }}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* UPCOMING EVENTS */}
      <section id="rasa-upcoming" className="rasa-events-section">
        <div className="rasa-wrap">
          <div className="rasa-section-head" style={{ marginBottom: 28 }}>
            <h2 className="rasa-chunky rasa-circle-title">UPCOMING EVENTS</h2>
            <p>Grab a free QR pass for our acoustic salons or register for the Chess &amp; Charity Cup!</p>
          </div>

          <div className="rasa-filter-bar">
            {[
              { key: 'upcoming', label: `Upcoming (${upcomingEvents.length})` },
              { key: 'all', label: `All (${club.events.length})` },
              { key: 'past', label: `Past (${pastEvents.length})` },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setEventFilter(tab.key)}
                className={`rasa-filter-pill ${eventFilter === tab.key ? 'is-active' : ''}`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="rasa-events-grid">
            {visibleEvents.map((ev) => {
              const registered = registeredTickets[ev.id];
              const isPast = ev.status === 'past';
              const isTeam = ev.mode === 'TEAM';
              const taken = ev.seatsTaken + (registered ? 1 : 0);
              const seatsLeft = Math.max(0, ev.seatsTotal - taken);
              const fillPct = Math.min(100, Math.round((taken / ev.seatsTotal) * 100));

              return (
                <article key={ev.id} className={`rasa-event-card ${isPast ? 'is-past' : ''}`}>
                  <div>
                    <div className="rasa-card-top-strip" style={{ marginBottom: 14 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <Calendar size={13} /> {ev.date}
                      </span>
                      <span>{isPast ? 'DONE' : isTeam ? 'CHESS + CHARITY' : 'SALON'}</span>
                    </div>

                    <h3 className="rasa-chunky" style={{ fontSize: 28, margin: '0 0 8px' }}>
                      {ev.title}
                    </h3>
                    <p style={{ fontSize: 13.5, lineHeight: 1.55, color: '#36251d', margin: '0 0 12px' }}>
                      {ev.description}
                    </p>

                    <div style={{ display: 'grid', gap: 5, fontSize: 13, fontWeight: 700 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                        <MapPin size={14} color="#E8631B" />
                        <span>{ev.venue}</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                        <Users size={14} color="#160C08" />
                        <span>
                          {isPast
                            ? `${ev.seatsTaken} students attended`
                            : `${seatsLeft} of ${ev.seatsTotal} seats open`}
                        </span>
                      </div>
                    </div>

                    {!isPast && (
                      <div className="rasa-seat-bar" aria-hidden="true">
                        <div className="rasa-seat-bar-fill" style={{ width: `${fillPct}%` }} />
                      </div>
                    )}
                  </div>

                  {!isPast && (
                    <button
                      type="button"
                      className={`rasa-btn ${registered ? 'rasa-btn--sky' : 'rasa-btn--flame'}`}
                      style={{ width: '100%', justifyContent: 'center', padding: '11px 16px' }}
                      onClick={() => openRegistration(ev)}
                    >
                      <Ticket size={15} />
                      {registered
                        ? 'View My QR Pass'
                        : isTeam
                          ? 'Register Chess / Charity Entry'
                          : 'Grab Free QR Pass'}
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* SCRAPBOOK STICKER GALLERY */}
      <section id="rasa-gallery" className="rasa-gallery-section">
        <div className="rasa-wrap">
          <div className="rasa-section-head" style={{ marginBottom: 24 }}>
            <h2 className="rasa-chunky rasa-circle-title">RASA GALLERY</h2>
            <p>A+ trading-card frames ready for your club&apos;s music, chess, art &amp; charity photos!</p>
          </div>

          <div className="rasa-filter-bar">
            {['All', 'Music', 'Chess', 'Arts', 'Literature', 'Charity'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setGalleryFilter(cat)}
                className={`rasa-filter-pill ${galleryFilter === cat ? 'is-active' : ''}`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="rasa-sticker-wall">
            {filteredGallery.map((slot) => (
              <div
                key={slot.id}
                className="rasa-trading-card"
                style={{ '--card-tilt': slot.tilt }}
              >
                <div className="rasa-trading-header rasa-mono">
                  <span>A+ RASA</span>
                  <span>{slot.category}</span>
                </div>
                <div className="rasa-trading-window">
                  <Camera size={24} color="#E8631B" />
                  <span style={{ fontSize: 12, fontWeight: 700 }}>{slot.meta}</span>
                </div>
                <div className="rasa-chunky" style={{ fontSize: 20, textAlign: 'center' }}>
                  {slot.title}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="rasa-footer">
        <div className="rasa-wrap rasa-footer-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: '50%',
                background: '#f9f0c6',
                border: '2px solid #160c08',
                padding: 5,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <img src={club.logo} alt="Rasa" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 14, color: '#f9f0c6' }}>{club.name}</div>
              <div className="rasa-mono" style={{ fontSize: 11, color: '#ffb84d' }}>
                {club.motto}
              </div>
            </div>
          </div>

          <button type="button" className="rasa-btn" onClick={onBack}>
            <ArrowLeft size={14} /> Back to EventCheck Home
          </button>
        </div>
      </footer>

      {/* Registration Modal */}
      {selectedEvent && (
        <div className="rasa-modal-backdrop" onClick={() => setSelectedEvent(null)}>
          <div className="rasa-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 16 }}>
              <div>
                <div className="rasa-mono" style={{ fontSize: 11, fontWeight: 800, color: '#E8631B' }}>
                  {selectedEvent.date} · {selectedEvent.time}
                </div>
                <h3 className="rasa-chunky" style={{ fontSize: 28, margin: '4px 0 0' }}>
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
                  border: '2px solid #160c08',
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
                <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 800 }}>
                  Full Name
                  <input
                    required
                    type="text"
                    className="rasa-input"
                    placeholder="e.g., Rayan Meziane"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </label>
                <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 800 }}>
                  ESTIN Email
                  <input
                    required
                    type="email"
                    className="rasa-input"
                    placeholder="student@estin.dz"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>
                {selectedEvent.mode === 'TEAM' && (
                  <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 800 }}>
                    Team / Pair Name
                    <input
                      required
                      type="text"
                      className="rasa-input"
                      placeholder="e.g., Knights & Poets"
                      value={teamName}
                      onChange={(e) => setTeamName(e.target.value)}
                    />
                  </label>
                )}
                <button
                  type="submit"
                  className="rasa-btn rasa-btn--flame"
                  style={{ width: '100%', justifyContent: 'center', padding: '12px 18px', marginTop: 4 }}
                >
                  <CheckCircle2 size={16} />
                  {selectedEvent.mode === 'TEAM' ? 'Submit Entry' : 'Confirm Seat & Issue QR Pass'}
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
                    background: '#ffffff',
                    border: '2px solid #160c08',
                    flexWrap: 'wrap',
                  }}
                >
                  <DeterministicQrSvg seed={currentTicket.ticketId} />
                  <div style={{ flex: 1, minWidth: 160 }}>
                    <div className="rasa-mono" style={{ fontSize: 11, fontWeight: 800, color: '#2b7a3f' }}>
                      <ShieldCheck size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                      {currentTicket.state}
                    </div>
                    <div style={{ fontWeight: 800, fontSize: 16, marginTop: 4 }}>
                      {currentTicket.holder}
                    </div>
                    {currentTicket.teamName && (
                      <div style={{ fontSize: 12, color: '#E8631B', fontWeight: 800, marginTop: 2 }}>
                        Entry: {currentTicket.teamName}
                      </div>
                    )}
                    <div style={{ fontSize: 12, color: '#5b4c42', marginTop: 2 }}>
                      {currentTicket.email}
                    </div>
                    <div className="rasa-mono" style={{ fontSize: 12, fontWeight: 800, marginTop: 8 }}>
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
                      fontWeight: 700,
                      background: scanNotice.type === 'success' ? '#d8f3dc' : '#ffd6cc',
                      color: '#160c08',
                      border: '2px solid #160c08',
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
                    className="rasa-btn rasa-btn--sky"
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
        <div className="rasa-modal-backdrop" onClick={() => setShowMyPasses(false)}>
          <div className="rasa-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3 className="rasa-chunky" style={{ fontSize: 28, margin: 0 }}>
                My Rasa Passes ({myClubTickets.length})
              </h3>
              <button
                type="button"
                aria-label="Close passes"
                onClick={() => setShowMyPasses(false)}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  border: '2px solid #160c08',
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
              <p style={{ fontSize: 14, fontWeight: 700, margin: 0 }}>
                No Rasa passes yet. Grab a free pass for an upcoming salon or chess event!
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
                      border: '2px solid #160c08',
                      background: '#ffffff',
                    }}
                  >
                    <DeterministicQrSvg seed={tk.ticketId} size={74} />
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 14 }}>{tk.event.title}</div>
                      <div style={{ fontSize: 12, color: '#5b4c42', marginTop: 2 }}>
                        {tk.event.date} · {tk.state}
                      </div>
                      <div className="rasa-mono" style={{ fontSize: 11, fontWeight: 800, marginTop: 4, color: '#E8631B' }}>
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

export default RasaClubPage;
