import { useState } from 'react';
import type { PrimitiveKind } from '../../api/types';
import { useTutorialGuidance } from '../../hooks/useActiveTutorialTarget';
import { DEFAULT_SIZES_MM } from '../../lib/assembly';
import { gToKg, hexToRgba, sizeFromMm } from '../../lib/units';
import { useAssemblyStore } from '../../store/assemblyStore';
import { Modal } from '../ui/Modal';
import { UnitField } from '../ui/primitives';

const TITLES: Record<PrimitiveKind, string> = { sphere: 'Sphere', capsule: 'Capsule', box: 'Box', cylinder: 'Cylinder' };
const DIM_LABELS: Record<string, string> = { radius: 'Radius', length: 'Length', width: 'Width', depth: 'Depth', height: 'Height' };
const DEFAULT_WEIGHT_G: Record<PrimitiveKind, number> = { sphere: 20, capsule: 15, box: 45, cylinder: 20 };
const DEFAULT_COLOR = '#8c949e';

export function PrimitiveModal({ kind, onClose }: { kind: PrimitiveKind; onClose: () => void }) {
  const addPrimitive = useAssemblyStore((s) => s.addPrimitive);
  const { guidance } = useTutorialGuidance();
  const guide = guidance.primitive?.kind === kind ? guidance.primitive : null;

  const [name, setName] = useState('');
  const [dims, setDims] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(DEFAULT_SIZES_MM[kind]).map(([k, v]) => [k, String(v)])),
  );
  const [weight, setWeight] = useState(String(DEFAULT_WEIGHT_G[kind]));
  const [color, setColor] = useState(DEFAULT_COLOR);
  const [touched, setTouched] = useState(false);

  const fillTutorialSpecs = () => {
    if (!guide) return;
    setName(guide.name);
    setDims(Object.fromEntries(Object.entries(guide.dims).map(([k, v]) => [k, String(v)])));
    setWeight(String(guide.weightG));
    setColor(guide.colorHex);
  };

  const dimErr = (v: string) => {
    const n = Number(v);
    if (v.trim() === '' || !Number.isFinite(n)) return 'Enter a number.';
    if (n <= 0) return 'Must be greater than 0.';
    if (n > 2000) return 'Keep parts under 2000 mm.';
    return null;
  };
  const weightErr = (() => {
    const n = Number(weight);
    if (weight.trim() === '' || !Number.isFinite(n)) return 'Enter a number.';
    if (n <= 0) return 'Must be greater than 0.';
    return null;
  })();
  const hasError = Object.values(dims).some((v) => dimErr(v)) || !!weightErr;

  const submit = () => {
    setTouched(true);
    if (hasError) return false;
    const mm = Object.fromEntries(Object.entries(dims).map(([k, v]) => [k, Number(v)]));
    addPrimitive({
      name: name.trim() || kind,
      kind,
      size_m: sizeFromMm(kind, mm),
      mass_kg: gToKg(Number(weight)),
      rgba: hexToRgba(color),
    });
  };

  return (
    <Modal open title={TITLES[kind]} onClose={onClose} onSubmit={submit}>
      {guide && (
        <div className="tutorial-helper">
          <div className="tutorial-helper__text">
            <strong>Tutorial: {guide.label}</strong>
            <span>
              {guide.name} · {Object.entries(guide.dims).map(([k, v]) => `${k} ${v}mm`).join(' · ')} · {guide.weightG}g
            </span>
          </div>
          <button type="button" className="nml-btn nml-btn--sm" onClick={fillTutorialSpecs}>
            Fill Specs
          </button>
        </div>
      )}
      <UnitField label="Name" value={name} placeholder={kind} onChange={(e) => setName(e.target.value)} autoFocus />
      {Object.keys(dims).map((k) => (
        <UnitField
          key={k}
          label={DIM_LABELS[k]}
          unit="mm"
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          value={dims[k]}
          onChange={(e) => setDims((d) => ({ ...d, [k]: e.target.value }))}
          error={touched ? dimErr(dims[k]) : null}
        />
      ))}
      <UnitField
        label="Weight"
        unit="g"
        type="number"
        inputMode="decimal"
        min={0}
        step="any"
        value={weight}
        onChange={(e) => setWeight(e.target.value)}
        error={touched ? weightErr : null}
      />
      <UnitField label="Color" type="color" value={color} onChange={(e) => setColor(e.target.value)} style={{ padding: 2 }} />
    </Modal>
  );
}
