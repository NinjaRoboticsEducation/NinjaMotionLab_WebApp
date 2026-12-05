# Concepts

* [Architecture, Installation & Local Runtime](architecture-and-runtime.md) - Split FastAPI + headless MuJoCo 3.10.0 backend and pre-built React/Three.js frontend architecture, installation scripts, loopback guards, and /ws/sim streaming.
* [Development, Validation & Documentation Sync Workflow](development-and-docs-sync-workflow.md) - Repository instructions (AGENTS.md, CLAUDE.md), four .agents/skills/ workflows, backend/frontend QA commands, and mandatory README + DevelopmentGuide + motionlab_wiki sync.
* [MCP AI Coding Tool Integration](mcp-ai-integration.md) - Local stdio JSON-RPC 2.0 MCP server, stdout hygiene, --setup-mcp configurations for OpenAI Codex, Google Antigravity, and Claude Code, 21 lab.* tools, and shared BLE staging.
* [Physics Simulation & Trajectory Scheduling](physics-simulation-and-trajectories.md) - Headless MuJoCo Pose Preview vs. Physics Run, configurable timestep_s, 100 Hz TrajectoryScheduler (600 deg/s S/M/F + 360 velocity), mjSTATE_INTEGRATION checkpoints, and pass criteria.
* [NinjaRobotPi0 Hardware Export & BLE Bridge](pi0-hardware-and-ble-bridge.md) - BCM GPIO 20-27 allowlist, GATT UUIDs and CRC32 chunking, Mock rehearsal, Lockstep Sync, Live Pose Mirror, save_action, NinjaAgent chat, link-loss safety, and Pi0 exports.
* [Portable .nml.zip Bundles & Four-Tier Evidence Model](portable-bundles-and-evidence-model.md) - Atomic .nml.zip archive structure, resource limits, ZipSlip/symlink/checksum validation, and SHA-256-bound Four-Tier Artifact Evidence transitions.
* [3D Robot Builder & Procedural MjSpec Compiler](robot-builder-and-mjspec.md) - Interactive Three.js robot builder, mandatory BCM GPIO 20-27 servo creation modal, tree validation, and procedural MuJoCo MjSpec/MjVfs compilation with compiler.degree = False.
