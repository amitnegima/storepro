# Library complaints

**Scope:** Local pages and tenant script; see [specification overview](EXISTING_FEATURE_SPEC.md) for evidence and production status.

The library has a [complaint form](../../pages/library/complaint.html), and the dashboard displays complaints and supports status updates. The tenant script stores complaint records in the `Complaints` sheet. [Dashboard logic](../../assets/library/dashboard.js) · [Tenant script](../../scripts/library-apps-script.js)

The local `updateComplaintStatus` dispatcher runs before the general token check. Check the deployed script and access controls before assuming this operation is protected. [Access boundaries](SPEC_TENANT_SCRIPT.md)
