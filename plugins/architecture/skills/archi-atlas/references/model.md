# atlas.json and structure.json

Two files under `docs/atlas/`. `atlas.json` is written by the agent. `structure.json` is written by `scripts/scan.mjs` and never edited.

## Contents

- Shape of atlas.json
- C4 elements
- Relations
- Ownership: how the three parts are linked
- Processes
- Exceptions
- structure.json
- What the renderer computes
- Renderer checks
- Example

## Shape of atlas.json

```json
{
  "version": 1,
  "system": { },
  "people": [ ],
  "externals": [ ],
  "containers": [ { "components": [ ] } ],
  "relations": [ ],
  "processes": [ { "steps": [ ], "exceptions": [ ] } ]
}
```

`people`, `externals`, and `processes` may be omitted. `containers` needs at least one entry.

## C4 elements

| Element | Field | Required | Value |
| --- | --- | --- | --- |
| all | `id` | yes | unique across the whole model, processes included |
| all | `name` | yes | display name |
| all | `description` | yes | one sentence, under 140 characters |
| external | `kind` | no | `system` (default), `database`, `storage`, `queue` |
| external | `evidence` | yes | `path` or `path:line` proving the system is used |
| external | `packages` | no | package names whose imports mean "this system is used", for example `["stripe"]` or `["@aws-sdk"]` |
| container | `technology` | yes | for example `Node.js, Express` or `PostgreSQL 16` |
| container | `kind` | no | `application` (default), `database`, `storage`, `queue` |
| container | `path` | one of the two | directory or file holding its code |
| container | `evidence` | one of the two | `path` or `path:line` declaring it, for containers without code |
| container | `packages` | no | for a container without code (a database, a bucket): package names whose imports mean "this store is used", for example `["pg"]` |
| container | `components` | no | list of components; needs `path` |
| component | `technology` | no | for example `Express router` |
| component | `code` | yes | list of `{ "path", "line"?, "symbol"? }`, at least one |

Ids: lowercase letters, digits, single hyphens, starting with a letter. Container and process ids become page names, so keep them stable between runs. Prefix component ids with their container id.

Paths are relative to the repository root, with forward slashes, never starting with `..`. `evidence` must be a file. `code[].path` is a file, a directory, or a name prefix ending in `*` (`src/lib/ai-run*`: every file of `src/lib` whose name starts with `ai-run`), for flat folders that hold several components; `line` and `symbol` need a file. With `line`, the symbol must appear within two lines of it; without, anywhere in the file.

## Relations

| Field | Required | Value |
| --- | --- | --- |
| `from`, `to` | yes | ids |
| `description` | yes | short verb phrase from the source's point of view |
| `technology` | no | protocol or mechanism |
| `evidence` | yes, unless a person is involved | `path` or `path:line` |

Write each relation once, at the lowest level you can prove. Every diagram is built from that single list:

| Diagram | A component becomes | A container becomes |
| --- | --- | --- |
| System context | the system | the system |
| Containers | its container | itself |
| Components of X | itself when inside X, otherwise its container | itself |

Relations that collapse onto the same pair are merged; relations that end up inside one box disappear. A relation written directly at a level replaces the lifted ones for that pair.

Not allowed: a relation between an element and its own parent, between the system and its own components, or from an element to itself.

## Ownership: how the three parts are linked

Nothing links the parts by name. The link is the file path:

- A component **owns** every file under its `code` paths. When two components' paths nest, the longest path wins. Two components cannot claim the same path.
- A container without components owns every file under its `path`.
- Each scanned file, each process step, and each exception is attached to the element that owns its file.

So `code` paths decide the metrics of a component, where a step happens, and which imports count as crossing between components. A component whose `code` is one file owns one file: point `code` at the directory when the component is the directory.

## Processes

| Field | Required | Value |
| --- | --- | --- |
| `id`, `name` | yes | id as above; name in the product's vocabulary |
| `trigger` | yes | one sentence: what starts it |
| `steps` | yes | 2 to 16, in the real order |
| `exceptions` | no | up to 12 |

At most 16 processes.

| Step field | Required | Value |
| --- | --- | --- |
| `say` | yes | one sentence, 220 characters or fewer, no function names |
| `code` | yes, unless `at` is a person | `{ "path", "line", "symbol" }`, all three |
| `at` | only without `code` | the person who acts. With `code`, `at` is computed from the file; if given, it must match |
| `to` | no | element the work is handed to. Omitted: the work stays where it is |
| `kind` | no | `loop`: the step goes back to an element already visited |

A step from `at` to another element needs a relation between the two, in either direction, at component or container level. A step starting or ending at a person needs none.

## Exceptions

| Field | Required | Value |
| --- | --- | --- |
| `step` | yes | number of the step where the case is handled, starting at 1 |
| `kind` | yes | `error` (refusal, exception, timeout, failed state) or `edge` (unusual but valid case, tolerated failure) |
| `say` | yes | one sentence: what happens and what is left afterwards |
| `code` | yes | `{ "path", "line", "symbol" }` of the check, `catch`, or `throw` itself; a different line from its step |
| `to` | no | element the work is sent to instead |

## structure.json

Written by `node scripts/scan.mjs <repo>`. Fields, for reading only:

| Field | Content |
| --- | --- |
| `meta` | name, commit, file counts per language, `noGraph` (languages counted without imports), `unresolved` |
| `files` | `[path, lines]`, sorted |
| `imports` | `[from, to]` as indexes into `files` |
| `externals` | `{ name, kind, uses }`: packages imported, `kind` when the package reaches outside (`database`, `queue`, `cloud`, `auth`, `service`, `http`), `uses` as file indexes |
| `entrypoints` | `{ kind, name, file, line }`: `http-route`, `screen`, `server-action`, `command`, `job` |
| `cycles` | groups of file indexes that import each other |

Import extraction covers JavaScript, TypeScript, Python, and Go. Other languages are counted in `files` without imports; the scan says so. Tests, generated files, and config files are left out.

## What the renderer computes

From the two files, with no extra input:

| Result | From |
| --- | --- |
| files, lines, imported by, imports, entrypoints per component | scanned files attached to their owner |
| import cycles between components | imports lifted to components |
| imports without a declared relation | an import crosses two components and no relation goes that way, at component or container level |
| declared relations without an import | two components of one container, a relation, and no import either way |
| files outside every component | files inside a container that has components, owned by none |
| packages mapped to no external system or data store | scanned packages with a `kind`, absent from every `packages` list |
| components reached from an entrypoint | imports followed 3 levels from the entrypoint file |

These appear in `structure.md` and in the Structure view. The first four are also printed as `WARN`.

## Renderer checks

`render.mjs` exits with code 1 and writes nothing on any `ERROR`:

- a required field is missing, an id is invalid, duplicated, or unknown;
- a path does not exist, a line is beyond the end of the file, a symbol is not near its line;
- a container has neither `path` nor `evidence`; a component has no `code`; two components claim one path;
- a relation has no evidence between software elements, or links an element to itself or to its parent;
- a step cites a file owned by no component; a step's `at` contradicts its file; a step goes between two elements that no relation links; a loop goes to an element not yet visited;
- a process has fewer than 2 or more than 16 steps, more than 12 exceptions; more than 16 processes;
- an exception names a missing step, has no sentence, or cites the same line as its step.

`WARN` lines do not block: an element without relation, a process without any exception, a process that never leaves one element, the four drift results above, a `structure.json` scanned at another commit, more than 20 containers or 15 components per container.

## Example

```json
{
  "version": 1,
  "system": { "id": "shop", "name": "Acme Shop", "description": "Online store where customers browse products and pay for orders." },
  "people": [ { "id": "customer", "name": "Customer", "description": "Buys products." } ],
  "externals": [
    { "id": "stripe", "name": "Stripe", "description": "Card payments.", "evidence": "apps/api/package.json:14", "packages": ["stripe"] }
  ],
  "containers": [
    {
      "id": "api", "name": "API", "technology": "Node.js, Express",
      "description": "REST API for orders and accounts.", "path": "apps/api",
      "components": [
        { "id": "api-orders", "name": "Orders", "technology": "Express router", "description": "Order endpoints and checkout.",
          "code": [ { "path": "apps/api/src/orders" } ] },
        { "id": "api-billing", "name": "Billing", "description": "Charges cards.",
          "code": [ { "path": "apps/api/src/billing/charge.ts", "line": 9, "symbol": "chargeCard" } ] },
        { "id": "api-repo", "name": "Order repository", "description": "SQL access to orders.",
          "code": [ { "path": "apps/api/src/db" } ] }
      ]
    },
    { "id": "db", "name": "Database", "kind": "database", "technology": "PostgreSQL 16",
      "description": "Orders, customers, products.", "evidence": "infra/docker-compose.yml:8" }
  ],
  "relations": [
    { "from": "customer", "to": "api-orders", "description": "Places orders" },
    { "from": "api-orders", "to": "api-billing", "description": "Asks for payment", "evidence": "apps/api/src/orders/checkout.ts:3" },
    { "from": "api-billing", "to": "stripe", "description": "Charges cards", "technology": "HTTPS", "evidence": "apps/api/src/billing/charge.ts:1" },
    { "from": "api-orders", "to": "api-repo", "description": "Stores orders", "evidence": "apps/api/src/orders/checkout.ts:4" },
    { "from": "api-repo", "to": "db", "description": "Reads and writes", "technology": "SQL/TCP", "evidence": "apps/api/src/db/pool.ts:4" }
  ],
  "processes": [
    {
      "id": "checkout", "name": "Checkout", "trigger": "A customer confirms the cart.",
      "steps": [
        { "at": "customer", "to": "api-orders", "say": "The customer confirms the cart." },
        { "to": "api-billing", "say": "The order is priced and sent for payment.",
          "code": { "path": "apps/api/src/orders/checkout.ts", "line": 18, "symbol": "checkout" } },
        { "to": "stripe", "say": "The card is charged for the order total.",
          "code": { "path": "apps/api/src/billing/charge.ts", "line": 9, "symbol": "chargeCard" } },
        { "to": "api-repo", "say": "The paid order is recorded.",
          "code": { "path": "apps/api/src/orders/checkout.ts", "line": 31, "symbol": "saveOrder" } },
        { "to": "db", "say": "The order row is written.",
          "code": { "path": "apps/api/src/db/orders.ts", "line": 12, "symbol": "insertOrder" } }
      ],
      "exceptions": [
        { "step": 2, "kind": "edge", "say": "An empty cart returns at once with nothing to pay.",
          "code": { "path": "apps/api/src/orders/checkout.ts", "line": 20, "symbol": "items" } },
        { "step": 3, "kind": "error", "say": "A refused card stops the checkout and the order stays unpaid.",
          "code": { "path": "apps/api/src/billing/charge.ts", "line": 22, "symbol": "CardRefused" } }
      ]
    }
  ]
}
```
