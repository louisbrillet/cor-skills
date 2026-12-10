#!/usr/bin/env node
// Validates atlas.json against the repository and structure.json, links the three
// parts of the atlas through file paths, and writes the Markdown pages and atlas.html.
// No dependencies, no installs.
//
// Usage: node render.mjs <repo> [--dir <dir>] [--model <file>] [--structure <file>] [--check]
//   --dir        output directory, default <repo>/docs/atlas
//   --model      default <dir>/atlas.json
//   --structure  default <dir>/structure.json (written by scan.mjs)
//   --check      validate and print the report, write nothing
// Exit code 1: at least one ERROR; nothing is written.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MARKER = '<!-- archi-atlas:generated';
const MANUAL_RE = /<!-- manual -->[\s\S]*?<!-- \/manual -->/;
const MANUAL_EMPTY = '<!-- manual -->\n<!-- /manual -->';
const ID_RE = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const LIMITS = { containers: 20, components: 15, processes: 16, steps: 16, exceptions: 12, description: 140, say: 220, reach: 3 };

// ---------------------------------------------------------------- arguments
const argv = process.argv.slice(2);
const VALUE_OPTS = ['--dir', '--model', '--structure'];
const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const repoArg = argv.find((a, i) => !a.startsWith('--') && !VALUE_OPTS.includes(argv[i - 1]));
if (!repoArg) { console.error('usage: node render.mjs <repo> [--dir <dir>] [--model <file>] [--structure <file>] [--check]'); process.exit(1); }
const repo = path.resolve(repoArg);
const dir = path.resolve(opt('--dir') || path.join(repo, 'docs/atlas'));
const modelFile = path.resolve(opt('--model') || path.join(dir, 'atlas.json'));
const structureFile = path.resolve(opt('--structure') || path.join(dir, 'structure.json'));
const checkOnly = argv.includes('--check');

const posix = (p) => p.split(path.sep).join('/');
const readOrNull = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const errors = []; const warns = [];
const err = (m) => errors.push(m);
const warn = (m) => warns.push(m);
function finish(code) {
  for (const w of warns) console.error('WARN  ' + w);
  for (const e of errors) console.error('ERROR ' + e);
  process.exit(code);
}
function loadJson(file, hint) {
  const text = readOrNull(file);
  if (text === null) { err(`${posix(path.relative(repo, file))} not found. ${hint}`); finish(1); }
  try { return JSON.parse(text); } catch (e) { err(`${posix(path.relative(repo, file))} is not valid JSON: ${e.message}`); finish(1); }
}

const model = loadJson(modelFile, 'Write the model first; fields are in references/model.md.');
const structure = loadJson(structureFile, 'Run scripts/scan.mjs <repo> first.');

// ---------------------------------------------------------------- repository access
const statCache = new Map();
function stat(rel) {
  if (!statCache.has(rel)) { let s = null; try { s = fs.statSync(path.join(repo, rel)); } catch { /* missing */ } statCache.set(rel, s); }
  return statCache.get(rel);
}
const lineCache = new Map();
function linesOf(rel) {
  if (!lineCache.has(rel)) lineCache.set(rel, (readOrNull(path.join(repo, rel)) || '').split('\n'));
  return lineCache.get(rel);
}
function checkPath(where, p) {
  if (typeof p !== 'string' || !p) { err(`${where}: path is missing`); return null; }
  if (p.startsWith('/') || p.startsWith('..') || p.includes('\\')) { err(`${where}: "${p}" must be relative to the repository root, with forward slashes`); return null; }
  if (p.endsWith('*')) {
    // "dir/prefix*": every file of dir whose name starts with prefix
    const d = path.posix.dirname(p); const base = path.posix.basename(p).slice(0, -1);
    let names = []; try { names = fs.readdirSync(path.join(repo, d)); } catch { /* missing */ }
    if (!base || !names.some((n) => n.startsWith(base))) { err(`${where}: "${p}" matches no file`); return null; }
    return { isFile: () => false };
  }
  const s = stat(p);
  if (!s) { err(`${where}: "${p}" does not exist`); return null; }
  return s;
}
// evidence: "path" or "path:line"
function parseEvidence(ev) {
  const m = /^(.*?)(?::(\d+))?$/.exec(String(ev));
  return { path: m[1], line: m[2] ? Number(m[2]) : null };
}
function checkEvidence(where, ev) {
  if (typeof ev !== 'string' || !ev) { err(`${where}: evidence is missing`); return; }
  const { path: p, line } = parseEvidence(ev);
  const s = checkPath(where + ' evidence', p);
  if (!s) return;
  if (!s.isFile()) { err(`${where}: evidence "${p}" must be a file`); return; }
  if (line !== null && (line < 1 || line > linesOf(p).length)) err(`${where}: evidence "${ev}" is beyond the end of the file (${linesOf(p).length} lines)`);
}
// code: { path, line?, symbol? }. strict: line and symbol are required (process steps and exceptions).
function checkCode(where, code, strict) {
  if (!code || typeof code !== 'object') { err(`${where}: code is missing`); return false; }
  const s = checkPath(where + ' code', code.path);
  if (!s) return false;
  if (strict && (!code.line || !code.symbol)) { err(`${where}: code needs path, line, and symbol`); return false; }
  if (code.line === undefined && code.symbol === undefined) return true;
  if (!s.isFile()) { err(`${where}: "${code.path}" is a directory; line and symbol need a file`); return false; }
  const lines = linesOf(code.path);
  if (code.line !== undefined) {
    if (!Number.isInteger(code.line) || code.line < 1 || code.line > lines.length) { err(`${where}: line ${code.line} is outside ${code.path} (${lines.length} lines)`); return false; }
    if (code.symbol && !lines.slice(Math.max(0, code.line - 3), code.line + 2).some((l) => l.includes(code.symbol))) {
      err(`${where}: symbol "${code.symbol}" is not within two lines of ${code.path}:${code.line}; open the file and correct the line`); return false;
    }
  } else if (code.symbol && !lines.some((l) => l.includes(code.symbol))) { err(`${where}: symbol "${code.symbol}" does not appear in ${code.path}`); return false; }
  return true;
}

// ---------------------------------------------------------------- elements
const list = (v) => (Array.isArray(v) ? v : []);
const index = new Map();
function addElement(type, el, parent, where) {
  if (!el || typeof el !== 'object') { err(`${where}: must be an object`); return; }
  if (typeof el.id !== 'string' || !ID_RE.test(el.id)) { err(`${where}: id "${el.id}" must be lowercase letters, digits, and single hyphens, starting with a letter`); return; }
  if (index.has(el.id)) { err(`${where}: id "${el.id}" is used twice`); return; }
  index.set(el.id, { type, el, parent });
  for (const f of ['name', 'description']) if (typeof el[f] !== 'string' || !el[f].trim()) err(`${type} "${el.id}": ${f} is missing`);
  if (typeof el.description === 'string' && el.description.length > LIMITS.description) warn(`${type} "${el.id}": description is ${el.description.length} characters; keep it under ${LIMITS.description}`);
}
if (model.version !== 1) err('version must be 1');
addElement('system', model.system, null, 'system');
list(model.people).forEach((p, i) => addElement('person', p, null, `people[${i}]`));
list(model.externals).forEach((x, i) => {
  addElement('external', x, null, `externals[${i}]`);
  checkEvidence(`external "${x.id}"`, x.evidence);
  if (x.packages !== undefined && !list(x.packages).every((p) => typeof p === 'string')) err(`external "${x.id}": packages must be a list of package names`);
});
if (!list(model.containers).length) err('containers needs at least one entry');
list(model.containers).forEach((c, i) => {
  addElement('container', c, model.system && model.system.id, `containers[${i}]`);
  if (typeof c.technology !== 'string' || !c.technology.trim()) err(`container "${c.id}": technology is missing`);
  if (c.path) checkPath(`container "${c.id}"`, c.path);
  else if (c.evidence) checkEvidence(`container "${c.id}"`, c.evidence);
  else err(`container "${c.id}": needs path (its code) or evidence (where it is declared)`);
  if (c.packages !== undefined && (c.path || !list(c.packages).every((p) => typeof p === 'string'))) err(`container "${c.id}": packages is a list of package names, for containers without code`);
  if (!c.path && list(c.components).length) err(`container "${c.id}": components need a container with a path`);
  list(c.components).forEach((k, j) => {
    addElement('component', k, c.id, `containers[${i}].components[${j}]`);
    if (!list(k.code).length) err(`component "${k.id}": code needs at least one entry`);
    list(k.code).forEach((code, n) => checkCode(`component "${k.id}" code[${n}]`, code, false));
  });
  if (list(c.components).length > LIMITS.components) warn(`container "${c.id}": ${c.components.length} components; group them to ${LIMITS.components} or fewer`);
});
if (list(model.containers).length > LIMITS.containers) warn(`${model.containers.length} containers; group them to ${LIMITS.containers} or fewer`);

const typeOf = (id) => index.get(id) && index.get(id).type;
const parentOf = (id) => index.get(id) && index.get(id).parent;
const nameOf = (id) => (index.get(id) ? index.get(id).el.name : id);
// A relation endpoint x covers element e when it is e or the container of e.
const covers = (x, e) => x === e || parentOf(e) === x;

// ---------------------------------------------------------------- relations
const relations = [];
const seenRel = new Set();
list(model.relations).forEach((r, i) => {
  const where = `relations[${i}] (${r && r.from} -> ${r && r.to})`;
  if (!r || !index.has(r.from) || !index.has(r.to)) { err(`${where}: unknown id`); return; }
  if (r.from === r.to) { err(`${where}: an element cannot relate to itself`); return; }
  if (parentOf(r.from) === r.to || parentOf(r.to) === r.from) { err(`${where}: a relation between an element and its own parent is not allowed`); return; }
  const sys = model.system && model.system.id;
  if ((r.from === sys && typeOf(r.to) === 'component') || (r.to === sys && typeOf(r.from) === 'component')) { err(`${where}: the system cannot relate to its own components`); return; }
  if (typeof r.description !== 'string' || !r.description.trim()) err(`${where}: description is missing`);
  const withPerson = typeOf(r.from) === 'person' || typeOf(r.to) === 'person';
  if (r.evidence) checkEvidence(where, r.evidence);
  else if (!withPerson) err(`${where}: evidence is required between software elements`);
  const key = r.from + '>' + r.to + '>' + r.description;
  if (seenRel.has(key)) { err(`${where}: duplicate relation`); return; }
  seenRel.add(key);
  relations.push(r);
});
for (const [id, x] of index) {
  if (x.type === 'system') continue;
  const linked = relations.some((r) => r.from === id || r.to === id || parentOf(r.from) === id || parentOf(r.to) === id);
  if (!linked) warn(`${x.type} "${id}" has no relation; connect it or remove it`);
}
const linkedEither = (a, b) => relations.some((r) => (covers(r.from, a) && covers(r.to, b)) || (covers(r.from, b) && covers(r.to, a)));
const declared = (a, b) => relations.some((r) => covers(r.from, a) && covers(r.to, b));

// ---------------------------------------------------------------- ownership: file -> component
const claims = [];
const containersWithPath = list(model.containers).filter((c) => c && c.path).sort((a, b) => b.path.length - a.path.length);
for (const c of list(model.containers)) for (const k of list(c.components)) for (const code of list(k.code)) {
  if (!code || typeof code.path !== 'string') continue;
  const other = claims.find((x) => x.path === code.path && x.id !== k.id);
  if (other) err(`components "${other.id}" and "${k.id}" both claim "${code.path}"; a path belongs to one component`);
  claims.push({ path: code.path, id: k.id });
}
claims.sort((a, b) => b.path.length - a.path.length);
const under = (file, p) => (p.endsWith('*') ? file.startsWith(p.slice(0, -1)) : p === '.' || file === p || file.startsWith(p + '/'));
const componentOf = (file) => { const c = claims.find((x) => under(file, x.path)); return c ? c.id : null; };
const containerOf = (file) => { const c = containersWithPath.find((x) => under(file, x.path)); return c || null; };
// The element that owns a file: its component, or its container when the container has no components.
function ownerOf(file) {
  const k = componentOf(file);
  if (k) return k;
  const c = containerOf(file);
  return c && !list(c.components).length ? c.id : null;
}

// ---------------------------------------------------------------- processes
const processes = [];
if (list(model.processes).length > LIMITS.processes) err(`${model.processes.length} processes; keep ${LIMITS.processes} or fewer`);
list(model.processes).forEach((p, i) => {
  const pw = `process "${p && p.id}"`;
  if (!p || typeof p.id !== 'string' || !ID_RE.test(p.id)) { err(`processes[${i}]: id "${p && p.id}" is invalid`); return; }
  if (index.has(p.id) || processes.some((x) => x.id === p.id)) { err(`${pw}: id is used twice`); return; }
  for (const f of ['name', 'trigger']) if (typeof p[f] !== 'string' || !p[f].trim()) err(`${pw}: ${f} is missing`);
  const steps = list(p.steps);
  if (steps.length < 2 || steps.length > LIMITS.steps) err(`${pw}: ${steps.length} steps; a process has 2 to ${LIMITS.steps}. Split a longer one in two.`);
  const out = { id: p.id, name: p.name, trigger: p.trigger, steps: [], exceptions: [] };
  const visited = []; const citedLines = new Map();
  steps.forEach((s, j) => {
    const sw = `${pw} step ${j + 1}`;
    if (!s || typeof s.say !== 'string' || !s.say.trim()) { err(`${sw}: say is missing`); return; }
    if (s.say.length > LIMITS.say) err(`${sw}: say is ${s.say.length} characters; one sentence of ${LIMITS.say} or fewer`);
    let at = s.at;
    if (s.code) {
      if (!checkCode(sw, s.code, true)) return;
      const owner = ownerOf(s.code.path);
      if (!owner) { err(`${sw}: ${s.code.path} is owned by no component; add a component whose code covers it, or extend an existing one`); return; }
      if (at && at !== owner) { err(`${sw}: at is "${at}" but ${s.code.path} belongs to "${owner}"`); return; }
      at = owner;
      const key = s.code.path + ':' + s.code.line;
      if (citedLines.has(key)) warn(`${sw}: cites the same line as step ${citedLines.get(key)} (${key})`);
      citedLines.set(key, j + 1);
    } else if (typeOf(at) !== 'person') { err(`${sw}: code is required unless at is a person`); return; }
    if (s.to !== undefined) {
      if (!index.has(s.to) || typeOf(s.to) === 'system') { err(`${sw}: to "${s.to}" is not a person, an external system, a container, or a component`); return; }
      if (s.to !== at && typeOf(at) !== 'person' && typeOf(s.to) !== 'person' && !linkedEither(at, s.to)) {
        err(`${sw}: goes ${at} -> ${s.to} but no relation links them; add the relation with evidence or correct the step`); return;
      }
    }
    if (s.kind !== undefined && s.kind !== 'loop') { err(`${sw}: kind can only be "loop"`); return; }
    if (s.kind === 'loop' && (!s.to || !visited.includes(s.to))) { err(`${sw}: a loop step needs "to" set to an element already visited`); return; }
    out.steps.push({ n: j + 1, at, to: s.to || null, say: s.say, code: s.code || null, kind: s.kind || 'step' });
    for (const id of [at, s.to]) if (id && !visited.includes(id)) visited.push(id);
  });
  const exceptions = list(p.exceptions);
  if (exceptions.length > LIMITS.exceptions) err(`${pw}: ${exceptions.length} exceptions; keep ${LIMITS.exceptions} or fewer`);
  exceptions.forEach((x, j) => {
    const xw = `${pw} exception ${j + 1}`;
    if (!x || !Number.isInteger(x.step) || x.step < 1 || x.step > steps.length) { err(`${xw}: step ${x && x.step} is not a step number of this process`); return; }
    const step = out.steps.find((s) => s.n === x.step);
    if (!step) return; // its step was refused above
    if (x.kind !== 'error' && x.kind !== 'edge') { err(`${xw}: kind must be "error" or "edge"`); return; }
    if (typeof x.say !== 'string' || !x.say.trim()) { err(`${xw}: say is missing`); return; }
    if (x.say.length > LIMITS.say) err(`${xw}: say is ${x.say.length} characters; one sentence of ${LIMITS.say} or fewer`);
    if (!checkCode(xw, x.code, true)) return;
    if (step.code && step.code.path === x.code.path && step.code.line === x.code.line) { err(`${xw}: cites the same line as its step; cite the check, catch, or throw itself`); return; }
    if (x.to !== undefined && (!index.has(x.to) || typeOf(x.to) === 'system')) { err(`${xw}: to "${x.to}" is unknown`); return; }
    out.exceptions.push({ step: x.step, kind: x.kind, say: x.say, code: x.code, to: x.to || null });
    if (x.to && !visited.includes(x.to)) visited.push(x.to);
  });
  out.elements = visited;
  if (out.steps.length && visited.length < 2) warn(`${pw}: every step stays in "${visited[0]}"; a process that never leaves one element reads as a call tree`);
  if (out.steps.length === steps.length && !out.exceptions.length) warn(`${pw}: no error or edge case; read the cited functions again before accepting it`);
  processes.push(out);
});

if (errors.length) finish(1);

// ---------------------------------------------------------------- structure, linked to components
const files = list(structure.files);
const owner = files.map(([f]) => componentOf(f));
const fileContainer = files.map(([f]) => { const c = containerOf(f); return c ? c.id : null; });
const stats = {};
const statOf = (id) => (stats[id] ||= { files: 0, loc: 0, fanIn: 0, fanOut: 0, cycle: false, entrypoints: 0 });
for (const c of list(model.containers)) { statOf(c.id); for (const k of list(c.components)) statOf(k.id); }
const unownedDirs = new Map();
let ownedCount = 0; let inContainers = 0;
files.forEach(([f, loc], i) => {
  if (fileContainer[i]) { inContainers += 1; const s = statOf(fileContainer[i]); s.files += 1; s.loc += loc; }
  if (owner[i]) { ownedCount += 1; const s = statOf(owner[i]); s.files += 1; s.loc += loc; return; }
  const c = fileContainer[i] && index.get(fileContainer[i]).el;
  if (c && list(c.components).length) { const d = path.posix.dirname(f); unownedDirs.set(d, (unownedDirs.get(d) || 0) + 1); }
});

const edgeMap = new Map();
for (const [a, b] of list(structure.imports)) {
  const from = owner[a]; const to = owner[b];
  if (!from || !to || from === to) continue;
  const key = from + '>' + to;
  if (!edgeMap.has(key)) edgeMap.set(key, { from, to, count: 0, sample: [files[a][0], files[b][0]] });
  edgeMap.get(key).count += 1;
}
const imports = [...edgeMap.values()].map((e) => ({ ...e, declared: declared(e.from, e.to) }));
for (const e of imports) { statOf(e.from).fanOut += 1; statOf(e.to).fanIn += 1; }

// component cycles (Tarjan SCC)
const cycles = [];
{
  const adj = new Map(); for (const e of imports) { if (!adj.has(e.from)) adj.set(e.from, []); adj.get(e.from).push(e.to); }
  let n = 0; const idx = new Map(); const low = new Map(); const stack = []; const on = new Set();
  const visit = (v) => {
    idx.set(v, n); low.set(v, n); n += 1; stack.push(v); on.add(v);
    for (const w of adj.get(v) || []) {
      if (!idx.has(w)) { visit(w); low.set(v, Math.min(low.get(v), low.get(w))); }
      else if (on.has(w)) low.set(v, Math.min(low.get(v), idx.get(w)));
    }
    if (low.get(v) === idx.get(v)) { const comp = []; let w; do { w = stack.pop(); on.delete(w); comp.push(w); } while (w !== v); if (comp.length > 1) cycles.push(comp.sort()); }
  };
  for (const id of Object.keys(stats)) if (!idx.has(id) && adj.has(id)) visit(id);
}
for (const c of cycles) for (const id of c) statOf(id).cycle = true;
const inCycle = (a, b) => cycles.some((c) => c.includes(a) && c.includes(b));
for (const e of imports) e.cycle = inCycle(e.from, e.to);

// external packages -> external systems
const pkgExternal = (name) => {
  const x = [...list(model.externals), ...list(model.containers).filter((c) => c && !c.path)].find((e) => list(e.packages).some((p) => name === p || name.startsWith(p + '/')));
  return x ? x.id : null;
};
const extMap = new Map(); const unmappedPackages = [];
for (const x of list(structure.externals)) {
  const target = pkgExternal(x.name);
  if (!target) { if (x.kind) unmappedPackages.push({ name: x.name, kind: x.kind, files: x.uses.length }); continue; }
  for (const i of x.uses) {
    const from = owner[i]; if (!from) continue;
    const key = from + '>' + target;
    if (!extMap.has(key)) extMap.set(key, { from, to: target, count: 0, sample: [files[i][0], x.name] });
    extMap.get(key).count += 1;
  }
}
const externalUse = [...extMap.values()].map((e) => ({ ...e, declared: declared(e.from, e.to) }));

// declared relations between components of one container that no import supports
const noImport = relations.filter((r) => typeOf(r.from) === 'component' && typeOf(r.to) === 'component' && parentOf(r.from) === parentOf(r.to)
  && statOf(r.from).files && statOf(r.to).files && !edgeMap.has(r.from + '>' + r.to) && !edgeMap.has(r.to + '>' + r.from))
  .map((r) => ({ from: r.from, to: r.to, description: r.description, evidence: r.evidence }));

// entrypoints and their import reach
const fileAdj = new Map();
for (const [a, b] of list(structure.imports)) { if (!fileAdj.has(a)) fileAdj.set(a, []); fileAdj.get(a).push(b); }
const fileIdx = new Map(files.map(([f], i) => [f, i]));
const entryByFile = new Map();
for (const e of list(structure.entrypoints)) {
  if (!entryByFile.has(e.file)) entryByFile.set(e.file, { file: e.file, line: e.line, kind: e.kind, names: [] });
  if (!entryByFile.get(e.file).names.includes(e.name)) entryByFile.get(e.file).names.push(e.name);
}
const entrypoints = [...entryByFile.values()].map((e) => {
  const start = fileIdx.get(e.file);
  const own = start === undefined ? null : owner[start];
  const reach = [];
  if (start !== undefined) {
    const seen = new Set([start]); let frontier = [start];
    for (let d = 0; d <= LIMITS.reach && frontier.length; d++) {
      const next = [];
      for (const f of frontier) {
        if (owner[f] && !reach.includes(owner[f])) reach.push(owner[f]);
        for (const t of fileAdj.get(f) || []) if (!seen.has(t)) { seen.add(t); next.push(t); }
      }
      frontier = next;
    }
  }
  if (own) statOf(own).entrypoints += 1;
  return { ...e, owner: own, reach };
});

const drift = {
  undeclared: [...imports, ...externalUse].filter((e) => !e.declared).sort((a, b) => b.count - a.count),
  noImport,
  unowned: [...unownedDirs.entries()].map(([d, n]) => ({ dir: d, files: n })).sort((a, b) => b.files - a.files),
  unmappedPackages,
  coverage: { owned: ownedCount, inContainers, total: files.length },
};
const fileCycles = list(structure.cycles).map((c) => c.map((i) => files[i][0]));

let headSha = null;
try { headSha = execFileSync('git', ['-C', repo, 'rev-parse', '--short', 'HEAD'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { /* not a git repository */ }
const meta = structure.meta || {};
if (headSha && meta.sha && headSha !== meta.sha) warn(`structure.json was scanned at ${meta.sha}, the repository is at ${headSha}; run scan.mjs again`);
const gone = files.filter(([f]) => !stat(f)).length;
if (gone) warn(`${plural(gone, 'file')} listed in structure.json no longer exist; run scan.mjs again`);
if (drift.undeclared.length) warn(`${plural(drift.undeclared.length, 'import')} between components without a declared relation, for example ${drift.undeclared.slice(0, 5).map((e) => `${e.from} -> ${e.to} (${e.sample[0]})`).join('; ')}. Add the relation with evidence, or leave it and say why.`);
if (noImport.length) warn(`${plural(noImport.length, 'relation')} inside one container without any import between the two components: ${noImport.slice(0, 5).map((r) => `${r.from} -> ${r.to}`).join('; ')}. Check the evidence.`);
if (inContainers && ownedCount < inContainers * 0.8 && drift.unowned.length) warn(`${inContainers - ownedCount} of ${inContainers} source files belong to no component, mostly under ${drift.unowned.slice(0, 4).map((u) => u.dir).join(', ')}`);
if (unmappedPackages.length) warn(`packages that reach outside and map to no external system or data store: ${unmappedPackages.map((p) => p.name).join(', ')}. Add them to an external's "packages", or leave them and say why.`);
if (cycles.length) warn(`${plural(cycles.length, 'import cycle')} between components: ${cycles.map((c) => c.join(' <-> ')).join('; ')}`);

// ---------------------------------------------------------------- diagrams: relations lifted to a level
function lift(id, level, containerId) {
  const x = index.get(id);
  if (level === 'context') return x.type === 'container' || x.type === 'component' ? model.system.id : id;
  if (level === 'container') return x.type === 'component' ? x.parent : id;
  return x.type === 'component' && x.parent !== containerId ? x.parent : id;
}
function edgesAt(level, containerId) {
  const groups = new Map();
  for (const r of relations) {
    const from = lift(r.from, level, containerId); const to = lift(r.to, level, containerId);
    if (from === to) continue;
    if (level !== 'context' && (from === model.system.id || to === model.system.id)) continue;
    if (level === 'component' && ![from, to].some((id) => parentOf(id) === containerId && typeOf(id) === 'component')) continue;
    const key = from + '>' + to;
    if (!groups.has(key)) groups.set(key, { from, to, exact: [], lifted: [] });
    groups.get(key)[from === r.from && to === r.to ? 'exact' : 'lifted'].push(r);
  }
  return [...groups.values()].map((g) => {
    const rels = g.exact.length ? g.exact : g.lifted;
    const uniq = (xs) => [...new Set(xs.filter(Boolean))];
    const descs = uniq(rels.map((r) => r.description));
    return { from: g.from, to: g.to, description: descs.slice(0, 2).join(' / ') + (descs.length > 2 ? ` (+${descs.length - 2})` : ''),
      technology: uniq(rels.map((r) => r.technology)).join(', '), evidence: uniq([...g.exact, ...g.lifted].map((r) => r.evidence)) };
  });
}

// ---------------------------------------------------------------- Markdown pages
const mm = (s) => String(s).replace(/#/g, '#35;').replace(/"/g, '#quot;').replace(/</g, '#lt;').replace(/>/g, '#gt;');
const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
const nodeId = (id) => 'n_' + id.replace(/-/g, '_');
function wrap(text, width) {
  const out = []; let line = '';
  for (const w of String(text).split(/\s+/)) {
    if (line && (line + ' ' + w).length > width) { out.push(line); line = w; } else line = line ? line + ' ' + w : w;
  }
  if (line) out.push(line);
  return out;
}
const TAG = { person: 'Person', system: 'Software system', external: 'External system', container: 'Container', component: 'Component' };
function drawNode(id, indent = '  ') {
  const { type, el } = index.get(id);
  const tag = type === 'container' || type === 'component' ? `${TAG[type]}${el.technology ? ': ' + el.technology : ''}` : TAG[type];
  const text = [`<b>${mm(el.name)}</b>`, `[${mm(tag)}]`, ...wrap(el.description, 30).map(mm)].join('<br/>');
  const kind = type === 'person' ? 'person' : el.kind;
  const shape = kind === 'person' ? `(["${text}"])` : kind === 'database' || kind === 'storage' ? `[("${text}")]` : kind === 'queue' ? `[["${text}"]]` : `["${text}"]`;
  return `${indent}${nodeId(id)}${shape}:::${type}`;
}
const drawEdges = (edges) => edges.map((e) => `  ${nodeId(e.from)} -->|"${[...wrap(e.description, 26), ...(e.technology ? [`[${e.technology}]`] : [])].map(mm).join('<br/>')}"| ${nodeId(e.to)}`);
const CLASS_DEFS = [
  'classDef person fill:#08427b,stroke:#052e56,color:#ffffff',
  'classDef system fill:#1168bd,stroke:#0b4884,color:#ffffff',
  'classDef container fill:#438dd5,stroke:#2e6295,color:#ffffff',
  'classDef component fill:#85bbf0,stroke:#5d82a8,color:#000000',
  'classDef external fill:#999999,stroke:#6b6b6b,color:#ffffff',
];
function boundary(id, title, inner) {
  const b = 'b_' + id.replace(/-/g, '_');
  return [`  subgraph ${b}["${mm(title)}"]`, ...inner, '  end', `  style ${b} fill:none,stroke:#888888,stroke-dasharray:5 5`];
}
const flowchart = (lines) => ['```mermaid', 'flowchart TB', ...lines, ...CLASS_DEFS.map((l) => '  ' + l), '```'];
const table = (head, rows) => (rows.length ? [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`)] : ['None.']);

function pageContext(page) {
  const fromDir = path.dirname(path.join(dir, page));
  const toRepo = posix(path.relative(fromDir, repo)) || '.';
  const enc = (p) => p.split('/').map(encodeURIComponent).join('/');
  return {
    page: (target) => posix(path.relative(fromDir, path.join(dir, target))),
    code: (p, line) => `[\`${p}${line ? ':' + line : ''}\`](${toRepo}/${enc(p.endsWith('*') ? path.posix.dirname(p) : p)}${line ? '#L' + line : ''})`,
    evidence(ev) { if (!ev) return ''; const e = parseEvidence(ev); return this.code(e.path, e.line); },
  };
}
const pageOf = (id) => {
  const x = index.get(id);
  if (x.type === 'system') return 'containers.md';
  if (x.type === 'container') return list(x.el.components).length ? `components/${id}.md` : null;
  return null;
};
const linkTo = (ctx, id) => { const p = pageOf(id); return p ? `[${nameOf(id)}](${ctx.page(p)})` : nameOf(id); };
const relRows = (ctx, edges) => edges.map((e) => [nameOf(e.from), nameOf(e.to), e.description, e.technology || '', e.evidence.map((v) => ctx.evidence(v)).join('<br/>')]);
const REL_HEAD = ['From', 'To', 'Description', 'Technology', 'Evidence'];
const processesThrough = (ids) => processes.filter((p) => p.elements.some((e) => ids.includes(e)));
const processList = (ctx, ps) => (ps.length ? ps.map((p) => `- [${p.name}](${ctx.page(`processes/${p.id}.md`)}): ${p.trigger}`) : ['None.']);
const crumbs = (ctx, trail) => trail.map(([label, target]) => (target ? `[${label}](${ctx.page(target)})` : `**${label}**`)).join(' / ');

const pages = new Map();
{
  const ctx = pageContext('index.md'); const sys = model.system;
  const edges = edgesAt('context');
  const ids = [...list(model.people).map((p) => p.id), sys.id, ...list(model.externals).map((x) => x.id)];
  pages.set('index.md', [
    `# ${sys.name}: system context`, '',
    crumbs(ctx, [['System context', null], ['Containers', 'containers.md'], ['Structure', 'structure.md']]) + ` · [Interactive atlas](${ctx.page('atlas.html')})`, '',
    sys.description, '',
    '## Diagram', '', ...flowchart([...ids.map((id) => drawNode(id)), ...drawEdges(edges)]), '',
    '## People', '', ...table(['Name', 'Description'], list(model.people).map((p) => [p.name, p.description])), '',
    '## External systems', '', ...table(['Name', 'Description', 'Evidence'], list(model.externals).map((x) => [x.name, x.description, ctx.evidence(x.evidence)])), '',
    '## Relations', '', ...table(REL_HEAD, relRows(ctx, edges)), '',
    '## Processes', '', ...processList(ctx, processes), '',
    `Zoom in: [containers of ${sys.name}](${ctx.page('containers.md')}).`,
  ]);
}
{
  const ctx = pageContext('containers.md'); const sys = model.system;
  const edges = edgesAt('container');
  const used = new Set(edges.flatMap((e) => [e.from, e.to]));
  const outside = [...list(model.people), ...list(model.externals)].map((x) => x.id).filter((id) => used.has(id));
  pages.set('containers.md', [
    `# ${sys.name}: containers`, '',
    crumbs(ctx, [['System context', 'index.md'], ['Containers', null], ['Structure', 'structure.md']]), '',
    '## Diagram', '', ...flowchart([...outside.map((id) => drawNode(id)), ...boundary(sys.id, sys.name, list(model.containers).map((c) => drawNode(c.id, '    '))), ...drawEdges(edges)]), '',
    '## Containers', '',
    ...table(['Container', 'Technology', 'Description', 'Code', 'Files', 'Lines'], list(model.containers).map((c) => [linkTo(ctx, c.id), c.technology, c.description, c.path ? ctx.code(c.path) : ctx.evidence(c.evidence), stats[c.id].files || '', stats[c.id].loc || ''])), '',
    '## Relations', '', ...table(REL_HEAD, relRows(ctx, edges)),
  ]);
}
for (const c of list(model.containers)) {
  if (!list(c.components).length) continue;
  const page = `components/${c.id}.md`; const ctx = pageContext(page);
  const edges = edgesAt('component', c.id);
  const used = new Set(edges.flatMap((e) => [e.from, e.to]));
  const inner = c.components.map((k) => k.id);
  const outside = [...used].filter((id) => !inner.includes(id));
  pages.set(page, [
    `# ${c.name}: components`, '',
    crumbs(ctx, [['System context', 'index.md'], ['Containers', 'containers.md'], [c.name, null]]), '',
    c.description, '',
    '## Diagram', '', ...flowchart([...outside.map((id) => drawNode(id)), ...boundary(c.id, `${c.name} [${c.technology}]`, inner.map((id) => drawNode(id, '    '))), ...drawEdges(edges)]), '',
    '## Components', '',
    ...table(['Component', 'Description', 'Code', 'Files', 'Lines', 'Imported by', 'Imports', 'In a cycle'], c.components.map((k) => [
      k.name + (k.technology ? ` (${k.technology})` : ''), k.description,
      k.code.map((x) => ctx.code(x.path, x.line) + (x.symbol ? ` \`${x.symbol}\`` : '')).join('<br/>'),
      stats[k.id].files, stats[k.id].loc, stats[k.id].fanIn, stats[k.id].fanOut, stats[k.id].cycle ? 'yes' : ''])), '',
    '## Relations', '', ...table(REL_HEAD, relRows(ctx, edges)), '',
    '## Processes through this container', '', ...processList(ctx, processesThrough([c.id, ...inner])),
  ]);
}
for (const p of processes) {
  const page = `processes/${p.id}.md`; const ctx = pageContext(page);
  const short = (s) => { const t = wrap(s, 44); return mm(t.slice(0, 2).join(' ') + (t.length > 2 ? '…' : '')).replace(/;/g, ','); };
  const seq = ['```mermaid', 'sequenceDiagram', '  autonumber'];
  for (const id of p.elements) seq.push(`  ${typeOf(id) === 'person' ? 'actor' : 'participant'} ${nodeId(id)} as ${mm(nameOf(id)).replace(/;/g, ',')}`);
  for (const s of p.steps) {
    const to = s.to || s.at;
    seq.push(`  ${nodeId(s.at)}${s.kind === 'loop' ? '-->>' : '->>'}${nodeId(to)}: ${s.kind === 'loop' ? 'repeat: ' : ''}${short(s.say)}`);
    for (const x of p.exceptions.filter((e) => e.step === s.n)) seq.push(`  Note over ${nodeId(s.at)}: ${x.kind === 'error' ? 'Error' : 'Edge case'}: ${short(x.say)}`);
  }
  seq.push('```');
  pages.set(page, [
    `# Process: ${p.name}`, '',
    crumbs(ctx, [['System context', 'index.md'], ['Containers', 'containers.md'], [p.name, null]]), '',
    `Trigger: ${p.trigger}`, '',
    '## Diagram', '', ...seq, '',
    '## Steps', '',
    ...table(['#', 'Where', 'Hands over to', 'What happens', 'Code'], p.steps.map((s) => [s.n, linkTo(ctx, parentOf(s.at) && typeOf(s.at) === 'component' ? parentOf(s.at) : s.at).replace(/\[(.*?)\]/, `[${nameOf(s.at)}]`),
      s.to ? (s.kind === 'loop' ? 'back to ' : '') + nameOf(s.to) : '', s.say, s.code ? `${ctx.code(s.code.path, s.code.line)} \`${s.code.symbol}\`` : ''])), '',
    '## Errors and edge cases', '',
    ...table(['Step', 'Kind', 'What happens', 'Sent to', 'Code'], p.exceptions.map((x) => [x.step, x.kind === 'error' ? 'Error' : 'Edge case', x.say, x.to ? nameOf(x.to) : '', `${ctx.code(x.code.path, x.code.line)} \`${x.code.symbol}\``])),
  ]);
}
{
  const ctx = pageContext('structure.md');
  const comps = list(model.containers).flatMap((c) => list(c.components).map((k) => ({ c, k })));
  const cov = drift.coverage;
  pages.set('structure.md', [
    `# ${model.system.name}: structure`, '',
    crumbs(ctx, [['System context', 'index.md'], ['Containers', 'containers.md'], ['Structure', null]]), '',
    `Measured by \`scan.mjs\`${meta.sha ? ` at commit \`${meta.sha}\`` : ''}: ${plural(files.length, 'source file')}, ${plural(list(structure.imports).length, 'import')} between files, ${plural(meta.tests || 0, 'test file')} left out. ${cov.owned} of ${cov.inContainers} files inside containers belong to a component.`, '',
    '## Components', '',
    ...table(['Container', 'Component', 'Files', 'Lines', 'Imported by', 'Imports', 'Entrypoints', 'In a cycle'], comps.map(({ c, k }) => [linkTo(ctx, c.id), k.name, stats[k.id].files, stats[k.id].loc, stats[k.id].fanIn, stats[k.id].fanOut, stats[k.id].entrypoints, stats[k.id].cycle ? 'yes' : ''])), '',
    '## Import cycles between components', '', ...(cycles.length ? cycles.map((c) => '- ' + c.map(nameOf).join(' ↔ ')) : ['None.']), '',
    '## Import cycles between files', '', ...(fileCycles.length ? fileCycles.map((c) => '- ' + c.map((f) => ctx.code(f)).join(', ')) : ['None.']), '',
    '## Imports without a declared relation', '',
    ...table(['From', 'To', 'Imports', 'Example'], drift.undeclared.map((e) => [nameOf(e.from), nameOf(e.to), e.count, `${ctx.code(e.sample[0])} → \`${e.sample[1]}\``])), '',
    '## Declared relations without an import', '',
    ...table(['From', 'To', 'Description', 'Evidence'], noImport.map((r) => [nameOf(r.from), nameOf(r.to), r.description, ctx.evidence(r.evidence)])), '',
    '## Files outside every component', '', ...table(['Directory', 'Files'], drift.unowned.map((u) => [ctx.code(u.dir), u.files])), '',
    '## Packages reaching outside, mapped to no external system or data store', '', ...table(['Package', 'Kind', 'Files'], unmappedPackages.map((p) => [`\`${p.name}\``, p.kind, p.files])), '',
    '## Entrypoints', '',
    ...table(['Kind', 'Name', 'File', 'Component', `Components reached by imports (${LIMITS.reach} levels)`], entrypoints.map((e) => [e.kind, e.names.slice(0, 3).join(', ') + (e.names.length > 3 ? ` (+${e.names.length - 3})` : ''), ctx.code(e.file, e.line), e.owner ? nameOf(e.owner) : '', e.reach.map(nameOf).join(', ')])),
  ]);
}

// ---------------------------------------------------------------- HTML page
function buildHtml() {
  const asset = (f) => fs.readFileSync(path.join(HERE, '../assets', f), 'utf8');
  const data = {
    meta: { name: meta.name, sha: meta.sha || null, files: files.length, imports: list(structure.imports).length, tests: meta.tests || 0, reach: LIMITS.reach },
    codeBase: posix(path.relative(dir, repo)) || '.',
    system: model.system, people: list(model.people), externals: list(model.externals), containers: list(model.containers),
    relations, processes, stats, imports, externalUse, cycles, fileCycles, drift, entrypoints,
  };
  const json = JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return asset('template.html')
    .replace('/*__CSS__*/', () => asset('atlas.css'))
    .replace('/*__DATA__*/', () => json)
    .replace('/*__JS__*/', () => asset('atlas.js'))
    .replace(/__TITLE__/g, () => escHtml(model.system.name));
}

// ---------------------------------------------------------------- write
const counts = `${plural(list(model.people).length, 'person').replace('persons', 'people')}, ${plural(list(model.externals).length, 'external system')}, ${plural(list(model.containers).length, 'container')}, `
  + `${plural(list(model.containers).reduce((n, c) => n + list(c.components).length, 0), 'component')}, ${plural(relations.length, 'relation')}, ${plural(processes.length, 'process').replace('processs', 'processes')} `
  + `(${plural(processes.reduce((n, p) => n + p.steps.length, 0), 'step')}, ${plural(processes.reduce((n, p) => n + p.exceptions.length, 0), 'exception')}); `
  + `${drift.coverage.owned}/${drift.coverage.inContainers} files in components, ${plural(drift.undeclared.length, 'undeclared import')}, ${plural(cycles.length, 'component cycle')}`;

if (checkOnly) { console.log('check: ' + counts); finish(0); }

const header = `${MARKER} from ${posix(path.relative(dir, modelFile))} and ${posix(path.relative(dir, structureFile))}; edit the model or the manual block, then rerun render.mjs -->`;
for (const [rel, body] of pages) {
  const abs = path.join(dir, rel);
  const prev = readOrNull(abs);
  const manual = (prev && (prev.match(MANUAL_RE) || [])[0]) || MANUAL_EMPTY;
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, [header, '', ...body, '', manual, ''].join('\n'));
}
let removed = 0;
for (const sub of ['components', 'processes']) {
  const d = path.join(dir, sub);
  if (!fs.existsSync(d)) continue;
  for (const f of fs.readdirSync(d)) {
    if (!f.endsWith('.md') || pages.has(`${sub}/${f}`)) continue;
    if ((readOrNull(path.join(d, f)) || '').startsWith(MARKER)) { fs.unlinkSync(path.join(d, f)); removed += 1; }
  }
}
fs.writeFileSync(path.join(dir, 'atlas.html'), buildHtml());
console.log(`render: ${counts}`);
console.log(`render: ${plural(pages.size, 'page')} and atlas.html written to ${dir}${removed ? `, ${plural(removed, 'stale page')} removed` : ''}`);
finish(0);
