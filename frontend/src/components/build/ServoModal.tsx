import { useId, useMemo, useState } from 'react';
import type { Cal180, Cal360, ServoModel } from '../../api/types';
import { useTutorialGuidance } from '../../hooks/useActiveTutorialTarget';
import { DEFAULT_CAL_180, DEFAULT_CAL_360, assignedGpios, uniqueJointName } from '../../lib/assembly';
import { useAssemblyStore } from '../../store/assemblyStore';
import { useLabStore } from '../../store/labStore';
import { Modal } from '../ui/Modal';
import { calibrationFieldErrors, type CalibrationFieldErrors } from '../../lib/calibration';

type NumMap = Record<string, string>;
const toStr = (o: object): NumMap => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)]));

const FIELDS_180: { key: keyof Cal180; label: string; unit: string }[] = [
  { key: 'angle_min_deg', label: 'Angle min', unit: 'deg' },
  { key: 'angle_center_deg', label: 'Angle center', unit: 'deg' },
  { key: 'angle_max_deg', label: 'Angle max', unit: 'deg' },
  { key: 'pulse_min_us', label: 'Pulse min', unit: 'us' },
  { key: 'pulse_center_us', label: 'Pulse center', unit: 'us' },
  { key: 'pulse_max_us', label: 'Pulse max', unit: 'us' },
  { key: 'speed_percent', label: 'Speed', unit: '%' },
];
const FIELDS_360: { key: Exclude<keyof Cal360, 'spin_polarity'>; label: string; unit: string }[] = [
  { key: 'stop_pulse_us', label: 'Stop pulse', unit: 'us' },
  { key: 'pulse_min_us', label: 'Pulse min', unit: 'us' },
  { key: 'pulse_max_us', label: 'Pulse max', unit: 'us' },
  { key: 'max_rad_s', label: 'Max speed', unit: 'rad/s' },
];

/**
 * Mandatory Servo Creation Modal (PRD §6.1C / §7.2). Strict NinjaRobotPi0
 * GPIO 20–27 allowlist; pins already used in this assembly are disabled.
 */
export function ServoModal({ model: initialModel, onClose }: { model: ServoModel; onClose: () => void }) {
  const assembly = useAssemblyStore((s) => s.assembly);
  const addServo = useAssemblyStore((s) => s.addServo);
  const allowlist = useLabStore((s) => s.gpioAllowlist);
  const used = useMemo(() => assignedGpios(assembly), [assembly]);
  const firstFree = allowlist.find((g) => !used.has(g.gpio))?.gpio ?? null;
  const { guidance } = useTutorialGuidance();
  const guide = guidance.servo && !used.has(guidance.servo.gpio) ? guidance.servo : null;

  const [model, setModel] = useState<ServoModel>(initialModel);
  const [gpio, setGpio] = useState<number | null>(firstFree);
  const [joint, setJoint] = useState(() => uniqueJointName(assembly, initialModel === 'mg90s_180' ? 'joint' : 'wheel'));
  const [sign, setSign] = useState<1 | -1>(1);
  const [polarity, setPolarity] = useState<1 | -1>(1);
  const [cal180, setCal180] = useState<NumMap>(() => toStr(DEFAULT_CAL_180));
  const [cal360, setCal360] = useState<NumMap>(() => {
    const { spin_polarity: _p, ...rest } = DEFAULT_CAL_360;
    return toStr(rest);
  });
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<CalibrationFieldErrors>({});
  const errId = useId();
  const nameId = useId();
  const signId = useId();

  const allFull = firstFree === null;
  const fields = model === 'mg90s_180' ? FIELDS_180 : FIELDS_360;
  const cal = model === 'mg90s_180' ? cal180 : cal360;
  const setCal = model === 'mg90s_180' ? setCal180 : setCal360;

  const fillTutorialSpecs = () => {
    if (!guide) return;
    setModel(guide.model);
    setGpio(guide.gpio);
    setJoint(guide.jointName);
    setSign(guide.sign);
    setError(null);
    setFieldErrors({});
  };

  const submit = () => {
    setError(null);
    setFieldErrors({});
    const nums = Object.fromEntries(Object.entries(cal).map(([k, v]) => [k, v.trim() === '' ? NaN : Number(v)]));
    if (gpio === null) return fail('Choose a GPIO pin from 20–27.');
    if (used.has(gpio)) return fail(`GPIO ${gpio} is already used by another servo.`);
    if (!/^[a-z][a-z0-9_]*$/i.test(joint.trim())) return fail('Joint name must start with a letter and use letters, numbers or _.');
    if (assembly.servos.some((s) => s.joint_name === joint.trim())) return fail(`Joint name “${joint.trim()}” is already used.`);
    const toValidate = model === 'mg90s_360' ? { ...nums, spin_polarity: polarity } : nums;
    const calErrs = calibrationFieldErrors(model, toValidate);
    if (Object.keys(calErrs).length > 0) {
      setFieldErrors(calErrs);
      return fail(Object.values(calErrs)[0]);
    }
    try {
      addServo({
        servo_model: model,
        gpio_pin: gpio,
        joint_name: joint.trim(),
        mounting_sign: sign,
        ...(model === 'mg90s_180'
          ? { cal_180: nums as unknown as Cal180 }
          : { cal_360: { ...(nums as unknown as Cal360), spin_polarity: polarity } }),
      });
    } catch (e) {
      return fail(e instanceof Error ? e.message : String(e));
    }
  };
  const fail = (msg: string) => {
    setError(msg);
    return false;
  };

  return (
    <Modal
      open
      title={model === 'mg90s_180' ? 'Add 180° Servo' : 'Add 360° Servo'}
      onClose={onClose}
      onSubmit={submit}
      okLabel="Create Servo"
      okDisabled={allFull}
      size="wide"
      describedBy={error ? errId : undefined}
    >
      {guide && (
        <div className="tutorial-helper">
          <div className="tutorial-helper__text">
            <strong>Tutorial: {guide.label}</strong>
            <span>
              {guide.jointName} · GPIO {guide.gpio} · MG90S 180° · sign +{guide.sign}
            </span>
          </div>
          <button type="button" className="nml-btn nml-btn--sm" onClick={fillTutorialSpecs}>
            Fill Specs
          </button>
        </div>
      )}
      <fieldset>
        <legend>Servo model</legend>
        <div className="nml-segmented" role="group" aria-label="Servo model">
          <button
            type="button"
            aria-pressed={model === 'mg90s_180'}
            onClick={() => {
              setModel('mg90s_180');
              setFieldErrors({});
              setError(null);
            }}
          >
            MG90S 180° positional
          </button>
          <button
            type="button"
            aria-pressed={model === 'mg90s_360'}
            onClick={() => {
              setModel('mg90s_360');
              setFieldErrors({});
              setError(null);
            }}
          >
            MG90S 360° continuous
          </button>
        </div>
      </fieldset>

      <fieldset>
        <legend>Pi0 servo pin (BCM GPIO 20–27)</legend>
        <div className="gpio-grid">
          {allowlist.map(({ gpio: g, header }) => {
            const taken = used.has(g);
            return (
              <label key={g} className="gpio-pin">
                <input
                  type="radio"
                  name="gpio"
                  value={g}
                  checked={gpio === g}
                  disabled={taken}
                  onChange={() => {
                    setGpio(g);
                    setError(null);
                  }}
                  aria-label={`GPIO ${g}, header pin ${header}, ${taken ? 'in use' : 'available'}`}
                />
                <strong>GPIO {g}</strong>
                <span>Header #{header}</span>
                <span className="gpio-pin__state">{taken ? 'In use' : 'Available'}</span>
              </label>
            );
          })}
        </div>
        {allFull && <p className="nml-modal__error">All 8 Pi0 servo pins are in use. Delete a servo to free a pin.</p>}
      </fieldset>

      <fieldset>
        <legend>Identity &amp; mounting</legend>
        <div className="cal-grid" style={{ gridTemplateColumns: '2fr 1fr' }}>
          <label htmlFor={nameId}>
            Joint name
            <input id={nameId} className="nml-input nml-input--light" value={joint} onChange={(e) => setJoint(e.target.value)} autoFocus />
          </label>
          <label htmlFor={signId}>
            Mounting sign
            <select
              id={signId}
              className="nml-input nml-input--light"
              value={sign}
              onChange={(e) => setSign(Number(e.target.value) as 1 | -1)}
            >
              <option value={1}>+1</option>
              <option value={-1}>−1</option>
            </select>
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend>Calibration (pre-filled, editable)</legend>
        <div className="cal-grid">
          {fields.map((f) => {
            const fErr = fieldErrors[f.key];
            return (
              <label key={f.key}>
                {f.label}
                <span className="unit-input">
                  <input
                    className="nml-input nml-input--light nml-input--num"
                    type="number"
                    step={f.key.includes('pulse') || f.key === 'speed_percent' ? '1' : 'any'}
                    aria-invalid={fErr ? true : undefined}
                    value={cal[f.key]}
                    onChange={(e) => {
                      setCal((c) => ({ ...c, [f.key]: e.target.value }));
                      if (fErr) setFieldErrors((prev) => { const next = { ...prev }; delete next[f.key]; return next; });
                    }}
                  />
                  {f.unit}
                </span>
                {fErr && (
                  <span className="nml-field__error" role="alert">
                    {fErr}
                  </span>
                )}
              </label>
            );
          })}
          {model === 'mg90s_360' && (
            <label>
              Spin polarity
              <select
                className="nml-input nml-input--light"
                value={polarity}
                onChange={(e) => setPolarity(Number(e.target.value) as 1 | -1)}
              >
                <option value={1}>+1</option>
                <option value={-1}>−1</option>
              </select>
            </label>
          )}
        </div>
      </fieldset>

      {error && (
        <p id={errId} className="nml-modal__error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
