#!/usr/bin/env node
// Validates dat.json against the repository and writes the DAT: dat.html (self-contained,
// A4 print layout), dat.md, figures/*.svg, and open-points.md. No dependencies, no installs.
//
// Usage: node render.mjs <repo> [--dir <dir>] [--model <file>] [--committee] [--check]
//   --dir        DAT directory, default <repo>/docs/dat
//   --model      default <dir>/dat.json
//   --committee  committee version: provenance marks hidden (default: draft, marks visible)
//   --check      validate and print the report, write nothing
// Exit code 1: at least one ERROR; nothing is written.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const VALUE_OPTS = ['--dir', '--model'];
const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const repoArg = argv.find((a, i) => !a.startsWith('--') && !VALUE_OPTS.includes(argv[i - 1]));
if (!repoArg) { console.error('usage: node render.mjs <repo> [--dir <dir>] [--model <file>] [--committee] [--check]'); process.exit(1); }
const repo = path.resolve(repoArg);
const dir = path.resolve(opt('--dir') || path.join(repo, 'docs/dat'));
const modelFile = path.resolve(opt('--model') || path.join(dir, 'dat.json'));
const committee = argv.includes('--committee');
const checkOnly = argv.includes('--check');

const posix = (p) => p.split(path.sep).join('/');
const readOrNull = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
const errors = []; const warns = [];
const err = (m) => errors.push(m);
const warn = (m) => warns.push(m);
function finish(code) {
  for (const w of warns) console.error('WARN  ' + w);
  for (const e of errors) console.error('ERROR ' + e);
  process.exit(code);
}
const text = readOrNull(modelFile);
if (text === null) { err(`${modelFile} not found. Run scripts/inventory.mjs <repo> --seed first.`); finish(1); }
let model; try { model = JSON.parse(text); } catch (e) { err(`dat.json is not valid JSON: ${e.message}`); finish(1); }
const list = (v) => (Array.isArray(v) ? v : []);
const filled = (v) => typeof v === 'string' && v.trim().length > 0;

// ---------------------------------------------------------------- labels
const T = {
  fr: { doc: 'Dossier d\'architecture technique', draft: 'Brouillon', review: 'En relecture', approved: 'Validé', reference: 'Référence', version: 'Version', status: 'Statut', date: 'Date',
    state: 'État décrit', existing: 'Existant', target: 'Cible', both: 'Existant et cible', commit: 'Code analysé au commit', authors: 'Auteurs', approvers: 'Validation', name: 'Nom', role: 'Rôle', visa: 'Visa',
    history: 'Historique des versions', author: 'Auteur', changes: 'Modifications', distribution: 'Diffusion', toc: 'Sommaire', todo: 'À compléter', figure: 'Figure', table: 'Tableau',
    description: 'Description', type: 'Type', technology: 'Technologie', purpose: 'Usage', url: 'Adresse', source: 'Source', destination: 'Destination', protocol: 'Protocole', port: 'Port',
    encryption: 'Chiffrement', authentication: 'Authentification', zone: 'Zone', trigger: 'Déclencheur', steps: 'Déroulé', exceptions: 'Erreurs et cas limites', choice: 'Décision', rationale: 'Justification',
    alternatives: 'Alternatives écartées', consequences: 'Conséquences', risk: 'Risque', probability: 'Probabilité', impact: 'Impact', mitigation: 'Traitement', owner: 'Porteur', question: 'Question',
    section: 'Section', element: 'Élément', origin: 'Origine', proof: 'Référence', annex: 'Annexe', sources: 'Sources et preuves', none: 'Aucun.', openPoints: 'points ouverts', openPoint: 'point ouvert',
    oCode: 'Constaté dans le code', oDoc: 'Repris d\'un document', oObserved: 'Constaté sur la plateforme', oRef: 'Document externe', oDeclared: 'Déclaré', oTodo: 'À compléter', draftBanner: 'Version de travail',
    sourcesIntro: 'Chaque affirmation du document est rattachée à son origine : constatée dans le code ou la configuration du dépôt, reprise d\'un document du dépôt, constatée sur la plateforme en service, tirée d\'un document externe publié, ou déclarée par une personne.',
    figContext: 'Contexte du système', figContainers: 'Briques applicatives et flux', figDeployment: 'Déploiement', figFlows: 'Flux numérotés', hosts: 'héberge', person: 'Acteur', external: 'Système externe',
    application: 'Application', database: 'Base de données', storage: 'Stockage', queue: 'File de messages', missing: 'manquant', page: 'Page' },
  en: { doc: 'Technical architecture document', draft: 'Draft', review: 'In review', approved: 'Approved', reference: 'Reference', version: 'Version', status: 'Status', date: 'Date',
    state: 'State described', existing: 'Existing', target: 'Target', both: 'Existing and target', commit: 'Code analysed at commit', authors: 'Authors', approvers: 'Approval', name: 'Name', role: 'Role', visa: 'Signature',
    history: 'Version history', author: 'Author', changes: 'Changes', distribution: 'Distribution', toc: 'Contents', todo: 'To be completed', figure: 'Figure', table: 'Table',
    description: 'Description', type: 'Type', technology: 'Technology', purpose: 'Purpose', url: 'Address', source: 'Source', destination: 'Destination', protocol: 'Protocol', port: 'Port',
    encryption: 'Encryption', authentication: 'Authentication', zone: 'Zone', trigger: 'Trigger', steps: 'Steps', exceptions: 'Errors and edge cases', choice: 'Decision', rationale: 'Rationale',
    alternatives: 'Alternatives rejected', consequences: 'Consequences', risk: 'Risk', probability: 'Probability', impact: 'Impact', mitigation: 'Treatment', owner: 'Owner', question: 'Question',
    section: 'Section', element: 'Element', origin: 'Origin', proof: 'Reference', annex: 'Annex', sources: 'Sources and evidence', none: 'None.', openPoints: 'open points', openPoint: 'open point',
    oCode: 'Found in the code', oDoc: 'Taken from a document', oObserved: 'Observed on the platform', oRef: 'External document', oDeclared: 'Declared', oTodo: 'To be completed', draftBanner: 'Working version',
    sourcesIntro: 'Every statement of this document is tied to its origin: found in the code or configuration of the repository, taken from a document of the repository, observed on the running platform, taken from a published external document, or declared by a person.',
    figContext: 'System context', figContainers: 'Application building blocks and flows', figDeployment: 'Deployment', figFlows: 'Numbered flows', hosts: 'hosts', person: 'Actor', external: 'External system',
    application: 'Application', database: 'Database', storage: 'Storage', queue: 'Message queue', missing: 'missing', page: 'Page' },
};
const meta = model.meta || {};
if (!T[meta.language]) { err('meta.language must be "fr" or "en"; ask the user.'); finish(1); }
const L = T[meta.language];
const lang = meta.language;

// ---------------------------------------------------------------- sources
const lineCache = new Map();
const linesOf = (rel) => { if (!lineCache.has(rel)) lineCache.set(rel, (readOrNull(path.join(repo, rel)) || '').split('\n').length); return lineCache.get(rel); };
const evidenceFiles = new Set();
function checkSource(where, s, allowed) {
  if (!s || typeof s !== 'object') { err(`${where}: source is missing`); return null; }
  if (allowed && !allowed.includes(s.origin)) { err(`${where}: origin "${s.origin}" is not allowed here; use ${allowed.join(', ')}`); return null; }
  if (s.origin === 'code' || s.origin === 'doc') {
    const refs = Array.isArray(s.evidence) ? s.evidence : [s.evidence];
    if (!refs.length || !refs.every(filled)) { err(`${where}: origin "${s.origin}" needs evidence, a path or path:line`); return null; }
    for (const ref of refs) {
      const m = /^(.*?)(?::(\d+))?$/.exec(ref); const p = m[1];
      if (p.startsWith('/') || p.startsWith('..') || p.includes('\\')) { err(`${where}: evidence "${p}" must be relative to the repository root`); return null; }
      let st = null; try { st = fs.statSync(path.join(repo, p)); } catch { /* missing */ }
      if (!st) { err(`${where}: evidence "${p}" does not exist; open the repository and correct it`); return null; }
      if (m[2]) {
        if (!st.isFile()) { err(`${where}: evidence "${ref}" has a line but is a directory`); return null; }
        if (Number(m[2]) < 1 || Number(m[2]) > linesOf(p)) { err(`${where}: evidence "${ref}" is beyond the end of the file`); return null; }
      }
      evidenceFiles.add(p);
    }
  } else if (s.origin === 'observed') {
    if (!filled(s.where) || !filled(s.date)) { err(`${where}: origin "observed" needs "where" (the system and the read-only command or screen) and "date"`); return null; }
  } else if (s.origin === 'ref') {
    if (!filled(s.url) || !/^https?:\/\//.test(s.url) || !filled(s.date)) { err(`${where}: origin "ref" needs "url" (http or https) and "date", the day it was read`); return null; }
  } else if (s.origin === 'declared') {
    if (!filled(s.by)) { err(`${where}: origin "declared" needs "by", the person who stated it`); return null; }
  } else if (s.origin === 'todo') {
    if (!filled(s.question)) { err(`${where}: origin "todo" needs "question", what to ask and to whom`); return null; }
  } else { err(`${where}: origin must be code, doc, observed, ref, declared, or todo`); return null; }
  return s;
}

// ---------------------------------------------------------------- plan
const plan = (model.plan && list(model.plan.chapters).length ? model.plan : JSON.parse(fs.readFileSync(path.join(HERE, '../assets/plan.json'), 'utf8'))).chapters;
const sectionIndex = new Map();
const AUTO_LIST = { people: model.people, externals: model.externals, containers: model.containers, environments: model.environments, flows: model.flows, risks: model.risks, decisions: model.decisions, processes: model.processes, 'figure:deployment': model.nodes };
const autoHas = (s) => list(s.auto).some((a) => (a in AUTO_LIST ? list(AUTO_LIST[a]).length > 0 : true));
const isRequired = (s) => Boolean(s.required || (s.requiredWhenTarget && meta.state !== 'existing'));
const planKeys = new Set();
plan.forEach((ch, i) => {
  let j = 0;
  for (const s of list(ch.sections)) {
    if (planKeys.has(s.key)) err(`plan: section key "${s.key}" is used twice`);
    planKeys.add(s.key);
    const written = list(((model.sections || {})[s.key] || {}).blocks).length > 0;
    if (!isRequired(s) && !written && !autoHas(s)) continue;
    j += 1;
    sectionIndex.set(s.key, { ...s, number: `${i + 1}.${j}`, chapter: ch, title: s[lang] || s.title || s.key });
  }
});
const shown = (ch) => list(ch.sections).filter((s) => sectionIndex.has(s.key));
const chapterTitle = (ch) => ch[lang] || ch.title || ch.key;

// ---------------------------------------------------------------- claims and open points
const claims = []; const openPoints = [];
const claim = (section, label, source) => { if (source) claims.push({ section, label, source }); if (source && source.origin === 'todo') openPoints.push({ section, label, question: source.question }); };
const open = (section, label, question) => openPoints.push({ section, label, question });
const cut = (t, n) => (String(t).length > n ? String(t).slice(0, n - 1) + '…' : String(t));

// ---------------------------------------------------------------- validation: meta
for (const f of ['title', 'system', 'version']) if (!filled(meta[f])) err(`meta.${f} is missing`);
if (!['existing', 'target', 'both'].includes(meta.state)) err('meta.state must be existing, target, or both; ask the user.');
if (!['draft', 'review', 'approved'].includes(meta.status)) err('meta.status must be draft, review, or approved');
if (!filled(meta.date)) err('meta.date is missing');
if (!filled(meta.reference)) open('0', L.reference, lang === 'fr' ? 'Quelle référence documentaire porte ce DAT ?' : 'Which document reference does this DAT carry?');
if (!list(meta.authors).length) open('0', L.authors, lang === 'fr' ? 'Qui sont les auteurs ?' : 'Who are the authors?');
if (!list(meta.approvers).length) open('0', L.approvers, lang === 'fr' ? 'Qui valide ce document (nom et rôle) ?' : 'Who approves this document (name and role)?');
if (!list(meta.history).some((h) => h && h.version === meta.version)) err(`meta.history has no entry for version ${meta.version}; add one line per version`);
if (meta.status === 'approved' && committee === false) warn('status is "approved" but this is the draft rendering; use --committee for the version sent to the committee');

// ---------------------------------------------------------------- validation: elements
const ID_RE = /^[a-zA-Z][a-zA-Z0-9]*(-[a-zA-Z0-9]+)*$/;
const elements = new Map();
function addElement(kind, el, where, section) {
  if (!el || typeof el.id !== 'string' || !ID_RE.test(el.id)) { err(`${where}: id "${el && el.id}" is invalid`); return false; }
  if (elements.has(el.id)) { err(`${where}: id "${el.id}" is used twice`); return false; }
  if (!filled(el.name)) { err(`${where} "${el.id}": name is missing`); return false; }
  elements.set(el.id, { kind, el });
  claim(section, el.name, checkSource(`${where} "${el.id}"`, el.source));
  return true;
}
const numOf = (key) => (sectionIndex.get(key) || { number: '?' }).number;
list(model.people).forEach((p, i) => addElement('person', p, `people[${i}]`, numOf('context.actors')));
list(model.externals).forEach((x, i) => addElement('external', x, `externals[${i}]`, numOf('functional.context')));
list(model.containers).forEach((c, i) => {
  if (addElement('container', c, `containers[${i}]`, numOf('application.containers')) && !filled(c.technology)) err(`container "${c.id}": technology is missing`);
  if (c && c.kind && !['application', 'database', 'storage', 'queue'].includes(c.kind)) err(`container "${c.id}": kind must be application, database, storage, or queue`);
});
if (!list(model.containers).length) err('containers needs at least one entry');
const envIds = new Set();
list(model.environments).forEach((e, i) => {
  if (!e || !filled(e.id) || !filled(e.name)) { err(`environments[${i}]: id and name are required`); return; }
  if (envIds.has(e.id)) { err(`environments[${i}]: id "${e.id}" is used twice`); return; }
  envIds.add(e.id);
  claim(numOf('technical.environments'), e.name, checkSource(`environment "${e.id}"`, e.source));
});
const nodeIds = new Map();
list(model.nodes).forEach((n, i) => {
  if (!n || !filled(n.id) || !filled(n.name)) { err(`nodes[${i}]: id and name are required`); return; }
  if (nodeIds.has(n.id) || elements.has(n.id)) { err(`nodes[${i}]: id "${n.id}" is used twice`); return; }
  nodeIds.set(n.id, n);
  claim(numOf('technical.infrastructure'), n.name, checkSource(`node "${n.id}"`, n.source));
});
for (const n of nodeIds.values()) {
  if (n.parent && !nodeIds.has(n.parent)) err(`node "${n.id}": parent "${n.parent}" is unknown`);
  for (const h of list(n.hosts)) if (!elements.has(h) || elements.get(h).kind !== 'container') err(`node "${n.id}": hosts "${h}", which is not a container`);
  const seen = new Set([n.id]); let p = n.parent;
  while (p && nodeIds.has(p)) { if (seen.has(p)) { err(`node "${n.id}": parent chain loops`); break; } seen.add(p); p = nodeIds.get(p).parent; }
}
if (nodeIds.size) for (const c of list(model.containers)) if (c && ![...nodeIds.values()].some((n) => list(n.hosts).includes(c.id))) warn(`container "${c.id}" is hosted by no deployment node`);

// flows
const FLOW_ATTRS = ['protocol', 'port', 'encryption', 'authentication', 'zone'];
const flowIds = new Set();
list(model.flows).forEach((f, i) => {
  const where = `flows[${i}] (${f && f.id})`;
  if (!f || !filled(f.id)) { err(`flows[${i}]: id is required`); return; }
  if (flowIds.has(f.id)) { err(`${where}: id is used twice`); return; }
  flowIds.add(f.id);
  if (!elements.has(f.from) || !elements.has(f.to)) { err(`${where}: from "${f.from}" or to "${f.to}" is not a person, an external system, or a container`); return; }
  if (!filled(f.description)) err(`${where}: description is missing`);
  const sec = numOf('flows.matrix');
  claim(sec, `${f.id} ${elements.get(f.from).el.name} → ${elements.get(f.to).el.name}`, checkSource(where, f.source));
  for (const a of [].concat(f.attributes || [])) claim(sec, `${f.id}: ${FLOW_ATTRS.map((x) => L[x]).join(', ').toLowerCase()}`, checkSource(where + ' attributes', a));
  const missing = FLOW_ATTRS.filter((a) => !filled(f[a]));
  if (missing.length) open(sec, f.id, `${elements.get(f.from).el.name} → ${elements.get(f.to).el.name}: ${missing.map((a) => L[a].toLowerCase()).join(', ')} ?`);
});

// processes, decisions, risks
list(model.processes).forEach((p, i) => {
  if (!p || !filled(p.id) || !filled(p.name) || !filled(p.trigger)) { err(`processes[${i}]: id, name, and trigger are required`); return; }
  if (list(p.steps).length < 2) err(`process "${p.id}": at least 2 steps`);
  claim(numOf('functional.processes'), p.name, checkSource(`process "${p.id}"`, p.source));
});
list(model.decisions).forEach((d, i) => {
  if (!d || !filled(d.id) || !filled(d.title) || !filled(d.choice)) { err(`decisions[${i}]: id, title, and choice are required`); return; }
  const sec = numOf('decisions.list');
  claim(sec, `${d.id} ${d.title}`, checkSource(`decision "${d.id}"`, d.source));
  // The code shows the choice, never the reason: a rationale comes from a document or a person.
  const rs = checkSource(`decision "${d.id}" rationale`, d.rationaleSource, ['doc', 'declared', 'todo']);
  if (rs && rs.origin !== 'todo' && !filled(d.rationale)) err(`decision "${d.id}": rationaleSource is ${rs.origin} but rationale is empty`);
  if (rs && rs.origin === 'todo' && filled(d.rationale)) err(`decision "${d.id}": a rationale is written but its source is todo; a rationale is never guessed`);
  claim(sec, `${d.id}: ${L.rationale.toLowerCase()}`, rs);
});
list(model.risks).forEach((r, i) => {
  if (!r || !filled(r.id) || !filled(r.title)) { err(`risks[${i}]: id and title are required`); return; }
  claim(numOf('risks.list'), `${r.id} ${r.title}`, checkSource(`risk "${r.id}"`, r.source));
});

// sections
const sections = model.sections || {};
for (const key of Object.keys(sections)) if (!planKeys.has(key)) err(`sections: "${key}" is not a section of the plan`);
function checkBlocks(where, blocks, number, title) {
  list(blocks).forEach((b, i) => {
    const w = `${where} block ${i + 1}`;
    if (!b || typeof b !== 'object') { err(`${w}: must be an object`); return; }
    const kinds = ['text', 'list', 'table', 'todo'].filter((k) => b[k] !== undefined);
    if (kinds.length !== 1) { err(`${w}: needs exactly one of text, list, table, todo`); return; }
    if (b.todo !== undefined) { if (!filled(b.todo)) err(`${w}: todo needs the question to ask`); else { b.source = { origin: 'todo', question: b.todo }; claim(number, title, b.source); } return; }
    if (b.text !== undefined && !filled(b.text)) { err(`${w}: text is empty`); return; }
    if (b.list !== undefined && (!list(b.list).length || !b.list.every(filled))) { err(`${w}: list needs non-empty strings`); return; }
    if (b.table !== undefined) {
      const t = b.table; if (!t || !list(t.columns).length || !list(t.rows).length || !t.rows.every((r) => list(r).length === t.columns.length)) { err(`${w}: table needs columns and rows of the same width`); return; }
    }
    const s = checkSource(w, b.source, ['code', 'doc', 'observed', 'ref', 'declared']);
    claim(number, cut(b.text || (b.list && b.list[0]) || (b.table && (b.table.title || b.table.columns.join(', '))), 70), s);
  });
}
const emptyRequired = [];
for (const [key, info] of sectionIndex) {
  const sec = sections[key];
  if (sec) checkBlocks(`section ${info.number} "${key}"`, sec.blocks, info.number, info.title);
  const empty = !sec || !list(sec.blocks).length;
  const required = isRequired(info);
  const autoFilled = autoHas(info);
  if (empty && required && !autoFilled) {
    emptyRequired.push(`${info.number} ${key}`);
    open(info.number, info.title, lang === 'fr' ? 'Section à rédiger.' : 'Section to be written.');
  }
}
if (emptyRequired.length) warn(`${emptyRequired.length} required section(s) empty: ${emptyRequired.join(', ')}. Write the content, or a todo block with the question to ask.`);
list(model.annexes).forEach((a, i) => { if (!a || !filled(a.title)) { err(`annexes[${i}]: title is required`); return; } checkBlocks(`annex "${a.title}"`, a.blocks, `${L.annex} ${String.fromCharCode(66 + i)}`, a.title); });
// Optional fields left empty show as "to be completed" in tables: each one is an open point.
const ask = (key, label, fields, obj) => { const miss = fields.filter(([f]) => !filled(obj[f])).map(([, name]) => name.toLowerCase()); if (miss.length) open(numOf(key), label, miss.join(', ') + ' ?'); };
for (const p of list(model.people)) ask('context.actors', p.name, [['description', L.description]], p);
for (const x of list(model.externals)) ask('functional.context', x.name, [['description', L.description]], x);
for (const c of list(model.containers)) ask('application.containers', c.name, [['description', L.description]], c);
for (const e of list(model.environments)) ask('technical.environments', e.name, [['purpose', L.purpose], ['url', L.url]], e);
for (const d of list(model.decisions)) ask('decisions.list', d.id, [['alternatives', L.alternatives], ['consequences', L.consequences]], d);
for (const r of list(model.risks)) ask('risks.list', r.id, [['description', L.description], ['probability', L.probability], ['impact', L.impact], ['mitigation', L.mitigation], ['owner', L.owner]], r);
if (!list(model.processes).length) open(numOf('functional.processes'), sectionIndex.get('functional.processes')?.title || 'processes', lang === 'fr' ? 'Quels sont les processus principaux ?' : 'What are the main processes?');
if (!list(model.decisions).length) open(numOf('decisions.list'), L.choice, lang === 'fr' ? 'Quelles décisions d\'architecture structurent le système ?' : 'Which architecture decisions shape the system?');
if (!list(model.risks).length) open(numOf('risks.list'), L.risk, lang === 'fr' ? 'Quels risques sont identifiés ?' : 'Which risks are identified?');
if (!list(model.flows).length) open(numOf('flows.matrix'), L.source, lang === 'fr' ? 'Quels sont les flux ?' : 'What are the flows?');
if (!nodeIds.size) open(numOf('technical.infrastructure'), sectionIndex.get('technical.infrastructure')?.title || 'deployment', lang === 'fr' ? 'Où et comment le système est-il déployé ?' : 'Where and how is the system deployed?');

if (errors.length) finish(1);

// ---------------------------------------------------------------- changes since the last analysis
let head = null;
try { head = execFileSync('git', ['-C', repo, 'rev-parse', '--short', 'HEAD'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { /* not a git repository */ }
if (head && !filled(meta.commit)) warn('meta.commit is empty; set it to the commit that was analysed');
if (head && filled(meta.commit) && head !== meta.commit) {
  let changed = [];
  try { changed = execFileSync('git', ['-C', repo, 'diff', '--name-only', meta.commit, 'HEAD'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().split('\n').filter(Boolean); } catch { /* unknown commit */ }
  const hit = changed.filter((f) => [...evidenceFiles].some((e) => e === f || f.startsWith(e + '/')));
  warn(`the DAT was written at ${meta.commit}, the repository is at ${head}` + (hit.length ? `; ${hit.length} cited file(s) changed: ${hit.slice(0, 8).join(', ')}${hit.length > 8 ? ', ...' : ''}. Read them again, update the statements, then set meta.commit and add a history entry.` : '; no cited file changed. Set meta.commit.'));
}

// ---------------------------------------------------------------- figures (static SVG)
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function wrap(str, width) {
  const out = []; let line = '';
  for (const w of String(str).split(/\s+/)) { if (line && (line + ' ' + w).length > width) { out.push(line); line = w; } else line = line ? line + ' ' + w : w; }
  if (line) out.push(line);
  return out;
}
const FONT = 'font-family="Helvetica, Arial, sans-serif"';
const STYLE = { person: ['#1f3a5f', '#1f3a5f', '#ffffff'], internal: ['#e8eef5', '#1f3a5f', '#14202e'], store: ['#f3f5f7', '#1f3a5f', '#14202e'], external: ['#eeeeee', '#6b6b6b', '#222222'] };
const BW = 176; const BH = 66;
function box(x, y, name, sub, kind, shape) {
  const [fill, stroke, ink] = STYLE[kind];
  const lines = wrap(name, 24).slice(0, 2); const y0 = lines.length === 1 ? 29 : 22;
  let s = `<g transform="translate(${x},${y})">`;
  s += `<rect width="${BW}" height="${BH}" rx="${kind === 'person' ? BH / 2 : 5}" fill="${fill}" stroke="${stroke}" stroke-width="1.2"/>`;
  if (shape === 'database' || shape === 'storage') s += `<path d="M8,12 Q${BW / 2},22 ${BW - 8},12" fill="none" stroke="${stroke}" stroke-width="1"/>`;
  if (shape === 'queue') s += `<rect x="4" y="4" width="${BW - 8}" height="${BH - 8}" rx="3" fill="none" stroke="${stroke}" stroke-width=".8"/>`;
  lines.forEach((l, i) => { s += `<text x="${BW / 2}" y="${y0 + i * 15}" text-anchor="middle" ${FONT} font-size="12.5" font-weight="700" fill="${ink}">${esc(l)}</text>`; });
  if (sub) s += `<text x="${BW / 2}" y="${y0 + lines.length * 15 + 2}" text-anchor="middle" ${FONT} font-size="10" fill="${ink}" opacity=".85">${esc(cut(sub, 34))}</text>`;
  return s + '</g>';
}
const svgOpen = (w, h, title) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.ceil(w)} ${Math.ceil(h)}" width="${Math.ceil(w)}" height="${Math.ceil(h)}" role="img" aria-label="${esc(title)}"><defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#3a4654"/></marker></defs><rect width="100%" height="100%" fill="#ffffff"/>`;

// Rows: people and callers on top, the system's parts in the middle by dependency rank, the rest below.
function graphFigure(title, nodes, edges, boundaryTitle) {
  const GX = 44; const GY = 78; const PAD = 28; const MAXROW = 4;
  const inner = nodes.filter((n) => n.inner).map((n) => n.id); const innerSet = new Set(inner);
  const outer = nodes.filter((n) => !n.inner).map((n) => n.id);
  const top = outer.filter((id) => edges.some((e) => e.from === id) && !edges.some((e) => e.to === id && innerSet.has(e.from)));
  const bottom = outer.filter((id) => !top.includes(id));
  const adj = new Map(inner.map((id) => [id, []]));
  for (const e of edges) if (innerSet.has(e.from) && innerSet.has(e.to) && e.from !== e.to) adj.get(e.from).push(e.to);
  const preds = new Map(inner.map((id) => [id, []])); const mark = new Map();
  const dfs = (v) => { mark.set(v, 1); for (const w of adj.get(v)) { if (mark.get(w) === 1) continue; preds.get(w).push(v); if (!mark.has(w)) dfs(w); } mark.set(v, 2); };
  const hasIn = new Set([...adj.values()].flat());
  for (const id of [...inner.filter((x) => !hasIn.has(x)), ...inner]) if (!mark.has(id)) dfs(id);
  const rank = new Map(); const rankOf = (v) => { if (!rank.has(v)) { rank.set(v, 0); rank.set(v, preds.get(v).length ? Math.max(...preds.get(v).map(rankOf)) + 1 : 0); } return rank.get(v); };
  inner.forEach(rankOf);
  const chunk = (ids) => { const out = []; for (let i = 0; i < ids.length; i += MAXROW) out.push(ids.slice(i, i + MAXROW)); return out; };
  const rows = []; const innerRows = [];
  for (const r of chunk(top)) rows.push(r);
  const maxRank = inner.length ? Math.max(...inner.map((id) => rank.get(id))) : -1;
  for (let k = 0; k <= maxRank; k++) for (const r of chunk(inner.filter((id) => rank.get(id) === k))) { innerRows.push(rows.length); rows.push(r); }
  for (const r of chunk(bottom)) rows.push(r);
  const rowOf = new Map(); rows.forEach((r, i) => r.forEach((id) => rowOf.set(id, i)));
  // An edge that skips rows gets a waypoint in each row it crosses, so it never runs behind a box.
  const DW = 22; const width = new Map(nodes.map((n) => [n.id, BW])); const links = []; const chains = new Map();
  edges.forEach((e, n) => {
    const a = rowOf.get(e.from); const b = rowOf.get(e.to); const chain = []; chains.set(e, chain);
    if (a === undefined || b === undefined) return;
    const dir = Math.sign(b - a); let prev = e.from;
    for (let r = a + dir; dir && r !== b; r += dir) { const d = `~${n}:${r}`; rows[r].push(d); rowOf.set(d, r); width.set(d, DW); chain.push(d); links.push([prev, d]); prev = d; }
    if (dir) links.push([prev, e.to]);
  });
  const near = new Map(); for (const [a, b] of links) for (const [x, y] of [[a, b], [b, a]]) { if (!near.has(x)) near.set(x, []); near.get(x).push(y); }
  for (let sweep = 0; sweep < 6; sweep++) {
    const down = sweep % 2 === 0;
    for (let i = down ? 1 : rows.length - 2; i >= 0 && i < rows.length; i += down ? 1 : -1) {
      const at = new Map(); rows.forEach((r) => r.forEach((id, k) => at.set(id, (k + 0.5) / r.length)));
      const ref = i + (down ? -1 : 1);
      const score = (id) => { const ns = (near.get(id) || []).filter((x) => rowOf.get(x) === ref); return ns.length ? ns.reduce((t, x) => t + at.get(x), 0) / ns.length : at.get(id); };
      rows[i] = rows[i].map((id, k) => [id, score(id), k]).sort((p, q) => p[1] - q[1] || p[2] - q[2]).map((x) => x[0]);
    }
  }
  const rowW = (r) => r.reduce((t, id) => t + width.get(id), 0) + (r.length - 1) * GX;
  const side = PAD + (boundaryTitle ? PAD : 0) + 60;
  const W = Math.max(...rows.map(rowW), BW) + side * 2;
  const pos = new Map(); let y = PAD;
  rows.forEach((r, i) => {
    if (boundaryTitle && i === innerRows[0]) y += 26;
    let x = (W - rowW(r)) / 2;
    for (const id of r) { pos.set(id, { x, y, row: i }); x += width.get(id) + GX; }
    y += BH + GY;
    if (boundaryTitle && i === innerRows[innerRows.length - 1]) y += 12;
  });
  const H = y - GY + PAD;
  let s = svgOpen(W, H, title);
  if (boundaryTitle && innerRows.length) {
    const real = inner.map((id) => pos.get(id));
    const x0 = Math.min(...real.map((p) => p.x)) - PAD; const x1 = Math.max(...real.map((p) => p.x + BW)) + PAD;
    const y0 = Math.min(...real.map((p) => p.y)) - 32; const y1 = Math.max(...real.map((p) => p.y + BH)) + 18;
    s += `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="8" fill="none" stroke="#6b7785" stroke-dasharray="6 5"/><text x="${x0 + 10}" y="${y0 + 17}" ${FONT} font-size="11" fill="#4a5562">${esc(boundaryTitle)}</text>`;
  }
  const clip = (p, tx, ty) => { const cx = p.x + BW / 2; const cy = p.y + BH / 2; const dx = tx - cx; const dy = ty - cy; if (!dx && !dy) return { x: cx, y: cy }; const k = Math.min(dx ? (BW / 2 + 3) / Math.abs(dx) : Infinity, dy ? (BH / 2 + 3) / Math.abs(dy) : Infinity); return { x: cx + dx * k, y: cy + dy * k }; };
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const boxes = nodes.map((n) => ({ ...pos.get(n.id), w: BW, h: BH }));
  const keys = new Set(edges.map((e) => e.from + '>' + e.to)); const placed = []; let labels = '';
  const f1 = (n) => n.toFixed(1);
  for (const e of edges) {
    const a = pos.get(e.from); const b = pos.get(e.to); if (!a || !b) continue;
    const chain = chains.get(e); let d; let along;
    if (chain.length) {
      const mids = chain.map((id) => { const p = pos.get(id); return { x: p.x + DW / 2, y: p.y + BH / 2 }; });
      const pts = [clip(a, mids[0].x, mids[0].y), ...mids, clip(b, mids[mids.length - 1].x, mids[mids.length - 1].y)];
      d = `M${f1(pts[0].x)},${f1(pts[0].y)}`;
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i - 1] || pts[i]; const p1 = pts[i]; const p2 = pts[i + 1]; const p3 = pts[i + 2] || p2;
        d += ` C${f1(p1.x + (p2.x - p0.x) / 6)},${f1(p1.y + (p2.y - p0.y) / 6)} ${f1(p2.x - (p3.x - p1.x) / 6)},${f1(p2.y - (p3.y - p1.y) / 6)} ${f1(p2.x)},${f1(p2.y)}`;
      }
      along = (t) => { const u = t * (pts.length - 1); const i = Math.min(pts.length - 2, Math.floor(u)); const k = u - i; return { x: pts[i].x + (pts[i + 1].x - pts[i].x) * k, y: pts[i].y + (pts[i + 1].y - pts[i].y) * k }; };
    } else {
      const ca = { x: a.x + BW / 2, y: a.y + BH / 2 }; const cb = { x: b.x + BW / 2, y: b.y + BH / 2 };
      const dx = cb.x - ca.x; const dy = cb.y - ca.y; const len = Math.hypot(dx, dy) || 1;
      let bow = keys.has(e.to + '>' + e.from) ? 22 : 0;
      if (a.row === b.row && Math.abs(dx) > BW + GX + 1) bow += 64;
      const c = { x: (ca.x + cb.x) / 2 - (dy / len) * bow, y: (ca.y + cb.y) / 2 + (dx / len) * bow };
      const p0 = clip(a, c.x, c.y); const p1 = clip(b, c.x, c.y);
      d = `M${f1(p0.x)},${f1(p0.y)} Q${f1(c.x)},${f1(c.y)} ${f1(p1.x)},${f1(p1.y)}`;
      along = (t) => ({ x: (1 - t) ** 2 * p0.x + 2 * (1 - t) * t * c.x + t ** 2 * p1.x, y: (1 - t) ** 2 * p0.y + 2 * (1 - t) * t * c.y + t ** 2 * p1.y });
    }
    s += `<path d="${d}" fill="none" stroke="#3a4654" stroke-width="1.2" marker-end="url(#arr)"/>`;
    if (!e.label) continue;
    const tw = Math.max(26, e.label.length * 6.4 + 12); let best = null;
    for (const t of [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78]) {
      const pt = along(t); const bx = { x: pt.x - tw / 2, y: pt.y - 9, w: tw, h: 18 };
      if (!best) best = bx;
      if (!boxes.some((q) => hit(bx, q)) && !placed.some((q) => hit(bx, q))) { best = bx; break; }
    }
    placed.push(best);
    labels += `<rect x="${f1(best.x)}" y="${f1(best.y)}" width="${f1(tw)}" height="18" rx="9" fill="#ffffff" stroke="#3a4654" stroke-width=".9"/><text x="${f1(best.x + tw / 2)}" y="${f1(best.y + 12.6)}" text-anchor="middle" ${FONT} font-size="10.5" font-weight="700" fill="#14202e">${esc(e.label)}</text>`;
  }
  for (const n of nodes) { const p = pos.get(n.id); s += box(p.x, p.y, n.name, n.sub, n.kind, n.shape); }
  return s + labels + '</svg>';
}

// Nested boxes: a node contains its child nodes and the containers it hosts.
function deploymentFigure(title) {
  const PAD = 14; const HEAD = 34; const GAP = 14; const PER_ROW = 3;
  const kids = (id) => [...nodeIds.values()].filter((n) => (n.parent || null) === id);
  function measure(n) {
    const items = [...kids(n.id).map(measure), ...list(n.hosts).map((h) => ({ leaf: h, w: BW, h: BH }))];
    let w = 0; let h = 0; let rowW = 0; let rowH = 0; const rows = [[]];
    for (const it of items) {
      if (rows[rows.length - 1].length === PER_ROW) { w = Math.max(w, rowW - GAP); h += rowH + GAP; rowW = 0; rowH = 0; rows.push([]); }
      rows[rows.length - 1].push(it); rowW += it.w + GAP; rowH = Math.max(rowH, it.h);
    }
    w = Math.max(w, rowW - GAP, 0); h += rowH;
    const label = wrap(n.name, 40)[0]; const minW = Math.max(BW, label.length * 7.2 + 30, cut([n.kind, n.technology].filter(Boolean).join(' · '), 60).length * 5.6 + 30);
    return { node: n, rows, w: Math.max(w + PAD * 2, minW), h: h + HEAD + PAD + (items.length ? PAD : 0) };
  }
  function draw(m, x, y) {
    const n = m.node;
    let s = `<rect x="${x}" y="${y}" width="${m.w}" height="${m.h}" rx="6" fill="${n.parent ? '#fafbfc' : '#f3f5f7'}" stroke="#6b7785" stroke-width="1"/>`;
    s += `<text x="${x + 10}" y="${y + 16}" ${FONT} font-size="11.5" font-weight="700" fill="#14202e">${esc(cut(n.name, 46))}</text>`;
    s += `<text x="${x + 10}" y="${y + 28}" ${FONT} font-size="9.5" fill="#4a5562">${esc(cut([n.kind, n.technology].filter(Boolean).join(' · '), 60))}</text>`;
    let cy = y + HEAD + PAD - 4;
    for (const row of m.rows) {
      let cx = x + PAD; let rowH = 0;
      for (const it of row) {
        if (it.leaf) { const c = elements.get(it.leaf).el; s += box(cx, cy, c.name, c.technology, c.kind && c.kind !== 'application' ? 'store' : 'internal', c.kind); } else s += draw(it, cx, cy);
        cx += it.w + GAP; rowH = Math.max(rowH, it.h);
      }
      cy += rowH + GAP;
    }
    return s;
  }
  const roots = kids(null).map(measure);
  let y = 20; let W = 0; let body = '';
  for (const m of roots) { body += draw(m, 20, y); y += m.h + 20; W = Math.max(W, m.w); }
  return svgOpen(W + 40, y, title) + body + '</svg>';
}

const el = (id) => elements.get(id);
const subOf = (id) => { const x = el(id); return x.kind === 'person' ? L.person : x.kind === 'external' ? L.external : x.el.technology; };
const kindOf = (id) => { const x = el(id); return x.kind === 'person' ? 'person' : x.kind === 'external' ? 'external' : x.el.kind && x.el.kind !== 'application' ? 'store' : 'internal'; };
const figures = new Map();
{
  const sysId = '~system';
  const lift = (id) => (el(id).kind === 'container' ? sysId : id);
  const seen = new Set(); const edges = [];
  for (const f of list(model.flows)) { const a = lift(f.from); const b = lift(f.to); if (a === b || seen.has(a + '>' + b)) continue; seen.add(a + '>' + b); edges.push({ from: a, to: b }); }
  const nodes = [...list(model.people), ...list(model.externals)].map((x) => ({ id: x.id, name: x.name, sub: subOf(x.id), kind: kindOf(x.id) }));
  nodes.push({ id: sysId, name: meta.system, sub: null, kind: 'internal', inner: true });
  figures.set('context', { title: L.figContext, svg: graphFigure(L.figContext, nodes, edges, null) });
}
function containerFigure(key, title, labelled) {
  const flows = list(model.flows);
  const used = new Set(flows.flatMap((f) => [f.from, f.to]));
  const nodes = [...list(model.people), ...list(model.externals)].filter((x) => used.has(x.id)).map((x) => ({ id: x.id, name: x.name, sub: subOf(x.id), kind: kindOf(x.id) }));
  for (const c of list(model.containers)) nodes.push({ id: c.id, name: c.name, sub: c.technology, kind: kindOf(c.id), shape: c.kind, inner: true });
  const groups = new Map();
  for (const f of flows) { const k = f.from + '>' + f.to; if (!groups.has(k)) groups.set(k, { from: f.from, to: f.to, ids: [] }); groups.get(k).ids.push(f.id); }
  const edges = [...groups.values()].map((g) => ({ from: g.from, to: g.to, label: labelled ? g.ids.join(', ') : null }));
  figures.set(key, { title, svg: graphFigure(title, nodes, edges, meta.system) });
}
containerFigure('containers', L.figContainers, false);
if (list(model.flows).length) containerFigure('flows', L.figFlows, true);
if (nodeIds.size) figures.set('deployment', { title: L.figDeployment, svg: deploymentFigure(L.figDeployment) });

// ---------------------------------------------------------------- content model shared by HTML and Markdown
const originLabel = { code: L.oCode, doc: L.oDoc, observed: L.oObserved, ref: L.oRef, declared: L.oDeclared, todo: L.oTodo };
const proofOf = (s) => (s.origin === 'code' || s.origin === 'doc' ? [].concat(s.evidence).join(', ') : s.origin === 'observed' ? s.where + ', ' + s.date : s.origin === 'ref' ? s.url + ', ' + s.date : s.origin === 'declared' ? s.by + (s.date ? ', ' + s.date : '') : s.question);
const val = (v) => (filled(v) ? v : null);
const kindLabel = (c) => L[c.kind || 'application'];
function autoBlocks(name) {
  if (name.startsWith('figure:')) { const f = figures.get(name.slice(7)); return f ? [{ figure: name.slice(7), title: f.title }] : []; }
  const tbl = (title, columns, rows, sources) => (rows.length ? [{ table: { title, columns, rows }, sources }] : []);
  if (name === 'people') return tbl(null, [L.name, L.description], list(model.people).map((p) => [p.name, val(p.description)]), list(model.people).map((p) => p.source));
  if (name === 'externals') return tbl(null, [L.name, L.description], list(model.externals).map((p) => [p.name, val(p.description)]), list(model.externals).map((p) => p.source));
  if (name === 'containers') return tbl(null, [L.name, L.type, L.technology, L.description], list(model.containers).map((c) => [c.name, kindLabel(c), c.technology, val(c.description)]), list(model.containers).map((c) => c.source));
  if (name === 'environments') return tbl(null, [L.name, L.purpose, L.url], list(model.environments).map((e) => [e.name, val(e.purpose), val(e.url)]), list(model.environments).map((e) => e.source));
  if (name === 'flows') return tbl(null, ['N°', L.source, L.destination, L.description, L.protocol, L.port, L.encryption, L.authentication, L.zone],
    list(model.flows).map((f) => [f.id, el(f.from).el.name, el(f.to).el.name, f.description, ...FLOW_ATTRS.map((a) => val(f[a]))]), list(model.flows).map((f) => f.source));
  if (name === 'risks') return tbl(null, ['N°', L.risk, L.description, L.probability, L.impact, L.mitigation, L.owner],
    list(model.risks).map((r) => [r.id, r.title, val(r.description), val(r.probability), val(r.impact), val(r.mitigation), val(r.owner)]), list(model.risks).map((r) => r.source));
  if (name === 'decisions') return list(model.decisions).map((d) => ({ decision: d }));
  if (name === 'processes') return list(model.processes).map((p) => ({ process: p }));
  if (name === 'open-points') return [{ openPoints: true }];
  return [];
}
function sectionBlocks(info) {
  const out = [];
  for (const a of list(info.auto)) out.push(...autoBlocks(a));
  out.push(...list((sections[info.key] || {}).blocks));
  if (!out.length) out.push({ todo: lang === 'fr' ? 'Section à rédiger.' : 'Section to be written.', source: { origin: 'todo' } });
  return out;
}
const byOrigin = { code: 0, doc: 0, observed: 0, ref: 0, declared: 0, todo: 0 };
for (const c of claims) byOrigin[c.source.origin] += 1;
const uniqueOpen = openPoints.filter((p, i) => openPoints.findIndex((q) => q.section === p.section && q.label === p.label && q.question === p.question) === i)
  .sort((a, b) => a.section.localeCompare(b.section, undefined, { numeric: true }));

// ---------------------------------------------------------------- HTML
let figN = 0; let tabN = 0;
const badge = (s) => (s ? `<span class="src src-${s.origin}" title="${esc(proofOf(s) || '')}">${esc(originLabel[s.origin])}${s.origin !== 'todo' && proofOf(s) ? ' · ' + esc(cut(proofOf(s), 70)) : ''}</span>` : '');
const cellHtml = (v) => (v === null || v === undefined || v === '' ? `<span class="todo-cell">${esc(L.todo)}</span>` : esc(v));
function blockHtml(b) {
  if (b.figure) { figN += 1; return `<figure>${figures.get(b.figure).svg}<figcaption>${esc(L.figure)} ${figN} : ${esc(b.title)}</figcaption></figure>`; }
  if (b.table) {
    const t = { ...b.table, rows: b.table.rows.map((r) => r.map((c) => `<td>${cellHtml(c)}</td>`)) };
    tabN += 1;
    const srcs = b.sources;
    const head = `<tr>${t.columns.map((c) => `<th>${esc(c)}</th>`).join('')}${srcs ? `<th class="src-col">${esc(L.origin)}</th>` : ''}</tr>`;
    const rows = t.rows.map((r, i) => `<tr>${r.join('')}${srcs ? `<td class="src-col">${badge(srcs[i])}</td>` : ''}</tr>`).join('');
    return `<table${t.columns.length > 6 ? ' class="wide"' : ''}><caption>${esc(L.table)} ${tabN}${t.title ? ' : ' + esc(t.title) : ''}</caption><thead>${head}</thead><tbody>${rows}</tbody></table>${!srcs && b.source ? `<p class="src-line">${badge(b.source)}</p>` : ''}`;
  }
  if (b.process) {
    const p = b.process;
    return `<div class="process"><h4>${esc(p.name)} ${badge(p.source)}</h4><p><strong>${esc(L.trigger)} :</strong> ${esc(p.trigger)}</p><p><strong>${esc(L.steps)} :</strong></p><ol>${list(p.steps).map((s) => `<li>${esc(s)}</li>`).join('')}</ol>`
      + (list(p.exceptions).length ? `<p><strong>${esc(L.exceptions)} :</strong></p><ul>${p.exceptions.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : '') + '</div>';
  }
  if (b.decision) {
    const d = b.decision; const row = (k, v, s) => `<tr><th>${esc(k)}</th><td>${cellHtml(val(v))} ${badge(s)}</td></tr>`;
    return `<table class="decision"><caption>${esc(d.id)} : ${esc(d.title)}${d.status ? ' (' + esc(d.status) + ')' : ''}</caption><tbody>${row(L.choice, d.choice, d.source)}${row(L.rationale, d.rationale, d.rationaleSource)}${row(L.alternatives, d.alternatives)}${row(L.consequences, d.consequences)}</tbody></table>`;
  }
  if (b.openPoints) {
    if (!uniqueOpen.length) return `<p>${esc(L.none)}</p>`;
    return `<table><thead><tr><th>${esc(L.section)}</th><th>${esc(L.element)}</th><th>${esc(L.question)}</th></tr></thead><tbody>${uniqueOpen.map((p) => `<tr><td>${esc(p.section)}</td><td>${esc(p.label)}</td><td>${esc(p.question || '')}</td></tr>`).join('')}</tbody></table>`;
  }
  if (b.todo !== undefined) return `<p class="todo"><strong>${esc(L.todo)}.</strong> ${esc(b.todo)}</p>`;
  if (b.list) return `<ul>${b.list.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><p class="src-line">${badge(b.source)}</p>`;
  return `<p>${esc(b.text)} ${badge(b.source)}</p>`;
}
function buildHtml() {
  const asset = (f) => fs.readFileSync(path.join(HERE, '../assets', f), 'utf8');
  const people = (xs) => list(xs).map((x) => (typeof x === 'string' ? x : [x.name, x.role].filter(Boolean).join(', '))).join(' ; ');
  const kv = (k, v) => `<tr><th>${esc(k)}</th><td>${cellHtml(val(v))}</td></tr>`;
  let h = '';
  h += `<section class="cover"><p class="doc-kind">${esc(L.doc)}</p><h1>${esc(meta.title)}</h1><p class="system">${esc(meta.system)}</p>`;
  h += `<table class="cartouche"><tbody>${kv(L.reference, meta.reference)}${kv(L.version, meta.version)}${kv(L.status, L[meta.status])}${kv(L.date, meta.date)}${kv(L.state, L[meta.state])}${kv(L.commit, meta.commit)}${kv(L.authors, people(meta.authors))}</tbody></table>`;
  h += `<h2 class="plain">${esc(L.approvers)}</h2><table><thead><tr><th>${esc(L.name)}</th><th>${esc(L.role)}</th><th>${esc(L.date)}</th><th>${esc(L.visa)}</th></tr></thead><tbody>`
    + (list(meta.approvers).length ? meta.approvers.map((a) => `<tr><td>${esc(a.name || '')}</td><td>${esc(a.role || '')}</td><td>${esc(a.date || '')}</td><td></td></tr>`).join('') : `<tr><td colspan="4">${cellHtml(null)}</td></tr>`) + '</tbody></table></section>';
  h += `<section class="front"><h2 class="plain">${esc(L.history)}</h2><table><thead><tr><th>${esc(L.version)}</th><th>${esc(L.date)}</th><th>${esc(L.author)}</th><th>${esc(L.changes)}</th></tr></thead><tbody>${list(meta.history).map((x) => `<tr><td>${esc(x.version || '')}</td><td>${esc(x.date || '')}</td><td>${cellHtml(val(x.author))}</td><td>${cellHtml(val(x.changes))}</td></tr>`).join('')}</tbody></table>`;
  h += `<h2 class="plain">${esc(L.distribution)}</h2><p>${list(meta.distribution).length ? esc(people(meta.distribution)) : cellHtml(null)}</p>`;
  h += `<h2 class="plain">${esc(L.toc)}</h2><ol class="toc">${plan.map((ch, i) => `<li><a href="#c${i + 1}">${i + 1}. ${esc(chapterTitle(ch))}</a><ol>${shown(ch).map((s) => { const info = sectionIndex.get(s.key); return `<li><a href="#s${info.number}">${info.number} ${esc(info.title)}</a></li>`; }).join('')}</ol></li>`).join('')}`
    + `<li><a href="#annex-a">${esc(L.annex)} A. ${esc(L.sources)}</a></li>${list(model.annexes).map((a, i) => `<li><a href="#annex-${i + 1}">${esc(L.annex)} ${String.fromCharCode(66 + i)}. ${esc(a.title)}</a></li>`).join('')}</ol></section>`;
  plan.forEach((ch, i) => {
    h += `<section class="chapter"><h2 id="c${i + 1}">${i + 1}. ${esc(chapterTitle(ch))}</h2>`;
    for (const s of shown(ch)) { const info = sectionIndex.get(s.key); h += `<h3 id="s${info.number}">${info.number} ${esc(info.title)}</h3>` + sectionBlocks(info).map(blockHtml).join(''); }
    h += '</section>';
  });
  h += `<section class="chapter annex"><h2 id="annex-a">${esc(L.annex)} A. ${esc(L.sources)}</h2><p>${esc(L.sourcesIntro)}</p><table class="sources"><thead><tr><th>${esc(L.section)}</th><th>${esc(L.element)}</th><th>${esc(L.origin)}</th><th>${esc(L.proof)}</th></tr></thead><tbody>`
    + claims.filter((c) => c.source.origin !== 'todo').map((c) => `<tr><td>${esc(c.section)}</td><td>${esc(c.label)}</td><td>${esc(originLabel[c.source.origin])}</td><td class="mono">${esc(proofOf(c.source))}</td></tr>`).join('') + '</tbody></table></section>';
  list(model.annexes).forEach((a, i) => { h += `<section class="chapter annex"><h2 id="annex-${i + 1}">${esc(L.annex)} ${String.fromCharCode(66 + i)}. ${esc(a.title)}</h2>${list(a.blocks).map(blockHtml).join('')}</section>`; });
  const banner = committee ? '' : `<div class="banner">${esc(L.draftBanner)} : ${uniqueOpen.length} ${esc(uniqueOpen.length === 1 ? L.openPoint : L.openPoints)}</div>`;
  const footer = [meta.reference, meta.title, `${L.version} ${meta.version}`, L[meta.status]].filter(Boolean).join(' · ').replace(/["\\]/g, '');
  return asset('template.html')
    .replace('/*__CSS__*/', () => asset('dat.css').replace('__FOOTER__', footer).replace('__PAGE__', L.page))
    .replace('__BODY__', () => banner + `<main class="doc">${h}</main>`)
    .replace(/__LANG__/g, lang).replace(/__MODE__/g, committee ? 'committee' : 'draft')
    .replace(/__TITLE__/g, () => esc(`${meta.title} - ${L.doc}`));
}

// ---------------------------------------------------------------- Markdown
function buildMarkdown() {
  const c = (v) => (v === null || v === undefined || v === '' ? `*${L.todo}*` : String(v).replace(/\|/g, '\\|').replace(/\n/g, ' '));
  const tbl = (columns, rows) => [`| ${columns.join(' | ')} |`, `| ${columns.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.map(c).join(' | ')} |`)];
  const people = (xs) => list(xs).map((x) => (typeof x === 'string' ? x : [x.name, x.role].filter(Boolean).join(', '))).join(' ; ');
  const block = (b) => {
    if (b.figure) return [`![${b.title}](figures/${b.figure}.svg)`, '', `*${L.figure} : ${b.title}*`];
    if (b.table) return [...(b.table.title ? [`**${b.table.title}**`, ''] : []), ...tbl(b.table.columns, b.table.rows)];
    if (b.process) { const p = b.process; return [`#### ${p.name}`, '', `**${L.trigger} :** ${p.trigger}`, '', ...list(p.steps).map((s, i) => `${i + 1}. ${s}`), ...(list(p.exceptions).length ? ['', `**${L.exceptions} :**`, '', ...p.exceptions.map((s) => `- ${s}`)] : [])]; }
    if (b.decision) { const d = b.decision; return [`#### ${d.id} : ${d.title}`, '', ...tbl([L.element, L.description], [[L.choice, d.choice], [L.rationale, val(d.rationale)], [L.alternatives, val(d.alternatives)], [L.consequences, val(d.consequences)]])]; }
    if (b.openPoints) return uniqueOpen.length ? tbl([L.section, L.element, L.question], uniqueOpen.map((p) => [p.section, p.label, p.question || ''])) : [L.none];
    if (b.todo !== undefined) return [`> **${L.todo}.** ${b.todo}`];
    if (b.list) return b.list.map((x) => `- ${x}`);
    return [b.text];
  };
  const out = [`<!-- archi-dat:generated from dat.json; edit the model, then rerun render.mjs -->`, '', `# ${meta.title}`, '', `${L.doc} · ${meta.system}`, '',
    ...tbl([L.element, L.description], [[L.reference, val(meta.reference)], [L.version, meta.version], [L.status, L[meta.status]], [L.date, meta.date], [L.state, L[meta.state]], [L.commit, val(meta.commit)], [L.authors, val(people(meta.authors))], [L.approvers, val(people(meta.approvers))]]), '',
    `## ${L.history}`, '', ...tbl([L.version, L.date, L.author, L.changes], list(meta.history).map((x) => [x.version, x.date, val(x.author), val(x.changes)])), ''];
  plan.forEach((ch, i) => {
    out.push(`## ${i + 1}. ${chapterTitle(ch)}`, '');
    for (const s of shown(ch)) { const info = sectionIndex.get(s.key); out.push(`### ${info.number} ${info.title}`, ''); for (const b of sectionBlocks(info)) out.push(...block(b), ''); }
  });
  out.push(`## ${L.annex} A. ${L.sources}`, '', L.sourcesIntro, '', ...tbl([L.section, L.element, L.origin, L.proof], claims.filter((x) => x.source.origin !== 'todo').map((x) => [x.section, x.label, originLabel[x.source.origin], proofOf(x.source)])), '');
  list(model.annexes).forEach((a, i) => { out.push(`## ${L.annex} ${String.fromCharCode(66 + i)}. ${a.title}`, ''); for (const b of list(a.blocks)) out.push(...block(b), ''); });
  return out.join('\n');
}
function buildOpenPoints() {
  const out = ['<!-- archi-dat:generated from dat.json; answer the questions, record the answers in the model, then rerun render.mjs -->', '', `# ${meta.title} : ${uniqueOpen.length} ${uniqueOpen.length === 1 ? L.openPoint : L.openPoints}`, ''];
  let chapter = null;
  for (const p of uniqueOpen) {
    const n = p.section.split('.')[0]; const ch = plan[Number(n) - 1];
    const title = ch ? `${n}. ${chapterTitle(ch)}` : p.section === '0' ? L.doc : p.section;
    if (title !== chapter) { if (chapter) out.push(''); out.push(`## ${title}`, ''); chapter = title; }
    out.push(`- [ ] **${p.section} ${p.label}** : ${p.question || ''}`);
  }
  if (!uniqueOpen.length) out.push(L.none);
  return out.join('\n') + '\n';
}

// ---------------------------------------------------------------- report and write
const total = claims.length;
const counts = `${total} statements: ${byOrigin.code} from code, ${byOrigin.doc} from documents, ${byOrigin.observed} observed on the platform, ${byOrigin.ref} from external documents, ${byOrigin.declared} declared, ${byOrigin.todo} to complete; ${uniqueOpen.length} open points; ${figures.size} figures`;
if (uniqueOpen.length) {
  const perChapter = new Map(); for (const p of uniqueOpen) { const n = p.section.split('.')[0]; perChapter.set(n, (perChapter.get(n) || 0) + 1); }
  const summary = [...perChapter.entries()].map(([n, k]) => `${n === '0' ? 'cover' : 'ch.' + n}: ${k}`).join(', ');
  if (committee) warns.unshift(`COMMITTEE VERSION WITH ${uniqueOpen.length} OPEN POINTS (${summary}). Each shows as "${L.todo}" in the document. Tell the user before sending it.`);
  else console.log(`open points by chapter: ${summary}`);
}
if (checkOnly) { console.log('check: ' + counts); finish(0); }

fs.mkdirSync(path.join(dir, 'figures'), { recursive: true });
for (const f of fs.readdirSync(path.join(dir, 'figures'))) if (f.endsWith('.svg') && !figures.has(f.slice(0, -4))) fs.unlinkSync(path.join(dir, 'figures', f));
for (const [name, f] of figures) fs.writeFileSync(path.join(dir, 'figures', name + '.svg'), f.svg + '\n');
fs.writeFileSync(path.join(dir, 'dat.html'), buildHtml());
fs.writeFileSync(path.join(dir, 'dat.md'), buildMarkdown());
fs.writeFileSync(path.join(dir, 'open-points.md'), buildOpenPoints());
console.log(`render: ${counts}`);
console.log(`render: ${committee ? 'committee' : 'draft'} version written to ${dir}: dat.html, dat.md, open-points.md, figures/`);
finish(0);
