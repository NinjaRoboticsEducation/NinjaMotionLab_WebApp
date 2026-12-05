import { useId, useState } from 'react';
import { useLabStore } from '../../store/labStore';
import { Modal } from '../ui/Modal';

export function OpenMovementModal({ onClose }: { onClose: () => void }) {
  const movements = useLabStore((s) => s.movements);
  const movementId = useLabStore((s) => s.movementId);
  const openMovement = useLabStore((s) => s.openMovement);
  const [id, setId] = useState(movementId ?? '');
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();
  const listId = useId();

  const submit = async () => {
    const trimmed = id.trim();
    if (!trimmed) {
      setError('Enter a movement ID.');
      return false;
    }
    setError(null);
    const ok = await openMovement(trimmed);
    if (!ok) {
      setError(`Movement “${trimmed}” was not found for this profile.`);
      return false;
    }
  };

  return (
    <Modal open title="Open Movement" onClose={onClose} onSubmit={submit}>
      <label
        htmlFor={inputId}
        style={{ textAlign: 'center', fontSize: 'var(--nml-fs-xl)', fontWeight: 700, display: 'block' }}
      >
        Movement ID
      </label>
      <input
        id={inputId}
        list={listId}
        className="nml-input nml-input--light"
        value={id}
        onChange={(e) => {
          setId(e.target.value);
          setError(null);
        }}
        placeholder="e.g. walk_forward"
        autoFocus
      />
      <datalist id={listId}>
        {movements.map((m) => (
          <option key={m.id} value={m.id}>
            {m.label}
          </option>
        ))}
      </datalist>
      {error && (
        <p className="nml-modal__error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
