# How to map and flag features

Inventory what a codebase does, then gate or retire a feature from that inventory. Works for web frontends, APIs, mobile apps, CLIs, jobs, and firmware.

## Map the features

1. Ask your agent to use `feature-map`.
2. It detects the stack, lists the entrypoint kinds it will look for (`http-route`, `screen`, `command`, `job`, `event`, `task`, ...), harvests them, traces modules per layer, clusters into capabilities, and detects existing flags.
3. Answer the single question round, if any; it covers only items tagged `AMBIGUOUS`.
4. Read `docs/feature-map.md`. Each feature lists its entrypoint (`file:line`), modules per layer, tests, flag, and a confidence tag. Add your own notes between `<!-- manual -->` and `<!-- /manual -->`; they survive updates.
5. Run `feature-map` again after structural changes. It updates changed feature blocks only and reports added / removed / changed counts.

## Get structure and logic in one atlas

1. Ask your agent to use `archi-atlas`.
2. It scans the imports, writes the C4 model and the processes in `docs/atlas/atlas.json`, and renders `docs/atlas/`.
3. Open `docs/atlas/atlas.html`: move through the C4 levels, light a process on a level, switch to real imports, replay a process step by step with its errors and edge cases, and open Structure for metrics and drift.
4. The Markdown pages under `docs/atlas/` show the same content on a Git host.
5. Edit `docs/atlas/atlas.json` and run `archi-atlas` again after structural changes.

## Prepare a DAT for an architecture committee

1. Ask your agent to use `archi-dat`.
2. Answer the first round: language of the document, state described (existing, target, or both), and whether to generate the atlas first.
3. It drafts every chapter the repository can prove and opens `docs/dat/dat.html`. Each statement shows where it comes from.
4. Answer the questions, chapter by chapter. "I do not know" leaves the item marked to be completed and listed in `docs/dat/open-points.md`.
5. Ask for the committee version, then print `docs/dat/dat.html` to PDF from the browser.
6. After changes to the code, run `archi-dat` again: it lists the cited files that changed and keeps your answers.

## Gate a feature behind a flag

1. Ask your agent to use `feature-flag` and name the feature as it appears in the map.
2. It detects the flag provider in use, or offers a recommended default when none exists (OpenFeature with a local provider, a typed config module, or Kconfig for firmware).
3. Confirm the gate boundary (entrypoint by default) and the flag contract (key, default equal to current behavior, owner, lifetime, review date).
4. The plan is saved per `Plan Storage` in `.cor/config.md`, or to `docs/feature-map.plan.md` without COR setup. Run `cor-code` to implement, then `feature-map` to refresh the map.

## Remove a flag or a feature

1. Ask your agent to use `feature-unflag` and name the flag or feature.
2. Pick a mode: `keep-on` (hardcode the shipped path), `keep-off` (disable permanently), or `delete` (remove the feature). Flags with no read sites skip this step.
3. Review the complete reference list and the deletion set. Items found by grep but absent from the map are tagged `INFERRED` and need your confirmation.
4. Confirm the deletion list; the plan is saved. Run `cor-code` to implement. A final `[UAT]` task archives the flag in the provider dashboard.

Persisted data (tables, columns, queues) is never deleted by these plans; the plan adds a deprecation note instead.

## View in Copilot

With the artifact canvas enabled (see [How to view artifacts in Copilot](view-artifacts-in-copilot.md)), `docs/feature-map.md` and the `docs/architecture/` pages appear under Maps with rendered Mermaid diagrams; the feature map also shows its confidence split and flags.
