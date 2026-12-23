import React, { useState } from 'react';
import { CAMPUS_VENUES, ESTIN_COORDS } from '../data/eventCheckData';
import { CampusDistrictMap } from './EventCheckBrand';
import { ScrlText } from './ScrlText';

export function EventMapSection({ sectionRef }) {
  const [activeId, setActiveId] = useState('auditorium');

  const row1Categories = ['Auditorium', 'Academic Hubs'];
  const accessVenues = CAMPUS_VENUES.filter((v) => v.category === 'Campus & Access');

  return (
    <section ref={sectionRef} className="s5" id="section-map">
      <div className="wrapper">
        <div className="s5-7">
          <div className="s5-1">
            <div className="s5-1-2">
              <h2 className="s4-title" style={{ color: '#FFFFFF' }}>
                EVENT MAP
              </h2>
            </div>

            <div className="s5-1-1">
              <CampusDistrictMap
                venues={CAMPUS_VENUES}
                activeId={activeId}
                onSelect={setActiveId}
              />
            </div>
          </div>

          <div className="s5-2">
            <div className="s5-row">
              {row1Categories.map((cat) => {
                const items = CAMPUS_VENUES.filter((v) => v.category === cat);
                return (
                  <div key={cat} className="s5-3">
                    <div className="s5-4">{cat}</div>
                    <div className="s5-5">
                      {items.map((venue) => (
                        <div key={venue.id} className="s5-6">
                          <button
                            type="button"
                            onClick={() => setActiveId(venue.id)}
                            onMouseEnter={() => setActiveId(venue.id)}
                            className={`s5-6-1 ${activeId === venue.id ? 'is-active' : ''}`}
                          >
                            <ScrlText>{venue.name}</ScrlText>
                          </button>
                          <div className="s5-6-2">{venue.sub}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="s5-row">
              <div className="s5-3">
                <div className="s5-4">Campus &amp; Access</div>
                <div className="s5-5">
                  {accessVenues.map((venue) => (
                    <div key={venue.id} className="s5-6">
                      <button
                        type="button"
                        onClick={() => setActiveId(venue.id)}
                        onMouseEnter={() => setActiveId(venue.id)}
                        className={`s5-6-1 ${activeId === venue.id ? 'is-active' : ''}`}
                      >
                        <ScrlText>{venue.name}</ScrlText>
                      </button>
                      <div className="s5-6-2">{venue.sub}</div>
                    </div>
                  ))}
                  <div className="s5-6">
                    <a
                      href={ESTIN_COORDS.googleMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="s5-6-1"
                    >
                      <ScrlText>Google Maps ↗</ScrlText>
                    </a>
                    <div className="s5-6-2">ESTIN · {ESTIN_COORDS.dms}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
