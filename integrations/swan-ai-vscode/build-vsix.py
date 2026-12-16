#!/usr/bin/env python3
"""Build a deterministic, dependency-free VS Code extension package."""

from __future__ import annotations

import hashlib
import json
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape


ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
FIXED_TIME = (2026, 12, 15, 0, 0, 0)


def read_package() -> dict:
    return json.loads((ROOT / "package.json").read_text(encoding="utf-8"))


def content_types() -> bytes:
    return (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n'
        '  <Default Extension=".json" ContentType="application/json"/>\n'
        '  <Default Extension=".js" ContentType="application/javascript"/>\n'
        '  <Default Extension=".cjs" ContentType="application/javascript"/>\n'
        '  <Default Extension=".md" ContentType="text/markdown"/>\n'
        '  <Default Extension=".txt" ContentType="text/plain"/>\n'
        '  <Default Extension=".vsixmanifest" ContentType="text/xml"/>\n'
        "</Types>\n"
    ).encode("utf-8")


def manifest(pkg: dict) -> bytes:
    display = "天鹅 UI · AI Handoff"
    description = (
        "Search Swan UI resources, copy tailored instructions for mainstream AI tools, "
        "and keep a private on-device personal AI library."
    )
    tags = ",".join(pkg["keywords"])
    categories = ",".join(pkg["categories"])
    version = escape(pkg["version"])
    publisher = escape(pkg["publisher"])
    identifier = escape(pkg["name"])
    engine = escape(pkg["engines"]["vscode"])
    xml = f'''<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011" xmlns:d="http://schemas.microsoft.com/developer/vsx-schema/design" xmlns:m="http://schemas.microsoft.com/developer/vsx-schema/model">
  <Metadata>
    <Identity Language="en-US" Id="{identifier}" Version="{version}" Publisher="{publisher}" />
    <DisplayName>{escape(display)}</DisplayName>
    <Description xml:space="preserve">{escape(description)}</Description>
    <Tags>{escape(tags)}</Tags>
    <Categories>{escape(categories)}</Categories>
    <GalleryFlags>Public</GalleryFlags>
    <Properties>
      <Property Id="Microsoft.VisualStudio.Code.Engine" Value="{engine}" />
      <Property Id="Microsoft.VisualStudio.Code.ExtensionDependencies" Value="" />
      <Property Id="Microsoft.VisualStudio.Code.ExtensionPack" Value="" />
      <Property Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="ui,workspace" />
      <Property Id="Microsoft.VisualStudio.Services.Links.Source" Value="README.md" />
    </Properties>
    <License>extension/LICENSE</License>
  </Metadata>
  <Installation>
    <InstallationTarget Id="Microsoft.VisualStudio.Code" />
  </Installation>
  <Dependencies />
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.License" Path="extension/LICENSE" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.Changelog" Path="extension/CHANGELOG.md" Addressable="true" />
  </Assets>
</PackageManifest>
'''
    return xml.encode("utf-8")


def package_files() -> list[Path]:
    files = [
        ROOT / "extension.js",
        ROOT / "package.json",
        ROOT / "README.md",
        ROOT / "CHANGELOG.md",
        ROOT / "LICENSE",
    ]
    files.extend(sorted(ROOT.glob("package.nls*.json")))
    files.extend(sorted((ROOT / "lib").glob("*.cjs")))
    return files


def zip_entry(name: str, data: bytes) -> tuple[zipfile.ZipInfo, bytes]:
    info = zipfile.ZipInfo(filename=name, date_time=FIXED_TIME)
    info.compress_type = zipfile.ZIP_DEFLATED
    info.external_attr = (0o644 & 0xFFFF) << 16
    return info, data


def main() -> None:
    pkg = read_package()
    if pkg.get("dependencies") or pkg.get("devDependencies"):
        raise SystemExit("swan-ai-vscode must have zero runtime and development dependencies")
    DIST.mkdir(parents=True, exist_ok=True)
    output = DIST / f"swan-ui-ai-{pkg['version']}.vsix"
    entries: list[tuple[zipfile.ZipInfo, bytes]] = [
        zip_entry("[Content_Types].xml", content_types()),
        zip_entry("extension.vsixmanifest", manifest(pkg)),
    ]
    for source in package_files():
        relative = source.relative_to(ROOT).as_posix()
        entries.append(zip_entry("extension/" + relative, source.read_bytes()))
    temporary = output.with_suffix(".vsix.tmp")
    with zipfile.ZipFile(temporary, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for info, data in entries:
            archive.writestr(info, data)
    temporary.replace(output)
    digest = hashlib.sha256(output.read_bytes()).hexdigest()
    checksum = DIST / (output.name + ".sha256")
    checksum.write_text(f"{digest}  {output.name}\n", encoding="utf-8")
    print(f"Built {output.name}: {len(entries)} entries, {output.stat().st_size} bytes")
    print(f"SHA-256 {digest}")


if __name__ == "__main__":
    main()
