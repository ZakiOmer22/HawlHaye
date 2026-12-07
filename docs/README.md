# HAWL documentation

| Topic | Document |
| --- | --- |
| How the system fits together | [architecture.md](architecture.md) |
| Task rules | [workflow.md](workflow.md) |
| Who can do what | [permissions.md](permissions.md) |
| HTTP API | [api-contract.md](api-contract.md) |
| Settings hub (admin) | [settings.md](settings.md) |
| Excel exports and look designer | [exports.md](exports.md) |
| Plans, tenants and billing (preview) | [saas-plans.md](saas-plans.md) |
| Backups and restore | [backups.md](backups.md) · [restore-tests.md](restore-tests.md) · `infra/backup/README.md` |
| Security testing and the in-app check-up | [security-testing.md](security-testing.md) |
| Security controls and risks | [security-checklist.md](security-checklist.md) · [risk-assessment.md](risk-assessment.md) · [iso-27001-alignment.md](iso-27001-alignment.md) |
| Operations | [deployment.md](deployment.md) · [incident-response.md](incident-response.md) · [access-review.md](access-review.md) · `infra/runbooks/` |
| Team process | [definition-of-done.md](definition-of-done.md) · [team-ownership.md](team-ownership.md) · [github-setup.md](github-setup.md) · `CONTRIBUTING.md` |
| Decisions | [adr/0001-stack.md](adr/0001-stack.md) · [adr/0002-web-pwa-not-native.md](adr/0002-web-pwa-not-native.md) · [adr/0003-settings-hub-and-app-config.md](adr/0003-settings-hub-and-app-config.md) · [adr/0004-scan-token-for-rate-limits.md](adr/0004-scan-token-for-rate-limits.md) |
| What changed | [../CHANGELOG.md](../CHANGELOG.md) |

Rule of thumb: the **code is the source of truth** for roles, workflow and API shapes (`packages/shared`, route files). When behaviour changes, update the matching document in the same pull request.
