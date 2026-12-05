import { useId, useState } from 'react';
import { useBleStore } from '../../store/bleStore';
import { useLabStore } from '../../store/labStore';
import { useTutorialStore } from '../../store/tutorialStore';
import { Modal } from '../ui/Modal';

export function ConfirmRunModal({ onClose }: { onClose: () => void }) {
  const profileId = useLabStore((s) => s.profileId);
  const movementId = useLabStore((s) => s.movementId);
  const bleStatus = useBleStore((s) => s.status);
  const run = useBleStore((s) => s.run);
  const tutorialActive = useTutorialStore((s) => s.visible && s.track === 'physical_test');
  const markPtRunDone = useTutorialStore((s) => s.markPtRunDone);
  const [confirmed, setConfirmed] = useState(false);

  const isMock = bleStatus?.mode === 'mock';

  const submit = async () => {
    if (!confirmed || !movementId) return false;
    await run(profileId, movementId);
    markPtRunDone();
  };

  return (
    <Modal
      open
      title={isMock ? 'Confirm Mock Rehearsal' : 'Confirm Physical Run'}
      onClose={onClose}
      onSubmit={submit}
      okLabel={isMock ? 'Run mock test' : 'Run on Robot'}
      okDisabled={!confirmed || !movementId}
    >
      {tutorialActive && (
        <div className="tutorial-helper">
          <div className="tutorial-helper__text">
            <strong>Physical Test Demo · Safety Gate</strong>
            <span>Check the safety confirmation below to run {movementId} in lockstep on Ninja Spider.</span>
          </div>
        </div>
      )}
      <p>
        Ready to run <strong>{movementId}</strong> on{' '}
        <strong>{bleStatus?.device_name ?? 'connected device'}</strong>.
      </p>
      <p className="nml-modal__hint">
        Verify the robot is resting safely in its initial pose, clear of obstacles, and that you can press{' '}
        <strong>Stop</strong> (or <kbd>Esc</kbd>) immediately if needed.
      </p>
      <label className="nml-switch">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} autoFocus />
        <span>Initial pose verified — clear to run</span>
      </label>
    </Modal>
  );
}

export function SaveActionModal({ onClose }: { onClose: () => void }) {
  const profileId = useLabStore((s) => s.profileId);
  const movementId = useLabStore((s) => s.movementId);
  const saveAction = useBleStore((s) => s.saveAction);
  const tutorialActive = useTutorialStore((s) => s.visible && s.track === 'physical_test');
  const markPtSavedAction = useTutorialStore((s) => s.markPtSavedAction);

  const [actionName, setActionName] = useState(movementId ?? '');
  const [overwrite, setOverwrite] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameId = useId();

  const submit = async () => {
    const clean = actionName.trim();
    if (!clean) {
      setError('Enter an action name for NinjaAgent.');
      return false;
    }
    if (!movementId) {
      setError('Select a movement first.');
      return false;
    }
    const ok = await saveAction({ action_name: clean, profile_id: profileId, movement_id: movementId, overwrite });
    if (!ok) return false;
    markPtSavedAction();
  };

  return (
    <Modal open title="Save to NinjaAgent" onClose={onClose} onSubmit={submit} okLabel="Teach Action">
      {tutorialActive && (
        <div className="tutorial-helper">
          <div className="tutorial-helper__text">
            <strong>Physical Test Demo · Teach NinjaAgent</strong>
            <span>Suggested action name: spider_wave</span>
          </div>
          <button
            type="button"
            className="nml-btn nml-btn--sm"
            onClick={() => {
              setActionName('spider_wave');
              setOverwrite(true);
              setError(null);
            }}
          >
            Fill Name
          </button>
        </div>
      )}
      <p className="nml-modal__hint">
        Uploads movement <strong>{movementId}</strong> via BLE <code>save_action</code> so NinjaAgent can perform it by name.
      </p>
      <div className="nml-field">
        <label htmlFor={nameId}>Action:</label>
        <input
          id={nameId}
          className="nml-input nml-input--light"
          value={actionName}
          onChange={(e) => {
            setActionName(e.target.value);
            setError(null);
          }}
          placeholder="happy_dance"
          autoFocus
        />
        <span />
      </div>
      <label className="nml-switch">
        <input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} />
        <span>Overwrite existing action with the same name</span>
      </label>
      {error && (
        <p className="nml-modal__error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
