<p align="center">
  <img src="DevelopmentDoc/UIDesign/Icon/MotionLabLogo.png" alt="Ninja Motion Lab Logo" width="84" height="84" />
</p>

<h1 align="center">Ninja Motion Lab</h1>

<p align="center">
  <strong>Build custom 3D robots, test movements under real-world gravity and motor limits, and run them safely on your NinjaRobotPi0.</strong>
</p>

<p align="center">
  <a href="#2-quick-start-guide">Quick Start</a> •
  <a href="#3-hardware-and-software-requirements">Requirements</a> •
  <a href="#4-ninjamotionlab-features-and-function-manual">User Manual</a> •
  <a href="#5-bluetooth-connection-ninjarobotpi0">Bluetooth &amp; Pi0</a> •
  <a href="#6-mcp-server-tools-using-ai-coding-assistants">AI Assistants (MCP)</a> •
  <a href="#7-appendix">Troubleshooting &amp; Reference</a>
</p>

---

## 1. What is Ninja Motion Lab?

**Ninja Motion Lab** is a standalone desktop-and-browser robotics studio built for students, makers, educators, and developers working with **NinjaRobotPi0** (and custom Raspberry Pi Zero robots).

Instead of guessing servo angles on a physical robot and risking stripped gears or tip-overs, Ninja Motion Lab gives you a complete, safe workflow:

1. **Design in 3D:** Snap together rigid body shapes (`Box`, `Sphere`, `Capsule`, `Cylinder`) and virtual MG90S servo motors (`180°` positional joints or `360°` continuous wheels) right in your browser.
2. **Test with Real Physics:** Run your movements inside **MuJoCo** (a high-precision 3D physics engine that simulates real-world gravity, floor friction, inertia, and motor torque limits) before touching real hardware.
3. **Practice & Run Safely on Hardware:** Rehearse on a built-in **Mock device** (virtual robot), then connect over **BLE** (Bluetooth Low Energy — low-power wireless communication) to run movements in lockstep on a physical `NinjaRobotPi0` with automatic pin safety checks and an instant emergency stop.
4. **Share or Automate:** Bundle an entire robot and its movements into one portable `.nml.zip` file to share with classmates, or connect AI coding tools like Claude Code, OpenAI Codex, and Google Antigravity using **MCP** (Model Context Protocol — a standard bridge that lets AI assistants run local tools safely).

```mermaid
flowchart LR
  A["1. Idea & Parts"] --> B["2. 3D Build (Shapes + MG90S Servos)"]
  B --> C["3. Save & Compile (MuJoCo Physics Engine)"]
  C --> D["4. Pose Preview & Physics Run (Gravity + Limits)"]
  D -->|"Pass / Tune Keyframes"| E["5a. Share Bundle (.nml.zip) or Export (.pi0.json / .pi0.py)"]
  D -->|"Verify Safety"| F["5b. Mock Rehearsal -> Bluetooth Run on NinjaRobotPi0"]
```

---

## 2. Quick Start Guide

You do **not** need Node.js, C++ compilers, or manual Python configuration. The web studio comes pre-built, and the installer sets up an isolated Python 3.12 environment automatically using `uv` (a fast standalone Python package manager).

### Step 1: Install (One-Time Setup)

Open a terminal inside the `NinjaMotionLab` folder and run the installer for your computer:

**macOS / Linux:**

```bash
chmod +x install.sh run.sh
./install.sh
```

**Windows (PowerShell):**

```powershell
.\install.ps1
```

> [!TIP]
> The installer creates a self-contained `.venv` folder with **MuJoCo 3.10.0**, **FastAPI**, **Bleak** (cross-platform Bluetooth library), and the **MCP server**. Nothing is installed globally onto your system.

### Step 2: Launch the Studio

**macOS / Linux:**

```bash
./run.sh
```

**Windows (PowerShell):**

```powershell
.\run.ps1
```

After about one second, your default browser opens automatically to **`http://127.0.0.1:8765`**, displaying the Ninja Motion Lab 3D studio.

### Useful Command-Line Shortcuts

| Task | macOS / Linux | Windows (PowerShell) |
| :--- | :--- | :--- |
| Launch UI & open browser | `./run.sh` | `.\run.ps1` |
| Start server without opening browser | `./run.sh --headless` | `.\run.ps1 -Headless` |
| Use a different port (e.g., `8770`) | `./run.sh serve --port 8770` | `.\run.ps1 serve --port 8770` |
| Generate AI assistant MCP configs | `./run.sh --setup-mcp` | `.\run.ps1 -SetupMcp` |
| Validate a `robot.nml.json` file | `./run.sh validate path/to/robot.nml.json` | `.\run.ps1 validate path\to\robot.nml.json` |
| Run a headless physics simulation | `./run.sh simulate --preset pi0_spider --movement spider_walk_forward` | `.\run.ps1 simulate --preset pi0_spider --movement spider_walk_forward` |
| Export `.pi0.json` and `.pi0.py` | `./run.sh export --preset pi0_spider --movement spider_walk_forward --out-dir exports` | `.\run.ps1 export --preset pi0_spider --movement spider_walk_forward --out-dir exports` |

---

## 3. Hardware and Software Requirements

### Computer Requirements

| Platform | Minimum / Tested Spec | Notes |
| :--- | :--- | :--- |
| **Apple Silicon Mac** | M1 / M2 / M3 / M4, 8 GB+ RAM, macOS 13+ | Smooth 3D rendering and fast physics simulation |
| **Intel Mac (Mac mini)** | Intel Core i5, 16 GB RAM, macOS 12+ | Tested reference machine for studio + headless MuJoCo |
| **Windows PC** | Windows 10 / 11 (64-bit), 8 GB+ RAM | Uses PowerShell (`.\install.ps1` / `.\run.ps1`) |
| **Linux PC** | Ubuntu 22.04+ / Debian / Fedora (x86_64 or arm64), 8 GB+ RAM | Needs `curl` for setup; `bluez` required only for Bluetooth |

### Browser & Optional Hardware Requirements

| Component | Requirement | Why It's Needed |
| :--- | :--- | :--- |
| **Web Browser** | Modern Chrome, Edge, Safari, or Firefox with **WebGL** (3D browser graphics) enabled | Renders the interactive Three.js 3D viewport |
| **Disk Space** | ~600 MB free space | Stores the isolated Python 3.12 `.venv` and MuJoCo 3.10.0 |
| **Bluetooth Adapter** *(Optional)* | Built-in or USB **BLE 4.0+** (Bluetooth Low Energy) | Only needed when connecting to a physical `NinjaRobotPi0` |
| **Physical Robot** *(Optional)* | `NinjaRobotPi0` powered by external 5V servo supply + common ground | Required for live hardware runs (you can use **Mock device** without hardware) |

---

## 4. NinjaMotionLab Features and Function Manual

### Visual Tour of the User Interface

Ninja Motion Lab uses a distraction-free, dark studio layout where the 3D robot canvas fills the workspace and tool drawers slide out cleanly from the left and right edges.

<p align="center">
  <img src="DevelopmentDoc/UIDesign/NinjaMotionLab.png" alt="Ninja Motion Lab 3D Viewport Overview" width="820" />
</p>

| Area | Where to Find It | What It Does |
| :--- | :--- | :--- |
| **1. Top Header Bar** | Top edge (`40 px` bar) | Shows the Ninja Motion Lab logo, active robot profile pill, project buttons (`New` resets cleanly to `Pi0 Spider`, `Import .nml.zip` validates and replaces the custom workspace, `Export .nml.zip` bundles custom builds or active presets, `Undo`, `Redo`), editable `Project` name, and live connection badge (`Local Ready`, `Offline`, `Mock Rehearsal`, `BLE: <device>`, or `Unknown — Link Lost`). |
| **2. 3D Viewport & ViewCube** | Center canvas & top-right corner | Interactive 3D studio floor (`X` = Red, `Y` = Green, `Z` = Blue/Up). Click the `TOP / FRONT / RIGHT` **ViewCube** faces, use the orbit/roll arrows, click the center dot to reset the camera, or toggle **Perspective / Orthographic** view with the small cube button. |
| **3. Left Edge Tabs (`Build` / `Movements`)** | Left edge | Click **`Build`** to open the 3D robot builder, or **`Movements`** to pick profiles, edit keyframes or `360°` velocity segments, inspect telemetry, and export Pi0 scripts. |
| **4. Right Edge Tab (`Physical Test`)** | Right edge | Opens the **`Simulate`** transport controls (`Pose preview` vs `Physics run`) and **`Physical Test`** panel (Mock rehearsal, Bluetooth scan/connect, MCP staged **Approve / Reject** cards, Lockstep run, Live Pose Mirror, and NinjaAgent Chat). |
| **5. Blue-Header Popup Dialogs** | Centered over canvas | Clean modal windows with high-contrast inputs for adding shapes, configuring servos on GPIO pins `20–27`, snapping parts, editing `180°` keyframes and `360°` velocity segments, and confirming physical runs. |

#### Build Studio vs. Simulate & Diagnostics Views

| Build Mode (`Build` Drawer + `Sphere` Popup) | Movements & Physical Test Mode |
| :---: | :---: |
| ![Ninja Motion Lab Build View](DevelopmentDoc/UIDesign/NinjaMotionLab-Build-revised.png) | ![Ninja Motion Lab Simulate View](DevelopmentDoc/UIDesign/NinjaMotionLab-Simulate.png) |

---

### Flow 1: Building Your Own 3D Robot

Use the **`Build`** drawer on the left to assemble a custom robot from scratch and compile it into the physics engine.

1. **Name Your Robot:** Type a name in the **`Robot Name`** field (for example, `My Custom Bot`). If left blank when clicking **`Save & Compile`**, an inline validation message highlights and focuses the field.
2. **Add Body Shapes (`Add Part`):**
   - Click **`Add Sphere`**, **`Add Capsule`**, **`Add Box`**, or **`Add Cylinder`**.
   - In the popup dialog, enter an optional **Name**, dimensions in **`mm`** (millimeters), **Weight** in **`g`** (grams), and pick a **Color**, then click **`OK`**.
3. **Add Servo Motors (`Add 180° Servo` or `Add 360° Servo`):**
   - Clicking either servo tile opens the mandatory **Servo Creation Popup** (`Add 180° Servo` or `Add 360° Servo`).
   - **Servo model:** Choose **`MG90S 180° positional`** (for legs, hips, arms, or heads that hold angles between `-90°` and `+90°`) or **`MG90S 360° continuous`** (for wheels that spin continuously).
   - **Pi0 servo pin (BCM GPIO 20–27):** Pick one of the 8 available Raspberry Pi pins (`GPIO 20`–`27`). Each tile displays its physical 40-pin header number (`Header #38`, `#40`, etc.) and automatically marks already-used pins as **`In use`**.
   - **Identity & mounting:** Give the joint a clean name (e.g., `left_hip` or `wheel_left`) and choose **Mounting sign** (`+1` or `−1`) to flip its rotation direction if mounted mirrored.
   - **Calibration (pre-filled, editable):** Review or customize angle limits (`-90°` to `+90°`), integer PWM pulse widths in microseconds (`us`), integer `Speed %` (for `180°`), or `Stop pulse` (`1350–1650 us`), `Max speed` (`> 0.5` to `20 rad/s`), and `Spin polarity` (`+1` / `−1` for `360°`). The modal checks all numeric bounds inline before creation so invalid values are caught immediately.
   - Click **`Create Servo`**.
4. **Position & Connect Parts (`Edit Part` & `Inspector`):**
   - Select any part in the 3D viewport or in the **`Part | Snap To`** table.
   - Switch 3D gizmo modes using the tiles or keyboard shortcuts: **`Select`** (`Q`), **`Move`** (`W`), **`Rotate`** (`E`), **`Scale`** (`R`).
   - Fine-tune exact **Position** (`mm`), **Rotation** (`deg`), **Size** (`mm`), **Weight** (`g`), or **Color** in the **`Inspector`** panel.
   - Click **`Snap To`** (`S`) to attach the selected part onto a parent part's mount site (such as `top`, `bottom`, `front`, `back`, `left`, `right`, `center`, or a servo's `horn_mount`, `mount_bottom`, `mount_side_L`, `mount_side_R`). Once snapped, moving the parent moves its attached children automatically!
   - Use **`Detach`** (`D`) to unparent a part while preserving its full world position and rotation (even when detached from a rotated parent or servo `horn_mount`), **`Delete`** (`Delete` / `Backspace`) to remove a part and its attached children, or **`Undo`** (`Cmd/Ctrl+Z`) / **`Redo`** (`Cmd/Ctrl+Shift+Z`).
5. **Compile for Physics:** Click **`Save & Compile`** at the bottom of the Build panel. Ninja Motion Lab validates your part hierarchy and GPIO pins, compiles the robot into MuJoCo, automatically places your custom robot cleanly on the studio floor (`z = 0`) so it won't drop from mid-air or start clipped underground, and loads it for simulation. During simulation playback, your custom robot renders its live MuJoCo body and rotor poses in 3D just like built-in presets.

> [!IMPORTANT]
> Every servo in Ninja Motion Lab must use a unique **BCM GPIO pin from `20` to `27`**. That guarantees your virtual robot matches the real wiring of `NinjaRobotPi0` and never collides with the robot's buzzer or OLED/LCD display pins.

---

### Flow 2: Simulating & Designing Robot Movements

Open the **`Movements`** drawer on the left and the **`Physical Test`** drawer on the right (which houses **`Simulate`** at the top).

1. **Choose a Robot Profile:**
   - **`Pi0 Spider`**: 8-DoF (8 independently moving joints) quadruped robot with **20 built-in movements**.
   - **`Pi0 Humanoid`**: 8-DoF biped robot with **37 built-in movements**.
   - **Your Custom Robot**: Appears automatically after you click **`Save & Compile`** in `Build`.
2. **Select or Open a Movement:**
   - Pick any movement from the movement list (labeled **`Pi0 built-in movements`**, **`Movements`**, or **`Custom movements`** depending on the active robot and saved tracks), or click **`Open movement ID`** and type/choose an ID such as `spider_walk_forward`.
3. **Choose Simulation Mode (`Simulate` section):**
   - **`Pose preview`**: Instantly positions `180°` joints at each target angle without gravity or collisions—great for quickly checking joint angles and keyframe posture.
   - **`Physics run`**: Runs the full MuJoCo physics simulation with gravity, floor contact, friction, inertia, exact calibrated `±90°` joint ranges, and realistic MG90S torque/speed limits across `Pi0 Spider`, `Pi0 Humanoid`, and custom `MG90S` robots. *(Note: open-loop biped walking sequences such as `humanoid_walk_forward` can still tip over under real gravity without balance feedback—which is exactly what `Physics run` is designed to reveal before you test on hardware!)*
4. **Control Playback:**
   - Use the transport buttons: **`▶` Play** (`Space`), **`▶▶` Step** (step forward), **`⏸` Pause** (`Space`), **`⊖` Cancel**, and **`↺` Reset** (back to initial pose).
   - Watch the progress bar and live **`Simulated`** vs **`Wall`** clock readout.
5. **Read Diagnostics & Evidence Badges:**
   - **`Pose` tab:** Drag any `180°` positional joint slider (`-90°` to `+90°`) for instant pose preview (and live streaming to your robot when `Live Pose Mirror` is enabled). Any `360°` continuous servo appears as **`360° continuous (velocity-controlled)`** rather than a degree slider.
   - **`Result` tab:** Inspect **`Base (m)`** (`X`, `Y`, `Z` position in meters), **`Rotation WXYZ`**, **`Tilt`** (in radians), stability badge (**`Upright`** or **`Fell over`**), **`Saturated`** actuator warnings (motors hitting torque limits), **`RMSE`** (positional Root-Mean-Square tracking error in `rad` for `180°` servos), **`Vel RMSE`** (velocity tracking error in `rad/s` for `360°` continuous servos), failure reason banners if a run failed stability checks, and the per-joint **`Joint | Target | Observed`** table (`rad` for positional joints; `rad/s` for `360°` continuous servos).
   - **Four-Tier Evidence Badges (Exact State Transitions):** Track how thoroughly a movement has been verified against the exact SHA-256 hashes of your current robot assembly and movement:
     - `Contract` (`checked` / `unchecked`): Validated against `nml.movement/1.0`, GPIO `20–27` allowlist, matching assembly servo pins and control modes (`180°` steps vs `360°` velocity segments), calibrated angle bounds, and schedule compilation.
     - `Sim` (`untested` / `tested` / `passed` / `failed`): Completing a bounded MuJoCo `Physics run` records `Sim: tested` for the current robot + movement hashes. **`Sim: passed`** (required for **`Review Passing Run`** to pass) is awarded **only** when the run finishes upright (`fell_over: false`), stays within the tilt limit (`max_tilt_rad <= fall_tilt_threshold_rad`), and has finite telemetry. If the robot tips over or fails stability checks, the badge displays **`Sim: failed`** instead. Editing the robot or saving a movement updates the hashes, reloads the simulation scheduler cleanly, and resets `Sim`, `Physical`, and `Deployed`.
     - `Physical` (`validated` / `unvalidated`): Recorded **only** via explicit physical hardware trial sign-off (`POST /api/movements/{id}/physical-validation`, which requires `Sim: passed` for the current robot + movement hashes)—**never** automatically by `Mock device` rehearsal.
     - `Deployed` (`yes` / `no`): Set **only** after a live physical `NinjaRobotPi0` BLE **`Run on Robot`** completes or **`Save to NinjaAgent`** receives a device `action_save_status` acknowledgement—**never** from offline `.pi0.json` / `.pi0.py` file downloads or Mock rehearsal.
6. **Create or Edit Movements (`Edit Keyframes`):**
   - Click **`Edit Keyframes`** to open the **Movement Keyframe Editor** and set **`Movement ID`** and **`Label`**.
   - **For `180°` positional servos:** Drag **`Pose scrub`** or click **`Preview`** on any row to preview that step in 3D, pick step speeds (**`S (Slow)`**, **`M (Medium)`**, **`F (Fast)`**), enter joint angles (`-90°` to `+90°`), and use **`+ Add Step`** or **`Remove`**.
   - **For `360°` continuous servos:** Author **360° Velocity Segments** directly in the editor—set **`Duration (ms)`** (`1`–`600000 ms`) and normalized wheel speeds (**`-1.0` to `+1.0`**, with a live **`rad/s`** preview calculated from each servo's `max_rad_s`), and use **`+ Add Velocity Segment`** or **`Remove`**.
   - Click **`Save Movement`** to validate the tracks against your active robot, reload the simulation scheduler immediately, and update the movement list.
7. **Export for Standalone Pi0 Use (`Export Pi0`):**
   - Click **`Export Pi0`** to open **Export for NinjaRobotPi0**, then click **`Generate Export`**.
   - Download **`.pi0.json`** (standard Pi0 movement pack for `180°` positional servos) and **`.pi0.py`** (deterministic `SafeExecutor` Python script with `check_stop()` and `move_pins`).
   - If your robot includes `360°` continuous-rotation servos, check **`I have calibrated 360° continuous stop pulses on real hardware`** before generating; `.pi0.json` is omitted for `360°` tracks, and Motion Lab generates a gated **`.pi0.py`** script using your configured `stop_pulse_us`, `spin_polarity`, and `max_rad_s` along with a companion `servo_calibration_json` (`servo.json` mapping where `center_pulse = stop_pulse_us`).

---

### Flow 3: Sharing Robots & Starting Fresh (`.nml.zip` & `New`)

You can share either a **custom robot** or an active **built-in preset** (`Pi0 Spider` / `Pi0 Humanoid`)—together with its movements and 3D assets—as one portable **`.nml.zip`** bundle.

- **Export a Bundle (`Export .nml.zip`):** Click **`Export .nml.zip`** in the Top Header Bar. Your browser downloads `<ProjectName>.nml.zip` containing your active robot assembly (`robot.nml.json`), compiled physics model (`model.xml`), movements, any STL mesh `assets/*`, a 3D preview image (`preview.png`), and complete SHA-256 integrity checksums (`manifest.json`).
- **Import a Bundle (`Import .nml.zip`):** Click **`Import .nml.zip`** in the Top Header Bar and select any `.nml.zip` file. Ninja Motion Lab enforces archive size and entry caps (`25 MiB` compressed, `64 MiB` uncompressed, `256` entries), verifies full SHA-256 checksum coverage for every file, blocks unsafe paths or symlinks, restores `assets/*` and validates `model.xml`, compiles the robot, and atomically replaces the custom workspace so old project movements never leak in.
- **Start a Fresh Workspace (`New`):** Click **`New`** in the Top Header Bar to stop playback, clear any custom assembly, custom movements, and custom assets, and return cleanly to `Pi0 Spider` (`First Project`).

---

## 5. Bluetooth Connection (`NinjaRobotPi0`)

Ninja Motion Lab connects directly to `NinjaRobotPi0` over **BLE** (Bluetooth Low Energy) — and includes a built-in **Mock device** so you can rehearse every physical workflow safely before powering on real hardware.

```mermaid
sequenceDiagram
  actor User
  participant UI as "Ninja Motion Lab UI"
  participant Pi0 as "NinjaRobotPi0 (or Mock Device)"
  User->>UI: "Click Scan BLE & Connect"
  UI->>Pi0: "Request robot_info (pins + peripherals)"
  Pi0-->>UI: "GPIO pins + Buzzer/Display config"
  UI->>UI: "Show ✓ GPIO pins compatible badge"
  User->>UI: "Click Run on Robot -> Confirm initial pose"
  UI->>Pi0: "Upload SafeExecutor .pi0.py (CRC32 chunks)"
  Pi0-->>UI: "execution_status: started"
  UI->>UI: "Start synchronized MuJoCo 3D playback"
  User->>UI: "Click Stop (or press Esc) anytime"
  UI->>Pi0: "Immediate stop command (before UI broadcast)"
```

### Step 1: Practice Safely with `Mock device · Offline rehearsal`

1. Open the **`Physical Test`** drawer on the right.
2. Leave the device selector on **`Mock device · Offline rehearsal`** and click **`Connect`**. The top-right status pill turns **`Mock Rehearsal`** and displays **`✓ GPIO pins compatible`**.
3. Click **`Review Passing Run`** to verify your movement has a passing physics run (`Sim: passed` for the current robot and movement). If the robot fell over or hasn't been tested yet, Motion Lab alerts you and switches to `Physics run`.
4. Click **`Run mock test`**, check **`Initial pose verified — clear to run`** in the confirmation popup, and click **`Run mock test`** to watch the full lockstep rehearsal in the log and 3D viewport.
5. Try **`Live Pose Mirror`**, **`Save to NinjaAgent`**, and **`NinjaAgent Chat`** in mock mode to learn every button before using a physical robot. *(Mock rehearsal intentionally never marks `Physical: validated` or `Deployed: yes`.)*

### Step 2: Connect to a Physical `NinjaRobotPi0`

1. Power on your `NinjaRobotPi0` and ensure Bluetooth is enabled on your computer.
2. In **`Physical Test`**, click **`Scan BLE`**.
3. Select your `NinjaRobotPi0` from the dropdown and click **`Connect`**.
4. **Automatic Safety Pin & Calibration Check:** As soon as it connects, Ninja Motion Lab queries the robot's hardware configuration and verifies:
   - All required servo pins are configured within **GPIO `20–27`**.
   - None of your servo pins collide with the Pi0 **buzzer (`GPIO 18`)** or **display (`DC 14`, `RST 15`, `BLK 12`)**.
   - If your movement uses **`360°` continuous servos**, the Pi0's reported `center_pulse` must match each servo's configured `stop_pulse_us` before live BLE execution is allowed.
   - If you see **`✓ GPIO pins compatible`**, you are cleared to test. If you see **`✗ Pin conflict`**, physical execution and `Live Pose Mirror` stay disabled until the pin mismatch is resolved.

### Step 3: Run, Mirror, Teach, Approve & Stop

| Feature | How to Use It | What Happens |
| :--- | :--- | :--- |
| **Review Passing Run** | Click **`Review Passing Run`** before testing on hardware. | Verifies `Sim: passed` is true for the active robot + movement hashes. If the run tipped over (`fell_over`), alerts you with the failure reasons and prompts you to fix and re-run `Physics run`. |
| **Lockstep Sequence Sync (`Run on Robot`)** | Click **`Run on Robot`**, verify the robot's resting pose, check **`Initial pose verified — clear to run`**, and confirm. | Pre-registers the response listener, uploads `.pi0.py` in CRC32-verified BLE chunks (`<= 500 B` per packet), waits for `execution_status: started`, plays the 3D MuJoCo twin in lockstep, and sets **`Deployed: yes`** on real BLE completion. |
| **Live Pose Mirror** | Toggle **`Live Pose Mirror`** on, then open `Movements` → `Diagnostics` → **`Pose`** and drag any `180°` joint slider. | Strictly validates finite angles within `[-90°, +90°]` and servo calibration bounds, allows only `180°` positional pins assigned to the active robot (blocking `360°` wheels and unmapped pins), checks device pin compatibility, and streams compact `move_pins(...)` packets. |
| **Teach NinjaAgent (`Save to NinjaAgent`)** | Click **`Save to NinjaAgent`**, enter an **Action** name (e.g., `happy_dance`), optionally check **Overwrite**, and click **`Teach Action`**. | Uploads the movement via BLE `save_action` and waits for the Pi0's **`action_save_status`** acknowledgement before reporting success or setting **`Deployed: yes`**. |
| **MCP Staged Confirmation Cards** | When an AI assistant stages a physical test or `save_action` via MCP, look at the **`Physical Test`** drawer. | Displays an **`MCP Staged Physical Test`** or **`MCP Staged Save Action`** card from the shared `.nml_state/staged_ble.json` queue with **`Approve`** and **`Reject`** buttons so **you** explicitly confirm or decline hardware execution. |
| **NinjaAgent Chat** | Expand **`NinjaAgent Chat`**, type a message, and click **`Send`**. | Sends your prompt over BLE. *Note for stock NinjaRobotPi0:* NinjaAgent replies with text over Bluetooth; physical motor motion always uses **`Run on Robot`**, **`Live Pose Mirror`**, or **`Save to NinjaAgent`**. |
| **Emergency Stop (`Stop` / `Esc`)** | Click the red **`Stop`** button, press **`Esc`** (when no popup is open), or press **`Ctrl+.`**. | Dispatches the hardware BLE **`stop`** command **first** (before cancelling simulation playback and broadcasting to browser tabs) to halt all servo motion without delay. |

> [!WARNING]
> **Link-Loss Safety (`Unknown — Link Lost`):** If the Bluetooth connection drops during a physical run, Ninja Motion Lab halts simulation playback, disables **`Run on Robot`**, **`Live Pose Mirror`**, and staged **`Approve`** buttons, and displays **`Unknown — Link Lost`**. Power off and inspect the physical robot by hand before reconnecting; auto-resume is intentionally disabled for safety.

---

## 6. MCP Server Tools (Using AI Coding Assistants)

**MCP** (Model Context Protocol) lets AI coding assistants like **OpenAI Codex**, **Google Antigravity**, and **Claude Code** talk directly to Ninja Motion Lab's physics engine and builder—without any manual copy-pasting.

> [!IMPORTANT]
> **Safety Boundary & Shared Staging Queue:** AI assistants can validate robots, run headless MuJoCo simulations, export `.pi0.json` / `.pi0.py` files, and stage physical tests or `save_action` payloads into the shared **`.nml_state/staged_ble.json`** queue—which surfaces an **Approve / Reject** card directly inside your **`Physical Test`** drawer. An AI assistant **cannot** move real motors on your `NinjaRobotPi0` until **you** click **`Approve`** in the local Ninja Motion Lab UI.

### One-Command Setup

Run the setup command from inside `NinjaMotionLab/`:

**macOS / Linux:**

```bash
./run.sh --setup-mcp
```

**Windows (PowerShell):**

```powershell
.\run.ps1 -SetupMcp
```

This writes ready-to-use configuration files for all three AI tools using your exact `.venv` Python path:

<details>
<summary><strong>OpenAI Codex</strong> — <code>.codex/config.toml</code></summary>

```toml
[mcp_servers.ninja_motion_lab]
command = "/path/to/NinjaMotionLab/.venv/bin/python"
args = ["-m", "ninja_motion_lab.cli", "mcp"]
cwd = "/path/to/NinjaMotionLab"
startup_timeout_sec = 10
tool_timeout_sec = 120
```

</details>

<details>
<summary><strong>Google Antigravity</strong> — <code>.agents/mcp_config.json</code></summary>

```json
{
  "mcpServers": {
    "ninja-motion-lab": {
      "command": "/path/to/NinjaMotionLab/.venv/bin/python",
      "args": ["-m", "ninja_motion_lab.cli", "mcp"]
    }
  }
}
```

</details>

<details>
<summary><strong>Claude Code</strong> — <code>.mcp.json</code></summary>

```json
{
  "mcpServers": {
    "ninja-motion-lab": {
      "command": "${CLAUDE_PROJECT_DIR:-.}/.venv/bin/python",
      "args": ["-m", "ninja_motion_lab.cli", "mcp"]
    }
  }
}
```

*(On Windows, `.mcp.json` automatically writes the full path to `.venv\Scripts\python.exe`.)*

</details>

### Implemented `lab.*` MCP Tools (21 Tools)

| Category | Tool Name | Purpose & Main Inputs |
| :--- | :--- | :--- |
| **Discovery & Catalog** | `lab.list_profiles` | Lists bundled `Pi0 Spider` & `Pi0 Humanoid` presets plus any saved custom assembly. |
| | `lab.list_modules` | Lists available 3D primitives and `mg90s_180` / `mg90s_360` servo modules. |
| **3D Builder & Compile** | `lab.validate_assembly` | Validates an `nml.assembly/1.0` JSON (`assembly_json`), including GPIO `20–27` uniqueness. |
| | `lab.save_assembly_revision` | Validates and saves a custom assembly (`assembly_json`, optional `profile_id`). |
| | `lab.compile_robot` | Compiles an `assembly_json` through MuJoCo `MjSpec` & `MjVfs` and reports body/joint counts and GPIO mappings. |
| **Movements & Export** | `lab.import_movement` | Imports a Pi0 defaults JSON pack (`pi0_defaults_json`, `profile_id`). |
| | `lab.save_movement_revision` | Validates and saves an `nml.movement/1.0` document (`movement_json`). |
| | `lab.validate_movement` | Checks step bounds (`-90°` to `+90°`), assembly pin/mode rules, and computes deterministic `duration_ms`. |
| | `lab.export_movement` | Exports `.pi0.json` + `.pi0.py` (or gated `360°` `.pi0.py` + `servo_calibration_json`). |
| **Simulation & Metrics** | `lab.configure_simulation` | Updates `nml.config/1.0` simulation settings (`config_json`—honored `timestep_s`, fall thresholds, resource limits). |
| | `lab.run_simulation` | Runs a bounded, output-budgeted headless MuJoCo simulation and returns `job_id`, `result_id`, `fell_over`, `simulation_passed`, `failure_reasons`, `rmse_rad`, `vel_rmse_rad_s`, and `saturated_actuators`. |
| | `lab.get_job` | Fetches a `SimulationJob` status record by `job_id`. |
| | `lab.cancel_job` | Cooperatively cancels an active simulation job without overwriting terminal states (`job_id`). |
| | `lab.get_result` | Fetches the full `SimulationResult` metrics by `result_id`. |
| | `lab.compare_results` | Compares `rmse_rad`, `max_tilt_rad`, and `fell_over` between `result_id_a` and `result_id_b`. |
| **Hardware Staging (Safe)** | `lab.get_device_status` | Inspects staged physical-test and action counts from `.nml_state/staged_ble.json` (`staged_only` safety mode). |
| | `lab.prepare_physical_test` | Writes a movement to `.nml_state/staged_ble.json`, surfacing an **Approve / Reject** card in `Physical Test` (`profile_id`, `movement_id`). |
| | `lab.get_physical_test` | Inspects a staged physical test record by `test_id` (reflecting UI approval/rejection). |
| | `lab.stop_physical_test` | Marks a staged physical test as stopped (`test_id`). |
| | `lab.stage_save_action` | Stages a `save_action` payload to `.nml_state/staged_ble.json` for UI confirmation (`action_name`, `profile_id`, `movement_id`, `overwrite`). |
| | `lab.send_agent_chat` | Stages/sends a read-only chat query to NinjaAgent (`prompt`) with the stock Pi0 behavior notice. |

### Example Prompts to Try with Your AI Assistant

Copy and paste any of these into Codex, Antigravity, or Claude Code:

- *"Use `lab.list_profiles` and `lab.run_simulation` to test `spider_walk_forward` on `pi0_spider`. Did the robot fall over, and what was the RMSE?"*
- *"Design a custom 2-wheel + 1-arm rover using `lab.list_modules`, validate it with `lab.validate_assembly`, compile it with `lab.compile_robot`, and verify no GPIO pins conflict."*
- *"Create a gentle 4-step wave movement for `pi0_humanoid`, validate it with `lab.validate_movement`, run `lab.run_simulation` before and after slowing step 2 to `'S'`, and compare the two runs using `lab.compare_results`."*
- *"Export `spider_walk_forward` for `pi0_spider` using `lab.export_movement` and stage it for my approval with `lab.prepare_physical_test`."*

### Project Instructions, Agent Skills & LLM Wiki (`motionlab_wiki/`)

When opening `NinjaMotionLab/` in **OpenAI Codex**, **Google Antigravity**, or **Claude Code**, your AI assistant automatically loads the repository engineering rules and bundled knowledge base:

- **Agent Instructions & Skills:** [AGENTS.md](AGENTS.md) (imported by [CLAUDE.md](CLAUDE.md)) defines safety and validation rules, while `.agents/skills/` (and `.claude/skills/` wrappers) provide four specialized workflows: `motionlab-development`, `motionlab-validation`, `motionlab-docs-sync`, and `motionlab-wiki-query`.
- **Bundled LLM Wiki (`motionlab_wiki/`):** An offline **OKF v0.2** (`llmwiki`) knowledge base indexing `README.md`, `DevelopmentGuide.md`, and the `DevelopmentDoc/` specifications. Query it read-only anytime from `motionlab_wiki/`:

```bash
cd motionlab_wiki
.venv/bin/llmwiki search "MG90S"
# or: uv run --offline --no-sync llmwiki search "MG90S"
```

Whenever code or features change, developers must keep `README.md`, `DevelopmentGuide.md`, and `motionlab_wiki/` synchronized using the mandatory workflow in [DevelopmentGuide.md Section 6](DevelopmentGuide.md#6-project-instructions-agent-skills--llm-wiki-synchronization).

---

## 7. Appendix

### Troubleshooting FAQ

| Problem | Likely Cause | How to Fix It |
| :--- | :--- | :--- |
| **`Permission denied` running `./install.sh` or `./run.sh` (macOS/Linux)** | Execute permission bit not set | Run `chmod +x install.sh run.sh` once, then re-run `./install.sh`. |
| **PowerShell blocks `.\install.ps1` (Windows)** | Windows execution policy | Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` in PowerShell, then run `.\install.ps1`. |
| **`Address already in use` on port `8765`** | Another app or previous instance is running | Launch on another port: `./run.sh serve --port 8770` (or `.\run.ps1 serve --port 8770`) and open `http://127.0.0.1:8770`. |
| **Bluetooth scan finds 0 hardware devices** | OS Bluetooth permission or Pi0 idle | **macOS:** System Settings → Privacy & Security → Bluetooth → allow your Terminal/IDE. **Windows:** Turn Bluetooth On in Settings. **Linux:** Ensure `bluetooth` (`bluez`) service is running. Verify `NinjaRobotPi0` is powered on and advertising. |
| **`.pi0.json` download is missing for a 360° wheel robot** | Native `.pi0.json` only supports `180°` positional angles (`-90°` to `+90°`) | This is expected! Check the **`I have calibrated 360° continuous stop pulses on real hardware`** box in `Export for NinjaRobotPi0` to generate and download the gated **`.pi0.py`** script instead. |
| **Servos jitter, brown out, or reboot the Raspberry Pi Zero** | Insufficient servo power or missing ground reference | Power the 8 MG90S servos from a **dedicated external 5V power supply** (do not power all 8 servos from the Pi Zero's USB port) and connect a **common ground (GND)** wire between the external 5V supply and the Raspberry Pi Zero GND pin. |
| **`Unknown — Link Lost` banner appears during BLE run** | Bluetooth signal dropped mid-execution | Power off and inspect the physical robot by hand before reconnecting in the UI. Auto-resume and staged approvals stay disabled to protect your robot. |
| **`Review Passing Run` reports simulation failure** | The completed `Physics run` tipped over (`fell_over`) or exceeded the tilt threshold | Open `Movements` → `Diagnostics` → `Result` to read the failure banner, adjust your keyframes or robot balance, and run **`Physics run`** again until **`Sim: passed`** appears. *(Remember that open-loop biped walks like `humanoid_walk_forward` can naturally tip over under real gravity without balance feedback—`Physics run` catches this safely before touching hardware.)* |
| **`360° calibration mismatch` when running on Pi0** | Pi0 `robot_info` `center_pulse` differs from the servo's configured `stop_pulse_us` | Align `stop_pulse_us` in Motion Lab with your calibrated hardware `center_pulse` (and re-save/compile) before live BLE execution. |

---

### Quick Reference: NinjaRobotPi0 GPIO Pinout

Ninja Motion Lab enforces this exact allowlist so every virtual joint maps cleanly to a physical pin on `NinjaRobotPi0`:

| BCM GPIO | 40-Pin Header # | Role in Ninja Motion Lab |
| :---: | :---: | :--- |
| **GPIO 20** | Pin **38** | Allowed Servo Channel 1 |
| **GPIO 21** | Pin **40** | Allowed Servo Channel 2 |
| **GPIO 22** | Pin **15** | Allowed Servo Channel 3 |
| **GPIO 23** | Pin **16** | Allowed Servo Channel 4 |
| **GPIO 24** | Pin **18** | Allowed Servo Channel 5 |
| **GPIO 25** | Pin **22** | Allowed Servo Channel 6 |
| **GPIO 26** | Pin **37** | Allowed Servo Channel 7 |
| **GPIO 27** | Pin **13** | Allowed Servo Channel 8 |
| *GPIO 18* | *Pin 12* | *Reserved for Pi0 Buzzer (blocked for servos)* |
| *GPIO 14, 15, 12* | *Pins 8, 10, 32* | *Reserved for Pi0 Display DC / RST / BLK (blocked for servos)* |

---

### Quick Reference: Keyboard Shortcuts

| Shortcut | Context | Action |
| :--- | :--- | :--- |
| **`Q`** | 3D Build Viewport | Switch to **Select** tool |
| **`W`** | 3D Build Viewport | Switch to **Move** gizmo |
| **`E`** | 3D Build Viewport | Switch to **Rotate** gizmo |
| **`R`** | 3D Build Viewport | Switch to **Scale** gizmo |
| **`S`** | Part selected | Open **Snap To** dialog |
| **`D`** | Attached part selected | **Detach** part from parent (preserves world position and rotation) |
| **`Delete` / `Backspace`** | Part selected | **Delete** selected part and its attached children |
| **`Cmd/Ctrl + Z`** | Build mode | **Undo** last assembly edit |
| **`Cmd/Ctrl + Shift + Z`** | Build mode | **Redo** assembly edit |
| **`Space`** | Workspace (outside text inputs) | **Play / Pause** active simulation |
| **`Esc`** *(no modal open)* or **`Ctrl + .`** | Anywhere (BLE / Mock connected) | **Emergency Stop** — immediately stops physical/mock execution |

---

### Quick Reference: `.nml.zip` Bundle Contents

| Entry Inside `.nml.zip` | Description |
| :--- | :--- |
| `manifest.json` | Package metadata (`schema_version: "nml.package/1.0"`), preview path, and complete bidirectional SHA-256 checksums for every file |
| `robot.nml.json` | Canonical `nml.assembly/1.0` robot definition (shapes, joints, GPIO `20–27` pins, calibration) |
| `model.xml` | Compiled MuJoCo MJCF physics XML generated from `robot.nml.json` |
| `movements/*.movement.json` | `nml.movement/1.0` keyframe / velocity tracks included with the project (custom or preset) |
| `exports/*` | Optional exported `.pi0.json` / `.pi0.py` artifacts |
| `assets/*` | Optional 3D mesh assets referenced by the assembly |
| `preview.png` | Snapshot of the 3D viewport captured at export time |

---

### For Developers & Contributors

Looking to inspect the Python/TypeScript architecture, FastAPI + WebSocket endpoints, MuJoCo compilation pipeline, or test suites? Read the [**Ninja Motion Lab Development Guide**](DevelopmentGuide.md).
