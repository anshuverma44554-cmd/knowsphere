import { isSupabaseConfigured, supabase } from '../lib/supabaseClient.js';

/**
 * Normalizes a public_contribution_extractions row or Edge Function extraction
 * payload into a consistent frontend model.
 * Never fabricates missing fields or default scores.
 */
export function mapExtractionRow(row) {
  if (!row || typeof row !== 'object' || !row.contribution_id) return null;

  const confObj =
    row.confidence_estimate && typeof row.confidence_estimate === 'object'
      ? row.confidence_estimate
      : null;

  const rawLevel = confObj ? confObj.level : row.confidence_level;
  const rawScore = confObj ? confObj.score : row.confidence_score;
  const rawRationale = confObj ? confObj.rationale : row.confidence_rationale;

  const parsedScore =
    rawScore === null || rawScore === undefined || rawScore === ''
      ? null
      : Number(rawScore);

  const keyInsights = Array.isArray(row.key_insights)
    ? row.key_insights.filter((item) => typeof item === 'string' && item.trim())
    : [];

  const importantConcepts = Array.isArray(row.important_concepts)
    ? row.important_concepts.filter(
        (item) => typeof item === 'string' && item.trim()
      )
    : [];

  return {
    contributionId: String(row.contribution_id),
    structuredSummary:
      typeof row.structured_summary === 'string'
        ? row.structured_summary.trim()
        : '',
    keyInsights,
    importantConcepts,
    suggestedCategory:
      typeof row.suggested_category === 'string'
        ? row.suggested_category
        : null,
    // Model-generated estimate of input text clarity/completeness ONLY.
    confidenceEstimate: {
      level: typeof rawLevel === 'string' ? rawLevel : null,
      score: Number.isFinite(parsedScore) ? parsedScore : null,
      rationale: typeof rawRationale === 'string' ? rawRationale.trim() : '',
    },
    provider: typeof row.provider === 'string' ? row.provider : null,
    modelName: typeof row.model_name === 'string' ? row.model_name : null,
    promptVersion:
      typeof row.prompt_version === 'string' ? row.prompt_version : 'v1',
    createdAt: typeof row.created_at === 'string' ? row.created_at : null,
  };
}

/**
 * Friendly explanation when an extraction request fails or is not connected yet.
 */
export function getExtractionErrorLabel(status) {
  switch (status) {
    case 'not_configured':
      return 'AI Not Configured';
    case 'quota_exhausted':
      return 'Free-Tier Quota Reached';
    case 'rate_limited':
      return 'Rate Limit Reached';
    case 'in_progress':
      return 'Extraction In Progress';
    case 'retry_cooldown':
      return 'Retry Cooldown';
    case 'retry_limit_reached':
      return 'Attempt Limit Reached';
    case 'provider_timeout':
      return 'Request Timed Out';
    case 'invalid_model_output':
      return 'Invalid Output Rejected';
    case 'stale_claim':
      return 'Superseded Run';
    case 'not_found':
      return 'Entry Not Found';
    default:
      return 'Extraction Unavailable';
  }
}

/**
 * Fetches completed public AI extractions from the read-only view.
 * Gracefully degrades if Phase 5A migration has not been executed yet,
 * so the main knowledge archive continues working normally.
 */
export async function fetchPublicExtractions() {
  if (!isSupabaseConfigured || !supabase) {
    return { extractions: {}, error: null, unavailable: true };
  }

  try {
    const { data, error } = await supabase
      .from('public_contribution_extractions')
      .select(
        'contribution_id, structured_summary, key_insights, important_concepts, suggested_category, confidence_level, confidence_score, confidence_rationale, provider, model_name, prompt_version, created_at'
      );

    if (error) {
      const code = String(error.code ?? '');
      const msg = String(error.message ?? '').toLowerCase();
      const missingRelation =
        code === '42P01' ||
        code === 'PGRST205' ||
        msg.includes('public_contribution_extractions') ||
        msg.includes('does not exist') ||
        msg.includes('schema cache');

      if (missingRelation) {
        return { extractions: {}, error: null, unavailable: true };
      }

      return {
        extractions: {},
        error: error.message || 'Unable to load AI extractions.',
        unavailable: false,
      };
    }

    const map = {};
    if (Array.isArray(data)) {
      for (const row of data) {
        const mapped = mapExtractionRow(row);
        if (mapped) {
          map[mapped.contributionId] = mapped;
        }
      }
    }

    return { extractions: map, error: null, unavailable: false };
  } catch {
    return {
      extractions: {},
      error: 'Unable to load AI extractions.',
      unavailable: false,
    };
  }
}

/**
 * Parses non-2xx JSON error bodies returned by supabase.functions.invoke.
 */
async function extractFunctionError(error) {
  const ctx = error?.context;
  if (ctx && typeof ctx.json === 'function') {
    try {
      const cloned = typeof ctx.clone === 'function' ? ctx.clone() : ctx;
      const body = await cloned.json();
      if (body && typeof body === 'object') {
        const retryAfter = Number(body.retryAfterSeconds);
        return {
          status:
            typeof body.status === 'string' ? body.status : 'provider_error',
          message:
            typeof body.message === 'string'
              ? body.message
              : 'AI extraction request failed.',
          retryAfterSeconds:
            Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null,
        };
      }
    } catch {
      // Response body was not JSON; fall through to honest generic message.
    }
  }

  const name = String(error?.name ?? '');
  if (name === 'FunctionsFetchError') {
    return {
      status: 'not_configured',
      message:
        'The extract-knowledge Edge Function could not be reached. Verify it is deployed to Supabase.',
      retryAfterSeconds: null,
    };
  }

  if (name === 'FunctionsRelayError') {
    return {
      status: 'service_unavailable',
      message:
        'Supabase Edge Function relay returned an error. Please try again later.',
      retryAfterSeconds: null,
    };
  }

  return {
    status: 'provider_error',
    message:
      typeof error?.message === 'string' && error.message.trim()
        ? error.message.trim()
        : 'AI extraction could not be completed.',
    retryAfterSeconds: null,
  };
}

/**
 * Requests real AI extraction for a single contribution via the Supabase Edge
 * Function. Never simulates outputs or falls back to fake responses.
 */
export async function requestKnowledgeExtraction(contributionId) {
  if (!isSupabaseConfigured || !supabase) {
    return {
      extraction: null,
      cached: false,
      error: {
        status: 'not_configured',
        message:
          'Supabase is not configured. Connect .env.local and deploy the extract-knowledge function first.',
        retryAfterSeconds: null,
      },
    };
  }

  if (!contributionId || typeof contributionId !== 'string') {
    return {
      extraction: null,
      cached: false,
      error: {
        status: 'invalid_request',
        message: 'Select a valid contribution before running extraction.',
        retryAfterSeconds: null,
      },
    };
  }

  try {
    const { data, error } = await supabase.functions.invoke(
      'extract-knowledge',
      {
        body: { contributionId },
      }
    );

    if (error) {
      return {
        extraction: null,
        cached: false,
        error: await extractFunctionError(error),
      };
    }

    if (
      !data ||
      typeof data !== 'object' ||
      data.status !== 'completed' ||
      !data.extraction
    ) {
      return {
        extraction: null,
        cached: false,
        error: {
          status:
            data && typeof data.status === 'string'
              ? data.status
              : 'invalid_model_output',
          message:
            data && typeof data.message === 'string'
              ? data.message
              : 'The extraction service did not return a valid structured result.',
          retryAfterSeconds:
            data && Number.isFinite(Number(data.retryAfterSeconds))
              ? Number(data.retryAfterSeconds)
              : null,
        },
      };
    }

    const mapped = mapExtractionRow(data.extraction);
    if (!mapped) {
      return {
        extraction: null,
        cached: false,
        error: {
          status: 'invalid_model_output',
          message: 'Received an incomplete extraction payload.',
          retryAfterSeconds: null,
        },
      };
    }

    return {
      extraction: mapped,
      cached: Boolean(data.cached),
      error: null,
    };
  } catch {
    return {
      extraction: null,
      cached: false,
      error: {
        status: 'provider_error',
        message: 'Unable to contact the AI extraction endpoint.',
        retryAfterSeconds: null,
      },
    };
  }
}
