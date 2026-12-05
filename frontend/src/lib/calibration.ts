import type { ServoModel } from '../api/types';

export type CalibrationFieldErrors = Record<string, string>;

/**
 * Validates servo calibration mirroring backend `schemas/assembly.py` bounds & integer rules.
 * Returns a map of field key -> user-facing error message (empty when valid).
 */
export function calibrationFieldErrors(model: ServoModel, c: Record<string, number>): CalibrationFieldErrors {
  const errs: CalibrationFieldErrors = {};
  const checkFinite = (key: string, label: string): boolean => {
    if (!Number.isFinite(c[key])) {
      errs[key] = `${label} must be a number.`;
      return false;
    }
    return true;
  };
  const checkIntRange = (key: string, label: string, min: number, max: number, unit: string): boolean => {
    if (!checkFinite(key, label)) return false;
    const v = c[key];
    if (!Number.isInteger(v)) {
      errs[key] = `${label} must be a whole integer.`;
      return false;
    }
    if (v < min || v > max) {
      errs[key] = `${label} must be ${min}–${max} ${unit}.`;
      return false;
    }
    return true;
  };

  if (model === 'mg90s_180') {
    const aMinOk = checkFinite('angle_min_deg', 'Angle min');
    if (aMinOk && (c.angle_min_deg < -90 || c.angle_min_deg > 0)) {
      errs.angle_min_deg = 'Angle min must be within −90…0 deg.';
    }
    const aCtrOk = checkFinite('angle_center_deg', 'Angle center');
    if (aCtrOk && (c.angle_center_deg < -45 || c.angle_center_deg > 45)) {
      errs.angle_center_deg = 'Angle center must be within −45…45 deg.';
    }
    const aMaxOk = checkFinite('angle_max_deg', 'Angle max');
    if (aMaxOk && (c.angle_max_deg < 0 || c.angle_max_deg > 90)) {
      errs.angle_max_deg = 'Angle max must be within 0…90 deg.';
    }
    if (aMinOk && aCtrOk && aMaxOk && !(c.angle_min_deg <= c.angle_center_deg && c.angle_center_deg <= c.angle_max_deg)) {
      errs.angle_center_deg = 'Angles must satisfy min ≤ center ≤ max.';
    }

    const pMinOk = checkIntRange('pulse_min_us', 'Pulse min', 400, 1400, 'us');
    const pCtrOk = checkIntRange('pulse_center_us', 'Pulse center', 1000, 2000, 'us');
    const pMaxOk = checkIntRange('pulse_max_us', 'Pulse max', 1600, 2600, 'us');
    if (pMinOk && pCtrOk && pMaxOk && !(c.pulse_min_us < c.pulse_center_us && c.pulse_center_us < c.pulse_max_us)) {
      errs.pulse_center_us = 'Pulses must increase: min < center < max.';
    }

    checkIntRange('speed_percent', 'Speed', 1, 100, '%');
  } else {
    const pMinOk = checkIntRange('pulse_min_us', 'Pulse min', 400, 1400, 'us');
    const stopOk = checkIntRange('stop_pulse_us', 'Stop pulse', 1350, 1650, 'us');
    const pMaxOk = checkIntRange('pulse_max_us', 'Pulse max', 1600, 2600, 'us');
    if (pMinOk && stopOk && pMaxOk && !(c.pulse_min_us < c.stop_pulse_us && c.stop_pulse_us < c.pulse_max_us)) {
      errs.stop_pulse_us = 'Stop pulse must sit strictly between pulse min and pulse max.';
    }

    if (checkFinite('max_rad_s', 'Max speed')) {
      if (c.max_rad_s <= 0.5 || c.max_rad_s > 20) {
        errs.max_rad_s = 'Max speed must be > 0.5 and ≤ 20 rad/s.';
      }
    }

    if ('spin_polarity' in c && c.spin_polarity !== 1 && c.spin_polarity !== -1) {
      errs.spin_polarity = 'Spin polarity must be +1 or −1.';
    }
  }
  return errs;
}

/** Validates calibration; returns the first user-facing message or null. */
export function calibrationError(model: ServoModel, c: Record<string, number>): string | null {
  const errs = calibrationFieldErrors(model, c);
  const first = Object.values(errs)[0];
  return first ?? null;
}
