# Automated tests

Run `npm run check` from the repository root for static checks and all suites, or `npm test` for these Node tests. Node 22 or newer is required. These suites use fixtures and simulated services; use the [verification matrix](../docs/ENGINEERING.md#verification) for browser, Apps Script, database, and release checks.

| Directory | Coverage |
| --- | --- |
| [library](library/) | Attendance, floor migration, workbook generation and revenue exports. |
| [registry](registry/) | Registry admin authentication and library revenue aggregation. |
| [website](website/) | Public registry and directory behavior, and generated page output. |

Put new tests in the matching domain with a `.test.cjs` suffix. If a new domain directory is added, include its glob in the `test` script in [package.json](../package.json). The [library test case index](../docs/library/tests/README.md) also lists manual and integration scenarios and their coverage gaps. Use fictional records.
