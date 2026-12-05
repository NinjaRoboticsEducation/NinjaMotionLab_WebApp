import { useId, useState, type FormEvent } from 'react';
import { useTutorialGuidance } from '../../hooks/useActiveTutorialTarget';
import { isExecuting, useBleStore } from '../../store/bleStore';
import { useLabStore } from '../../store/labStore';
import { useTutorialStore } from '../../store/tutorialStore';
import { useUiStore } from '../../store/uiStore';
import { CancelIcon, PauseIcon, PlayIcon, ResetIcon, StepIcon } from '../ui/icons';
import { LogBox, Section } from '../ui/primitives';

export function RightPanel() {
  const simMode = useLabStore((s) => s.simMode);
  const setSimMode = useLabStore((s) => s.setSimMode);
  const snapshot = useLabStore((s) => s.snapshot);
  const control = useLabStore((s) => s.control);
  const simLog = useLabStore((s) => s.simLog);
  const movementId = useLabStore((s) => s.movementId);
  const logSim = useLabStore((s) => s.log);

  const bleStatus = useBleStore((s) => s.status);
  const devices = useBleStore((s) => s.devices);
  const deviceId = useBleStore((s) => s.deviceId);
  const setDeviceId = useBleStore((s) => s.setDeviceId);
  const scanning = useBleStore((s) => s.scanning);
  const busy = useBleStore((s) => s.busy);
  const mirror = useBleStore((s) => s.mirror);
  const setMirror = useBleStore((s) => s.setMirror);
  const scan = useBleStore((s) => s.scan);
  const connect = useBleStore((s) => s.connect);
  const disconnect = useBleStore((s) => s.disconnect);
  const stop = useBleStore((s) => s.stop);
  const bleLog = useBleStore((s) => s.log);
  const chat = useBleStore((s) => s.chat);
  const sendChat = useBleStore((s) => s.sendChat);
  const staged = useBleStore((s) => s.staged);
  const approveStaged = useBleStore((s) => s.approveStaged);
  const rejectStaged = useBleStore((s) => s.rejectStaged);

  const openModal = useUiStore((s) => s.openModal);
  const setLeftPanel = useUiStore((s) => s.setLeftPanel);
  const toast = useUiStore((s) => s.toast);

  const tutorialVisible = useTutorialStore((s) => s.visible);
  const tutorialTrack = useTutorialStore((s) => s.track);
  const markMvPreviewPlayed = useTutorialStore((s) => s.markMvPreviewPlayed);
  const markMvPhysicsPlayed = useTutorialStore((s) => s.markMvPhysicsPlayed);
  const markPtReviewed = useTutorialStore((s) => s.markPtReviewed);
  const markPtStopDone = useTutorialStore((s) => s.markPtStopDone);
  const markPtChatSent = useTutorialStore((s) => s.markPtChatSent);
  const markPtDisconnected = useTutorialStore((s) => s.markPtDisconnected);
  const { activeTarget } = useTutorialGuidance();
  const demoBleMode = tutorialVisible && tutorialTrack === 'physical_test';

  const [chatText, setChatText] = useState('');
  const devSelId = useId();

  const modeLabel = simMode === 'pose_preview' ? 'Pose preview' : 'Physics run';
  const stateLabel = snapshot?.state ? snapshot.state.replace(/_/g, ' ') : 'Ready to run';
  const simTime = snapshot ? `${snapshot.sim_time_s.toFixed(3)} s` : '0.000 s';
  const wallTime = snapshot && snapshot.wall_time_s > 0 ? `${snapshot.wall_time_s.toFixed(3)} s` : '—';
  const progress = snapshot ? Math.max(0, Math.min(1, snapshot.progress)) : 0;

  const connected = !!bleStatus?.connected;
  const isMock = bleStatus?.mode === 'mock' || deviceId === 'mock-pi0';
  const pinCheck = bleStatus?.pin_check;
  const pinIncompatible = connected && pinCheck && !pinCheck.compatible;
  const executing = isExecuting(bleStatus);
  const linkLost =
    bleStatus?.execution_status === 'unknown_link_lost' ||
    (!!bleStatus && /lost|unknown/i.test(bleStatus.execution_status ?? ''));
  const pendingStaged = staged.filter((it) => it.status === 'awaiting_human_confirmation');

  const reviewPassingRun = () => {
    setLeftPanel('movements');
    markPtReviewed();
    const ev = snapshot?.evidence;
    const passed = ev?.simulation_passed === true && !snapshot?.fell_over;
    const failed =
      !passed &&
      (ev?.simulation_tested === true ||
        snapshot?.fell_over === true ||
        (snapshot?.failure_reasons?.length ?? 0) > 0);
    if (passed) {
      toast('Showing passing simulation diagnostics.', 'success');
    } else if (failed) {
      const reasons =
        snapshot?.failure_reasons && snapshot.failure_reasons.length > 0
          ? snapshot.failure_reasons.join('; ')
          : snapshot?.fell_over
            ? 'Robot fell over during simulation'
            : 'Simulation did not pass stability checks';
      logSim(`Simulation failed — ${reasons}`);
      toast(`Simulation failed: ${reasons}. Fix and re-run Physics simulation.`, 'error');
    } else {
      setSimMode('physics_run');
      logSim('Switched to Physics run — press Play to record a passing simulation run.');
      toast('Run a Physics simulation first to record passing evidence.', 'info');
    }
  };

  const onPlaySim = async () => {
    await control('play');
    if (simMode === 'pose_preview') markMvPreviewPlayed();
    else markMvPhysicsPlayed();
  };

  const submitChat = (e: FormEvent) => {
    e.preventDefault();
    const text = chatText.trim();
    if (!text) return;
    setChatText('');
    markPtChatSent();
    void sendChat(text);
  };

  return (
    <div className="panel">
      <Section title="Simulate">
        <div className="nml-segmented" role="group" aria-label="Simulation mode">
          <button
            type="button"
            className={activeTarget === 'sim-mode-pose' ? 'is-tutorial-target' : undefined}
            aria-pressed={simMode === 'pose_preview'}
            onClick={() => setSimMode('pose_preview')}
          >
            Pose preview
          </button>
          <button
            type="button"
            className={activeTarget === 'sim-mode-physics' ? 'is-tutorial-target' : undefined}
            aria-pressed={simMode === 'physics_run'}
            onClick={() => setSimMode('physics_run')}
          >
            Physics run
          </button>
        </div>

        <p className="panel__meta" role="status" aria-live="polite">
          {modeLabel} · {stateLabel}
        </p>

        <progress className="nml-progress" value={progress} max={1} aria-label="Simulation progress" />

        <div className="transport" role="toolbar" aria-label="Simulation transport">
          <button
            type="button"
            className={`nml-icon-btn${activeTarget === 'sim-play' ? ' is-tutorial-target' : ''}`}
            onClick={() => void onPlaySim()}
            aria-label="Play"
            title="Play (Space)"
          >
            <PlayIcon />
          </button>
          <button
            type="button"
            className="nml-icon-btn"
            onClick={() => void control('step')}
            aria-label="Step"
            title="Step forward"
          >
            <StepIcon />
          </button>
          <button
            type="button"
            className="nml-icon-btn"
            onClick={() => void control('pause')}
            aria-label="Pause"
            title="Pause (Space)"
          >
            <PauseIcon />
          </button>
          <button
            type="button"
            className="nml-icon-btn"
            onClick={() => void control('cancel')}
            aria-label="Cancel"
            title="Cancel run"
          >
            <CancelIcon />
          </button>
          <button
            type="button"
            className="nml-icon-btn"
            onClick={() => void control('reset')}
            aria-label="Reset"
            title="Reset to initial pose"
          >
            <ResetIcon />
          </button>
        </div>

        <LogBox
          label="Simulation status log"
          className="panel__log"
          lines={[`${modeLabel} · ${stateLabel}`, `Simulated  ${simTime}   Wall  ${wallTime}`, ...simLog.slice(-12)]}
        />
      </Section>

      <Section title="Physical Test">
        <p className="panel__meta">
          {connected
            ? bleStatus?.device_name ?? (isMock ? 'Mock device · Offline rehearsal' : 'Connected Pi0')
            : 'Mock device · Offline rehearsal'}
        </p>

        <div className="panel__row">
          <select
            id={devSelId}
            aria-label="Bluetooth or rehearsal device"
            className={`nml-select${activeTarget === 'pt-device' ? ' is-tutorial-target' : ''}`}
            style={{ flex: 1 }}
            value={deviceId}
            onChange={(e) => setDeviceId(e.target.value)}
            disabled={connected}
          >
            {devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={`nml-btn nml-btn--gray nml-btn--sm${activeTarget === 'pt-scan' ? ' is-tutorial-target' : ''}`}
            onClick={() => void scan(demoBleMode)}
            disabled={scanning}
          >
            {scanning ? 'Scanning…' : 'Scan BLE'}
          </button>
        </div>

        {!connected && (
          <button
            type="button"
            className={`nml-btn nml-btn--block${activeTarget === 'pt-connect' ? ' is-tutorial-target' : ''}`}
            onClick={() => void connect()}
            disabled={busy}
          >
            {busy ? 'Connecting…' : 'Connect'}
          </button>
        )}

        {connected && pinCheck && (
          <div className="panel__row">
            <span className="nml-badge" data-tone={pinCheck.compatible ? 'ok' : 'bad'}>
              {pinCheck.compatible
                ? '✓ GPIO pins compatible'
                : `✗ Pin conflict${pinCheck.collisions.length ? ` (${pinCheck.collisions.join(', ')})` : ''}${pinCheck.missing_pins.length ? ` · missing ${pinCheck.missing_pins.join(', ')}` : ''}`}
            </span>
          </div>
        )}

        {linkLost && (
          <div className="nml-modal__error" role="alert">
            <strong>Unknown — Link Lost:</strong> Power off robot manually before reconnecting. Auto-resume is disabled.
          </div>
        )}

        {pendingStaged.map((item) => (
          <div key={item.id} className="staged-card" role="region" aria-label="Staged MCP request">
            <div className="staged-card__title">
              {item.kind === 'save_action' ? 'MCP Staged Save Action' : 'MCP Staged Physical Test'}
            </div>
            <div>
              Profile <strong>{item.profile_id}</strong> · Movement <strong>{item.movement_id}</strong>
              {item.action_name ? (
                <>
                  {' '}
                  · Action <strong>{item.action_name}</strong>
                </>
              ) : null}
            </div>
            <div className="panel__row">
              <button
                type="button"
                className="nml-btn nml-btn--sm"
                style={{ flex: 1 }}
                disabled={busy || linkLost}
                onClick={() => void approveStaged(item.id)}
              >
                Approve
              </button>
              <button
                type="button"
                className="nml-btn nml-btn--gray nml-btn--sm"
                style={{ flex: 1 }}
                disabled={busy}
                onClick={() => void rejectStaged(item.id)}
              >
                Reject
              </button>
            </div>
          </div>
        ))}

        <button
          type="button"
          className={`nml-btn nml-btn--block${activeTarget === 'pt-review-run' ? ' is-tutorial-target' : ''}`}
          onClick={reviewPassingRun}
        >
          Review Passing Run
        </button>

        <button
          type="button"
          className={`nml-btn nml-btn--block${connected && !pinIncompatible ? '' : ' nml-btn--gray'}${activeTarget === 'pt-run-robot' ? ' is-tutorial-target' : ''}`}
          disabled={!connected || !!pinIncompatible || !movementId || busy || linkLost}
          onClick={() => openModal({ type: 'confirmRun' })}
        >
          {isMock ? 'Run mock test' : 'Run on Robot'}
        </button>

        <button
          type="button"
          className={`nml-btn nml-btn--block ${executing || connected ? 'nml-btn--danger' : 'nml-btn--gray'}${activeTarget === 'pt-stop' ? ' is-tutorial-target' : ''}`}
          onClick={() => {
            markPtStopDone();
            void stop();
          }}
          title="Immediate Stop (Esc)"
        >
          Stop
        </button>

        <label className={`nml-switch${activeTarget === 'pt-mirror' ? ' is-tutorial-target' : ''}`}>
          <input
            type="checkbox"
            checked={mirror}
            disabled={!connected || !!pinIncompatible || linkLost}
            onChange={(e) => setMirror(e.target.checked)}
          />
          <span>Live Pose Mirror</span>
        </label>

        <div className="panel__row">
          <button
            type="button"
            className={`nml-btn nml-btn--gray nml-btn--sm${activeTarget === 'pt-save-action' ? ' is-tutorial-target' : ''}`}
            style={{ flex: 1 }}
            disabled={!connected || !movementId || busy}
            onClick={() => openModal({ type: 'saveAction' })}
          >
            Save to NinjaAgent
          </button>
          <button
            type="button"
            className={`nml-btn nml-btn--sm${activeTarget === 'pt-disconnect' ? ' is-tutorial-target' : ''}`}
            style={{ flex: 1 }}
            disabled={!connected || busy}
            onClick={() => {
              markPtDisconnected();
              void disconnect();
            }}
          >
            Disconnect
          </button>
        </div>

        <details className={`chat${activeTarget === 'pt-chat' ? ' is-tutorial-target' : ''}`} open={activeTarget === 'pt-chat' || undefined}>
          <summary>NinjaAgent Chat</summary>
          <div className="nml-sunken nml-scroll chat__log" role="log" aria-label="NinjaAgent chat transcript">
            {chat.length === 0 ? (
              <p className="nml-modal__hint">Send a prompt to NinjaAgent over BLE.</p>
            ) : (
              chat.map((c, i) => (
                <p key={i} className="chat__line" data-from={c.from}>
                  {c.from === 'you' ? `You: ${c.text}` : c.from === 'agent' ? `Agent: ${c.text}` : c.text}
                </p>
              ))
            )}
          </div>
          <form className="chat__form" onSubmit={submitChat}>
            <input
              className="nml-input"
              style={{ minHeight: 30 }}
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              placeholder="Ask NinjaAgent…"
              aria-label="Message for NinjaAgent"
              disabled={!connected}
            />
            <button type="submit" className="nml-btn nml-btn--sm" disabled={!connected || !chatText.trim()}>
              Send
            </button>
          </form>
        </details>

        <LogBox label="Physical test log" className="panel__log--tall" lines={bleLog} />
      </Section>
    </div>
  );
}
