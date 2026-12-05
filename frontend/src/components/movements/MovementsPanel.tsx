import { useEffect, useId } from 'react';
import { useTutorialGuidance } from '../../hooks/useActiveTutorialTarget';
import { DEMO_PROFILE_ID } from '../../lib/spiderTutorial';
import { radToDeg, signed } from '../../lib/units';
import { useBleStore } from '../../store/bleStore';
import { useLabStore } from '../../store/labStore';
import { useTutorialStore } from '../../store/tutorialStore';
import { useUiStore } from '../../store/uiStore';
import { EvidenceBadges, FolderTabs } from '../ui/primitives';

export function MovementsPanel() {
  const profiles = useLabStore((s) => s.profiles);
  const profileId = useLabStore((s) => s.profileId);
  const selectProfile = useLabStore((s) => s.selectProfile);
  const movements = useLabStore((s) => s.movements);
  const movementId = useLabStore((s) => s.movementId);
  const selectMovement = useLabStore((s) => s.selectMovement);
  const openMovement = useLabStore((s) => s.openMovement);
  const snapshot = useLabStore((s) => s.snapshot);
  const previewTargets = useLabStore((s) => s.previewTargets);
  const preview = useLabStore((s) => s.preview);
  const sendMirror = useBleStore((s) => s.sendMirror);
  const bleMirror = useBleStore((s) => s.mirror);
  const openModal = useUiStore((s) => s.openModal);
  const leftPanel = useUiStore((s) => s.leftPanel);
  const projectName = useUiStore((s) => s.projectName);
  const setProjectName = useUiStore((s) => s.setProjectName);

  const tutorialVisible = useTutorialStore((s) => s.visible);
  const diagTab = useTutorialStore((s) => s.diagTab);
  const setDiagTab = useTutorialStore((s) => s.setDiagTab);
  const markMvPoseTested = useTutorialStore((s) => s.markMvPoseTested);
  const markMvExportOpened = useTutorialStore((s) => s.markMvExportOpened);
  const markPtMirrorSent = useTutorialStore((s) => s.markPtMirrorSent);
  const { activeTarget } = useTutorialGuidance();

  const profSelId = useId();
  const moveSelId = useId();
  const tabBase = useId();

  // Keep isolated demo robot hidden from regular Robot Profiles whenever tutorial is not active
  const visibleProfiles = tutorialVisible
    ? profiles
    : profiles.filter((p) => p.id !== DEMO_PROFILE_ID);

  const profile = profiles.find((p) => p.id === profileId);

  useEffect(() => {
    if (leftPanel === 'movements' && profile?.name && projectName === 'First Project') {
      setProjectName(profile.name);
    }
  }, [leftPanel, profile?.name, projectName, setProjectName]);
  const joints = snapshot?.joints ?? [];
  const basePos = snapshot?.base_pos_m ?? [0, 0, 0];
  const baseQuat = snapshot?.base_quat_wxyz ?? [1, 0, 0, 0];
  const tilt = snapshot?.tilt_rad ?? 0;
  const hasCustomMovements = movements.some((m) => m.origin === 'custom');
  const movementHeading =
    profileId === DEMO_PROFILE_ID
      ? `Demo movements (${movements.length})`
      : profileId === 'custom_assembly'
        ? `Custom movements (${movements.length})`
        : hasCustomMovements
          ? `Movements (${movements.length})`
          : `Pi0 built-in movements (${movements.length})`;

  const onSlider = (gpio: number, deg: number) => {
    const next = { ...previewTargets, [String(gpio)]: deg };
    void preview(next);
    void sendMirror({ [String(gpio)]: deg });
    markMvPoseTested();
    if (bleMirror) markPtMirrorSent();
  };

  const openEditor = async () => {
    if (movementId) {
      await openMovement(movementId);
    }
    openModal({ type: 'keyframes' });
  };

  return (
    <div className="panel">
      <h2 className="panel__title">Movements</h2>

      <div>
        <label htmlFor={profSelId} className="panel__label">
          Robot profile
        </label>
        <select
          id={profSelId}
          className={`nml-select${activeTarget === 'mv-profile' ? ' is-tutorial-target' : ''}`}
          value={profileId}
          onChange={(e) => void selectProfile(e.target.value)}
        >
          {visibleProfiles.length === 0 ? (
            <option value={profileId}>{profileId}</option>
          ) : (
            visibleProfiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))
          )}
        </select>
      </div>

      <div className="panel__meta">
        <div>
          {profile ? `${profile.joint_count} joints · ${profile.version}` : '—'}
        </div>
        <div className="panel__row" style={{ marginTop: 4 }}>
          <span className="nml-badge" data-tone="warn">
            {profile?.confidence_label ?? 'Estimated model'}
          </span>
        </div>
      </div>

      <EvidenceBadges evidence={snapshot?.evidence} />

      <div>
        <label htmlFor={moveSelId} className="panel__label">
          {movementHeading}
        </label>
        <select
          id={moveSelId}
          className={`nml-select${activeTarget === 'mv-movement-select' ? ' is-tutorial-target' : ''}`}
          value={movementId ?? ''}
          onChange={(e) => selectMovement(e.target.value || null)}
        >
          {movements.length === 0 ? (
            <option value="">No movements</option>
          ) : (
            movements.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))
          )}
        </select>
      </div>

      <button type="button" className="nml-btn nml-btn--block" onClick={() => openModal({ type: 'openMovement' })}>
        Open movement ID
      </button>

      <div className="panel__row">
        <button
          type="button"
          className={`nml-btn nml-btn--gray nml-btn--sm${activeTarget === 'mv-edit-keyframes' ? ' is-tutorial-target' : ''}`}
          style={{ flex: 1 }}
          onClick={() => void openEditor()}
        >
          Edit Keyframes
        </button>
        <button
          type="button"
          className={`nml-btn nml-btn--gray nml-btn--sm${activeTarget === 'mv-export-pi0' ? ' is-tutorial-target' : ''}`}
          style={{ flex: 1 }}
          disabled={!movementId}
          onClick={() => {
            markMvExportOpened();
            openModal({ type: 'exportPi0' });
          }}
        >
          Export Pi0
        </button>
      </div>

      <div className="diag" style={{ flex: 1, marginTop: 6 }}>
        <h3 className="panel__title">Diagnostics</h3>
        <p className="panel__meta" style={{ marginBottom: 8 }}>
          Joint targets and observed pose
        </p>

        <div className={activeTarget === 'mv-diag-pose' || activeTarget === 'mv-diag-result' ? 'is-tutorial-target' : undefined}>
          <FolderTabs
            idBase={tabBase}
            label="Diagnostics views"
            value={diagTab}
            onChange={setDiagTab}
            tabs={[
              { id: 'pose', label: 'Pose' },
              { id: 'result', label: 'Result' },
            ]}
          />
        </div>

        {diagTab === 'result' ? (
          <div
            id={`${tabBase}-panel-result`}
            role="tabpanel"
            aria-labelledby={`${tabBase}-tab-result`}
            className="diag__body nml-sunken"
            style={{ flex: 1, minHeight: 0 }}
          >
            <div className="diag__pose">
              {`Base (m)  X ${signed(basePos[0])}  Y ${signed(basePos[1])}  Z ${signed(basePos[2])}\n`}
              {`Rotation WXYZ  ${baseQuat.map((q) => signed(q, 2)).join(' ')}\n`}
              {`Tilt ${tilt.toFixed(3)} rad`}
            </div>

            <div className="diag__status">
              <span className="nml-badge" data-tone={snapshot?.fell_over ? 'bad' : 'ok'}>
                {snapshot?.fell_over ? 'Fell over' : 'Upright'}
              </span>
              {snapshot && snapshot.saturated_actuators.length > 0 && (
                <span className="nml-badge" data-tone="warn">
                  Saturated: {snapshot.saturated_actuators.length}
                </span>
              )}
              {snapshot && snapshot.rmse_rad > 0 && (
                <span className="nml-badge">RMSE {snapshot.rmse_rad.toFixed(3)} rad</span>
              )}
              {snapshot && (snapshot.vel_rmse_rad_s ?? 0) > 0 && (
                <span className="nml-badge">Vel RMSE {(snapshot.vel_rmse_rad_s ?? 0).toFixed(3)} rad/s</span>
              )}
            </div>

            {snapshot?.failure_reasons && snapshot.failure_reasons.length > 0 && (
              <div className="nml-modal__error" role="alert" style={{ padding: '4px 8px', fontSize: 'var(--nml-fs-xs)' }}>
                {snapshot.failure_reasons.join('; ')}
              </div>
            )}

            <div className="nml-scroll panel__table--tall">
              <table className="nml-table">
                <thead>
                  <tr>
                    <th>Joint</th>
                    <th>Target</th>
                    <th>Observed</th>
                  </tr>
                </thead>
                <tbody>
                  {joints.length === 0 ? (
                    <tr>
                      <td colSpan={3} style={{ color: 'var(--nml-text-faint)', textAlign: 'center', padding: 16 }}>
                        Load a profile to view joint telemetry.
                      </td>
                    </tr>
                  ) : (
                    joints.map((j) => {
                      const isVel = j.control_mode === 'velocity';
                      return (
                        <tr key={j.name} style={j.saturated ? { color: 'var(--nml-warning)' } : undefined}>
                          <td>{j.label}</td>
                          <td className="num">
                            {isVel
                              ? `${signed(j.target_vel_rad_s ?? 0)} rad/s`
                              : `${signed(j.target_rad)} rad`}
                          </td>
                          <td className="num">
                            {isVel
                              ? `${signed(j.observed_vel_rad_s ?? 0)} rad/s`
                              : `${signed(j.observed_rad)} rad`}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div
            id={`${tabBase}-panel-pose`}
            role="tabpanel"
            aria-labelledby={`${tabBase}-tab-pose`}
            className="diag__body nml-sunken nml-scroll"
            style={{ flex: 1, minHeight: 0, gap: 8, padding: 8 }}
          >
            <p className="nml-modal__hint">
              Drag sliders for instant pose preview (mj_forward). When Live Pose Mirror is on, moves also stream to Pi0.
            </p>
            {(profile?.joints ?? []).length === 0 ? (
              <p className="nml-modal__hint">No joints in the active profile.</p>
            ) : (
              (profile?.joints ?? []).map((j) => {
                if (j.control_mode === 'velocity') {
                  return (
                    <div key={j.name} className="panel__row panel__row--between" style={{ fontSize: 'var(--nml-fs-sm)' }}>
                      <span>
                        {j.label} <small style={{ color: 'var(--nml-text-faint)' }}>G{j.gpio_pin}</small>
                      </span>
                      <span className="nml-badge" data-tone="info">
                        360° continuous (velocity-controlled)
                      </span>
                    </div>
                  );
                }
                const live = joints.find((x) => x.gpio === j.gpio_pin);
                const val = previewTargets[String(j.gpio_pin)] ?? (live ? Math.round(radToDeg(live.observed_rad)) : 0);
                return (
                  <label key={j.name} className="pose-slider">
                    <span>
                      {j.label} <small style={{ color: 'var(--nml-text-faint)' }}>G{j.gpio_pin}</small>
                    </span>
                    <input
                      type="range"
                      min={-90}
                      max={90}
                      step={1}
                      value={val}
                      onChange={(e) => onSlider(j.gpio_pin, Number(e.target.value))}
                    />
                    <output>{val}°</output>
                  </label>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
}
