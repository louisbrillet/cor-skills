---
name: archi-dat
description: "Writes a technical architecture document (DAT, Document or Dossier d'Architecture Technique) in docs/dat/ for an architecture committee: inventories the repository's code, documents, specs, deployment files, pipelines, and archi-atlas model; drafts every chapter it can prove (context, requirements, application, data, and deployment architecture, flow matrix, security, operations, decisions, risks); then asks the user, chapter by chapter, for what the code cannot tell. Every statement carries its origin (code, document, platform, external reference, declared, or to be completed), verified by a bundled renderer that produces a self-contained HTML document with cover, approval table, version history, numbered contents, static SVG figures, and A4 print layout, plus a Markdown export and an open-points checklist. No installs. Use when the user asks for a DAT, a dossier or document d'architecture technique, a technical architecture document for an architecture review board, or to update an existing one."
status: beta
stability: experimental
---

# Archi DAT

A document a committee can validate: what the repository proves, what people declared, and what is still open, each marked as such. Facts and declared decisions only; no advice.

Output, all under `docs/dat/`:

| File | Written by | Content |
| --- | --- | --- |
| `dat.json` | `scripts/inventory.mjs --seed`, then you | the model; the only file you edit |
| `dat.html` | `scripts/render.mjs` | the document, self-contained, prints to A4 PDF from the browser |
| `dat.md` | `scripts/render.mjs` | the same content in Markdown |
| `figures/*.svg` | `scripts/render.mjs` | context, containers, deployment, numbered flows |
| `open-points.md` | `scripts/render.mjs` | every unanswered question, by chapter |

`archi-atlas` maps the code; this skill writes the document around it and works without it.

---

## Rules

1. **Every statement has an origin.** `code`, `doc`, `observed`, `ref`, `declared`, or `todo`, as defined in [references/model.md](references/model.md). The renderer refuses a statement without one and checks every repository path and line.
2. **Never upgrade an origin, never guess.** What the user says is `declared`. What you could not find is `todo` with the question to ask. A plausible value is not a fact.
3. **The code shows the choice, never the reason.** A decision's rationale comes from a document or a person. The renderer refuses a rationale with origin `code`.
4. **Requirements are asked, the existing is read.** Availability targets, RTO and RPO, classification, retention, and risk ratings are never deduced.
5. **Check declarations against the repository.** When they disagree, say so with file and line and let the user choose: correct the answer, or keep both side by side with a `todo`.
6. **Scripts write the document.** Never edit `dat.html`, `dat.md`, the figures, or `open-points.md`. Change `dat.json`, render again.
7. **No installs.** Needs Node 18 or later. Reading a cloud account or a cluster needs the user's agreement, tools already installed, and read-only commands.
8. **Document, not review.** No judgement of the design. Measured debt stays out of the body; an annex holds it only when the user asks.

---

## Environment detection

| Signal | Environment | Question tool |
| --- | --- | --- |
| `AskUserQuestion` available | Claude Code | `AskUserQuestion` |
| `vscode_askQuestions` available | Copilot | `vscode_askQuestions` |
| neither | Codex / other | inline numbered list with `(Recommended)` |

Every question offers "I do not know".

---

## Workflow

```text
Archi DAT Progress:
- [ ] 1. Inventory
- [ ] 2. Frame: language, state, what to generate first, template
- [ ] 3. Seed the model
- [ ] 4. Write the base from the repository
- [ ] 5. Render the draft
- [ ] 6. Ask, chapter by chapter
- [ ] 7. Render, then the committee version
- [ ] 8. Report
```

Paths to `scripts/` and `references/` are relative to this skill's directory; `<repo>` is the target repository root.

### 1. Inventory

```bash
node scripts/inventory.mjs <repo>
```

Prints the sources found, what can be generated first, the coverage by chapter, and deployment, network, security, and pipeline facts with `path:line`. It reads variable names from example env files only. Never open real env files or secret files yourself either.

`docs/dat/dat.json` exists: this is an update. Skip steps 2 and 3, keep every `declared` statement, and go to "Updating" below.

### 2. Frame

One question round:

- **Language** of the document: always ask (`fr` or `en`).
- **State described**: existing, target, or both with a roadmap.
- **Generate first**: when the inventory lists `archi-atlas` as missing, offer to run it before the analysis (recommended), or to continue without it.
- **Template**: whether the organisation imposes a DAT template. If so, read it and write `plan` in the model as described in the model reference.

Run `archi-atlas` now when the user chose it.

### 3. Seed the model

```bash
node scripts/inventory.mjs <repo> --seed --lang fr
```

Writes `docs/dat/dat.json` with people, externals, containers, flows, and processes taken from the atlas when it exists, each with its evidence. Set `meta.state` and `meta.title`. The atlas is written in English: translate what the seed took from it when the document is in another language.

### 4. Write the base from the repository

Chapter by chapter, with [references/chapters.md](references/chapters.md): read what it lists, write what the files prove, and put a `todo` block with the exact question for what they do not.

- Open each file before citing it. The renderer checks that the line exists, not that it proves the statement.
- Complete the structured lists: `environments`, `nodes` for the deployment figure, flow attributes, `decisions` with their choice.
- In requirement sections, write the existing fact as `code`, then the `todo` for the requirement.
- Leave risks empty: they are chosen with the user in step 6.

### 5. Render the draft

```bash
node scripts/render.mjs <repo> --check     # validate only
node scripts/render.mjs <repo>             # validate, then write the draft
```

Every `ERROR` blocks writing and names its fix, always in `dat.json`: correct a path or a line after opening the file, add a missing source, move a rationale to the right origin. Never delete a statement or loosen an origin to pass. Do not continue while the exit code is not 0.

Open `docs/dat/dat.html` and tell the user where it is before asking anything: answers are better with the draft in view.

### 6. Ask, chapter by chapter

At most four rounds, grouped as in the chapters reference. After each round:

1. Record each answer as `declared`, with the person's name and the date, replacing the `todo` it answers.
2. Compare each answer with the repository (rule 5).
3. When an answer asks you to look somewhere (a cloud account, a cluster, a pipeline), follow "Reading the platform" in the chapters reference, record the facts as `observed`, and say what you could not read.
4. Render and give the count of open points left.

For risks: propose candidates drawn from the facts, let the user pick, and ask for the ratings. Unrated fields stay empty.

Stop when the user says so.

### 7. Render, then the committee version

```bash
node scripts/render.mjs <repo>
node scripts/render.mjs <repo> --committee
```

The draft shows the origin of each statement beside it; the committee version hides the marks and keeps annex A, the list of sources. With open points left, `--committee` still writes the document and prints a warning with the count per chapter: pass it on to the user in the first line of the report.

Check in a browser when a tool is available: cover and approval table, contents, the four figures without overlap, the flow matrix inside the page, print preview.

### 8. Report

Reply with, in this order: the open-points warning when any remain; the counts line printed by the renderer (statements by origin); what was read on a platform and what was refused; disagreements found between declarations and the repository and how each was settled; the paths `docs/dat/dat.html` and `docs/dat/open-points.md`; and one line: "Answer the open points, then run `archi-dat` again; print `dat.html` to PDF for the committee."

---

## Updating

1. Run `node scripts/render.mjs <repo> --check`. When the repository moved since `meta.commit`, the warning lists the cited files that changed.
2. Read those files again and correct the statements that cite them. Keep every `declared` statement unless the user changes it.
3. Run `inventory.mjs` and add what is new: an environment, a flow, a container.
4. Ask the open points again, then the questions raised by the changes.
5. Set `meta.commit` to the current commit, raise `meta.version`, and add a `history` entry that says what changed.

---

## Bundled resources

- `scripts/inventory.mjs`, `scripts/render.mjs`: run them, do not read them unless a run fails.
- `assets/plan.json`: the default plan with its section keys. `assets/template.html`, `assets/dat.css`: page shell and print layout inlined by the renderer. Never copy them into the target repository.
- [references/model.md](references/model.md): fields of `dat.json`, origins, blocks, organisation template, renderer checks, example.
- [references/chapters.md](references/chapters.md): for each chapter, what to read and what to ask; reading a platform; checking a declaration.

---

## Anti-patterns

- A requirement deduced from the existing ("one replica, so no availability target").
- A rationale invented because it is the usual reason for that choice.
- Recording a user's answer as `code`, or a fact from a file as `declared`.
- Silently keeping a declaration that the repository contradicts.
- Rating risks, or adding risks the user did not pick.
- Filling a `todo` to make the document look finished.
- Removing a statement, or changing its origin, to pass validation.
- Writing commands, or reading secret values, on a cloud account or a cluster.
- Editing a generated file, or the bundled scripts.
- Sending the committee version without stating the open points left.
