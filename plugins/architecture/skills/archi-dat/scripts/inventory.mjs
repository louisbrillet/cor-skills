#!/usr/bin/env node
// Lists what a repository offers for writing a DAT: documents, specs, decision records,
// architecture models, deployment files, pipelines, configuration names, manifests.
// With --seed, writes a first dat.json from an existing archi-atlas model.
// Reads variable names from example env files only; never opens real env files.
//
// Usage: node inventory.mjs <repo> [--dir <dir>] [--seed --lang fr|en] [--atlas <file>]
//   --dir    DAT directory, default <repo>/docs/dat
//   --seed   write <dir>/dat.json (refused when it exists); needs --lang, the language of the document
//   --atlas  atlas.json to seed from, default <repo>/docs/atlas/atlas.json

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const argv = process.argv.slice(2);
const VALUE_OPTS = ['--dir', '--atlas', '--lang'];
const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const repoArg = argv.find((a, i) => !a.startsWith('--') && !VALUE_OPTS.includes(argv[i - 1]));
if (!repoArg) { console.error('usage: node inventory.mjs <repo> [--dir <dir>] [--seed --lang fr|en] [--atlas <file>]'); process.exit(1); }
const repo = path.resolve(repoArg);
if (!fs.existsSync(repo)) { console.error('inventory: no such directory: ' + repo); process.exit(1); }
const dir = path.resolve(opt('--dir') || path.join(repo, 'docs/dat'));
const atlasFile = path.resolve(opt('--atlas') || path.join(repo, 'docs/atlas/atlas.json'));

const SKIP = new Set(['node_modules', '.git', 'dist', 'build', 'out', '.next', 'coverage', 'vendor', 'target', '__pycache__', '.venv', 'venv', 'site', 'tmp', '.cache', 'test-results']);
const posix = (p) => p.split(path.sep).join('/');
const read = (rel) => { try { const f = path.join(repo, rel); return fs.statSync(f).size > 400000 ? '' : fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

const all = [];
(function walk(d, depth) {
  let entries; try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
  for (const e of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const full = path.join(d, e.name);
    if (e.isDirectory()) { if (!SKIP.has(e.name) && depth < 6 && (!e.name.startsWith('.') || e.name === '.github')) walk(full, depth + 1); continue; }
    if (all.length < 20000) all.push(posix(path.relative(repo, full)));
  }
})(repo, 0);
const match = (re) => all.filter((f) => re.test(f));
const base = (f) => f.split('/').pop();

// ---------------------------------------------------------------- sources
const sources = {
  readme: match(/^README[^/]*$/i),
  docs: match(/^(docs?|documentation)\/.*\.(md|mdx|rst|adoc)$/i).filter((f) => !/^docs\/(atlas|dat|architecture)\//.test(f)),
  specs: match(/^(specs?|specifications?|requirements?)\/.*\.(md|mdx|feature|ya?ml|json)$/i),
  decisions: match(/(^|\/)(adrs?|decisions?|architecture-decisions?)\/[^/]+\.md$/i).concat(match(/(^|\/)\d{3,4}-[^/]*\.md$/).filter((f) => /adr|decision/i.test(f))),
  architecture: match(/^(ARCHITECTURE|SECURITY|CONTRIBUTING|CHANGELOG|RUNBOOK|OPERATIONS)[^/]*\.md$/i),
  atlas: match(/^docs\/atlas\/atlas\.json$/),
  c4: match(/^docs\/architecture\/c4-model\.json$/),
  dat: fs.existsSync(path.join(dir, 'dat.json')) ? [posix(path.relative(repo, path.join(dir, 'dat.json')))] : [],
  containers: match(/(^|\/)(Dockerfile[^/]*|docker-compose[^/]*\.ya?ml|compose\.ya?ml)$/),
  kubernetes: match(/\.ya?ml$/).filter((f) => /(^|\/)(k8s|kubernetes|manifests|deploy|deployment|helm|charts|kustomize|overlays|base)\//.test(f)),
  terraform: match(/\.(tf|tfvars)$/).concat(match(/(^|\/)(serverless\.ya?ml|Procfile|app\.ya?ml|fly\.toml|render\.ya?ml|vercel\.json|netlify\.toml)$/)),
  pipelines: match(/^\.github\/workflows\/.*\.ya?ml$|(^|\/)(\.gitlab-ci\.ya?ml|azure-pipelines[^/]*\.ya?ml|Jenkinsfile|bitbucket-pipelines\.ya?ml)$/),
  envExamples: match(/(^|\/)\.env(\.[\w-]+)?\.(example|sample|template|dist)$|(^|\/)\.env\.example$/),
  manifests: match(/^([^/]+\/){0,2}(package\.json|go\.mod|pyproject\.toml|requirements\.txt|pom\.xml|build\.gradle(\.kts)?|Cargo\.toml|[^/]+\.csproj)$/),
};
for (const k of Object.keys(sources)) sources[k] = [...new Set(sources[k])];

// ---------------------------------------------------------------- facts with path:line
const facts = [];
const fact = (topic, file, line, text) => facts.push({ topic, file, line, text: text.trim().replace(/\s+/g, ' ').slice(0, 140) });
const grepFile = (file, rules) => {
  const lines = read(file).split('\n');
  lines.forEach((l, i) => { for (const [topic, re] of rules) if (re.test(l)) { fact(topic, file, i + 1, l); break; } });
};
const K8S_RULES = [
  ['kind', /^kind:\s*\w+/], ['replicas', /^\s*(replicas|minReplicas|maxReplicas):/], ['image', /^\s*-?\s*image:/],
  ['resources', /^\s*(cpu|memory|storage):/], ['port', /^\s*-?\s*(containerPort|port|targetPort|nodePort):/],
  ['probe', /^\s*(livenessProbe|readinessProbe|startupProbe):/], ['host', /^\s*-?\s*host:|^\s*-\s*hosts:|secretName:/],
  ['ingress', /nginx\.ingress\.kubernetes\.io\/|cert-manager\.io\//], ['volume', /^\s*(claimName|mountPath|storageClassName|accessModes):/],
  ['secret', /secretKeyRef|secretRef|configMapRef|configMapKeyRef/], ['strategy', /^\s*(type:\s*(RollingUpdate|Recreate)|maxUnavailable|maxSurge):/],
];
for (const f of sources.kubernetes) grepFile(f, K8S_RULES);
for (const f of sources.containers) grepFile(f, [
  ['image', /^\s*(FROM|image:)\s/], ['port', /^\s*(EXPOSE\s|-\s*["']?\d+:\d+)/], ['user', /^\s*USER\s/], ['healthcheck', /HEALTHCHECK|healthcheck:/],
  ['volume', /^\s*(VOLUME\s|-\s*[\w${}:./-]+:\/)/], ['entry', /^\s*(CMD|ENTRYPOINT)\s/],
]);
for (const f of sources.pipelines) grepFile(f, [
  ['trigger', /^\s*(on:|trigger:|pr:|branches:|only:|rules:)/], ['stage', /^\s*-?\s*(stage|job|name|displayName):/],
  ['deploy', /deploy|kubectl|helm |docker (build|push)|terraform (plan|apply)/i], ['test', /\b(test|lint|sonar|audit|scan)\b/i],
]);
for (const f of sources.terraform) grepFile(f, [['resource', /^\s*(resource|module|provider)\s+"/], ['size', /(instance_type|sku|node_count|tier)\s*=/]]);

const envNames = [];
for (const f of sources.envExamples) read(f).split('\n').forEach((l, i) => { const m = /^\s*(?:export\s+)?([A-Z][A-Z0-9_]+)\s*=/.exec(l); if (m) envNames.push({ name: m[1], file: f, line: i + 1 }); });

const stack = [];
for (const f of sources.manifests) {
  if (base(f) === 'package.json') {
    const lines = read(f).split('\n'); const pj = readJson(path.join(repo, f)) || {};
    const lineOf = (key) => lines.findIndex((l) => l.includes('"' + key + '"')) + 1;
    if (pj.engines) for (const [k, v] of Object.entries(pj.engines)) stack.push({ name: k, version: v, file: f, line: lineOf(k) });
    if (pj.packageManager) stack.push({ name: 'packageManager', version: pj.packageManager, file: f, line: lineOf('packageManager') });
    const main = ['next', 'react', 'vue', 'nuxt', '@angular/core', 'svelte', 'express', 'fastify', '@nestjs/core', 'koa', 'hono', 'typescript', 'prisma', 'drizzle-orm', 'typeorm', 'mongoose', 'pg', 'mysql2', 'better-sqlite3', 'redis', 'ioredis', 'bullmq', 'kafkajs', 'ai', 'electron'];
    for (const k of main) { const v = (pj.dependencies || {})[k] || (pj.devDependencies || {})[k]; if (v) stack.push({ name: k, version: v, file: f, line: lineOf(k) }); }
  } else if (base(f) === 'go.mod') grepFile(f, [['go', /^go\s+\d/]]);
  else if (base(f) === 'pyproject.toml') grepFile(f, [['python', /requires-python|^python\s*=/]]);
}

const environments = [...new Set(sources.kubernetes.map((f) => (/(?:overlays|envs?|environments)\/([^/]+)\//.exec(f) || [])[1]).filter(Boolean))]
  .concat(sources.terraform.filter((f) => /\.tfvars$/.test(f)).map((f) => base(f).replace(/\.tfvars$/, '')));

// ---------------------------------------------------------------- report
let sha = null;
try { sha = execFileSync('git', ['-C', repo, 'rev-parse', '--short', 'HEAD'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { /* not a git repository */ }
const say = (s = '') => console.log(s);
const few = (xs, n = 6) => (xs.length ? xs.slice(0, n).join(', ') + (xs.length > n ? `, ... (${xs.length})` : '') : 'none');
say(`inventory: ${path.basename(repo)}${sha ? ' at ' + sha : ''}`);
say();
say('## Sources');
const LABEL = { readme: 'README', docs: 'Documentation', specs: 'Specifications', decisions: 'Decision records (ADR)', architecture: 'Architecture, security, operations notes', atlas: 'archi-atlas model', c4: 'C4 model (docs/architecture)', dat: 'Existing DAT model', containers: 'Dockerfile and compose', kubernetes: 'Kubernetes, Helm, Kustomize', terraform: 'Terraform and platform config', pipelines: 'CI/CD pipelines', envExamples: 'Example env files (names only)', manifests: 'Manifests' };
for (const [k, label] of Object.entries(LABEL)) say(`- ${label}: ${few(sources[k])}`);
if (environments.length) say(`- Environments named in deployment files: ${environments.join(', ')}`);

say();
say('## Can be generated first');
const gen = [];
if (!sources.atlas.length) gen.push('archi-atlas: C4 levels, processes, and flows proven by the code. Recommended before a DAT; without it, chapters 4, 5, and 8 are written by reading the code directly.');
if (!gen.length) say('Nothing: the atlas model exists.'); else gen.forEach((g) => say('- ' + g));

say();
say('## Coverage by chapter');
const has = (...keys) => keys.some((k) => sources[k].length);
const cov = [
  ['1 Purpose, scope, references', has('readme', 'docs', 'specs') ? 'README, docs, specs' : null, 'reference, approvers, distribution'],
  ['2 Context and stakes', has('readme', 'docs', 'specs') ? 'README, docs, specs' : null, 'business stakes, constraints, assumptions'],
  ['3 Non-functional requirements', has('specs') ? 'specs (when they state them)' : null, 'availability, performance, volumes, RTO/RPO, compliance'],
  ['4 Functional architecture', has('atlas') ? 'atlas (context, processes)' : has('readme', 'docs') ? 'README, docs, code' : 'code', ''],
  ['5 Application architecture', has('atlas') ? 'atlas, manifests' : 'code, manifests', ''],
  ['6 Data architecture', 'code (schemas, migrations)' + (has('kubernetes', 'containers') ? ', volumes' : ''), 'classification, retention, backup policy'],
  ['7 Technical architecture', has('kubernetes', 'containers', 'terraform') ? 'deployment files' : null, 'hosting, zones, sizing targets'],
  ['8 Flow matrix', (has('atlas') ? 'atlas relations' : 'code') + (has('kubernetes') ? ', ingress and services' : ''), 'ports, zones, encryption when not in files'],
  ['9 Security', (has('kubernetes') ? 'ingress, secrets references, ' : '') + 'code (auth)', 'habilitation model, secret storage, audit requirements'],
  ['10 Operations', has('pipelines', 'kubernetes') ? 'pipelines, probes' : null, 'monitoring, logs, backup and restore, DRP, release process'],
  ['11 Architecture decisions', has('decisions') ? 'decision records' : 'choices seen in the code', 'rationale and alternatives, always'],
  ['12 Risks, open points, roadmap', null, 'everything'],
];
for (const [ch, from, ask] of cov) say(`- ${ch}: ${from ? 'from ' + from : 'nothing in the repository'}${ask ? '; to ask: ' + ask : ''}`);

const printFacts = (title, topics) => {
  const rows = facts.filter((f) => topics.includes(f.topic));
  if (!rows.length) return;
  say(); say('## ' + title);
  for (const f of rows.slice(0, 60)) say(`- ${f.file}:${f.line}  ${f.text}`);
  if (rows.length > 60) say(`- ... ${rows.length - 60} more`);
};
printFacts('Deployment facts', ['kind', 'replicas', 'image', 'resources', 'strategy', 'volume', 'user', 'entry', 'resource', 'size']);
printFacts('Network and exposure facts', ['port', 'host', 'ingress']);
printFacts('Security and operations facts', ['secret', 'probe', 'healthcheck']);
printFacts('Pipeline facts', ['trigger', 'stage', 'deploy', 'test']);
if (stack.length) { say(); say('## Technologies and versions'); for (const s of stack) say(`- ${s.name} ${s.version}  (${s.file}:${s.line})`); }
if (envNames.length) { say(); say('## Configuration names (from example files; values not read)'); for (const e of envNames.slice(0, 60)) say(`- ${e.name}  (${e.file}:${e.line})`); }

// ---------------------------------------------------------------- seed
if (!argv.includes('--seed')) process.exit(0);
const out = path.join(dir, 'dat.json');
if (fs.existsSync(out)) { console.error(`inventory: ${out} exists; this is an update, edit it instead of seeding.`); process.exit(1); }
const seedLang = opt('--lang');
if (seedLang !== 'fr' && seedLang !== 'en') { console.error('inventory: --seed needs --lang fr or --lang en; ask the user which language the document is written in.'); process.exit(1); }
const Q = seedLang === 'fr'
  ? { env: 'À quoi sert cet environnement, et qui l\'utilise ?', role: 'Confirmer ce rôle et sa description.', flow: 'Confirmer ce flux.', process: 'Confirmer ce processus.' }
  : { env: 'What is this environment for, and who uses it?', role: 'Confirm this role and its description.', flow: 'Confirm this flow.', process: 'Confirm this process.' };
const atlas = readJson(atlasFile);
const code = (evidence) => ({ origin: 'code', evidence });
const todo = (question) => ({ origin: 'todo', question });
const model = {
  version: 1,
  meta: { title: null, system: atlas ? atlas.system.name : path.basename(repo), reference: null, version: '0.1', status: 'draft', date: new Date().toISOString().slice(0, 10), language: seedLang, state: null, commit: sha,
    authors: [], approvers: [], distribution: [], history: [{ version: '0.1', date: new Date().toISOString().slice(0, 10), author: null, changes: null }] },
  people: [], externals: [], containers: [], environments: environments.map((e) => ({ id: e.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name: e, purpose: null, source: todo(Q.env) })),
  nodes: [], flows: [], processes: [], decisions: [], risks: [], sections: {}, annexes: [],
};
if (atlas) {
  const containerOf = new Map(); const ids = new Set();
  for (const p of atlas.people || []) { model.people.push({ id: p.id, name: p.name, description: p.description, source: todo(Q.role) }); ids.add(p.id); }
  for (const x of atlas.externals || []) { model.externals.push({ id: x.id, name: x.name, description: x.description, source: code(x.evidence) }); ids.add(x.id); }
  for (const c of atlas.containers || []) {
    model.containers.push({ id: c.id, name: c.name, kind: c.kind || 'application', technology: c.technology, description: c.description, source: code(c.path || c.evidence) });
    ids.add(c.id); containerOf.set(c.id, c.id);
    for (const k of c.components || []) containerOf.set(k.id, c.id);
  }
  const lift = (id) => containerOf.get(id) || (ids.has(id) ? id : null);
  const seen = new Map();
  for (const r of atlas.relations || []) {
    const from = lift(r.from); const to = lift(r.to);
    if (!from || !to || from === to) continue;
    const key = from + '>' + to;
    if (seen.has(key)) { const f = seen.get(key); if (!f.protocol && r.technology) f.protocol = r.technology; continue; }
    const f = { id: 'F' + (model.flows.length + 1), from, to, description: r.description, protocol: r.technology || null, port: null, encryption: null, authentication: null, zone: null,
      source: r.evidence ? code(r.evidence) : todo(Q.flow) };
    seen.set(key, f); model.flows.push(f);
  }
  for (const p of atlas.processes || []) {
    const first = p.steps.find((s) => s.code);
    model.processes.push({ id: p.id, name: p.name, trigger: p.trigger, steps: p.steps.map((s) => s.say), exceptions: (p.exceptions || []).map((x) => x.say),
      source: first ? code(`${first.code.path}:${first.code.line}`) : todo(Q.process) });
  }
}
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(out, JSON.stringify(model, null, 2) + '\n');
say();
if (atlas && seedLang !== 'en') say('seed: the atlas is written in English; translate the names, descriptions, and process sentences taken from it.');
say(`seed: ${out} written${atlas ? ` from ${posix(path.relative(repo, atlasFile))}: ${model.people.length} people, ${model.externals.length} externals, ${model.containers.length} containers, ${model.flows.length} flows, ${model.processes.length} processes` : ' without atlas: structured lists are empty'}.`);
