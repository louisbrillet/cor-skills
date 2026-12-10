# dat.json

One file, `docs/dat/dat.json`, seeded by `scripts/inventory.mjs --seed` and edited by you. `scripts/render.mjs` reads nothing else from the DAT directory.

## Contents

- Shape
- Sources: where a statement comes from
- meta
- Structured lists
- Sections and blocks
- Plan and organisation template
- What the renderer derives
- Renderer checks
- Example

## Shape

```json
{
  "version": 1,
  "meta": { },
  "people": [ ], "externals": [ ], "containers": [ ],
  "environments": [ ], "nodes": [ ], "flows": [ ],
  "processes": [ ], "decisions": [ ], "risks": [ ],
  "sections": { "<section key>": { "blocks": [ ] } },
  "annexes": [ { "title": "", "blocks": [ ] } ],
  "plan": { "chapters": [ ] }
}
```

`plan` is optional; without it the default plan in `assets/plan.json` applies.

## Sources: where a statement comes from

Every element and every block carries a `source`. The renderer refuses a statement without one.

| `origin` | Meaning | Required fields | Checked by the renderer |
| --- | --- | --- | --- |
| `code` | found in the code or configuration of the repository | `evidence`: `path`, `path:line`, or a list of them | the path exists, the line is in the file |
| `doc` | taken from a document of the repository (README, spec, ADR, comment that explains a choice) | `evidence`, same form | same |
| `observed` | read on the running platform (cloud account, cluster) with a read-only command | `where` (system and command or screen), `date` | fields present |
| `ref` | taken from a published external document (vendor documentation, standard) | `url`, `date` it was read | fields present, `http(s)` |
| `declared` | stated by a person | `by`, optional `date` | field present |
| `todo` | not known yet | `question`: what to ask, and to whom when known | field present; becomes an open point |

Rules of use:

- Never upgrade an origin. An answer from the user is `declared`, even when it sounds obvious. A fact you saw in a file is `code`, even when the user also said it.
- When a declaration and the code disagree, keep both as two blocks, each with its own origin, and add a `todo` block asking who settles it.
- `observed` needs the user's permission first, and read-only commands only. Never read secret values.
- A sentence that mixes a fact and a judgement is two blocks.

## meta

| Field | Required | Value |
| --- | --- | --- |
| `title`, `system` | yes | document title, system name |
| `language` | yes | `fr` or `en`; asked to the user, set by `--seed --lang` |
| `state` | yes | `existing`, `target`, or `both`; asked to the user |
| `version`, `status`, `date` | yes | status is `draft`, `review`, or `approved` |
| `commit` | when the repository is a git repository | commit that was analysed; set by the seed |
| `reference` | no | document reference; empty is an open point |
| `authors`, `approvers`, `distribution` | no | lists of `{ "name", "role" }`; empty `authors` or `approvers` is an open point |
| `history` | yes | one `{ "version", "date", "author", "changes" }` per version; the current version must be listed |

## Structured lists

Ids: letters, digits, single hyphens. Each list entry has `source`.

| List | Fields | Feeds |
| --- | --- | --- |
| `people` | `id`, `name`, `description` | 2.2, figures |
| `externals` | `id`, `name`, `description` | 4.1, figures |
| `containers` | `id`, `name`, `technology`, `kind` (`application`, `database`, `storage`, `queue`), `description` | 5.1, figures |
| `environments` | `id`, `name`, `purpose`, `url` | 7.1 |
| `nodes` | `id`, `name`, `kind`, `technology`, `parent` (node id), `hosts` (container ids) | deployment figure in 7.2 |
| `flows` | `id`, `from`, `to`, `description`, `protocol`, `port`, `encryption`, `authentication`, `zone`, `attributes` | 8.1 and the numbered flow figure |
| `processes` | `id`, `name`, `trigger`, `steps` (sentences), `exceptions` (sentences) | 4.2 |
| `decisions` | `id`, `title`, `status`, `choice`, `rationale`, `rationaleSource`, `alternatives`, `consequences` | 11.1 |
| `risks` | `id`, `title`, `description`, `probability`, `impact`, `mitigation`, `owner` | 12.1 |

Flows: `from` and `to` are ids of people, externals, or containers. `source` proves that the flow exists; `attributes` is a source, or a list of sources, for protocol, port, encryption, authentication, and zone. Write `Sans objet` or `Not applicable` when an attribute has no meaning for the flow; an empty attribute is an open point.

Decisions: `source` proves the choice. `rationaleSource` is `doc`, `declared`, or `todo`, never `code`: the code shows what was chosen, not why. With `todo`, leave `rationale` empty.

Any optional field left empty shows as "to be completed" in the document and is listed as an open point.

## Sections and blocks

`sections` maps a section key of the plan to `{ "blocks": [ ] }`. A block is exactly one of:

```json
{ "text": "One paragraph.", "source": { "origin": "code", "evidence": "k8s/base/deployment.yaml:8" } }
{ "list": ["First item.", "Second item."], "source": { "origin": "declared", "by": "A. Martin" } }
{ "table": { "title": "optional", "columns": ["A", "B"], "rows": [["1", "2"]] }, "source": { "origin": "code", "evidence": ["package.json:57"] } }
{ "todo": "The question to ask." }
```

One source per block: split a paragraph when its sentences have different origins. `annexes` hold the same blocks under a free title; use one for measured debt when the user asks for it.

## Plan and organisation template

The default plan has 12 chapters; its section keys are in `assets/plan.json`. Sections marked `auto` are filled from the structured lists; blocks you add come after.

An optional section with no content is left out of the document and the numbering closes up. A required section with no content shows "to be completed".

When the organisation provides its own template, write `plan` in the model:

```json
"plan": { "chapters": [
  { "key": "intro", "title": "Présentation", "sections": [
    { "key": "intro.purpose", "title": "Objet", "required": true },
    { "key": "flows.matrix", "title": "Flux", "required": true, "auto": ["figure:flows", "flows"] }
  ] }
] }
```

Keep the default keys for sections that match a default section, so the structured lists land in the right place. `auto` values: `people`, `externals`, `containers`, `environments`, `flows`, `processes`, `decisions`, `risks`, `open-points`, `figure:context`, `figure:containers`, `figure:deployment`, `figure:flows`.

## What the renderer derives

| Output | Content |
| --- | --- |
| `dat.html` | cover, approval table, history, contents, chapters, annex A (sources and evidence), other annexes; A4 print layout with reference, version, and page numbers in the footer |
| `dat.md` | the same content in Markdown, figures linked from `figures/` |
| `figures/*.svg` | context, containers, deployment (when `nodes` exist), numbered flows (when `flows` exist) |
| `open-points.md` | every open point as a checklist, by chapter |

Draft rendering shows the origin of each statement beside it. `--committee` hides the marks; annex A stays.

## Renderer checks

`render.mjs` exits with code 1 and writes nothing on any `ERROR`:

- `meta.language`, `meta.state`, `meta.status`, title, system, version, or date missing or invalid; no history entry for the current version;
- an id invalid, duplicated, or unknown; a container without technology; a node with an unknown parent or host;
- a source missing, of an origin not allowed there, or without its required fields;
- evidence that does not exist in the repository, or a line beyond the end of the file;
- a decision whose rationale has origin `code`, or is written while its source is `todo`, or is empty while its source is `doc` or `declared`;
- a block with zero or several of `text`, `list`, `table`, `todo`; a table whose rows differ in width;
- a section key that is not in the plan.

`WARN` lines do not block: a required section empty, a container hosted by no node, the repository ahead of `meta.commit` (with the cited files that changed), and, with `--committee`, the count of open points left.

## Example

```json
{
  "version": 1,
  "meta": { "title": "Acme Shop", "system": "Acme Shop", "reference": "DAT-SHOP-001", "version": "0.1", "status": "draft", "date": "2026-01-15",
    "language": "fr", "state": "existing", "commit": "a1b2c3d",
    "authors": [{ "name": "A. Martin", "role": "Architecte" }], "approvers": [], "distribution": [],
    "history": [{ "version": "0.1", "date": "2026-01-15", "author": "A. Martin", "changes": "Création." }] },
  "people": [{ "id": "customer", "name": "Client", "description": "Achète des produits.", "source": { "origin": "doc", "evidence": "README.md:3" } }],
  "externals": [{ "id": "stripe", "name": "Stripe", "description": "Paiement par carte.", "source": { "origin": "code", "evidence": "apps/api/package.json:14" } }],
  "containers": [
    { "id": "api", "name": "API", "kind": "application", "technology": "Node.js, Express", "description": "API des commandes.", "source": { "origin": "code", "evidence": "apps/api" } },
    { "id": "db", "name": "Base de données", "kind": "database", "technology": "PostgreSQL 16", "description": "Commandes et clients.", "source": { "origin": "code", "evidence": "infra/docker-compose.yml:8" } }
  ],
  "environments": [{ "id": "prod", "name": "Production", "purpose": "Service aux clients", "url": "https://shop.example.com", "source": { "origin": "code", "evidence": "k8s/overlays/prod/ingress.yaml:9" } }],
  "nodes": [
    { "id": "cluster", "name": "Cluster Kubernetes", "kind": "Cluster", "source": { "origin": "code", "evidence": "k8s/base/deployment.yaml:2" } },
    { "id": "pod", "name": "Pod api", "kind": "Deployment, 2 répliques", "parent": "cluster", "hosts": ["api"], "source": { "origin": "code", "evidence": "k8s/base/deployment.yaml:8" } }
  ],
  "flows": [
    { "id": "F1", "from": "customer", "to": "api", "description": "Passe commande", "protocol": "HTTPS", "port": "443", "encryption": "TLS", "authentication": "Session", "zone": null,
      "source": { "origin": "code", "evidence": "k8s/base/ingress.yaml:12" }, "attributes": { "origin": "code", "evidence": "k8s/base/ingress.yaml:6" } }
  ],
  "processes": [],
  "decisions": [
    { "id": "D1", "title": "PostgreSQL comme base unique", "status": "en vigueur", "choice": "Une seule base PostgreSQL pour toutes les données.",
      "source": { "origin": "code", "evidence": "infra/docker-compose.yml:8" }, "rationale": null, "rationaleSource": { "origin": "todo", "question": "Pourquoi PostgreSQL, et quelles alternatives ont été écartées ?" } }
  ],
  "risks": [],
  "sections": {
    "intro.purpose": { "blocks": [{ "text": "Ce document décrit l'architecture technique d'Acme Shop.", "source": { "origin": "doc", "evidence": "README.md:1" } }] },
    "nfr.availability": { "blocks": [
      { "text": "L'API tourne en deux répliques.", "source": { "origin": "code", "evidence": "k8s/base/deployment.yaml:8" } },
      { "todo": "Quelle disponibilité est attendue (taux, plages de service) ?" }
    ] }
  },
  "annexes": []
}
```
