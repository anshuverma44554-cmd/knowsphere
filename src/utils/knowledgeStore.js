/**
 * KNOWSPHERE — Shared Knowledge Archive Store (Supabase Free Tier)
 *
 * Keeps validation, URL safety checks, and Supabase queries/RPCs decoupled
 * from React UI components. There is deliberately NO localStorage fallback
 * for contributions or feedback counts.
 */

import { isSupabaseConfigured, supabase } from '../lib/supabaseClient.js';

export const KNOWLEDGE_CATEGORIES = Object.freeze([
  'Architecture',
  'Art & Design',
  'Culture',
  'Science',
  'Technology',
  'History',
  'Literature',
  'Other',
]);

export const SOURCE_TYPES = Object.freeze([
  { value: 'url', label: 'Web link (http/https)' },
  { value: 'reference', label: 'Book / archive / citation' },
]);

export const FIELD_LIMITS = Object.freeze({
  titleMin: 3,
  titleMax: 120,
  descriptionMin: 10,
  descriptionMax: 1200,
  contributorMin: 2,
  contributorMax: 80,
  sourceMin: 3,
  sourceMax: 300,
});

const UNCONFIGURED_ERROR =
  'Supabase is not configured. Copy .env.example to .env.local and add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.';

/**
 * Validates and returns a normalized http(s) URL string, or null if unsafe/invalid.
 */
export function normalizeSafeUrl(rawValue) {
  if (typeof rawValue !== 'string') return null;
  const trimmed = rawValue.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

export function validateContribution(draft) {
  const errors = {};
  const title = (draft?.title ?? '').trim();
  const description = (draft?.description ?? '').trim();
  const contributor = (draft?.contributor ?? '').trim();
  const category = (draft?.category ?? '').trim();
  const sourceType = draft?.sourceType === 'reference' ? 'reference' : 'url';
  const sourceValue = (draft?.sourceValue ?? '').trim();

  if (title.length < FIELD_LIMITS.titleMin) {
    errors.title = `Title must be at least ${FIELD_LIMITS.titleMin} characters.`;
  } else if (title.length > FIELD_LIMITS.titleMax) {
    errors.title = `Title must be ${FIELD_LIMITS.titleMax} characters or fewer.`;
  }

  if (description.length < FIELD_LIMITS.descriptionMin) {
    errors.description = `Description must be at least ${FIELD_LIMITS.descriptionMin} characters.`;
  } else if (description.length > FIELD_LIMITS.descriptionMax) {
    errors.description = `Description must be ${FIELD_LIMITS.descriptionMax} characters or fewer.`;
  }

  if (contributor.length < FIELD_LIMITS.contributorMin) {
    errors.contributor = `Contributor name must be at least ${FIELD_LIMITS.contributorMin} characters.`;
  } else if (contributor.length > FIELD_LIMITS.contributorMax) {
    errors.contributor = `Contributor name must be ${FIELD_LIMITS.contributorMax} characters or fewer.`;
  }

  if (!KNOWLEDGE_CATEGORIES.includes(category)) {
    errors.category = 'Select a valid category.';
  }

  if (sourceValue.length < FIELD_LIMITS.sourceMin) {
    errors.sourceValue = 'Provide a source URL or citation reference.';
  } else if (sourceValue.length > FIELD_LIMITS.sourceMax) {
    errors.sourceValue = `Source must be ${FIELD_LIMITS.sourceMax} characters or fewer.`;
  } else if (sourceType === 'url' && !normalizeSafeUrl(sourceValue)) {
    errors.sourceValue = 'Enter a valid http:// or https:// URL (or switch to citation).';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    sanitized: {
      title,
      description,
      contributor,
      category,
      sourceType,
      sourceValue:
        sourceType === 'url' ? normalizeSafeUrl(sourceValue) ?? sourceValue : sourceValue,
    },
  };
}

function mapContributionRow(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    contributor: row.contributor_name,
    category: row.category,
    sourceType: row.source_type === 'reference' ? 'reference' : 'url',
    sourceValue: row.source_value,
    createdAt: row.created_at,
    feedback: {
      useful: Number(row.useful_count ?? 0),
      notUseful: Number(row.not_useful_count ?? 0),
    },
  };
}

function formatSupabaseError(error, fallbackMessage) {
  if (!error) return fallbackMessage;
  if (typeof error.message === 'string' && error.message.trim()) {
    return error.message;
  }
  return fallbackMessage;
}

export async function fetchContributions() {
  if (!isSupabaseConfigured || !supabase) {
    return { entries: [], error: UNCONFIGURED_ERROR };
  }

  const { data, error } = await supabase
    .from('contributions_with_counts')
    .select(
      'id, title, description, contributor_name, category, source_type, source_value, created_at, useful_count, not_useful_count'
    )
    .order('created_at', { ascending: false });

  if (error) {
    return {
      entries: [],
      error: formatSupabaseError(error, 'Failed to load contributions from Supabase.'),
    };
  }

  return {
    entries: (data ?? []).map(mapContributionRow),
    error: null,
  };
}

export async function fetchMyVotes(voterKey) {
  if (!isSupabaseConfigured || !supabase || !voterKey) {
    return { votes: {}, error: null };
  }

  const { data, error } = await supabase.rpc('get_voter_votes', {
    p_voter_key: voterKey,
  });

  if (error) {
    return {
      votes: {},
      error: formatSupabaseError(error, 'Failed to load your previous feedback votes.'),
    };
  }

  const votes = {};
  (data ?? []).forEach((row) => {
    if (row.vote_type === 'useful' || row.vote_type === 'notUseful') {
      votes[row.contribution_id] = row.vote_type;
    }
  });

  return { votes, error: null };
}

/**
 * Inserts strictly the 6 allowed columns (id & created_at are server-generated).
 */
export async function createContribution(sanitized) {
  if (!isSupabaseConfigured || !supabase) {
    return { entry: null, error: UNCONFIGURED_ERROR };
  }

  const { data, error } = await supabase
    .from('contributions')
    .insert({
      title: sanitized.title,
      description: sanitized.description,
      contributor_name: sanitized.contributor,
      category: sanitized.category,
      source_type: sanitized.sourceType,
      source_value: sanitized.sourceValue,
    })
    .select(
      'id, title, description, contributor_name, category, source_type, source_value, created_at'
    )
    .single();

  if (error || !data) {
    return {
      entry: null,
      error: formatSupabaseError(error, 'Unable to save contribution to Supabase.'),
    };
  }

  return {
    entry: mapContributionRow({
      ...data,
      useful_count: 0,
      not_useful_count: 0,
    }),
    error: null,
  };
}

/**
 * Calls the concurrency-safe SECURITY DEFINER RPC. Database remains the
 * single authority for final counts and active vote state.
 */
export async function castContributionVote(contributionId, voterKey, voteType) {
  if (!isSupabaseConfigured || !supabase) {
    return { result: null, error: UNCONFIGURED_ERROR };
  }

  if (!voterKey) {
    return {
      result: null,
      error: 'Unable to initialize browser session key for feedback voting.',
    };
  }

  const { data, error } = await supabase.rpc('cast_contribution_vote', {
    p_contribution_id: contributionId,
    p_voter_key: voterKey,
    p_vote_type: voteType,
  });

  const row = Array.isArray(data) ? data[0] : data;
  if (error || !row) {
    return {
      result: null,
      error: formatSupabaseError(error, 'Unable to record your feedback vote.'),
    };
  }

  return {
    result: {
      contributionId: row.contribution_id,
      useful: Number(row.useful_count ?? 0),
      notUseful: Number(row.not_useful_count ?? 0),
      userVote: row.user_vote ?? null,
    },
    error: null,
  };
}

export function formatEntryDate(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Unknown date';

  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}
