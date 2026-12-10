#!/usr/bin/env node
// Call tree of a TypeScript or JavaScript function, resolved with the TypeScript
// compiler found in the target repository's node_modules. Nothing is installed.
//
// Usage: node trace.mjs <repo> --entry <file>[#symbol] [--depth 3] [--list] [--guards]
//   --list     print the exported functions of the entry file instead of a tree
//   --guards   under each function, list its throw, catch, and early-return lines
// Exit code 2: no TypeScript compiler in the repository; read the code by hand.

import path from 'node:path';
import { createRequire } from 'node:module';

const args = process.argv.slice(2);
const VALUE_OPTS = ['--entry', '--depth'];
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const repoArg = args.find((a, i) => !a.startsWith('--') && !VALUE_OPTS.includes(args[i - 1]));
const entry = opt('--entry');
const maxDepth = Number(opt('--depth') || 3);
const withGuards = args.includes('--guards');
if (!repoArg || !entry) { console.error('usage: node trace.mjs <repo> --entry <file>[#symbol] [--depth 3] [--list] [--guards]'); process.exit(1); }
const repo = path.resolve(repoArg);

let ts;
try { ts = createRequire(path.join(repo, 'package.json'))('typescript'); } catch {
  console.error('trace: no typescript in ' + repo + '/node_modules. Follow the calls by reading the code.'); process.exit(2);
}

const [entryFile, entrySymbol] = entry.split('#');
const entryAbs = path.resolve(repo, entryFile);
const configPath = ts.findConfigFile(repo, ts.sys.fileExists, 'tsconfig.json') || ts.findConfigFile(repo, ts.sys.fileExists, 'jsconfig.json');
let options = { allowJs: true, noEmit: true, skipLibCheck: true };
let rootNames = [entryAbs];
if (configPath) {
  const parsed = ts.parseJsonConfigFileContent(ts.readConfigFile(configPath, ts.sys.readFile).config, ts.sys, path.dirname(configPath));
  options = { ...parsed.options, noEmit: true, skipLibCheck: true, incremental: false, composite: false, tsBuildInfoFile: undefined };
  rootNames = [...new Set([...parsed.fileNames, entryAbs])];
}
const program = ts.createProgram({ rootNames, options });
const checker = program.getTypeChecker();
const rel = (f) => path.relative(repo, f).split(path.sep).join('/');
const lineNo = (node) => node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1;
const at = (node) => rel(node.getSourceFile().fileName) + ':' + lineNo(node);

function fnBody(decl) {
  if (!decl) return null;
  if (ts.isFunctionDeclaration(decl) || ts.isMethodDeclaration(decl) || ts.isFunctionExpression(decl) || ts.isArrowFunction(decl) || ts.isConstructorDeclaration(decl)) return decl.body ? decl : null;
  if (ts.isVariableDeclaration(decl) && decl.initializer) {
    let init = decl.initializer;
    while (ts.isCallExpression(init) && init.arguments.length) init = init.arguments[0];
    if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) return init;
  }
  if (ts.isPropertyAssignment(decl) && (ts.isArrowFunction(decl.initializer) || ts.isFunctionExpression(decl.initializer))) return decl.initializer;
  return null;
}
function resolve(expr) {
  let sym = checker.getSymbolAtLocation(ts.isPropertyAccessExpression(expr) ? expr.name : expr);
  if (!sym) return null;
  if (sym.flags & ts.SymbolFlags.Alias) { try { sym = checker.getAliasedSymbol(sym); } catch { return null; } }
  const decl = (sym.declarations || [])[0];
  return decl ? { name: sym.getName(), decl } : null;
}
function packageOf(file) {
  const m = file.match(/node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?((?:@[^/]+\/)?[^/]+)/);
  return m ? m[1] : null;
}
const SKIP_PKG = new Set(['typescript', '@types/node', 'react', '@types/react', 'react-dom', '@types/react-dom', 'clsx', 'tailwind-merge', 'class-variance-authority', 'lucide-react']);

function callsIn(fn) {
  const internal = []; const external = new Set(); const seen = new Set();
  (function visit(node) {
    let target = null;
    if (ts.isCallExpression(node) || ts.isNewExpression(node)) target = node.expression;
    else if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) target = node.tagName;
    if (target && (ts.isIdentifier(target) || ts.isPropertyAccessExpression(target))) {
      const r = resolve(target);
      if (r) {
        const sf = r.decl.getSourceFile();
        const pkg = packageOf(sf.fileName);
        if (pkg) { if (!SKIP_PKG.has(pkg)) external.add(pkg + '.' + r.name); }
        else if (!program.isSourceFileDefaultLibrary(sf) && fnBody(r.decl) && !seen.has(r.decl)) { seen.add(r.decl); internal.push(r); }
      }
    }
    ts.forEachChild(node, visit);
  })(fn.body || fn);
  return { internal, external: [...external] };
}

const short = (node, n) => { const t = node.getText().replace(/\s+/g, ' '); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
const exits = (stmt) => {
  if (!stmt) return false;
  if (ts.isReturnStatement(stmt) || ts.isThrowStatement(stmt)) return true;
  return ts.isBlock(stmt) && stmt.statements.length > 0 && exits(stmt.statements[stmt.statements.length - 1]);
};
// Lines where the function refuses, fails, or leaves early. Candidates for exceptions, not a verdict.
function guardsIn(fn) {
  const out = []; const lines = new Set();
  const add = (kind, node, text) => { const l = lineNo(node); if (lines.has(l)) return; lines.add(l); out.push({ kind, at: at(node), text }); };
  (function visit(node) {
    if (ts.isIfStatement(node) && exits(node.thenStatement)) add('guard', node, 'if (' + short(node.expression, 70) + ')');
    else if (ts.isThrowStatement(node)) add('throw', node, short(node, 80));
    else if (ts.isCatchClause(node)) add('catch', node, 'catch' + (node.variableDeclaration ? ' (' + node.variableDeclaration.getText() + ')' : ''));
    ts.forEachChild(node, visit);
  })(fn.body || fn);
  return out;
}

const sf = program.getSourceFile(entryAbs);
if (!sf) { console.error('trace: file not found in the program: ' + entryFile); process.exit(1); }
const exported = [];
const modSym = checker.getSymbolAtLocation(sf);
if (modSym) for (const e of checker.getExportsOfModule(modSym)) {
  let s = e; if (s.flags & ts.SymbolFlags.Alias) { try { s = checker.getAliasedSymbol(s); } catch { continue; } }
  const d = (s.declarations || [])[0];
  if (fnBody(d)) exported.push({ name: e.getName(), decl: d });
}
if (args.includes('--list')) {
  if (!exported.length) console.error('trace: no exported function in ' + entryFile + '.');
  for (const e of exported) console.log(e.name + '  (' + at(e.decl) + ')');
  process.exit(0);
}

let roots = exported;
if (entrySymbol) {
  roots = exported.filter((e) => e.name === entrySymbol);
  if (!roots.length) {
    (function find(node) {
      if ((ts.isFunctionDeclaration(node) || ts.isVariableDeclaration(node) || ts.isMethodDeclaration(node)) && node.name && node.name.getText() === entrySymbol && fnBody(node)) roots.push({ name: entrySymbol, decl: node });
      ts.forEachChild(node, find);
    })(sf);
  }
  if (!roots.length) { console.error('trace: no function `' + entrySymbol + '` in ' + entryFile + '. Exported: ' + (exported.map((e) => e.name).join(', ') || 'none')); process.exit(1); }
}
if (!roots.length) { console.error('trace: no exported function in ' + entryFile + '. Name one with --entry <file>#<symbol>.'); process.exit(1); }

const MAX_FUNCTIONS = 400; const MAX_GUARDS = 12;
const printed = new Set(); let count = 0;
function print(r, depth) {
  const pad = '  '.repeat(depth);
  if (printed.has(r.decl)) { console.log(pad + r.name + '  (' + at(r.decl) + ')  [shown above]'); return; }
  printed.add(r.decl);
  const fn = fnBody(r.decl);
  const { internal, external } = callsIn(fn);
  console.log(pad + r.name + '  (' + at(r.decl) + ')' + (external.length ? '  -> ' + external.join(', ') : ''));
  count += 1;
  if (withGuards) {
    const guards = guardsIn(fn);
    for (const g of guards.slice(0, MAX_GUARDS)) console.log(pad + '  ! ' + g.kind + '  ' + g.at + '  ' + g.text);
    if (guards.length > MAX_GUARDS) console.log(pad + '  ! ... ' + (guards.length - MAX_GUARDS) + ' more');
  }
  if (depth >= maxDepth) { if (internal.length) console.log(pad + '  ... ' + internal.length + ' more calls below depth ' + maxDepth); return; }
  for (const c of internal) {
    if (count >= MAX_FUNCTIONS) { console.log(pad + '  ... output capped at ' + MAX_FUNCTIONS + ' functions'); return; }
    print(c, depth + 1);
  }
}
for (const r of roots) print(r, 0);
