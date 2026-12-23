import React from 'react';
import { CAMPUS_GALLERY, EDITORIAL_SLIDES } from '../data/eventCheckData';
import { EventCheckWheelSvg } from './EventCheckWheelSvg';

export function AboutWheelSection({
  sectionRef,
  leftWheelRef,
  rightWheelRef,
  galleryTrackRef,
  activeSlide,
}) {
  return (
    <section ref={sectionRef} className="s2" id="section-about">
      <div className="wrapper">
        <div className="s2-1">
          <div className="s2-3" style={{ gridArea: 'a2' }}>
            <div className={`s2-7 ${activeSlide === 0 ? '' : 'hidden'}`}>
              <div className="s2-7-1">
                <h2 className="s2-heading">
                  {EDITORIAL_SLIDES[0].lines.map((line, idx) => (
                    <span key={idx} className="mask-line">
                      <span
                        className="mask-line-inner"
                        style={{ transitionDelay: `${idx * 0.14}s` }}
                      >
                        {line}
                      </span>
                    </span>
                  ))}
                </h2>
              </div>
              <div className="s2-7-2">
                <p>{EDITORIAL_SLIDES[0].copy}</p>
              </div>
            </div>
          </div>

          <div className="s2-4" style={{ gridArea: 'a2' }}>
            <div className={`s2-7 ${activeSlide === 1 ? '' : 'hidden'}`}>
              <div className="s2-7-1">
                <h2 className="s2-heading">
                  {EDITORIAL_SLIDES[1].lines.map((line, idx) => (
                    <span key={idx} className="mask-line">
                      <span
                        className="mask-line-inner"
                        style={{ transitionDelay: `${idx * 0.14}s` }}
                      >
                        {line}
                      </span>
                    </span>
                  ))}
                </h2>
              </div>
              <div className="s2-7-2">
                <p>{EDITORIAL_SLIDES[1].copy}</p>
              </div>
            </div>
          </div>

          <div className="s2-5">
            <div ref={leftWheelRef} className="s2-8">
              <EventCheckWheelSvg />
            </div>
          </div>

          <div className="s2-6">
            <div ref={rightWheelRef} className="s2-8">
              <EventCheckWheelSvg />
            </div>
          </div>
        </div>

        <div className="s2-2">
          <div ref={galleryTrackRef} className="s2-10">
            {CAMPUS_GALLERY.map((item, idx) => (
              <div key={item.src} className={`s2-10-${idx + 1}`}>
                <img src={item.src} alt={item.alt} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
