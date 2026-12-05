# Ninja Motion Lab audit — 2026-11-25

## Scope and basis

This audit assesses the rebuilt web-based Ninja Motion Lab against `DevelopmentDoc/NinjaMotionLab_Implemetation_261124.md`, `DevelopmentGuide.md`, and `README.md`. The 2026-11-24 implementation plan is the phased reference; reference code in that document is not itself proof of runtime behavior. The earlier Qt-era design is not the implementation baseline. Priority P1 means a high-impact safety or evidence-integrity defect requiring attention before physical use; P2 means a material functional, reliability, or contract defect; P3 means a lower-impact usability defect. Confidence distinguishes confirmed source/probe observations from unverified risks. Paths in this report are relative to `NinjaMotionLab/` unless stated otherwise.

## Audit environment and method

On 2026-11-25 the inspected MotionLab commit was `0f1fb1c0a52693c434ad3ef30ac7b178dc47a9f6`; the host was macOS 15.8.1 x86_64 with Python 3.12.12, application 1.0.0, MuJoCo 3.10.0, FastAPI 0.165.0, Pydantic 2.14.4, Bleak 3.1.0, Node 26.8.1 and npm 11.19.0. The team reviewed the baseline documentation, source, tests and configuration, used Serena Python symbol discovery and exact TypeScript reads, ran local tests and isolated fake-transport probes, and exercised selected workflows in Chrome. File-level coverage appears below. These activities are an audit sample rather than proof of every branch or release platform.

## Overall assessment

The rebuilt application has a functioning local shell, builder, simulation and mock-device paths, supported by passing current-host checks. Confirmed defects affect physical safety controls, simulation evidence, and project fidelity; the plan's cross-platform, hardware and reference-machine release gates remain unverified. Resolve the P1 findings and qualify the relevant gates before relying on the application for physical operation. The report contains 33 identified findings: 10 high, 22 medium, and 1 low severity. Each finding states its evidence and confidence; source-confirmed omissions and bounded probes do not establish real-world exploitability or physical outcomes.

## Findings

### D01 — Simulation completion is presented as a passing, verified run

**Severity:** High. **Confidence:** Confirmed by code inspection. **Priority:** P1.

A completed physics run sets `simulation_tested` without assessing whether the robot fell or other diagnostics passed (`src/ninja_motion_lab/server/app.py:298-303`). The review control treats that bit as a verified run and otherwise instructs the user to record a “passing” run (`frontend/src/components/simulate/RightPanel.tsx:53-60`). Reproduce by completing a physics run whose diagnostics show a fall, then selecting Review Passing Run: completion alone triggers the verified message. This misstates evidence at the point where a user is preparing a physical test. Define explicit pass criteria and bind the review wording and any hardware gate to the evaluated result; otherwise label it only as a completed simulation and display its diagnostics.

### D02 — MCP physical-test staging is not exposed to the web UI

**Severity:** Medium. **Confidence:** Confirmed by code inspection. **Priority:** P2.

The README promises that `lab.prepare_physical_test` stages a movement for human confirmation in the UI (`README.md:363-365`). The MCP server instead constructs its own in-memory `LabToolContext` (`src/ninja_motion_lab/mcp_server/server.py:19-23`); the staged record is retained in that context (`src/ninja_motion_lab/mcp_server/tools.py:33-43,416-430`). There is no shared staging path demonstrated between that process and the web application. Reproduce by calling the MCP tool, then looking for its staged record in the web UI; the returned record remains in the MCP context. A user cannot complete the advertised handoff. Provide a shared, bounded staging interface with explicit human approval, or document the feature as MCP-only until it exists.

### D03 — Evidence badge documentation does not match state transitions

**Severity:** Medium. **Confidence:** Confirmed by code inspection. **Priority:** P2.

The README says physical testing yields a validated badge and export yields a deployed badge (`README.md:193-197`). The live BLE run and save-action handlers set `deployed` (`src/ninja_motion_lab/server/app.py:831-833,872-874`); a successful local export is not the same state transition, and no production assignment to `physically_validated` was identified. The documentation can therefore lead users to overestimate what a badge proves or expect a transition that does not occur. Specify precise evidence semantics, implement transitions only when their required evidence is recorded, and align the manual and UI with that behavior.

### D04 — Implementation plan links and test commands point to stale paths

**Severity:** Medium. **Priority:** P2. **Confidence:** Confirmed by comparing document references with the current file inventory.

The implementation guide links the companion PRD at the project root (`DevelopmentDoc/NinjaMotionLab_Implemetation_261124.md:4,1963`), but the file is in `DevelopmentDoc/`. Its phase commands reference absent filenames, for example `tests/unit/test_schemas.py`, `test_gpio_validation.py`, and `tests/integration/test_server_health.py` at `:269`, and two absent MCP files at `:351`. The actual test inventory is listed in this report. A maintainer following these commands cannot reproduce the planned gates as written and may mistake different tests for the specified coverage. Update links and commands to the actual files, reconcile intended assertions, and record the resulting validation rather than just renaming references.

## Browser observations and additional findings

Chrome was used against the existing local server at `http://127.0.0.1:8765/`. The default Spider profile and its drawers loaded, and a Spider Dance physics run completed (0.740 s simulated, 0.923 s wall, upright, six saturated actuators, RMSE 0.482 rad). Mock connect, confirmation, execution, stop, and disconnect worked in this exercised path; the physical badge stayed unvalidated. No physical robot was connected. The browser created a temporary custom assembly and movement through the UI. At the end the active state was restored to idle Pi0 Spider / spider_walk_forward with mock disconnected and a 1280×800 perspective view; the temporary assembly and movement remain in the running server memory as test residue. A box, GPIO 20 positional servo, snap and compile succeeded after naming the robot. Playing its saved 45° movement left the active scheduler without that movement (status showed null movement, zero duration and zero target), confirming C01 in the UI. The custom model remained static while the streamed root fell, confirming C02; see [custom physics evidence](AuditEvidence_261125/custom-physics.png). A completed run yielded the “verified simulation diagnostics” toast without separate passing criteria, confirming the evidence-wording finding above.

### U01 — Narrow viewport header overlap

**Severity:** Medium. **Priority:** P2. **Confidence:** Browser confirmed.

At 768×720 the brand/title overlaps New/Import and the two open drawers leave a thin canvas ([screenshot](AuditEvidence_261125/responsive-768.png)). The header and drawers are styled in `frontend/src/styles/layout.css:12-54`; the compact rules begin only at `:566`. At 1280×800 the tested layout was usable. Add a responsive header overflow/collapse strategy and coordinate drawer widths; verify at and around the breakpoint with keyboard access.

### U02 — Custom list label and field error are unclear

**Severity:** Low. **Priority:** P3. **Confidence:** Browser confirmed.

With a custom movement selected, the list heading still reads “Pi0 built-in movements” (`frontend/src/components/movements/MovementsPanel.tsx:86-87`). A blank robot name produces a handled 422 message without naming the field (`frontend/src/components/build/BuildPanel.tsx:98`); it is not an unhandled crash. Label the list according to the active profile and associate a clear validation message and focus with the name field.

### U03 — Button text contrast falls below the stated accessibility target

**Severity:** Medium. **Priority:** P2. **Confidence:** Confirmed from CSS and contrast calculation; default primary text color and size checked in the browser.

The PRD requires WCAG AA contrast (`DevelopmentDoc/NinjaMotionLab_PRD_261124.md:489`). The 13 px bold white button text is defined in `frontend/src/styles/design-system.css:170-185`; danger and hover backgrounds are defined at `:204-208`. Calculated sRGB contrast is 4.34:1 for danger `#d9443c`, 3.58:1 for danger hover `#ec5248`, and 3.90:1 for primary hover `#2f83da`, each below 4.5:1 for normal-sized text. The browser-computed default primary `#2473c5` against white is 4.85:1 and passes. This makes affected controls harder to read, including Stop when active. Darken affected backgrounds or select a contrasting text color, then verify all button states and focus indicators against the applicable thresholds.

## Implementation plan completeness

The assessment below is against `DevelopmentDoc/NinjaMotionLab_Implemetation_261124.md:252-399`. “Not established” means this audit did not verify the full gate; it does not assert the feature is absent.

| Phase | Observed evidence | Gate assessment |
|---|---|---|
| 1 — installer, schemas, shell | Existing server served the browser; current-host schema and integration tests passed. | Cross-platform fresh installs, startup timing, exact strict type-check commands from the plan were not all executed. Full gate not established. |
| 2 — builder and compiler | Browser added, snapped and compiled a box and 180° servo; compiler tests passed. C10 and C13 identify defects. | Full move/detach/undo/redo/delete Playwright round-trip and all specified servo/compiler cases not established; known defects remain. |
| 3 — simulation, presets, export | Existing timing, preset, checkpoint and integration tests passed; browser completed a physics run. C01, C02, C11 and C15 affect result validity or rendering. | The full lossless/rounding and checkpoint acceptance criteria were not independently established in this audit; known defects remain. |
| 4 — MCP and BLE | Existing MCP and mock BLE tests passed; browser exercised one mock path. C03–C06 and MCP staging issue expose important missing cases. | Complete parity, preemption and device acknowledgement gates not established; real BLE and external assistant integrations were not qualified here. |
| 5 — portability and qualification | Archive behavior was probed in-process; C07–C09 and C14 expose project issues. | No clean second-machine round-trip, full Playwright suite, reference Intel FPS/RSS/RTF measurement, or supervised physical Pi0 checks across the specified BLE stacks were performed. Gate not established. |

## Source-review findings

The following findings are confirmed by source inspection or the specified isolated probes. No hardware was actuated.

### C01 — Saving a movement can simulate the previous revision and award evidence to the new revision

**Severity:** High. **Priority:** P1. **Confidence:** Confirmed by source inspection or isolated probe as described below.
`src/ninja_motion_lab/server/app.py:602` replaces the stored document without refreshing `state.scheduler`; `frontend/src/store/labStore.ts:134` updates selection without `simLoad`. `_playback_loop` obtains evidence recipient by current ID rather than scheduler revision (`server/app.py:310-314`).
Reproduction: fresh app has `spider_walk_forward` loaded (0.415s). POST same ID with GPIO20=90, speed S produces duration 375ms, but status remains 0.415s; `state.scheduler is old_scheduler` is True and `scheduler.movement is state.movements[pid][mid]` is False. New ID is likewise selected in UI while transport still plays previous active ID.
Impact: edited movement playback differs from saved/exported movement, and a completed old run can label an untested revision simulation-tested.
Remedy: stop/reload scheduler on active revision replacement; explicitly load newly saved movement; bind evidence to assembly+movement revision/hash.

### C02 — Custom robot physics poses are never rendered

**Severity:** High. **Priority:** P1. **Confidence:** Confirmed by source inspection or isolated probe as described below.
`frontend/src/components/viewport/Viewport.tsx:68` makes every custom profile editable; `RobotScene.tsx:183` only uses streamed world bodies when `!editable`, and tree rendering (`:251-272`) uses local authored poses. Thus custom physics runs only animate horns, not falling/translating bodies or rotor-attached child links.
Reproduction: compile custom robot, open Movements, run physics; inspect changing snapshot base/body transforms versus unchanged authored tree. Source confirms the branch excludes custom profiles from live pose rendering. The browser observation above confirms the tested example; it does not independently establish behavior for every pose.
Remedy: distinguish builder mode from simulation mode and consume live body/rotor transforms in simulation; do not equate custom profile with editable viewport.

### C03 — Emergency stop waits on browser broadcast before dispatching robot stop

**Severity:** High. **Priority:** P1. **Confidence:** Confirmed by source inspection or isolated probe as described below.
`src/ninja_motion_lab/server/app.py:849-853`: endpoint cancels simulation then awaits sequential `PoseBroadcaster.broadcast` before `state.ble.stop()`. `server/ws_stream.py:30-34` has no per-client send timeout. A stalled websocket can defer the hardware stop indefinitely.
Safe reproduction `/private/tmp/nml-stop-probe.py`: replace broadcaster.broadcast with an Event-blocked coroutine and ble.stop with a capture callback, invoke endpoint. While broadcast blocked: dispatched=[]; after releasing broadcast: dispatched=[stop]. No hardware run performed.
Remedy: dispatch robot stop first/in a bounded task; broadcast afterwards, isolate slow websocket clients with bounded queues/timeouts.

### C04 — Live pose mirror bypasses GPIO, range and compatibility validation

**Severity:** High. **Priority:** P1. **Confidence:** Confirmed by source inspection or isolated probe as described below.
`src/ninja_motion_lab/server/app.py:97-98,840-844`; `ble/client.py:325-329`; `ble/sync_runner.py:137-150`. Mirror only checks connection and payload length; arbitrary pins/angles are emitted with `force=True`. It does not repeat run_lockstep's pin preflight.
Safe reproduction: fake send callback; `await manager.mirror_pose({1:999})` returns `ok=True` and emits `robot.servos.move_pins({1: 999.0}, ... force=True)`.
Remedy: validate finite angles, allowed and assembly-assigned positional pins, per-servo calibration and fresh device pin compatibility before emitting; gate continuous control separately.

### C05 — Save to NinjaAgent claims success/deployment before device acknowledgement

**Severity:** High. **Priority:** P1. **Confidence:** Confirmed by source inspection or isolated probe as described below.
`ble/client.py:350-364` returns `ok=True` immediately after command transport write; `:258-259` merely logs `action_save_status`. `server/app.py:873-875` then sets deployed=True, and `frontend/src/store/bleStore.ts:136-139` announces learned action.
Safe reproduction: manager mode='ble', connected=True, fake send accepts packets but sends no response. `save_action(...,user_confirmed=True)` still returns True. Rejected name/overwrite, robot-side validation failure, or lost response produce the same UI success.
Remedy: register correlated response future before send; wait for successful action_save_status, report rejection/timeout and only then award deployment.

### C06 — BLE response waiters are installed after commands can already receive responses

**Severity:** High. **Priority:** P1. **Confidence:** Confirmed by source inspection or isolated probe as described below.
`ble/sync_runner.py:91-105` sends execute then calls wait; `ble/client.py:279-285` creates started event only afterwards. Chat similarly sends at `:369` before registering future at `:378-380`.
Safe reproduction: invoke `_on_notify` with started request_id='fast' then `_wait_for_started('fast',.001)`: returns False despite status='started'. A send callback delivering immediate response reproduces transport ordering. No real BLE testing performed.
Impact: intermittent false timeout and stop of a robot that did start; fast chat reply lost.
Remedy: generate request ID/register waiter before first transport write, cleanup on every terminal path and preserve terminal execution state rather than overwriting with running.

### C07 — Project import merges prior project movements instead of replacing them

**Severity:** Medium. **Priority:** P2. **Confidence:** Confirmed by source inspection or isolated probe as described below.
`server/app.py:762` uses setdefault; imports only overwrite encountered IDs. Reproduction: import valid bundle A with movement `fromA`, then valid bundle B with no movements. B reports `movements=[]`, yet GET `/api/movements?profile_id=custom_assembly` still lists `fromA`.
Impact: cross-project contamination; stale movements may target changed robot geometry/pins. Custom compile and New also retain backend custom movements.
Remedy: parse/validate entire bundle into temporary workspace, atomically replace custom assembly+movement collection; explicit New reset contract.

### C08 — First imported custom profile is missing from frontend profile metadata

**Severity:** Medium. **Priority:** P2. **Confidence:** Confirmed by source inspection or isolated probe as described below.
`frontend/src/components/layout/Header.tsx:75-78` resets assembly and selects custom profile but never calls registerCustomProfile/loadPresets. `labStore.ts:90-103` does not fetch/update profile summary; `KeyframeModal.tsx:15-18` derives all editable joints from missing summary.
Reproduction: fresh UI, import a valid servo project before ever compiling a custom profile. Backend contains custom assembly; frontend profiles still only two presets, custom selector has no option and editor has no joint columns/zero pose. Source confirmed; this import scenario was not exercised in the browser.
Remedy: return/register imported profile summary or refresh presets before selecting custom.

### C09 — Export Project uses builder assembly even while a preset is active and omits loaded builtin movements

**Severity:** Medium. **Priority:** P2. **Confidence:** Confirmed by source inspection or isolated probe as described below.
`frontend/src/components/layout/Header.tsx:53-60` always passes assemblyStore. Startup builder assembly has empty name (`assemblyStore.ts:28`), while active profile is spider. Export at startup sends empty name, rejected by backend schema. After naming builder, export can save wrong/empty robot while current viewport shows preset. Only origin=custom movements included.
Remedy: explicit project state for active assembly and chosen movement revisions; export that state atomically and make export selection visible.

### C10 — Detach loses world transform for rotated parents

**Severity:** Medium. **Priority:** P2. **Confidence:** Confirmed by source inspection or isolated probe as described below.
`frontend/src/store/assemblyStore.ts:266-278` adds parent translations without rotating offsets or composing quaternions.
Safe store reproduction: parent position [1,0,0], quaternion z=90deg, child local position [1,0,0]. Before detach expected world [1,1,0]; result [2,0,0], child quaternion remains identity instead of parent world rotation.
Remedy: compose full world matrices/quaternions through parent chain before reparenting, account for servo rotor attachment frame too.

### C11 — Configurable timestep is ignored by model compilation, producing incomplete 'complete' runs

**Severity:** Medium. **Priority:** P2. **Confidence:** Confirmed by source inspection or isolated probe as described below.
`builder/mjspec_compiler.py:144` always sets 0.002s; `mcp_server/tools.py:230-236` calculates control substeps from configurable timestep rather than actual model timestep.
Reproduction: configure_simulation({'timestep_s':.01}), run spider_walk_forward. Default intended duration ~0.415s; result reports complete=True at sim_time_s=.084 because 42 control loops each perform one actual 2ms step.
Remedy: compile using configured timestep, or reject non-fixed values; calculate elapsed/substeps from model.opt.timestep and run until actual required simulation duration.

### C12 — MCP target-only runs bypass configured resource caps

**Severity:** Medium. **Priority:** P2. **Confidence:** Confirmed by source inspection or isolated probe as described below.
`mcp_server/tools.py:246-249` executes up to 300000 substeps in one call without `supervisor.check_limits`; only movement branch checks limits. Output accounting is also never called by consumers.
Reproduction: configure max_sim_time_s=.11, run_simulation(profile_id='pi0_spider',steps=1000) returns ok=True and sim_time_s=2.0. No stress workload used.
Remedy: step in bounded chunks with cancellation/time/output supervision and reject over-cap requested duration; avoid blocking MCP event loop for long runs.

### C13 — Frontend servo calibration accepts values backend rejects

**Severity:** Medium. **Priority:** P2. **Confidence:** Confirmed by source inspection or isolated probe as described below.
`frontend/src/lib/calibration.ts:9-16` allows -180..180, broad pulse limits and fractional integer fields; backend `schemas/assembly.py:82-90` requires -90..90, center ±45, tighter per-field pulses and integer speed. 360 stop pulse/max_rad_s constraints also differ.
Reproduction: calibrationError('mg90s_180',{angle_min_deg:-180,angle_center_deg:0,angle_max_deg:180,pulse_min_us:500,pulse_center_us:1500,pulse_max_us:2500,speed_percent:80}) returns null; adding succeeds locally, Save & Compile returns 422.
Remedy: shared schema/generated validation or mirror every backend bound and integer rule, provide creation-time field errors.

### C14 — Validation errors become unhandled 500s and package import mutates before complete validation

**Severity:** Medium. **Priority:** P2. **Confidence:** Confirmed by source inspection or isolated probe as described below.
`server/app.py:591-601` builds MovementDocument after request validation; SaveMovementRequest lacks nonempty-track/initial-pose validation. `:756-769` parses assembly/movements outside exception handler and mutates state before later entries validated/compiled.
Reproduction: POST /api/movements with only valid id,label,profile_id returns 500; ZIP containing manifest={} and robot.nml.json={} also returns 500 (not user error). A malformed later movement can leave partially replaced project state.
Remedy: validate canonical documents within request boundary; catch validation/compile errors as 4xx; stage all import parsing and compilation then atomically commit.

### C15 — Live cylinders/capsules rotate 90 degrees relative to physics

**Severity:** Medium. **Priority:** P2. **Confidence:** Confirmed by source inspection or isolated probe as described below.
`RobotScene.tsx:76-81` uses Three.js Y-axis cylinder/capsule geometry. Builder tree applies X=pi/2 correction (`:250-265`), but live bodies branch (`:235-243`) directly renders PrimitiveMesh without correction. MuJoCo geom long axis is Z.
Reproduction: asymmetric cylinder/capsule under preset/import live snapshot: geometry axis differs from builder and physical model. Source branch comparison confirms.
Remedy: apply local primitive geometry-axis correction inside PrimitiveMesh consistently across branches.

### C16 — Untrusted Host and cross-origin WebSocket connections can read local workspace telemetry

**Severity:** Medium. **Priority:** P2. **Confidence:** Confirmed by source inspection or isolated probe as described below.
`src/ninja_motion_lab/server/app.py:438-450` installs HTTP CORS but no Host validation/authentication; `:886-890` accepts WebSocket before checking Origin. `server/ws_stream.py:22-24` accepts every socket. This is confirmed unauthorized-origin data access in an isolated app, not a demonstrated hardware exploit.
Safe reproduction (`/private/tmp/nml-security-probes.py`): TestClient GET `/api/health` with `Host: attacker.example:8765` and `Origin: https://attacker.example` returned 200/ok (no Access-Control-Allow-Origin header); websocket_connect `/ws/sim` using those headers received sim_snapshot/pi0_spider. The corresponding attacker-origin HTTP preflight for JSON POST `/api/sim/control` returned **400**, so HTTP CORS does block ordinary cross-origin JSON fetch. Browser websocket origin checks are absent from this server; text messages currently do not implement commands.
Curl-like read-only reproduction (against a disposable server only):
```sh
curl -i http://127.0.0.1:8765/api/health -H 'Host: attacker.example:8765' -H 'Origin: https://attacker.example'
curl --http1.1 -i --max-time 2 http://127.0.0.1:8765/ws/sim -H 'Host: attacker.example:8765' -H 'Origin: https://attacker.example' -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ=='
```
These curl forms document equivalent requests; actual performed verification used isolated TestClient, not live server. A browser-origin WebSocket should be rejected before acceptance for untrusted origins. Missing Host validation additionally leaves a DNS-rebinding defense gap, but successful rebinding/browser local-network permission bypass and hardware mutation were **not** demonstrated.
Remedy: validate allowed loopback Host+port, validate websocket Origin before accept, and consider a session-bound random capability for privileged local actions. Preserve explicit dev-port origins. Classify P2 for confirmed telemetry exposure; assess higher severity only after a separate bounded threat model confirms privileged route reachability.

### C17 — Movement contract-check allows pins absent from robot and silently ignores wrong servo modes

**Severity:** High. **Priority:** P1. **Confidence:** Confirmed by source inspection or isolated probe as described below.
`server/app.py:568-602` validates global movement schema but never joins pins against selected assembly; `schemas/movement.py:37-45,71-75` only checks GPIO20..27. `engine/trajectory.py:85,90-91,112` silently drops pins not matching expected servo mode. `server/app.py:393-419` exports original steps regardless of assigned pins.
Safe reproduction (`/private/tmp/nml-extra-probes.py`): compile custom robot with positional GPIO20 only; save movement targeting GPIO21=45. Save returns 200/contract_checked=True; loaded scheduler sample returns only `{20:0.0}`; export returns 200 and Python contains `21:45.0`. Separately positional step GPIO20=45 on a GPIO20 continuous servo yields `{20:0.0}` instead of validation failure. Thus simulation omits a command that export can send to a different configured physical channel. All probes used disposable in-process state, no robot.
Remedy: assembly-aware validator before save/load/run/export: require referenced pins exist, track type matches servo control mode, and angle/speed targets obey servo-specific calibration. Return actionable 422; do not grant evidence for dropped channels.

### C18 — Continuous-servo diagnostics subtract angular velocity from angle

**Severity:** Medium. **Priority:** P2. **Confidence:** Confirmed by source inspection or isolated probe as described below.
`engine/runtime.py:125-130` stores actuator velocity command in `_last_targets_rad`, then `:186-189` compares that target to qpos (angle), reports both as radians and folds difference into RMSE. This invalidates 360-mode tracking metrics and frontend degree sliders that read observed position.
Safe reproduction: one continuous servo, step_physics({20:5.0},substeps=10): target_rad=5.0 actually means **5 rad/s**, observed_rad=.03463 is qpos angle, rmse_rad=4.96537. Actual qvel was 2.81209 rad/s, so speed error should be about 2.18791 rad/s, not reported mixed-unit error.
Remedy: expose control mode and separate target/observed velocity fields and qvel-based velocity RMSE; keep angle metrics for positional channels. Make frontend controls mode-specific.

### C19 — Output byte budget is declared but never enforced

**Severity:** Medium. **Priority:** P2. **Confidence:** Confirmed by source inspection or isolated probe as described below.
`engine/supervisor.py:39-45` implements record_output_bytes, but repository search finds no consumer calls. `mcp_server/tools.py:256-293` stores and returns result regardless of configured budget; browser websocket output likewise not accounted.
Safe reproduction: max_output_bytes=1025, normal spider_walk_forward run returns ok=True; serialized get_result response was **1890 bytes**, exceeding budget. No large/stress output generated.
Remedy: account encoded output at result/log/frame emission, bound retention and fail/truncate clearly at configured cap. Clarify whether budget applies per job, workspace retention or transport and test that definition.

### C20 — BLE link loss never transitions connection to unknown/disconnected state

**Severity:** High. **Priority:** P1. **Confidence:** Confirmed by source inspection or isolated probe as described below.
`ble/client.py:180` constructs BleakClient without disconnect callback. `status_dict` (`:102-123`) uses cached `connected`; send_command (`:263-277`) checks cached flag/handle only, not client.is_connected. Physical Test UI expects lost/unknown execution status (`frontend/src/components/simulate/RightPanel.tsx:53-55`) but backend never emits either.
Safe reproduction: manager mode=ble, connected=True; attach fake client with is_connected=False. status_dict still reports connected=True. Source confirms no lifecycle callback or poll updates it. Actual BLE disconnect not tested.
Impact: disconnected link can remain shown compatible/ready/running; Stop failure leaves stale connection status, safety guidance for Unknown—Link Lost never appears. No claim was made that this automatically restarts motors.
Remedy: register disconnect callback and marshal state update onto owning event loop; cancel pending waiters, set Unknown—Link Lost if execution was active, stop simulation, block mirror/run/reconnect auto-resume until explicit fresh preflight.


### C21 — Unknown movement is accepted as a successful simulation load

**Severity:** Medium. **Priority:** P2. **Confidence:** Confirmed by isolated API probe.

`src/ninja_motion_lab/server/app.py:614-620` loads the requested ID without rejecting a missing movement; the loader resolves it at `:195`. A probe with an unknown ID returned 200 with duration zero and no scheduler. Users and API clients can believe the requested movement loaded when it did not. Return a clear 404 and preserve the previous valid state; test unknown profile and movement IDs.

### C22 — MCP cancellation changes a record without stopping a running job

**Severity:** Medium. **Priority:** P2. **Confidence:** Confirmed by source inspection.

`src/ninja_motion_lab/mcp_server/tools.py:223-249` runs the simulation synchronously, while `:316-321` merely sets a job's status to cancelled. A caller cannot use this as a preemptive stop and may relabel a completed job. Move work to cancellable jobs, check a cancellation token between bounded steps, and preserve terminal states; test cancellation while running and after completion.

### C23 — Archive size and checksum coverage are not enforced

**Severity:** Medium. **Priority:** P2. **Confidence:** Confirmed implementation gap; resource exhaustion is a risk, not a demonstrated exploit.

`src/ninja_motion_lab/server/app.py:748-752` reads the upload in full; `exporters/package_io.py:124-147` reads entries into memory without size or count limits and verifies only checksums present in an optional map. The C14 isolated probe supplied an empty manifest and reached later validation, demonstrating missing checksum enforcement; no stress archive was run. Large archives can exhaust memory, and an unchecked member can evade the advertised integrity check. Bound upload, expanded size and entry count before extraction; require and verify complete manifest coverage and reject duplicates.

### C24 — Imported model and asset entries are not restored

**Severity:** Medium. **Priority:** P2. **Confidence:** Confirmed by source inspection; asset round-trip not browser tested.

`src/ninja_motion_lab/server/app.py:748-775` uses the assembly and movement entries, then recompiles; it does not consume imported `model.xml` or assets. The README describes these archive entries (`README.md:440-443`), and the phase 5 gate requires a second-machine identical round-trip. Models depending on those entries cannot be assumed to survive import. Define supported asset semantics, validate and restore required entries or explicitly reject unsupported bundles, and verify a clean-machine round-trip.

### C25 — 360° export does not consume the configured PWM calibration

**Severity:** High. **Priority:** P1. **Confidence:** Source omission confirmed; real device effect unverified.

The server passes a set of continuous-servo pins and a confirmation flag to the exporter (`src/ninja_motion_lab/server/app.py:340-361`), not each servo's stop pulse or spin polarity. The resulting real-world effect depends on Pi0 calibration and has not been tested on hardware. A user may believe the values entered in MotionLab govern the exported motion. Specify and verify the Pi0 calibration contract, carry or validate the needed values, and block physical use until calibration compatibility is established.

### U04 — The keyframe editor cannot author continuous-servo velocity tracks

**Severity:** Medium. **Priority:** P2. **Confidence:** Confirmed by source inspection.

The editor clamps cells to positional degrees (`frontend/src/components/movements/KeyframeModal.tsx:43-45`) and preserves existing velocity segments without offering creation (`:76-82`), whereas the manual describes 360° export (`README.md:204`). A user can configure a continuous servo yet cannot author its velocity track in this editor. Add mode-specific velocity and duration editing with validation, or clearly identify the missing authoring workflow in the manual.

## Validation executed

From `NinjaMotionLab/`, the audit ran `.venv/bin/python -m pytest -q` (26 passed), `.venv/bin/ruff check src tests` (passed), `.venv/bin/ruff format --check src tests` (41 files already formatted), and `.venv/bin/mypy src` (success, 33 source files). From `NinjaMotionLab/frontend/`, `npm test -- --reporter=dot` passed seven tests, and `npm run lint` and `npm run typecheck` passed. `npm run build -- --outDir /private/tmp/nml-audit-build-261125` passed TypeScript and Vite (619 modules, 12.18 s); its four generated JS/CSS files were byte-identical to the served `frontend/dist` files. These passing checks do not cover the reproduced failures above. The isolated probes used fake transport callbacks and FastAPI TestClient; no physical robot was operated.

## Prioritized action plan

1. **Contain physical risks (P1):** make stop independent of client broadcast, validate live mirror requests and device compatibility, correlate BLE acknowledgements before reporting success, and register response waiters before sending. Test failure, timeout, disconnect, and stop paths with deterministic transport and slow-client fakes; qualify on physical hardware only under an approved hardware test plan.
2. **Restore evidence integrity (P1):** bind simulation to immutable movement and assembly revisions, reload the correct scheduler, use explicit passing criteria, and correct the evidence badges and deployment transitions. Test a falling run, edited revision, rejected device action, and export separately.
3. **Make project and simulation workflows reliable (P1/P2):** render custom robot physics and consistent primitive axes; fix import replacement, profile registration, export selection, transform composition, and atomic validation. Add end-to-end tests covering new, import, edit, simulate, export, and reimport.
4. **Enforce simulation and data contracts (P2):** honor timestep and resource limits, align frontend/backend validation, validate movement targets against the assembly and calibration, and define continuous-servo telemetry and export semantics. Exercise boundary and malformed-input cases.
5. **Close qualification gates:** execute and record the release-platform, browser, accessibility, performance, BLE, and archive-portability checks specified in the plan; document failures and unresolved risks before release. Correct user-facing claims to match observed behavior.

## Limitations

A passing mock or local test does not establish physical safety, wireless reliability, cross-platform compatibility, or real-world sim-to-real accuracy. The existing full-stack pytest calls the BLE scan endpoint and may have attempted local adapter discovery before falling back to mock; this was identified after the suite ran. No physical robot was connected or moved. The planned reference-host performance, second-machine portability, and operating-system-specific BLE qualifications require separate evidence; do not infer their completion from the current-host test results. Source inspection identifies failure paths but cannot establish their frequency in real use.

## File-level review coverage

Inventory is file-level, not a claim every branch was exhaustively verified. Backend Python semantic discovery uses Serena; only Python language server was activated, so TypeScript used exact file reads. Production app files unchanged.

## Backend source

| File | Review method / focus |
|---|---|
| `src/ninja_motion_lab/__init__.py` | Package export/re-export inventory; no substantial runtime logic |
| `src/ninja_motion_lab/ble/__init__.py` | Package export/re-export inventory; no substantial runtime logic |
| `src/ninja_motion_lab/ble/chunker.py` | Serena overview + focused/full exact read; reviewed owning flow |
| `src/ninja_motion_lab/ble/client.py` | Serena overview + BleManager body; connection/events/ACKs/mirror; fake transport probes C04/C05/C06 |
| `src/ninja_motion_lab/ble/sync_runner.py` | Serena overview + focused/full exact read; reviewed owning flow |
| `src/ninja_motion_lab/builder/__init__.py` | Package export/re-export inventory; no substantial runtime logic |
| `src/ninja_motion_lab/builder/catalog.py` | Serena overview/constants; servo dimensions and physics parameters cross-checked against frontend |
| `src/ninja_motion_lab/builder/mjspec_compiler.py` | Serena overview + compile_assembly body + focused servo subspec; timestep, axes, attachments, mesh path |
| `src/ninja_motion_lab/builder/tree_validator.py` | Serena overview + focused/full exact read; reviewed owning flow |
| `src/ninja_motion_lab/cli.py` | Serena overview + focused/full exact read; reviewed owning flow |
| `src/ninja_motion_lab/engine/__init__.py` | Package export/re-export inventory; no substantial runtime logic |
| `src/ninja_motion_lab/engine/checkpoints.py` | Serena overview + focused/full exact read; reviewed owning flow |
| `src/ninja_motion_lab/engine/runtime.py` | Serena overview + full body; preview vs integration, telemetry, fall state, checkpoints |
| `src/ninja_motion_lab/engine/supervisor.py` | Serena overview + focused/full exact read; reviewed owning flow |
| `src/ninja_motion_lab/engine/trajectory.py` | Serena overview + focused/full exact read; reviewed owning flow |
| `src/ninja_motion_lab/exporters/__init__.py` | Package export/re-export inventory; no substantial runtime logic |
| `src/ninja_motion_lab/exporters/package_io.py` | Serena overview + focused/full exact read; reviewed owning flow |
| `src/ninja_motion_lab/exporters/pi0_exporter.py` | Serena overview + exact file; timing/easing/180 and 360 output and gates |
| `src/ninja_motion_lab/exporters/pi0_importer.py` | Serena overview + focused/full exact read; reviewed owning flow |
| `src/ninja_motion_lab/mcp_server/__init__.py` | Package export/re-export inventory; no substantial runtime logic |
| `src/ninja_motion_lab/mcp_server/config_gen.py` | Serena overview + focused/full exact read; reviewed owning flow |
| `src/ninja_motion_lab/mcp_server/server.py` | Serena overview + create_mcp_server body; all tool registrations, context lifetime |
| `src/ninja_motion_lab/mcp_server/tools.py` | Serena overview + LabToolContext body; bounded runs/config/evidence/staging; isolated MCP probes C11/C12 |
| `src/ninja_motion_lab/presets/__init__.py` | Serena overview; preset generation structure, profile-summary/load/asset functions; counts verified in tests |
| `src/ninja_motion_lab/schemas/__init__.py` | Package export/re-export inventory; no substantial runtime logic |
| `src/ninja_motion_lab/schemas/assembly.py` | Serena overview + exact file; geometry/GPIO/calibration bounds |
| `src/ninja_motion_lab/schemas/movement.py` | Serena overview + exact file; normalization and evidence boundaries |
| `src/ninja_motion_lab/schemas/package.py` | Serena overview + focused/full exact read; reviewed owning flow |
| `src/ninja_motion_lab/schemas/profile.py` | Serena overview + focused/full exact read; reviewed owning flow |
| `src/ninja_motion_lab/schemas/simulation.py` | Serena overview + focused/full exact read; reviewed owning flow |
| `src/ninja_motion_lab/server/__init__.py` | Package export/re-export inventory; no substantial runtime logic |
| `src/ninja_motion_lab/server/app.py` | Serena overview + full create_app/WorkspaceState bodies; endpoint/state transitions; isolated TestClient probes C01/C03/C07/C11/C14 |
| `src/ninja_motion_lab/server/ws_stream.py` | Serena overview + focused/full exact read; reviewed owning flow |

## Frontend source

| File | Review method / focus |
|---|---|
| `frontend/src/App.tsx` | Exact source read; data/interaction/call-site review |
| `frontend/src/api/client.ts` | Exact source read; data/interaction/call-site review |
| `frontend/src/api/types.ts` | Exact source read; data/interaction/call-site review |
| `frontend/src/components/build/BuildPanel.tsx` | Exact source read; data/interaction/call-site review |
| `frontend/src/components/build/Inspector.tsx` | Exact source read; data/interaction/call-site review |
| `frontend/src/components/build/PrimitiveModal.tsx` | Exact source read; data/interaction/call-site review |
| `frontend/src/components/build/ServoModal.tsx` | Exact source read; data/interaction/call-site review |
| `frontend/src/components/build/SnapModal.tsx` | Exact source read; data/interaction/call-site review |
| `frontend/src/components/layout/Header.tsx` | Exact source read; data/interaction/call-site review |
| `frontend/src/components/layout/Toasts.tsx` | Exact source read; data/interaction/call-site review |
| `frontend/src/components/movements/ExportPi0Modal.tsx` | Exact source read; data/interaction/call-site review |
| `frontend/src/components/movements/KeyframeModal.tsx` | Exact source read; data/interaction/call-site review |
| `frontend/src/components/movements/MovementsPanel.tsx` | Exact source read; data/interaction/call-site review |
| `frontend/src/components/movements/OpenMovementModal.tsx` | Exact source read; data/interaction/call-site review |
| `frontend/src/components/simulate/BleModals.tsx` | Exact source read; data/interaction/call-site review |
| `frontend/src/components/simulate/RightPanel.tsx` | Exact source read; data/interaction/call-site review |
| `frontend/src/components/ui/Modal.tsx` | Exact source read; data/interaction/call-site review |
| `frontend/src/components/ui/icons.tsx` | Exact source read; data/interaction/call-site review |
| `frontend/src/components/ui/primitives.tsx` | Exact source read; data/interaction/call-site review |
| `frontend/src/components/viewport/RobotScene.tsx` | Exact source read; data/interaction/call-site review |
| `frontend/src/components/viewport/Viewport.tsx` | Exact source read; data/interaction/call-site review |
| `frontend/src/hooks/useShortcuts.ts` | Exact source read; data/interaction/call-site review |
| `frontend/src/hooks/useSimSocket.ts` | Exact source read; data/interaction/call-site review |
| `frontend/src/lib/assembly.ts` | Exact source read; data/interaction/call-site review |
| `frontend/src/lib/calibration.ts` | Exact source read; data/interaction/call-site review; executable calibration boundary probe |
| `frontend/src/lib/units.ts` | Exact source read; data/interaction/call-site review |
| `frontend/src/main.tsx` | Exact source read; data/interaction/call-site review |
| `frontend/src/store/assemblyStore.ts` | Exact source read; data/interaction/call-site review; executable pure store detach probe |
| `frontend/src/store/bleStore.ts` | Exact source read; data/interaction/call-site review |
| `frontend/src/store/labStore.ts` | Exact source read; data/interaction/call-site review |
| `frontend/src/store/uiStore.ts` | Exact source read; data/interaction/call-site review |
| `frontend/src/styles/design-system.css` | Structural selector/search review (breakpoints, overflow, focus, reduced motion); live visual QA is reported separately |
| `frontend/src/styles/layout.css` | Structural selector/search review (breakpoints, overflow, focus, reduced motion); live visual QA is reported separately |
| `frontend/src/test/app.test.tsx` | Exact source read; data/interaction/call-site review; Vitest executed |
| `frontend/src/test/setup.ts` | Exact source read; data/interaction/call-site review; Vitest executed |

## Tests/config/entry scripts

| File | Coverage |
|---|---|
| `tests/ble_mock/test_chunker_and_mock_rehearsal.py` | pytest executed; test inventory/assertion review (fullstack, package, compiler and MCP bodies specifically read) |
| `tests/integration/test_fullstack_e2e.py` | pytest executed; test inventory/assertion review (fullstack, package, compiler and MCP bodies specifically read) |
| `tests/integration/test_pi0_presets_and_api.py` | pytest executed; test inventory/assertion review (fullstack, package, compiler and MCP bodies specifically read) |
| `tests/mcp/test_mcp_stdio_and_config.py` | pytest executed; test inventory/assertion review (fullstack, package, compiler and MCP bodies specifically read) |
| `tests/unit/test_checkpoints_and_package.py` | pytest executed; test inventory/assertion review (fullstack, package, compiler and MCP bodies specifically read) |
| `tests/unit/test_mjspec_compiler.py` | pytest executed; test inventory/assertion review (fullstack, package, compiler and MCP bodies specifically read) |
| `tests/unit/test_pi0_timing_easing.py` | pytest executed; test inventory/assertion review (fullstack, package, compiler and MCP bodies specifically read) |
| `tests/unit/test_schemas_and_gpio.py` | pytest executed; test inventory/assertion review (fullstack, package, compiler and MCP bodies specifically read) |
| `pyproject.toml` | Exact config/script read; installs not executed |
| `frontend/package.json` | Exact config/script read; installs not executed |
| `frontend/vite.config.ts` | Exact config/script read; installs not executed |
| `frontend/eslint.config.js` | Exact config/script read; installs not executed |
| `frontend/tsconfig.json` | Exact config/script read; installs not executed |
| `install.sh` | Exact config/script read; installs not executed |
| `install.ps1` | Exact config/script read; installs not executed |
| `run.sh` | Exact config/script read; installs not executed |
| `run.ps1` | Exact config/script read; installs not executed |

## Exclusions and limits

- Bundled STL binary geometry not exhaustively inspected; preset counts and compiler paths verified. Static icon delivery exercised by existing API tests.
- frontend/dist generated output was not edited; existing tests verified asset serving and a separate temporary production build was compared with it.
- Lockfiles/dependencies not edited. No live provider or robot execution.
- Existing fullstack pytest internally invokes BLE scan; adapter discovery may have been attempted before test-body inspection identified it. Mock is the only connected device in tests.
- Browser interaction and visual/layout QA are reported separately.
- Findings and test outcomes are recorded above.
