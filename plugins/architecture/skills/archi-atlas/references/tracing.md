# Tracing calls

## Contents

- What the tracer follows
- What it does not follow
- Other languages
- From a call tree to steps
- From guards to exceptions

## What the tracer follows

`scripts/trace.mjs` loads the repository's `tsconfig.json` with the TypeScript compiler found in its `node_modules` and resolves, from an entry function: direct calls, method calls, `new`, JSX components, through imports, re-exports, and path aliases. It prints each function once with `path:line`, marks repeats `[shown above]`, and lists the external packages each function reaches after `->`. Exit code 2 means no `typescript` package was found.

```bash
node scripts/trace.mjs <repo> --entry src/app/api/orders/route.ts --list
node scripts/trace.mjs <repo> --entry src/app/api/orders/route.ts#POST --depth 3 --guards
node scripts/trace.mjs <repo> --entry src/lib/orders.ts#createOrder --depth 2
```

Keep `--depth` at 2 or 3 and trace again from the function where the work continues; a deep tree from a route is mostly helpers. Output stops at 400 functions.

With `--guards`, each function is followed by lines starting with `!`: `guard` (an `if` whose branch returns or throws), `throw`, and `catch`, each with its `path:line`. At most 12 per function.

## What it does not follow

| Case | What to do |
| --- | --- |
| callbacks passed as arguments (`run({ resolve, guard })`) | read the caller, trace each callback by name |
| functions stored in objects and called later (tool registries, handler maps) | grep the registry, trace each handler |
| work detached from the request (job queues, workers, timers, events) | find the consumer by grepping the job or event name, trace it as a second entry |
| HTTP calls between front and back | match the URL to its route file, trace the route |
| dynamic dispatch through an interface | grep the implementations, trace the one wired at startup |

Each of these is a seam where a process continues; a process that stops at one of them is incomplete.

## Other languages

No tracer is bundled. In order of preference:

1. A language server already available in the environment: use call hierarchy (outgoing calls) from the entry function.
2. An extractor already installed: `go list -json` plus `gopls`, `pyright --outputjson`, `cargo metadata`. Never install one.
3. Read the entry function, then each function it calls, and record `path`, `line`, and `symbol` as you go. Slower, and sufficient for a process of 16 steps.

State in the report which processes were traced by the script and which were read by hand.

## From a call tree to steps

- Drop plumbing: getters, formatters, logging, telemetry, cache revalidation.
- Keep a function when it decides, transforms, stores, waits, or calls outside the system.
- Several functions doing one thing for the reader ("the story is parsed") are one step; cite the one that owns it.
- A step happens in the component that owns the cited file. To show the work moving, cite the function of the element that hands it over and set `to` to the element that receives it.
- A `for` or `while` around a kept function is a `loop` step whose `to` is the element where the iteration starts.
- Order comes from the function body, not from the order of lines in the tree.
- A process whose steps all stay in one component is a call tree, not a process: move up one level, or check that the components are not too coarse.

## From guards to exceptions

The `!` lines are candidates, not a verdict. Open each one before keeping it.

| Found | Keep as |
| --- | --- |
| a guard that refuses with an error status, a `throw`, a `catch`, a timeout, a failed job state | `error` |
| a branch for an unusual but valid case: already done, duplicate, empty input, nothing to change, a failure tolerated on purpose | `edge` |
| argument type checks, null checks that cannot fail in practice, rethrows | drop |

One entry per case, attached to the step where it is handled, citing the line of the check and not the first line of the function. When the failure sends the work to another element (a quarantine, a manual queue, a review status), set `to`. The tracer lists guards only for the functions it prints: read the route handler above the entry function as well.
