#!/usr/bin/env python3
"""Verify structure, manifest, NLS and deterministic package contents."""

from __future__ import annotations

import hashlib
import json
import re
import subprocess
import sys
import zipfile
from pathlib import Path
from xml.etree import ElementTree


ROOT = Path(__file__).resolve().parent
NS_MANIFEST = {"v": "http://schemas.microsoft.com/developer/vsx-schema/2011"}


def fail(message: str) -> None:
    raise SystemExit("VSIX verification failed: " + message)


def sourceless_file_files(root: Path) -> dict[str, bytes]:
    files = [
        root / "extension.js",
        root / "package.json",
        root / "README.md",
        root / "CHANGELOG.md",
        root / "LICENSE",
    ]
    files.extend(sorted(root.glob("package.nls*.json")))
    files.extend(sorted((root / "lib").glob("*.cjs")))
    return {
        source.relative_to(root).as_posix(): source.read_bytes()
        for source in files
    }


def main() -> None:
    pkg = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
    artifact = (
        Path(sys.argv[1]).resolve()
        if len(sys.argv) > 1
        else ROOT / "dist" / f"swan-ui-ai-{pkg['version']}.vsix"
    )
    if not artifact.is_file():
        fail(f"artifact not found: {artifact}")
    checksum_path = artifact.with_name(artifact.name + ".sha256")
    digest = hashlib.sha256(artifact.read_bytes()).hexdigest()
    if checksum_path.exists():
        recorded = checksum_path.read_text(encoding="utf-8").split()[0]
        if recorded != digest:
            fail("SHA-256 checksum mismatch")
    expected_sources = sourceless_file_files(ROOT)
    required = {
        "[Content_Types].xml",
        "extension.vsixmanifest",
        "extension/extension.js",
        "extension/package.json",
        "extension/README.md",
        "extension/LICENSE",
        "extension/CHANGELOG.md",
    } | {"extension/" + path for path in expected_sources}
    with zipfile.ZipFile(artifact) as archive:
        bad = archive.testzip()
        if bad is not None:
            fail(f"CRC failure in {bad}")
        names = archive.namelist()
        if len(names) != len(set(names)):
            fail("duplicate ZIP entries")
        for name in names:
            if name.startswith("/") or "\\" in name or ".." in name.split("/"):
                fail(f"unsafe entry path: {name}")
            if not (
                name in {"[Content_Types].xml", "extension.vsixmanifest"}
                or name.startswith("extension/")
            ):
                fail(f"unexpected root entry: {name}")
            if any(token in name for token in ("node_modules", ".env", ".db", ".tmp", "tests/", "dist/")):
                fail(f"forbidden entry: {name}")
        missing = sorted(required - set(names))
        if missing:
            fail(f"missing entries: {missing}")
        for relative, expected in expected_sources.items():
            entry = "extension/" + relative
            if archive.read(entry) != expected:
                fail(f"stale packaged file: {entry}")
        package_bytes = archive.read("extension/package.json")
        packaged = json.loads(package_bytes.decode("utf-8"))
        if packaged != pkg:
            fail("packaged package.json differs from source")
        if packaged.get("dependencies") or packaged.get("devDependencies"):
            fail("package must have zero dependencies")
        if packaged["contributes"]["configuration"]["properties"]["swanUi.apiUrl"]["default"] != "":
            fail("default API URL must stay empty")
        activation = packaged["activationEvents"]
        if any(event == "*" for event in activation):
            fail("wildcard activation is forbidden")
        commands = {entry["command"] for entry in packaged["contributes"]["commands"]}
        activated = {event.removeprefix("onCommand:") for event in activation}
        if commands != activated:
            fail("commands and explicit activation events differ")
        nls_files = sorted(name for name in names if re.fullmatch(r"extension/package\.nls[^/]*\.json", name))
        if len(nls_files) != 5:
            fail(f"expected five NLS bundles, got {len(nls_files)}")
        bundles = [json.loads(archive.read(name).decode("utf-8")) for name in nls_files]
        keys = sorted(bundles[0])
        if any(sorted(bundle) != keys for bundle in bundles[1:]):
            fail("NLS key mismatch")
        for placeholder in set(re.findall(r"%([^%]+)%", package_bytes.decode("utf-8"))):
            if any(not isinstance(bundle.get(placeholder), str) or not bundle[placeholder].strip() for bundle in bundles):
                fail(f"unresolved NLS placeholder: {placeholder}")
        content_types = ElementTree.fromstring(archive.read("[Content_Types].xml"))
        if not content_types.tag.endswith("Types"):
            fail("invalid content types XML")
        manifest = ElementTree.fromstring(archive.read("extension.vsixmanifest"))
        identity = manifest.find("./v:Metadata/v:Identity", NS_MANIFEST)
        if identity is None:
            fail("manifest identity missing")
        if (
            identity.attrib.get("Id") != pkg["name"]
            or identity.attrib.get("Version") != pkg["version"]
            or identity.attrib.get("Publisher") != pkg["publisher"]
        ):
            fail("manifest identity mismatch")
        assets = [
            node.attrib.get("Path")
            for node in manifest.findall("./v:Assets/v:Asset", NS_MANIFEST)
        ]
        if "extension/package.json" not in assets or "extension/README.md" not in assets:
            fail("manifest assets incomplete")
        for asset in assets:
            if asset not in names:
                fail(f"manifest asset missing: {asset}")
    for script in [
        ROOT / "extension.js",
        *sorted((ROOT / "lib").glob("*.cjs")),
    ]:
        check = subprocess.run(
            ["node", "--check", str(script)],
            cwd=ROOT,
            capture_output=True,
            text=True,
        )
        if check.returncode != 0:
            fail(f"Node syntax check failed for {script.name}: {check.stderr.strip()}")
    print(
        f"Verified {artifact.name}: {len(names)} entries, {artifact.stat().st_size} bytes, "
        f"{len(commands)} commands, {len(keys)} localized strings, SHA-256 {digest}"
    )


if __name__ == "__main__":
    main()
