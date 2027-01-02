-- ============================================================================
-- KNOWSPHERE — Shared Community Knowledge Archive (Supabase Free Tier / PG 15+)
--
-- DO NOT run automatically from frontend code.
-- Execute once manually inside the Supabase SQL Editor for your Free-tier project.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Tables & Integrity Constraints
-- ----------------------------------------------------------------------------

CREATE TABLE public.contributions (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  title text NOT NULL,
  description text NOT NULL,
  contributor_name text NOT NULL,
  category text NOT NULL,
  source_type text NOT NULL,
  source_value text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),

  CONSTRAINT contributions_title_len
    CHECK (pg_catalog.char_length(pg_catalog.btrim(title)) BETWEEN 3 AND 120),
  CONSTRAINT contributions_description_len
    CHECK (pg_catalog.char_length(pg_catalog.btrim(description)) BETWEEN 10 AND 1200),
  CONSTRAINT contributions_contributor_len
    CHECK (pg_catalog.char_length(pg_catalog.btrim(contributor_name)) BETWEEN 2 AND 80),
  CONSTRAINT contributions_category_check
    CHECK (category IN (
      'Architecture',
      'Art & Design',
      'Culture',
      'Science',
      'Technology',
      'History',
      'Literature',
      'Other'
    )),
  CONSTRAINT contributions_source_type_check
    CHECK (source_type IN ('url', 'reference')),
  CONSTRAINT contributions_source_value_len
    CHECK (pg_catalog.char_length(pg_catalog.btrim(source_value)) BETWEEN 3 AND 300),
  CONSTRAINT contributions_source_url_format
    CHECK (source_type <> 'url' OR source_value ~* '^https?://[^\s]+$')
);

CREATE TABLE public.contribution_votes (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  contribution_id uuid NOT NULL
    REFERENCES public.contributions(id) ON DELETE CASCADE,
  voter_key text NOT NULL,
  vote_type text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),

  -- Canonical lowercase UUID required (browser-level deduplication ONLY; NOT auth)
  CONSTRAINT contribution_votes_voter_key_canonical
    CHECK (voter_key = pg_catalog.lower(voter_key)),
  CONSTRAINT contribution_votes_voter_key_format
    CHECK (voter_key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  CONSTRAINT contribution_votes_type_check
    CHECK (vote_type IN ('useful', 'notUseful')),
  CONSTRAINT contribution_votes_unique_per_voter
    UNIQUE (contribution_id, voter_key)
);

-- ----------------------------------------------------------------------------
-- 2. Indexes
-- ----------------------------------------------------------------------------

CREATE INDEX idx_contributions_created_at
  ON public.contributions (created_at DESC);

CREATE INDEX idx_contributions_category_created
  ON public.contributions (category, created_at DESC);

CREATE INDEX idx_votes_contribution_type
  ON public.contribution_votes (contribution_id, vote_type);

CREATE INDEX idx_votes_voter_key
  ON public.contribution_votes (voter_key);

-- ----------------------------------------------------------------------------
-- 3. Row Level Security & Least-Privilege Grants (Column-Level INSERT)
-- ----------------------------------------------------------------------------

ALTER TABLE public.contributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contribution_votes ENABLE ROW LEVEL SECURITY;

-- Table & column grants: least privilege at the SQL layer before RLS
REVOKE ALL ON TABLE public.contributions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.contributions TO anon, authenticated;
GRANT INSERT (
  title,
  description,
  contributor_name,
  category,
  source_type,
  source_value
) ON TABLE public.contributions TO anon, authenticated;
-- Intentionally NO INSERT grant on id or created_at (server-generated defaults only).

-- Zero direct access to raw vote rows (protects voter_key privacy & counts)
REVOKE ALL ON TABLE public.contribution_votes FROM PUBLIC, anon, authenticated;

-- Public read of contributions
CREATE POLICY "contributions_public_read"
  ON public.contributions
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- Explicit public insert with strict validation mirrored in RLS
CREATE POLICY "contributions_public_insert"
  ON public.contributions
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    pg_catalog.char_length(pg_catalog.btrim(title)) BETWEEN 3 AND 120
    AND pg_catalog.char_length(pg_catalog.btrim(description)) BETWEEN 10 AND 1200
    AND pg_catalog.char_length(pg_catalog.btrim(contributor_name)) BETWEEN 2 AND 80
    AND category IN (
      'Architecture',
      'Art & Design',
      'Culture',
      'Science',
      'Technology',
      'History',
      'Literature',
      'Other'
    )
    AND source_type IN ('url', 'reference')
    AND pg_catalog.char_length(pg_catalog.btrim(source_value)) BETWEEN 3 AND 300
    AND (source_type <> 'url' OR source_value ~* '^https?://[^\s]+$')
  );

-- Deliberately NO UPDATE / DELETE policies on public.contributions.
-- Deliberately NO direct policies on public.contribution_votes.

-- ----------------------------------------------------------------------------
-- 4. Public Aggregate View (Exposes Counts Only — Never voter_key)
-- ----------------------------------------------------------------------------

CREATE VIEW public.contributions_with_counts
WITH (security_invoker = false) AS
SELECT
  c.id,
  c.title,
  c.description,
  c.contributor_name,
  c.category,
  c.source_type,
  c.source_value,
  c.created_at,
  COALESCE(
    pg_catalog.count(v.id) FILTER (WHERE v.vote_type = 'useful'),
    0
  )::bigint AS useful_count,
  COALESCE(
    pg_catalog.count(v.id) FILTER (WHERE v.vote_type = 'notUseful'),
    0
  )::bigint AS not_useful_count
FROM public.contributions c
LEFT JOIN public.contribution_votes v
  ON v.contribution_id = c.id
GROUP BY c.id;

REVOKE ALL ON public.contributions_with_counts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.contributions_with_counts TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. Hardened Concurrency-Safe SECURITY DEFINER RPC Functions
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.cast_contribution_vote(
  p_contribution_id uuid,
  p_voter_key text,
  p_vote_type text
)
RETURNS TABLE (
  contribution_id uuid,
  useful_count bigint,
  not_useful_count bigint,
  user_vote text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_voter_key text;
  v_existing_id uuid;
  v_existing_vote text;
  v_user_vote text;
BEGIN
  -- 1. Strict input validation
  IF p_contribution_id IS NULL THEN
    RAISE EXCEPTION 'contribution_id is required'
      USING ERRCODE = '22023';
  END IF;

  IF p_vote_type IS NULL OR p_vote_type NOT IN ('useful', 'notUseful') THEN
    RAISE EXCEPTION 'vote_type must be useful or notUseful'
      USING ERRCODE = '22023';
  END IF;

  v_voter_key := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_voter_key, '')));
  IF v_voter_key !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'voter_key must be a valid UUID'
      USING ERRCODE = '22023';
  END IF;

  -- 2. Verify target contribution exists
  IF NOT EXISTS (
    SELECT 1
    FROM public.contributions c
    WHERE c.id = p_contribution_id
  ) THEN
    RAISE EXCEPTION 'Contribution not found'
      USING ERRCODE = '23503';
  END IF;

  -- 3. Per-(contribution, voter_key) transaction advisory lock prevents
  --    unique-constraint race failures under simultaneous requests.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_contribution_id::text || ':' || v_voter_key, 0)
  );

  -- 4. Atomic insert / switch / toggle-off using fresh MVCC snapshot
  SELECT v.id, v.vote_type
    INTO v_existing_id, v_existing_vote
  FROM public.contribution_votes v
  WHERE v.contribution_id = p_contribution_id
    AND v.voter_key = v_voter_key;

  IF v_existing_id IS NULL THEN
    INSERT INTO public.contribution_votes (contribution_id, voter_key, vote_type)
    VALUES (p_contribution_id, v_voter_key, p_vote_type);
    v_user_vote := p_vote_type;
  ELSIF v_existing_vote = p_vote_type THEN
    DELETE FROM public.contribution_votes v
    WHERE v.id = v_existing_id;
    v_user_vote := NULL;
  ELSE
    UPDATE public.contribution_votes v
    SET vote_type = p_vote_type,
        updated_at = pg_catalog.now()
    WHERE v.id = v_existing_id;
    v_user_vote := p_vote_type;
  END IF;

  -- 5. Return authoritative counts aggregated directly from contribution_votes
  RETURN QUERY
  SELECT
    p_contribution_id,
    pg_catalog.count(v.id) FILTER (WHERE v.vote_type = 'useful')::bigint,
    pg_catalog.count(v.id) FILTER (WHERE v.vote_type = 'notUseful')::bigint,
    v_user_vote
  FROM public.contribution_votes v
  WHERE v.contribution_id = p_contribution_id;
END;
$$;

REVOKE ALL ON FUNCTION public.cast_contribution_vote(uuid, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cast_contribution_vote(uuid, text, text)
  TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_voter_votes(
  p_voter_key text
)
RETURNS TABLE (
  contribution_id uuid,
  vote_type text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_voter_key text;
BEGIN
  v_voter_key := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_voter_key, '')));

  IF v_voter_key !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT v.contribution_id, v.vote_type
  FROM public.contribution_votes v
  WHERE v.voter_key = v_voter_key;
END;
$$;

REVOKE ALL ON FUNCTION public.get_voter_votes(text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_voter_votes(text)
  TO anon, authenticated;

-- ============================================================================
-- VERIFICATION QUERIES (Run manually in Supabase SQL Editor after setup)
-- ============================================================================

/*
-- 1. Verify aggregate-view owner, options (security_invoker=false), and
--    underlying table privileges required by the view owner.
SELECT
  n.nspname AS schema_name,
  c.relname AS view_name,
  r.rolname AS view_owner,
  c.reloptions AS view_options,
  pg_catalog.has_table_privilege(r.oid, 'public.contributions', 'SELECT')
    AS owner_can_select_contributions,
  pg_catalog.has_table_privilege(r.oid, 'public.contribution_votes', 'SELECT')
    AS owner_can_select_votes,
  pg_catalog.has_table_privilege('anon', 'public.contribution_votes', 'SELECT')
    AS anon_can_select_votes
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
JOIN pg_catalog.pg_roles r ON r.oid = c.relowner
WHERE n.nspname = 'public'
  AND c.relname = 'contributions_with_counts';

-- 2. Verify view columns never expose voter_key or individual vote IDs.
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'contributions_with_counts'
ORDER BY ordinal_position;

-- 3. Verify column-level INSERT grants (id & created_at must NOT appear here).
SELECT grantee, column_name, privilege_type
FROM information_schema.role_column_grants
WHERE table_schema = 'public'
  AND table_name = 'contributions'
  AND grantee IN ('PUBLIC', 'anon', 'authenticated')
  AND privilege_type = 'INSERT'
ORDER BY grantee, column_name;

-- 4. Verify function execution privileges (PUBLIC must NOT have EXECUTE).
SELECT routine_name, grantee, privilege_type
FROM information_schema.routine_privileges
WHERE routine_schema = 'public'
  AND routine_name IN ('cast_contribution_vote', 'get_voter_votes')
ORDER BY routine_name, grantee;

-- 5. End-to-end anonymous flow inside rolled-back transaction:
BEGIN;
  SET LOCAL ROLE anon;

  INSERT INTO public.contributions
    (title, description, contributor_name, category, source_type, source_value)
  VALUES
    ('Test Stepwell Acoustics',
     'Layered stone steps reduce ambient temperature and carry sound clearly.',
     'Reviewer',
     'Architecture',
     'url',
     'https://example.org/stepwell-test');

  SELECT title, useful_count, not_useful_count
  FROM public.contributions_with_counts
  WHERE title = 'Test Stepwell Acoustics';

  SELECT * FROM public.cast_contribution_vote(
    (SELECT id FROM public.contributions WHERE title = 'Test Stepwell Acoustics' LIMIT 1),
    '11111111-1111-4111-8111-111111111111',
    'useful'
  );

  SELECT * FROM public.cast_contribution_vote(
    (SELECT id FROM public.contributions WHERE title = 'Test Stepwell Acoustics' LIMIT 1),
    '11111111-1111-4111-8111-111111111111',
    'notUseful'
  );

  SELECT * FROM public.get_voter_votes('11111111-1111-4111-8111-111111111111');

  SELECT * FROM public.cast_contribution_vote(
    (SELECT id FROM public.contributions WHERE title = 'Test Stepwell Acoustics' LIMIT 1),
    '11111111-1111-4111-8111-111111111111',
    'notUseful'
  );

  SELECT * FROM public.cast_contribution_vote(
    (SELECT id FROM public.contributions WHERE title = 'Test Stepwell Acoustics' LIMIT 1),
    '22222222-2222-4222-8222-222222222222',
    'useful'
  );

  SELECT title, useful_count, not_useful_count
  FROM public.contributions_with_counts
  WHERE title = 'Test Stepwell Acoustics';
ROLLBACK;

-- 6. Negative security checks (each MUST fail with permission/constraint error):
-- (a) Attempting to INSERT id or created_at as anon -> 42501 permission denied
-- (b) Inserting source_value = 'javascript:alert(1)' -> 23514 check violation
-- (c) UPDATE or DELETE on public.contributions as anon -> 42501 permission denied
-- (d) SELECT on public.contribution_votes as anon -> 42501 permission denied
-- (e) Duplicate (contribution_id, voter_key) direct insert as postgres -> 23505 unique_violation
*/
