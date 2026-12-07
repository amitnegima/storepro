---
name: dev-flow
description: Run StorePro development work from requirements through design, implementation, verification, and authorized release, keeping specifications and evidence current.
---

# Development flow

Follow `AGENTS.md` and `docs/ENGINEERING.md`. For every development change, consider each stage below in order; scale the work to its risk and scope, and explain a skipped or blocked stage when material. The user's standing StorePro preference is to deploy completed changed artifacts to production after required checks pass, unless the user says otherwise. Review all changed artifacts, dependencies and release targets, avoid publishing private data, and report any target blocked by missing credentials or verification. Follow higher-priority authorization and safety requirements.

1. **Requirements and discovery:** Identify the user outcome, acceptance criteria and constraints. Find the relevant specification and test cases via `docs/README.md` and `docs/PAGES.md`, then inspect affected source, callers and tests. Resolve consequential ambiguity before dependent work; proceed on independent work meanwhile.
2. **Design:** For nontrivial changes, outline the approach, affected interfaces and data, failure and recovery paths, compatibility, security implications, verification and rollout/rollback as relevant. Keep the plan proportional. Identify separate site, registry and tenant-script releases when affected.
3. **Implement:** Make focused changes in existing boundaries, preserve tenant routes and data contracts, and use a compatible change or explicit migration where needed. Preserve unrelated working-tree changes.
4. **Test:** Translate acceptance criteria and material failure modes into relevant cases. Update the affected organized test-case suite when behavior changes; add automated regression coverage when it meaningfully tests an otherwise uncovered rule or failure. Run focused checks as useful, then `npm run check` and the applicable browser, Apps Script or database checks in `docs/ENGINEERING.md`. Use fictional records; report results, environments and gaps.
5. **Document:** Maintain a separate specification per feature when a spec is requested or an existing spec is affected. Update behavior, contracts, evidence and test links in the authoritative location; link shared facts rather than duplicating them. Update the index and discussion log as required. Distinguish proposed, local, and verified deployed behavior.
6. **Prepare release:** When deployment is in scope, identify exact artifacts and versions, dependencies, required checks, migration and rollback steps, and unresolved risks. Complete available preparation and verification before asking for any required authorization. Do not release when required checks fail or a critical prerequisite is unknown; report the blocker.
7. **Deploy and verify:** Only when authorized and prerequisites are met, deploy the intended targets, verify their versions and relevant end-to-end behavior in the named environment, and record results and rollback target. If verification fails, follow the authorized rollback procedure or report the failure and next action; never claim success without evidence.

For local-only work, finish with the implemented and tested state plus any relevant release gaps. For long or interrupted work, capture a concise handoff without overwriting another task's notes. Use targeted searches and read only relevant material while preserving required checks.

The focused skills `plan-feature`, `implement-change`, `write-tests`, `update-docs`, and `kb-sync` can be invoked independently for their respective tasks. Do not require all of them for every change.
