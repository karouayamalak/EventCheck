import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';

const WORDS = [
  { text: '#EVENTCHECK', cls: '' },
  { text: '#EVERYEVENTONECHECK', cls: 'is-accent' },
  { text: '#CAMPUSPASS', cls: '' },
  { text: '#SEAMLESSENTRY', cls: 'is-accent' },
];

export function Preloader({ onComplete }) {
  const rootRef = useRef(null);
  const accentBarRef = useRef(null);
  const creamBarRef = useRef(null);
  const [wordIdx, setWordIdx] = useState(0);
  const [percent, setPercent] = useState(0);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const wordInterval = setInterval(() => {
      setWordIdx((prev) => (prev + 1) % WORDS.length);
    }, 420);

    const counter = { val: 0 };
    const tl = gsap.timeline({
      onComplete: () => {
        clearInterval(wordInterval);
        setDone(true);
        onComplete?.();
      },
    });

    tl.to(counter, {
      val: 100,
      duration: 1.5,
      ease: 'power2.inOut',
      onUpdate: () => setPercent(Math.round(counter.val)),
    })
      .to(
        accentBarRef.current,
        {
          yPercent: -100,
          duration: 0.65,
          ease: 'power4.inOut',
        },
        '+=0.08'
      )
      .to(
        creamBarRef.current,
        {
          yPercent: -100,
          duration: 0.6,
          ease: 'power4.inOut',
        },
        '-=0.45'
      )
      .to(
        rootRef.current,
        {
          yPercent: -100,
          duration: 0.7,
          ease: 'power4.inOut',
        },
        '-=0.42'
      );

    return () => {
      clearInterval(wordInterval);
      tl.kill();
    };
  }, [onComplete]);

  if (done) return null;

  return (
    <div ref={rootRef} className="preloader" aria-label="Loading EventCheck">
      <div />
      <div className="preloader-title">
        <div
          className="preloader-ticker-track"
          style={{ transform: `translateY(-${wordIdx * 25}%)` }}
        >
          {WORDS.map((w) => (
            <div key={w.text} className={`preloader-word ${w.cls}`}>
              {w.text}
            </div>
          ))}
        </div>
      </div>

      <div className="preloader-perc">{percent}%</div>

      <div ref={accentBarRef} className="preloader-bar preloader-bar-accent" />
      <div ref={creamBarRef} className="preloader-bar preloader-bar-cream" />
    </div>
  );
}
