# Working on StorePro

For software changes, follow the required lifecycle in [dev-flow](.agents/skills/dev-flow/SKILL.md), scaling each stage to the change and deployment authorization.

1. Find the affected page or module in the [page map](docs/PAGES.md) or [asset map](assets/README.md). Use the [documentation index](docs/README.md) to open the matching feature guide.
2. Search for the relevant handler and tests by name. Read the matching sections first. Open older discussions or plans when you need the reason behind a decision.
3. Follow the [engineering guide](docs/ENGINEERING.md) for module boundaries, data contracts, tests, and release evidence. Keep public paths, `?store=` routing, and existing tenant data compatible unless the change explicitly migrates them.
4. From the repository root, run `npm ci` after checkout or a lockfile change, then `npm run check`. Use the [test matrix](docs/ENGINEERING.md#verification) for changes that need browser, Apps Script, or database checks.

After each project discussion, add or update a short dated entry in the [discussion log](docs/DISCUSSIONS.md). Capture the request, decision, outcome, and open questions. Put durable behavior and verification in the closest feature guide and link to it with a relative path. Record whether the change was proposed, implemented locally, or verified in a named environment.

Use fictional records in tests and examples. Keep member records, credentials, and private exports out of shared notes and logs.

For StorePro work in every project chat, read and apply the relevant parts of [StorePro standards](.agents/skills/storepro-standards/SKILL.md), alongside dev-flow. Apply the standards to the task at hand and preserve explicit user instructions.
