-- CR-05.1 DESIGN CANDIDATE, NOT AN APPLY-READY MIGRATION.
-- No live data, no public price access, no checkout/payment writes.
-- Confirm owner/tax/package/lifecycle and run full isolated Supabase acceptance
-- before generating a migration. This draft tests price cardinality/constraints/RLS.
BEGIN;
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Composite references prevent mixing a SKU and price book across organizations.
ALTER TABLE public.product_variant
  ADD CONSTRAINT product_variant_id_organization_unique UNIQUE (id, organization_id);

CREATE TABLE public.commerce_price_book (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organization(id),
  code text NOT NULL CHECK (length(trim(code)) > 0),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, code),
  UNIQUE (id, organization_id)
);

CREATE TABLE public.commerce_offer (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  price_book_id uuid NOT NULL,
  product_variant_id uuid NOT NULL,
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (price_book_id, organization_id)
    REFERENCES public.commerce_price_book(id, organization_id),
  FOREIGN KEY (product_variant_id, organization_id)
    REFERENCES public.product_variant(id, organization_id),
  UNIQUE (price_book_id, product_variant_id),
  UNIQUE (id, organization_id)
);

CREATE TABLE public.commerce_price_version (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  offer_id uuid NOT NULL,
  currency text NOT NULL CHECK (currency = 'THB'),
  -- Unconstrained numeric to reject, rather than silently round, fractional satang.
  unit_price numeric NOT NULL CHECK (unit_price > 0 AND unit_price < 1000000000000 AND scale(unit_price) <= 2),
  price_basis text NOT NULL CHECK (price_basis = 'per_unit'),
  tax_inclusion text NOT NULL CHECK (tax_inclusion IN ('inclusive', 'exclusive')),
  effective_from timestamptz NOT NULL CHECK (isfinite(effective_from)),
  effective_to timestamptz CHECK (effective_to IS NULL OR (isfinite(effective_to) AND effective_to > effective_from)),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  source_reference text NOT NULL CHECK (length(trim(source_reference)) > 0),
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  published_by uuid REFERENCES auth.users(id),
  published_at timestamptz,
  FOREIGN KEY (offer_id, organization_id)
    REFERENCES public.commerce_offer(id, organization_id),
  CHECK ((status = 'draft' AND published_by IS NULL AND published_at IS NULL)
      OR (status = 'published' AND published_by IS NOT NULL AND published_at IS NOT NULL)),
  -- Half-open interval [from,to); touching boundaries are not overlapping.
  EXCLUDE USING gist (offer_id WITH =, tstzrange(effective_from, effective_to, '[)') WITH &&)
    WHERE (status = 'published')
);
CREATE INDEX commerce_offer_variant_idx ON public.commerce_offer (product_variant_id);
CREATE INDEX commerce_price_version_current_idx
  ON public.commerce_price_version (offer_id, effective_from DESC)
  WHERE status = 'published';
CREATE INDEX commerce_price_book_org_idx ON public.commerce_price_book (organization_id);
CREATE INDEX commerce_offer_org_idx ON public.commerce_offer (organization_id);
CREATE INDEX commerce_price_version_org_idx ON public.commerce_price_version (organization_id);

-- No client writes, no anonymous grants, no reviewer/customer prices.
-- Future server-side write/publish commands must check existing scoped roles and
-- append audit_event atomically, then preserve versioned order snapshots.
ALTER TABLE public.commerce_price_book ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commerce_offer ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commerce_price_version ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.commerce_price_book, public.commerce_offer, public.commerce_price_version
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.commerce_price_book, public.commerce_offer, public.commerce_price_version TO authenticated;

CREATE POLICY commerce_book_admin_read ON public.commerce_price_book
  FOR SELECT TO authenticated USING (public.admin_has_role(ARRAY['account_admin'::public.app_role_code], organization_id));
CREATE POLICY commerce_offer_admin_read ON public.commerce_offer
  FOR SELECT TO authenticated USING (public.admin_has_role(ARRAY['account_admin'::public.app_role_code], organization_id));
CREATE POLICY commerce_price_admin_read ON public.commerce_price_version
  FOR SELECT TO authenticated USING (public.admin_has_role(ARRAY['account_admin'::public.app_role_code], organization_id));

COMMIT;
