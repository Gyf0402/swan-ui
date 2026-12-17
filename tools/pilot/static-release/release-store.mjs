/**
 * Offline static-release drill for independent frontend updates and rollback.
 * Uses only Node.js built-ins, synthetic A/B assets, and a temporary loopback server.
 */
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, extname, join } from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

const gzipAsync = promisify(gzip);

const MIME_BY_EXT = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

const CORE_PREFIXES = ['/api', '/mcp', '/downloads/private', '/dashboard', '/admin'];
const assetName = /^\/assets\/(?:style\.[a-f0-9]{10}\.css|(?:app|lazy)\.[a-f0-9]{10}\.js)$/;

function checkVersion(version) {
  if (typeof version !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,62}$/.test(version) ||
      version.endsWith('.') || /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(version)) {
    throw new Error('Invalid release version');
  }
}

export function sha256Hex(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

export function shortHash(buffer) {
  return sha256Hex(buffer).slice(0, 10);
}

/**
 * Create a synthetic frontend release with content-hashed CSS, entry JS, and lazy JS chunk.
 * Payloads are padded past 1536 bytes so both plain and gzip responses are exercised.
 */
export function createSyntheticRelease(version, { banner = `Release ${version}` } = {}) {
  checkVersion(version);
  const pad = `/* ${banner} padding: ${'swan-ui-static-release-'.repeat(70)} */\n`;

  const cssBuf = Buffer.from(
    `${pad}:root { --release-version: "${version}"; }\nbody { font-family: system-ui, sans-serif; }\n`,
    'utf8'
  );
  const lazyBuf = Buffer.from(
    `${pad}export const lazyPayload = { version: ${JSON.stringify(version)}, banner: ${JSON.stringify(banner)} };\n`,
    'utf8'
  );

  const cssPath = `/assets/style.${shortHash(cssBuf)}.css`;
  const lazyPath = `/assets/lazy.${shortHash(lazyBuf)}.js`;

  const entryBuf = Buffer.from(
    `${pad}export const version = ${JSON.stringify(version)};\nexport const lazyChunk = ${JSON.stringify(lazyPath)};\n`,
    'utf8'
  );
  const entryPath = `/assets/app.${shortHash(entryBuf)}.js`;

  const htmlBuf = Buffer.from(
    `<!doctype html>\n<html lang="zh-CN" data-release="${version}">\n<head>\n` +
      `  <meta charset="utf-8">\n  <title>${banner}</title>\n` +
      `  <link rel="stylesheet" href="${cssPath}">\n</head>\n<body>\n` +
      `  <main id="app" data-lazy="${lazyPath}">${banner}</main>\n` +
      `  <script type="module" src="${entryPath}"></script>\n` +
      `  <!-- ${'swan-ui-html-pad-'.repeat(90)} -->\n</body>\n</html>\n`,
    'utf8'
  );

  const files = new Map([
    [cssPath, cssBuf],
    [lazyPath, lazyBuf],
    [entryPath, entryBuf],
  ]);

  const assets = [...files.entries()].map(([assetPath, content]) => ({
    path: assetPath,
    sha256: sha256Hex(content),
    bytes: content.byteLength,
    mime: MIME_BY_EXT[extname(assetPath)] ?? 'application/octet-stream',
  }));

  return {
    version,
    html: htmlBuf,
    htmlSha256: sha256Hex(htmlBuf),
    entryPath,
    cssPath,
    lazyPath,
    assets,
    files,
  };
}

function extractAssetRefs(text) {
  const refs = new Set();
  const re = /\/assets\/[a-zA-Z0-9._-]+/g;
  let match;
  while ((match = re.exec(text)) !== null) {
    refs.add(match[0]);
  }
  return refs;
}

function atomicWriteJson(filePath, data) {
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmpPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  renameSync(tmpPath, filePath);
}

export class StaticReleaseStore {
  #root;

  constructor() {
    const rootDir = mkdtempSync(join(tmpdir(), 'swan-static-release-'));
    this.#root = rootDir;
    this.assetsDir = join(rootDir, 'assets');
    this.releasesDir = join(rootDir, 'releases');
    this.pointerPath = join(rootDir, 'current.json');
    try {
      mkdirSync(this.assetsDir);
      mkdirSync(this.releasesDir);
    } catch (error) {
      this.cleanup();
      throw error;
    }
  }

  currentState() {
    if (!existsSync(this.pointerPath)) {
      return { current: null, history: [] };
    }
    return JSON.parse(readFileSync(this.pointerPath, 'utf8'));
  }

  /**
   * Publish a release:
   * 1. Validate manifest, file presence, SHA-256 checksums, and HTML/entry asset references.
   * 2. Upload immutable hashed assets first (never overwriting existing files with different bytes).
   * 3. Write release HTML + manifest.
   * 4. Atomically switch current.json pointer while retaining previous versions for rollback.
   */
  publish(release) {
    if (!release?.version || !Buffer.isBuffer(release.html) || !Array.isArray(release.assets)) {
      throw new Error('Invalid release payload');
    }

    checkVersion(release.version);
    const relDir = join(this.releasesDir, release.version);
    if (existsSync(relDir)) throw new Error('Release version already exists');
    if (sha256Hex(release.html) !== release.htmlSha256) throw new Error('HTML checksum mismatch');
    const declaredPaths = new Set();
    for (const item of release.assets) {
      if (typeof item.path !== 'string' || !assetName.test(item.path) || declaredPaths.has(item.path)) {
        throw new Error(`Invalid asset path: ${item.path}`);
      }
      const content = release.files?.get(item.path);
      if (!Buffer.isBuffer(content)) {
        throw new Error(`Missing asset file: ${item.path}`);
      }
      if (content.byteLength !== item.bytes) {
        throw new Error(`Asset byte length mismatch: ${item.path}`);
      }
      if (sha256Hex(content) !== item.sha256) {
        throw new Error(`Asset checksum mismatch: ${item.path}`);
      }
      if (item.path.split('.')[1] !== item.sha256.slice(0, 10)) throw new Error('Asset filename checksum mismatch');
      declaredPaths.add(item.path);
    }

    // Verify all /assets/... references in HTML and JS files are present in this release
    const htmlRefs = extractAssetRefs(release.html.toString('utf8'));
    for (const ref of htmlRefs) {
      if (!declaredPaths.has(ref)) {
        throw new Error(`HTML references missing asset: ${ref}`);
      }
    }
    for (const item of release.assets) {
      if (item.path.endsWith('.js')) {
        const jsRefs = extractAssetRefs(release.files.get(item.path).toString('utf8'));
        for (const ref of jsRefs) {
          if (!declaredPaths.has(ref)) {
            throw new Error(`Script ${item.path} references missing asset: ${ref}`);
          }
        }
      }
    }

    // Step 1: Upload immutable hashed assets first; never overwrite existing content with different bytes
    for (const item of release.assets) {
      const target = join(this.assetsDir, basename(item.path));
      const content = release.files.get(item.path);
      if (existsSync(target)) {
        const existing = readFileSync(target);
        if (sha256Hex(existing) !== item.sha256) {
          throw new Error(`Refusing to overwrite existing hashed asset: ${item.path}`);
        }
      } else writeFileSync(target, content, { flag: 'wx' });
    }

    // Step 2: Store release HTML and manifest
    mkdirSync(relDir);
    writeFileSync(join(relDir, 'index.html'), release.html);
    atomicWriteJson(join(relDir, 'manifest.json'), {
      version: release.version,
      htmlSha256: sha256Hex(release.html),
      assets: release.assets,
    });

    // Step 3: Atomically switch current pointer, preserving rollback history
    const prev = this.currentState();
    const history = prev.current
      ? [prev.current, ...prev.history.filter((v) => v !== prev.current && v !== release.version)]
      : prev.history.filter((v) => v !== release.version);

    atomicWriteJson(this.pointerPath, {
      current: release.version,
      history,
    });

    return this.currentState();
  }

  /**
   * Atomically roll back to the previous (or explicitly named) retained release.
   */
  rollback(targetVersion) {
    const state = this.currentState();
    const nextVersion = targetVersion ?? state.history[0];
    if (!nextVersion) {
      throw new Error('No retained release available for rollback');
    }
    checkVersion(nextVersion);
    if (!state.history.includes(nextVersion)) throw new Error('Unknown rollback target');

    const relDir = join(this.releasesDir, nextVersion);
    const manifestPath = join(relDir, 'manifest.json');
    const htmlPath = join(relDir, 'index.html');
    if (!existsSync(manifestPath) || !existsSync(htmlPath)) {
      throw new Error(`Rollback release is incomplete: ${nextVersion}`);
    }

    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    if (manifest.version !== nextVersion || sha256Hex(readFileSync(htmlPath)) !== manifest.htmlSha256) {
      throw new Error(`Rollback HTML checksum mismatch: ${nextVersion}`);
    }
    for (const item of manifest.assets) {
      if (!assetName.test(item.path)) throw new Error('Invalid rollback asset');
      const assetFile = join(this.assetsDir, basename(item.path));
      if (!existsSync(assetFile) || sha256Hex(readFileSync(assetFile)) !== item.sha256) {
        throw new Error(`Rollback asset missing or corrupted: ${item.path}`);
      }
    }

    const history = state.current
      ? [state.current, ...state.history.filter((v) => v !== state.current && v !== nextVersion)]
      : state.history.filter((v) => v !== nextVersion);

    atomicWriteJson(this.pointerPath, {
      current: nextVersion,
      history,
    });

    return this.currentState();
  }

  readCurrentHtml() {
    const { current } = this.currentState();
    if (!current) return null;
    const htmlPath = join(this.releasesDir, current, 'index.html');
    if (!existsSync(htmlPath)) return null;
    return { version: current, body: readFileSync(htmlPath) };
  }

  readAsset(assetPath) {
    if (!assetName.test(assetPath)) return null;
    const name = assetPath.slice('/assets/'.length);
    const fullPath = join(this.assetsDir, name);
    if (!existsSync(fullPath)) return null;
    return {
      body: readFileSync(fullPath),
      mime: MIME_BY_EXT[extname(name)] ?? 'application/octet-stream',
    };
  }

  cleanup() {
    rmSync(this.#root, { recursive: true, force: true });
  }
}

function acceptsGzip(header = '') {
  return header
    .toLowerCase()
    .split(',')
    .some((part) => {
      const [enc, ...params] = part.trim().split(';');
      if (enc !== 'gzip') return false;
      const qParam = params.find((p) => p.trim().startsWith('q='));
      return qParam ? Number(qParam.split('=')[1]) > 0 : true;
    });
}

function isCoreRoute(pathname, req) {
  if (pathname.startsWith('/assets/')) return false;
  if (CORE_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix + '/'))) {
    return true;
  }
  if (req.headers.cookie || req.headers.authorization) {
    return pathname === '/' || pathname === '/index.html' ? false : true;
  }
  return false;
}

async function sendPayload(req, res, { status = 200, body, mime, cacheControl, extraHeaders = {} }) {
  const useGzip = body.byteLength >= 1536 && acceptsGzip(req.headers['accept-encoding']);
  const payload = useGzip ? await gzipAsync(body, { level: 4 }) : body;
  const headers = {
    'Content-Type': mime,
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff',
    'Content-Length': String(payload.byteLength),
    Vary: 'Accept-Encoding',
    ...extraHeaders,
  };
  if (useGzip) {
    headers['Content-Encoding'] = 'gzip';
  }
  res.writeHead(status, headers);
  res.end(req.method === 'HEAD' ? undefined : payload);
}

/**
 * Start a loopback-only HTTP server serving static releases + core passthrough routes.
 */
export async function startStaticReleaseServer(store) {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const { pathname } = url;

      // 1. Core service routes (API, MCP, private downloads, gated dynamic pages): never CDN-cached
      if (isCoreRoute(pathname, req)) {
        const body = Buffer.from(
          JSON.stringify({ ok: true, handler: 'core', path: pathname }),
          'utf8'
        );
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'private, no-store',
          'X-Served-By': 'core-service',
          'Content-Length': String(body.byteLength),
        });
        res.end(body);
        return;
      }

      // 2. Immutable content-hashed static assets
      if (pathname.startsWith('/assets/')) {
        const asset = store.readAsset(pathname);
        if (!asset) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end('Not Found');
          return;
        }
        await sendPayload(req, res, {
          body: asset.body,
          mime: asset.mime,
          cacheControl: 'public, max-age=31536000, immutable',
        });
        return;
      }

      // 3. HTML entry served from current atomic pointer
      if (pathname === '/' || pathname === '/index.html') {
        const current = store.readCurrentHtml();
        if (!current) {
          res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end('No active release');
          return;
        }
        await sendPayload(req, res, {
          body: current.body,
          mime: 'text/html; charset=utf-8',
          cacheControl: 'no-cache, must-revalidate',
          extraHeaders: { 'X-Release-Version': current.version },
        });
        return;
      }

      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('Not Found');
    } catch {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('Internal Error');
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    baseUrl,
    close: () => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}
