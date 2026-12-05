"""Deterministic MuJoCo state checkpointing using mjSTATE_INTEGRATION."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import mujoco
import numpy as np
import numpy.typing as npt


@dataclass(frozen=True)
class SimulationCheckpoint:
    """Immutable snapshot of full MuJoCo integration state + scheduler cursor."""

    sim_time_s: float
    step_index: int
    state_vector: npt.NDArray[np.float64]


class CheckpointStore:
    """Captures and restores bit-exact mjSTATE_INTEGRATION buffers."""

    _SIGNATURE: int = int(mujoco.mjtState.mjSTATE_INTEGRATION)

    def __init__(self, model: Any) -> None:
        self._model = model
        self._state_size = int(mujoco.mj_stateSize(model, self._SIGNATURE))

    def capture(self, data: Any, step_index: int) -> SimulationCheckpoint:
        """Save qpos, qvel, act, ctrl, time, and warmstart accelerations."""
        buf = np.empty(self._state_size, dtype=np.float64)
        mujoco.mj_getState(self._model, data, buf, self._SIGNATURE)
        return SimulationCheckpoint(
            sim_time_s=float(data.time),
            step_index=step_index,
            state_vector=buf,
        )

    def restore(self, data: Any, checkpoint: SimulationCheckpoint) -> int:
        """Restore checkpoint and recompute derived kinematics/contacts via mj_forward."""
        if checkpoint.state_vector.shape != (self._state_size,):
            raise ValueError(
                f"Checkpoint size mismatch: expected {self._state_size}, "
                f"got {checkpoint.state_vector.shape}"
            )
        mujoco.mj_setState(self._model, data, checkpoint.state_vector, self._SIGNATURE)
        mujoco.mj_forward(self._model, data)
        return checkpoint.step_index
