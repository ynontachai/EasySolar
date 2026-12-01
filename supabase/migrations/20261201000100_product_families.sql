BEGIN;

CREATE TABLE product_family (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  manufacturer_id uuid NOT NULL REFERENCES manufacturer(id) ON DELETE CASCADE,
  category equipment_category NOT NULL,
  family_identifier text NOT NULL,
  display_name text NOT NULL,
  market text NOT NULL DEFAULT 'TH',
  status record_status NOT NULL DEFAULT 'draft',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (btrim(family_identifier) <> ''),
  CHECK (btrim(display_name) <> '')
);

CREATE UNIQUE INDEX product_family_identity_idx
  ON product_family (
    manufacturer_id,
    category,
    market,
    lower(family_identifier)
  );

ALTER TABLE product_model
  ADD COLUMN product_family_id uuid REFERENCES product_family(id) ON DELETE SET NULL;

CREATE INDEX product_model_family_idx
  ON product_model (product_family_id, exact_model);

ALTER TABLE product_family ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE product_family FROM PUBLIC, anon, authenticated;

-- These mappings are backed by the six AIKO manufacturer datasheets supplied
-- for the family-selector change. Other existing models remain ungrouped and
-- deliberately fall back to their exact model until reviewed.
WITH aiko AS (
  SELECT id
  FROM manufacturer
  WHERE lower(name) = 'aiko'
)
INSERT INTO product_family (
  manufacturer_id,
  category,
  family_identifier,
  display_name,
  market,
  status
)
SELECT aiko.id, 'pv_module', mapping.family_identifier, mapping.display_name, 'TH', 'published'
FROM aiko
CROSS JOIN (VALUES
  ('AIKO-A-MDE72Dw', 'Stellar 3N+72'),
  ('AIKO-A-GRH78Dw', 'Sirius 2N+78'),
  ('AIKO-A-GRH66Dw', 'Sirius 2N+66'),
  ('AIKO-A-MCE60Mb', 'Neostar 3S60'),
  ('AIKO-G-MCH72Mw', 'Comet 2U'),
  ('AIKO-A-MDE72Mw', 'Comet 3N72')
) AS mapping(family_identifier, display_name)
ON CONFLICT DO NOTHING;

UPDATE product_model
SET product_family_id = product_family.id
FROM product_family
JOIN manufacturer ON manufacturer.id = product_family.manufacturer_id
WHERE product_model.manufacturer_id = manufacturer.id
  AND product_model.category = 'pv_module'
  AND product_model.market = product_family.market
  AND product_model.product_family_id IS NULL
  AND lower(manufacturer.name) = 'aiko'
  AND (
    (product_family.family_identifier = 'AIKO-A-MDE72Dw' AND product_model.exact_model ~ '^AIKO-A[0-9]+-MDE72Dw$')
    OR (product_family.family_identifier = 'AIKO-A-GRH78Dw' AND product_model.exact_model ~ '^AIKO-A[0-9]+-GRH78Dw$')
    OR (product_family.family_identifier = 'AIKO-A-GRH66Dw' AND product_model.exact_model ~ '^AIKO-A[0-9]+-GRH66Dw$')
    OR (product_family.family_identifier = 'AIKO-A-MCE60Mb' AND product_model.exact_model ~ '^AIKO-A[0-9]+-MCE60Mb$')
    OR (product_family.family_identifier = 'AIKO-G-MCH72Mw' AND product_model.exact_model ~ '^AIKO-G[0-9]+-MCH72Mw$')
    OR (product_family.family_identifier = 'AIKO-A-MDE72Mw' AND product_model.exact_model ~ '^AIKO-A[0-9]+-MDE72Mw$')
  );

COMMIT;
