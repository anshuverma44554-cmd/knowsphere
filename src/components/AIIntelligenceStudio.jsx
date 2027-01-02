import { useEffect, useRef, useState } from 'react';
import {
  getAssistantErrorLabel,
  retrieveKnowledgeForQuestion,
} from '../utils/assistantStore.js';
import { getExtractionErrorLabel } from '../utils/extractionStore.js';
import { normalizeSafeUrl } from '../utils/knowledgeStore.js';
import './AIIntelligenceStudio.css';

const SUGGESTED_QUESTIONS = [
  'Find contributions related to architecture or design.',
  'What entries discuss technology or science?',
  'Which entries mention history, culture, or literature?',
];

const NON_RETRYABLE_STATUSES = new Set(['retry_limit_reached', 'not_found']);

export function AIIntelligenceStudio({
  entries,
  extractions = {},
  extractionsUnavailable = false,
  pendingExtractions = {},
  extractionErrors = {},
  onExtractEntry,
  onSelectEntry,
}) {
  const [activeTab, setActiveTab] = useState('extraction');
  const [selectedEntryId, setSelectedEntryId] = useState('');
  const [question, setQuestion] = useState('');
  const [assistantLoading, setAssistantLoading] = useState(false);
  const [assistantResult, setAssistantResult] = useState(null);
  const [assistantError, setAssistantError] = useState(null);
  const assistantReqIdRef = useRef(0);

  // Keep selected entry aligned with actual stored entries
  useEffect(() => {
    if (entries.length === 0) {
      if (selectedEntryId) setSelectedEntryId('');
      return;
    }
    const stillExists = entries.some((entry) => entry.id === selectedEntryId);
    if (!stillExists) {
      setSelectedEntryId(entries[0].id);
    }
  }, [entries, selectedEntryId]);

  const selectedEntry =
    entries.find((entry) => entry.id === selectedEntryId) ?? null;

  const selectedExtraction = selectedEntry
    ? (extractions[selectedEntry.id] ?? null)
    : null;
  const isExtracting = selectedEntry
    ? Boolean(pendingExtractions[selectedEntry.id])
    : false;
  const selectedError = selectedEntry
    ? (extractionErrors[selectedEntry.id] ?? null)
    : null;

  const completedCount = Object.keys(extractions).length;
  const studioStatusLabel =
    activeTab === 'assistant'
      ? assistantLoading
        ? 'Searching Archive…'
        : 'Retrieval Mode · No External AI'
      : isExtracting
        ? 'Extracting Insights…'
        : selectedError?.status === 'not_configured' || extractionsUnavailable
          ? 'Extraction Not Connected'
          : completedCount > 0
            ? `${completedCount} ${completedCount === 1 ? 'Extraction' : 'Extractions'} Stored`
            : 'Extraction Ready · On Demand';

  const canRetry =
    Boolean(selectedError) && !NON_RETRYABLE_STATUSES.has(selectedError.status);

  const safeHref =
    selectedEntry?.sourceType === 'url'
      ? normalizeSafeUrl(selectedEntry.sourceValue)
      : null;

  const handleExtractClick = () => {
    if (!selectedEntry || !onExtractEntry || isExtracting) return;
    onExtractEntry(selectedEntry.id);
  };

  const runAssistantSearch = async (rawQuery) => {
    const reqId = ++assistantReqIdRef.current;
    setAssistantLoading(true);
    setAssistantError(null);
    setAssistantResult(null);

    const response = await retrieveKnowledgeForQuestion(rawQuery);
    if (reqId !== assistantReqIdRef.current) return;

    setAssistantLoading(false);
    if (response.status === 'error') {
      setAssistantError(response.error);
      return;
    }

    setAssistantResult(response);
  };

  const handleAskSubmit = (event) => {
    event.preventDefault();
    if (assistantLoading) return;
    runAssistantSearch(question);
  };

  return (
    <section className="section" id="studio" aria-labelledby="studio-heading">
      <div className="section__header-row">
        <div className="section__header">
          <span className="section__eyebrow section__eyebrow--ai font-mono">
            AI Intelligence Studio
          </span>
          <h2 id="studio-heading" className="section__heading">
            Structured insight, <em>kept</em> separate from source.
          </h2>
          <p className="section__note">
            Two dedicated capabilities designed to organize and query community
            knowledge — visually isolated from original human contributions so
            provenance is never blurred.
          </p>
        </div>

        <div className="studio-status font-mono" role="status">
          <span
            className={`studio-status__dot${isExtracting || assistantLoading ? ' is-pulsing' : ''}`}
            aria-hidden="true"
          />
          <span>{studioStatusLabel}</span>
        </div>
      </div>

      <div className="studio-shell">
        {/* Studio Capability Tabs */}
        <div
          className="studio-tabs"
          role="tablist"
          aria-label="AI Intelligence Studio capabilities"
        >
          <button
            type="button"
            role="tab"
            id="tab-extraction"
            aria-selected={activeTab === 'extraction'}
            aria-controls="panel-extraction"
            className={`studio-tab${activeTab === 'extraction' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('extraction')}
          >
            <span className="studio-tab__index font-mono">A</span>
            <span>Knowledge Extraction</span>
          </button>

          <button
            type="button"
            role="tab"
            id="tab-assistant"
            aria-selected={activeTab === 'assistant'}
            aria-controls="panel-assistant"
            className={`studio-tab${activeTab === 'assistant' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('assistant')}
          >
            <span className="studio-tab__index font-mono">B</span>
            <span>Knowledge Assistant</span>
          </button>
        </div>

        {/* Capability A — AI Knowledge Extraction */}
        {activeTab === 'extraction' && (
          <div
            id="panel-extraction"
            role="tabpanel"
            aria-labelledby="tab-extraction"
            className="studio-panel studio-panel--split"
          >
            {/* Left: Original Human Source (Teal border, untouched) */}
            <div className="studio-pane studio-pane--human">
              <div className="studio-pane__head">
                <span className="studio-tag studio-tag--human font-mono">
                  Original Human Entry
                </span>
              </div>

              {entries.length === 0 ? (
                <div className="studio-empty">
                  <p className="studio-empty__title">No entries available to inspect.</p>
                  <p className="studio-empty__copy">
                    Publish a contribution below to preview how original source
                    text remains cleanly separated from future AI extraction.
                  </p>
                  <a href="#contribute" className="btn btn--secondary">
                    Contribute Knowledge
                  </a>
                </div>
              ) : (
                <>
                  <div className="studio-field">
                    <label
                      htmlFor="studio-entry-select"
                      className="studio-field__label font-mono"
                    >
                      Select Stored Entry
                    </label>
                    <select
                      id="studio-entry-select"
                      className="studio-select"
                      value={selectedEntryId}
                      onChange={(e) => setSelectedEntryId(e.target.value)}
                    >
                      {entries.map((entry) => (
                        <option key={entry.id} value={entry.id}>
                          {entry.title} ({entry.category})
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedEntry && (
                    <article className="studio-source-card">
                      <span className="studio-source-card__cat font-mono">
                        {selectedEntry.category}
                      </span>
                      <h3 className="studio-source-card__title">
                        {selectedEntry.title}
                      </h3>
                      <p className="studio-source-card__desc">
                        {selectedEntry.description}
                      </p>
                      <dl className="studio-source-card__trace">
                        <div>
                          <dt className="font-mono">Contributor</dt>
                          <dd>{selectedEntry.contributor}</dd>
                        </div>
                        <div>
                          <dt className="font-mono">Source</dt>
                          <dd>
                            {safeHref ? (
                              <a
                                href={safeHref}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                {safeHref} ↗
                              </a>
                            ) : (
                              selectedEntry.sourceValue
                            )}
                          </dd>
                        </div>
                      </dl>
                    </article>
                  )}
                </>
              )}
            </div>

            {/* Center: Visual Transformation Conduit */}
            <div className="studio-conduit" aria-hidden="true">
              <span className="studio-conduit__line" />
              <ol className="studio-conduit__steps font-mono">
                <li>Read</li>
                <li>Ground</li>
                <li>Structure</li>
                <li>Isolate</li>
              </ol>
              <span className="studio-conduit__pulse" />
            </div>

            {/* Right: Strictly Separated AI Output Schema (Real states only) */}
            <div className="studio-pane studio-pane--ai">
              <div className="studio-pane__head">
                <span className="studio-tag studio-tag--ai font-mono">
                  {selectedExtraction
                    ? 'AI-Generated Layer'
                    : isExtracting
                      ? 'AI-Generated Layer · Processing'
                      : 'AI-Generated Layer · Separate from Source'}
                </span>
                {selectedExtraction && (
                  <span className="studio-model-badge font-mono">
                    {selectedExtraction.provider || 'ai'}
                    {selectedExtraction.modelName
                      ? ` · ${selectedExtraction.modelName}`
                      : ''}
                  </span>
                )}
              </div>

              {isExtracting && (
                <div className="studio-notice" role="status" aria-live="polite">
                  <strong>Analyzing stored contribution text…</strong> Source
                  URLs are never fetched, and the original human entry stays
                  unchanged.
                </div>
              )}

              {!isExtracting && selectedError && (
                <div
                  className="studio-notice studio-notice--error"
                  role="alert"
                  aria-live="polite"
                >
                  <strong>
                    {getExtractionErrorLabel(selectedError.status)}.
                  </strong>{' '}
                  {selectedError.message}
                  {selectedError.retryAfterSeconds
                    ? ` (Wait ~${selectedError.retryAfterSeconds}s.)`
                    : ''}
                </div>
              )}

              {!isExtracting && selectedExtraction ? (
                <div className="studio-output" aria-live="polite">
                  <dl className="studio-slots">
                    <div className="studio-slot">
                      <dt className="font-mono">Structured Summary</dt>
                      <dd className="studio-slot__value">
                        {selectedExtraction.structuredSummary}
                      </dd>
                    </div>

                    <div className="studio-slot">
                      <dt className="font-mono">Key Insights</dt>
                      <dd className="studio-slot__value">
                        <ul className="studio-insights-list">
                          {selectedExtraction.keyInsights.map((insight, idx) => (
                            <li key={`${idx}-${insight.slice(0, 24)}`}>
                              {insight}
                            </li>
                          ))}
                        </ul>
                      </dd>
                    </div>

                    <div className="studio-slot">
                      <dt className="font-mono">Important Concepts</dt>
                      <dd className="studio-slot__value">
                        <div className="studio-concepts">
                          {selectedExtraction.importantConcepts.map((concept) => (
                            <span
                              key={concept}
                              className="studio-concept-chip font-mono"
                            >
                              {concept}
                            </span>
                          ))}
                        </div>
                      </dd>
                    </div>

                    <div className="studio-slot">
                      <dt className="font-mono">Suggested Category</dt>
                      <dd className="studio-slot__value">
                        <span>{selectedExtraction.suggestedCategory}</span>
                        {selectedEntry &&
                          selectedExtraction.suggestedCategory &&
                          selectedExtraction.suggestedCategory !==
                            selectedEntry.category && (
                            <span className="studio-cat-note">
                              {' '}
                              (Differs from contributor&rsquo;s &ldquo;
                              {selectedEntry.category}&rdquo; — original kept
                              unchanged)
                            </span>
                          )}
                      </dd>
                    </div>

                    <div className="studio-slot">
                      <dt className="font-mono">
                        Confidence Estimate ·{' '}
                        {selectedExtraction.confidenceEstimate.level || 'unrated'}
                        {selectedExtraction.confidenceEstimate.score !== null
                          ? ` (${Math.round(
                              selectedExtraction.confidenceEstimate.score * 100
                            )}%)`
                          : ''}
                      </dt>
                      <dd className="studio-slot__value">
                        <p className="studio-confidence-rationale">
                          {selectedExtraction.confidenceEstimate.rationale}
                        </p>
                        <p className="studio-disclaimer">
                          Model-generated estimate of input text clarity and
                          completeness — <strong>not</strong> verified factual
                          accuracy or source verification.
                        </p>
                      </dd>
                    </div>
                  </dl>
                </div>
              ) : (
                !isExtracting && (
                  <>
                    {!selectedError && (
                      <div className="studio-notice" role="status">
                        {extractionsUnavailable ? (
                          <>
                            <strong>Extraction backend is not set up yet.</strong>{' '}
                            Apply the database migration and deploy the
                            extract-knowledge Edge Function with a free-tier
                            Gemini API key. No results are simulated.
                          </>
                        ) : (
                          <>
                            <strong>Ready when you request it.</strong> Click
                            Extract Insights to run real structured extraction on
                            the stored contribution text. Nothing is simulated,
                            and original human records are never modified.
                          </>
                        )}
                      </div>
                    )}

                    <dl className="studio-slots">
                      <div className="studio-slot">
                        <dt className="font-mono">Structured Summary</dt>
                        <dd>Generated strictly from the stored title and description</dd>
                      </div>
                      <div className="studio-slot">
                        <dt className="font-mono">Key Insights</dt>
                        <dd>1–5 concise points grounded in the submitted text</dd>
                      </div>
                      <div className="studio-slot">
                        <dt className="font-mono">Important Concepts</dt>
                        <dd>Short concept phrases extracted without adding outside facts</dd>
                      </div>
                      <div className="studio-slot">
                        <dt className="font-mono">Suggested Category</dt>
                        <dd>
                          Displayed as a suggestion only — never overwrites
                          contributor choice
                        </dd>
                      </div>
                      <div className="studio-slot">
                        <dt className="font-mono">Confidence Estimate</dt>
                        <dd>
                          Model-generated estimate of input clarity — not verified
                          factual accuracy
                        </dd>
                      </div>
                    </dl>
                  </>
                )
              )}

              {!selectedExtraction && (
                <button
                  type="button"
                  className="btn btn--ai"
                  disabled={
                    !selectedEntry ||
                    !onExtractEntry ||
                    isExtracting ||
                    (Boolean(selectedError) && !canRetry)
                  }
                  onClick={handleExtractClick}
                >
                  {isExtracting
                    ? 'Extracting Insights…'
                    : canRetry
                      ? 'Retry Extraction'
                      : selectedError?.status === 'retry_limit_reached'
                        ? 'Attempt Limit Reached'
                        : 'Extract Insights'}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Capability B — AI Knowledge Assistant (Grounded Retrieval MVP) */}
        {activeTab === 'assistant' && (
          <div
            id="panel-assistant"
            role="tabpanel"
            aria-labelledby="tab-assistant"
            className="studio-panel studio-panel--assistant"
          >
            <div className="studio-notice" role="status">
              <strong>Database-grounded retrieval only.</strong> No external AI
              model is connected to this tab yet, so no answers are synthesized
              or simulated. Queries search stored Supabase contributions and
              return verified source citations only — or state clearly when
              knowledge is insufficient.
            </div>

            <form className="assistant-form" onSubmit={handleAskSubmit}>
              <label
                htmlFor="studio-question"
                className="studio-field__label font-mono"
              >
                Search Across {entries.length}{' '}
                {entries.length === 1 ? 'Stored Entry' : 'Stored Entries'}
              </label>

              <div className="assistant-input-row">
                <input
                  id="studio-question"
                  type="text"
                  className="assistant-input"
                  value={question}
                  maxLength={300}
                  disabled={assistantLoading}
                  placeholder="Ask using topic, category, contributor, or source keywords..."
                  onChange={(e) => {
                    setQuestion(e.target.value);
                    if (assistantResult) setAssistantResult(null);
                    if (assistantError) setAssistantError(null);
                  }}
                />
                <button
                  type="submit"
                  className="btn btn--ai"
                  disabled={!question.trim() || assistantLoading}
                >
                  {assistantLoading ? 'Searching…' : 'Search Archive'}
                </button>
              </div>
            </form>

            <div className="assistant-suggestions" aria-label="Example questions">
              {SUGGESTED_QUESTIONS.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  className="assistant-chip"
                  disabled={assistantLoading}
                  onClick={() => {
                    setQuestion(sample);
                    runAssistantSearch(sample);
                  }}
                >
                  {sample}
                </button>
              ))}
            </div>

            <div
              className={`assistant-output${
                assistantError
                  ? ' assistant-output--error'
                  : assistantResult?.status === 'insufficient_knowledge'
                    ? ' assistant-output--insufficient'
                    : ''
              }`}
              aria-live="polite"
            >
              {assistantLoading ? (
                <>
                  <span className="studio-tag studio-tag--ai font-mono">
                    Retrieving Sources
                  </span>
                  <p className="assistant-output__copy">
                    Checking stored Supabase contributions for verified keyword
                    matches…
                  </p>
                </>
              ) : assistantError ? (
                <>
                  <span className="studio-tag assistant-tag--error font-mono">
                    {getAssistantErrorLabel(assistantError.status)}
                  </span>
                  <p className="assistant-output__copy" role="alert">
                    {assistantError.message}
                  </p>
                  {assistantError.status === 'query_failed' && (
                    <button
                      type="button"
                      className="btn btn--secondary"
                      onClick={() => runAssistantSearch(question)}
                    >
                      Retry Search
                    </button>
                  )}
                </>
              ) : assistantResult?.status === 'empty_archive' ? (
                <>
                  <span className="studio-tag studio-tag--human font-mono">
                    Archive Empty
                  </span>
                  <p className="assistant-output__query">
                    &ldquo;{assistantResult.query}&rdquo;
                  </p>
                  <p className="assistant-output__copy">
                    {assistantResult.note}
                  </p>
                  <a href="#contribute" className="btn btn--secondary">
                    Contribute Knowledge
                  </a>
                </>
              ) : assistantResult?.status === 'insufficient_knowledge' ? (
                <>
                  <span className="studio-tag studio-tag--ai font-mono">
                    Insufficient Knowledge
                  </span>
                  <p className="assistant-output__query">
                    &ldquo;{assistantResult.query}&rdquo;
                  </p>
                  <p className="assistant-output__copy">
                    {assistantResult.note}
                  </p>
                  <div className="assistant-meta font-mono">
                    <span>Terms checked: {assistantResult.searchedTerms.join(', ')}</span>
                    <span>Records scanned: {assistantResult.totalScanned}</span>
                  </div>
                </>
              ) : assistantResult?.status === 'found' ? (
                <div className="assistant-results">
                  <div className="assistant-results__head">
                    <span className="studio-tag studio-tag--human font-mono">
                      Verified Retrieval · No AI Synthesis
                    </span>
                    <span className="assistant-results__stats font-mono">
                      Showing {assistantResult.citations.length} of{' '}
                      {assistantResult.matchCount} matching (scanned{' '}
                      {assistantResult.totalScanned})
                    </span>
                  </div>

                  <p className="assistant-output__query">
                    &ldquo;{assistantResult.query}&rdquo;
                  </p>
                  <p className="assistant-output__note">
                    {assistantResult.note}
                  </p>

                  <ol className="assistant-citations">
                    {assistantResult.citations.map((citation, idx) => (
                      <li key={citation.id} className="assistant-citation">
                        <div className="assistant-citation__meta font-mono">
                          <span className="assistant-citation__index">
                            [{idx + 1}]
                          </span>
                          <span className="assistant-citation__cat">
                            {citation.category}
                          </span>
                          {citation.matchedFields.length > 0 && (
                            <span className="assistant-citation__match">
                              Matched: {citation.matchedFields.join(', ')}
                            </span>
                          )}
                        </div>

                        <h3 className="assistant-citation__title">
                          {citation.title}
                        </h3>
                        <p className="assistant-citation__excerpt">
                          {citation.excerpt}
                        </p>

                        <dl className="assistant-citation__trace">
                          <div>
                            <dt className="font-mono">Contributor</dt>
                            <dd>{citation.contributor}</dd>
                          </div>
                          <div>
                            <dt className="font-mono">
                              {citation.sourceType === 'url'
                                ? 'Source Link'
                                : 'Citation'}
                            </dt>
                            <dd>
                              {citation.safeUrl ? (
                                <a
                                  href={citation.safeUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  {citation.safeUrl} ↗
                                </a>
                              ) : (
                                citation.sourceValue
                              )}
                            </dd>
                          </div>
                        </dl>

                        <div className="assistant-citation__actions">
                          {citation.matchedTerms.length > 0 && (
                            <span className="assistant-citation__terms font-mono">
                              Terms: {citation.matchedTerms.join(', ')}
                            </span>
                          )}
                          {onSelectEntry && (
                            <button
                              type="button"
                              className="assistant-open-btn font-mono"
                              onClick={() => onSelectEntry(citation.entry)}
                            >
                              Open Entry Details →
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              ) : (
                <p className="assistant-output__placeholder">
                  Enter a question or choose a prompt above to retrieve matching
                  contributions with verified contributor names and source
                  references directly from Supabase.
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
