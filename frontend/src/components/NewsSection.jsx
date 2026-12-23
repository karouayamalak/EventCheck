import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { HIGHLIGHTS } from '../data/eventCheckData';
import { EventCheckNewsPosterSvg } from './EventCheckBrand';

export function NewsSection({ sectionRef }) {
  return (
    <section ref={sectionRef} className="s6" id="section-news">
      <div className="wrapper">
        <div className="s6-1">
          <div className="s6-2">
            <h2 className="s4-title">
              Stay
              <br />
              Updated
            </h2>
          </div>

          <div className="s6-3">
            <div className="s6-3-1">
              <div className="card-1">
                <div className="card-header">
                  <EventCheckNewsPosterSvg />
                </div>

                <div className="card-footer">
                  <a href="#section-partners" className="button button__main button__wide">
                    <span className="button-text altfont">EXPLORE CLUBS</span>
                  </a>
                </div>
              </div>
            </div>
          </div>

          {HIGHLIGHTS.map((card) => (
            <a key={card.id} href="#section-schedule" className="s6-social-card">
              <img src={card.image} alt={card.title} />
              <div className="s6-social-scrim">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: 11,
                    fontWeight: 800,
                    letterSpacing: '0.08em',
                  }}
                >
                  <span>{card.tag}</span>
                  <ArrowUpRight size={16} />
                </div>

                <div>
                  <h3 className="altfont s6-card-title">{card.title}</h3>
                  <div className="s6-card-meta">{card.meta}</div>
                </div>
              </div>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
