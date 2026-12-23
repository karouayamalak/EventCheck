import React, { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';

function computeRemaining(targetMs) {
  const diff = Math.max(0, targetMs - Date.now());
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const mins = Math.floor((diff / (1000 * 60)) % 60);
  const secs = Math.floor((diff / 1000) % 60);
  return {
    days: String(days).padStart(2, '0'),
    hours: String(hours).padStart(2, '0'),
    mins: String(mins).padStart(2, '0'),
    secs: String(secs).padStart(2, '0'),
  };
}

export function SkylineCountdownSection({ sectionRef, topCurtainRef, bottomCurtainRef }) {
  const [targetMs, setTargetMs] = useState(() => Date.now() + 18 * 86400000 + 6 * 3600000 + 24 * 60000);
  const [clock, setClock] = useState(() => computeRemaining(targetMs));

  useEffect(() => {
    setClock(computeRemaining(targetMs));
    const id = setInterval(() => setClock(computeRemaining(targetMs)), 1000);
    return () => clearInterval(id);
  }, [targetMs]);

  const resetDemoWindow = () => {
    setTargetMs(Date.now() + 7 * 86400000 - 15 * 60000);
  };

  return (
    <section ref={sectionRef} className="s3" id="section-countdown">
      <div className="wrapper">
        <div className="s3-1">
          <div className="s3-5">
            <div ref={topCurtainRef} className="s3-5-1" />
          </div>

          <div className="s3-4">
            <div className="s3-2">
              <div className="timer" aria-label="Countdown to University Innovation Summit 2026">
                <span className="timer-val" title="Days">
                  {clock.days}
                </span>
                <span className="timer-delimiter">:</span>
                <span className="timer-val" title="Hours">
                  {clock.hours}
                </span>
                <span className="timer-delimiter">:</span>
                <span className="timer-val" title="Minutes">
                  {clock.mins}
                </span>
                <span className="timer-delimiter">:</span>
                <span className="timer-val" title="Seconds">
                  {clock.secs}
                </span>
              </div>
            </div>

            <div className="s3-3">
              <span>NEXT FLAGSHIP SUMMIT · UNIVERSITY INNOVATION WEEK</span>
              <button
                type="button"
                onClick={resetDemoWindow}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 14px',
                  borderRadius: 999,
                  border: '1px solid rgba(255,255,255,0.45)',
                  fontSize: 12,
                }}
              >
                <RotateCcw size={13} /> Preview 7-Day Window
              </button>
            </div>
          </div>

          <div className="s3-6">
            <div ref={bottomCurtainRef} className="s3-6-1" />
          </div>
        </div>
      </div>
    </section>
  );
}
