---
name: archi-atlas
description: "Builds an architecture atlas of a codebase in docs/atlas/: C4 levels (system context, containers, components), business processes replayed step by step with their errors and edge cases, and the measured import structure (fan-in, fan-out, cycles, imports that contradict the declared design), all linked through file paths. A bundled scan measures imports, a bundled TypeScript call tracer follows processes, and a renderer verifies every path, line, and symbol before writing Markdown pages with Mermaid diagrams and one self-contained interactive HTML page. No installs. Use when the user asks for an architecture atlas, a complete architecture overview, C4 diagrams together with process or workflow walkthroughs, how the system is structured and how it works, where the code diverges from the intended architecture, or an onboarding map that covers both structure and logic."
status: beta
stability: experimental
---

# Archi Atlas

One model, three linked views: what the system is made of (C4), how it works (processes), and what the code really imports (structure). Facts only; no advice.

Output, all under `docs/atlas/`:

| File | Written by | Shows |
| --- | --- | --- |
| `structure.json` | `scripts/scan.mjs` | files, imports, packages, entrypoints, cycles |
| `atlas.json` | you | C4 elements, relations, processes; the only file you edit |
| `index.md`, `containers.md`, `components/<id>.md` | `scripts/render.mjs` | C4 levels 1 to 3, Mermaid flowcharts |
| `processes/<id>.md` | `scripts/render.mjs` | one process, Mermaid sequence diagram, steps, errors and edge cases |
| `structure.md` | `scripts/render.mjs` | metrics per component, cycles, drift between imports and relations |
| `atlas.html` | `scripts/render.mjs` | all of the above, interactive, opens from `file://` |

---

## Rules

1. **Three sources, never mixed.** The scan measures; you describe; the renderer verifies and links. Never edit `structure.json`, a generated page, or `atlas.html`. Change `atlas.json` and render again.
2. **Evidence for every claim.** Externals, relations, components, steps, and exceptions cite a repository path, with line and symbol where the model asks for them. Open the file before citing it: the renderer checks that the symbol is at the line, not that the line proves the claim.
3. **C4 vocabulary, used strictly.** A container runs or stores data on its own. A library, a package, or a folder is not a container. A component is code behind one responsibility; not a file, not a layer.
4. **Paths are the link.** A component owns the files under its `code` paths. Metrics, the place of each step, and drift all follow from that, so choose `code` paths that cover what the component really is.
5. **Faithful processes.** Steps follow the real order with their loops. Guards, catches, timeouts, and tolerated failures a newcomer must know are `exceptions`, citing the line that handles them.
6. **Plain sentences.** `say` is one sentence in the product's vocabulary. Function names go in `code`.
7. **Atlas, not review.** No judgement of the design. Drift and cycles are reported as measured.
8. **No installs.** Needs Node 18 or later. The tracer uses the TypeScript compiler already in the target repository.

---

## Environment detection

| Signal | Environment | Question tool |
| --- | --- | --- |
| `AskUserQuestion` available | Claude Code | `AskUserQuestion` |
| `vscode_askQuestions` available | Copilot | `vscode_askQuestions` |
| neither | Codex / other | inline numbered list with `(Recommended)` |

At most one question round (step 5).

---

## Workflow

```text
Archi Atlas Progress:
- [ ] 1. Scan
- [ ] 2. Read the existing model and the repository basics
- [ ] 3. C4: system, people, externals, containers, components
- [ ] 4. Relations with evidence
- [ ] 5. Choose and trace the processes
- [ ] 6. Write steps and exceptions
- [ ] 7. Render until validation passes
- [ ] 8. Resolve or state the drift
- [ ] 9. Open, check, report
```

Paths to `scripts/` and `references/` are relative to this skill's directory; `<repo>` is the target repository root. Field definitions for every step: [references/model.md](references/model.md).

### 1. Scan

```bash
node scripts/scan.mjs <repo>
```

Writes `<repo>/docs/atlas/structure.json`. Read the summary line and every `warning:` line. Run it on every update as well; the renderer warns when the scan is older than the current commit.

### 2. Read the existing model and the repository basics

- `docs/atlas/atlas.json` exists: this is an update. Load it, keep every id, name, and sentence that is still true, and revise only what changed. Page names depend on ids.
- Read the README, the manifests, and the deployment files (`Dockerfile`, compose, Kubernetes, CI deploy jobs). Deployment files are the best evidence of what runs.
- Use `structure.json` to orient: `entrypoints` for what triggers work, `externals` with a `kind` for what reaches outside.

### 3. C4: system, people, externals, containers, components

- **System**: the product, one sentence on what it does for its users.
- **People**: roles that use it.
- **Externals**: what the system talks to and does not build. Cite the manifest line or call site. List the packages that mean "this system is used" in `packages`.
- **Containers**: one per deployable or data store. A database the project deploys itself is a container; it takes `evidence` instead of `path`, and `packages` for its driver.
- **Components**: group each container's code by responsibility, reading its wiring (router, dependency injection, module index). At most 15 per container. Set `code` to the directory when the component is the directory; in a flat folder shared by several components, use name prefixes (`src/lib/ai-run*`).

### 4. Relations with evidence

Write each relation once, at the lowest level you can prove: component to component, component to external, component to data store. Higher levels are derived. `evidence` is the `path:line` of the import, the call, the connection string, or the config entry. Do not infer a relation from names.

### 5. Choose and trace the processes

Pick the processes a newcomer must understand, the main one first. Skip CRUD screens and settings forms. Ask one round, at most 3 questions, only when the main process is not obvious or more than 8 candidates remain.

TypeScript or JavaScript repository with `typescript` in `node_modules`:

```bash
node scripts/trace.mjs <repo> --entry <file> --list
node scripts/trace.mjs <repo> --entry <file>#<function> --depth 3 --guards
```

Other languages, exit code 2, or a call the tracer cannot follow: [references/tracing.md](references/tracing.md). Read the body of each function that becomes a step; order and conditions are in the code, not in the tree.

### 6. Write steps and exceptions

- 2 to 16 steps per process; split a longer one. Each step cites `path`, `line`, `symbol`.
- A step happens in the component that owns the cited file. Set `to` when the work is handed to another element; a relation must link the two.
- A retry or an iteration is a `loop` step back to an element already visited.
- For each step, list what can go wrong or behave differently there, from the `--guards` lines you opened. Cite the check itself, never the line its step cites.

### 7. Render until validation passes

```bash
node scripts/render.mjs <repo> --check     # validate only
node scripts/render.mjs <repo>             # validate, then write the pages and atlas.html
```

Every `ERROR` blocks writing. Each one names its fix, and the fix is always in `atlas.json`: correct a line after opening the file, add or extend a component so a file has an owner, add a relation with evidence. Never remove a step, a symbol, or a check to make an error disappear. Do not continue while the exit code is not 0.

### 8. Resolve or state the drift

For each `WARN`, fix it or be ready to say why it stands:

| Warning | Fix |
| --- | --- |
| imports without a declared relation | open the example file; add the relation with evidence, or leave it when the import is incidental (a shared type, a constant) |
| relation without any import | check the evidence; the link may be HTTP, a queue, or a registry, which is legitimate |
| files belonging to no component | extend a component's `code`, or add a component |
| packages mapped to no external system or data store | add them to the `packages` of an external or of a data store container, or add the element |
| process without exceptions | read the cited functions again |

Render again after the fixes.

### 9. Open, check, report

Open `docs/atlas/atlas.html` (`open`, `xdg-open`, or `start`; on failure print the path). When a browser tool is available: open a container's components, play the main process to its last step, turn on "Errors and edge cases", light a process on the containers view, open the Structure view.

Reply with: the counts line printed by the renderer, the processes with what was traced by the script and what was read by hand, the warnings left and why, added, moved, and removed elements on update, the path `docs/atlas/atlas.html`, and one line: "Edit `docs/atlas/atlas.json` and run `archi-atlas` again after structural changes."

---

## Bundled resources

- `scripts/scan.mjs`, `scripts/trace.mjs`, `scripts/render.mjs`: run them, do not read them unless a run fails.
- `assets/template.html`, `assets/atlas.css`, `assets/atlas.js`: page shell, styles, and viewer inlined by the renderer. Never copy them into the target repository.
- [references/model.md](references/model.md): fields of `atlas.json`, ownership rule, what the renderer computes and checks, example.
- [references/tracing.md](references/tracing.md): tracer limits, other languages, from a call tree to steps and exceptions.

---

## Anti-patterns

- One container per package or folder; components that mirror the directory listing.
- A relation or a step with a guessed line.
- A process that is a call tree, every step in the same component.
- Dropping the retry, the guard, or the failure path because the happy path is shorter.
- Exceptions copied from a README instead of the line that handles them.
- Declaring a relation only to silence an undeclared-import warning, without opening the file.
- Editing `structure.json`, a generated page, `atlas.html`, or the bundled scripts.
- Reporting success while `render.mjs` exits with a non-zero code.
- Design advice in descriptions, sentences, or the report.
