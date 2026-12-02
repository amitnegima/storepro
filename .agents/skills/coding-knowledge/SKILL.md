---
name: coding-knowledge
description: Carry out software changes with focused discovery, appropriate verification, and maintenance of the application's existing knowledge base. Use for day-to-day implementation or debugging when project knowledge should be retained.
---

# Coding and knowledge workflow

Follow the user's scope and repository instructions. Adapt the depth of each step to the change; a small fix does not need a large plan, new architecture, or extra documentation.

1. **Orient.** Check repository instructions and working-tree state. Find the existing documentation index, relevant feature guide, entry points, and nearby tests. Search by feature, handler, contract, or error and read only relevant sections. Inspect current code before relying on documentation; identify uncertain or stale claims.
2. **Decide and implement.** Trace affected callers and interfaces; choose the smallest coherent change that fits existing boundaries. Preserve compatibility and user changes. For a complex change, briefly identify acceptance criteria, affected areas, verification, and material risks before editing; revise the plan if evidence changes.
3. **Verify.** Follow repository-required checks, then select risk-based tests for changed behavior and integration boundaries. Add a regression test when it covers a meaningful untested rule or failure. Record commands, results, environment, and checks not performed; never imply a live service was tested when it was not.
4. **Retain useful knowledge.** Update the existing feature guide for durable behavior, contracts, constraints, source and test links, and verified state when these change. For a feature overview, include its purpose, entry points, dependencies and data, non-obvious constraints, and relevant tests where useful. Record decisions or discussion history where the repository asks, including context and consequences when they matter. Link to the authoritative location instead of copying facts. Mark proposals, local implementation, and environment verification distinctly; leave unknowns explicit. Never put secrets, private records, or production data in shared notes.
5. **Report.** Summarize the outcome, relevant verification, remaining gaps, and useful file links. Do not claim completion beyond the evidence.

For StorePro software changes, follow the required lifecycle in `.agents/skills/dev-flow/SKILL.md`; start with `AGENTS.md`, `docs/README.md`, `docs/PAGES.md`, and the applicable part of `docs/ENGINEERING.md`. For other applications, use their existing conventions; introduce an index or new knowledge structure only when useful and within the task scope.

When creating or updating feature specifications, keep each feature's specification in its own descriptive file under the relevant domain's documentation directory. Link it from the documentation index and related overview; update an existing feature-specific specification rather than creating a duplicate. Cross-link shared contracts and record evidence and verification status. An overview may link to multiple specifications without replacing them. Do not create specifications for unrelated changes unless requested or needed.

## Keep context efficient

Use targeted file lists and searches, bounded excerpts, and focused checks before broader ones. Batch independent reads. Do not repeatedly ingest full histories, generated files, or large logs; expand discovery when evidence is insufficient. Prefer short maintained summaries with links to source over duplicated narratives. Efficiency must not skip required checks or hide uncertainty.

For long or interrupted work, use an existing project handoff convention if available and appropriate: capture the goal, completed work, next steps, changed files, verification, and open questions. Avoid a shared fixed-name handoff file that could overwrite another task. Do not create a handoff for routine completed work.
