# StorePro documentation

Use the feature context for current behavior and the [discussion log](DISCUSSIONS.md) for how decisions evolved. The [repository README](../README.md) maps the source files and local commands. Find entry points in the [HTML page map](PAGES.md) and their supporting files in the [asset map](../assets/README.md).

| Topic | Start here | Supporting details |
| --- | --- | --- |
| Engineering and change tracking | [Engineering guide](ENGINEERING.md) | [Contributor instructions](../AGENTS.md), [local checks](../README.md#local-development) |
| Repository layout | [Repository structure](REPOSITORY_STRUCTURE.md) | [Page map](PAGES.md), [asset map](../assets/README.md), [automated tests](../tests/README.md) |
| Daily coding and knowledge base | [Coding and knowledge workflow](KNOWLEDGE_WORKFLOW.md) | [Engineering guide](ENGINEERING.md), [discussion log](DISCUSSIONS.md) |
| Ride booking | [Ride booking context](rides/CONTEXT.md), [Sheets listing setup](rides/SHEETS_LISTINGS.md) | [Service source](../rides/), [automated tests](../rides/tests/bookmax.test.mjs) |
| Study library | [Library context](library/CONTEXT.md), [feature specifications](library/EXISTING_FEATURE_SPEC.md), [test cases](library/tests/README.md) | [Launch pilot](library/STUDY_LIBRARY_PILOT.md), [assisted activation](library/LIBRARY_ONBOARDING.md), [Sheets onboarding plan](library/GOOGLE_SHEETS_ONBOARDING_PLAN.md), [tenant setup](../templates/library-v2-setup-README.md) |
| Vendor onboarding | [Owner dashboard](platform/VENDOR_ONBOARDING.md) | [Public design](website/CONTEXT.md), [HTML page map](PAGES.md) |
| Public website | [Website context](website/CONTEXT.md) | [Brand guide](website/STOREPRO_BRAND_GUIDE.md), [theme review](website/HOMEPAGE_THEME_REVIEW.md), [typography and motion](website/HOMEPAGE_MOTION_AND_TYPE.md), [template directory proposal](website/HOMEPAGE_TEMPLATE_DIRECTORY.md) |
| Platform and releases | [Production v1 specification](platform/PRODUCTION_SPEC_V1.md) | [Platform context](platform/CONTEXT.md), [architecture proposal](platform/PLATFORM_ARCHITECTURE.md), [business roadmap](platform/BUSINESS_FEEDBACK_AND_ROADMAP.md), [readiness audit](platform/READINESS_AUDIT.md), [competitive analysis](platform/STOREPRO_VS_SHOPIFY.md) |
| Supabase and Postgres | [Database source guide](../supabase/README.md) | [Schema V2](database/STOREPRO_SCHEMA_V2.md), [development guide](database/DEVELOPMENT_GUIDE.md), [ER diagrams](database/ERD_STUDY_POINT.md), [sample data walkthrough](database/SAMPLE_DATA_WALKTHROUGH.md) |
| Historical references | [July project snapshot](archive/STOREPRO-CONTEXT.md), [October app metadata](archive/STOREPRO_APP_METADATA.md) | [Early schema draft](archive/supabase-schema.sql), [historical data flow diagram](database/data-flow.html) |

Add implementation details to the matching feature context. Update dated decisions when a new approach replaces an older one, and keep older notes available as history. Record what was tested and where so the next discussion can resume from the verified state.
