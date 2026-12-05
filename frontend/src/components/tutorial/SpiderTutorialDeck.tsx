import { useEffect, useMemo, useState } from 'react';
import { useTutorialEvalContext } from '../../hooks/useActiveTutorialTarget';
import { getStepsForTrack, TUTORIAL_TRACK_META } from '../../lib/demoTutorials';
import { computeSpiderProgress, DEMO_SPIDER_DEVICE_ID } from '../../lib/spiderTutorial';
import { useTutorialStore } from '../../store/tutorialStore';
import { useUiStore } from '../../store/uiStore';

const GPIO_ROLES: { pin: number; shortRole: string; joint: string }[] = [
  { pin: 20, shortRole: 'RL Hip', joint: 'left_rear_leg' },
  { pin: 21, shortRole: 'RL Foot', joint: 'left_rear_foot' },
  { pin: 22, shortRole: 'RR Foot', joint: 'right_rear_foot' },
  { pin: 23, shortRole: 'RR Hip', joint: 'right_rear_leg' },
  { pin: 24, shortRole: 'FL Foot', joint: 'left_front_foot' },
  { pin: 25, shortRole: 'FL Hip', joint: 'left_front_leg' },
  { pin: 26, shortRole: 'FR Foot', joint: 'right_front_foot' },
  { pin: 27, shortRole: 'FR Hip', joint: 'right_front_leg' },
];

export function SpiderTutorialDeck() {
  const visible = useTutorialStore((s) => s.visible);
  const track = useTutorialStore((s) => s.track);
  const mode = useTutorialStore((s) => s.mode);
  const minimized = useTutorialStore((s) => s.minimized);
  const stepIndex = useTutorialStore((s) => s.stepIndex);
  const autoPlaying = useTutorialStore((s) => s.autoPlaying);
  const busy = useTutorialStore((s) => s.busy);

  const startTutorial = useTutorialStore((s) => s.startTutorial);
  const replayAutoDemo = useTutorialStore((s) => s.replayAutoDemo);
  const startAutoPlay = useTutorialStore((s) => s.startAutoPlay);
  const stopAutoPlay = useTutorialStore((s) => s.stopAutoPlay);
  const closeTutorial = useTutorialStore((s) => s.closeTutorial);
  const toggleMinimized = useTutorialStore((s) => s.toggleMinimized);
  const nextStep = useTutorialStore((s) => s.nextStep);
  const prevStep = useTutorialStore((s) => s.prevStep);
  const goToStep = useTutorialStore((s) => s.goToStep);
  const runCurrentStep = useTutorialStore((s) => s.runCurrentStep);

  const toast = useUiStore((s) => s.toast);
  const ctx = useTutorialEvalContext();
  const [showIndex, setShowIndex] = useState(false);

  const meta = TUTORIAL_TRACK_META[track];
  const steps = useMemo(() => getStepsForTrack(track), [track]);
  const step = steps[stepIndex] ?? steps[0];
  const subChecks = useMemo(() => step.getSubChecks(ctx), [step, ctx]);
  const stepDone = useMemo(() => step.isComplete(ctx), [step, ctx]);
  const progress = useMemo(() => computeSpiderProgress(ctx.assembly), [ctx.assembly]);
  const completedCount = useMemo(() => steps.filter((s) => s.isComplete(ctx)).length, [steps, ctx]);
  const isLastStep = stepIndex === steps.length - 1;

  // Reset expanded index when switching tracks
  useEffect(() => {
    setShowIndex(false);
  }, [track]);

  // Auto-play live walkthrough scheduler
  useEffect(() => {
    if (!visible || mode !== 'active' || !autoPlaying || busy) return;

    if (!stepDone) {
      const t = window.setTimeout(() => {
        void runCurrentStep();
      }, 900);
      return () => window.clearTimeout(t);
    }

    if (!isLastStep) {
      const t = window.setTimeout(() => {
        nextStep();
      }, 1300);
      return () => window.clearTimeout(t);
    }

    stopAutoPlay();
    toast(meta.completeToast, 'success');
    return undefined;
  }, [
    visible,
    mode,
    autoPlaying,
    busy,
    stepDone,
    isLastStep,
    stepIndex,
    runCurrentStep,
    nextStep,
    stopAutoPlay,
    toast,
    meta.completeToast,
  ]);

  if (!visible) return null;

  const summaryBadge =
    track === 'build'
      ? `${progress.servoCount}/8 Servos · ${progress.partCount}/18 Parts`
      : track === 'movements'
        ? `${ctx.movements.length} Movement${ctx.movements.length === 1 ? '' : 's'} · ${
            ctx.snapshot?.evidence?.simulation_passed ? 'Sim: passed' : ctx.simMode === 'physics_run' ? 'Physics' : 'Pose'
          }`
        : ctx.bleStatus?.connected && ctx.bleStatus.device_id === DEMO_SPIDER_DEVICE_ID
          ? 'BLE: Ninja Spider (Connected)'
          : ctx.bleDevices.some((d) => d.id === DEMO_SPIDER_DEVICE_ID)
            ? 'BLE: Ninja Spider Found'
            : 'BLE: Simulated Demo Sandbox';

  /* ---- Minimized active bar ---------------------------------------------- */
  if (minimized) {
    return (
      <aside className="tutorial-dock tutorial-dock--mini" aria-label={meta.label}>
        <div className="tutorial-mini">
          <span className="tutorial-kicker">
            {meta.kicker} · {String(stepIndex + 1).padStart(2, '0')}/{steps.length}
          </span>
          <strong className="tutorial-mini__title">{step.title}</strong>
          <span className="tutorial-meta-inline">{summaryBadge}</span>
          <div className="tutorial-mini__actions">
            <button type="button" className="nml-btn nml-btn--sm" onClick={toggleMinimized}>
              Expand Guide
            </button>
            <button
              type="button"
              className="nml-btn nml-btn--ghost nml-btn--sm"
              onClick={() => void closeTutorial()}
              aria-label="Exit demo and restore workspace"
            >
              ×
            </button>
          </div>
        </div>
      </aside>
    );
  }

  /* ---- Full active interactive step deck --------------------------------- */
  return (
    <aside className="tutorial-dock" aria-label={meta.label}>
      <div className="tutorial-card">
        {/* Top metadata & controls row */}
        <div className="tutorial-card__top">
          <div className="tutorial-card__meta">
            <span className="tutorial-kicker">
              {meta.kicker} · STEP {String(stepIndex + 1).padStart(2, '0')} OF {steps.length}
            </span>
            <span className="tutorial-sep" aria-hidden="true">
              ·
            </span>
            <span className="tutorial-phase">{step.phase}</span>
            <span className="tutorial-sep" aria-hidden="true">
              ·
            </span>
            <span className="tutorial-counts">{summaryBadge}</span>
          </div>
          <div className="tutorial-card__win">
            <button
              type="button"
              className="nml-btn nml-btn--ghost nml-btn--sm"
              aria-expanded={showIndex}
              onClick={() => setShowIndex((v) => !v)}
            >
              {showIndex ? 'Hide Steps' : `Steps (${completedCount}/${steps.length})`}
            </button>
            <button
              type="button"
              className="nml-btn nml-btn--ghost nml-btn--sm"
              onClick={startTutorial}
              title={`Restart ${meta.label} from Step 1`}
            >
              Restart
            </button>
            <button
              type="button"
              className="nml-btn nml-btn--ghost nml-btn--sm"
              onClick={toggleMinimized}
              aria-label="Minimize guide"
            >
              −
            </button>
            <button
              type="button"
              className="nml-btn nml-btn--ghost nml-btn--sm"
              onClick={() => void closeTutorial()}
              aria-label="Exit demo and restore workspace"
              title="Exit demo and restore regular workspace"
            >
              ×
            </button>
          </div>
        </div>

        <progress
          className="nml-progress tutorial-progress"
          value={completedCount}
          max={steps.length}
          aria-label={`${meta.label} completion`}
        />

        {/* Optional jump-to-step index */}
        {showIndex && (
          <div className="tutorial-index nml-scroll" role="region" aria-label="All tutorial steps">
            {steps.map((s, idx) => {
              const done = s.isComplete(ctx);
              const active = idx === stepIndex;
              return (
                <button
                  key={s.id}
                  type="button"
                  className="tutorial-index__item"
                  data-active={active || undefined}
                  data-done={done || undefined}
                  onClick={() => {
                    goToStep(idx);
                    setShowIndex(false);
                  }}
                >
                  <span className="tutorial-index__mark" aria-hidden="true">
                    {done ? '✓' : String(idx + 1).padStart(2, '0')}
                  </span>
                  <span className="tutorial-index__label">{s.title}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Main 2-column step body */}
        <div className="tutorial-card__body">
          <div className="tutorial-card__main">
            <div className="tutorial-card__heading">
              <h3>{step.title}</h3>
              <span className="tutorial-feature">{step.featureLabel}</span>
            </div>
            <p className="tutorial-instruction">{step.instruction}</p>
            <p className="tutorial-why">
              <strong>Workflow note:</strong> {step.whyItMatters}
            </p>
          </div>

          <div className="tutorial-card__side">
            <ul className="tutorial-checks" aria-label="Step checklist">
              {subChecks.map((c) => (
                <li key={c.id} className="tutorial-check" data-done={c.done || undefined}>
                  <span className="tutorial-check__icon" aria-hidden="true">
                    {c.done ? '✓' : '○'}
                  </span>
                  <span>{c.label}</span>
                </li>
              ))}
            </ul>
            {step.specs.length > 0 && (
              <dl className="tutorial-specs">
                {step.specs.map((sp) => (
                  <div key={sp.label} className="tutorial-specs__row">
                    <dt>{sp.label}</dt>
                    <dd>{sp.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </div>

        {/* Track-specific status strip */}
        {track === 'build' ? (
          <div className="tutorial-gpio" aria-label="Pi0 GPIO 20 to 27 servo assignment">
            {GPIO_ROLES.map(({ pin, shortRole, joint }) => {
              const assignedJoint = progress.assignedGpios.get(pin);
              const assigned = Boolean(assignedJoint);
              return (
                <div
                  key={pin}
                  className="tutorial-gpio__cell"
                  data-assigned={assigned || undefined}
                  title={
                    assigned
                      ? `GPIO ${pin}: ${assignedJoint} (assigned)`
                      : `GPIO ${pin}: ${joint} (unassigned)`
                  }
                >
                  <span className="tutorial-gpio__pin">
                    <span aria-hidden="true">{assigned ? '✓' : '○'}</span> {pin}
                  </span>
                  <span className="tutorial-gpio__role">{shortRole}</span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="tutorial-pipeline" aria-label={`${meta.label} workflow stages`}>
            {steps.map((s, idx) => {
              const done = s.isComplete(ctx);
              const current = idx === stepIndex;
              return (
                <button
                  key={s.id}
                  type="button"
                  className="tutorial-pipeline__cell"
                  data-done={done || undefined}
                  data-active={current || undefined}
                  onClick={() => goToStep(idx)}
                  title={`${idx + 1}. ${s.title}`}
                >
                  <span className="tutorial-pipeline__num">
                    <span aria-hidden="true">{done ? '✓' : String(idx + 1).padStart(2, '0')}</span>
                  </span>
                  <span className="tutorial-pipeline__phase">{s.phase}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Footer transport & step actions */}
        <div className="tutorial-card__footer">
          <div className="tutorial-card__nav">
            <button
              type="button"
              className="nml-btn nml-btn--gray nml-btn--sm"
              disabled={stepIndex === 0}
              onClick={prevStep}
            >
              ← Back
            </button>
            <button
              type="button"
              className={`nml-btn nml-btn--sm ${autoPlaying ? 'nml-btn--danger' : 'nml-btn--gray'}`}
              onClick={autoPlaying ? stopAutoPlay : startAutoPlay}
              disabled={busy && !autoPlaying}
            >
              {autoPlaying ? 'Pause Auto-Play' : isLastStep && stepDone ? 'Replay Auto-Demo' : 'Auto-Play All'}
            </button>
            {!autoPlaying && stepIndex > 0 && !(isLastStep && stepDone) && (
              <button
                type="button"
                className="nml-btn nml-btn--ghost nml-btn--sm"
                onClick={replayAutoDemo}
                title={`Reset and replay ${meta.label} from Step 1`}
              >
                Replay from Scratch
              </button>
            )}
          </div>

          <div className="tutorial-card__act">
            {stepDone && (
              <span className="tutorial-done-status" role="status">
                ✓ Step Ready
              </span>
            )}
            <button
              type="button"
              className={`nml-btn nml-btn--sm ${stepDone && !isLastStep ? 'nml-btn--gray' : ''}`}
              disabled={busy}
              onClick={() => void runCurrentStep()}
            >
              {busy ? 'Running…' : step.runButtonLabel}
            </button>
            {!isLastStep ? (
              <button
                type="button"
                className={`nml-btn nml-btn--sm ${stepDone ? '' : 'nml-btn--gray'}`}
                onClick={nextStep}
              >
                Next →
              </button>
            ) : (
              stepDone && (
                <button
                  type="button"
                  className="nml-btn nml-btn--sm"
                  onClick={() => void closeTutorial()}
                >
                  Exit Demo
                </button>
              )
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
