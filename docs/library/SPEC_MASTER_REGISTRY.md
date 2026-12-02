# Master registry for library tenants

**Scope:** Local master registry script and library integration; see [specification overview](EXISTING_FEATURE_SPEC.md) for evidence and production status.

The master spreadsheet's `Stores` tab maps each slug to the tenant `SheetID` and `ScriptURL` and stores business listing, subscription and routing metadata. The local registry schema includes `Slug`, `SheetID`, `ShopName`, `ShopType`, `Active`, `Public`, `URL`, `DashBoardURL`, `ScriptURL` and `Template`. Library rows should be reviewed together for `ShopType=LibraryV2`, matching tenant sheet and script, and consistent URLs and template. Slugs and links are compatibility-sensitive. [Registry notes](../platform/CONTEXT.md#library-revenue-in-admin) · [Registry script](../../scripts/registry-apps-script.js)

The local registry API exposes public `verifyAdmin`, `checkSlug`, `createStore` and `requestStoreOnboarding`; registry mutations and `adminLibraryRevenue` are routed through an admin-token check. The revenue aggregation is recorded as local and requires deployment and authenticated verification. This registry script is a separate deployment from each [tenant script](SPEC_TENANT_SCRIPT.md). [Deployment notes](../../scripts/README.md#return-the-master-registry-to-service)
