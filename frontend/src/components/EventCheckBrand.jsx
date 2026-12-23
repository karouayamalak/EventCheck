import React, { useEffect, useRef } from 'react';

/**
 * Standalone EventCheck Brand Symbol matching the uploaded EventCheck identity.
 */
export function EventCheckSymbol({
  size = 40,
  arcColor = 'currentColor',
  barColor = '#E44A42',
  className = '',
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M46 17.5C41.8 13.8 36.2 11.8 30 11.8C17.5 11.8 8.8 20.5 8.8 32C8.8 43.5 17.5 52.2 30 52.2C36.2 52.2 41.8 50.2 46 46.5"
        stroke={arcColor}
        strokeWidth="9.5"
        strokeLinecap="round"
      />
      <rect x="27" y="27.25" width="23" height="9.5" rx="4.75" fill={barColor} />
    </svg>
  );
}

/**
 * Uses the crisp extracted PNGs of the user's exact uploaded EventCheck wordmark.
 */
export function EventCheckLogo({ variant = 'dark', height = 30, className = '' }) {
  const src =
    variant === 'light'
      ? '/assets/eventcheck-logo-light.png'
      : '/assets/eventcheck-logo-dark.png';

  return (
    <img
      src={src}
      alt="EventCheck"
      className={className}
      style={{
        height: 'auto',
        maxHeight: height,
        maxWidth: '100%',
        width: 'auto',
        objectFit: 'contain',
        display: 'block',
      }}
    />
  );
}

/**
 * Pure-SVG Vector EventCheck Hero ClipPath (1115x428) — zero font dependency inside clipPath!
 * Sculpted top EventCheck Crest (exact World Cup central emblem proportions) +
 * solid geometric block EVENTCHECK lettering spanning 100% of the lower frame.
 */
export function EventCheckHeroMaskDef() {
  return (
    <svg
      viewBox="0 0 1115 428"
      width="0"
      height="0"
      style={{ position: 'absolute' }}
      aria-hidden="true"
    >
      <defs>
        <clipPath
          id="eventcheck-hero-mask"
          clipPathUnits="objectBoundingBox"
          transform="scale(0.00089686, 0.00233645)"
        >
          {/* Monumental Sculpted EventCheck Crest (Center Top Emblem, y: 12..305) */}
          <path d="M557.5 12 C464 12 400 74 400 158 C400 242 464 304 557.5 304 C604 304 645 286 674 256 L630 212 C611 232 586 244 557.5 244 C499 244 460 207 460 158 C460 109 499 72 557.5 72 C586 72 611 84 630 104 L674 60 C645 30 604 12 557.5 12 Z" />
          <rect x="536" y="128" width="166" height="58" rx="29" />
          {/* Left & Right Sculpted Trophy-Style Wing Pillars */}
          <path d="M292 38 H366 V278 H292 Z" />
          <path d="M749 38 H823 L898 158 L823 278 H749 L818 158 Z" />

          {/* Solid Geometric Vector Block Letters: E V E N T C H E C K (y: 334..424) */}
          {/* E */}
          <path d="M20 334 H104 V353 H46 V370 H94 V388 H46 V405 H104 V424 H20 Z" />
          {/* V */}
          <path d="M120 334 H148 L170 398 L192 334 H220 L185 424 H155 Z" />
          {/* E */}
          <path d="M236 334 H320 V353 H262 V370 H310 V388 H262 V405 H320 V424 H236 Z" />
          {/* N */}
          <path d="M336 334 H364 L402 390 V334 H428 V424 H400 L362 368 V424 H336 Z" />
          {/* T */}
          <path d="M444 334 H536 V354 H504 V424 H476 V354 H444 Z" />
          {/* C */}
          <path d="M554 352 C554 340 564 334 578 334 H638 V354 H582 V404 H638 V424 H578 C564 424 554 418 554 406 Z" />
          {/* H */}
          <path d="M656 334 H684 V369 H718 V334 H746 V424 H718 V389 H684 V424 H656 Z" />
          {/* E */}
          <path d="M764 334 H848 V353 H790 V370 H838 V388 H790 V405 H848 V424 H764 Z" />
          {/* C */}
          <path d="M866 352 C866 340 876 334 890 334 H950 V354 H894 V404 H950 V424 H890 C876 424 866 418 866 406 Z" />
          {/* K (with Checkmark Arm!) */}
          <path d="M968 334 H996 V374 L1042 334 H1082 L1030 378 L1088 424 H1046 L1006 390 L996 398 V424 H968 Z" />
        </clipPath>
      </defs>
    </svg>
  );
}

/**
 * Live 60fps Kinetic Canvas inside the Clipped EventCheck Hero Mask.
 * World Cup Electric Blue (#304FFE) + Deep Navy (#10164F) + White + Coral Check Spark.
 */
export function EventCheckKineticCanvas() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let animId = 0;
    let time = 0;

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
      time += 0.018;

      const base = ctx.createLinearGradient(0, 0, w, h);
      base.addColorStop(0, '#0B103B');
      base.addColorStop(0.5, '#10164F');
      base.addColorStop(1, '#2038D4');
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);

      const orbs = [
        { color: 'rgba(48, 79, 254, 0.92)', speed: 0.78, offset: 0 },
        { color: 'rgba(255, 255, 255, 0.36)', speed: 0.95, offset: 2.1 },
        { color: 'rgba(228, 74, 66, 0.42)', speed: 0.65, offset: 4.2 },
      ];

      orbs.forEach((orb, idx) => {
        const cx = w * (0.5 + 0.38 * Math.sin(time * orb.speed + orb.offset));
        const cy = h * (0.5 + 0.32 * Math.cos(time * (orb.speed * 1.1) + idx));
        const r = Math.max(w, h) * 0.56;
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        grad.addColorStop(0, orb.color);
        grad.addColorStop(1, 'rgba(16, 22, 79, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      });

      ctx.lineWidth = 3;
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.strokeStyle =
          i % 2 === 0 ? 'rgba(255, 255, 255, 0.32)' : 'rgba(54, 197, 240, 0.35)';
        const y0 = h * (0.15 + i * 0.14);
        for (let x = 0; x <= w; x += 18) {
          const y =
            y0 +
            Math.sin(x * 0.008 + time * 1.65 + i) * (h * 0.08) +
            Math.cos(x * 0.015 - time + i) * (h * 0.04);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      animId = requestAnimationFrame(draw);
    };

    animId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />;
}

/**
 * Bold Full-Bleed Typographic SVG Poster for Section 6 .card-1 (matching fifa-news-card-1.svg).
 */
export function EventCheckNewsPosterSvg() {
  return (
    <svg
      viewBox="0 0 400 300"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ width: '100%', height: 'auto', display: 'block' }}
    >
      <rect x="2" y="2" width="396" height="296" rx="14" stroke="rgba(255,255,255,0.34)" strokeWidth="2" />
      <text
        x="24"
        y="80"
        fill="#FFFFFF"
        fontFamily="Antonio, Anton, sans-serif"
        fontSize="66"
        fontWeight="700"
      >
        EVERY EVENT.
      </text>
      <text
        x="24"
        y="150"
        fill="#10164F"
        fontFamily="Antonio, Anton, sans-serif"
        fontSize="66"
        fontWeight="700"
      >
        ONE CHECK.
      </text>
      <line x1="24" y1="176" x2="376" y2="176" stroke="rgba(255,255,255,0.3)" strokeWidth="1.5" />
      <text
        x="24"
        y="214"
        fill="#FFFFFF"
        fontFamily="Space Grotesk, sans-serif"
        fontSize="15"
        fontWeight="700"
        letterSpacing="1.6"
      >
        FREE CAMPUS QR TICKETS
      </text>
      <text
        x="24"
        y="244"
        fill="rgba(255,255,255,0.8)"
        fontFamily="Space Grotesk, sans-serif"
        fontSize="14"
        fontWeight="600"
        letterSpacing="1.2"
      >
        #EVENTCHECK · #CAMPUSPASS
      </text>
      <path
        d="M356 205 C350 200 343 197 335 197 C321 197 311 207 311 221 C311 235 321 245 335 245 C343 245 350 242 356 237"
        stroke="#FFFFFF"
        strokeWidth="9"
        strokeLinecap="round"
      />
      <rect x="332" y="216.5" width="24" height="9" rx="4.5" fill="#10164F" />
    </svg>
  );
}

/**
 * Giant SVG Marquee Banner for Footer Runner (matching footer-runner-text.svg precision).
 */
export function FooterRunnerSvg() {
  return (
    <svg
      viewBox="0 0 1820 210"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ height: '100%', width: 'auto', display: 'block' }}
    >
      <text
        x="0"
        y="178"
        fill="currentColor"
        fontFamily="Antonio, Anton, sans-serif"
        fontSize="204"
        fontWeight="700"
        letterSpacing="1"
      >
        EVENTCHECK · EVERY EVENT. ONE CHECK.
      </text>
    </svg>
  );
}

/**
 * EventCheck ESTIN Amizour Map — Real OSM/Google Maps Geometry + Exact nynjfwc26.com White Pin Markers
 */
function EventCheckPinEmblem({ color = '#304FFE', size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M5.2 4.5H15.8L12.6 8.3H8.6V10.6H12.9L10.3 13.7H8.6V16.1H14.2L11.2 19.7H5.2V4.5Z"
        fill={color}
      />
      <path
        d="M13.5 14.3L15.7 16.5L19.6 11.4"
        stroke={color}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CampusDistrictMap({ venues, activeId, onSelect }) {
  const [isMobile, setIsMobile] = React.useState(
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );

  React.useEffect(() => {
    const mq = window.matchMedia('(max-width: 1023.98px)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  return (
    <div className="s5-map-root">
      <div className="s5-map-stage">
        <img
          src={
            isMobile
              ? '/assets/photos/estin-map-mobile.png'
              : '/assets/photos/estin-map-desktop.png'
          }
          alt="ESTIN Amizour Campus Map (RN 75, Amizour, Béjaïa)"
          className="s5-map-img"
        />

        {venues.map((venue) => {
          const isActive = activeId === venue.id;
          const leftPct = isMobile ? venue.mx : venue.x;
          const topPct = isMobile ? venue.my : venue.y;

          return (
            <button
              key={venue.id}
              type="button"
              onClick={() => onSelect(venue.id)}
              onMouseEnter={() => onSelect(venue.id)}
              aria-label={venue.name}
              className={`map-pin-btn ${isActive ? 'is-active' : ''} ${venue.primary ? 'is-primary' : ''} ${isMobile && venue.mobileLabelTop ? 'is-label-top' : ''}`}
              style={{
                left: `${leftPct}%`,
                top: `${topPct}%`,
              }}
            >
              {venue.primary ? (
                <span className="map-pin-teardrop">
                  <svg viewBox="0 0 56 68" className="map-pin-teardrop-svg" aria-hidden="true">
                    <path
                      d="M28 2C13.64 2 2 13.64 2 28C2 46.2 28 65 28 65C28 65 54 46.2 54 28C54 13.64 42.36 2 28 2Z"
                      fill="#FFFFFF"
                    />
                  </svg>
                  <span className="map-pin-teardrop-emblem">
                    <EventCheckPinEmblem color="#304FFE" size={isMobile ? 16 : 23} />
                  </span>
                </span>
              ) : (
                <span className="map-pin-disc">
                  <EventCheckPinEmblem
                    color={isActive ? '#304FFE' : '#0E6B74'}
                    size={isMobile ? 14 : 19}
                  />
                </span>
              )}

              <span className={`map-pin-label ${isActive ? 'is-active' : ''}`}>
                {venue.shortLabel || venue.name}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
