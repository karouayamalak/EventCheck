import React, { useId } from 'react';
import { getWeatherGlyphType } from '../context/weatherHelpers';

/**
 * Frosted glassmorphism weather glyph inspired by the user's weather references.
 * Crisp at every DPI, zero external image requests.
 */
export function WeatherGlyph({ code = null, size = 44, label = '' }) {
  const uid = useId().replace(/:/g, '');
  const kind = getWeatherGlyphType(code);

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : 'true'}
      style={{ flexShrink: 0, display: 'block' }}
    >
      <defs>
        <radialGradient id={`sun-${uid}`} cx="38%" cy="34%" r="65%">
          <stop offset="0%" stopColor="#FFF5B8" />
          <stop offset="55%" stopColor="#FFD24C" />
          <stop offset="100%" stopColor="#F59E0B" />
        </radialGradient>
        <linearGradient id={`cloud-${uid}`} x1="16" y1="22" x2="50" y2="50" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.96" />
          <stop offset="100%" stopColor="#BFD4FF" stopOpacity="0.78" />
        </linearGradient>
        <linearGradient id={`drop-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#DBEAFE" />
          <stop offset="100%" stopColor="#60A5FA" />
        </linearGradient>
      </defs>

      {kind === 'sunny' && (
        <>
          <circle cx="32" cy="32" r="22" fill="#FFD24C" fillOpacity="0.22" />
          <circle cx="32" cy="32" r="14" fill={`url(#sun-${uid})`} />
        </>
      )}

      {kind === 'partly-cloudy' && (
        <>
          <circle cx="42" cy="24" r="12" fill="#FFD24C" fillOpacity="0.22" />
          <circle cx="42" cy="24" r="9" fill={`url(#sun-${uid})`} />
          <path
            d="M19 46h25a9 9 0 0 0 1.4-17.88A12 12 0 0 0 22.3 25.5 10.2 10.2 0 0 0 19 46Z"
            fill={`url(#cloud-${uid})`}
          />
        </>
      )}

      {kind === 'cloudy' && (
        <path
          d="M18 45h27a9.5 9.5 0 0 0 1.2-18.92A13 13 0 0 0 21.6 24.4 10.4 10.4 0 0 0 18 45Z"
          fill={`url(#cloud-${uid})`}
        />
      )}

      {kind === 'rain' && (
        <>
          <path
            d="M18 39h27a9 9 0 0 0 1.2-17.9A12 12 0 0 0 22 20a9.6 9.6 0 0 0-4 19Z"
            fill={`url(#cloud-${uid})`}
          />
          <path d="M23 43l-3 7a3.5 3.5 0 0 0 6.2 0L23 43Z" fill={`url(#drop-${uid})`} />
          <path d="M33 44l-3 8.5a3.8 3.8 0 0 0 6.8 0L33 44Z" fill={`url(#drop-${uid})`} />
          <path d="M43 43l-2.6 6.2a3.1 3.1 0 0 0 5.4 0L43 43Z" fill={`url(#drop-${uid})`} />
        </>
      )}

      {kind === 'storm' && (
        <>
          <path
            d="M18 39h27a9 9 0 0 0 1.2-17.9A12 12 0 0 0 22 20a9.6 9.6 0 0 0-4 19Z"
            fill={`url(#cloud-${uid})`}
          />
          <path d="M33 38h-6l-4 11h6l-3 10 12-13h-6l4-8Z" fill="#FFD24C" />
        </>
      )}

      {kind === 'snow' && (
        <>
          <path
            d="M18 40h27a9 9 0 0 0 1.2-17.9A12 12 0 0 0 22 21a9.6 9.6 0 0 0-4 19Z"
            fill={`url(#cloud-${uid})`}
          />
          <circle cx="24" cy="48" r="2.6" fill="#FFFFFF" />
          <circle cx="33" cy="51" r="2.6" fill="#FFFFFF" />
          <circle cx="42" cy="48" r="2.6" fill="#FFFFFF" />
        </>
      )}
    </svg>
  );
}
