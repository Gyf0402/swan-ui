import { SourceMap } from 'node:module';
import { posix } from 'node:path';
import { getLineInfo, parse } from 'acorn';
import { context, transform } from 'esbuild';
import { issue } from './protocol.mjs';

const runtime = new Set(['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client']);
const extensions = ['.tsx', '.ts', '.jsx', '.js', '.mjs', '.mts', '.cjs', '.cts', '.json', '.css'];
const options = {
  platform: 'browser', target: 'es2021', format: 'esm', logLevel: 'silent',
  legalComments: 'none', tsconfigRaw: { compilerOptions: { verbatimModuleSyntax: true } },
};

function reject(text) {
  return { errors: [{ text }] };
}

function resolveImport({ path, importer, kind }, files) {
  if (kind === 'import-statement' && runtime.has(path)) return { path, external: true };
  if (kind === 'url-token' || /^(?:https?:|\/\/|data:)/i.test(path)) return reject('remote');
  if (!['import-statement', 'import-rule'].includes(kind) ||
      !/^\.\.?\//.test(path) || /[\\:?#\0]/.test(path)) return reject('module');

  // POSIX normalization keeps leading ../ on an escape from the virtual root.
  const target = posix.join(posix.dirname(importer), path);
  const candidates = [target, ...extensions.flatMap(ext => [target + ext, target + '/index' + ext])];
  const file = candidates.find(name => files.has(name));
  if (!file || /\.html?$/.test(file) || (kind === 'import-rule' && !file.endsWith('.css'))) {
    return reject('module');
  }
  return { namespace: 'studio', path: file };
}

// esbuild can expand import('./' + name) and require() globs directly on the
// host before onResolve. Parse the exact JS destined for the bundler first.
// transform() accepts just text, with no module resolution or glob expansion.
function checkStatic(code) {
  let previous;
  let tokens = 0;
  parse(code, {
    sourceType: 'module', ecmaVersion: 'latest',
    onToken({ type, value, start }) {
      const dynamic = (previous === 'import' && type.label === '(') ||
        (type.label === 'name' && value === 'require');
      if (dynamic || ++tokens > 100_000) {
        throw Object.assign(new Error(), {
          kind: dynamic ? 'dynamic' : 'large', loc: getLineInfo(code, start),
        });
      }
      previous = type.label;
    },
  });
}

async function loadFile(path, contents, maps, signal) {
  if (path.endsWith('.css')) return { contents, loader: 'css' };
  if (path.endsWith('.json')) return { contents, loader: 'json' };
  const loader = /\.[cm]?ts$/.test(path) ? 'ts' : path.endsWith('tsx') ? 'tsx' : 'jsx';
  let output;
  try {
    output = await transform(contents, {
      ...options, loader, jsx: 'automatic', sourcemap: 'external', sourcesContent: false,
    });
  } catch (error) {
    const location = error.errors?.[0]?.location;
    if (!location) throw error;
    const { line, column } = location;
    return { errors: [{ text: 'syntax', location: { file: path, namespace: 'studio', line, column } }] };
  }
  signal.throwIfAborted();
  maps.set(path, new SourceMap(JSON.parse(output.map)));
  try {
    checkStatic(output.code);
  } catch (error) {
    const { line = 1, column = 0 } = error.loc ?? {};
    const location = { file: path, namespace: 'studio', line, column };
    return { errors: [{ text: error.kind ?? 'syntax', location }] };
  }
  return { contents: output.code, loader: 'js' };
}

function diagnostic(error, entry, files, maps) {
  const failure = error.errors?.[0];
  if (!failure || failure.detail) return { status: 'unavailable' };
  const { file = '', line = 1, column = 0 } = failure.location ?? {};
  const path = file.replace(/^studio:/, '');
  const source = files.has(path) ? path : entry;
  const original = maps.get(source)?.findEntry(line - 1, column);
  const kind = ['module', 'remote', 'dynamic', 'large'].includes(failure.text) ? failure.text : 'syntax';
  return issue(kind, source, (original?.originalLine ?? line - 1) + 1, (original?.originalColumn ?? column) + 1);
}

export async function compile({ entry, files: input }, signal) {
  if (!/\.[cm]?[jt]sx?$/.test(entry)) return issue('module', entry);
  const files = new Map(input.map(({ path, content }) => [path, content]));
  const maps = new Map();
  const virtual = {
    name: 'studio',
    setup(build) {
      build.onResolve({ filter: /.*/ }, args =>
        args.kind === 'entry-point' ? { namespace: 'studio', path: entry } : resolveImport(args, files));
      build.onLoad({ filter: /.*/ }, ({ path, namespace }) => {
        if (namespace !== 'studio' || !files.has(path)) return reject('module');
        return loadFile(path, files.get(path), maps, signal);
      });
    },
  };
  signal.throwIfAborted();
  const build = await context({
    ...options, entryPoints: ['studio-entry'], bundle: true, plugins: [virtual],
    outfile: 'bundle.js', write: false, logLimit: 1,
  });
  const cancel = () => build.cancel().catch(() => {});
  try {
    signal.throwIfAborted();
    signal.addEventListener('abort', cancel, { once: true });
    const { outputFiles } = await build.rebuild();
    const code = outputFiles.find(file => file.path.endsWith('.js')).text;
    const styles = outputFiles.find(file => file.path.endsWith('.css'))?.text ?? '';
    return { status: 'ok', artifact: { code, styles } };
  } catch (error) {
    return diagnostic(error, entry, files, maps);
  } finally {
    signal.removeEventListener('abort', cancel);
    await build.dispose();
  }
}
