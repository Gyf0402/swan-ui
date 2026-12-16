"""Read-only release checks. Never extracts archives or prints secret values."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import stat
import sys
from pathlib import Path
from urllib.parse import urlsplit
from xml.etree import ElementTree
from zipfile import BadZipFile, ZipFile


DEFAULT_REQUIRED = [
    "Dockerfile",
    ".dockerignore",
    "compose.yaml",
    "deploy/.env.example",
    "deploy/Caddyfile",
    "deploy/README.md",
    "deploy/pack.py",
    "deploy/release-gate-checks.py",
    "deploy/release-gate.ps1",
    "prototype/server.mjs",
    "prototype/package.json",
    "prototype/package-lock.json",
    "prototype/roadmap.json",
    "prototype/src/workspace-items.ts",
    "prototype/src/launch-check.mjs",
    "prototype/src/backup-signing.mjs",
    "prototype/src/paired-backup.mjs",
    "prototype/src/service-status.mjs",
    "liquid-glass/package.json",
    "liquid-glass/pnpm-lock.yaml",
    "liquid-glass/pnpm-workspace.yaml",
    "liquid-glass/vite.config.ts",
    "liquid-glass/tsconfig.json",
    "liquid-glass/upstream.json",
    "liquid-glass/LICENSE",
    "liquid-glass/scripts/file-build.mjs",
    "liquid-glass/scripts/verify-static-build.mjs",
    "integrations/README.md",
    "integrations/swan-ai-cli/package.json",
    "integrations/swan-ai-cli/bin/swan-ai.mjs",
    "integrations/swan-ai-cli/src/cli.mjs",
    "integrations/swan-ai-vscode/package.json",
    "integrations/swan-ai-vscode/extension.js",
    "integrations/swan-ai-vscode/.vscodeignore",
    "integrations/swan-ai-vscode/build-vsix.py",
    "integrations/swan-ai-vscode/verify-vsix.py",
]

TEXT_SUFFIXES = {
    "",
    ".cjs",
    ".css",
    ".env",
    ".example",
    ".html",
    ".js",
    ".json",
    ".jsx",
    ".md",
    ".mjs",
    ".ps1",
    ".py",
    ".svg",
    ".toml",
    ".ts",
    ".tsx",
    ".txt",
    ".vtt",
    ".xml",
    ".yaml",
    ".yml",
}

CONFIG_NAMES = {".env.example", "dockerfile", "compose.yaml", ".dockerignore"}
CONFIG_SUFFIXES = {".yaml", ".yml"}

ALLOWED_HIDDEN = {
    ".dockerignore", "deploy/.env.example", "integrations/swan-ai-vscode/.vscodeignore",
    ".github/workflows/liquid-glass-upstream.yml", ".github/workflows/swan-production.yml",
}
FORBIDDEN_PARTS = {".data", ".git", ".tmp", "__pycache__", "node_modules", "routetree.gen.ts"}
FORBIDDEN_NAMES = {
    "smtp.key", "credentials", "id_rsa", "id_dsa", "id_ecdsa", "id_ed25519",
    "authorized_keys", "known_hosts",
}
FORBIDDEN_SUFFIXES = {
    ".zip", ".tar", ".gz", ".tgz", ".bz2", ".xz", ".7z", ".rar", ".vsix", ".sha256",
    ".jar", ".war", ".ear", ".whl", ".egg", ".zst", ".lz4", ".lzma", ".cab", ".apk", ".aab",
    ".cer", ".der", ".jks", ".keystore", ".kdbx", ".ovpn", ".ppk", ".asc", ".gpg", ".snapshot",
    ".crt",
    ".db",
    ".db-shm",
    ".db-wal",
    ".hmac",
    ".key",
    ".p12",
    ".pem",
    ".pfx",
    ".sqlite",
    ".sqlite3",
}

MAX_ENTRY_BYTES = 160 * 1024 * 1024
MAX_TOTAL_BYTES = 420 * 1024 * 1024
MAX_FILES = 12_000
MAX_SCAN_FILE_BYTES = 3 * 1024 * 1024
MAX_SCAN_TOTAL_BYTES = 96 * 1024 * 1024


def emit(payload: dict, code: int = 0) -> None:
    print(json.dumps(payload, ensure_ascii=False, indent=2))
    raise SystemExit(code)


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def valid_origin(value: str) -> tuple[str, str] | None:
    if not value or value != value.strip() or value.endswith("/"):
        return None
    try:
        parsed = urlsplit(value)
    except ValueError:
        return None
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
        return None
    try:
        if parsed.port is not None:
            return None
    except ValueError:
        return None
    if parsed.path not in {"", "/"} or parsed.query or parsed.fragment:
        return None
    if parsed.path == "/" or f"{parsed.scheme}://{parsed.netloc}" != value:
        return None
    host = parsed.hostname.lower()
    if host in {"localhost", "127.0.0.1", "0.0.0.0", "::1"} or host.endswith(".localhost") or host.endswith(".local"):
        return None
    if re.fullmatch(r"(?:10|127)\.\d+\.\d+\.\d+", host):
        return None
    if re.fullmatch(r"192\.168\.\d+\.\d+", host):
        return None
    if re.fullmatch(r"169\.254\.\d+\.\d+", host):
        return None
    if re.fullmatch(r"172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+", host):
        return None
    return value, host


def archive_check(args: argparse.Namespace) -> None:
    archive_path = Path(args.zip).resolve()
    checksum_path = Path(args.checksum).resolve()
    errors: list[str] = []
    warnings: list[str] = []
    secret_findings: list[dict] = []
    unsafe_names: list[str] = []
    forbidden: list[str] = []
    if not archive_path.is_file() or not checksum_path.is_file():
        emit({"schema": "swan-archive-check-v1", "ok": False, "errors": ["archive_or_checksum_missing"]}, 1)
    try:
        checksum_fields = checksum_path.read_text(encoding="ascii").split()
        declared = checksum_fields[0].lower()
        if not re.fullmatch(r"[0-9a-f]{64}", declared):
            errors.append("checksum_format_invalid")
    except (OSError, UnicodeError, IndexError):
        emit({"schema": "swan-archive-check-v1", "ok": False, "errors": ["checksum_unreadable"]}, 1)
    actual = sha256_file(archive_path)
    if declared != actual:
        errors.append("checksum_mismatch")

    total_bytes = 0
    scanned_bytes = 0
    text_files = 0
    names: list[str] = []
    try:
        with ZipFile(archive_path) as archive:
            infos = archive.infolist()
            if len(infos) > MAX_FILES:
                errors.append("archive_file_limit_exceeded")
            seen: set[str] = set()
            for info in infos:
                raw = info.filename.replace("\\", "/")
                folded = raw.casefold()
                if folded in seen:
                    errors.append("archive_duplicate_entry")
                seen.add(folded)
                names.append(raw)
                parts = [part for part in raw.split("/") if part]
                if (
                    raw.startswith("/")
                    or "\\" in info.filename
                    or "//" in raw
                    or any(part.rstrip(" .") != part or ":" in part for part in parts)
                ):
                    unsafe_names.append(raw[:160])
                    continue
                mode = (info.external_attr >> 16) & 0xFFFF
                if stat.S_ISLNK(mode):
                    forbidden.append(raw[:160] + " (symlink)")
                if info.flag_bits & 0x1:
                    errors.append("archive_encrypted_entry")
                total_bytes += info.file_size
                if info.file_size > MAX_ENTRY_BYTES:
                    errors.append("archive_entry_too_large")
                base = parts[-1] if parts else ""
                lower = base.lower()
                if (
                    (any(part.startswith(".") for part in parts) and raw not in ALLOWED_HIDDEN)
                    or folded.startswith(("liquid-glass/public/film/", "prototype/demo/"))
                    or (folded.startswith("deploy/verify-") and folded.endswith(".py"))
                    or FORBIDDEN_PARTS.intersection(folded.split("/"))
                    or lower in FORBIDDEN_NAMES
                    or re.search(r"\.(?:db|sqlite3?)(?:[.-]|$)", lower)
                    or folded.endswith(tuple(FORBIDDEN_SUFFIXES))
                ):
                    forbidden.append(raw[:160])
                suffix = Path(lower).suffix
                if not info.is_dir() and (suffix in TEXT_SUFFIXES or lower in CONFIG_NAMES):
                    if info.file_size > MAX_SCAN_FILE_BYTES or scanned_bytes + info.file_size > MAX_SCAN_TOTAL_BYTES:
                        errors.append("archive_text_scan_limit_exceeded")
                        continue
                    try:
                        data = archive.read(info)
                    except (BadZipFile, OSError):
                        errors.append("archive_read_failed")
                        continue
                    scanned_bytes += len(data)
                    text_files += 1
                    text = data.decode("utf-8", "replace")
                    private_header = "-----" + "BEGIN "
                    if re.search(private_header + r"(?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----", text):
                        secret_findings.append({"path": raw[:160], "kind": "private_key"})
                    for kind, pattern in (
                        ("aws_access_key", r"\bAKIA[0-9A-Z]{16}\b"),
                        ("github_token", r"\bgh[pousr]_[A-Za-z0-9]{30,}\b"),
                        ("slack_token", r"\bxox[baprs]-[A-Za-z0-9-]{20,}\b"),
                        ("google_api_key", r"\bAIza[0-9A-Za-z_-]{35}\b"),
                    ):
                        if re.search(pattern, text):
                            secret_findings.append({"path": raw[:160], "kind": kind})
                    is_config = lower in CONFIG_NAMES or suffix in CONFIG_SUFFIXES
                    if is_config:
                        for line in text.splitlines():
                            match = re.match(
                                r"^\s*(?:export\s+)?([A-Z][A-Z0-9_]*(?:SECRET|PASSWORD|TOKEN|API_KEY|MAIL_KEY|PRIVATE_KEY|HMAC_KEY|SIGNING_KEY)[A-Z0-9_]*)\s*[:=]\s*(.*?)\s*$",
                                line,
                            )
                            if not match:
                                continue
                            value = match.group(2).split(" #", 1)[0].strip().strip("\"'")
                            if not value or value.startswith(("${", "${{", "<", "[", "{{", "null", "~")):
                                continue
                            if value.lower() in {"true", "false", "required", "optional"}:
                                continue
                            secret_findings.append({"path": raw[:160], "kind": "hardcoded_configuration_secret"})
                            break
            if total_bytes > MAX_TOTAL_BYTES:
                errors.append("archive_uncompressed_limit_exceeded")
            if not errors and archive.testzip() is not None:
                errors.append("archive_crc_failed")
    except (BadZipFile, OSError):
        emit({"schema": "swan-archive-check-v1", "ok": False, "errors": ["archive_unreadable"]}, 1)

    if unsafe_names:
        errors.append("archive_unsafe_path")
    if forbidden:
        errors.append("archive_forbidden_file")
    if secret_findings:
        errors.append("archive_secret_detected")
    required = set(DEFAULT_REQUIRED).union(args.required or ())
    missing = sorted(required.difference(names))
    if missing:
        errors.append("archive_required_file_missing")
    if args.origin:
        if not valid_origin(args.origin):
            errors.append("origin_invalid")
    result = {
        "schema": "swan-archive-check-v1",
        "ok": not errors,
        "sha256": actual,
        "bytes": archive_path.stat().st_size,
        "entries": len(names),
        "uncompressedBytes": total_bytes,
        "textFilesScanned": text_files,
        "textBytesScanned": scanned_bytes,
        "missing": missing,
        "unsafePaths": unsafe_names[:20],
        "forbidden": sorted(set(forbidden))[:30],
        "secretFindings": secret_findings[:20],
        "warnings": warnings,
        "errors": errors,
    }
    emit(result, 0 if result["ok"] else 1)


def static_check(args: argparse.Namespace) -> None:
    root = Path(args.dir).resolve()
    parsed_origin = valid_origin(args.origin)
    errors: list[str] = []
    if not root.is_dir():
        emit({"schema": "swan-static-origin-v1", "ok": False, "errors": ["static_dir_missing"]}, 1)
    if not parsed_origin:
        emit({"schema": "swan-static-origin-v1", "ok": False, "errors": ["origin_invalid"]}, 1)
    origin, _host = parsed_origin
    robots = root / "robots.txt"
    sitemap = root / "sitemap.xml"
    if not robots.is_file():
        errors.append("robots_missing")
    else:
        robot_text = robots.read_text(encoding="utf-8", errors="replace")
        if f"Sitemap: {origin}/sitemap.xml" not in robot_text.splitlines():
            errors.append("robots_sitemap_mismatch")
    sitemap_urls = 0
    if not sitemap.is_file():
        errors.append("sitemap_missing")
    else:
        try:
            document = ElementTree.parse(sitemap)
            # The router emits HTTPS, while older exports use the HTTP namespace.
            # Only the namespace varies. Every page still has to use the release origin.
            locations = []
            for scheme in ("http", "https"):
                namespace = "{" + scheme + "://www.sitemaps.org/schemas/sitemap/0.9}"
                if document.getroot().tag == namespace + "urlset":
                    locations = document.findall(f"{namespace}url/{namespace}loc")
                    break
            for node in locations:
                sitemap_urls += 1
                value = (node.text or "").strip()
                if value != origin + "/" and not value.startswith(origin + "/"):
                    errors.append("sitemap_origin_mismatch")
                    break
        except (ElementTree.ParseError, OSError):
            errors.append("sitemap_invalid")
    if sitemap_urls == 0:
        errors.append("sitemap_empty")
    dev_hits: list[str] = []
    scanned = 0
    suffixes = {".html", ".xml", ".txt", ".json", ".webmanifest"}
    for file in sorted(root.rglob("*")):
        if not file.is_file() or file.suffix.lower() not in suffixes:
            continue
        if file.stat().st_size > 5 * 1024 * 1024:
            continue
        scanned += 1
        text = file.read_text(encoding="utf-8", errors="replace")
        if "http://127.0.0.1:4186" in text or "http://localhost:4186" in text:
            dev_hits.append(file.relative_to(root).as_posix())
            if len(dev_hits) >= 12:
                break
    if dev_hits:
        errors.append("development_origin_in_public_output")
    result = {
        "schema": "swan-static-origin-v1",
        "ok": not errors,
        "origin": origin,
        "filesScanned": scanned,
        "sitemapUrls": sitemap_urls,
        "developmentOriginFiles": dev_hits,
        "errors": sorted(set(errors)),
    }
    emit(result, 0 if result["ok"] else 1)


def main() -> None:
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="command", required=True)
    archive = sub.add_parser("archive")
    archive.add_argument("--zip", required=True)
    archive.add_argument("--checksum", required=True)
    archive.add_argument("--origin")
    archive.add_argument("--required", nargs="*")
    archive.set_defaults(run=archive_check)
    static = sub.add_parser("static")
    static.add_argument("--dir", required=True)
    static.add_argument("--origin", required=True)
    static.set_defaults(run=static_check)
    args = parser.parse_args()
    try:
        args.run(args)
    except SystemExit:
        raise
    except Exception:
        emit({"schema": "swan-release-check-v1", "ok": False, "errors": ["check_failed"]}, 1)


if __name__ == "__main__":
    main()
