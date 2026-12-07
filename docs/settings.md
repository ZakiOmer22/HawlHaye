# Settings hub (administrators)

Open **Settings** from the sidebar. Tabs are addressable: `/admin/settings?tab=<name>`. Only the Administrator role can open it; the old `/admin/security`, `/admin/backups` and `/admin/billing` pages now redirect here.

| Tab (`?tab=`) | What it controls |
| --- | --- |
| **General** (`general`) | Institution name, support email, timezone, logo (upload or address), brand colour. |
| **Organization & Region** (`organization`) | Short name, address, phone, website, country, date format (YMD / DMY / MDY). Used on Excel cover sheets and exports. |
| **Security** (`security`) | Enforce two-factor login, allow public registration, maximum login attempts, session timeout. |
| **Permissions** (`permissions`) | Which pages each role can open, with All / None per role. |
| **System** (`system`) | Maintenance mode (blocks non-admin access), email notifications, global storage limit. |
| **Excel exports** (`exports`) | The look of every `.xlsx` file. See [exports.md](exports.md). |
| **Security check-up** (`security_check`) | Safe self-check, report designer, templates, history. See [security-testing.md](security-testing.md). |
| **Backups** (`backups`) | Back up now, health, check, download. See [backups.md](backups.md). |
| **Plans & billing** (`plans`) | SaaS preview. See [saas-plans.md](saas-plans.md). |

## Saving
The header **Save** button applies to the form tabs (General, Organization, Security, Permissions, System, Excel exports, Plans). Security check-up and Backups act immediately and have no Save button.

If a field is invalid the message names it, for example `Could not save: "supportEmail" - Invalid email.` An empty logo or colour is stored as "none".

## API
`GET /admin/settings` returns the settings plus `appConfig`; `PUT /admin/settings` saves them; `POST /admin/settings/logo` uploads a logo. Details in [api-contract.md](api-contract.md).

## Notes
- Settings are cached on the server for 10 seconds; changes apply to everyone within that time without a restart.
- The Permissions tab is a **screen-side** control: a disabled page is hidden and shows "Access denied". The Administrator always has access. The API enforces its own role checks regardless, so enabling a page never grants rights the API refuses.
- Settings and System health are administrator-only and cannot be handed to other roles.
