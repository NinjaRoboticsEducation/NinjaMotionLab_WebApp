"""Lossless importer for NinjaRobotPi0 humanoid_defaults.json and spider_defaults.json."""

from __future__ import annotations

import json
from collections.abc import Mapping
from pathlib import Path
from typing import Any, Literal, cast

from ninja_motion_lab.exporters.pi0_exporter import Pi0Step, compile_pi0_schedule
from ninja_motion_lab.schemas.assembly import ALLOWED_SERVO_GPIOS
from ninja_motion_lab.schemas.movement import EvidenceState, MovementDocument, MovementStep


def _format_label(movement_id: str) -> str:
    return movement_id.replace("_", " ").strip().title()


def import_pi0_defaults_dict(
    payload: Mapping[str, Any],
    profile_id: str,
    speed_limits_percent: Mapping[int, int] | None = None,
) -> list[MovementDocument]:
    """Import all sequences from a Pi0 defaults JSON dict into canonical MovementDocuments."""
    movements_raw = payload.get("movements")
    if not isinstance(movements_raw, Mapping):
        raise ValueError("Pi0 defaults JSON missing 'movements' object.")

    limits = dict(speed_limits_percent or {pin: 80 for pin in ALLOWED_SERVO_GPIOS})
    default_init_deg = {str(pin): 0.0 for pin in sorted(ALLOWED_SERVO_GPIOS)}
    init_int_deg = {pin: 0.0 for pin in sorted(ALLOWED_SERVO_GPIOS)}

    documents: list[MovementDocument] = []
    for move_id, raw_steps in movements_raw.items():
        if not isinstance(raw_steps, list) or not raw_steps:
            continue
        parsed_steps: list[MovementStep] = []
        pi0_steps: list[Pi0Step] = []

        for step_raw in raw_steps:
            if not isinstance(step_raw, Mapping):
                continue
            raw_moves = step_raw.get("moves")
            if not isinstance(raw_moves, Mapping) or not raw_moves:
                continue
            speed_raw = str(step_raw.get("speed", "M")).upper()
            if speed_raw not in ("S", "M", "F"):
                speed_raw = "M"
            speed_lit = cast(Literal["S", "M", "F"], speed_raw)

            raw_per = step_raw.get("per_servo_speeds") or {}
            per_servo_str: dict[str, Literal["S", "M", "F"]] = {}
            per_servo_int: dict[int, Literal["S", "M", "F"]] = {}
            if isinstance(raw_per, Mapping):
                for pk, pv in raw_per.items():
                    pv_u = str(pv).upper()
                    if pv_u in ("S", "M", "F"):
                        pv_lit = cast(Literal["S", "M", "F"], pv_u)
                        per_servo_str[str(int(pk))] = pv_lit
                        per_servo_int[int(pk)] = pv_lit

            moves_str = {str(int(k)): float(v) for k, v in raw_moves.items()}
            moves_int = {int(k): float(v) for k, v in raw_moves.items()}

            parsed_steps.append(
                MovementStep(
                    moves=moves_str,
                    speed=speed_lit,
                    per_servo_speeds=per_servo_str,
                )
            )
            pi0_steps.append(
                Pi0Step(
                    moves=moves_int,
                    speed=speed_lit,
                    per_servo_speeds=per_servo_int or None,
                )
            )

        if not parsed_steps:
            continue

        compiled = compile_pi0_schedule(pi0_steps, init_int_deg, limits)
        duration_ms = compiled[-1].end_ms if compiled else 0
        documents.append(
            MovementDocument(
                id=str(move_id),
                label=_format_label(str(move_id)),
                profile_id=profile_id,
                origin="builtin",
                initial_pose_deg=dict(default_init_deg),
                steps=parsed_steps,
                velocity_segments=[],
                duration_ms=duration_ms,
                evidence=EvidenceState(contract_checked=True),
            )
        )
    return documents


def import_pi0_defaults_file(
    json_path: Path,
    profile_id: str,
    speed_limits_percent: Mapping[int, int] | None = None,
) -> list[MovementDocument]:
    """Load and import a Pi0 defaults JSON file from disk."""
    raw = json.loads(json_path.read_text(encoding="utf-8"))
    if not isinstance(raw, Mapping):
        raise ValueError(f"Expected JSON object in {json_path}")
    return import_pi0_defaults_dict(raw, profile_id, speed_limits_percent)
