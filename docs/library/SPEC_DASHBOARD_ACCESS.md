# Library dashboard access

**Scope:** Local standard dashboard implementation; see [specification overview](EXISTING_FEATURE_SPEC.md) for evidence and production status.

Staff open [dash.html](../../pages/library/dash.html) using the library slug. The [dashboard logic](../../assets/library/dashboard.js) resolves the [master registry](SPEC_MASTER_REGISTRY.md) row and signs staff in with a PIN verified by the tenant script. The browser stores the returned token in session storage, restores saved sessions subject to verification, and signs out after 60 minutes of inactivity. [Sign-in details](CONTEXT.md#dashboard-sign-in-november-29-2026)

The PIN screen is a user interface gate; it does not by itself make direct browser reads from Sheets private. The [tenant script reference](SPEC_TENANT_SCRIPT.md) describes token and transport limitations. Verify spreadsheet permissions and tenant isolation independently.

The local dashboard caches the last successfully loaded PIN-screen display details in browser local storage, scoped by slug. On a repeat visit it displays those details immediately, then refreshes them from the registry and Config sheet. The cache contains display fields only and does not authenticate the user; unavailable or invalid storage is ignored. This behavior is implemented locally; browser and deployed-tenant verification remain outstanding.
