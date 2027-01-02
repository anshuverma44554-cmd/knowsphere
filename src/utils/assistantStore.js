/**
 * KNOWSPHERE — Grounded Knowledge Assistant Retrieval Layer (MVP)
 *
 * Performs deterministic keyword retrieval directly against the public
 * Supabase `contributions_with_counts` view and verifies every returned
 * citation ID against the retrieved database rows.
 *
 * IMPORTANT:
 * - Zero external AI / LLM calls are made in this phase.
 * - Zero synthesized answers or invented facts are produced.
 * - Authoritative titles, contributor names, and source references come
 *   strictly from Supabase rows.
 */

import { isSupabaseConfigured, supabase } from '../lib/supabaseClient.js';
import { normalizeSafeUrl } from './knowledgeStore.js';

const MAX_QUESTION_LENGTH = 300;
const MAX_SCAN_ROWS = 200;
const DEFAULT_MAX_RESULTS = 5;
const EXCERPT_MAX_LENGTH = 220;

const STOPWORDS = new Set([
  'a', 'an', 'and', 'any', 'appear', 'are', 'as', 'at', 'be', 'been', 'by',
  'can', 'contribution', 'contributions', 'do', 'does', 'entries', 'entry',
  'find', 'for', 'from', 'give', 'has', 'have', 'how', 'in', 'into', 'is',
  'it', 'list', 'me', 'more', 'most', 'not', 'of', 'on', 'or', 'our', 'please',
  'recent', 'related', 'show', 'some', 'tell', 'that', 'the', 'their', 'there',
  'these', 'this', 'those', 'to', 'us', 'was', 'we', 'were', 'what', 'when',
  'where', 'which', 'who', 'why', 'will', 'with', 'would', 'you', 'your',
  'about', 'across', 'all', 'also', 'discuss', 'explain', 'mention', 'mentioning',
  'relate', 'relating', 'summarize', 'summary', 'info', 'information', 'knowledge',
]);

const FIELD_WEIGHTS = Object.freeze({
  title: 4,
  category: 3,
  source_value: 2,
  contributor_name: 2,
  description: 1,
});

const FIELD_LABELS = Object.freeze({
  title: 'title',
  category: 'category',
  source_value: 'source',
  contributor_name: 'contributor',
  description: 'description',
});

/**
 * Extracts normalized, deduplicated meaningful search terms from a question.
 */
export function extractSearchTerms(question) {
  if (typeof question !== 'string') return [];

  const tokens = question
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2 && !STOPWORDS.has(token));

  return Array.from(new Set(tokens)).slice(0, 12);
}

/**
 * Returns a typed, user-friendly label for assistant retrieval errors.
 */
export function getAssistantErrorLabel(status) {
  switch (status) {
    case 'not_configured':
      return 'Archive Not Connected';
    case 'invalid_question':
      return 'Clarify Question';
    case 'query_failed':
      return 'Retrieval Failed';
    default:
      return 'Assistant Unavailable';
  }
}

function mapRowToEntry(row) {
  return {
    id: String(row.id),
    title: String(row.title ?? ''),
    description: String(row.description ?? ''),
    contributor: String(row.contributor_name ?? ''),
    category: String(row.category ?? ''),
    sourceType: row.source_type === 'reference' ? 'reference' : 'url',
    sourceValue: String(row.source_value ?? ''),
    createdAt: String(row.created_at ?? ''),
    feedback: {
      useful: Number(row.useful_count ?? 0),
      notUseful: Number(row.not_useful_count ?? 0),
    },
  };
}

function buildExcerpt(description) {
  const cleaned = String(description ?? '').replace(/\s+/g, ' ').trim();
  if (cleaned.length <= EXCERPT_MAX_LENGTH) return cleaned;
  return `${cleaned.slice(0, EXCERPT_MAX_LENGTH).trimEnd()}…`;
}

/**
 * Verifies every candidate citation ID against the exact retrieved database
 * snapshot and attaches ONLY authoritative database fields.
 * Never trusts or invents unverified IDs, URLs, titles, or contributor names.
 */
export function verifyCitations(candidates, retrievedRowsById) {
  if (!Array.isArray(candidates) || !(retrievedRowsById instanceof Map)) {
    return [];
  }

  const seenIds = new Set();
  const verified = [];

  for (const candidate of candidates) {
    const id = typeof candidate?.id === 'string' ? candidate.id : null;
    if (!id || seenIds.has(id) || !retrievedRowsById.has(id)) {
      continue;
    }

    const row = retrievedRowsById.get(id);
    const entry = mapRowToEntry(row);
    const safeUrl =
      entry.sourceType === 'url' ? normalizeSafeUrl(entry.sourceValue) : null;

    seenIds.add(id);
    verified.push({
      id: entry.id,
      entry,
      title: entry.title,
      contributor: entry.contributor,
      category: entry.category,
      sourceType: entry.sourceType,
      sourceValue: entry.sourceValue,
      safeUrl,
      createdAt: entry.createdAt,
      excerpt: buildExcerpt(entry.description),
      matchedTerms: Array.isArray(candidate.matchedTerms)
        ? candidate.matchedTerms
        : [],
      matchedFields: Array.isArray(candidate.matchedFields)
        ? candidate.matchedFields
        : [],
      score: Number.isFinite(Number(candidate.score))
        ? Number(candidate.score)
        : 0,
    });
  }

  return verified;
}

/**
 * Scores a contribution row deterministically against extracted search terms.
 * Returns null if zero terms match (no invented relevance).
 */
function scoreContributionRow(row, terms) {
  let score = 0;
  const matchedTerms = new Set();
  const matchedFields = new Set();

  const fieldTexts = {
    title: String(row.title ?? '').toLowerCase(),
    category: String(row.category ?? '').toLowerCase(),
    source_value: String(row.source_value ?? '').toLowerCase(),
    contributor_name: String(row.contributor_name ?? '').toLowerCase(),
    description: String(row.description ?? '').toLowerCase(),
  };

  for (const term of terms) {
    for (const [fieldKey, weight] of Object.entries(FIELD_WEIGHTS)) {
      if (fieldTexts[fieldKey].includes(term)) {
        score += weight;
        matchedTerms.add(term);
        matchedFields.add(FIELD_LABELS[fieldKey]);
      }
    }
  }

  if (score <= 0) return null;

  return {
    id: String(row.id),
    score,
    usefulCount: Number(row.useful_count ?? 0),
    createdAt: String(row.created_at ?? ''),
    matchedTerms: Array.from(matchedTerms),
    matchedFields: Array.from(matchedFields),
  };
}

/**
 * Retrieves matching contributions from Supabase for a user question.
 * Returns one of:
 * - { status: 'found', ... }
 * - { status: 'insufficient_knowledge', ... }
 * - { status: 'empty_archive', ... }
 * - { status: 'error', error: { status, message } }
 */
export async function retrieveKnowledgeForQuestion(
  question,
  { maxResults = DEFAULT_MAX_RESULTS } = {}
) {
  const trimmedQuery = typeof question === 'string' ? question.trim() : '';

  if (!trimmedQuery) {
    return {
      status: 'error',
      query: '',
      searchedTerms: [],
      totalScanned: 0,
      matchCount: 0,
      citations: [],
      note: '',
      error: {
        status: 'invalid_question',
        message: 'Enter a question or topic keyword to search the archive.',
      },
    };
  }

  if (trimmedQuery.length > MAX_QUESTION_LENGTH) {
    return {
      status: 'error',
      query: trimmedQuery.slice(0, MAX_QUESTION_LENGTH),
      searchedTerms: [],
      totalScanned: 0,
      matchCount: 0,
      citations: [],
      note: '',
      error: {
        status: 'invalid_question',
        message: `Keep your question under ${MAX_QUESTION_LENGTH} characters.`,
      },
    };
  }

  const terms = extractSearchTerms(trimmedQuery);
  if (terms.length === 0) {
    return {
      status: 'error',
      query: trimmedQuery,
      searchedTerms: [],
      totalScanned: 0,
      matchCount: 0,
      citations: [],
      note: '',
      error: {
        status: 'invalid_question',
        message:
          'Add at least one specific topic, category, contributor, or source keyword so the archive can be searched.',
      },
    };
  }

  if (!isSupabaseConfigured || !supabase) {
    return {
      status: 'error',
      query: trimmedQuery,
      searchedTerms: terms,
      totalScanned: 0,
      matchCount: 0,
      citations: [],
      note: '',
      error: {
        status: 'not_configured',
        message:
          'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local to search stored contributions.',
      },
    };
  }

  try {
    const { data, error } = await supabase
      .from('contributions_with_counts')
      .select(
        'id, title, description, contributor_name, category, source_type, source_value, created_at, useful_count, not_useful_count'
      )
      .order('created_at', { ascending: false })
      .limit(MAX_SCAN_ROWS);

    if (error) {
      return {
        status: 'error',
        query: trimmedQuery,
        searchedTerms: terms,
        totalScanned: 0,
        matchCount: 0,
        citations: [],
        note: '',
        error: {
          status: 'query_failed',
          message:
            typeof error.message === 'string' && error.message.trim()
              ? error.message.trim()
              : 'Could not retrieve contributions from Supabase.',
        },
      };
    }

    const rows = Array.isArray(data) ? data : [];
    if (rows.length === 0) {
      return {
        status: 'empty_archive',
        query: trimmedQuery,
        searchedTerms: terms,
        totalScanned: 0,
        matchCount: 0,
        citations: [],
        note: 'The community archive currently has no stored entries to search. Contribute an entry first to enable grounded retrieval.',
        error: null,
      };
    }

    const retrievedById = new Map();
    const rankedCandidates = [];

    for (const row of rows) {
      if (!row || typeof row.id !== 'string') continue;
      retrievedById.set(row.id, row);
      const scored = scoreContributionRow(row, terms);
      if (scored) {
        rankedCandidates.push(scored);
      }
    }

    rankedCandidates.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.usefulCount !== a.usefulCount) return b.usefulCount - a.usefulCount;
      return b.createdAt.localeCompare(a.createdAt);
    });

    const verifiedCitations = verifyCitations(
      rankedCandidates.slice(0, maxResults),
      retrievedById
    );

    if (verifiedCitations.length === 0) {
      return {
        status: 'insufficient_knowledge',
        query: trimmedQuery,
        searchedTerms: terms,
        totalScanned: rows.length,
        matchCount: 0,
        citations: [],
        note: `Searched ${rows.length} stored ${rows.length === 1 ? 'entry' : 'entries'} for "${terms.join('", "')}" and found no matching records. No answer or citation was generated.`,
        error: null,
      };
    }

    return {
      status: 'found',
      query: trimmedQuery,
      searchedTerms: terms,
      totalScanned: rows.length,
      matchCount: rankedCandidates.length,
      citations: verifiedCitations,
      note: 'Direct database retrieval only — no external AI model was called and no synthesized answer was generated. Showing verified source records from Supabase.',
      error: null,
    };
  } catch {
    return {
      status: 'error',
      query: trimmedQuery,
      searchedTerms: terms,
      totalScanned: 0,
      matchCount: 0,
      citations: [],
      note: '',
      error: {
        status: 'query_failed',
        message: 'Unexpected error while querying stored contributions.',
      },
    };
  }
}
