import React from 'react';
import { QRCodeSVG } from 'qrcode.react';

/**
 * Renders a real scannable QR code for the exact backend-signed `qr_token`.
 * Never generates, signs, modifies, or logs the token.
 */
export function TicketQrCode({
  qrToken,
  size = 148,
  bgColor = '#ffffff',
  fgColor = '#10164f',
  label = 'EventCheck QR Pass',
}) {
  if (!qrToken) {
    return null;
  }

  return (
    <div
      style={{
        display: 'inline-flex',
        padding: 10,
        borderRadius: 12,
        backgroundColor: bgColor,
        border: '1px solid rgba(16, 22, 79, 0.14)',
        flexShrink: 0,
      }}
      aria-label={label}
    >
      <QRCodeSVG
        value={qrToken}
        size={size}
        bgColor={bgColor}
        fgColor={fgColor}
        level="M"
        includeMargin={false}
      />
    </div>
  );
}
