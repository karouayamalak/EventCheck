import React, { useState } from 'react';
import { ChevronDown, CheckCircle2 } from 'lucide-react';
import { INQUIRY_CATEGORIES } from '../data/eventCheckData';

export function ContactSection({ sectionRef }) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;
    setSubmitted(true);
  };

  return (
    <section ref={sectionRef} className="s7" id="section-form">
      <div className="s7-2">
        <img
          src="/assets/photos/contact-auditorium.jpg"
          alt="Modern university auditorium with electric blue architectural lighting"
        />
      </div>

      <div className="wrapper">
        <div className="s7-1">
          <h2 className="s4-title" style={{ color: '#F7F8FA' }}>
            HOST WITH EVENTCHECK
          </h2>

          {submitted ? (
            <div
              style={{
                marginTop: 32,
                padding: '32px',
                borderRadius: 14,
                background: 'rgba(66, 99, 235, 0.25)',
                border: '1px solid rgba(54, 197, 240, 0.5)',
                backdropFilter: 'blur(10px)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                <CheckCircle2 size={28} color="#36C5F0" />
                <h3 className="altfont" style={{ fontSize: 36 }}>
                  Request Received
                </h3>
              </div>
              <p style={{ opacity: 0.9, lineHeight: 1.5 }}>
                Your club or campus inquiry has been logged. Our University Administrator team will
                follow up with club manager onboarding details.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSubmitted(false);
                  setName('');
                  setEmail('');
                  setMessage('');
                }}
                style={{
                  marginTop: 18,
                  textDecoration: 'underline',
                  fontSize: 14,
                  fontWeight: 700,
                }}
              >
                Submit another request
              </button>
            </div>
          ) : (
            <form className="form-stack" onSubmit={handleSubmit}>
              <div className="selector-box">
                <button
                  type="button"
                  className="selector-trigger"
                  onClick={() => setOpen((v) => !v)}
                >
                  <span style={{ opacity: selected ? 1 : 0.65 }}>
                    {selected ? selected.value : 'Inquiry Role or Category'}
                  </span>
                  <ChevronDown
                    size={18}
                    style={{
                      transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
                      transition: 'transform 0.2s ease',
                    }}
                  />
                </button>

                {open && (
                  <div className="selector-menu">
                    {INQUIRY_CATEGORIES.map((cat) => (
                      <button
                        key={cat.value}
                        type="button"
                        className="selector-option"
                        onClick={() => {
                          setSelected(cat);
                          setOpen(false);
                        }}
                      >
                        {cat.value}
                      </button>
                    ))}
                  </div>
                )}

                {selected?.hint && <div className="selector-hint">{selected.hint}</div>}
              </div>

              <input
                type="text"
                className="field-input"
                placeholder="Full Name or Student Club"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />

              <input
                type="email"
                className="field-input"
                placeholder="University Email (.edu)"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />

              <textarea
                rows={4}
                className="field-textarea"
                placeholder="Tell us about your conference, workshop, or hackathon"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />

              <div>
                <button type="submit" className="button button__main" style={{ minWidth: 190 }}>
                  <span className="button-text">Request Access</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
