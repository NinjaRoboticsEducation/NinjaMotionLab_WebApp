# Ninja Motion Lab — Tutorial & UI Update Documentation (261206)

**Date:** 2026-12-06  
**Scope:** Multi-track interactive tutorials (**Build Demo**, **Movements Demo**, **Physical Test Demo**), simulated physical **Ninja Spider** BLE workflow, strict demo data isolation, and Header / ViewCube UI refinements.

---

## 1. Tutorial Content

### 1.1 Overview & Shared Demo Robot Model

Ninja Motion Lab now provides three guided, live interactive tutorials accessible from the **Tutorial ▾** menu in the application header. Rather than duplicating application features, every tutorial drives the real MotionLab stores, panels, modals, simulation engine, and BLE endpoints directly.

All three demos operate on the same canonical 8-servo quadruped model:

| Property | Specification |
| --- | --- |
| **Robot Name** | `Pi0 Spider Custom` |
| **Isolated Profile ID** | `demo_pi0_spider` |
| **Part Count** | 18 parts (`10` primitives + `8` MG90S `180°` servos) |
| **Kinematic Structure** | Root chassis (`spider_chassis`, 72×72×36 mm, 95 g) → top cover (`spider_top_shell`, 64×64×16 mm, 25 g) + 4 symmetric 2-DOF legs (hip servo → femur box on `horn_mount` → 90°-pitched foot servo → tibia capsule on `horn_mount`) |
| **GPIO Mapping (BCM 20–27)** | FL Hip `25` / FL Foot `24` · RL Hip `20` / RL Foot `21` · RR Hip `23` / RR Foot `22` · FR Hip `27` / FR Foot `26` |
| **Demo Movement** | `demo_spider_wave` (**Spider Wave Greeting**): 4-step sequence lifting the front-left foot (`G24 +45°`), bracing the other three feet (`−8°`), sweeping the front-left hip (`+15° → −30° → +35°`), and returning smoothly to neutral (`0°`) |

#### Interactive Controls Shared Across All Three Demos
Every tutorial renders inside the non-blocking bottom dock (`SpiderTutorialDeck`), leaving the 3D viewport and side drawers fully usable:
- **Live Target Highlighting:** Active buttons, tabs, dropdowns, and inputs display a pulsing focus ring (`.is-tutorial-target`) guiding users to the exact control needed for the current sub-step.
- **Hands-On Modal Helpers:** Relevant modals (`PrimitiveModal`, `ServoModal`, `SnapModal`, `Inspector`, `KeyframeModal`, `ConfirmRunModal`, `SaveActionModal`) display an inline `.tutorial-helper` bar with 1-click prefill buttons (e.g., **Fill Specs**, **Fill 4-Step Wave**, **Fill Name**) while still letting the user inspect and submit each real form manually.
- **Live Sub-Step Checklists & Completion Detection:** Each step evaluates live Zustand store state and marks sub-checks complete automatically whether performed manually or via **Run Step**.
- **Playback Controls:** `← Back`, `Next →`, **Run Step** (executes the current step live), **Auto-Play All / Pause Auto-Play** (paced step-by-step walkthrough), **Replay from Scratch**, **Steps (n/total)** jump index, **Restart**, Minimize (`−`), and **Exit Demo** (`×`).

---

### 1.2 Build Demo (12 Steps)

**Purpose:** Teaches users how to construct, wire, parent, inspect, and compile an 8-servo quadruped robot completely from scratch using the **Build** drawer.

**Workflow & Step-by-Step Guide:**

| Step | Phase | Title | MotionLab Feature Demonstrated |
| --- | --- | --- | --- |
| 1 | Setup | Name Your Custom Pi0 Spider | Build drawer + `Robot Name` input (`Pi0 Spider Custom`) |
| 2 | Chassis | Add the Main Chassis Box | `Add Part → Box` (`PrimitiveModal`) + `Inspector` root positioning |
| 3 | Chassis | Add & Snap the Top Shell | `Add Part → Box` + `Snap To` (`spider_chassis_top`) + `Parts` hierarchy |
| 4 | Leg 1 (FL) | Mount Front-Left Hip Servo (GPIO 25) | `Add 180° Servo` (`ServoModal` GPIO 20–27 allowlist) + `Snap To` + `+45°` yaw |
| 5 | Leg 1 (FL) | Attach Front-Left Femur to Servo Horn | `Add Part → Box` + `Snap To` servo `horn_mount` rotating output shaft |
| 6 | Leg 1 (FL) | Mount Front-Left Foot Servo (GPIO 24) | `Add 180° Servo` (showing GPIO 25 locked) + `90°` X-axis pitch for vertical lift |
| 7 | Leg 1 (FL) | Attach Front-Left Tibia Foot (Capsule) | `Add Part → Capsule` + `horn_mount` attachment for smooth ground contact |
| 8 | Legs 2–4 | Build Rear-Left Leg (GPIO 20 & 21) | Full 4-part mirrored leg sub-assembly at `(−38, +38, −4)` mm, yaw `135°` |
| 9 | Legs 2–4 | Build Rear-Right Leg (GPIO 23 & 22) | Full 4-part mirrored leg sub-assembly at `(−38, −38, −4)` mm, yaw `−135°` |
| 10 | Legs 2–4 | Build Front-Right Leg (GPIO 27 & 26) | Full 4-part mirrored leg sub-assembly at `(+38, −38, −4)` mm, yaw `−45°` |
| 11 | Verify & Compile | Inspect Hierarchy & Edit Gizmos | `Parts` table review (18 parts, 8/8 GPIOs) + `Move (W)` / `Rotate (E)` / `Undo` |
| 12 | Verify & Compile | Save, Compile & Test Your 8-Servo Spider | `Save & Compile` (compiled to isolated `demo_pi0_spider`) → opens right panel |

**Live Status Strip:** Displays an 8-cell **GPIO 20–27** wiring tracker that lights up green as each servo pin is assigned.

---

### 1.3 Movements Demo (8 Steps)

**Purpose:** Guides users through the complete movement authoring, kinematic preview, physics verification, diagnostics inspection, and Raspberry Pi Zero export workflow on **Pi0 Spider Custom**.

**Bootstrap:** Launching **Movements Demo** automatically builds the deterministic 18-part **Pi0 Spider Custom** assembly (`buildDemoSpiderAssembly()`), compiles it into `demo_pi0_spider`, and opens the **Movements** drawer.

**Workflow & Step-by-Step Guide:**

| Step | Phase | Title | MotionLab Feature Demonstrated |
| --- | --- | --- | --- |
| 1 | Profile | Inspect the Pi0 Spider Custom Profile | `Movements` drawer, `Robot profile` selector, joint count, and four-tier Evidence badges |
| 2 | Pose Preview | Pose the Spider with Live Joint Sliders | `Diagnostics → Pose` sliders (`mj_forward` instant kinematics on `G24` & `G25`) |
| 3 | Authoring | Open the Movement Keyframe Editor | `Edit Keyframes` button → `KeyframeModal` structure (ID, speeds `S/M/F`, scrub bar) |
| 4 | Authoring | Author & Save “Spider Wave Greeting” (4 Steps) | `KeyframeModal` 4-step table (`Fill 4-Step Wave` helper or manual entry) + `Save Movement` (`demo_spider_wave`) |
| 5 | Simulate | Play Kinematic Pose Preview | Right drawer `Simulate → Pose preview` + transport `Play` (`Space`) |
| 6 | Simulate | Run Full Physics Simulation | Right drawer `Simulate → Physics run` + `Play` → promotes evidence to `Sim: passed` |
| 7 | Diagnostics | Inspect Diagnostics Result & Joint Telemetry | `Diagnostics → Result` tab (Base XYZ, Quat WXYZ, Tilt, `Upright` badge, RMSE, per-joint Target vs Observed table) |
| 8 | Export | Preview & Export Pi0 Deployment Files | `Export Pi0` modal previewing `.pi0.json` and standalone `.pi0.py` artifacts |

**Live Status Strip:** Displays an interactive 8-stage workflow pipeline (`Profile → Pose Preview → Authoring → Authoring → Simulate → Simulate → Diagnostics → Export`).

---

### 1.4 Physical Test Demo (8 Steps)

**Purpose:** Teaches the end-to-end physical hardware testing and safety workflow using the existing **Physical Test** panel and BLE endpoints without requiring physical hardware.

**Bootstrap:** Launching **Physical Test Demo** compiles `demo_pi0_spider`, ensures `demo_spider_wave` (**Spider Wave Greeting**) exists in the isolated demo profile, and opens both **Movements** and **Physical Test** drawers.

**Workflow & Step-by-Step Guide:**

| Step | Phase | Title | MotionLab Feature Demonstrated |
| --- | --- | --- | --- |
| 1 | Safety Gate | Review Passing Physics Run Before Hardware | `Review Passing Run` (verifies `Sim: passed` stability evidence before hardware testing) |
| 2 | Discovery | Scan BLE to Discover “Ninja Spider” | `Scan BLE` (`POST /api/ble/scan` with `demo_mode: true`) discovers simulated **Ninja Spider** |
| 3 | Connect | Connect to “Ninja Spider” & Verify GPIO Pins | Device dropdown → `Connect` → header shows `BLE: Ninja Spider` and `✓ GPIO pins compatible` |
| 4 | Live Sync | Stream Live Poses with Live Pose Mirror | `Live Pose Mirror` toggle + `Diagnostics → Pose` slider streaming live pose packets over BLE |
| 5 | Lockstep Run | Confirm & Run Movement on “Ninja Spider” | `Run on Robot` → mandatory `ConfirmRunModal` safety check → 3D twin + Ninja Spider lockstep run |
| 6 | Safety | Verify Hardware-First Emergency Stop (E-STOP) | Red `Stop` button (`Esc`) dispatching BLE `stop` before halting local simulation playback |
| 7 | NinjaAgent | Teach Action & Chat with NinjaAgent over BLE | `Save to NinjaAgent` (`SaveActionModal`, `spider_wave`) + `NinjaAgent Chat` prompt (`"Wave hello!"`) |
| 8 | Wrap Up | Disconnect Safely & Keep Demo Isolated | `Disconnect` cleanly releases the simulated BLE session |

---

### 1.5 Simulated Physical “Ninja Spider” BLE Connection

To let users experience real BLE scanning, discovery, pin verification, lockstep runs, E-STOP, action teaching, and NinjaAgent chat without a physical Raspberry Pi Zero robot:

- **Device Identity (`server/ble.ts`):**
  - `id`: `'demo-ninja-spider'`
  - `name`: `'Ninja Spider'`
  - `address`: `'B8:27:EB:4A:9C:12'`
  - `rssi`: `-38` dBm
  - `is_mock`: `false` (presents as a physical BLE robot so the UI exercises `mode: 'ble'`, `Run on Robot`, `BLE: Ninja Spider` header badge, and real GPIO pin verification rather than offline mock rehearsal)
- **Demo-Scoped Discovery:** `POST /api/ble/scan` accepts `{ demo_mode?: boolean }`. `BleManager.scan(demoMode)` **only** includes **Ninja Spider** when `demoMode === true` (which `RightPanel` and `tutorialStore` pass exclusively during **Physical Test Demo**). Regular scans outside demo mode never return **Ninja Spider**.
- **Full Protocol Simulation:** Supports `connect` (with GPIO 20–27 `pin_check`), `mirrorPose`, `runLockstep` (synchronized with the simulation engine), `stop` (hardware-first E-STOP), `saveAction`, `chat` (contextual Ninja Spider replies), and `disconnect`.

---

### 1.6 Demo Data Isolation Architecture

All demo models, compiled profiles, custom demo movements, and simulated BLE devices are strictly isolated from regular user data and Robot Profiles:

```text
Regular User Workspace                         Isolated Demo Sandbox
───────────────────────────────────────        ─────────────────────────────────────────
• Profiles: pi0_spider, pi0_humanoid,          • Profile ID: demo_pi0_spider
            custom_assembly (if built)           ("Pi0 Spider Custom")
• Regular BLE Scan: mock-pi0 (+ real BLE)      • Demo BLE Scan: + demo-ninja-spider
• Saved snapshot on demo entry:                • Demo Movements: scoped to demo_pi0_spider
  { assembly, profileId, movementId,           • On Exit / Close Demo:
    projectName }                                1. Disconnect demo-ninja-spider (if active)
                                                 2. bleStore.clearDemoDevices()
                                                 3. labStore.removeProfile('demo_pi0_spider')
                                                 4. Restore assembly, profileId, movementId,
                                                    and header projectName
```

**Isolation Enforcement Layers:**
1. **Backend Profile Listing (`server.ts`):** `DEMO_PROFILE_ID = 'demo_pi0_spider'` is explicitly excluded from `state.listProfileSummaries()`, so `GET /api/presets` and `POST /api/project/new` never expose demo profiles to regular Robot Profiles.
2. **Scoped Demo Compilation (`server.ts` & `client.ts`):** `POST /api/builder/compile?target=demo` compiles into `demo_pi0_spider` without modifying or overwriting the user's `custom_assembly`.
3. **Scoped Demo BLE Discovery (`server/ble.ts` & `bleStore.ts`):** `demo-ninja-spider` only appears when `demo_mode: true` is sent during **Physical Test Demo**, and `bleStore.clearDemoDevices()` strips it immediately upon leaving the demo.
4. **Frontend Defense-in-Depth (`MovementsPanel.tsx`):** When `!tutorialVisible`, the `Robot profile` `<select>` explicitly filters out `demo_pi0_spider`.
5. **Workspace Snapshot & Restore (`tutorialStore.ts`):** Entering any demo captures `{ assembly, profileId, movementId, projectName }`. Exiting (`closeTutorial()`) disconnects the simulated BLE device, clears demo devices, removes `demo_pi0_spider` from `labStore.profiles`, and restores the user's exact pre-demo workspace.

---

## 2. User Interface Updates

1. **Header “Tutorial ▾” Dropdown Menu:**
   - Replaced the single **Spider Guide** button in `Header` with an always-accessible **Tutorial ▾** dropdown (`TutorialMenu.tsx`) offering **Build Demo**, **Movements Demo**, and **Physical Test Demo**, plus **Exit Demo & Restore Workspace** while a demo is active.
   - Uses a `position: fixed` popover anchored via `getBoundingClientRect()` so `.header { overflow: hidden }` never clips the menu, with Escape and click-outside dismissal.
   - Removed the duplicate **Spider Guide** button from `BuildPanel`.
   - Removed automatic demo launch on initial page mount (`App.tsx`) so the app opens cleanly in regular user mode.
2. **Header Profile Label Removal & Dynamic Project Name:**
   - Removed the static top-left active profile badge (`.header__profile`, previously showing `Pi0 Spider`) next to the **Ninja Motion Lab** logo/title.
   - Updated the top-right **Project** input (`projectName`) so it displays the active robot's name whenever the user saves/compiles a newly created robot (`BuildPanel` → `Save & Compile`) or opens/selects a robot profile (`MovementsPanel` / `labStore.selectProfile`), while preserving `'First Project'` on initial startup and `New Project` reset.
3. **ViewCube 90° Rotation Behavior & Icon Orientation:**
   - Updated the ViewCube's left curved arrow (`viewcube__orbit-l`, `rollL`) to rotate the 3D view **90° counter-clockwise** (`Math.PI / 2` azimuth step) and the right curved arrow (`viewcube__orbit-r`, `rollR`) to rotate the 3D view **90° clockwise**, with updated tooltips and ARIA labels.
   - Extracted camera orbit math into a pure helper (`frontend/src/lib/camera.ts`).
   - Rotated the left curved arrow SVG icon **45° counter-clockwise** (`transform: rotate(-45deg)`) and the right curved arrow SVG icon **45° clockwise** (`rotate: 45deg`, preserving its horizontal `scaleX(-1)` mirror) for cleaner visual alignment around the ViewCube.
4. **Interactive Tutorial Deck & Modal Helpers:**
   - Generalized `SpiderTutorialDeck` to adapt its header kicker, summary badge, and bottom status strip per track (GPIO 20–27 strip for Build Demo; 8-stage clickable workflow pipeline strip for Movements Demo and Physical Test Demo).
   - Added `.tutorial-helper` callout bars inside `KeyframeModal` (**Fill 4-Step Wave**), `ConfirmRunModal` (safety gate hint), and `SaveActionModal` (**Fill Name**).
   - Added live target highlight rings (`.is-tutorial-target`) to Build, Movements, Simulate, and Physical Test controls with compositor-only opacity animation and `prefers-reduced-motion` support.

---

## 3. Code and File Changes

### 3.1 Added Files

| File | Purpose |
| --- | --- |
| `frontend/src/lib/spiderTutorial.ts` | Defines shared tutorial types, demo constants (`DEMO_PROFILE_ID`, `DEMO_SPIDER_DEVICE_ID`, `DEMO_MOVEMENT_ID`), the 12-step **Build Demo** (`SPIDER_TUTORIAL_STEPS`), deterministic `buildDemoSpiderAssembly()` (18-part, 8-servo `Pi0 Spider Custom`), and `createDemoWaveMovement()`. |
| `frontend/src/lib/demoTutorials.ts` | Defines the 8-step **Movements Demo** (`MOVEMENTS_TUTORIAL_STEPS`), 8-step **Physical Test Demo** (`PHYSICAL_TEST_TUTORIAL_STEPS`), `TUTORIAL_TRACK_META`, and `getStepsForTrack()`. |
| `frontend/src/lib/camera.ts` | Pure `rotateCameraOffset()` helper implementing 30° directional orbit and 90° CCW/CW ViewCube azimuth rotations in MuJoCo Z-up coordinates. |
| `frontend/src/store/tutorialStore.ts` | Multi-track Zustand store managing active demo track, step index, auto-play scheduler, live step action runners, `demo_pi0_spider` bootstrapping, and workspace snapshot/restore (`assembly`, `profileId`, `movementId`, `projectName`). |
| `frontend/src/hooks/useActiveTutorialTarget.ts` | Reactive hooks (`useTutorialEvalContext`, `useTutorialGuidance`) evaluating live sub-checks, active highlight targets, and modal prefill guidance across all 3 tracks. |
| `frontend/src/components/tutorial/TutorialMenu.tsx` | Accessible fixed-position **Tutorial ▾** dropdown menu in the Header for launching Build, Movements, and Physical Test demos or exiting demo mode. |
| `frontend/src/components/tutorial/SpiderTutorialDeck.tsx` | Non-blocking interactive step deck supporting all 3 tracks with checklists, specs, GPIO 20–27 strip, workflow pipeline strip, and Auto-Play / Run Step controls. |
| `frontend/src/test/spiderTutorial.test.tsx` | Vitest suite covering the Tutorial dropdown menu, all 12 Build Demo steps, all 8 Movements Demo steps, all 8 Physical Test Demo steps with simulated Ninja Spider, modal helpers, and demo isolation / workspace restore. |
| `DevelopmentDoc/MotionLab_Update_261206.md` | This update documentation covering tutorial workflows, UI refinements, and code/file traceability. |

### 3.2 Modified Files

| File | Summary of Changes |
| --- | --- |
| `server/ble.ts` | Added simulated physical **Ninja Spider** (`demo-ninja-spider`, `B8:27:EB:4A:9C:12`, RSSI `−38 dBm`) gated strictly behind `scan(demoMode === true)` with full `connect`, GPIO pin check, `mirrorPose`, `runLockstep`, `stop`, `saveAction`, and `chat` support. |
| `server.ts` | Added `DEMO_PROFILE_ID = 'demo_pi0_spider'`, excluded it from `listProfileSummaries()`, supported `POST /api/builder/compile?target=demo`, and forwarded `demo_mode` on `POST /api/ble/scan`. |
| `frontend/src/api/client.ts` | Extended `api.compile(assembly, target?: 'demo')` and `api.bleScan(demoMode?: boolean)`. |
| `frontend/src/store/bleStore.ts` | Updated `scan(demoMode = false)` and added `clearDemoDevices()` to remove `demo-ninja-spider` when leaving demo mode. |
| `frontend/src/store/labStore.ts` | Added `demo_pi0_spider` handling in `selectProfile`, added `removeProfile(id)` for demo cleanup, and added `syncProjectName` option (default `true` for user-driven profile opens, `false` for silent initial load/reset). |
| `frontend/src/App.tsx` | Mounted `SpiderTutorialDeck`, removed auto-launch on mount, added `movements-tab` highlight support, and kept `'First Project'` default on `confirmNew` reset. |
| `frontend/src/components/layout/Header.tsx` | Replaced **Spider Guide** button with `<TutorialMenu />`, removed top-left `.header__profile` badge, and preserved imported `.nml.zip` project names. |
| `frontend/src/components/build/BuildPanel.tsx` | Removed redundant **Spider Guide** button, routed Build Demo compiles to `api.compile(assembly, 'demo')`, updated header `projectName` on successful `Save & Compile`, and wired tutorial highlights/hooks. |
| `frontend/src/components/build/Inspector.tsx` | Added inline Build Demo `.tutorial-helper` target pose apply control and highlight ring. |
| `frontend/src/components/build/PrimitiveModal.tsx` | Added 1-click **Fill Specs** `.tutorial-helper` for Build Demo primitives (chassis, top shell, femurs, tibias). |
| `frontend/src/components/build/ServoModal.tsx` | Added 1-click **Fill Specs** `.tutorial-helper` for Build Demo 180° servos (GPIO 20–27). |
| `frontend/src/components/build/SnapModal.tsx` | Added 1-click **Fill Snap** `.tutorial-helper` for Build Demo parent/site attachments. |
| `frontend/src/components/movements/MovementsPanel.tsx` | Filtered `demo_pi0_spider` out of regular Robot Profiles outside demo mode, synced `diagTab` with `tutorialStore`, synced `projectName` when opening Movements from default state, and added tutorial target highlights and slider/export hooks. |
| `frontend/src/components/movements/KeyframeModal.tsx` | Supported `demo_pi0_spider` assembly lookup and added **Fill 4-Step Wave** `.tutorial-helper` for Movements Demo. |
| `frontend/src/components/simulate/RightPanel.tsx` | Passed `demoMode` to `scan()` during Physical Test Demo, highlighted Simulate & Physical Test tutorial targets, and wired manual completion hooks (Play, Review Passing Run, Stop, Chat, Disconnect). |
| `frontend/src/components/simulate/BleModals.tsx` | Added Physical Test Demo `.tutorial-helper` guidance and completion hooks to `ConfirmRunModal` and `SaveActionModal`. |
| `frontend/src/components/viewport/Viewport.tsx` | Rendered `builderAssembly` when `profileId === 'demo_pi0_spider'`, wired `rotateCameraOffset` for 90° CCW/CW ViewCube buttons, and updated accessible labels/tooltips. |
| `frontend/src/components/ui/primitives.tsx` | Added optional `highlight?: boolean` prop to `IconTile` and `EdgeTab` to render `.is-tutorial-target`. |
| `frontend/src/styles/layout.css` | Added CAD styles for `.tutorial-menu`, `.tutorial-dock`, `.tutorial-card`, `.tutorial-gpio`, `.tutorial-pipeline`, `.tutorial-helper`, `.is-tutorial-target`, and 45° icon rotations on `.viewcube__orbit-l svg` and `.viewcube__orbit-r svg`. |
| `frontend/src/test/app.test.tsx` | Added unit tests verifying header profile badge removal, dynamic `Project` name updates on profile open, and exact 90° CCW/CW `rotateCameraOffset` math. |

### 3.3 Removed Files

- **None.** All existing MotionLab components, stores, and endpoints were preserved and reused.

---

## 4. Verification Summary

- **Unit & Component Tests:** `npm --prefix frontend test -- --run` — **24 / 24 passed** (`app.test.tsx`: 17 tests, `spiderTutorial.test.tsx`: 7 tests).
- **TypeScript & Production Build:** `tsc --noEmit` + `vite build` — **Succeeded**.
- **Linting:** ESLint (`frontend/src`) — **0 errors, 0 warnings**.
- **Live Server API Checks (`http://127.0.0.1:3000`):** Verified `GET /api/presets` excludes `demo_pi0_spider`, regular `POST /api/ble/scan` excludes `demo-ninja-spider`, and `POST /api/ble/scan` with `{"demo_mode": true}` discovers, connects, chats with, and cleanly disconnects from simulated **Ninja Spider**.
