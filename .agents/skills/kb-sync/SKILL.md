---
name: kb-sync
description: Maintain or bootstrap StorePro feature knowledge from source and verification evidence, using the existing documentation index and guides.
---

# Maintain application knowledge

Start at `docs/README.md` and the relevant feature guide. Check source and tests before updating current behavior; mark unverified claims and distinguish proposed, locally implemented, and environment-verified states. Record useful purpose, entry points, data and dependencies, non-obvious constraints, test locations and decisions as appropriate. Update the index only when navigation changes and use the discussion log for the project's decision history.

For an undocumented feature, inspect its entry points and related tests, then add a concise section to the existing guide or a linked guide when the domain warrants one. Work incrementally and leave unknowns explicit. Do not create a parallel `docs/kb` or copy secrets or customer records into documentation.

When maintaining specifications, use one separate, descriptively named file per feature in its domain folder. Update an existing spec when present, link it from the index and relevant overview, and cross-link shared contracts. Keep general feature guides as navigation or context rather than combining separate feature specifications into one file.
