CREATE TABLE datasheet_thumbnail (
  image_asset_id uuid PRIMARY KEY REFERENCES asset(id) ON DELETE RESTRICT,
  revision_id uuid NOT NULL REFERENCES datasheet_revision(id) ON DELETE RESTRICT,
  source_asset_id uuid NOT NULL,
  source_role datasheet_asset_role NOT NULL DEFAULT 'original' CHECK (source_role = 'original'),
  source_page integer NOT NULL CHECK (source_page BETWEEN 1 AND 2000),
  crop numeric[] NOT NULL,
  method text NOT NULL CHECK (method IN ('manual_crop', 'ai_crop')),
  confidence text NOT NULL CHECK (confidence IN ('high', 'medium', 'low')),
  alt_text text NOT NULL CHECK (length(trim(alt_text)) BETWEEN 2 AND 180),
  decision text NOT NULL DEFAULT 'pending' CHECK (decision IN ('pending', 'approved', 'rejected', 'superseded')),
  reviewed_by uuid REFERENCES auth.users(id),
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (revision_id, source_asset_id, source_role)
    REFERENCES datasheet_asset(datasheet_revision_id, asset_id, role) ON DELETE RESTRICT,
  CHECK (array_ndims(crop) = 1 AND array_lower(crop, 1) = 1 AND cardinality(crop) = 4 AND
         array_position(crop, NULL) IS NULL AND crop[1] >= 0 AND crop[2] >= 0 AND
         crop[3] <= 1 AND crop[4] <= 1 AND crop[1] < crop[3] AND crop[2] < crop[4]),
  CHECK ((decision = 'pending' AND reviewed_by IS NULL AND reviewed_at IS NULL) OR
         (decision <> 'pending' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL))
);

CREATE INDEX datasheet_thumbnail_revision_idx ON datasheet_thumbnail (revision_id, created_at DESC);
CREATE UNIQUE INDEX datasheet_thumbnail_approved_idx ON datasheet_thumbnail (revision_id) WHERE decision = 'approved';

ALTER TABLE datasheet_thumbnail ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE datasheet_thumbnail FROM PUBLIC, anon, authenticated;
