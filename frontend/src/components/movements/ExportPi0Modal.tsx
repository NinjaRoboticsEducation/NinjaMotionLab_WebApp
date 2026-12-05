import { useState } from 'react';
import { api, downloadFile, errorMessage } from '../../api/client';
import type { ExportPi0Response } from '../../api/types';
import { useLabStore } from '../../store/labStore';
import { Modal } from '../ui/Modal';

export function ExportPi0Modal({ onClose }: { onClose: () => void }) {
  const profileId = useLabStore((s) => s.profileId);
  const movementId = useLabStore((s) => s.movementId);
  const [confirm360, setConfirm360] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ExportPi0Response | null>(null);
  const [error, setError] = useState<string | null>(null);

  const generate = async () => {
    if (!movementId) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.exportPi0(profileId, movementId, confirm360);
      setResult(r);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open title="Export for NinjaRobotPi0" onClose={onClose} hideFooter size="wide">
      <p className="nml-modal__hint">
        Generates a synchronized <code>.pi0.json</code> (180° positional) and <code>.pi0.py</code> (<code>SafeExecutor</code> +{' '}
        <code>move_pins</code>) pair for movement <strong>{movementId ?? '—'}</strong>.
      </p>

      <label className="nml-switch">
        <input type="checkbox" checked={confirm360} onChange={(e) => setConfirm360(e.target.checked)} />
        <span>I have calibrated 360° continuous stop pulses on real hardware (required for 360° servos)</span>
      </label>

      <div className="panel__row">
        <button type="button" className="nml-btn" onClick={() => void generate()} disabled={busy || !movementId}>
          {busy ? 'Generating…' : 'Generate Export'}
        </button>
        {result?.pi0_json && (
          <button
            type="button"
            className="nml-btn nml-btn--gray"
            onClick={() => downloadFile(`${result.movement_id}.pi0.json`, result.pi0_json!, 'application/json')}
          >
            Download .pi0.json
          </button>
        )}
        {result?.pi0_py && (
          <button
            type="button"
            className="nml-btn nml-btn--gray"
            onClick={() => downloadFile(`${result.movement_id}.pi0.py`, result.pi0_py, 'text/x-python')}
          >
            Download .pi0.py
          </button>
        )}
      </div>

      {error && (
        <p className="nml-modal__error" role="alert">
          {error}
        </p>
      )}

      {result && (
        <>
          {result.warnings.length > 0 && (
            <div className="nml-modal__error" style={{ borderLeftColor: 'var(--nml-warning)', color: '#f3c77c' }}>
              {result.warnings.map((w, i) => (
                <div key={i}>{w}</div>
              ))}
            </div>
          )}
          <div className="nml-sunken nml-scroll" style={{ maxHeight: 240, padding: 8 }}>
            <pre style={{ margin: 0, fontFamily: 'var(--nml-font-data)', fontSize: 12 }}>
              {result.pi0_py}
            </pre>
          </div>
        </>
      )}

      <div className="panel__row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="nml-btn" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}
