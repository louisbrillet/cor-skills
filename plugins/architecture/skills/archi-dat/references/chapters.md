# Chapters: what to read, what to ask

For each chapter of the default plan: where the repository usually answers, and what only a person can answer. Ask in the language of the document.

## Contents

- How to ask
- Cover
- 1 to 12, chapter by chapter
- Reading the platform
- Checking a declaration

## How to ask

- One round per group of chapters, at most four rounds: cover and 1 to 3; 6 to 9; 10 to 12; then what is left.
- One question per missing fact. Offer the likely answers found in the repository as choices, and always "I do not know".
- "I do not know" keeps the `todo`. Never fill it with a plausible value.
- An answer that sends you elsewhere ("look in Azure", "check the pipeline") is a request to look: do it, record what you find with its own origin, and report what you could not read.
- A question about a term ("what does classification mean?") is answered, then asked again in the next round.
- Stop when the user says so. What is left stays in `open-points.md`.

## Cover

| Read | Ask |
| --- | --- |
| git user name for a first author suggestion | document reference; authors; approvers with roles; distribution list |

## 1 Purpose of the document

| Read | Ask |
| --- | --- |
| README, specs index, docs index for purpose and scope; list of existing documents for references | scope limits when the repository holds several systems |

Glossary: only terms of the business domain that the README or specs define. Leave the section out otherwise.

## 2 Context and stakes

| Read | Ask |
| --- | --- |
| README and specs for the need; roles in auth code, specs, or the atlas for actors | business stakes and expected benefits; constraints (hosting, budget, deadlines, organisation standards); assumptions |

## 3 Non-functional requirements

The repository shows what exists, never what is required. Write the existing fact as `code`, then ask the requirement.

| Section | Read | Ask |
| --- | --- | --- |
| Availability | replicas, deployment strategy, probes, autoscaling | target rate, service hours |
| Performance | timeouts, rate limits, caches | response times, concurrent users |
| Volumes | size limits, storage requests, comments that state measured sizes | users, tenants, data growth |
| Continuity | backup jobs, replication | RTO, RPO |
| Security | auth and access-control code | applicable policy, sensitivity level |
| Compliance | regions and endpoints in config; personal data stored (emails, names, identifiers in schemas) | applicable regulation, data location rules, use of an external AI provider |

## 4 Functional architecture

From the atlas when it exists: people, externals, processes. Without it, read the entrypoints and write two to five processes by following the calls. Process sentences are plain, without function names.

## 5 Application architecture

Containers from the atlas, or from deployment files and manifests. Leave build-time tools and scripts out unless they run in production. Stack table: runtime, framework, language, data access, main libraries, each with the manifest line.

Components: only when the committee needs that level; otherwise leave the section out.

## 6 Data architecture

| Section | Read | Ask |
| --- | --- | --- |
| Stores | schemas, migrations, volume mounts, connection settings | nothing when the files are clear |
| Classification | nothing | sensitivity level given by the organisation (public, internal, confidential) |
| Retention | purge jobs, TTL settings; note what is kept without purge | retention periods |
| Backup | export features, backup jobs, snapshot settings | platform backup: frequency, retention, location |

## 7 Technical architecture and deployment

| Section | Read | Ask |
| --- | --- | --- |
| Environments | overlays, tfvars, pipeline branches, hostnames | purpose of each when unclear |
| Infrastructure | workload kinds, replicas, strategy, services, ingress, storage classes; write `nodes` for the deployment figure | hosting provider, region, operator |
| Network | ports, ingress class, network policies in the repository | zones, filtering rules, outbound restrictions |
| Sizing | resource requests and limits, storage sizes, comments that justify them | whether it was validated for the target load |

## 8 Flow matrix

One line per pair of elements that exchange. For each attribute, in this order: deployment files, code, platform, then ask.

| Attribute | Usual evidence |
| --- | --- |
| Protocol, port | service and container ports, connection strings, client construction |
| Encryption | TLS settings on ingress, `https` or `ssh` in endpoints, driver options |
| Authentication | auth middleware, key or token settings, secret references |
| Zone | not in the repository: platform or person |

## 9 Security

| Section | Read | Ask |
| --- | --- | --- |
| Authentication | ingress auth annotations, auth middleware, session code | identity provider behind a proxy |
| Authorization | role checks, allow-lists; state when no roles exist | who maintains access, by which process |
| Secrets | secret references, vault steps in pipelines; never values | rotation policy |
| Encryption | in transit from chapter 8 | at rest: platform or person |
| Audit trail | what the code records (events, actor, commits) | what must be traced, how long |

## 10 Operations

| Section | Read | Ask |
| --- | --- | --- |
| Monitoring | probes, metrics endpoints, tracing libraries | tools, alerts, who is alerted |
| Logging | logging libraries and destinations | collection, retention |
| Backup and restore | restore features and procedures in docs | whether a restore was tested |
| DRP | runbooks | whether a plan covers the application |
| Release | pipeline triggers, branch rules, deployment strategy | validation and approval before production |
| CI/CD | pipeline stages; state when no test or scan stage exists | required quality gates |

## 11 Architecture decisions

List the choices that shape the system: storage engine, deployment model, tenancy, authentication placement, external dependencies. For each:

- `choice` with the file that shows it.
- `rationale` only from an ADR, a document, or a code comment that states the reason (`doc`), or from the user (`declared`). Otherwise `todo` with the question. Never infer a reason, however likely.
- Alternatives and consequences: ask; leave empty when unknown.

## 12 Risks, open points, roadmap

- Propose risk candidates from the facts found (single replica, no backup, no network policy, secrets without rotation, pipeline without tests). The user picks; only picked risks enter the document, with origin `declared`.
- Probability, impact, treatment, owner: ask. A rating is a decision; leave it empty rather than rate it yourself.
- Open points are generated. Roadmap: required when the document describes a target.

## Reading the platform

Only when the user asks or agrees, and only with tools already installed and an account already signed in.

- Read-only commands only: list, show, get, describe. No create, update, delete, apply, scale, restart, exec.
- Never read secret values, tokens, connection strings, or the content of secrets and key vaults.
- Credentials fetched for the analysis go to a temporary file outside the repository, deleted when the reading ends. Never change the user's own configuration files or current context.
- Record each fact as `observed`, with the system and the command in `where`.
- A refusal of access is reported and becomes a `todo`, with the missing permission named.

## Checking a declaration

Before recording an answer, compare it with what the repository shows. When they disagree, say so with the file and line, and let the user choose: correct the answer, or keep both. Typical cases: "no personal data" while a schema stores emails; "data stays in Europe" while an endpoint names another region; "backups are in place" while no backup job exists.
