-- P11: photos attached to a field report. Additive only. The file is in the object storage, without metadata.
ALTER TABLE visite_rapports ADD COLUMN IF NOT EXISTS accord_photos BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE visite_rapports ADD COLUMN IF NOT EXISTS photos INTEGER NOT NULL DEFAULT 0
    CHECK (photos BETWEEN 0 AND 3 AND (photos = 0 OR accord_photos));

-- Received before the report they belong to: same key, chosen by the device. Nobody sees them until the report arrives.
CREATE TABLE IF NOT EXISTS visite_photos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    visite_id UUID NOT NULL REFERENCES visites_terrain(id),
    cle UUID NOT NULL,
    numero INTEGER NOT NULL CHECK (numero BETWEEN 1 AND 3),
    storage_key VARCHAR(300) NOT NULL UNIQUE,
    checksum_sha256 CHAR(64) NOT NULL,
    transmis_par UUID NOT NULL REFERENCES utilisateurs(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (cle, numero)
);
CREATE INDEX IF NOT EXISTS idx_visite_photos_visite ON visite_photos(visite_id);

-- A photo never sent with a report can be removed; the evidence of a report cannot.
CREATE OR REPLACE FUNCTION prevent_field_photo_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM visite_rapports WHERE cle = OLD.cle) THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION 'Photos of a field report are append-only' USING ERRCODE = '23514';
END;
$$;
DROP TRIGGER IF EXISTS trg_prevent_field_photo_mutation ON visite_photos;
CREATE TRIGGER trg_prevent_field_photo_mutation BEFORE UPDATE OR DELETE ON visite_photos
FOR EACH ROW EXECUTE FUNCTION prevent_field_photo_mutation();
