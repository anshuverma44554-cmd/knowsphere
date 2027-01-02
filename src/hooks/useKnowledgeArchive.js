import { useCallback, useEffect, useRef, useState } from 'react';
import { isSupabaseConfigured } from '../lib/supabaseClient.js';
import {
  fetchPublicExtractions,
  requestKnowledgeExtraction,
} from '../utils/extractionStore.js';
import {
  castContributionVote,
  createContribution,
  fetchContributions,
  fetchMyVotes,
  validateContribution,
} from '../utils/knowledgeStore.js';
import {
  getOrCreateVoterKey,
  getRemainingCooldownMs,
  recordSubmissionTimestamp,
} from '../utils/voterIdentity.js';

/**
 * Async React state hook over the shared Supabase knowledge archive.
 * Never falls back silently to localStorage for contributions or votes.
 */
export function useKnowledgeArchive() {
  const voterKeyRef = useRef(null);
  if (voterKeyRef.current === null) {
    voterKeyRef.current = getOrCreateVoterKey();
  }

  const [entries, setEntries] = useState([]);
  const [votes, setVotes] = useState({});
  const [extractions, setExtractions] = useState({});
  const [extractionsUnavailable, setExtractionsUnavailable] = useState(false);
  const [pendingExtractions, setPendingExtractions] = useState({});
  const [extractionErrors, setExtractionErrors] = useState({});
  const [isLoading, setIsLoading] = useState(isSupabaseConfigured);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pendingVotes, setPendingVotes] = useState({});
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [cooldownMs, setCooldownMs] = useState(() => getRemainingCooldownMs());

  // Tick down lightweight client-side submission cooldown (UX friction only)
  useEffect(() => {
    if (cooldownMs <= 0) return undefined;

    const timer = window.setInterval(() => {
      setCooldownMs(getRemainingCooldownMs());
    }, 1000);

    return () => window.clearInterval(timer);
  }, [cooldownMs > 0]);

  const refresh = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setIsLoading(false);
      setError(null);
      return;
    }

    setIsLoading(true);
    setError(null);

    const [entriesResult, votesResult, extractionsResult] = await Promise.all([
      fetchContributions(),
      fetchMyVotes(voterKeyRef.current),
      fetchPublicExtractions(),
    ]);

    if (entriesResult.error) {
      setError(entriesResult.error);
    } else {
      setEntries(entriesResult.entries);
    }

    if (votesResult.error) {
      setActionError(votesResult.error);
    } else {
      setVotes(votesResult.votes);
    }

    setExtractionsUnavailable(Boolean(extractionsResult.unavailable));
    if (!extractionsResult.error) {
      setExtractions(extractionsResult.extractions);
    }

    setIsLoading(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const addEntry = useCallback(
    async (draft) => {
      if (!isSupabaseConfigured) {
        return {
          ok: false,
          errors: {},
          serverError:
            'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local to publish entries.',
          entry: null,
        };
      }

      const remaining = getRemainingCooldownMs();
      if (remaining > 0) {
        setCooldownMs(remaining);
        const seconds = Math.ceil(remaining / 1000);
        return {
          ok: false,
          errors: {},
          serverError: `Please wait ${seconds}s before submitting another entry.`,
          entry: null,
        };
      }

      const validation = validateContribution(draft);
      if (!validation.isValid) {
        return { ok: false, errors: validation.errors, serverError: null, entry: null };
      }

      setIsSubmitting(true);
      setActionError(null);

      const { entry, error: submitError } = await createContribution(validation.sanitized);
      setIsSubmitting(false);

      if (submitError || !entry) {
        return {
          ok: false,
          errors: {},
          serverError: submitError || 'Could not save entry to Supabase.',
          entry: null,
        };
      }

      recordSubmissionTimestamp();
      setCooldownMs(getRemainingCooldownMs());
      setEntries((prev) => [entry, ...prev]);

      return { ok: true, errors: {}, serverError: null, entry };
    },
    []
  );

  const voteOnEntry = useCallback(async (entryId, voteKind) => {
    if (!isSupabaseConfigured) {
      setActionError('Supabase is not configured. Configure .env.local to vote.');
      return;
    }

    setPendingVotes((prev) => ({ ...prev, [entryId]: true }));
    setActionError(null);

    const { result, error: voteError } = await castContributionVote(
      entryId,
      voterKeyRef.current,
      voteKind
    );

    setPendingVotes((prev) => {
      const next = { ...prev };
      delete next[entryId];
      return next;
    });

    if (voteError || !result) {
      setActionError(voteError || 'Unable to record your feedback vote.');
      return;
    }

    // Database response is the single authority for counts and active vote state.
    setEntries((prev) =>
      prev.map((entry) =>
        entry.id === result.contributionId
          ? {
              ...entry,
              feedback: {
                useful: result.useful,
                notUseful: result.notUseful,
              },
            }
          : entry
      )
    );

    setVotes((prev) => {
      const next = { ...prev };
      if (result.userVote === 'useful' || result.userVote === 'notUseful') {
        next[result.contributionId] = result.userVote;
      } else {
        delete next[result.contributionId];
      }
      return next;
    });
  }, []);

  const extractEntry = useCallback(async (contributionId) => {
    if (!contributionId) return { ok: false, error: null };

    setPendingExtractions((prev) => ({ ...prev, [contributionId]: true }));
    setExtractionErrors((prev) => {
      if (!prev[contributionId]) return prev;
      const next = { ...prev };
      delete next[contributionId];
      return next;
    });

    const { extraction, error: extractError } =
      await requestKnowledgeExtraction(contributionId);

    setPendingExtractions((prev) => {
      const next = { ...prev };
      delete next[contributionId];
      return next;
    });

    if (extractError || !extraction) {
      setExtractionErrors((prev) => ({
        ...prev,
        [contributionId]: extractError || {
          status: 'provider_error',
          message: 'AI extraction could not be completed.',
          retryAfterSeconds: null,
        },
      }));
      return { ok: false, error: extractError };
    }

    setExtractionsUnavailable(false);
    setExtractions((prev) => ({
      ...prev,
      [extraction.contributionId]: extraction,
    }));

    return { ok: true, extraction, error: null };
  }, []);

  return {
    isConfigured: isSupabaseConfigured,
    entries,
    votes,
    extractions,
    extractionsUnavailable,
    pendingExtractions,
    extractionErrors,
    isLoading,
    isSubmitting,
    pendingVotes,
    error,
    actionError,
    cooldownSeconds: Math.ceil(cooldownMs / 1000),
    addEntry,
    voteOnEntry,
    extractEntry,
    refresh,
  };
}
