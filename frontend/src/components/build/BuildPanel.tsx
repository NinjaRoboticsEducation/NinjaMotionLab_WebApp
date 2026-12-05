import { useId, useRef, useState } from 'react';
import { api, errorMessage } from '../../api/client';
import { allParts, findPart, partLabel } from '../../lib/assembly';
import { selectCanRedo, selectCanUndo, useAssemblyStore } from '../../store/assemblyStore';
import { useLabStore } from '../../store/labStore';
import { useUiStore } from '../../store/uiStore';
import { RedoIcon, UndoIcon } from '../ui/icons';
import { IconTile } from '../ui/primitives';
import { Inspector } from './Inspector';

export function BuildPanel() {
  const assembly = useAssemblyStore((s) => s.assembly);
  const selectedId = useAssemblyStore((s) => s.selectedId);
  const select = useAssemblyStore((s) => s.select);
  const setName = useAssemblyStore((s) => s.setName);
  const deletePart = useAssemblyStore((s) => s.deletePart);
  const detach = useAssemblyStore((s) => s.detach);
  const undo = useAssemblyStore((s) => s.undo);
  const redo = useAssemblyStore((s) => s.redo);
  const canUndo = useAssemblyStore(selectCanUndo);
  const canRedo = useAssemblyStore(selectCanRedo);
  const markCompiled = useAssemblyStore((s) => s.markCompiled);

  const tool = useUiStore((s) => s.tool);
  const setTool = useUiStore((s) => s.setTool);
  const openModal = useUiStore((s) => s.openModal);
  const toast = useUiStore((s) => s.toast);

  const registerCustomProfile = useLabStore((s) => s.registerCustomProfile);
  const selectProfile = useLabStore((s) => s.selectProfile);
  const setSnapshot = useLabStore((s) => s.setSnapshot);

  const [compiling, setCompiling] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [nameError, setNameError] = useState<string | null>(null);
  const nameId = useId();
  const nameErrId = useId();
  const nameInputRef = useRef<HTMLInputElement>(null);

  const parts = allParts(assembly);
  const selected = findPart(assembly, selectedId);

  const compile = async () => {
    setErrors([]);
    setNameError(null);
    if (!assembly.name.trim()) {
      setNameError('Enter a Robot Name before compiling.');
      nameInputRef.current?.focus();
      return;
    }
    if (parts.length === 0) {
      setErrors(['Add at least one part before compiling.']);
      return;
    }
    setCompiling(true);
    try {
      const check = await api.validate(assembly);
      if (!check.valid) {
        setErrors(check.errors.length ? check.errors : ['Assembly validation failed.']);
        return;
      }
      const res = await api.compile(assembly);
      markCompiled();
      registerCustomProfile(res.profile);
      setSnapshot(res.status);
      await selectProfile(res.profile.id);
      toast(`Compiled “${assembly.name || 'Custom Assembly'}” (${res.nbody} bodies, ${res.njnt} joints).`, 'success');
    } catch (e) {
      const msg = errorMessage(e);
      setErrors([msg]);
      toast(msg, 'error');
    } finally {
      setCompiling(false);
    }
  };

  return (
    <div className="panel">
      <div className="panel__row panel__row--between">
        <h2 className="panel__title">Assembly</h2>
        <div className="panel__row" style={{ gap: 2 }}>
          <button
            type="button"
            className="nml-icon-btn"
            onClick={undo}
            disabled={!canUndo}
            aria-label="Undo"
            title="Undo (Ctrl/Cmd+Z)"
          >
            <UndoIcon />
          </button>
          <button
            type="button"
            className="nml-icon-btn"
            onClick={redo}
            disabled={!canRedo}
            aria-label="Redo"
            title="Redo (Ctrl/Cmd+Shift+Z)"
          >
            <RedoIcon />
          </button>
        </div>
      </div>

      <div>
        <label htmlFor={nameId} className="panel__label">
          Robot Name
        </label>
        <input
          ref={nameInputRef}
          id={nameId}
          className="nml-input"
          value={assembly.name}
          placeholder="My Custom Bot"
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? nameErrId : undefined}
          onChange={(e) => {
            setName(e.target.value);
            if (nameError && e.target.value.trim()) setNameError(null);
          }}
        />
        {nameError && (
          <p id={nameErrId} className="nml-field__error" role="alert" style={{ marginTop: 4 }}>
            {nameError}
          </p>
        )}
      </div>

      <div>
        <span className="panel__label">Add Part</span>
        <div className="nml-tile-grid" role="group" aria-label="Add Part">
          <IconTile icon="Sphere.png" label="Add Sphere" onClick={() => openModal({ type: 'primitive', kind: 'sphere' })} />
          <IconTile icon="Capsule.png" label="Add Capsule" onClick={() => openModal({ type: 'primitive', kind: 'capsule' })} />
          <IconTile icon="Box.png" label="Add Box" onClick={() => openModal({ type: 'primitive', kind: 'box' })} />
          <IconTile icon="Cylinder.png" label="Add Cylinder" onClick={() => openModal({ type: 'primitive', kind: 'cylinder' })} />
          <IconTile icon="180servo.png" label="Add 180° Servo" onClick={() => openModal({ type: 'servo', model: 'mg90s_180' })} />
          <IconTile icon="360servo.png" label="Add 360° Servo" onClick={() => openModal({ type: 'servo', model: 'mg90s_360' })} />
        </div>
      </div>

      <div>
        <span className="panel__label">Edit Part</span>
        <div className="nml-tile-grid" role="group" aria-label="Edit Part">
          <IconTile icon="Select.png" label="Select" pressed={tool === 'select'} onClick={() => setTool('select')} shortcut="Q" />
          <IconTile icon="Scale.png" label="Scale" pressed={tool === 'scale'} onClick={() => setTool('scale')} shortcut="R" />
          <IconTile icon="Rotate.png" label="Rotate" pressed={tool === 'rotate'} onClick={() => setTool('rotate')} shortcut="E" />
          <IconTile icon="Move.png" label="Move" pressed={tool === 'move'} onClick={() => setTool('move')} shortcut="W" />
          <IconTile
            icon="SnapTo.png"
            label="Snap To"
            disabled={!selected || parts.length < 2}
            onClick={() => openModal({ type: 'snap' })}
            shortcut="S"
          />
          <IconTile
            icon="Detach.png"
            label="Detach"
            disabled={!selected || !selected.parent_id}
            onClick={() => selected && detach(selected.id)}
            shortcut="D"
          />
          <IconTile
            icon="Delete.png"
            label="Delete"
            disabled={!selected}
            onClick={() => selected && deletePart(selected.id)}
            shortcut="Delete"
          />
        </div>
      </div>

      {selected && <Inspector part={selected} />}

      <div className="nml-sunken nml-scroll panel__table" aria-label="Assembly parts">
        <table className="nml-table">
          <thead>
            <tr>
              <th>Part</th>
              <th>Snap To</th>
            </tr>
          </thead>
          <tbody>
            {parts.length === 0 ? (
              <tr>
                <td colSpan={2} style={{ color: 'var(--nml-text-faint)', textAlign: 'center', padding: '18px 8px' }}>
                  Add a part above to start building.
                </td>
              </tr>
            ) : (
              parts.map((p) => (
                <tr
                  key={p.id}
                  className="is-clickable"
                  aria-selected={p.id === selectedId}
                  onClick={() => select(p.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      select(p.id);
                    }
                  }}
                  tabIndex={0}
                >
                  <td>{partLabel(p)}</td>
                  <td style={{ color: 'var(--nml-text-muted)' }}>{p.attach_site ?? p.parent_id ?? '—'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {errors.length > 0 && (
        <div className="nml-modal__error" role="alert">
          {errors.map((e, i) => (
            <div key={i}>{e}</div>
          ))}
        </div>
      )}

      <div className="panel__spacer" />
      <button type="button" className="nml-btn nml-btn--block" onClick={compile} disabled={compiling}>
        {compiling ? 'Compiling…' : 'Save & Compile'}
      </button>
    </div>
  );
}
