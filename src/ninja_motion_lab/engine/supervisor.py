"""Resource supervisor enforcing wall-time, sim-time, and output-size bounds."""

from __future__ import annotations

import time

from ninja_motion_lab.schemas.simulation import SimulationConfig


class ResourceLimitError(RuntimeError):
    """Raised when a simulation run exceeds configured resource safety bounds."""


class RunSupervisor:
    """Tracks wall clock, simulated time, and logged byte budget for one Physics Run."""

    def __init__(self, config: SimulationConfig | None = None) -> None:
        self.config = config or SimulationConfig()
        self._start_wall = time.monotonic()
        self._output_bytes = 0
        self._cancelled = False

    def reset(self) -> None:
        self._start_wall = time.monotonic()
        self._output_bytes = 0
        self._cancelled = False

    def cancel(self) -> None:
        self._cancelled = True

    @property
    def cancelled(self) -> bool:
        return self._cancelled

    @property
    def wall_time_s(self) -> float:
        return time.monotonic() - self._start_wall

    def record_output_bytes(self, nbytes: int) -> None:
        self._output_bytes += max(0, nbytes)
        if self._output_bytes > self.config.max_output_bytes:
            raise ResourceLimitError(
                f"Simulation output budget exceeded ({self._output_bytes} > "
                f"{self.config.max_output_bytes} bytes)."
            )

    def check_limits(self, sim_time_s: float) -> None:
        if sim_time_s > self.config.max_sim_time_s:
            raise ResourceLimitError(
                f"Simulated time exceeded cap ({sim_time_s:.2f}s > "
                f"{self.config.max_sim_time_s:.2f}s)."
            )
        wall = self.wall_time_s
        if wall > self.config.max_wall_time_s:
            raise ResourceLimitError(
                f"Wall-clock time exceeded cap ({wall:.2f}s > {self.config.max_wall_time_s:.2f}s)."
            )
