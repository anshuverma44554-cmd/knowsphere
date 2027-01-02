import { formatEntryDate, normalizeSafeUrl } from '../utils/knowledgeStore.js';
import './KnowledgeCard.css';

function formatReadableSourceLabel(safeUrl) {
  try {
    const parsed = new URL(safeUrl);
    const host = parsed.hostname.replace(/^www\./, '');
    const path = parsed.pathname === '/' ? '' : parsed.pathname;
    const combined = `${host}${path}`;
    return combined.length > 44 ? `${combined.slice(0, 42)}…` : combined;
  } catch {
    return safeUrl;
  }
}

export function KnowledgeCard({ entry, userVote, isVoting, onVote, onInspect }) {
  const safeHref =
    entry.sourceType === 'url' ? normalizeSafeUrl(entry.sourceValue) : null;

  return (
    <article className="ks-card">
      <header className="ks-card__meta font-mono">
        <span className="ks-card__category">{entry.category}</span>
        <div className="ks-card__meta-right">
          <time dateTime={entry.createdAt}>{formatEntryDate(entry.createdAt)}</time>
          {onInspect && (
            <button
              type="button"
              className="ks-card__inspect font-mono"
              onClick={() => onInspect(entry)}
            >
              Details →
            </button>
          )}
        </div>
      </header>

      <div className="ks-card__body">
        <h3 className="ks-card__title">
          {onInspect ? (
            <button
              type="button"
              className="ks-card__title-btn"
              onClick={() => onInspect(entry)}
            >
              {entry.title}
            </button>
          ) : (
            entry.title
          )}
        </h3>
        <p className="ks-card__desc">{entry.description}</p>
      </div>

      {/* Original Human Attribution & Source Traceability */}
      <dl className="ks-card__trace">
        <div className="ks-card__trace-row">
          <dt className="font-mono">Shared by</dt>
          <dd>{entry.contributor}</dd>
        </div>
        <div className="ks-card__trace-row">
          <dt className="font-mono">Source</dt>
          <dd>
            {safeHref ? (
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="ks-card__source-link"
                title={safeHref}
              >
                {formatReadableSourceLabel(safeHref)}
                <span aria-hidden="true"> ↗</span>
              </a>
            ) : (
              <span>{entry.sourceValue}</span>
            )}
          </dd>
        </div>
      </dl>

      {/* Community Feedback */}
      <footer className="ks-card__footer">
        <span className="ks-card__feedback-label">
          {isVoting ? 'Updating…' : 'Was this useful?'}
        </span>
        <div
          className="ks-card__feedback-actions"
          role="group"
          aria-label={`Feedback for ${entry.title}`}
        >
          <button
            type="button"
            className={`ks-vote-btn ks-vote-btn--useful${userVote === 'useful' ? ' is-active' : ''}`}
            aria-pressed={userVote === 'useful'}
            disabled={isVoting}
            onClick={() => onVote(entry.id, 'useful')}
          >
            <span>Useful</span>
            <span className="ks-vote-btn__count font-mono">{entry.feedback.useful}</span>
          </button>

          <button
            type="button"
            className={`ks-vote-btn ks-vote-btn--not-useful${userVote === 'notUseful' ? ' is-active' : ''}`}
            aria-pressed={userVote === 'notUseful'}
            disabled={isVoting}
            onClick={() => onVote(entry.id, 'notUseful')}
          >
            <span>Not useful</span>
            <span className="ks-vote-btn__count font-mono">{entry.feedback.notUseful}</span>
          </button>
        </div>
      </footer>
    </article>
  );
}
