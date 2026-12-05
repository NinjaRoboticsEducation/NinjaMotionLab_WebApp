"""Atomic reader and writer for portable .nml.zip archives with ZipSlip protection."""

from __future__ import annotations

import hashlib
import io
import json
import os
import tempfile
import zipfile
from collections.abc import Mapping
from pathlib import Path, PurePosixPath

MAX_ARCHIVE_COMPRESSED_BYTES = 25 * 1024 * 1024
MAX_ARCHIVE_UNCOMPRESSED_BYTES = 64 * 1024 * 1024
MAX_ARCHIVE_ENTRIES = 256


def _validate_archive_entry(member_name: str) -> PurePosixPath:
    """Reject absolute paths, Windows drive prefixes, backslashes, and '..' traversal."""
    if not member_name or "\\" in member_name or ":" in member_name:
        raise ValueError(f"Unsafe archive entry path rejected: {member_name!r}")
    posix = PurePosixPath(member_name)
    if posix.is_absolute() or ".." in posix.parts:
        raise ValueError(f"Unsafe archive entry path rejected: {member_name!r}")
    return posix


def _build_entries(
    manifest: dict[str, object],
    robot_nml_json: str,
    model_xml: str,
    movements: Mapping[str, str],
    exports: Mapping[str, str] | None = None,
    assets: Mapping[str, bytes] | None = None,
    preview_png: bytes | None = None,
) -> dict[str, bytes]:
    checksums: dict[str, str] = {}
    entries: dict[str, bytes] = {
        "robot.nml.json": robot_nml_json.encode("utf-8"),
        "model.xml": model_xml.encode("utf-8"),
    }
    for name, content in movements.items():
        safe_name = _validate_archive_entry(name).as_posix()
        entries[f"movements/{safe_name}.movement.json"] = content.encode("utf-8")
    for name, content in (exports or {}).items():
        safe_name = _validate_archive_entry(name).as_posix()
        entries[f"exports/{safe_name}"] = content.encode("utf-8")
    for rel_path, blob in (assets or {}).items():
        safe = _validate_archive_entry(rel_path)
        entries[f"assets/{safe.as_posix()}"] = blob
    if preview_png is not None:
        entries["preview.png"] = preview_png

    for rel, raw in entries.items():
        checksums[rel] = hashlib.sha256(raw).hexdigest()
    manifest_payload = {
        **manifest,
        "schema_version": "nml.package/1.0",
        "preview_path": "preview.png" if preview_png is not None else None,
        "sha256": checksums,
    }
    entries["manifest.json"] = json.dumps(manifest_payload, indent=2).encode("utf-8")
    return entries


def write_nml_bundle_bytes(
    manifest: dict[str, object],
    robot_nml_json: str,
    model_xml: str,
    movements: Mapping[str, str],
    exports: Mapping[str, str] | None = None,
    assets: Mapping[str, bytes] | None = None,
    preview_png: bytes | None = None,
) -> bytes:
    """Build a complete .nml.zip archive purely in memory."""
    entries = _build_entries(
        manifest=manifest,
        robot_nml_json=robot_nml_json,
        model_xml=model_xml,
        movements=movements,
        exports=exports,
        assets=assets,
        preview_png=preview_png,
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        for arc_name, data in sorted(entries.items()):
            _validate_archive_entry(arc_name)
            zf.writestr(arc_name, data)
    return buf.getvalue()


def write_nml_bundle(
    dest_path: Path,
    manifest: dict[str, object],
    robot_nml_json: str,
    model_xml: str,
    movements: Mapping[str, str],
    exports: Mapping[str, str] | None = None,
    assets: Mapping[str, bytes] | None = None,
    preview_png: bytes | None = None,
) -> Path:
    """Atomically write a complete .nml.zip archive (temp file + os.replace)."""
    dest_path = dest_path.resolve()
    dest_path.parent.mkdir(parents=True, exist_ok=True)
    raw_zip = write_nml_bundle_bytes(
        manifest=manifest,
        robot_nml_json=robot_nml_json,
        model_xml=model_xml,
        movements=movements,
        exports=exports,
        assets=assets,
        preview_png=preview_png,
    )
    fd, tmp_name = tempfile.mkstemp(prefix=".nml_", suffix=".zip.tmp", dir=str(dest_path.parent))
    os.close(fd)
    tmp_path = Path(tmp_name)
    try:
        tmp_path.write_bytes(raw_zip)
        os.replace(tmp_path, dest_path)
    except Exception:
        tmp_path.unlink(missing_ok=True)
        raise
    return dest_path


def read_nml_bundle_bytes(raw_zip: bytes) -> dict[str, bytes]:
    """Safely read and SHA-256-verify a .nml.zip archive from bytes purely in memory."""
    if len(raw_zip) > MAX_ARCHIVE_COMPRESSED_BYTES:
        raise ValueError(
            f"Archive compressed size ({len(raw_zip)} bytes) exceeds "
            f"{MAX_ARCHIVE_COMPRESSED_BYTES}-byte cap."
        )

    out: dict[str, bytes] = {}
    entry_count = 0
    total_uncompressed = 0

    with zipfile.ZipFile(io.BytesIO(raw_zip), mode="r") as zf:
        for info in zf.infolist():
            if info.is_dir():
                continue
            entry_count += 1
            if entry_count > MAX_ARCHIVE_ENTRIES:
                raise ValueError(
                    f"Archive entry count exceeds maximum of {MAX_ARCHIVE_ENTRIES} files."
                )
            # Reject symlinks (Unix mode 0o120000 in external_attr >> 16)
            unix_mode = info.external_attr >> 16
            if (unix_mode & 0o170000) == 0o120000:
                raise ValueError(f"Symlink archive entry rejected: {info.filename!r}")
            safe = _validate_archive_entry(info.filename)
            arc_name = safe.as_posix()
            if arc_name in out:
                raise ValueError(f"Duplicate archive entry rejected: {arc_name!r}")

            if info.file_size > MAX_ARCHIVE_UNCOMPRESSED_BYTES - total_uncompressed:
                raise ValueError(
                    f"Archive uncompressed size exceeds {MAX_ARCHIVE_UNCOMPRESSED_BYTES}-byte cap."
                )

            remaining = MAX_ARCHIVE_UNCOMPRESSED_BYTES - total_uncompressed
            with zf.open(info, mode="r") as member_fp:
                data = member_fp.read(remaining + 1)
            if len(data) > remaining:
                raise ValueError(
                    f"Archive uncompressed size exceeds {MAX_ARCHIVE_UNCOMPRESSED_BYTES}-byte cap."
                )
            total_uncompressed += len(data)
            out[arc_name] = data

    if "manifest.json" not in out or "robot.nml.json" not in out:
        raise ValueError("Invalid .nml.zip archive: missing manifest.json or robot.nml.json.")

    manifest = json.loads(out["manifest.json"].decode("utf-8"))
    if not isinstance(manifest, dict):
        raise ValueError("Invalid .nml.zip archive: manifest.json must be a JSON object.")

    sha256_map = manifest.get("sha256")
    if not isinstance(sha256_map, dict) or not sha256_map:
        raise ValueError("Invalid .nml.zip archive: manifest.json missing non-empty sha256 map.")

    non_manifest_members = set(out.keys()) - {"manifest.json"}
    declared_members = {str(k) for k in sha256_map}

    missing_members = sorted(declared_members - non_manifest_members)
    if missing_members:
        raise ValueError(f"Missing archive member(s) declared in manifest: {missing_members}")

    unchecked_members = sorted(non_manifest_members - declared_members)
    if unchecked_members:
        raise ValueError(
            f"Archive contains unchecked member(s) absent from manifest.sha256: {unchecked_members}"
        )

    for rel, expected_hash in sha256_map.items():
        actual = hashlib.sha256(out[str(rel)]).hexdigest()
        if not isinstance(expected_hash, str) or actual != expected_hash:
            raise ValueError(f"Integrity checksum mismatch for {rel}")
    return out


def read_nml_bundle(src_path: Path) -> dict[str, bytes]:
    """Safely read and SHA-256-verify a .nml.zip archive from disk purely in memory."""
    return read_nml_bundle_bytes(src_path.read_bytes())
