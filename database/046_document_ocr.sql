-- P07: says whether a value was read from the text of the file or recognised on a scan. Additive only.
-- A recognised value can never be stored as certain.
ALTER TABLE document_champs ADD COLUMN IF NOT EXISTS lecture VARCHAR(5) NOT NULL DEFAULT 'TEXTE'
    CHECK (lecture = 'TEXTE' OR (lecture = 'OCR' AND confiance <> 'ELEVEE'));
