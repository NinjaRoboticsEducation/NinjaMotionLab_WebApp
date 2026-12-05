import {
  DEMO_MOVEMENT_ID,
  DEMO_MOVEMENT_LABEL,
  DEMO_PROFILE_ID,
  DEMO_SPIDER_DEVICE_ID,
  DEMO_SPIDER_DEVICE_NAME,
  DEMO_WAVE_STEPS,
  SPIDER_ROBOT_NAME,
  SPIDER_TUTORIAL_STEPS,
  type TutorialEvalContext,
  type TutorialStepDef,
  type TutorialTrack,
} from './spiderTutorial';

export interface TutorialTrackMeta {
  id: TutorialTrack;
  label: string;
  kicker: string;
  shortDesc: string;
  completeToast: string;
}

export const TUTORIAL_TRACK_META: Record<TutorialTrack, TutorialTrackMeta> = {
  build: {
    id: 'build',
    label: 'Build Demo',
    kicker: 'BUILD DEMO',
    shortDesc: 'Construct the 8-servo Pi0 Spider Custom from scratch',
    completeToast: 'Build Demo complete! Your isolated Pi0 Spider Custom is ready for Movements or Physical Test.',
  },
  movements: {
    id: 'movements',
    label: 'Movements Demo',
    kicker: 'MOVEMENTS DEMO',
    shortDesc: 'Author, simulate, inspect, and export a 4-step servo movement',
    completeToast: 'Movements Demo complete! Try Physical Test Demo next to sync with Ninja Spider.',
  },
  physical_test: {
    id: 'physical_test',
    label: 'Physical Test Demo',
    kicker: 'PHYSICAL TEST DEMO',
    shortDesc: 'Scan, connect, mirror, and run lockstep tests with simulated Ninja Spider',
    completeToast: 'Physical Test Demo complete! Close or exit the demo to restore your regular workspace.',
  },
};

function hasWaveMovement(ctx: TutorialEvalContext): boolean {
  return ctx.movements.some((m) => m.id === DEMO_MOVEMENT_ID);
}

function hasAnyNonZeroPreview(ctx: TutorialEvalContext): boolean {
  return Object.values(ctx.previewTargets).some((v) => Math.abs(v) > 0);
}

/* ========================================================================== */
/* MOVEMENTS DEMO (8 steps)                                                   */
/* ========================================================================== */

export const MOVEMENTS_TUTORIAL_STEPS: TutorialStepDef[] = [
  {
    id: 'mv_profile_overview',
    phase: 'Profile',
    title: 'Inspect the Pi0 Spider Custom Profile',
    featureLabel: 'Movements Drawer + Profile & Evidence Badges',
    instruction:
      'Open the Movements drawer on the left and confirm the isolated "Pi0 Spider Custom" robot profile is loaded with all 8 MG90S joints (GPIO 20–27) and four-tier Evidence badges.',
    whyItMatters:
      'Demo profiles stay strictly isolated from your regular Robot Profiles. Evidence badges track each movement from Contract → Sim → Physical → Deployed.',
    runButtonLabel: 'Open Movements Profile',
    specs: [
      { label: 'Demo Model', value: SPIDER_ROBOT_NAME },
      { label: 'Actuators', value: '8 × MG90S 180° (GPIO 20–27)' },
      { label: 'Isolation', value: 'Demo sandbox only' },
    ],
    getSubChecks: (ctx) => [
      { id: 'mv-drawer', label: 'Movements drawer open', done: ctx.leftPanel === 'movements' },
      {
        id: 'mv-profile-loaded',
        label: 'Pi0 Spider Custom loaded in demo environment',
        done: ctx.profileId === DEMO_PROFILE_ID,
      },
    ],
    isComplete: (ctx) => ctx.leftPanel === 'movements' && ctx.profileId === DEMO_PROFILE_ID,
    getActiveTarget: (ctx) => (ctx.leftPanel === 'movements' ? 'mv-profile' : 'movements-tab'),
    getGuidance: () => ({}),
    run(actions) {
      actions.openMovements();
      actions.setDiagTab('result');
      actions.toast(`Loaded isolated demo model "${SPIDER_ROBOT_NAME}" in Movements.`, 'info');
    },
  },

  {
    id: 'mv_pose_sliders',
    phase: 'Pose Preview',
    title: 'Pose the Spider with Live Joint Sliders',
    featureLabel: 'Diagnostics → Pose Sliders (mj_forward)',
    instruction:
      'Switch Diagnostics to the "Pose" tab and drag the sliders for left_front_foot (G24 → +45°) and left_front_leg (G25 → +35°) to see immediate 3D kinematics before creating keyframes.',
    whyItMatters:
      'Pose sliders evaluate pure forward kinematics without stepping physics, letting you discover clean target angles for every servo before typing them into a movement table.',
    runButtonLabel: 'Demo Wave Pose Sliders',
    specs: [
      { label: 'FL Foot (G24)', value: '+45° (lift front-left foot)' },
      { label: 'FL Hip (G25)', value: '+35° (sweep outward)' },
      { label: 'Engine Mode', value: 'mj_forward instant preview' },
    ],
    getSubChecks: (ctx) => [
      { id: 'pose-tab', label: 'Diagnostics switched to Pose tab', done: ctx.diagTab === 'pose' },
      {
        id: 'pose-moved',
        label: 'Adjusted at least one servo slider in 3D',
        done: ctx.mvPoseTested || hasAnyNonZeroPreview(ctx),
      },
    ],
    isComplete: (ctx) => ctx.diagTab === 'pose' && (ctx.mvPoseTested || hasAnyNonZeroPreview(ctx)),
    getActiveTarget: (ctx) => (ctx.leftPanel !== 'movements' ? 'movements-tab' : 'mv-diag-pose'),
    getGuidance: () => ({}),
    async run(actions) {
      actions.openMovements();
      actions.setDiagTab('pose');
      await actions.previewPose({
        '20': 0,
        '21': -8,
        '22': -8,
        '23': 0,
        '24': 45,
        '25': 35,
        '26': -8,
        '27': 0,
      });
      actions.markMvPoseTested();
      actions.toast('Previewed Front-Left lift (+45°) & wave (+35°) via Pose sliders.', 'success');
    },
  },

  {
    id: 'mv_open_keyframes',
    phase: 'Authoring',
    title: 'Open the Movement Keyframe Editor',
    featureLabel: 'Edit Keyframes → KeyframeModal',
    instruction:
      'Click "Edit Keyframes" in the Movements panel to open the Movement Keyframe Editor. Notice the Movement ID, Speed selector (S / M / F), 8-servo angle columns, and live Pose Scrub bar.',
    whyItMatters:
      'Every Pi0 movement is an ordered table of target servo degrees with per-step speed profiles and automatic total duration estimation.',
    runButtonLabel: 'Open Keyframe Editor',
    specs: [
      { label: 'Editor Control', value: 'Edit Keyframes button' },
      { label: 'Angle Limits', value: '−90° … +90° per MG90S 180°' },
      { label: 'Speed Tiers', value: 'S (Slow) · M (Medium) · F (Fast)' },
    ],
    getSubChecks: (ctx) => [
      {
        id: 'kf-open',
        label: 'Movement Keyframe Editor opened',
        done: ctx.modalType === 'keyframes' || hasWaveMovement(ctx),
      },
    ],
    isComplete: (ctx) => ctx.modalType === 'keyframes' || hasWaveMovement(ctx),
    getActiveTarget: (ctx) => (ctx.leftPanel !== 'movements' ? 'movements-tab' : 'mv-edit-keyframes'),
    getGuidance: () => ({
      keyframe: {
        id: DEMO_MOVEMENT_ID,
        label: DEMO_MOVEMENT_LABEL,
        steps: DEMO_WAVE_STEPS,
      },
    }),
    run(actions) {
      actions.openMovements();
      actions.openKeyframesModal();
      actions.toast('Opened Movement Keyframe Editor — ready to author 4-step wave!', 'info');
    },
  },

  {
    id: 'mv_author_save',
    phase: 'Authoring',
    title: 'Author & Save “Spider Wave Greeting” (4 Steps)',
    featureLabel: 'Multi-Step Sequence + Pose Scrub + Save',
    instruction:
      'Inside the Keyframe Editor, click "Fill 4-Step Wave" (or enter 4 rows lifting G24 +45° while sweeping G25 +15° → −30° → +35° → 0°), scrub steps to preview, then click "Save Movement".',
    whyItMatters:
      'Planting the other three feet (−8° on G21, G22, G26) while lifting the front-left foot keeps the spider balanced during both kinematic preview and full physics runs.',
    runButtonLabel: 'Save 4-Step Wave Movement',
    specs: [
      { label: 'Movement ID', value: DEMO_MOVEMENT_ID },
      { label: 'Label', value: DEMO_MOVEMENT_LABEL },
      { label: 'Keyframes', value: '4 steps (M → F → F → M)' },
    ],
    getSubChecks: (ctx) => [
      {
        id: 'wave-saved',
        label: `Saved "${DEMO_MOVEMENT_ID}" on Pi0 Spider Custom`,
        done: hasWaveMovement(ctx),
      },
      {
        id: 'wave-selected',
        label: 'Selected "Spider Wave Greeting" in Movements list',
        done: ctx.movementId === DEMO_MOVEMENT_ID,
      },
    ],
    isComplete: (ctx) => hasWaveMovement(ctx) && ctx.movementId === DEMO_MOVEMENT_ID,
    getActiveTarget: (ctx) => {
      if (!hasWaveMovement(ctx)) return 'mv-edit-keyframes';
      return 'mv-movement-select';
    },
    getGuidance: () => ({
      keyframe: {
        id: DEMO_MOVEMENT_ID,
        label: DEMO_MOVEMENT_LABEL,
        steps: DEMO_WAVE_STEPS,
      },
    }),
    async run(actions) {
      actions.openMovements();
      const ok = await actions.saveDemoWaveMovement();
      if (ok) {
        actions.closeModal();
        actions.toast(`Saved "${DEMO_MOVEMENT_LABEL}" (4 steps) in demo workspace.`, 'success');
      }
    },
  },

  {
    id: 'mv_pose_preview',
    phase: 'Simulate',
    title: 'Play Kinematic Pose Preview',
    featureLabel: 'Simulate → Pose preview + Transport Play',
    instruction:
      'Open the right drawer, pick "Pose preview" under Simulate, and click Play (or Space) to verify joint timing and limb clearances smoothly across all 4 keyframes.',
    whyItMatters:
      'Pose preview runs pure kinematic interpolation so you can quickly verify sequence order and speed before testing gravity and floor contact.',
    runButtonLabel: 'Play Pose Preview',
    specs: [
      { label: 'Simulate Mode', value: 'Pose preview' },
      { label: 'Movement', value: DEMO_MOVEMENT_LABEL },
      { label: 'Shortcut', value: 'Space = Play / Pause' },
    ],
    getSubChecks: (ctx) => [
      { id: 'sim-open', label: 'Right Simulate panel open', done: ctx.rightOpen },
      { id: 'sim-pose-mode', label: 'Pose preview mode selected', done: ctx.simMode === 'pose_preview' || ctx.mvPreviewPlayed },
      { id: 'sim-pose-played', label: 'Played kinematic Pose preview', done: ctx.mvPreviewPlayed },
    ],
    isComplete: (ctx) => ctx.mvPreviewPlayed,
    getActiveTarget: (ctx) => {
      if (!ctx.rightOpen) return 'right-tab';
      if (ctx.simMode !== 'pose_preview') return 'sim-mode-pose';
      return 'sim-play';
    },
    getGuidance: () => ({}),
    async run(actions) {
      actions.openRight();
      await actions.runSimMode('pose_preview');
      actions.markMvPreviewPlayed();
      actions.toast('Pose preview completed — all 4 wave steps interpolated cleanly.', 'success');
    },
  },

  {
    id: 'mv_physics_run',
    phase: 'Simulate',
    title: 'Run Full Physics Simulation',
    featureLabel: 'Simulate → Physics run + Evidence Promotion',
    instruction:
      'Switch Simulate to "Physics run" and press Play. MotionLab evaluates gravity, floor contact, tilt stability, and joint tracking RMSE — promoting the evidence badge to "Sim: passed".',
    whyItMatters:
      'Physical testing requires verified physics stability first. A passing Physics run binds the assembly + movement SHA-256 hashes into verifiable simulation evidence.',
    runButtonLabel: 'Run Physics Simulation',
    specs: [
      { label: 'Simulate Mode', value: 'Physics run' },
      { label: 'Stability Check', value: 'Upright · Low Tilt · Tracking RMSE' },
      { label: 'Evidence Goal', value: 'Sim: passed' },
    ],
    getSubChecks: (ctx) => [
      { id: 'phys-mode', label: 'Physics run mode selected', done: ctx.simMode === 'physics_run' || ctx.mvPhysicsPlayed },
      {
        id: 'phys-passed',
        label: 'Physics simulation completed with Sim: passed',
        done: ctx.mvPhysicsPlayed || ctx.snapshot?.evidence?.simulation_passed === true,
      },
    ],
    isComplete: (ctx) => ctx.mvPhysicsPlayed || ctx.snapshot?.evidence?.simulation_passed === true,
    getActiveTarget: (ctx) => {
      if (!ctx.rightOpen) return 'right-tab';
      if (ctx.simMode !== 'physics_run') return 'sim-mode-physics';
      return 'sim-play';
    },
    getGuidance: () => ({}),
    async run(actions) {
      actions.openRight();
      const ok = await actions.runSimMode('physics_run');
      if (ok) {
        actions.markMvPhysicsPlayed();
        actions.toast('Physics run passed! Evidence upgraded to Sim: passed.', 'success');
      }
    },
  },

  {
    id: 'mv_inspect_result',
    phase: 'Diagnostics',
    title: 'Inspect Diagnostics Result & Joint Telemetry',
    featureLabel: 'Movements → Diagnostics Result Tab',
    instruction:
      'Switch Diagnostics in the Movements drawer back to "Result" to review Base XYZ, Rotation WXYZ, Tilt, Upright badge, RMSE, and the per-joint Target vs Observed table.',
    whyItMatters:
      'Comparing Target vs Observed radians per joint reveals actuator saturation or mechanical lag before you ever send a movement to real hardware.',
    runButtonLabel: 'Inspect Result Telemetry',
    specs: [
      { label: 'Base Telemetry', value: 'Position (m) · Quat WXYZ · Tilt (rad)' },
      { label: 'Stability', value: 'Upright badge + RMSE metric' },
      { label: 'Joint Table', value: 'All 8 servos (Target vs Observed)' },
    ],
    getSubChecks: (ctx) => [
      { id: 'diag-result', label: 'Diagnostics switched to Result tab', done: ctx.diagTab === 'result' },
      {
        id: 'diag-evidence',
        label: 'Passing simulation telemetry visible',
        done: ctx.leftPanel === 'movements' && (ctx.mvPhysicsPlayed || ctx.snapshot?.evidence?.simulation_passed === true),
      },
    ],
    isComplete: (ctx) =>
      ctx.leftPanel === 'movements' &&
      ctx.diagTab === 'result' &&
      (ctx.mvPhysicsPlayed || ctx.snapshot?.evidence?.simulation_passed === true),
    getActiveTarget: (ctx) => (ctx.leftPanel !== 'movements' ? 'movements-tab' : 'mv-diag-result'),
    getGuidance: () => ({}),
    async run(actions) {
      actions.openMovements();
      actions.setDiagTab('result');
      actions.markMvPhysicsPlayed();
      actions.toast('Inspecting simulation Result telemetry (Base pose, Upright, Joint RMSE).', 'info');
    },
  },

  {
    id: 'mv_export_pi0',
    phase: 'Export',
    title: 'Preview & Export Pi0 Deployment Files',
    featureLabel: 'Export Pi0 → .pi0.json + .pi0.py',
    instruction:
      'Click "Export Pi0" in the Movements drawer to inspect the generated Raspberry Pi Zero JSON payload and standalone Python runner script for your custom movement.',
    whyItMatters:
      'Export Pi0 produces ready-to-run artifacts mapped directly to your assembly’s GPIO 20–27 calibration without modifying your regular Robot Profiles.',
    runButtonLabel: 'Open Export Pi0 Preview',
    specs: [
      { label: 'JSON Export', value: `${DEMO_MOVEMENT_ID}.pi0.json` },
      { label: 'Python Script', value: `${DEMO_MOVEMENT_ID}.pi0.py` },
      { label: 'Target Board', value: 'Raspberry Pi Zero (pigpio)' },
    ],
    getSubChecks: (ctx) => [
      {
        id: 'export-opened',
        label: 'Opened Export Pi0 preview dialog',
        done: ctx.mvExportOpened || ctx.modalType === 'exportPi0',
      },
    ],
    isComplete: (ctx) => ctx.mvExportOpened || ctx.modalType === 'exportPi0',
    getActiveTarget: (ctx) => (ctx.leftPanel !== 'movements' ? 'movements-tab' : 'mv-export-pi0'),
    getGuidance: () => ({}),
    run(actions) {
      actions.openMovements();
      actions.openExportModal();
      actions.markMvExportOpened();
      actions.toast('Export Pi0 opened — inspect or download .pi0.json and .pi0.py!', 'success');
    },
  },
];

/* ========================================================================== */
/* PHYSICAL TEST DEMO (8 steps — simulated physical "Ninja Spider" robot)     */
/* ========================================================================== */

export const PHYSICAL_TEST_TUTORIAL_STEPS: TutorialStepDef[] = [
  {
    id: 'pt_review_sim',
    phase: 'Safety Gate',
    title: 'Review Passing Physics Run Before Hardware',
    featureLabel: 'Physical Test → Review Passing Run',
    instruction:
      'Before connecting to physical servos, click "Review Passing Run" in the Physical Test drawer. If no physics pass is recorded yet, MotionLab switches to Physics run so you can verify stability first.',
    whyItMatters:
      'Hardware safety starts in simulation: verifying upright stability and joint tracking on the 3D twin catches unsafe angles before energizing real MG90S motors.',
    runButtonLabel: 'Verify Passing Run',
    specs: [
      { label: 'Demo Model', value: SPIDER_ROBOT_NAME },
      { label: 'Movement', value: DEMO_MOVEMENT_LABEL },
      { label: 'Prerequisite', value: 'Sim: passed (Upright)' },
    ],
    getSubChecks: (ctx) => [
      { id: 'pt-right-open', label: 'Physical Test drawer open', done: ctx.rightOpen },
      {
        id: 'pt-sim-pass',
        label: 'Passing Physics run verified',
        done: ctx.ptReviewed && ctx.snapshot?.evidence?.simulation_passed === true,
      },
    ],
    isComplete: (ctx) => ctx.ptReviewed && ctx.snapshot?.evidence?.simulation_passed === true,
    getActiveTarget: (ctx) => (!ctx.rightOpen ? 'right-tab' : 'pt-review-run'),
    getGuidance: () => ({}),
    async run(actions) {
      actions.openRight();
      await actions.reviewPassingRun();
    },
  },

  {
    id: 'pt_scan_ble',
    phase: 'Discovery',
    title: 'Scan BLE to Discover “Ninja Spider”',
    featureLabel: 'Physical Test → Scan BLE',
    instruction:
      'Click "Scan BLE" in the Physical Test panel. Inside this demo environment, a simulated physical "Ninja Spider" robot advertises over BLE (RSSI −38 dBm) so you can practice discovery without real hardware.',
    whyItMatters:
      'The simulated "Ninja Spider" only appears inside Physical Test Demo — regular BLE scans outside the demo stay untouched and only list real nearby robots or offline mock rehearsal.',
    runButtonLabel: 'Scan BLE for Ninja Spider',
    specs: [
      { label: 'Simulated Robot', value: DEMO_SPIDER_DEVICE_NAME },
      { label: 'BLE Address', value: 'B8:27:EB:4A:9C:12' },
      { label: 'Signal Strength', value: '−38 dBm (Demo BLE)' },
    ],
    getSubChecks: (ctx) => [
      {
        id: 'pt-discovered',
        label: `Discovered "${DEMO_SPIDER_DEVICE_NAME}" in BLE device list`,
        done: ctx.bleDevices.some((d) => d.id === DEMO_SPIDER_DEVICE_ID),
      },
    ],
    isComplete: (ctx) => ctx.bleDevices.some((d) => d.id === DEMO_SPIDER_DEVICE_ID),
    getActiveTarget: (ctx) => (!ctx.rightOpen ? 'right-tab' : 'pt-scan'),
    getGuidance: () => ({}),
    async run(actions) {
      actions.openRight();
      await actions.scanDemoBle();
    },
  },

  {
    id: 'pt_connect',
    phase: 'Connect',
    title: 'Connect to “Ninja Spider” & Verify GPIO Pins',
    featureLabel: 'Device Selector + Connect + GPIO Pin Check',
    instruction:
      'Select "Ninja Spider" in the Bluetooth device dropdown and click "Connect". Watch the header status update to "BLE: Ninja Spider" and verify the green "✓ GPIO pins compatible" badge.',
    whyItMatters:
      'On every BLE connection, MotionLab compares your assembly’s GPIO 20–27 pins against the robot’s hardware manifest and blocks motion if any pin collides with buzzer/display lines or is missing.',
    runButtonLabel: 'Connect to Ninja Spider',
    specs: [
      { label: 'Target Device', value: DEMO_SPIDER_DEVICE_NAME },
      { label: 'GPIO Check', value: '8 / 8 pins (20–27) verified' },
      { label: 'Header Status', value: 'BLE: Ninja Spider' },
    ],
    getSubChecks: (ctx) => [
      {
        id: 'pt-dev-selected',
        label: 'Selected "Ninja Spider" device',
        done:
          ctx.bleDeviceId === DEMO_SPIDER_DEVICE_ID ||
          ctx.bleStatus?.device_id === DEMO_SPIDER_DEVICE_ID,
      },
      {
        id: 'pt-connected',
        label: 'Connected with ✓ GPIO pins compatible',
        done:
          ctx.bleStatus?.connected === true &&
          ctx.bleStatus?.device_id === DEMO_SPIDER_DEVICE_ID &&
          ctx.bleStatus?.pin_check?.compatible !== false,
      },
    ],
    isComplete: (ctx) =>
      ctx.bleStatus?.connected === true && ctx.bleStatus?.device_id === DEMO_SPIDER_DEVICE_ID,
    getActiveTarget: (ctx) => {
      if (!ctx.rightOpen) return 'right-tab';
      if (ctx.bleDeviceId !== DEMO_SPIDER_DEVICE_ID) return 'pt-device';
      return 'pt-connect';
    },
    getGuidance: () => ({}),
    async run(actions) {
      actions.openRight();
      await actions.connectDemoSpider();
    },
  },

  {
    id: 'pt_live_mirror',
    phase: 'Live Sync',
    title: 'Stream Live Poses with Live Pose Mirror',
    featureLabel: 'Live Pose Mirror + Diagnostics Pose Sliders',
    instruction:
      'Toggle "Live Pose Mirror" ON in Physical Test, then move a slider in Movements → Diagnostics → Pose. Each slider update streams directly over BLE to "Ninja Spider" in real time.',
    whyItMatters:
      'Live Pose Mirror lets you fine-tune standing posture and verify physical servo directions one joint at a time before running a full multi-step sequence.',
    runButtonLabel: 'Enable Mirror & Stream Pose',
    specs: [
      { label: 'Mirror Toggle', value: 'Live Pose Mirror = ON' },
      { label: 'Test Pose', value: 'G24 +45° · G25 +35° (Wave)' },
      { label: 'Transport', value: 'BLE chunked pose packet' },
    ],
    getSubChecks: (ctx) => [
      { id: 'pt-mirror-on', label: 'Live Pose Mirror enabled', done: ctx.bleMirror },
      {
        id: 'pt-mirror-streamed',
        label: 'Streamed live pose update to Ninja Spider',
        done: ctx.ptMirrorSent,
      },
    ],
    isComplete: (ctx) => ctx.bleMirror && ctx.ptMirrorSent,
    getActiveTarget: (ctx) => {
      if (!ctx.rightOpen) return 'right-tab';
      if (!ctx.bleMirror) return 'pt-mirror';
      return ctx.leftPanel === 'movements' ? 'mv-diag-pose' : 'movements-tab';
    },
    getGuidance: () => ({}),
    async run(actions) {
      actions.openRight();
      await actions.mirrorDemoPose();
    },
  },

  {
    id: 'pt_run_robot',
    phase: 'Lockstep Run',
    title: 'Confirm & Run Movement on “Ninja Spider”',
    featureLabel: 'Run on Robot + Safety Confirmation Modal',
    instruction:
      'Click "Run on Robot" to open the mandatory human confirmation dialog, verify the robot is clear and resting in its initial pose, and execute "Spider Wave Greeting" in lockstep.',
    whyItMatters:
      'MotionLab enforces explicit human confirmation before driving physical actuators and runs the 3D digital twin in lockstep with the robot over BLE.',
    runButtonLabel: 'Run Lockstep on Ninja Spider',
    specs: [
      { label: 'Movement', value: DEMO_MOVEMENT_LABEL },
      { label: 'Safety Gate', value: 'Human confirmation required' },
      { label: 'Execution', value: '3D Twin + Ninja Spider lockstep' },
    ],
    getSubChecks: (ctx) => [
      {
        id: 'pt-run-complete',
        label: 'Executed lockstep physical run on Ninja Spider',
        done: ctx.ptRunDone,
      },
    ],
    isComplete: (ctx) => ctx.ptRunDone,
    getActiveTarget: (ctx) => (!ctx.rightOpen ? 'right-tab' : 'pt-run-robot'),
    getGuidance: () => ({}),
    async run(actions) {
      actions.openRight();
      await actions.runDemoOnRobot();
    },
  },

  {
    id: 'pt_estop',
    phase: 'Safety',
    title: 'Verify Hardware-First Emergency Stop (E-STOP)',
    featureLabel: 'Red Stop Button / Esc Shortcut',
    instruction:
      'Press the red "Stop" button in Physical Test (or press Esc) to practice Emergency Stop. MotionLab dispatches the BLE stop command to the hardware first before cancelling simulation playback.',
    whyItMatters:
      'Hardware-first E-STOP guarantees that servo PWM outputs halt immediately even if the local UI or 3D viewport is busy.',
    runButtonLabel: 'Trigger E-STOP Test',
    specs: [
      { label: 'Control', value: 'Red Stop button (or Esc key)' },
      { label: 'Dispatch Order', value: '1. BLE stop → 2. Sim cancel' },
    ],
    getSubChecks: (ctx) => [
      { id: 'pt-stopped', label: 'Verified hardware-first Stop command', done: ctx.ptStopDone },
    ],
    isComplete: (ctx) => ctx.ptStopDone,
    getActiveTarget: (ctx) => (!ctx.rightOpen ? 'right-tab' : 'pt-stop'),
    getGuidance: () => ({}),
    async run(actions) {
      actions.openRight();
      await actions.stopDemoRobot();
    },
  },

  {
    id: 'pt_save_and_chat',
    phase: 'NinjaAgent',
    title: 'Teach Action & Chat with NinjaAgent over BLE',
    featureLabel: 'Save to NinjaAgent + NinjaAgent Chat',
    instruction:
      'Click "Save to NinjaAgent" to deploy "Spider Wave Greeting" as a named robot action, then expand "NinjaAgent Chat" and send a prompt (such as "Wave hello!") over BLE.',
    whyItMatters:
      'Once taught over BLE, NinjaAgent remembers your custom movement by name so the spider can perform it autonomously via voice or chat commands.',
    runButtonLabel: 'Teach Action & Send Chat',
    specs: [
      { label: 'Action Name', value: 'spider_wave' },
      { label: 'Chat Prompt', value: '"Wave hello!"' },
      { label: 'Target', value: DEMO_SPIDER_DEVICE_NAME },
    ],
    getSubChecks: (ctx) => [
      { id: 'pt-action-saved', label: 'Taught movement via Save to NinjaAgent', done: ctx.ptSavedAction },
      {
        id: 'pt-chat-sent',
        label: 'Sent live BLE chat prompt to NinjaAgent',
        done: ctx.ptChatSent || ctx.bleChatCount > 0,
      },
    ],
    isComplete: (ctx) => ctx.ptSavedAction && (ctx.ptChatSent || ctx.bleChatCount > 0),
    getActiveTarget: (ctx) => {
      if (!ctx.rightOpen) return 'right-tab';
      return ctx.ptSavedAction ? 'pt-chat' : 'pt-save-action';
    },
    getGuidance: () => ({}),
    async run(actions) {
      actions.openRight();
      await actions.saveAndChatDemoRobot();
    },
  },

  {
    id: 'pt_disconnect',
    phase: 'Wrap Up',
    title: 'Disconnect Safely & Keep Demo Isolated',
    featureLabel: 'Physical Test → Disconnect',
    instruction:
      'Click "Disconnect" to cleanly close the BLE link with "Ninja Spider". Whenever you exit the demo, your regular workspace and Robot Profiles are restored with zero demo data left behind.',
    whyItMatters:
      'Disconnecting cleanly releases the BLE GATT link on Raspberry Pi Zero and leaves the robot safe for its next session.',
    runButtonLabel: 'Disconnect Ninja Spider',
    specs: [
      { label: 'BLE Link', value: 'Clean GATT disconnect' },
      { label: 'Demo Cleanup', value: 'Auto-restores user workspace on exit' },
    ],
    getSubChecks: (ctx) => [
      {
        id: 'pt-disconnected',
        label: 'Disconnected cleanly from Ninja Spider',
        done: ctx.ptDisconnected && !ctx.bleStatus?.connected,
      },
    ],
    isComplete: (ctx) => ctx.ptDisconnected && !ctx.bleStatus?.connected,
    getActiveTarget: (ctx) => (!ctx.rightOpen ? 'right-tab' : 'pt-disconnect'),
    getGuidance: () => ({}),
    async run(actions) {
      actions.openRight();
      await actions.disconnectDemoRobot();
    },
  },
];

export function getStepsForTrack(track: TutorialTrack): TutorialStepDef[] {
  switch (track) {
    case 'build':
      return SPIDER_TUTORIAL_STEPS;
    case 'movements':
      return MOVEMENTS_TUTORIAL_STEPS;
    case 'physical_test':
      return PHYSICAL_TEST_TUTORIAL_STEPS;
  }
}
