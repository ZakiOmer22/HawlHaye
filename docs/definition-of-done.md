# Definition of Done

A story is Done only when ALL of these are true:

- [ ] Code reviewed by a second person and merged through a PR with passing CI
- [ ] Acceptance criteria tested, including forbidden-role cases
- [ ] Works on a 360 px phone and on a computer
- [ ] Server-side permission checks and Zod validation in place
- [ ] No secrets, no known security issue, no stack traces exposed
- [ ] Database migration included for EVERY schema change (check with `npx prisma migrate dev`; never rely on `db push`)
- [ ] `npm run format:check`, `lint`, `typecheck`, `test` and `build` pass locally
- [ ] For security-relevant changes: `npm run security:scan -- --skip-zap` has no FAIL
- [ ] Docs updated (API contract, permissions, settings, changelog) if behaviour changed
- [ ] New admin option: stored in `app_config` with a default (see [ADR 0003](adr/0003-settings-hub-and-app-config.md)) and added to the Settings docs
- [ ] New user-facing text added to all three languages (en, so, ar)
- [ ] Deployed to staging and shown to the team
