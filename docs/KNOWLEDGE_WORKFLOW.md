# Coding and knowledge workflow

StorePro's existing documentation is the application knowledge base. Use the `coding-knowledge` skill for an implementation or debugging task, for example: `$coding-knowledge fix the library attendance date filter and verify it`.

The repository's [skill pack](../.agents/skills/) includes `dev-flow`, the required lifecycle for software changes, plus `plan-feature`, `implement-change`, `write-tests`, `update-docs`, and `kb-sync` for focused work. Consider every lifecycle stage, scaling its depth to the task; deployment occurs only when authorized. The repository copy of `coding-knowledge` records the shared version; a local skill of the same name may also exist.

## Daily loop

1. Read [contributor instructions](../AGENTS.md), then use the [documentation index](README.md) and [page map](PAGES.md) to find the affected feature. Search for the relevant code and tests; treat code and observed behavior as evidence when documentation disagrees.
2. Clarify the behavior and affected contracts, implement a focused change, and preserve existing tenant compatibility.
3. Run `npm run check` for code changes and select additional checks from the [verification matrix](ENGINEERING.md#verification). Record which environment was tested and what remains unverified.
4. Update the closest feature context only when durable behavior or knowledge changed. Add a concise dated entry to the [discussion log](DISCUSSIONS.md) as required by contributor instructions. Link decisions to the feature guide rather than duplicating the feature details.
5. Report the change, evidence, and remaining work. A local check is not a production verification.

For a release, also prepare exact targets and versions, checks, dependencies, migration and rollback; deploy only when authorized and verify the resulting deployment in its environment. Record failures and blockers instead of treating an attempted deployment as a successful one. The complete lifecycle is in [dev-flow](../.agents/skills/dev-flow/SKILL.md).

## Keep it scalable

- Keep the index as a short map, not a copy of each guide. Add a feature guide when a domain has enough distinct behavior to maintain separately; link it from the index.
- Give each feature specification its own descriptively named file in the relevant domain folder. Link it from the documentation index and domain overview, update an existing specification instead of duplicating it, and cross-link shared contracts. General guides may summarize and link to specifications. Create specifications when requested or needed, not automatically for unrelated changes.
- Keep current behavior and contracts in feature guides; keep decisions and their dates in the discussion log; keep historical or superseded plans labeled and linked. Source code and tests remain the evidence for implementation.
- Record only information that will help future work: entry points, interfaces, non-obvious rules, important decisions, evidence and open questions. Use fictional examples and exclude credentials, private member records, and exports.
- For a feature overview, capture its purpose, entry points and key files, dependencies and data, non-obvious constraints, and tests when useful. Add a decision's context and consequences when they would help someone understand the choice later. Verify claims against the code or named environment and mark unknowns.
- Review a guide when working in its area. Correct stale facts and links, mark unverified claims, and split an oversized guide by domain when navigation becomes difficult. Avoid a second database or automated indexing until the existing structure becomes hard to search.
- Save context by reading the index and matching sections first, using targeted searches and small excerpts. Run the required checks even when a shorter context would be cheaper. Token savings depend on the task and are not guaranteed.
- For a complex task, keep a brief plan with acceptance criteria, affected areas, verification, and risks. If work needs a handoff, capture the goal, completed and next steps, changed files, checks, and open questions in the project's existing convention or in the conversation. Avoid a single shared current-plan file that concurrent tasks could overwrite.
- Add a separate specialized skill only when a recurring workflow needs substantial distinct guidance; periodically remove or revise rules based on real use.
