"""Canonical portable .nml.zip package manifest schema (nml.package/1.0)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class PackageManifest(BaseModel):
    """Manifest stored at manifest.json inside every .nml.zip archive."""

    schema_version: Literal["nml.package/1.0"] = "nml.package/1.0"
    project_name: str = Field(min_length=1, max_length=100)
    app_version: str = "1.0.0"
    mujoco_version: str = "3.10.0"
    preview_path: str | None = None
    sha256: dict[str, str] = Field(default_factory=dict)
