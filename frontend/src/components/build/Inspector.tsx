import type { Part, Vec3 } from '../../api/types';
import { useTutorialGuidance } from '../../hooks/useActiveTutorialTarget';
import { headerFor, isServo } from '../../lib/assembly';
import { eulerDegToQuat, kgToG, gToKg, mToMm, mmToM, quatToEulerDeg, rgbaToHex, hexToRgba, round, sizeToMm, sizeFromMm } from '../../lib/units';
import { useAssemblyStore, type PartPatch } from '../../store/assemblyStore';
import { useUiStore } from '../../store/uiStore';

/**
 * Uncontrolled number input that commits on blur / Enter. `key` includes the
 * value so external changes (gizmo drags, undo) refresh the field.
 */
function NumInput({ value, onCommit, label }: { value: number; onCommit: (v: number) => void; label: string }) {
  return (
    <input
      key={value}
      className="nml-input"
      type="number"
      step="any"
      defaultValue={value}
      aria-label={label}
      onBlur={(e) => {
        const n = Number(e.target.value);
        if (Number.isFinite(n) && n !== value) onCommit(n);
        else e.target.value = String(value);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
      }}
    />
  );
}

function VecRow({ label, unit, v, onCommit }: { label: string; unit: string; v: Vec3; onCommit: (v: Vec3) => void }) {
  return (
    <div className="inspector__vec" role="group" aria-label={`${label} (${unit})`}>
      <span>
        {label} <small>{unit}</small>
      </span>
      {(['X', 'Y', 'Z'] as const).map((axis, i) => (
        <NumInput
          key={axis}
          label={`${label} ${axis} ${unit}`}
          value={v[i]}
          onCommit={(n) => {
            const next = [...v] as Vec3;
            next[i] = n;
            onCommit(next);
          }}
        />
      ))}
    </div>
  );
}

export function Inspector({ part }: { part: Part }) {
  const updatePart = useAssemblyStore((s) => s.updatePart);
  const toast = useUiStore((s) => s.toast);
  const { activeTarget, guidance } = useTutorialGuidance();
  const patch = (p: PartPatch) => {
    try {
      updatePart(part.id, p);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    }
  };
  const posMm = part.pos_m.map((m) => round(mToMm(m), 2)) as Vec3;
  const rotDeg = quatToEulerDeg(part.quat_wxyz);
  const targetPose = guidance.inspector?.partId === part.id ? guidance.inspector : null;

  return (
    <section
      className={`inspector${activeTarget === 'inspector' ? ' is-tutorial-target' : ''}`}
      aria-label={`Inspector: ${part.id}`}
    >
      <div className="inspector__head">
        <strong>{part.id}</strong>
        <span className="nml-badge" data-tone="info">
          {isServo(part)
            ? `${part.servo_model === 'mg90s_180' ? '180°' : '360°'} · GPIO ${part.gpio_pin} · #${headerFor(part.gpio_pin)}`
            : part.kind}
        </span>
      </div>
      {targetPose && (
        <div className="tutorial-helper">
          <div className="tutorial-helper__text">
            <strong>{targetPose.label}</strong>
            <span>
              Pos ({targetPose.posMm.join(', ')}) mm · Rot ({targetPose.rotDeg.join('°, ')}°)
            </span>
          </div>
          <button
            type="button"
            className="nml-btn nml-btn--sm"
            onClick={() =>
              patch({
                pos_m: targetPose.posMm.map(mmToM) as Vec3,
                quat_wxyz: eulerDegToQuat(targetPose.rotDeg),
              })
            }
          >
            Apply
          </button>
        </div>
      )}
      <VecRow label="Position" unit="mm" v={posMm} onCommit={(v) => patch({ pos_m: v.map(mmToM) as Vec3 })} />
      <VecRow label="Rotation" unit="deg" v={rotDeg} onCommit={(v) => patch({ quat_wxyz: eulerDegToQuat(v) })} />
      {!isServo(part) && (
        <>
          <div className="inspector__vec" role="group" aria-label="Size (mm)">
            <span>
              Size <small>mm</small>
            </span>
            {Object.entries(sizeToMm(part.kind, part.size_m)).map(([k, v]) => (
              <NumInput
                key={k}
                label={`${k} mm`}
                value={v}
                onCommit={(n) => {
                  if (n <= 0) return toast('Sizes must be greater than 0 mm.', 'error');
                  patch({ size_m: sizeFromMm(part.kind, { ...sizeToMm(part.kind, part.size_m), [k]: n }) });
                }}
              />
            ))}
          </div>
          <div className="inspector__vec">
            <span>
              Weight <small>g</small>
            </span>
            <NumInput
              label="Weight g"
              value={round(kgToG(part.mass_kg), 2)}
              onCommit={(n) => (n > 0 ? patch({ mass_kg: gToKg(n) }) : toast('Weight must be greater than 0 g.', 'error'))}
            />
            <input
              type="color"
              className="nml-input"
              aria-label="Color"
              value={rgbaToHex(part.rgba)}
              onChange={(e) => patch({ rgba: hexToRgba(e.target.value) })}
              style={{ padding: 2 }}
            />
          </div>
        </>
      )}
      {isServo(part) && (
        <div className="inspector__vec">
          <span>Sign</span>
          <select
            className="nml-input"
            aria-label="Mounting sign"
            value={part.mounting_sign}
            onChange={(e) => patch({ mounting_sign: Number(e.target.value) as 1 | -1 })}
          >
            <option value={1}>+1</option>
            <option value={-1}>−1</option>
          </select>
          <span style={{ gridColumn: 'span 2', color: 'var(--nml-text-muted)' }}>{part.joint_name}</span>
        </div>
      )}
    </section>
  );
}
