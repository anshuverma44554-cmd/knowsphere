-- ============================================================================
-- KNOWSPHERE — Forward Migration 003: Restore Safe Extraction Limits
-- Compatible with PostgreSQL 15+ (Supabase Free Tier).
--
-- Purpose:
--   Safely restores production extraction limits on EXISTING live databases
--   that previously applied migration 002 (or temporary testing overrides):
--     - Maximum attempts per contribution: 3 (CHECK attempt_count BETWEEN 1 AND 3)
--     - Retry cooldown after failed attempt: 60 seconds
--
-- Safety:
--   - Does NOT touch public.contributions, public.contribution_votes,
--     public.contributions_with_counts, cast_contribution_vote, or get_voter_votes.
--   - Does NOT delete any extraction rows or alter completed extraction payloads.
--   - Clamps any existing attempt_count > 3 down to 3 before restoring the
--     CHECK constraint so migration succeeds cleanly if test rows exist.
--   - Preserves SECURITY DEFINER, SET search_path = '', advisory locking,
--     post-lock clock_timestamp(), claim_token rotation, and service_role-only
--     EXECUTE grants.
--   - Idempotent: safe to run on both upgraded live databases and fresh setups.
--
-- DO NOT execute automatically from frontend code.
-- Run manually in the Supabase SQL Editor after review.
-- ============================================================================

BEGIN;

-- Ensure existing rows satisfy the restored 1..3 ceiling without deleting data.
-- Any previously failed test row with >3 attempts remains capped at 3.
UPDATE public.contribution_extractions
SET attempt_count = 3
WHERE attempt_count > 3;

ALTER TABLE public.contribution_extractions
  DROP CONSTRAINT IF EXISTS extractions_attempt_count_check;

ALTER TABLE public.contribution_extractions
  ADD CONSTRAINT extractions_attempt_count_check
  CHECK (attempt_count BETWEEN 1 AND 3);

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

-- Preserve strict least-privilege RPC execution grant (service_role ONLY)
REVOKE ALL ON FUNCTION public.claim_extraction_job(uuid, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_extraction_job(uuid, integer)
  TO service_role;

COMMIT;

-- ============================================================================
-- VERIFICATION QUERIES (Run manually after executing migration 003)
-- ============================================================================
/*
-- 1. Confirm CHECK constraint enforces attempt_count BETWEEN 1 AND 3.
SELECT conname, pg_catalog.pg_get_constraintdef(oid)
FROM pg_catalog.pg_constraint
WHERE conrelid = 'public.contribution_extractions'::regclass
  AND conname = 'extractions_attempt_count_check';

-- 2. Confirm claim_extraction_job is executable by service_role ONLY.
SELECT routine_name, grantee, privilege_type
FROM information_schema.routine_privileges
WHERE routine_schema = 'public'
  AND routine_name = 'claim_extraction_job'
ORDER BY grantee;

-- 3. Confirm no existing row violates the restored cap.
SELECT COUNT(*) AS rows_over_limit
FROM public.contribution_extractions
WHERE attempt_count > 3;
*/
