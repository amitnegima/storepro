# Supabase and Postgres

This directory contains the database foundation for the planned cloud edition. The [schema guide](../docs/database/STOREPRO_SCHEMA_V2.md) describes the tables and maps the existing Sheets records to the database. The [development guide](../docs/database/DEVELOPMENT_GUIDE.md) covers setup and testing.

| Location | Purpose |
| --- | --- |
| [migrations/](migrations/) | Ordered schema, grants, row-level security, and functions |
| [seed.sql](seed.sql) | Local development seed |
| [samples/](samples/) | Example library data for local walkthroughs |
| [local/](local/) | Local PostgreSQL tooling and Supabase auth stubs |
| [tests/schema.test.mjs](tests/schema.test.mjs) | Schema and behavior checks |

Cloud onboarding still needs owner authentication, tenant provisioning, application integration, and verified import from Sheets. Keep the [rollout plan](../docs/library/LIBRARY_ONBOARDING.md#cloud-edition-rollout) current as those pieces are implemented. The [early schema draft](../docs/archive/supabase-schema.sql) is historical. Use the ordered migrations for new database work.
