# Google Apps Script

| Source | Deployment and responsibility |
| --- | --- |
| [registry-apps-script.js](registry-apps-script.js) | Master registry for tenant lookup and administrative onboarding actions |
| [store-apps-script.js](store-apps-script.js) | Retail tenant operations for orders, catalog, and store settings |
| [library-apps-script.js](library-apps-script.js) | Library tenant operations for enrollment, memberships, seats, payments, and reminders |
| [tenant-setup-script.js](tenant-setup-script.js) | Tenant setup helpers. Check the script for the expected sheet and operation before use. |
| [deploy/push-all.js](deploy/push-all.js) | Pushes retail source and its manifest to configured clasp projects |

The Vercel site and Apps Script web apps release independently. A retail source push does not update a library deployment. Use the library's setup guide for its deployment, PIN setup, and registry connection. [Library setup guide](../templates/library-v2-setup-README.md) · [Rollout guide](../docs/library/LIBRARY_ONBOARDING.md)

When changing Sheets reads, check both GViz response shapes used by existing tenants. Headers may appear in the column labels or in the first data row. Preserve formatted values when consumers expect display dates or numbers. Check the receiving script before renaming a Config key, and preserve its existing spelling when updating a value. Treat order IDs as opaque strings. Follow the page's existing transport and confirm how it handles failed writes before changing an action. [Verification](../docs/ENGINEERING.md#verification)

The Node.js source checker runs locally and in CI through `npm run check:static`. [Checker source](check-static.mjs)

## Return the Master Registry to service

An earlier check found a tenant-script response at the active `REGISTRY_SCRIPT` URL. On November 29, a read-only probe instead received JSON denial from `verifyAdmin` without a password, and a protected action returned `forbidden`. This confirms the unauthenticated response shape, not the deployed version or a successful admin login. The local library-revenue action still needs a versioned deployment and authenticated verification.

1. From the Master Registry spreadsheet, open **Extensions → Apps Script**. Replace the tenant code in `Master Registry.gs` with the contents of [registry-apps-script.js](registry-apps-script.js). Check the other `.gs` files for competing `doGet`, `doPost`, and `onOpen` definitions before publishing. Add `ADMIN_PASSWORD_V2` in **Project Settings → Script properties** and enter the new password as its value.
2. Save the registry source. In **Deploy → Test deployments**, open the `/dev` URL with `?action=verifyAdmin` appended. Confirm that it returns `{"ok":false}` without a password. [Google web app test instructions](https://developers.google.com/apps-script/guides/web#test_a_web_app_deployment)
3. Open **Deploy → Manage deployments** and update the active deployment to a **New version** of the saved code. Updating it preserves the `/exec` URL used by the website. [Google Apps Script deployment guide](https://developers.google.com/apps-script/concepts/deployments#edit_a_versioned_deployment)
4. Verify that `/exec?action=verifyAdmin` returns `{"ok":false}` without a password. Then verify admin sign-in and a read-only signup slug check.

`ADMIN_PASSWORD_V2` takes precedence for admin sign-in and protected requests. When the new property is absent, the registry uses `ADMIN_PASSWORD`. An empty `ADMIN_PASSWORD_V2` disables admin access. After verifying the new password, remove the old property so it cannot become active again if the new key is removed.
