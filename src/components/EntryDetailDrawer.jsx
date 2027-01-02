import { useEffect } from 'react';
import { getExtractionErrorLabel } from '../utils/extractionStore.js';
import { formatEntryDate, normalizeSafeUrl } from '../utils/knowledgeStore.js';
import './EntryDetailDrawer.css';

const NON_RETRYABLE_STATUSES = new Set(['retry_limit_reached', 'not_found']);

export function EntryDetailDrawer({
  entry,
  userVote,
  isVoting,
  extraction = null,
  isExtracting = false,
  extractionError = null,
  onExtractEntry,
  onVote,
  onClose,
}) {
  useEffect(() => {
    if (!entry) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [entry, onClose]);

  if (!entry) return null;

  const safeHref =
    entry.sourceType === 'url' ? normalizeSafeUrl(entry.sourceValue) : null;

  return (
    <div className="drawer-backdrop" onClick={onClose} role="presentation">
      <aside
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-entry-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="drawer__header">
          <span className="drawer__badge font-mono">
            Original Human Contribution
          </span>
          <button
            type="button"
            className="drawer__close font-mono"
            aria-label="Close entry details"
            onClick={onClose}
          >
            Close ×
          </button>
        </header>

        <div className="drawer__body">
          <div className="drawer__meta font-mono">
            <span className="drawer__category">{entry.category}</span>
            <time dateTime={entry.createdAt}>{formatEntryDate(entry.createdAt)}</time>
          </div>

          <h2 id="drawer-entry-title" className="drawer__title">
            {entry.title}
          </h2>

          <p className="drawer__desc">{entry.description}</p>

          <dl className="drawer__trace">
            <div className="drawer__trace-row">
              <dt className="font-mono">Contributor</dt>
              <dd>{entry.contributor}</dd>
            </div>
            <div className="drawer__trace-row">
              <dt className="font-mono">
                {entry.sourceType === 'url' ? 'Source Link' : 'Citation'}
              </dt>
              <dd>
                {safeHref ? (
                  <a
                    href={safeHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="drawer__source-link"
                  >
                    {safeHref} <span aria-hidden="true">↗</span>
                  </a>
                ) : (
                  <span>{entry.sourceValue}</span>
                )}
              </dd>
            </div>
          </dl>

          <div className="drawer__feedback">
            <span className="drawer__feedback-label">Was this entry useful?</span>
            <div className="drawer__feedback-actions">
              <button
                type="button"
                className={`ks-vote-btn ks-vote-btn--useful${userVote === 'useful' ? ' is-active' : ''}`}
                aria-pressed={userVote === 'useful'}
                disabled={isVoting}
                onClick={() => onVote(entry.id, 'useful')}
              >
                <span>Useful</span>
                <span className="ks-vote-btn__count font-mono">
                  {entry.feedback.useful}
                </span>
              </button>
              <button
                type="button"
                className={`ks-vote-btn ks-vote-btn--not-useful${userVote === 'notUseful' ? ' is-active' : ''}`}
                aria-pressed={userVote === 'notUseful'}
                disabled={isVoting}
                onClick={() => onVote(entry.id, 'notUseful')}
              >
                <span>Not useful</span>
                <span className="ks-vote-btn__count font-mono">
                  {entry.feedback.notUseful}
                </span>
              </button>
            </div>
          </div>

          {/* Strictly separated AI Extraction slot — real data or honest state */}
          <div className="drawer__ai-slot">
            <div className="drawer__ai-head">
              <span className="drawer__ai-label font-mono">
                {extraction ? 'AI-Generated Insights' : 'AI Insights'}
              </span>
              {extraction?.provider && (
                <span className="drawer__ai-model font-mono">
                  {extraction.provider}
                  {extraction.modelName ? ` · ${extraction.modelName}` : ''}
                </span>
              )}
            </div>

            {isExtracting ? (
              <p className="drawer__ai-note" role="status" aria-live="polite">
                Extracting structured insights from the stored text. The
                original human contribution above stays unchanged.
              </p>
            ) : extraction ? (
              <div className="drawer__ai-content">
                <p className="drawer__ai-summary">
                  {extraction.structuredSummary}
                </p>

                {extraction.keyInsights.length > 0 && (
                  <ul className="drawer__ai-list">
                    {extraction.keyInsights.map((insight, idx) => (
                      <li key={`${idx}-${insight.slice(0, 20)}`}>{insight}</li>
                    ))}
                  </ul>
                )}

                {extraction.importantConcepts.length > 0 && (
                  <div className="drawer__ai-concepts">
                    {extraction.importantConcepts.map((concept) => (
                      <span
                        key={concept}
                        className="drawer__ai-chip font-mono"
                      >
                        {concept}
                      </span>
                    ))}
                  </div>
                )}

                {extraction.suggestedCategory && (
                  <p className="drawer__ai-meta font-mono">
                    Suggested category: {extraction.suggestedCategory}
                    {extraction.suggestedCategory !== entry.category
                      ? ` (original: ${entry.category})`
                      : ''}
                  </p>
                )}

                <p className="drawer__ai-disclaimer">
                  Confidence:{' '}
                  <strong>
                    {extraction.confidenceEstimate.level || 'unrated'}
                    {extraction.confidenceEstimate.score !== null
                      ? ` (${Math.round(
                          extraction.confidenceEstimate.score * 100
                        )}%)`
                      : ''}
                  </strong>
                  {extraction.confidenceEstimate.rationale
                    ? ` — ${extraction.confidenceEstimate.rationale}`
                    : ''}
                  . Model-generated estimate of text clarity, not verified
                  factual accuracy.
                </p>
              </div>
            ) : (
              <>
                {extractionError ? (
                  <p className="drawer__ai-error" role="alert">
                    <strong>
                      {getExtractionErrorLabel(extractionError.status)}.
                    </strong>{' '}
                    {extractionError.message}
                  </p>
                ) : (
                  <p className="drawer__ai-note">
                    No AI extraction has been generated for this entry yet.
                    Original human text and source details above remain
                    unchanged.
                  </p>
                )}

                {onExtractEntry && (
                  <button
                    type="button"
                    className="btn btn--ai drawer__ai-btn"
                    disabled={
                      Boolean(extractionError) &&
                      NON_RETRYABLE_STATUSES.has(extractionError.status)
                    }
                    onClick={() => onExtractEntry(entry.id)}
                  >
                    {extractionError ? 'Retry Extraction' : 'Extract Insights'}
                  </button>
                )}
              </>
            )}

            <a href="#studio" className="drawer__ai-link font-mono" onClick={onClose}>
              Open AI Intelligence Studio →
            </a>
          </div>
        </div>
      </aside>
    </div>
  );
}
