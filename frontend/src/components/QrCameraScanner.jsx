import React, { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, CameraOff, Keyboard, ScanLine } from 'lucide-react';
import { formatCameraErrorMessage, stopCameraSafely } from '../context/attendanceHelpers';

export function QrCameraScanner({
  disabled = false,
  paused = false,
  onDetectToken,
  onManualSubmit,
}) {
  const regionId = useId().replace(/:/g, '-');
  const scannerRef = useRef(null);
  const onDetectRef = useRef(onDetectToken);
  onDetectRef.current = onDetectToken;

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [manualToken, setManualToken] = useState('');

  const stopScanner = async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;
    setCameraActive(false);
    setCameraStarting(false);
    await stopCameraSafely(instance);
  };

  useEffect(() => {
    return () => {
      const instance = scannerRef.current;
      scannerRef.current = null;
      stopCameraSafely(instance);
    };
  }, []);

  useEffect(() => {
    const instance = scannerRef.current;
    if (!instance || !cameraActive) return;
    try {
      if (paused && typeof instance.pause === 'function') {
        instance.pause(true);
      } else if (!paused && typeof instance.resume === 'function') {
        instance.resume();
      }
    } catch {
      // Ignore pause/resume transitions if camera state changed mid-flight.
    }
  }, [paused, cameraActive]);

  const startScanner = async () => {
    if (disabled || cameraStarting || cameraActive) return;
    setCameraError(null);
    setCameraStarting(true);

    try {
      const instance = new Html5Qrcode(regionId, { verbose: false });
      scannerRef.current = instance;
      await instance.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decodedText) => {
          onDetectRef.current?.(decodedText);
        },
        () => {}
      );
      setCameraActive(true);
      setCameraStarting(false);
    } catch (err) {
      await stopCameraSafely(scannerRef.current);
      scannerRef.current = null;
      setCameraActive(false);
      setCameraStarting(false);
      setCameraError(formatCameraErrorMessage(err));
    }
  };

  const handleManualFormSubmit = (e) => {
    e.preventDefault();
    const trimmed = manualToken.trim();
    if (!trimmed || disabled || paused) return;
    onManualSubmit?.(trimmed);
    setManualToken('');
  };

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div
        style={{
          border: '1px solid var(--c9)',
          borderRadius: 14,
          padding: 18,
          display: 'grid',
          gap: 14,
          backgroundColor: '#f8f9ff',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
            <Camera size={18} color="#304ffe" />
            <span>Camera QR Scanner</span>
          </div>

          {!cameraActive ? (
            <button
              type="button"
              disabled={disabled || cameraStarting}
              onClick={startScanner}
              className="account-action-btn"
            >
              <Camera size={14} />
              <span>{cameraStarting ? 'Starting Camera...' : 'Start Camera Scanner'}</span>
            </button>
          ) : (
            <button type="button" onClick={stopScanner} className="account-action-btn">
              <CameraOff size={14} />
              <span>Stop Camera</span>
            </button>
          )}
        </div>

        {cameraError && (
          <div className="auth-banner auth-banner--error" style={{ color: '#9c231b', marginBottom: 0 }}>
            {cameraError}
          </div>
        )}

        <div
          id={regionId}
          style={{
            width: '100%',
            maxWidth: 420,
            minHeight: cameraActive ? 260 : 0,
            margin: '0 auto',
            borderRadius: 10,
            overflow: 'hidden',
          }}
        />
      </div>

      <form
        onSubmit={handleManualFormSubmit}
        style={{
          border: '1px solid var(--c9)',
          borderRadius: 14,
          padding: 18,
          display: 'grid',
          gap: 12,
          backgroundColor: '#ffffff',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
          <Keyboard size={18} color="#304ffe" />
          <span>Manual / Hardware Scanner QR Entry</span>
        </div>
        <p style={{ fontSize: 13, opacity: 0.78 }}>
          Paste a signed QR token or scan with a USB/Bluetooth barcode reader.
        </p>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <input
            type="text"
            value={manualToken}
            onChange={(e) => setManualToken(e.target.value)}
            disabled={disabled || paused}
            minLength={10}
            maxLength={512}
            placeholder="Paste signed QR token (v1.<ticket_id>.<event_id>.<sig>)"
            autoComplete="off"
            spellCheck={false}
            style={{
              flex: '1 1 260px',
              padding: '12px 14px',
              borderRadius: 8,
              border: '1px solid var(--c9)',
              fontFamily: 'var(--font-tech)',
              fontSize: 13,
              color: 'var(--c1)',
            }}
          />
          <button
            type="submit"
            disabled={disabled || paused || manualToken.trim().length < 10}
            className="button button__main"
            style={{ height: 46, padding: '0 22px', opacity: paused ? 0.7 : 1 }}
          >
            <span
              className="button-text"
              style={{ fontSize: 15, display: 'inline-flex', alignItems: 'center', gap: 8 }}
            >
              <ScanLine size={15} />
              <span>{paused ? 'Checking In...' : 'Verify & Check In'}</span>
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
