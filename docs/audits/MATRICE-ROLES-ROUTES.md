# Matrice des rôles et des routes de l’API

Fichier produit par `apps/api/test/integration/role-matrix.integration-spec.ts` : ne pas le modifier à la main.
✓ : la route accepte ce rôle ; l’accès reste limité aux dossiers qui le concernent. Case vide : refus 403, réellement vérifié avec un compte du rôle.

| Route | PME | AGENT_FODIP | ANALYSTE | COMITE_FINANCEMENT | DIRECTION_FODIP | AUDITEUR | PARTENAIRE_BANCAIRE | SUPER_ADMIN |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `GET /administration/audit` |  |  |  |  |  |  |  | ✓ |
| `GET /administration/enterprises` |  |  |  |  |  |  |  | ✓ |
| `POST /administration/enterprises` |  |  |  |  |  |  |  | ✓ |
| `GET /administration/partner-banks` |  |  |  |  |  |  |  | ✓ |
| `POST /administration/partner-banks` |  |  |  |  |  |  |  | ✓ |
| `GET /administration/roles` |  |  |  |  |  |  |  | ✓ |
| `GET /administration/summary` |  |  |  |  |  |  |  | ✓ |
| `GET /administration/users` |  |  |  |  |  |  |  | ✓ |
| `POST /administration/users` |  |  |  |  |  |  |  | ✓ |
| `PATCH /administration/users/:id` |  |  |  |  |  |  |  | ✓ |
| `POST /administration/users/:id/reset-mfa` |  |  |  |  |  |  |  | ✓ |
| `POST /administration/users/:id/reset-password` |  |  |  |  |  |  |  | ✓ |
| `GET /agent/applications` |  | ✓ |  |  |  |  |  |  |
| `GET /agent/applications/:id` |  | ✓ |  |  |  |  |  |  |
| `POST /agent/applications/:id/claim` |  | ✓ |  |  |  |  |  |  |
| `POST /agent/applications/:id/review` |  | ✓ |  |  |  |  |  |  |
| `GET /agent/applications/summary` |  | ✓ |  |  |  |  |  |  |
| `GET /analytics/dashboard` |  |  | ✓ |  | ✓ |  |  | ✓ |
| `GET /analytics/indicators` |  |  | ✓ |  | ✓ |  |  |  |
| `GET /analytics/indicators/detail` |  |  | ✓ |  | ✓ |  |  |  |
| `GET /analytics/indicators/export` |  |  | ✓ |  | ✓ |  |  |  |
| `GET /analytics/scoring-quality` |  |  | ✓ |  | ✓ |  |  |  |
| `POST /applications` | ✓ |  |  |  |  |  |  |  |
| `PATCH /applications/:id` | ✓ |  |  |  |  |  |  |  |
| `POST /applications/:id/submit` | ✓ |  |  |  |  |  |  |  |
| `GET /applications/me` | ✓ |  |  |  |  |  |  |  |
| `GET /audit/dossiers/:id` |  |  |  |  |  | ✓ |  | ✓ |
| `GET /audit/logs` |  |  |  |  |  | ✓ |  | ✓ |
| `POST /auth/login` | public | public | public | public | public | public | public | public |
| `POST /auth/logout` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `GET /auth/me` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `POST /auth/mfa/confirm` | public | public | public | public | public | public | public | public |
| `POST /auth/mfa/verify` | public | public | public | public | public | public | public | public |
| `GET /auth/oidc/callback` | public | public | public | public | public | public | public | public |
| `POST /auth/oidc/exchange` | public | public | public | public | public | public | public | public |
| `GET /auth/oidc/login` | public | public | public | public | public | public | public | public |
| `GET /auth/oidc/status` | public | public | public | public | public | public | public | public |
| `GET /bank-reconciliations` |  |  | ✓ |  | ✓ | ✓ |  |  |
| `POST /bank-reconciliations/entries` |  |  |  |  | ✓ |  |  |  |
| `POST /bank-reconciliations/entries/:id/match` |  |  |  |  | ✓ |  |  |  |
| `GET /bank-reconciliations/imports` |  |  | ✓ |  | ✓ | ✓ |  |  |
| `POST /bank-reconciliations/imports` |  |  |  |  | ✓ |  |  |  |
| `GET /bank-reconciliations/imports/:id` |  |  | ✓ |  | ✓ | ✓ |  |  |
| `POST /bank-reconciliations/imports/:id/integrate` |  |  |  |  | ✓ |  |  |  |
| `POST /bank-reconciliations/imports/:id/reject` |  |  |  |  | ✓ |  |  |  |
| `GET /cash-flow/applications/:dossierId` |  | ✓ |  |  |  |  |  |  |
| `GET /cash-flow/me` | ✓ |  |  |  |  |  |  |  |
| `POST /cash-flow/me/consent` | ✓ |  |  |  |  |  |  |  |
| `POST /cash-flow/me/months` | ✓ |  |  |  |  |  |  |  |
| `POST /cash-flow/me/revoke` | ✓ |  |  |  |  |  |  |  |
| `POST /cash-flow/me/synchronise` | ✓ |  |  |  |  |  |  |  |
| `GET /committee/applications` |  |  |  | ✓ |  |  |  |  |
| `GET /committee/applications/:id` |  |  |  | ✓ |  |  |  |  |
| `POST /committee/applications/:id/decision` |  |  |  | ✓ |  |  |  |  |
| `GET /committee/applications/summary` |  |  |  | ✓ |  |  |  |  |
| `POST /communications/support/assistant` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `GET /communications/whatsapp/preference` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `PATCH /communications/whatsapp/preference` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `POST /communications/whatsapp/reminders/run` |  |  |  |  |  |  |  | ✓ |
| `POST /communications/whatsapp/reminders/scheduled-run` | public | public | public | public | public | public | public | public |
| `GET /communications/whatsapp/webhooks/meta` | public | public | public | public | public | public | public | public |
| `POST /communications/whatsapp/webhooks/meta` | public | public | public | public | public | public | public | public |
| `GET /companies/me` | ✓ |  |  |  |  |  |  |  |
| `PATCH /companies/me` | ✓ |  |  |  |  |  |  |  |
| `GET /data-rights/export` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `POST /data-rights/users/:id/anonymize` |  |  |  |  |  |  |  | ✓ |
| `GET /directory` | ✓ |  |  |  |  |  |  |  |
| `GET /directory/me` | ✓ |  |  |  |  |  |  |  |
| `POST /directory/me/needs` | ✓ |  |  |  |  |  |  |  |
| `POST /directory/me/profile` | ✓ |  |  |  |  |  |  |  |
| `POST /directory/me/publications/:id/withdraw` | ✓ |  |  |  |  |  |  |  |
| `POST /directory/needs/:id/interest` | ✓ |  |  |  |  |  |  |  |
| `POST /directory/relations/:id/decision` | ✓ |  |  |  |  |  |  |  |
| `GET /directory/review` |  | ✓ |  |  |  |  |  |  |
| `POST /directory/review/:id` |  | ✓ |  |  |  |  |  |  |
| `GET /directory/summary` |  |  | ✓ |  | ✓ |  |  |  |
| `GET /directory/summary/export` |  |  | ✓ |  | ✓ |  |  |  |
| `GET /documents/:documentId/analysis` |  | ✓ |  |  |  |  |  |  |
| `POST /documents/:documentId/analysis` |  | ✓ |  |  |  |  |  |  |
| `POST /documents/:documentId/analysis/fields/:fieldId` |  | ✓ |  |  |  |  |  |  |
| `GET /documents/:documentId/download` | ✓ |  |  |  |  |  |  |  |
| `POST /documents/:documentId/verification` |  | ✓ |  |  |  |  |  |  |
| `GET /documents/applications/:dossierId` | ✓ |  |  |  |  |  |  |  |
| `POST /documents/applications/:dossierId` | ✓ |  |  |  |  |  |  |  |
| `GET /documents/review/:documentId/download` |  | ✓ |  |  |  |  |  |  |
| `GET /documents/review/pending` |  | ✓ |  |  |  |  |  |  |
| `GET /field-visits` |  |  | ✓ |  | ✓ | ✓ |  |  |
| `POST /field-visits` |  |  |  |  | ✓ |  |  |  |
| `POST /field-visits/:id/cancel` |  |  |  |  | ✓ |  |  |  |
| `POST /field-visits/:id/photos` |  | ✓ |  |  |  |  |  |  |
| `POST /field-visits/:id/report` |  | ✓ |  |  |  |  |  |  |
| `POST /field-visits/:id/return` |  |  |  |  | ✓ |  |  |  |
| `POST /field-visits/:id/validate` |  |  |  |  | ✓ |  |  |  |
| `GET /field-visits/choices` |  |  |  |  | ✓ |  |  |  |
| `GET /field-visits/mine` |  | ✓ |  |  |  |  |  |  |
| `GET /field-visits/photos/:photoId` |  |  |  |  | ✓ |  |  |  |
| `GET /financings` |  |  | ✓ |  | ✓ | ✓ |  |  |
| `GET /financings/:id` |  |  | ✓ |  | ✓ | ✓ |  |  |
| `POST /financings/:id/disbursements` |  |  |  |  | ✓ |  |  |  |
| `POST /financings/:id/disbursements/:disbursementId/execute` |  |  |  |  | ✓ |  |  |  |
| `POST /financings/:id/impact` |  |  |  |  | ✓ |  |  |  |
| `POST /financings/:id/repayments` |  |  |  |  | ✓ |  |  |  |
| `POST /financings/applications/:applicationId` |  |  |  |  | ✓ |  |  |  |
| `GET /financings/eligible-applications` |  |  |  |  | ✓ |  |  |  |
| `GET /guarantees` |  |  | ✓ | ✓ | ✓ | ✓ |  |  |
| `POST /guarantees` |  |  |  |  | ✓ |  |  |  |
| `POST /guarantees/:id/claims` |  |  |  |  | ✓ |  |  |  |
| `POST /guarantees/:id/engage` |  |  |  |  | ✓ |  |  |  |
| `POST /guarantees/:id/refuse` |  |  |  |  | ✓ |  |  |  |
| `POST /guarantees/:id/release-cancel` |  |  |  |  | ✓ |  |  |  |
| `POST /guarantees/:id/release-confirm` |  |  |  |  | ✓ |  |  |  |
| `POST /guarantees/:id/release-request` |  |  |  |  | ✓ |  |  |  |
| `POST /guarantees/claims/:id/accept` |  |  |  |  | ✓ |  |  |  |
| `POST /guarantees/claims/:id/operations` |  |  |  |  | ✓ |  |  |  |
| `POST /guarantees/claims/:id/reject` |  |  |  |  | ✓ |  |  |  |
| `POST /guarantees/operations/:id/reject` |  |  |  |  | ✓ |  |  |  |
| `POST /guarantees/operations/:id/validate` |  |  |  |  | ✓ |  |  |  |
| `GET /guarantees/partner` |  |  |  |  |  |  | ✓ |  |
| `POST /guarantees/partner/:id/claims` |  |  |  |  |  |  | ✓ |  |
| `GET /health` | public | public | public | public | public | public | public | public |
| `GET /health/live` | public | public | public | public | public | public | public | public |
| `GET /health/ready` | public | public | public | public | public | public | public | public |
| `GET /metrics` | public | public | public | public | public | public | public | public |
| `GET /notifications` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |  | ✓ |
| `PATCH /notifications/:id/read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |  | ✓ |
| `PATCH /notifications/read-all` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |  | ✓ |
| `GET /partner/financings` |  |  |  |  |  |  | ✓ |  |
| `GET /partner/financings/:id` |  |  |  |  |  |  | ✓ |  |
| `POST /partner/financings/:id/disbursements` |  |  |  |  |  |  | ✓ |  |
| `POST /partner/financings/:id/repayments` |  |  |  |  |  |  | ✓ |  |
| `GET /partner/financings/dashboard` |  |  |  |  |  |  | ✓ |  |
| `GET /partner/financings/operations` |  |  |  |  |  |  | ✓ |  |
| `GET /programs` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |  | ✓ |
| `GET /programs/:id` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |  | ✓ |
| `GET /programs/management` |  |  |  |  | ✓ |  |  |  |
| `POST /programs/management` |  |  |  |  | ✓ |  |  |  |
| `GET /programs/management/:id` |  |  |  |  | ✓ |  |  |  |
| `PATCH /programs/management/:id` |  |  |  |  | ✓ |  |  |  |
| `GET /programs/management/:id/bank-lines` |  |  |  |  | ✓ |  |  |  |
| `POST /programs/management/:id/bank-lines` |  |  |  |  | ✓ |  |  |  |
| `POST /programs/management/:id/bank-lines/:lineId/approve` |  |  |  |  | ✓ |  |  |  |
| `POST /programs/management/:id/bank-lines/:lineId/archive` |  |  |  |  | ✓ |  |  |  |
| `POST /programs/management/:id/versions` |  |  |  |  | ✓ |  |  |  |
| `PATCH /programs/management/:id/versions/:version` |  |  |  |  | ✓ |  |  |  |
| `POST /programs/management/:id/versions/:version/activate` |  |  |  |  | ✓ |  |  |  |
| `POST /programs/management/:id/versions/:version/approve` |  |  |  |  | ✓ |  |  |  |
| `POST /programs/management/:id/versions/:version/submit` |  |  |  |  | ✓ |  |  |  |
| `GET /programs/proposals` |  | ✓ | ✓ |  | ✓ |  |  |  |
| `POST /programs/proposals` |  | ✓ | ✓ |  | ✓ |  |  |  |
| `GET /programs/proposals/:id` |  | ✓ | ✓ |  | ✓ |  |  |  |
| `PATCH /programs/proposals/:id` |  | ✓ | ✓ |  | ✓ |  |  |  |
| `PATCH /programs/proposals/:id/versions/:version` |  | ✓ | ✓ |  | ✓ |  |  |  |
| `POST /programs/proposals/:id/versions/:version/submit` |  | ✓ | ✓ |  | ✓ |  |  |  |
| `GET /programs/references` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |  | ✓ |
| `GET /risk` |  |  | ✓ |  | ✓ | ✓ |  |  |
| `POST /risk/snapshots` |  |  |  |  | ✓ |  |  |  |
| `GET /risk/snapshots/:id` |  |  | ✓ |  | ✓ | ✓ |  |  |
| `POST /risk/thresholds` |  |  |  |  | ✓ |  |  |  |
| `POST /risk/thresholds/:id/approve` |  |  |  |  | ✓ |  |  |  |
| `POST /risk/thresholds/:id/refuse` |  |  |  |  | ✓ |  |  |  |
| `GET /scoring/applications/:id` |  | ✓ |  |  |  |  |  |  |
| `PUT /scoring/applications/:id` |  | ✓ |  |  |  |  |  |  |
| `GET /support-plans` |  |  | ✓ |  | ✓ |  |  |  |
| `POST /support-plans` |  |  |  |  | ✓ |  |  |  |
| `POST /support-plans/:id/close` |  |  |  |  | ✓ |  |  |  |
| `POST /support-plans/:id/steps` |  | ✓ |  |  |  |  |  |  |
| `GET /support-plans/assigned` |  | ✓ |  |  |  |  |  |  |
| `GET /support-plans/export` |  |  |  |  | ✓ |  |  |  |
| `GET /support-plans/me` | ✓ |  |  |  |  |  |  |  |
| `POST /support-plans/steps/:id/attendance` |  | ✓ |  |  |  |  |  |  |
| `POST /support-plans/steps/:id/confirm` | ✓ |  |  |  |  |  |  |  |
| `POST /support-plans/steps/:id/measure` |  | ✓ |  |  |  |  |  |  |
| `POST /support-plans/trainings` |  |  |  |  | ✓ |  |  |  |
| `POST /support-plans/trainings/:id/state` |  |  |  |  | ✓ |  |  |  |
| **Routes non publiques acceptées** | 35 | 41 | 35 | 17 | 86 | 23 | 14 | 29 |
