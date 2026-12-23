import React from 'react';

/**
 * Pure clean sticky hero photo stage preserving the exact World Cup .s1 composition.
 */
export function HeroSection() {
  return (
    <section className="s1" id="top">
      <div className="wrapper">
        <div className="s1-3">
          <div className="s1-1">
            <div className="s1-2">
              <img
                src="/assets/photos/hero-campus-summit.jpg"
                alt="University students at a campus technology summit"
              />
            </div>
          </div>

          <div className="logo-trigger" id="logo-trigger" />
        </div>
      </div>
    </section>
  );
}
