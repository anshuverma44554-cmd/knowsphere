-- ============================================================================
-- KNOWSPHERE — Phase 5A: Real AI Knowledge Extraction
-- Compatible with PostgreSQL 15+ (Supabase Free Tier).
--
-- Leaves public.contributions, public.contribution_votes,
-- public.contributions_with_counts, cast_contribution_vote, and
-- get_voter_votes completely untouched.
--
-- DO NOT execute automatically from frontend code.
-- Run manually in the Supabase SQL Editor after review.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Separate AI Extraction Storage (Original Contributions Immutable)
-- ----------------------------------------------------------------------------

CREATE TABLE public.contribution_extractions (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  contribution_id uuid NOT NULL UNIQUE
    REFERENCES public.contributions(id) ON DELETE CASCADE,

  -- Concurrency-safe job state machine + unique claim_token fencing
  status text NOT NULL DEFAULT 'processing',
  attempt_count integer NOT NULL DEFAULT 1,
  claim_token uuid,
  claimed_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  lease_expires_at timestamptz,
  error_code text,

  -- Structured AI extraction payload (populated strictly when status = 'completed')
  structured_summary text,
  key_insights jsonb,
  important_concepts jsonb,
  suggested_category text,
  -- Model-generated estimate of text clarity/completeness ONLY (NOT factual accuracy)
  confidence_level text,
  confidence_score numeric(3, 2),
  confidence_rationale text,

  -- Traceability metadata
  provider text,
  model_name text,
  prompt_version text NOT NULL DEFAULT 'v1',
  source_hash text,

  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),

  CONSTRAINT extractions_status_check
    CHECK (status IN ('processing', 'completed', 'failed')),
  CONSTRAINT extractions_attempt_count_check
    CHECK (attempt_count BETWEEN 1 AND 3),
  CONSTRAINT extractions_processing_requires_claim
    CHECK (
      status <> 'processing'
      OR (claim_token IS NOT NULL AND lease_expires_at IS NOT NULL)
    ),
  CONSTRAINT extractions_error_code_len
    CHECK (
      error_code IS NULL
      OR pg_catalog.char_length(pg_catalog.btrim(error_code)) BETWEEN 2 AND 60
    ),
  CONSTRAINT extractions_summary_len
    CHECK (
      structured_summary IS NULL
      OR pg_catalog.char_length(pg_catalog.btrim(structured_summary)) BETWEEN 10 AND 500
    ),
  CONSTRAINT extractions_insights_array
    CHECK (
      key_insights IS NULL OR (
        CASE
          WHEN pg_catalog.jsonb_typeof(key_insights) = 'array'
            THEN pg_catalog.jsonb_array_length(key_insights) BETWEEN 1 AND 5
          ELSE false
        END
      )
    ),
  CONSTRAINT extractions_concepts_array
    CHECK (
      important_concepts IS NULL OR (
        CASE
          WHEN pg_catalog.jsonb_typeof(important_concepts) = 'array'
            THEN pg_catalog.jsonb_array_length(important_concepts) BETWEEN 1 AND 8
          ELSE false
        END
      )
    ),
  CONSTRAINT extractions_suggested_category_check
    CHECK (
      suggested_category IS NULL OR suggested_category IN (
        'Architecture',
        'Art & Design',
        'Culture',
        'Science',
        'Technology',
        'History',
        'Literature',
        'Other'
      )
    ),
  CONSTRAINT extractions_confidence_level_check
    CHECK (confidence_level IS NULL OR confidence_level IN ('low', 'medium', 'high')),
  CONSTRAINT extractions_confidence_score_range
    CHECK (confidence_score IS NULL OR (confidence_score >= 0 AND confidence_score <= 1)),
  CONSTRAINT extractions_rationale_len
    CHECK (
      confidence_rationale IS NULL
      OR pg_catalog.char_length(pg_catalog.btrim(confidence_rationale)) BETWEEN 5 AND 280
    ),
  CONSTRAINT extractions_provider_len
    CHECK (provider IS NULL OR pg_catalog.char_length(pg_catalog.btrim(provider)) BETWEEN 2 AND 40),
  CONSTRAINT extractions_model_len
    CHECK (model_name IS NULL OR pg_catalog.char_length(pg_catalog.btrim(model_name)) BETWEEN 2 AND 80),
  CONSTRAINT extractions_source_hash_format
    CHECK (source_hash IS NULL OR source_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT extractions_completed_fields_required
    CHECK (
      status <> 'completed' OR (
        structured_summary IS NOT NULL
        AND key_insights IS NOT NULL
        AND important_concepts IS NOT NULL
        AND suggested_category IS NOT NULL
        AND confidence_level IS NOT NULL
        AND confidence_score IS NOT NULL
        AND confidence_rationale IS NOT NULL
        AND provider IS NOT NULL
        AND model_name IS NOT NULL
        AND source_hash IS NOT NULL
      )
    )
);

CREATE INDEX idx_extractions_status_lease
  ON public.contribution_extractions (status, lease_expires_at);

-- ----------------------------------------------------------------------------
-- 2. Database-Backed Rate-Limit Table (SHA-256 Hashed Keys Only — No Raw IPs)
-- ----------------------------------------------------------------------------

CREATE TABLE public.extraction_rate_limits (
  bucket_key text PRIMARY KEY,
  window_start timestamptz NOT NULL DEFAULT pg_catalog.now(),
  request_count integer NOT NULL DEFAULT 1,
  expires_at timestamptz NOT NULL,

  CONSTRAINT rate_limits_bucket_len
    CHECK (pg_catalog.char_length(pg_catalog.btrim(bucket_key)) BETWEEN 3 AND 128),
  CONSTRAINT rate_limits_count_check
    CHECK (request_count >= 1)
);

CREATE INDEX idx_rate_limits_expires_at
  ON public.extraction_rate_limits (expires_at);

-- ----------------------------------------------------------------------------
-- 3. RLS & Strict Least-Privilege Table Grants
-- ----------------------------------------------------------------------------

ALTER TABLE public.contribution_extractions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.extraction_rate_limits ENABLE ROW LEVEL SECURITY;

-- Zero direct access for public roles (no operational columns or claim_token exposed)
REVOKE ALL ON TABLE public.contribution_extractions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.contribution_extractions TO service_role;

REVOKE ALL ON TABLE public.extraction_rate_limits FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.extraction_rate_limits TO service_role;

GRANT SELECT ON TABLE public.contributions TO service_role;

-- ----------------------------------------------------------------------------
-- 4. Public Read-Only View (Completed Results Only — Never Operational Fields)
-- ----------------------------------------------------------------------------

CREATE VIEW public.public_contribution_extractions
WITH (security_invoker = false) AS
SELECT
  e.contribution_id,
  e.structured_summary,
  e.key_insights,
  e.important_concepts,
  e.suggested_category,
  e.confidence_level,
  e.confidence_score,
  e.confidence_rationale,
  e.provider,
  e.model_name,
  e.prompt_version,
  e.created_at
FROM public.contribution_extractions e
WHERE e.status = 'completed';

REVOKE ALL ON public.public_contribution_extractions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_contribution_extractions TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. service_role-Only Concurrency-Safe RPCs (with claim_token Fencing)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.claim_extraction_job(
  p_contribution_id uuid,
  p_lease_seconds integer DEFAULT 45
)
RETURNS TABLE (
  outcome text,
  claim_token uuid,
  retry_after_seconds integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz;
  v_lease_secs integer := GREATEST(15, LEAST(COALESCE(p_lease_seconds, 45), 120));
  v_existing public.contribution_extractions%ROWTYPE;
  v_new_token uuid;
  v_retry_secs integer;
BEGIN
  IF p_contribution_id IS NULL THEN
    RAISE EXCEPTION 'contribution_id is required'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.contributions c WHERE c.id = p_contribution_id
  ) THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::uuid, 0;
    RETURN;
  END IF;

  -- Per-contribution transaction advisory lock prevents concurrent duplicate claims
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('extract:' || p_contribution_id::text, 0)
  );

  v_now := pg_catalog.clock_timestamp();

  SELECT e.*
    INTO v_existing
  FROM public.contribution_extractions e
  WHERE e.contribution_id = p_contribution_id;

  IF NOT FOUND THEN
    v_new_token := pg_catalog.gen_random_uuid();
    INSERT INTO public.contribution_extractions (
      contribution_id,
      status,
      attempt_count,
      claim_token,
      claimed_at,
      lease_expires_at,
      error_code,
      updated_at
    ) VALUES (
      p_contribution_id,
      'processing',
      1,
      v_new_token,
      v_now,
      v_now + pg_catalog.make_interval(secs => v_lease_secs),
      NULL,
      v_now
    );
    RETURN QUERY SELECT 'claimed'::text, v_new_token, 0;
    RETURN;
  END IF;

  IF v_existing.status = 'completed' THEN
    RETURN QUERY SELECT 'already_completed'::text, NULL::uuid, 0;
    RETURN;
  END IF;

  IF v_existing.status = 'processing' AND v_existing.lease_expires_at > v_now THEN
    v_retry_secs := pg_catalog.ceil(
      EXTRACT(EPOCH FROM (v_existing.lease_expires_at - v_now))
    )::integer;
    RETURN QUERY SELECT 'in_progress'::text, NULL::uuid, GREATEST(1, v_retry_secs);
    RETURN;
  END IF;

  IF v_existing.attempt_count >= 3 THEN
    RETURN QUERY SELECT 'retry_limit_reached'::text, NULL::uuid, 0;
    RETURN;
  END IF;

  -- 60-second cooldown after a failed attempt before allowing another try
  IF v_existing.status = 'failed' AND v_existing.updated_at > (v_now - INTERVAL '60 seconds') THEN
    v_retry_secs := pg_catalog.ceil(
      EXTRACT(EPOCH FROM ((v_existing.updated_at + INTERVAL '60 seconds') - v_now))
    )::integer;
    RETURN QUERY SELECT 'retry_cooldown'::text, NULL::uuid, GREATEST(1, v_retry_secs);
    RETURN;
  END IF;

  -- Reclaim expired lease or retry eligible failed job with a fresh claim_token
  v_new_token := pg_catalog.gen_random_uuid();
  UPDATE public.contribution_extractions e
  SET status = 'processing',
      attempt_count = e.attempt_count + 1,
      claim_token = v_new_token,
      claimed_at = v_now,
      lease_expires_at = v_now + pg_catalog.make_interval(secs => v_lease_secs),
      error_code = NULL,
      updated_at = v_now
  WHERE e.id = v_existing.id;

  RETURN QUERY SELECT 'claimed'::text, v_new_token, 0;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_extraction_job(
  p_contribution_id uuid,
  p_claim_token uuid,
  p_structured_summary text,
  p_key_insights jsonb,
  p_important_concepts jsonb,
  p_suggested_category text,
  p_confidence_level text,
  p_confidence_score numeric,
  p_confidence_rationale text,
  p_provider text,
  p_model_name text,
  p_prompt_version text,
  p_source_hash text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_updated uuid;
BEGIN
  IF p_contribution_id IS NULL OR p_claim_token IS NULL THEN
    RETURN 'stale_claim';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('extract:' || p_contribution_id::text, 0)
  );

  -- Fencing check: ONLY the active lease holder with matching claim_token
  -- AND an unexpired lease may write completion data.
  UPDATE public.contribution_extractions e
  SET status = 'completed',
      claim_token = NULL,
      lease_expires_at = NULL,
      error_code = NULL,
      structured_summary = pg_catalog.btrim(p_structured_summary),
      key_insights = p_key_insights,
      important_concepts = p_important_concepts,
      suggested_category = p_suggested_category,
      confidence_level = p_confidence_level,
      confidence_score = p_confidence_score,
      confidence_rationale = pg_catalog.btrim(p_confidence_rationale),
      provider = pg_catalog.btrim(p_provider),
      model_name = pg_catalog.btrim(p_model_name),
      prompt_version = COALESCE(NULLIF(pg_catalog.btrim(p_prompt_version), ''), 'v1'),
      source_hash = pg_catalog.lower(pg_catalog.btrim(p_source_hash)),
      updated_at = pg_catalog.now()
  WHERE e.contribution_id = p_contribution_id
    AND e.claim_token = p_claim_token
    AND e.status = 'processing'
    AND e.lease_expires_at > pg_catalog.clock_timestamp()
  RETURNING e.id INTO v_updated;

  IF v_updated IS NULL THEN
    RETURN 'stale_claim';
  END IF;

  RETURN 'completed';
END;
$$;

CREATE OR REPLACE FUNCTION public.fail_extraction_job(
  p_contribution_id uuid,
  p_claim_token uuid,
  p_error_code text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_safe_error text := COALESCE(
    NULLIF(pg_catalog.left(pg_catalog.btrim(COALESCE(p_error_code, '')), 60), ''),
    'provider_error'
  );
  v_updated uuid;
BEGIN
  IF p_contribution_id IS NULL OR p_claim_token IS NULL THEN
    RETURN 'stale_claim';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('extract:' || p_contribution_id::text, 0)
  );

  -- Fencing check: stale or expired workers cannot clobber a newer claim or completed record
  UPDATE public.contribution_extractions e
  SET status = 'failed',
      claim_token = NULL,
      lease_expires_at = NULL,
      error_code = v_safe_error,
      updated_at = pg_catalog.now()
  WHERE e.contribution_id = p_contribution_id
    AND e.claim_token = p_claim_token
    AND e.status = 'processing'
    AND e.lease_expires_at > pg_catalog.clock_timestamp()
  RETURNING e.id INTO v_updated;

  IF v_updated IS NULL THEN
    RETURN 'stale_claim';
  END IF;

  RETURN 'failed';
END;
$$;

-- Releases a claim when an upstream configuration/auth error (401/403) occurs
-- so extraction attempts are NOT permanently consumed by misconfiguration.
CREATE OR REPLACE FUNCTION public.release_extraction_job(
  p_contribution_id uuid,
  p_claim_token uuid,
  p_error_code text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_safe_error text := COALESCE(
    NULLIF(pg_catalog.left(pg_catalog.btrim(COALESCE(p_error_code, '')), 60), ''),
    'provider_auth_error'
  );
  v_existing public.contribution_extractions%ROWTYPE;
BEGIN
  IF p_contribution_id IS NULL OR p_claim_token IS NULL THEN
    RETURN 'stale_claim';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('extract:' || p_contribution_id::text, 0)
  );

  SELECT e.*
    INTO v_existing
  FROM public.contribution_extractions e
  WHERE e.contribution_id = p_contribution_id
    AND e.claim_token = p_claim_token
    AND e.status = 'processing'
    AND e.lease_expires_at > pg_catalog.clock_timestamp();

  IF NOT FOUND THEN
    RETURN 'stale_claim';
  END IF;

  IF v_existing.attempt_count <= 1 THEN
    -- First attempt never reached a usable provider response: remove row cleanly
    -- so attempt_count stays 1..3 compliant and zero attempts are consumed.
    DELETE FROM public.contribution_extractions e
    WHERE e.id = v_existing.id;
  ELSE
    -- Roll back attempt_count by 1 while retaining failed state + cooldown window.
    UPDATE public.contribution_extractions e
    SET status = 'failed',
        attempt_count = e.attempt_count - 1,
        claim_token = NULL,
        lease_expires_at = NULL,
        error_code = v_safe_error,
        updated_at = pg_catalog.now()
    WHERE e.id = v_existing.id;
  END IF;

  RETURN 'released';
END;
$$;

CREATE OR REPLACE FUNCTION public.check_extraction_rate_limit(
  p_bucket_key text,
  p_max_requests integer,
  p_window_seconds integer
)
RETURNS TABLE (
  allowed boolean,
  retry_after_seconds integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := pg_catalog.now();
  v_window_secs integer := GREATEST(60, LEAST(COALESCE(p_window_seconds, 3600), 86400));
  v_max_req integer := GREATEST(1, LEAST(COALESCE(p_max_requests, 5), 500));
  v_row public.extraction_rate_limits%ROWTYPE;
BEGIN
  IF p_bucket_key IS NULL OR pg_catalog.char_length(pg_catalog.btrim(p_bucket_key)) < 3 THEN
    RAISE EXCEPTION 'bucket_key is invalid'
      USING ERRCODE = '22023';
  END IF;

  -- Opportunistic cleanup of expired buckets (>24h past expiration)
  DELETE FROM public.extraction_rate_limits r
  WHERE r.expires_at < (v_now - INTERVAL '24 hours');

  INSERT INTO public.extraction_rate_limits (bucket_key, window_start, request_count, expires_at)
  VALUES (
    p_bucket_key,
    v_now,
    1,
    v_now + pg_catalog.make_interval(secs => v_window_secs)
  )
  ON CONFLICT (bucket_key) DO UPDATE
  SET
    request_count = CASE
      WHEN public.extraction_rate_limits.expires_at <= v_now THEN 1
      ELSE public.extraction_rate_limits.request_count + 1
    END,
    window_start = CASE
      WHEN public.extraction_rate_limits.expires_at <= v_now THEN v_now
      ELSE public.extraction_rate_limits.window_start
    END,
    expires_at = CASE
      WHEN public.extraction_rate_limits.expires_at <= v_now
        THEN v_now + pg_catalog.make_interval(secs => v_window_secs)
      ELSE public.extraction_rate_limits.expires_at
    END
  RETURNING * INTO v_row;

  IF v_row.request_count > v_max_req THEN
    RETURN QUERY SELECT
      false,
      GREATEST(
        1,
        pg_catalog.ceil(EXTRACT(EPOCH FROM (v_row.expires_at - v_now)))::integer
      );
    RETURN;
  END IF;

  RETURN QUERY SELECT true, 0;
END;
$$;

-- Explicit least-privilege RPC execution grants (service_role ONLY)
REVOKE ALL ON FUNCTION public.claim_extraction_job(uuid, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_extraction_job(uuid, integer)
  TO service_role;

REVOKE ALL ON FUNCTION public.complete_extraction_job(
  uuid, uuid, text, jsonb, jsonb, text, text, numeric, text, text, text, text, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_extraction_job(
  uuid, uuid, text, jsonb, jsonb, text, text, numeric, text, text, text, text, text
) TO service_role;

REVOKE ALL ON FUNCTION public.fail_extraction_job(uuid, uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fail_extraction_job(uuid, uuid, text)
  TO service_role;

REVOKE ALL ON FUNCTION public.release_extraction_job(uuid, uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_extraction_job(uuid, uuid, text)
  TO service_role;

REVOKE ALL ON FUNCTION public.check_extraction_rate_limit(text, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_extraction_rate_limit(text, integer, integer)
  TO service_role;

COMMIT;

-- ============================================================================
-- VERIFICATION QUERIES (Run manually after executing migration)
-- ============================================================================
/*
-- 1. Confirm public_contribution_extractions exposes ONLY safe completed fields
--    (no id, status, claim_token, attempt_count, lease_expires_at, error_code, source_hash).
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'public_contribution_extractions'
ORDER BY ordinal_position;

-- 2. Confirm view owner, security_invoker=false, and anon denied raw tables.
SELECT
  n.nspname,
  c.relname,
  r.rolname AS view_owner,
  c.reloptions,
  pg_catalog.has_table_privilege(r.oid, 'public.contribution_extractions', 'SELECT') AS owner_select,
  pg_catalog.has_table_privilege('anon', 'public.contribution_extractions', 'SELECT') AS anon_raw_select,
  pg_catalog.has_table_privilege('anon', 'public.extraction_rate_limits', 'SELECT') AS anon_rl_select
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
JOIN pg_catalog.pg_roles r ON r.oid = c.relowner
WHERE n.nspname = 'public' AND c.relname = 'public_contribution_extractions';

-- 3. Confirm ALL extraction RPCs are executable by service_role ONLY.
SELECT routine_name, grantee, privilege_type
FROM information_schema.routine_privileges
WHERE routine_schema = 'public'
  AND routine_name IN (
    'claim_extraction_job',
    'complete_extraction_job',
    'fail_extraction_job',
    'release_extraction_job',
    'check_extraction_rate_limit'
  )
ORDER BY routine_name, grantee;
*/
