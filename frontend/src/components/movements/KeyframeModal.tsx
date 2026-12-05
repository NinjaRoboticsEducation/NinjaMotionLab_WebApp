import { useId, useMemo, useState } from 'react';
import type { Movement, MovementStep, Speed, VelocitySegment } from '../../api/types';
import { useTutorialGuidance } from '../../hooks/useActiveTutorialTarget';
import { DEFAULT_CAL_360 } from '../../lib/assembly';
import { DEMO_PROFILE_ID } from '../../lib/spiderTutorial';
import { stepDurationMs } from '../../lib/units';
import { useAssemblyStore } from '../../store/assemblyStore';
import { useLabStore } from '../../store/labStore';
import { Modal } from '../ui/Modal';

export function KeyframeModal({ onClose }: { onClose: () => void }) {
  const profileId = useLabStore((s) => s.profileId);
  const profiles = useLabStore((s) => s.profiles);
  const presetAssembly = useLabStore((s) => s.presetAssembly);
  const loaded = useLabStore((s) => s.movement);
  const saveMovement = useLabStore((s) => s.saveMovement);
  const preview = useLabStore((s) => s.preview);
  const builderAssembly = useAssemblyStore((s) => s.assembly);
  const { active: tutorialActive, guidance } = useTutorialGuidance();
  const keyframePreset = tutorialActive ? guidance.keyframe : undefined;

  const profile = profiles.find((p) => p.id === profileId);
  const joints = useMemo(() => profile?.joints ?? [], [profile]);
  const posJoints = useMemo(() => joints.filter((j) => j.control_mode !== 'velocity'), [joints]);
  const velJoints = useMemo(() => joints.filter((j) => j.control_mode === 'velocity'), [joints]);

  const activeAssembly =
    profileId === 'custom_assembly' || profileId === DEMO_PROFILE_ID
      ? builderAssembly
      : (presetAssembly ?? builderAssembly);
  const maxRadSByPin = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of activeAssembly.servos) {
      if (s.servo_model === 'mg90s_360') {
        map[String(s.gpio_pin)] = s.cal_360?.max_rad_s ?? DEFAULT_CAL_360.max_rad_s;
      }
    }
    return map;
  }, [activeAssembly]);

  const zeroPose = useMemo(
    () => Object.fromEntries(posJoints.map((j) => [String(j.gpio_pin), 0])),
    [posJoints],
  );
  const zeroVel = useMemo(
    () => Object.fromEntries(velJoints.map((j) => [String(j.gpio_pin), 0])),
    [velJoints],
  );

  const [id, setId] = useState(loaded?.id ?? `custom_move_${Date.now().toString(36).slice(-4)}`);
  const [label, setLabel] = useState(loaded?.label ?? 'Custom movement');
  const [steps, setSteps] = useState<MovementStep[]>(() => {
    if (posJoints.length === 0) return [];
    if (loaded?.steps?.length) {
      return loaded.steps.map((s) => ({
        moves: { ...zeroPose, ...s.moves },
        speed: s.speed,
        per_servo_speeds: { ...s.per_servo_speeds },
      }));
    }
    return [{ moves: { ...zeroPose }, speed: 'M', per_servo_speeds: {} }];
  });
  const [velSegments, setVelSegments] = useState<VelocitySegment[]>(() => {
    if (velJoints.length === 0) return [];
    if (loaded?.velocity_segments?.length) {
      return loaded.velocity_segments.map((seg) => ({
        duration_ms: seg.duration_ms,
        pin_speeds_norm: { ...zeroVel, ...seg.pin_speeds_norm },
      }));
    }
    return [{ duration_ms: 1000, pin_speeds_norm: { ...zeroVel } }];
  });
  const [scrubIdx, setScrubIdx] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const idInput = useId();
  const labelInput = useId();

  const totalMs = useMemo(() => {
    let cur = zeroPose;
    let posSum = 0;
    for (const st of steps) {
      posSum += stepDurationMs(cur, st.moves, st.speed);
      cur = { ...cur, ...st.moves };
    }
    const velSum = velSegments.reduce((acc, seg) => acc + Math.max(0, seg.duration_ms || 0), 0);
    return Math.max(posSum, velSum);
  }, [steps, velSegments, zeroPose]);

  const setCell = (row: number, gpio: string, deg: number) => {
    setSteps((prev) =>
      prev.map((s, i) => (i === row ? { ...s, moves: { ...s.moves, [gpio]: Math.max(-90, Math.min(90, deg)) } } : s)),
    );
  };

  const setSpeed = (row: number, speed: Speed) => {
    setSteps((prev) => prev.map((s, i) => (i === row ? { ...s, speed } : s)));
  };

  const addStep = () => {
    const last = steps[steps.length - 1]?.moves ?? zeroPose;
    setSteps((prev) => [...prev, { moves: { ...last }, speed: 'M', per_servo_speeds: {} }]);
  };

  const removeStep = (row: number) => {
    if (steps.length <= 1 && velSegments.length === 0) return;
    setSteps((prev) => prev.filter((_, i) => i !== row));
    setScrubIdx((idx) => Math.min(idx, Math.max(0, steps.length - 2)));
  };

  const setVelDuration = (row: number, ms: number) => {
    setVelSegments((prev) => prev.map((seg, i) => (i === row ? { ...seg, duration_ms: ms } : seg)));
  };

  const setVelSpeed = (row: number, gpio: string, norm: number) => {
    const clamped = Math.max(-1, Math.min(1, norm));
    setVelSegments((prev) =>
      prev.map((seg, i) =>
        i === row ? { ...seg, pin_speeds_norm: { ...seg.pin_speeds_norm, [gpio]: clamped } } : seg,
      ),
    );
  };

  const addVelSegment = () => {
    const last = velSegments[velSegments.length - 1]?.pin_speeds_norm ?? zeroVel;
    setVelSegments((prev) => [...prev, { duration_ms: 1000, pin_speeds_norm: { ...last } }]);
  };

  const removeVelSegment = (row: number) => {
    if (velSegments.length <= 1 && steps.length === 0) return;
    setVelSegments((prev) => prev.filter((_, i) => i !== row));
  };

  const onScrub = (idx: number) => {
    setScrubIdx(idx);
    const step = steps[idx];
    if (step) void preview(step.moves);
  };

  const submit = async () => {
    setError(null);
    const cleanId = id.trim().replace(/[^a-zA-Z0-9_-]+/g, '_');
    if (!cleanId) {
      setError('Enter a movement ID.');
      return false;
    }
    const activeSteps = posJoints.length > 0 ? steps : [];
    const activeVel = velJoints.length > 0 ? velSegments : [];
    if (activeSteps.length === 0 && activeVel.length === 0) {
      setError('Add at least one positional step or 360° velocity segment.');
      return false;
    }
    for (let i = 0; i < activeVel.length; i += 1) {
      const seg = activeVel[i];
      if (!Number.isInteger(seg.duration_ms) || seg.duration_ms <= 0 || seg.duration_ms > 600_000) {
        setError(`Velocity segment ${i + 1}: duration must be an integer between 1 and 600000 ms.`);
        return false;
      }
      for (const [pin, val] of Object.entries(seg.pin_speeds_norm)) {
        if (!Number.isFinite(val) || val < -1 || val > 1) {
          setError(`Velocity segment ${i + 1} (G${pin}): normalized speed must be within −1.0…+1.0.`);
          return false;
        }
      }
    }

    const payload: Movement = {
      id: cleanId,
      label: label.trim() || cleanId,
      profile_id: profileId,
      initial_pose_deg: posJoints.length > 0 ? zeroPose : {},
      steps: activeSteps,
      velocity_segments: activeVel,
    };
    const saved = await saveMovement(payload);
    if (!saved) return false;
  };

  const fillTutorialWave = () => {
    if (!keyframePreset) return;
    setId(keyframePreset.id);
    setLabel(keyframePreset.label);
    const filled = keyframePreset.steps.map((s) => ({
      moves: { ...zeroPose, ...s.moves },
      speed: s.speed,
      per_servo_speeds: { ...s.per_servo_speeds },
    }));
    setSteps(filled);
    setScrubIdx(0);
    setError(null);
    if (filled[0]) void preview(filled[0].moves);
  };

  return (
    <Modal open title="Movement Keyframe Editor" onClose={onClose} onSubmit={submit} okLabel="Save Movement" size="xwide">
      {keyframePreset && (
        <div className="tutorial-helper">
          <div className="tutorial-helper__text">
            <strong>Movements Demo · {keyframePreset.label}</strong>
            <span>
              ID: {keyframePreset.id} · {keyframePreset.steps.length} keyframes (Lift FL Foot + Wave + Neutral)
            </span>
          </div>
          <button type="button" className="nml-btn nml-btn--sm" onClick={fillTutorialWave}>
            Fill 4-Step Wave
          </button>
        </div>
      )}
      <div className="cal-grid" style={{ gridTemplateColumns: '1fr 1fr auto' }}>
        <label htmlFor={idInput}>
          Movement ID
          <input id={idInput} className="nml-input nml-input--light" value={id} onChange={(e) => setId(e.target.value)} />
        </label>
        <label htmlFor={labelInput}>
          Label
          <input id={labelInput} className="nml-input nml-input--light" value={label} onChange={(e) => setLabel(e.target.value)} />
        </label>
        <div style={{ alignSelf: 'end', paddingBottom: 6 }}>
          <span className="nml-badge" data-tone="info">
            ~{totalMs} ms · {steps.length} step{steps.length === 1 ? '' : 's'}
            {velSegments.length > 0 ? ` · ${velSegments.length} vel seg${velSegments.length === 1 ? '' : 's'}` : ''}
          </span>
        </div>
      </div>

      {posJoints.length > 0 && (
        <>
          <div className="kf-scrub">
            <span>Pose scrub</span>
            <input
              type="range"
              min={0}
              max={Math.max(0, steps.length - 1)}
              step={1}
              value={scrubIdx}
              aria-label="Preview step"
              onChange={(e) => onScrub(Number(e.target.value))}
            />
            <span>
              Step {steps.length ? scrubIdx + 1 : 0}/{steps.length}
            </span>
          </div>

          <div className="nml-sunken nml-scroll kf-table-wrap">
            <table className="nml-table kf-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Speed</th>
                  {posJoints.map((j) => (
                    <th key={j.name} title={`${j.label} (GPIO ${j.gpio_pin})`}>
                      {j.name} (G{j.gpio_pin})
                    </th>
                  ))}
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {steps.map((st, row) => (
                  <tr key={row} aria-selected={row === scrubIdx}>
                    <td>{row + 1}</td>
                    <td>
                      <select
                        aria-label={`Step ${row + 1} speed`}
                        value={st.speed}
                        onChange={(e) => setSpeed(row, e.target.value as Speed)}
                      >
                        <option value="S">S (Slow)</option>
                        <option value="M">M (Medium)</option>
                        <option value="F">F (Fast)</option>
                      </select>
                    </td>
                    {posJoints.map((j) => {
                      const key = String(j.gpio_pin);
                      return (
                        <td key={j.name}>
                          <input
                            type="number"
                            min={-90}
                            max={90}
                            step={5}
                            aria-label={`Step ${row + 1} ${j.name} degrees`}
                            value={st.moves[key] ?? 0}
                            onChange={(e) => setCell(row, key, Number(e.target.value) || 0)}
                          />
                        </td>
                      );
                    })}
                    <td>
                      <button
                        type="button"
                        className="nml-btn nml-btn--ghost nml-btn--sm"
                        onClick={() => onScrub(row)}
                      >
                        Preview
                      </button>
                      <button
                        type="button"
                        className="nml-btn nml-btn--ghost nml-btn--sm"
                        disabled={steps.length <= 1 && velSegments.length === 0}
                        onClick={() => removeStep(row)}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="panel__row">
            <button type="button" className="nml-btn nml-btn--gray nml-btn--sm" onClick={addStep}>
              + Add Step
            </button>
          </div>
        </>
      )}

      {velJoints.length > 0 && (
        <fieldset>
          <legend>360° Velocity Segments (normalized −1.0…+1.0)</legend>
          <div className="nml-sunken nml-scroll kf-table-wrap">
            <table className="nml-table kf-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Duration (ms)</th>
                  {velJoints.map((j) => (
                    <th key={j.name} title={`${j.label} (GPIO ${j.gpio_pin}, 360° continuous)`}>
                      {j.name} (G{j.gpio_pin})
                    </th>
                  ))}
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {velSegments.map((seg, row) => (
                  <tr key={row}>
                    <td>{row + 1}</td>
                    <td>
                      <input
                        type="number"
                        min={1}
                        max={600000}
                        step={50}
                        aria-label={`Segment ${row + 1} duration ms`}
                        value={seg.duration_ms}
                        onChange={(e) => setVelDuration(row, Math.round(Number(e.target.value) || 0))}
                      />
                    </td>
                    {velJoints.map((j) => {
                      const key = String(j.gpio_pin);
                      const norm = seg.pin_speeds_norm[key] ?? 0;
                      const maxRadS = maxRadSByPin[key] ?? DEFAULT_CAL_360.max_rad_s;
                      const radS = (norm * maxRadS).toFixed(1);
                      return (
                        <td key={j.name}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <input
                              type="number"
                              min={-1}
                              max={1}
                              step={0.05}
                              aria-label={`Segment ${row + 1} ${j.name} speed`}
                              value={norm}
                              onChange={(e) => setVelSpeed(row, key, Number(e.target.value) || 0)}
                            />
                            <small style={{ color: 'var(--nml-text-muted)' }}>{radS} rad/s</small>
                          </div>
                        </td>
                      );
                    })}
                    <td>
                      <button
                        type="button"
                        className="nml-btn nml-btn--ghost nml-btn--sm"
                        disabled={velSegments.length <= 1 && steps.length === 0}
                        onClick={() => removeVelSegment(row)}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="panel__row">
            <button type="button" className="nml-btn nml-btn--gray nml-btn--sm" onClick={addVelSegment}>
              + Add Velocity Segment
            </button>
          </div>
        </fieldset>
      )}

      {error && (
        <p className="nml-modal__error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
