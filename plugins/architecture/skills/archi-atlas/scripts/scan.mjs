#!/usr/bin/env node
// File-level import graph of a repository: files, imports between them, external
// packages, entrypoints, and import cycles. Writes structure.json for render.mjs.
// No dependencies, no installs.
//
// Usage: node scan.mjs <repo> [--out <file>]     default: <repo>/docs/atlas/structure.json

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const repoArg = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--out');
if (!repoArg) { console.error('usage: node scan.mjs <repo> [--out <file>]'); process.exit(1); }
const root = path.resolve(repoArg);
if (!fs.existsSync(root)) { console.error('scan: no such directory: ' + root); process.exit(1); }
const outFile = outIdx >= 0 ? path.resolve(args[outIdx + 1]) : path.join(root, 'docs/atlas/structure.json');

const SKIP_DIRS = new Set([
  'node_modules', 'dist', 'build', 'out', 'coverage', 'vendor', 'target', '__pycache__', 'venv', 'env',
  'site', 'tmp', 'generated', '__generated__', 'storybook-static', 'Pods', 'bin', 'obj', 'test-results',
]);
const LANG = {
  '.ts': 'js', '.tsx': 'js', '.js': 'js', '.jsx': 'js', '.mjs': 'js', '.cjs': 'js', '.vue': 'js', '.svelte': 'js',
  '.py': 'py', '.go': 'go',
  '.rs': 'rust', '.java': 'java', '.kt': 'kotlin', '.cs': 'csharp', '.rb': 'ruby', '.php': 'php',
  '.swift': 'swift', '.dart': 'dart', '.c': 'c', '.cc': 'cpp', '.cpp': 'cpp', '.h': 'c',
};
const GRAPH_LANGS = new Set(['js', 'py', 'go']);
const TEST_RE = /(^|\/)(__tests__|tests?|spec|e2e|__mocks__|fixtures)(\/|$)|[._-](test|spec|stories|vitest)\.[a-z]+$|_test\.go$|(^|\/)test_[^/]+\.py$|\.d\.ts$/;
const GENERATED_RE = /\.(min|bundle)\.js$|\.config\.[cm]?[jt]s$|\.gen\.|\.pb\.go$|_pb2\.py$/;
const MANIFESTS = ['package.json', 'go.mod', 'pyproject.toml', 'requirements.txt', 'setup.py'];
const WORKSPACE_DIRS = ['apps', 'packages', 'services', 'libs', 'modules'];

const EXTERNAL_KINDS = [
  ['database', ['pg', 'postgres', 'mysql', 'mysql2', 'sqlite3', 'better-sqlite3', 'mongoose', 'mongodb', 'prisma', '@prisma/client', 'typeorm', 'sequelize', 'drizzle-orm', 'knex', 'redis', 'ioredis', 'sqlalchemy', 'psycopg', 'psycopg2', 'pymongo', 'asyncpg', 'motor', 'gorm.io/gorm', 'github.com/jackc/pgx', 'github.com/lib/pq', 'github.com/redis/go-redis', 'go.mongodb.org/mongo-driver', '@elastic/elasticsearch', 'elasticsearch']],
  ['queue', ['amqplib', 'kafkajs', 'bullmq', 'bull', 'nats', 'celery', 'pika', 'confluent_kafka', 'aiokafka', 'github.com/IBM/sarama', 'github.com/segmentio/kafka-go', 'github.com/nats-io/nats.go', '@aws-sdk/client-sqs', '@aws-sdk/client-sns', 'mqtt']],
  ['cloud', ['aws-sdk', '@aws-sdk', 'boto3', '@google-cloud', 'google.cloud', '@azure', 'firebase', 'firebase-admin', '@supabase/supabase-js', 'cloud.google.com/go', 'github.com/aws/aws-sdk-go', 'github.com/aws/aws-sdk-go-v2']],
  ['auth', ['passport', 'next-auth', '@auth0', 'jsonwebtoken', '@clerk', 'authlib', 'keycloak-js', 'jose', 'github.com/golang-jwt/jwt']],
  ['service', ['ai', '@ai-sdk', 'langchain', '@langchain', 'simple-git', 'stripe', 'nodemailer', '@sendgrid', 'resend', 'twilio', 'openai', '@anthropic-ai/sdk', 'anthropic', '@sentry', 'sentry_sdk', 'github.com/stripe/stripe-go']],
  ['http', ['axios', 'got', 'node-fetch', 'undici', 'ky', 'requests', 'httpx', 'aiohttp', 'graphql-request', '@apollo/client', '@grpc/grpc-js', 'grpc', 'google.golang.org/grpc']],
];
function externalKind(name) {
  for (const [kind, pats] of EXTERNAL_KINDS) {
    for (const p of pats) if (name === p || name.startsWith(p + '/') || name.startsWith(p + '.')) return kind;
  }
  return null;
}
const NODE_BUILTINS = new Set(['fs', 'path', 'os', 'http', 'https', 'url', 'util', 'crypto', 'child_process', 'events', 'stream', 'zlib', 'net', 'tls', 'dns', 'assert', 'buffer', 'readline', 'worker_threads', 'cluster', 'querystring', 'timers', 'process', 'module', 'vm', 'perf_hooks', 'string_decoder', 'tty', 'v8']);
const PY_STDLIB = new Set(['os', 'sys', 're', 'json', 'typing', 'datetime', 'time', 'math', 'random', 'logging', 'pathlib', 'collections', 'itertools', 'functools', 'dataclasses', 'abc', 'enum', 'uuid', 'asyncio', 'subprocess', 'argparse', 'unittest', 'io', 'copy', 'hashlib', 'base64', 'contextlib', 'decimal', 'shutil', 'tempfile', 'threading', 'traceback', 'urllib', 'http', 'email', 'csv', 'sqlite3', 'warnings', 'inspect', 'operator', 'string', 'struct', 'socket', 'signal', 'secrets', 'textwrap', 'types', 'concurrent', 'multiprocessing', 'queue', 'glob', 'fnmatch', 'pickle', 'heapq', 'bisect', 'statistics', 'zoneinfo', 'importlib', 'platform', 'configparser', 'html', 'xml', 'ssl', 'gzip', 'zipfile', '__future__']);

const posix = (p) => p.split(path.sep).join('/');
const readText = (f) => { try { return fs.statSync(f).size > 400000 ? '' : fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/,(\s*[}\]])/g, '$1')); } catch { return null; } };
const isFile = (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } };

// ---------------------------------------------------------------- walk
const files = [];
let tests = 0;
(function walk(dir) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(full); continue; }
    const lang = LANG[path.extname(e.name)];
    if (!lang) continue;
    const rel = posix(path.relative(root, full));
    if (GENERATED_RE.test(rel)) continue;
    if (TEST_RE.test(rel)) { tests += 1; continue; }
    if (files.length >= 30000) return;
    files.push({ rel, lang });
  }
})(root);
files.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
const fileIndex = new Map(files.map((f, i) => [f.rel, i]));

// ---------------------------------------------------------------- packages and aliases
const packages = [];
function addPackage(dir) {
  const abs = path.join(root, dir);
  const pj = readJson(path.join(abs, 'package.json'));
  const goMod = (readText(path.join(abs, 'go.mod')).match(/^module\s+(\S+)/m) || [])[1] || null;
  const ts = readJson(path.join(abs, 'tsconfig.json')) || readJson(path.join(abs, 'jsconfig.json'));
  const aliases = [];
  const co = ts && ts.compilerOptions;
  if (co && co.paths) {
    const base = path.join(abs, co.baseUrl || '.');
    for (const [k, v] of Object.entries(co.paths)) {
      if (!Array.isArray(v) || !v[0]) continue;
      const target = posix(path.relative(root, path.join(base, v[0].replace(/\*$/, ''))));
      aliases.push([k.replace(/\*$/, ''), target && !target.endsWith('/') ? target + '/' : target]);
    }
  }
  const pd = dir === '.' ? '' : dir + '/';
  const srcDir = fs.existsSync(path.join(abs, 'src')) ? pd + 'src/' : pd;
  if (!aliases.length) aliases.push(['@/', srcDir], ['~/', srcDir]);
  const deps = pj ? { ...pj.dependencies, ...pj.devDependencies } : {};
  packages.push({ dir, npmName: pj && pj.name, goMod, aliases, next: Boolean(deps.next) });
}
for (const w of WORKSPACE_DIRS) {
  const abs = path.join(root, w);
  if (!fs.existsSync(abs)) continue;
  for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
    if (e.isDirectory() && MANIFESTS.some((m) => isFile(path.join(abs, e.name, m)))) addPackage(w + '/' + e.name);
  }
}
addPackage('.');
const pkgOf = (rel) => {
  let best = packages.find((p) => p.dir === '.');
  for (const p of packages) if (p.dir !== '.' && rel.startsWith(p.dir + '/') && (best.dir === '.' || p.dir.length > best.dir.length)) best = p;
  return best;
};
const inPkg = (pkg, rel) => (pkg.dir === '.' ? rel : rel.slice(pkg.dir.length + 1));

// ---------------------------------------------------------------- resolution
const JS_EXT = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.svelte', '/index.ts', '/index.tsx', '/index.js', '/index.jsx', '/index.mjs'];
function resolveJsPath(base) {
  base = posix(path.normalize(base));
  for (const e of JS_EXT) if (fileIndex.has(base + e)) return base + e;
  const noExt = base.replace(/\.(js|mjs|cjs|jsx)$/, '');
  if (noExt !== base) for (const e of ['.ts', '.tsx']) if (fileIndex.has(noExt + e)) return noExt + e;
  return null;
}
const npmNames = new Map(packages.filter((p) => p.npmName && p.dir !== '.').map((p) => [p.npmName, p]));
// Result: { file } internal and resolved, { file: null } internal and unresolved, { ext } external, {} ignored.
function resolveJs(spec, fromRel, pkg) {
  if (spec.startsWith('.')) return { file: resolveJsPath(path.join(path.dirname(fromRel), spec)) };
  for (const [prefix, target] of pkg.aliases) {
    if (prefix && spec.startsWith(prefix)) { const r = resolveJsPath(target + spec.slice(prefix.length)); if (r) return { file: r }; }
  }
  for (const [name, p] of npmNames) {
    if (spec === name || spec.startsWith(name + '/')) {
      const sub = spec.slice(name.length + 1);
      return { file: sub ? (resolveJsPath(p.dir + '/src/' + sub) || resolveJsPath(p.dir + '/' + sub)) : (resolveJsPath(p.dir + '/src/index') || resolveJsPath(p.dir + '/index')) };
    }
  }
  if (spec.startsWith('node:') || spec.startsWith('#') || spec.startsWith('/')) return {};
  const name = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
  return NODE_BUILTINS.has(name) ? {} : { ext: name };
}
function resolvePy(mod, names, fromRel, pkg) {
  const dots = (mod.match(/^\.+/) || [''])[0].length;
  const parts = mod.slice(dots).split('.').filter(Boolean);
  const bases = [];
  if (dots) { let d = path.posix.dirname(fromRel); for (let i = 1; i < dots; i++) d = path.posix.dirname(d); bases.push(d === '.' ? '' : d + '/'); }
  else { const pd = pkg.dir === '.' ? '' : pkg.dir + '/'; bases.push(pd, pd + 'src/'); }
  for (const b of bases) {
    for (const n of names) { const c = b + [...parts, n].join('/'); if (fileIndex.has(c + '.py')) return { file: c + '.py' }; }
    for (let k = parts.length; k > 0; k--) {
      const c = b + parts.slice(0, k).join('/');
      if (fileIndex.has(c + '.py')) return { file: c + '.py' };
      if (fileIndex.has(c + '/__init__.py')) return { file: c + '/__init__.py' };
    }
  }
  if (dots) return { file: null };
  if (!parts.length) return {};
  return PY_STDLIB.has(parts[0]) ? {} : { ext: parts[0] };
}
// A Go import names a package directory: the edge goes to the first file of that directory.
const goDirFile = new Map();
for (const f of files) if (f.lang === 'go') { const d = path.posix.dirname(f.rel); if (!goDirFile.has(d)) goDirFile.set(d, f.rel); }
function resolveGo(spec) {
  for (const p of packages) {
    if (p.goMod && (spec === p.goMod || spec.startsWith(p.goMod + '/'))) {
      const d = posix(path.join(p.dir, spec.slice(p.goMod.length + 1) || '.')).replace(/^\.\/?/, '') || '.';
      return { file: goDirFile.get(d) || null };
    }
  }
  if (!spec.split('/')[0].includes('.')) return {};
  return { ext: spec.split('/').slice(0, 3).join('/') };
}

// ---------------------------------------------------------------- imports and entrypoints
// A module specifier never contains whitespace: this keeps prose such as "import's queue" out.
const JS_IMPORT = /\b(?:import|export)\s[^'"`;]*?\bfrom\s*['"]([^'"\s]+)['"]|\bimport\s*['"]([^'"\s]+)['"]|\brequire\(\s*['"]([^'"\s]+)['"]\s*\)|\bimport\(\s*['"]([^'"\s]+)['"]\s*\)/g;
const ENTRY = {
  js: [
    ['http-route', /\b(?:app|router|server|api|fastify|routes?)\.(get|post|put|patch|delete|all)\(\s*['"`](\/[^'"`]*)['"`]/g, (m) => m[1].toUpperCase() + ' ' + m[2]],
    ['http-route', /@(Get|Post|Put|Patch|Delete)\(\s*['"`]?([^'"`)]*)/g, (m, src) => m[1].toUpperCase() + ' ' + ('/' + [((src.match(/@Controller\(\s*['"`]([^'"`]*)/) || [])[1] || ''), m[2]].filter(Boolean).join('/')).replace(/\/+/g, '/')],
    ['command', /\.command\(\s*['"`]([\w:-]+)/g, (m) => m[1]],
    ['job', /cron\.schedule\(\s*['"`]([^'"`]+)|new\s+Worker\(\s*['"`]([\w:-]+)/g, (m) => m[1] || m[2]],
  ],
  py: [
    ['http-route', /@\w+\.(get|post|put|patch|delete|route)\(\s*['"]([^'"]+)['"]/g, (m) => (m[1] === 'route' ? 'ANY' : m[1].toUpperCase()) + ' ' + m[2]],
    ['command', /@\w+\.command\(\s*(?:['"]([\w:-]+)['"])?[^)]*\)\s*\n\s*(?:async\s+)?def\s+(\w+)/g, (m) => m[1] || m[2]],
    ['job', /@(?:shared_task|\w+\.task)\b[^\n]*\n\s*(?:async\s+)?def\s+(\w+)/g, (m) => m[1]],
  ],
  go: [
    ['http-route', /\.(?:HandleFunc|Handle|GET|POST|PUT|PATCH|DELETE|Get|Post|Put|Patch|Delete)\(\s*"((?:[A-Z]+ )?\/[^"]*)"/g, (m) => m[1]],
    ['command', /Use:\s*"([\w:-]+)/g, (m) => m[1]],
  ],
};
const lineOf = (src, idx) => src.slice(0, idx).split('\n').length;

const edgeSet = new Set();
const externals = new Map();
const entrypoints = [];
const noGraph = {};
let unresolved = 0;

files.forEach((f, i) => {
  const src = readText(path.join(root, f.rel));
  f.loc = src ? src.split('\n').length : 0;
  if (!GRAPH_LANGS.has(f.lang)) { noGraph[f.lang] = (noGraph[f.lang] || 0) + 1; return; }
  if (!src) return;
  const pkg = pkgOf(f.rel);
  const found = [];
  if (f.lang === 'js') {
    for (const m of src.matchAll(JS_IMPORT)) found.push(resolveJs(m[1] || m[2] || m[3] || m[4], f.rel, pkg));
  } else if (f.lang === 'py') {
    for (const m of src.matchAll(/^\s*from\s+([.\w]+)\s+import\s+([^\n#]+)/gm)) found.push(resolvePy(m[1], m[2].replace(/[()]/g, '').split(',').map((s) => s.trim().split(/\s+/)[0]).filter(Boolean), f.rel, pkg));
    for (const m of src.matchAll(/^\s*import\s+([\w.]+)/gm)) found.push(resolvePy(m[1], [], f.rel, pkg));
  } else {
    const blocks = [...src.matchAll(/import\s*\(([\s\S]*?)\)/g)].map((m) => m[1]).join('\n') + '\n' + [...src.matchAll(/^import\s+(?:[\w.]+\s+)?("[^"]+")/gm)].map((m) => m[1]).join('\n');
    for (const m of blocks.matchAll(/"([^"]+)"/g)) found.push(resolveGo(m[1]));
  }
  for (const r of found) {
    if (r.file) { const to = fileIndex.get(r.file); if (to !== i) edgeSet.add(i + ' ' + to); }
    else if (r.ext) { if (!externals.has(r.ext)) externals.set(r.ext, new Set()); externals.get(r.ext).add(i); }
    else if (r.file === null) unresolved += 1;
  }
  for (const [kind, re, name] of ENTRY[f.lang]) {
    for (const m of src.matchAll(re)) entrypoints.push({ kind, name: name(m, src), file: f.rel, line: lineOf(src, m.index) });
  }
  if (f.lang === 'js') {
    if (pkg.next) {
      const m = inPkg(pkg, f.rel).match(/^(?:src\/)?app\/(?:(.*)\/)?(page|route)\.[jt]sx?$/);
      if (m) entrypoints.push({ kind: m[2] === 'page' ? 'screen' : 'http-route', name: '/' + (m[1] || '').replace(/\([^)]*\)\/?/g, ''), file: f.rel, line: 1 });
    }
    if (/^\s*(?:\/\/[^\n]*\n\s*|\/\*[\s\S]*?\*\/\s*)*['"]use server['"]/.test(src)) entrypoints.push({ kind: 'server-action', name: f.rel, file: f.rel, line: 1 });
  }
});

const imports = [...edgeSet].map((k) => k.split(' ').map(Number)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);

// ---------------------------------------------------------------- cycles (Tarjan SCC, iterative)
const adj = new Map();
for (const [a, b] of imports) { if (!adj.has(a)) adj.set(a, []); adj.get(a).push(b); }
const cycles = [];
{
  let idx = 0; const index = new Map(); const low = new Map(); const stack = []; const on = new Set();
  for (let start = 0; start < files.length; start++) {
    if (index.has(start)) continue;
    const work = [[start, 0]];
    while (work.length) {
      const frame = work[work.length - 1]; const v = frame[0]; const i = frame[1];
      if (i === 0) { index.set(v, idx); low.set(v, idx); idx += 1; stack.push(v); on.add(v); }
      const next = (adj.get(v) || [])[i];
      if (next !== undefined) {
        frame[1] += 1;
        if (!index.has(next)) work.push([next, 0]);
        else if (on.has(next)) low.set(v, Math.min(low.get(v), index.get(next)));
      } else {
        if (low.get(v) === index.get(v)) {
          const comp = []; let w;
          do { w = stack.pop(); on.delete(w); comp.push(w); } while (w !== v);
          if (comp.length > 1) cycles.push(comp.sort((a, b) => a - b));
        }
        work.pop();
        if (work.length) { const p = work[work.length - 1][0]; low.set(p, Math.min(low.get(p), low.get(v))); }
      }
    }
  }
}
cycles.sort((a, b) => a[0] - b[0]);

// ---------------------------------------------------------------- output
let sha = null;
try { sha = execFileSync('git', ['-C', root, 'rev-parse', '--short', 'HEAD'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { /* not a git repository */ }
const languages = {};
for (const f of files) languages[f.lang] = (languages[f.lang] || 0) + 1;

const structure = {
  version: 1,
  meta: { name: path.basename(root), sha, extractor: 'scan.mjs', files: files.length, tests, languages, noGraph, unresolved },
  files: files.map((f) => [f.rel, f.loc]),
  imports,
  externals: [...externals.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([name, uses]) => ({ name, kind: externalKind(name), uses: [...uses].sort((a, b) => a - b) })),
  entrypoints: entrypoints.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line)),
  cycles,
};

const warnings = [];
const graphFiles = files.filter((f) => GRAPH_LANGS.has(f.lang)).length;
if (!files.length) warnings.push('No source files found under ' + root + '.');
if (graphFiles > 5 && !imports.length) warnings.push('Source files found but zero imports resolved: alias or import style not recognised. The structure view will be empty.');
if (Object.keys(noGraph).length) warnings.push('Languages without import extraction (files counted, imports missing): ' + Object.entries(noGraph).map(([l, n]) => l + ' ' + n).join(', ') + '.');
if (unresolved) warnings.push(unresolved + ' internal-looking imports did not resolve to a file.');
if (!entrypoints.length) warnings.push('No entrypoints detected: find them by reading the code.');

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(structure) + '\n');
for (const w of warnings) console.error('warning: ' + w);
console.log(`scan: ${files.length} files, ${imports.length} imports, ${externals.size} external packages, ${cycles.length} cycles, ${entrypoints.length} entrypoints -> ${outFile}`);
