---
name: write-tests
description: Add or improve StorePro tests and verify changed behavior or a reported regression.
---

# Test behavior

Find the affected entry point and existing tests. Add focused tests when they cover a meaningful changed rule, regression, or failure mode, using the project's established style and fictional records. For a bug, demonstrate a failing case first when practical. Avoid tests that merely duplicate implementation details.

Run focused checks where useful, then the checks required by `AGENTS.md` and the relevant matrix in `docs/ENGINEERING.md`. Browser, Apps Script and database scenarios may need additional verification. Report commands, results, environment and gaps; do not present simulated checks as live verification.
