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
  padding = 10,
  borderRadius = 12,
  border = '1px solid rgba(16, 22, 79, 0.14)',
  includeMargin = false,
  className = '',
}) {
  if (!qrToken) {
    return null;
  }

  return (
    <div
      className={className}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding,
        borderRadius,
        backgroundColor: bgColor,
        border,
        flexShrink: 0,
        maxWidth: '100%',
      }}
      aria-label={label}
    >
      <QRCodeSVG
        value={qrToken}
        size={size}
        bgColor={bgColor}
        fgColor={fgColor}
        level="M"
        includeMargin={includeMargin}
        style={{ width: '100%', height: 'auto', maxWidth: size, display: 'block' }}
      />
    </div>
  );
}
