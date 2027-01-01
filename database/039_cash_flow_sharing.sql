-- P09: monthly cash-flow totals of a company, entered by hand or shared with its consent. Additive only.
-- No transaction, counterparty or account number can be stored: only monthly totals.
CREATE TABLE IF NOT EXISTS tresorerie_consentements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entreprise_id UUID NOT NULL REFERENCES entreprises(id),
    source VARCHAR(20) NOT NULL CHECK (source IN ('KORA_FICTIF')),
    version_texte VARCHAR(20) NOT NULL,
    donne_par UUID NOT NULL REFERENCES utilisateurs(id),
    donne_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    revoque_par UUID REFERENCES utilisateurs(id),
    revoque_at TIMESTAMPTZ,
    derniere_lecture_at TIMESTAMPTZ,
    CONSTRAINT ck_tresorerie_revocation CHECK ((revoque_par IS NULL) = (revoque_at IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_tresorerie_consentement_actif ON tresorerie_consentements(entreprise_id) WHERE revoque_at IS NULL;

CREATE TABLE IF NOT EXISTS tresorerie_mois (
    entreprise_id UUID NOT NULL REFERENCES entreprises(id),
    mois DATE NOT NULL CHECK (EXTRACT(DAY FROM mois) = 1),
    source VARCHAR(20) NOT NULL CHECK (source IN ('MANUEL', 'KORA_FICTIF')),
    consentement_id UUID REFERENCES tresorerie_consentements(id),
    solde_debut NUMERIC(20,2) NOT NULL,
    encaissements NUMERIC(20,2) NOT NULL CHECK (encaissements >= 0),
    decaissements NUMERIC(20,2) NOT NULL CHECK (decaissements >= 0),
    solde_fin NUMERIC(20,2) NOT NULL,
    complet BOOLEAN NOT NULL,
    arrete_at TIMESTAMPTZ NOT NULL,
    saisi_par UUID NOT NULL REFERENCES utilisateurs(id),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (entreprise_id, mois, source),
    CONSTRAINT ck_tresorerie_equilibre CHECK (solde_debut + encaissements - decaissements = solde_fin),
    -- Shared data cannot exist without the consent that allowed it.
    CONSTRAINT ck_tresorerie_consentement CHECK ((source = 'MANUEL') = (consentement_id IS NULL))
);

INSERT INTO permissions (code, description)
VALUES ('cashflow.own.manage', 'Gérer la trésorerie mensuelle et le consentement de sa propre entreprise'),
       ('cashflow.read', 'Lire la trésorerie mensuelle de l’entreprise d’un dossier')
ON CONFLICT (code) DO UPDATE SET description = EXCLUDED.description;
INSERT INTO role_permissions(role_id, permission_id)
SELECT role.id, permission.id
FROM (VALUES ('PME', 'cashflow.own.manage'), ('AGENT_FODIP', 'cashflow.read')) AS mapping(role_code, permission_code)
JOIN roles role ON role.code = mapping.role_code
JOIN permissions permission ON permission.code = mapping.permission_code
ON CONFLICT DO NOTHING;
