-- Separation of duties: SUPER_ADMIN administers the platform and never takes part in a credit,
-- guarantee, committee, programme or disbursement operation. Until now it inherited every declared
-- permission, so a single technical account could score, approve, sign and disburse the same file.
-- Read permissions are kept. Additive: no business record is touched.
DELETE FROM role_permissions
WHERE role_id = (SELECT id FROM roles WHERE code = 'SUPER_ADMIN')
  AND permission_id IN (
    SELECT id FROM permissions WHERE code IN (
      'application.review',
      'application.own.create', 'application.own.update', 'application.own.submit',
      'company.update', 'company.own.update',
      'document.verify', 'document.own.upload',
      'scoring.calculate', 'decision.create',
      'financing.manage', 'disbursement.manage', 'repayment.manage', 'impact.manage',
      'reconciliation.manage',
      'program.manage', 'program.propose', 'program.approve',
      'partner.disbursement.create', 'partner.repayment.create'
    )
  );

UPDATE roles
SET description = 'Administration technique de la plateforme, sans opération métier'
WHERE code = 'SUPER_ADMIN';

-- Access tokens embed permissions: revoke those issued with the previous grants.
UPDATE utilisateurs
SET session_version = session_version + 1
WHERE id IN (
  SELECT ur.utilisateur_id FROM utilisateur_roles ur
  JOIN roles r ON r.id = ur.role_id
  WHERE r.code = 'SUPER_ADMIN'
);
