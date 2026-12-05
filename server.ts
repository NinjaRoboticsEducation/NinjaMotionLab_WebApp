import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import { WebSocket, WebSocketServer } from 'ws';
import { MockBleManager } from './server/ble.ts';
import {
  exportPi0360Gated,
  exportPi0Pair,
  readNmlBundleBuffer,
  writeNmlBundleBuffer,
} from './server/exporters.ts';
import {
  evaluateSimulationPass,
  generateMjcfXml,
  SimulationRunner,
  TrajectoryScheduler,
  type PoseFrame,
} from './server/kinematics.ts';
import {
  buildProfileSummary,
  compilePi0Schedule,
  computeAssemblySha256,
  computeMovementSha256,
  defaultEvidence,
  loadBuiltinPresets,
  validateAssemblyTree,
  validateMovementAgainstAssembly,
} from './server/presets.ts';
import {
  DEFAULT_CAL_360,
  PI0_SERVO_GPIO_TO_HEADER,
  type Cal360,
  type MovementDocument,
  type MovementStep,
  type ProfileSummary,
  type RobotAssembly,
  type SimMode,
  type SimState,
  type SimStatusSnapshot,
  type VelocitySegment,
} from './server/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_ROOT = path.resolve(__dirname, 'frontend');
const FRONTEND_DIST = path.resolve(FRONTEND_ROOT, 'dist');
const APP_VERSION = '1.0.0';
const ENGINE_VERSION = 'web-kinematics-1.0';
const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';
const DEMO_PROFILE_ID = 'demo_pi0_spider';

class WorkspaceState {
  projectName = 'First Project';
  readonly ble = new MockBleManager();
  readonly assemblies = new Map<string, RobotAssembly>();
  readonly rootHeights = new Map<string, number>();
  readonly movements = new Map<string, Map<string, MovementDocument>>();
  readonly wsClients = new Set<WebSocket>();

  activeProfileId = 'pi0_spider';
  activeMovementId: string | null = 'spider_walk_forward';
  mode: SimMode = 'pose_preview';
  state: SimState = 'idle';
  logs: string[] = ['Pose preview · Ready to run'];
  wallTimeS = 0;
  lastSimulationPassed = false;
  lastFailureReasons: string[] = [];

  runner!: SimulationRunner;
  scheduler: TrajectoryScheduler | null = null;
  private playTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    for (const bundle of loadBuiltinPresets()) {
      this.assemblies.set(bundle.profileId, bundle.assembly);
      this.rootHeights.set(bundle.profileId, bundle.rootZ);
      this.movements.set(bundle.profileId, new Map(Object.entries(bundle.movements)));
    }
    const spiderMovs = this.movements.get('pi0_spider');
    if (!spiderMovs?.has('spider_walk_forward')) {
      this.activeMovementId = spiderMovs ? (spiderMovs.keys().next().value ?? null) : null;
    }
    this.loadActiveModel(this.activeProfileId, this.activeMovementId);
  }

  appendLog(msg: string): void {
    this.logs.push(msg);
    if (this.logs.length > 60) {
      this.logs = this.logs.slice(-60);
    }
  }

  broadcast(snapshot: SimStatusSnapshot): void {
    const payload = JSON.stringify(snapshot);
    for (const ws of this.wsClients) {
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(payload);
        } catch {
          this.wsClients.delete(ws);
        }
      }
    }
  }

  getProfileSummary(profileId: string): ProfileSummary {
    const asm = this.assemblies.get(profileId);
    if (!asm) throw new Error(`Unknown profile_id: '${profileId}'`);
    const movs = [...(this.movements.get(profileId)?.values() ?? [])];
    const rt =
      profileId === 'pi0_spider'
        ? 'spider'
        : profileId === 'pi0_humanoid'
          ? 'humanoid'
          : 'custom';
    return buildProfileSummary(profileId, rt, asm, movs);
  }

  listProfileSummaries(): ProfileSummary[] {
    const order = ['pi0_spider', 'pi0_humanoid'];
    const extra = [...this.assemblies.keys()].filter(
      (k) => !order.includes(k) && k !== DEMO_PROFILE_ID,
    );
    return [...order, ...extra]
      .filter((k) => this.assemblies.has(k))
      .map((k) => this.getProfileSummary(k));
  }

  getMovement(profileId: string, movementId: string | null): MovementDocument | null {
    if (!movementId) return null;
    return this.movements.get(profileId)?.get(movementId) ?? null;
  }

  stopPlayback(): void {
    if (this.playTimer !== null) {
      clearInterval(this.playTimer);
      this.playTimer = null;
    }
  }

  loadActiveModel(profileId: string, movementId: string | null): void {
    const asm = this.assemblies.get(profileId);
    if (!asm) throw new Error(`Unknown profile_id: '${profileId}'`);
    const rootZ = this.rootHeights.has(profileId) ? (this.rootHeights.get(profileId) ?? null) : null;
    this.runner = new SimulationRunner(asm, rootZ);
    this.activeProfileId = profileId;
    this.activeMovementId = movementId;
    this.wallTimeS = 0;
    this.state = 'idle';
    this.lastSimulationPassed = false;
    this.lastFailureReasons = [];

    const mov = this.getMovement(profileId, movementId);
    if (mov) {
      this.scheduler = new TrajectoryScheduler(mov, asm);
      this.runner.previewPose(this.scheduler.initialTargetsRad());
    } else {
      this.scheduler = null;
    }
  }

  frameToSnapshot(frame: PoseFrame): SimStatusSnapshot {
    const durationS = this.scheduler?.durationS ?? 0;
    const progress = durationS > 1e-6 ? Math.min(1, frame.sim_time_s / durationS) : 0;
    const mov = this.getMovement(this.activeProfileId, this.activeMovementId);
    const evidence = mov?.evidence ?? defaultEvidence();
    return {
      type: 'sim_snapshot',
      profile_id: this.activeProfileId,
      movement_id: this.activeMovementId,
      mode: this.mode,
      state: this.state,
      sim_time_s: Math.round(frame.sim_time_s * 1e4) / 1e4,
      duration_s: Math.round(durationS * 1e4) / 1e4,
      wall_time_s: Math.round(this.wallTimeS * 1e4) / 1e4,
      progress: Math.round(progress * 1e4) / 1e4,
      base_pos_m: frame.base_pos_m,
      base_quat_wxyz: frame.base_quat_wxyz,
      tilt_rad: Math.round(frame.tilt_rad * 1e5) / 1e5,
      fell_over: frame.fell_over,
      rmse_rad: Math.round(frame.rmse_rad * 1e5) / 1e5,
      vel_rmse_rad_s: Math.round(frame.vel_rmse_rad_s * 1e5) / 1e5,
      max_error_rad: Math.round(frame.max_error_rad * 1e5) / 1e5,
      simulation_passed: this.lastSimulationPassed,
      failure_reasons: [...this.lastFailureReasons],
      saturated_actuators: [...frame.saturated_actuators],
      joints: frame.joints,
      bodies: frame.bodies,
      evidence,
      logs: [...this.logs],
    };
  }

  currentSnapshot(): SimStatusSnapshot {
    return this.frameToSnapshot(this.runner.snapshotFrame());
  }

  startPlayback(mode: SimMode): SimStatusSnapshot {
    this.stopPlayback();
    this.mode = mode;
    if (this.state === 'completed' || this.state === 'cancelled' || this.state === 'error') {
      this.runner.reset();
      if (this.scheduler) {
        this.runner.previewPose(this.scheduler.initialTargetsRad());
      }
      this.wallTimeS = 0;
    }
    this.lastSimulationPassed = false;
    this.lastFailureReasons = [];
    this.state = 'running';
    this.appendLog(
      `${mode === 'physics_run' ? 'Physics run' : 'Pose preview'} · Running ${this.activeMovementId ?? this.activeProfileId}`,
    );

    const runProfileId = this.activeProfileId;
    const runMovementId = this.activeMovementId;
    const runScheduler = this.scheduler;
    const runAsm = this.assemblies.get(runProfileId);
    const runMov = this.getMovement(runProfileId, runMovementId);
    const runAsmSha = runAsm ? computeAssemblySha256(runAsm) : '';
    const runMovSha = runMov ? computeMovementSha256(runMov) : '';
    const durationS = runScheduler?.durationS ?? 2.0;

    const tStartMs = Date.now();
    const tickMs = 33; // ~30 Hz real-time simulation & WebSocket stream
    const dtS = tickMs / 1000;
    let maxTilt = 0;
    let anyFellOver = false;

    const initialSnap = this.currentSnapshot();
    this.broadcast(initialSnap);

    this.playTimer = setInterval(() => {
      if (this.state !== 'running') {
        this.stopPlayback();
        return;
      }

      let frame: PoseFrame;
      if (mode === 'physics_run') {
        const ctrl = runScheduler ? runScheduler.sampleCtrl(this.runner.simTimeS) : new Map();
        frame = this.runner.stepPhysics(ctrl, dtS);
        maxTilt = Math.max(maxTilt, frame.tilt_rad);
        anyFellOver = anyFellOver || frame.fell_over;
      } else {
        this.runner.simTimeS += dtS;
        const targets = runScheduler ? runScheduler.sampleCtrl(this.runner.simTimeS) : new Map();
        frame = this.runner.previewPose(targets);
      }

      this.wallTimeS = (Date.now() - tStartMs) / 1000;

      if (frame.sim_time_s >= durationS) {
        this.stopPlayback();
        this.state = 'completed';
        if (mode === 'physics_run') {
          const evalRes = evaluateSimulationPass({
            complete: true,
            fellOver: anyFellOver,
            maxTiltRad: maxTilt,
            fallTiltThresholdRad: 1.05,
            rmseRad: frame.rmse_rad,
            velRmseRadS: frame.vel_rmse_rad_s,
            maxErrorRad: frame.max_error_rad,
          });
          this.lastSimulationPassed = evalRes.passed;
          this.lastFailureReasons = evalRes.reasons;

          const curMov = this.getMovement(runProfileId, runMovementId);
          const curAsm = this.assemblies.get(runProfileId);
          if (
            curMov &&
            curAsm &&
            computeAssemblySha256(curAsm) === runAsmSha &&
            computeMovementSha256(curMov) === runMovSha
          ) {
            curMov.evidence.simulation_tested = true;
            curMov.evidence.simulation_passed = evalRes.passed;
            curMov.evidence.assembly_sha256 = runAsmSha;
            curMov.evidence.movement_sha256 = runMovSha;
          }
          this.appendLog(
            `Completed (${evalRes.passed ? 'PASSED' : 'FAILED'}) · Simulated ${frame.sim_time_s.toFixed(3)} s in ${this.wallTimeS.toFixed(2)} s`,
          );
        } else {
          this.appendLog(
            `Completed · Simulated ${frame.sim_time_s.toFixed(3)} s in ${this.wallTimeS.toFixed(2)} s`,
          );
        }
        this.broadcast(this.frameToSnapshot(frame));
        return;
      }

      this.broadcast(this.frameToSnapshot(frame));
    }, tickMs);

    return initialSnap;
  }

  exportMovementArtifacts(
    profileId: string,
    movementId: string,
    confirm360Calibrated = false,
  ): { status: number; body: Record<string, unknown> } {
    const asm = this.assemblies.get(profileId);
    if (!asm) return { status: 404, body: { detail: `Unknown profile_id: '${profileId}'` } };
    const mov = this.getMovement(profileId, movementId);
    if (!mov) return { status: 404, body: { detail: `Unknown movement_id: '${movementId}'` } };

    try {
      validateMovementAgainstAssembly(mov, asm);
    } catch (e) {
      return { status: 422, body: { detail: e instanceof Error ? e.message : String(e) } };
    }

    const has360 =
      mov.velocity_segments.length > 0 || asm.servos.some((s) => s.servo_model === 'mg90s_360');

    if (has360 && mov.velocity_segments.length > 0) {
      if (!confirm360Calibrated) {
        return {
          status: 422,
          body: {
            code: 'unsupported_control_mode',
            message:
              '360-degree continuous tracks cannot be exported to .pi0.json and require confirm_360_calibrated=true for gated .pi0.py export.',
          },
        };
      }
      const calMap: Record<number, Cal360> = {};
      for (const s of asm.servos) {
        if (s.servo_model === 'mg90s_360') {
          calMap[s.gpio_pin] = s.cal_360 ?? { ...DEFAULT_CAL_360 };
        }
      }
      const { pi0Py, servoCalibrationJson } = exportPi0360Gated(mov, calMap);
      return {
        status: 200,
        body: {
          ok: true,
          movement_id: mov.id,
          pi0_json: null,
          pi0_py: pi0Py,
          servo_calibration_json: servoCalibrationJson,
          manifest: {
            protocol_version: 'blockly-v1',
            generator_version: 'ninja-motion-lab-v1',
            control_mode: 'velocity_360_gated',
            servo_calibration_json: servoCalibrationJson,
          },
          warnings: [
            'Native Pi0 .pi0.json is omitted for 360-degree velocity tracks; using gated SafeExecutor .pi0.py.',
          ],
        },
      };
    }

    if (has360) {
      return {
        status: 422,
        body: {
          code: 'unsupported_control_mode',
          message: 'Native Pi0 .pi0.json packs do not support 360-degree continuous servos.',
        },
      };
    }

    const rt =
      profileId === 'pi0_spider'
        ? 'spider'
        : profileId === 'pi0_humanoid'
          ? 'humanoid'
          : 'custom';
    const { pi0Json, pi0Py } = exportPi0Pair(mov, asm, rt);
    return {
      status: 200,
      body: {
        ok: true,
        movement_id: mov.id,
        pi0_json: pi0Json,
        pi0_py: pi0Py,
        manifest: {
          protocol_version: 'blockly-v1',
          generator_version: 'ninja-motion-lab-v1',
          workspace_format: 'blockly-json',
        },
        warnings: [],
      },
    };
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 25 * 1024 * 1024 },
  });

  const state = new WorkspaceState();

  // --- Health & Project ---
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      version: APP_VERSION,
      mujoco_version: ENGINE_VERSION,
      project_name: state.projectName,
    });
  });

  app.post('/api/project/new', (req: Request, res: Response) => {
    const projectName = String(req.body?.project_name || 'First Project').trim() || 'First Project';
    state.stopPlayback();
    state.projectName = projectName;
    state.assemblies.delete('custom_assembly');
    state.rootHeights.delete('custom_assembly');
    state.movements.delete('custom_assembly');
    const spiderMovs = state.movements.get('pi0_spider');
    const firstMid = spiderMovs?.has('spider_walk_forward')
      ? 'spider_walk_forward'
      : (spiderMovs?.keys().next().value ?? null);
    state.loadActiveModel('pi0_spider', firstMid);
    state.appendLog(`Started new project '${projectName}'`);
    const snap = state.currentSnapshot();
    state.broadcast(snap);
    res.json({
      ok: true,
      project_name: state.projectName,
      profiles: state.listProfileSummaries(),
      status: snap,
    });
  });

  // --- Presets ---
  app.get('/api/presets', (_req: Request, res: Response) => {
    res.json({
      profiles: state.listProfileSummaries(),
      servo_gpio_allowlist: PI0_SERVO_GPIO_TO_HEADER,
    });
  });

  app.get('/api/presets/:profileId', (req: Request, res: Response) => {
    const profileId = String(req.params.profileId);
    const asm = state.assemblies.get(profileId);
    if (!asm) {
      res.status(404).json({ detail: `Unknown profile_id: '${profileId}'` });
      return;
    }
    const movs = [...(state.movements.get(profileId)?.values() ?? [])].map((m) => ({
      id: m.id,
      label: m.label,
      step_count: m.steps.length,
      origin: m.origin,
      evidence: m.evidence,
    }));
    res.json({
      profile: state.getProfileSummary(profileId),
      assembly: asm,
      movements: movs,
    });
  });

  // --- Builder ---
  app.post('/api/builder/validate', (req: Request, res: Response) => {
    const report = validateAssemblyTree(req.body as RobotAssembly);
    res.json(report);
  });

  app.post('/api/builder/compile', (req: Request, res: Response) => {
    const assembly = req.body as RobotAssembly;
    const report = validateAssemblyTree(assembly);
    if (!report.valid) {
      res.status(422).json({ detail: report.errors.join('; ') });
      return;
    }
    const targetId = String(req.query.target || '') === 'demo' ? DEMO_PROFILE_ID : 'custom_assembly';
    state.stopPlayback();
    state.assemblies.set(targetId, assembly);
    state.rootHeights.delete(targetId);
    if (!state.movements.has(targetId)) {
      state.movements.set(targetId, new Map());
    }
    state.loadActiveModel(targetId, null);
    state.appendLog(`Compiled ${targetId === DEMO_PROFILE_ID ? 'demo' : 'custom'} assembly '${assembly.name}'`);
    const snap = state.currentSnapshot();
    state.broadcast(snap);
    const xml = generateMjcfXml(assembly, state.runner.rootZ);
    res.json({
      ok: true,
      profile: state.getProfileSummary(targetId),
      assembly,
      xml,
      nbody: 1 + assembly.primitives.length + assembly.servos.length * 2,
      njnt: (assembly.floating_base ? 1 : 0) + assembly.servos.length,
      nu: assembly.servos.length,
      status: snap,
    });
  });

  // --- Movements ---
  app.get('/api/movements', (req: Request, res: Response) => {
    const profileId = String(req.query.profile_id || 'pi0_spider');
    if (!state.assemblies.has(profileId)) {
      res.status(404).json({ detail: `Unknown profile_id: '${profileId}'` });
      return;
    }
    const items = [...(state.movements.get(profileId)?.values() ?? [])].map((m) => ({
      id: m.id,
      label: m.label,
      step_count: m.steps.length,
      origin: m.origin,
      evidence: m.evidence,
    }));
    res.json({ movements: items });
  });

  app.get('/api/movements/:movementId', (req: Request, res: Response) => {
    const movementId = String(req.params.movementId);
    const profileId = String(req.query.profile_id || 'pi0_spider');
    const mov = state.getMovement(profileId, movementId);
    if (!mov) {
      res.status(404).json({ detail: `Unknown movement_id: '${movementId}'` });
      return;
    }
    res.json(mov);
  });

  app.post('/api/movements', (req: Request, res: Response) => {
    const body = req.body as {
      id: string;
      label: string;
      profile_id: string;
      initial_pose_deg?: Record<string, number>;
      steps?: MovementStep[];
      velocity_segments?: VelocitySegment[];
    };
    const profileId = body.profile_id;
    const asm = state.assemblies.get(profileId);
    if (!asm) {
      res.status(404).json({ detail: `Unknown profile_id: '${profileId}'` });
      return;
    }
    const speedLimits: Record<number, number> = {};
    for (const s of asm.servos) {
      speedLimits[s.gpio_pin] = s.cal_180?.speed_percent ?? 80;
    }

    try {
      const steps = body.steps ?? [];
      const velocitySegments = body.velocity_segments ?? [];
      const initialPoseDeg = body.initial_pose_deg ?? {};
      let durationMs = 0;
      if (steps.length > 0) {
        const sched = compilePi0Schedule(steps, initialPoseDeg, speedLimits);
        durationMs = sched.length ? sched[sched.length - 1].end_ms : 0;
      }
      if (velocitySegments.length > 0) {
        const vDur = velocitySegments.reduce((acc, v) => acc + v.duration_ms, 0);
        durationMs = Math.max(durationMs, vDur);
      }

      const doc: MovementDocument = {
        id: String(body.id).trim(),
        label: String(body.label).trim(),
        profile_id: profileId,
        origin: 'custom',
        initial_pose_deg: initialPoseDeg,
        steps,
        velocity_segments: velocitySegments,
        duration_ms: durationMs,
        evidence: defaultEvidence(),
      };
      validateMovementAgainstAssembly(doc, asm);
      doc.evidence = defaultEvidence(computeAssemblySha256(asm), computeMovementSha256(doc));

      if (!state.movements.has(profileId)) {
        state.movements.set(profileId, new Map());
      }
      state.movements.get(profileId)!.set(doc.id, doc);

      let snap: SimStatusSnapshot;
      if (profileId === state.activeProfileId) {
        state.stopPlayback();
        state.activeMovementId = doc.id;
        state.scheduler = new TrajectoryScheduler(doc, asm);
        state.runner.reset();
        state.runner.previewPose(state.scheduler.initialTargetsRad());
        state.wallTimeS = 0;
        state.state = 'idle';
        state.lastSimulationPassed = false;
        state.lastFailureReasons = [];
        state.appendLog(`Saved movement '${doc.label}' and reloaded scheduler`);
        snap = state.currentSnapshot();
        state.broadcast(snap);
      } else {
        snap = state.currentSnapshot();
      }
      res.json({ ...doc, status: snap });
    } catch (e) {
      res.status(422).json({ detail: e instanceof Error ? e.message : String(e) });
    }
  });

  app.post('/api/movements/:movementId/physical-validation', (req: Request, res: Response) => {
    const movementId = String(req.params.movementId);
    const profileId = String(req.query.profile_id || 'pi0_spider');
    const asm = state.assemblies.get(profileId);
    if (!asm) {
      res.status(404).json({ detail: `Unknown profile_id: '${profileId}'` });
      return;
    }
    const mov = state.getMovement(profileId, movementId);
    if (!mov) {
      res.status(404).json({ detail: `Unknown movement_id: '${movementId}'` });
      return;
    }
    const expectedAsmSha = computeAssemblySha256(asm);
    const expectedMovSha = computeMovementSha256(mov);
    if (
      !mov.evidence.simulation_passed ||
      mov.evidence.assembly_sha256 !== expectedAsmSha ||
      mov.evidence.movement_sha256 !== expectedMovSha
    ) {
      res.status(422).json({
        detail:
          'Physical validation requires a passing Physics Run for the current assembly and movement revision.',
      });
      return;
    }
    const observer = String(req.body?.observer || '').trim();
    const surface = String(req.body?.surface || '').trim();
    const notes = String(req.body?.notes || '');
    if (!observer || !surface) {
      res.status(422).json({ detail: 'observer and surface are required.' });
      return;
    }
    mov.evidence.physically_validated = true;
    state.appendLog(`Physical validation recorded for '${mov.id}' by ${observer} on ${surface}`);
    const snap = state.currentSnapshot();
    state.broadcast(snap);
    res.json({
      ok: true,
      movement_id: mov.id,
      profile_id: profileId,
      observer,
      surface,
      notes,
      evidence: mov.evidence,
    });
  });

  // --- Simulation ---
  app.post('/api/sim/load', (req: Request, res: Response) => {
    const profileId = String(req.body?.profile_id || '');
    const movementId =
      req.body?.movement_id === null || req.body?.movement_id === undefined
        ? null
        : String(req.body.movement_id);
    const asm = state.assemblies.get(profileId);
    if (!asm) {
      res.status(404).json({ detail: `Unknown profile_id: '${profileId}'` });
      return;
    }
    if (movementId !== null) {
      const mov = state.getMovement(profileId, movementId);
      if (!mov) {
        res.status(404).json({
          detail: `Unknown movement_id: '${movementId}' for profile '${profileId}'`,
        });
        return;
      }
      try {
        validateMovementAgainstAssembly(mov, asm);
      } catch (e) {
        res.status(422).json({ detail: e instanceof Error ? e.message : String(e) });
        return;
      }
    }
    state.stopPlayback();
    state.loadActiveModel(profileId, movementId);
    state.appendLog(`Loaded ${profileId} · ${movementId ?? 'default pose'}`);
    const snap = state.currentSnapshot();
    state.broadcast(snap);
    res.json(snap);
  });

  app.post('/api/sim/preview', (req: Request, res: Response) => {
    state.stopPlayback();
    state.mode = 'pose_preview';
    state.state = 'idle';
    const rawTargets = (req.body?.gpio_targets_deg ?? {}) as Record<string, number>;
    const targetsRad = new Map<number, number>();
    for (const [pinStr, deg] of Object.entries(rawTargets)) {
      targetsRad.set(Number(pinStr), (Number(deg) * Math.PI) / 180);
    }
    const frame = state.runner.previewPose(targetsRad);
    const snap = state.frameToSnapshot(frame);
    state.broadcast(snap);
    res.json(snap);
  });

  app.post('/api/sim/control', (req: Request, res: Response) => {
    const action = String(req.body?.action || '');
    const mode: SimMode = req.body?.mode === 'pose_preview' ? 'pose_preview' : 'physics_run';
    state.mode = mode;

    if (action === 'play') {
      const snap = state.startPlayback(mode);
      res.json(snap);
      return;
    }

    state.stopPlayback();
    if (action === 'pause') {
      state.state = 'paused';
      state.appendLog('Paused');
    } else if (action === 'cancel') {
      state.state = 'cancelled';
      state.appendLog('Cancelled');
    } else if (action === 'reset') {
      state.runner.reset();
      if (state.scheduler) {
        state.runner.previewPose(state.scheduler.initialTargetsRad());
      }
      state.wallTimeS = 0;
      state.state = 'idle';
      state.appendLog('Reset to initial pose');
    } else if (action === 'step') {
      const dtS = 0.05;
      if (mode === 'physics_run') {
        const ctrl = state.scheduler
          ? state.scheduler.sampleCtrl(state.runner.simTimeS)
          : new Map();
        state.runner.stepPhysics(ctrl, dtS);
      } else {
        state.runner.simTimeS += dtS;
        const targets = state.scheduler
          ? state.scheduler.sampleCtrl(state.runner.simTimeS)
          : new Map();
        state.runner.previewPose(targets);
      }
      state.state = 'paused';
    } else {
      res.status(422).json({ detail: `Unknown sim action: '${action}'` });
      return;
    }

    const snap = state.currentSnapshot();
    state.broadcast(snap);
    res.json(snap);
  });

  app.get('/api/sim/status', (_req: Request, res: Response) => {
    res.json(state.currentSnapshot());
  });

  // --- Export & Package ---
  app.post('/api/export/pi0', (req: Request, res: Response) => {
    const result = state.exportMovementArtifacts(
      String(req.body?.profile_id || ''),
      String(req.body?.movement_id || ''),
      Boolean(req.body?.confirm_360_calibrated),
    );
    res.status(result.status).json(result.body);
  });

  app.post('/api/package/export', async (req: Request, res: Response) => {
    try {
      const projectName = String(req.body?.project_name || state.projectName).trim() || 'robot';
      const targetPid = String(req.body?.profile_id || state.activeProfileId);
      let assembly: RobotAssembly | undefined;

      if (targetPid === 'pi0_spider' || targetPid === 'pi0_humanoid') {
        assembly = state.assemblies.get(targetPid);
      } else if (req.body?.assembly?.name) {
        assembly = req.body.assembly as RobotAssembly;
      } else {
        assembly = state.assemblies.get(targetPid);
      }

      if (!assembly) {
        res.status(404).json({ detail: `Unknown profile_id: '${targetPid}'` });
        return;
      }

      const report = validateAssemblyTree(assembly);
      if (!report.valid) {
        res.status(422).json({ detail: report.errors.join('; ') });
        return;
      }

      const rootZ = state.rootHeights.get(targetPid) ?? state.runner.rootZ;
      const modelXml = generateMjcfXml(assembly, rootZ);
      const profileMovs = state.movements.get(targetPid) ?? new Map<string, MovementDocument>();
      const selectedIds: string[] = Array.isArray(req.body?.movement_ids)
        ? req.body.movement_ids.map(String)
        : [...profileMovs.keys()];

      const movPayloads: Record<string, MovementDocument> = {};
      const exportPayloads: Record<string, string> = {};
      const rt =
        targetPid === 'pi0_spider'
          ? 'spider'
          : targetPid === 'pi0_humanoid'
            ? 'humanoid'
            : 'custom';

      for (const mid of selectedIds) {
        const doc = profileMovs.get(mid);
        if (doc) {
          movPayloads[mid] = doc;
          if (doc.steps.length > 0 && doc.velocity_segments.length === 0) {
            try {
              const { pi0Json, pi0Py } = exportPi0Pair(doc, assembly, rt);
              exportPayloads[`${mid}.pi0.json`] = pi0Json;
              exportPayloads[`${mid}.pi0.py`] = pi0Py;
            } catch {
              /* skip movements incompatible with .pi0.json */
            }
          }
        }
      }

      const zipBuf = await writeNmlBundleBuffer({
        projectName,
        version: APP_VERSION,
        mujocoVersion: ENGINE_VERSION,
        assembly,
        modelXml,
        movements: movPayloads,
        exports: exportPayloads,
        previewPngBase64: req.body?.preview_png_base64 ?? null,
      });

      const slug = projectName.replace(/[^a-zA-Z0-9-_]/g, '_') || 'robot';
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${slug}.nml.zip"`);
      res.send(zipBuf);
    } catch (e) {
      res.status(422).json({ detail: e instanceof Error ? e.message : String(e) });
    }
  });

  app.post('/api/package/import', upload.single('file'), async (req: Request, res: Response) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ detail: 'Missing uploaded .nml.zip file.' });
        return;
      }
      const { manifest, assembly, movements } = await readNmlBundleBuffer(file.buffer);
      const report = validateAssemblyTree(assembly);
      if (!report.valid) {
        res.status(422).json({ detail: report.errors.join('; ') });
        return;
      }

      const asmSha = computeAssemblySha256(assembly);
      const stagedMovs = new Map<string, MovementDocument>();
      for (const doc of movements) {
        validateMovementAgainstAssembly(doc, assembly);
        const normalized: MovementDocument = {
          ...doc,
          profile_id: 'custom_assembly',
          evidence: {
            ...defaultEvidence(asmSha, computeMovementSha256(doc)),
            ...doc.evidence,
            contract_checked: true,
            assembly_sha256: asmSha,
            movement_sha256: computeMovementSha256(doc),
          },
        };
        stagedMovs.set(normalized.id, normalized);
      }

      state.stopPlayback();
      const projectName = String(manifest.project_name || assembly.name || 'Imported Project');
      state.projectName = projectName;
      state.assemblies.set('custom_assembly', assembly);
      state.rootHeights.delete('custom_assembly');
      state.movements.set('custom_assembly', stagedMovs);

      const firstMid = stagedMovs.keys().next().value ?? null;
      state.loadActiveModel('custom_assembly', firstMid);
      const snap = state.currentSnapshot();
      state.broadcast(snap);

      res.json({
        ok: true,
        project_name: projectName,
        manifest,
        profile: state.getProfileSummary('custom_assembly'),
        assembly,
        movements: [...stagedMovs.values()],
        status: snap,
      });
    } catch (e) {
      res.status(422).json({ detail: `Invalid .nml.zip contents: ${e instanceof Error ? e.message : String(e)}` });
    }
  });

  // --- BLE & Offline Rehearsal ---
  app.get('/api/ble/status', (_req: Request, res: Response) => {
    res.json(state.ble.statusDict());
  });

  app.get('/api/ble/staged', (_req: Request, res: Response) => {
    res.json({ items: state.ble.listStaged() });
  });

  app.post('/api/ble/staged/:itemId/approve', async (req: Request, res: Response) => {
    if (!req.body?.user_confirmed) {
      res.status(403).json({
        detail: 'Human confirmation (user_confirmed=true) is required to approve.',
      });
      return;
    }
    const itemId = String(req.params.itemId);
    const item = state.ble.getStaged(itemId);
    if (!item) {
      res.status(404).json({ detail: `Unknown staged item: '${itemId}'` });
      return;
    }
    if (item.status !== 'awaiting_human_confirmation') {
      res.status(409).json({ detail: `Staged item '${itemId}' is already '${item.status}'.` });
      return;
    }
    try {
      let result: Record<string, unknown>;
      if (item.kind === 'physical_test') {
        result = await state.ble.runLockstep({
          movementId: item.movement_id,
          userConfirmed: true,
          startPlayback: async () => {
            state.loadActiveModel(item.profile_id, item.movement_id);
            state.startPlayback('physics_run');
          },
        });
      } else {
        result = state.ble.saveAction(item.action_name || item.movement_id, true);
      }
      const updated = state.ble.updateStagedStatus(itemId, 'approved');
      res.json({ ...result, ok: true, item: updated, result });
    } catch (e) {
      res.status(400).json({ detail: e instanceof Error ? e.message : String(e) });
    }
  });

  app.post('/api/ble/staged/:itemId/reject', (req: Request, res: Response) => {
    const itemId = String(req.params.itemId);
    const updated = state.ble.updateStagedStatus(itemId, 'rejected');
    if (!updated) {
      res.status(404).json({ detail: `Unknown staged item: '${itemId}'` });
      return;
    }
    res.json({ ok: true, item: updated });
  });

  app.post('/api/ble/scan', (req: Request, res: Response) => {
    const demoMode = Boolean(req.body?.demo_mode);
    const devices = state.ble.scan(demoMode);
    res.json({ devices, status: state.ble.statusDict() });
  });

  app.post('/api/ble/connect', (req: Request, res: Response) => {
    const deviceId = String(req.body?.device_id || '');
    const asm = state.assemblies.get(state.activeProfileId);
    const reqPins = new Set((asm?.servos ?? []).map((s) => s.gpio_pin));
    try {
      res.json(state.ble.connect(deviceId, reqPins));
    } catch (e) {
      res.status(502).json({ detail: e instanceof Error ? e.message : String(e) });
    }
  });

  app.post('/api/ble/disconnect', (_req: Request, res: Response) => {
    res.json(state.ble.disconnect());
  });

  app.post('/api/ble/run', async (req: Request, res: Response) => {
    if (!req.body?.user_confirmed) {
      res.status(403).json({
        detail: 'Human confirmation (user_confirmed=true) is required before running.',
      });
      return;
    }
    const profileId = String(req.body?.profile_id || '');
    const movementId = String(req.body?.movement_id || '');
    if (!state.assemblies.has(profileId)) {
      res.status(404).json({ detail: `Unknown profile_id: '${profileId}'` });
      return;
    }
    const mov = state.getMovement(profileId, movementId);
    if (!mov) {
      res.status(404).json({ detail: `Unknown movement_id: '${movementId}'` });
      return;
    }
    try {
      const result = await state.ble.runLockstep({
        movementId,
        userConfirmed: true,
        startPlayback: async () => {
          state.loadActiveModel(profileId, movementId);
          state.startPlayback('physics_run');
        },
      });
      res.json(result);
    } catch (e) {
      res.status(400).json({ detail: e instanceof Error ? e.message : String(e) });
    }
  });

  app.post('/api/ble/mirror', (req: Request, res: Response) => {
    const asm = state.assemblies.get(state.activeProfileId);
    if (!asm) {
      res.status(404).json({ detail: 'No active assembly.' });
      return;
    }
    try {
      const rawMoves = (req.body?.moves_deg ?? {}) as Record<string, number>;
      const movesInt: Record<number, number> = {};
      for (const [k, v] of Object.entries(rawMoves)) {
        movesInt[Number(k)] = Number(v);
      }
      res.json(state.ble.mirrorPose(movesInt, asm));
    } catch (e) {
      res.status(400).json({ detail: e instanceof Error ? e.message : String(e) });
    }
  });

  app.post('/api/ble/stop', (_req: Request, res: Response) => {
    // Dispatch hardware stop & cancel playback BEFORE broadcasting to WebSockets.
    const bleRes = state.ble.stop();
    state.stopPlayback();
    state.state = 'cancelled';
    state.broadcast(state.currentSnapshot());
    res.json(bleRes);
  });

  app.post('/api/ble/save-action', (req: Request, res: Response) => {
    if (!req.body?.user_confirmed) {
      res.status(403).json({
        detail: 'Human confirmation (user_confirmed=true) is required for save_action.',
      });
      return;
    }
    try {
      const actionName = String(req.body?.action_name || req.body?.movement_id || 'action');
      res.json(state.ble.saveAction(actionName, true));
    } catch (e) {
      res.status(400).json({ detail: e instanceof Error ? e.message : String(e) });
    }
  });

  app.post('/api/ble/chat', (req: Request, res: Response) => {
    try {
      res.json(state.ble.chat(String(req.body?.text || '')));
    } catch (e) {
      res.status(400).json({ detail: e instanceof Error ? e.message : String(e) });
    }
  });

  // --- Frontend Serving (Vite dev middleware or static dist) ---
  const hasBuiltDist = fs.existsSync(path.join(FRONTEND_DIST, 'index.html'));
  const useViteDev = process.env.VITE_DEV === '1' || !hasBuiltDist;

  if (useViteDev) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      configFile: path.resolve(FRONTEND_ROOT, 'vite.config.ts'),
      root: FRONTEND_ROOT,
      server: {
        middlewareMode: true,
        hmr: false,
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(FRONTEND_DIST));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) {
        next();
        return;
      }
      res.sendFile(path.join(FRONTEND_DIST, 'index.html'));
    });
  }

  // --- HTTP + WebSocket Server on 0.0.0.0:3000 ---
  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws/sim' });

  wss.on('connection', (ws) => {
    state.wsClients.add(ws);
    try {
      ws.send(JSON.stringify(state.currentSnapshot()));
    } catch {
      state.wsClients.delete(ws);
    }
    ws.on('close', () => {
      state.wsClients.delete(ws);
    });
    ws.on('error', () => {
      state.wsClients.delete(ws);
    });
  });

  httpServer.listen(PORT, HOST, () => {
    console.log(`Ninja Motion Lab running on http://${HOST}:${PORT} (${useViteDev ? 'vite-dev' : 'production'})`);
  });
}

void startServer();
