"""Atomic file-backed staging store bridging MCP tools and the FastAPI web UI (D02)."""

from __future__ import annotations

import json
import os
import tempfile
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Literal

MAX_STAGED_ITEMS = 50

StagedKind = Literal["physical_test", "save_action"]
StagedStatus = Literal["awaiting_human_confirmation", "approved", "rejected", "stopped"]


def default_state_dir() -> Path:
    """Return the shared .nml_state directory under NinjaMotionLab (or NML_STATE_DIR override)."""
    env_override = os.environ.get("NML_STATE_DIR")
    if env_override:
        return Path(env_override).expanduser().resolve()
    repo_root = Path(__file__).resolve().parents[3]
    return repo_root / ".nml_state"


class StagedBleStore:
    """Bounded, atomic JSON file store for staged physical tests and save_action requests."""

    def __init__(self, state_dir: Path | None = None) -> None:
        self.state_dir = (state_dir or default_state_dir()).resolve()
        self.path = self.state_dir / "staged_ble.json"

    def _read_raw(self) -> list[dict[str, Any]]:
        if not self.path.exists():
            return []
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
        except Exception:
            return []
        if not isinstance(data, dict):
            return []
        items = data.get("items")
        if not isinstance(items, list):
            return []
        return [item for item in items if isinstance(item, dict)]

    def _write_raw(self, items: list[dict[str, Any]]) -> None:
        bounded = items[-MAX_STAGED_ITEMS:]
        self.state_dir.mkdir(parents=True, exist_ok=True)
        payload = json.dumps({"items": bounded}, indent=2).encode("utf-8")
        fd, tmp_name = tempfile.mkstemp(
            prefix=".staged_ble_", suffix=".json.tmp", dir=str(self.state_dir)
        )
        os.close(fd)
        tmp_path = Path(tmp_name)
        try:
            tmp_path.write_bytes(payload)
            os.replace(tmp_path, self.path)
        except Exception:
            tmp_path.unlink(missing_ok=True)
            raise

    def list_items(self) -> list[dict[str, Any]]:
        return self._read_raw()

    def get_item(self, item_id: str) -> dict[str, Any] | None:
        for item in self._read_raw():
            if item.get("id") == item_id:
                return item
        return None

    def add_item(
        self,
        *,
        item_id: str,
        kind: StagedKind,
        profile_id: str,
        movement_id: str,
        action_name: str | None = None,
        overwrite: bool = False,
        pi0_py: str | None = None,
    ) -> dict[str, Any]:
        record: dict[str, Any] = {
            "id": item_id,
            "kind": kind,
            "profile_id": profile_id,
            "movement_id": movement_id,
            "action_name": action_name,
            "overwrite": overwrite,
            "status": "awaiting_human_confirmation",
            "created_at": datetime.now(UTC).isoformat(),
            "pi0_py": pi0_py,
        }
        items = [it for it in self._read_raw() if it.get("id") != item_id]
        items.append(record)
        self._write_raw(items)
        return record

    def update_status(self, item_id: str, status: StagedStatus) -> dict[str, Any] | None:
        items = self._read_raw()
        updated: dict[str, Any] | None = None
        for item in items:
            if item.get("id") == item_id:
                item["status"] = status
                updated = item
                break
        if updated is not None:
            self._write_raw(items)
        return updated
