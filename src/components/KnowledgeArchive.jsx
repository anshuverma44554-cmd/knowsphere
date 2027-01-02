import { useMemo, useState } from 'react';
import { KNOWLEDGE_CATEGORIES } from '../utils/knowledgeStore.js';
import { KnowledgeCard } from './KnowledgeCard.jsx';
import { KnowledgeGraph } from './KnowledgeGraph.jsx';
import './KnowledgeArchive.css';

export function KnowledgeArchive({
  isConfigured,
  entries,
  votes,
  isLoading,
  pendingVotes,
  error,
  actionError,
  onVote,
  onRefresh,
  onSelectEntry,
}) {
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('newest');
  const [viewMode, setViewMode] = useState('cards');

  const hasFilters = query.trim().length > 0 || categoryFilter !== 'ALL';

  const filteredEntries = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    const matches = entries.filter((entry) => {
      if (categoryFilter !== 'ALL' && entry.category !== categoryFilter) {
        return false;
      }

      if (!normalizedQuery) return true;

      return (
        entry.title.toLowerCase().includes(normalizedQuery) ||
        entry.description.toLowerCase().includes(normalizedQuery) ||
        entry.contributor.toLowerCase().includes(normalizedQuery) ||
        entry.category.toLowerCase().includes(normalizedQuery) ||
        entry.sourceValue.toLowerCase().includes(normalizedQuery)
      );
    });

    if (sortBy === 'useful') {
      return [...matches].sort((a, b) => {
        const diff = b.feedback.useful - a.feedback.useful;
        if (diff !== 0) return diff;
        return new Date(b.createdAt) - new Date(a.createdAt);
      });
    }

    return [...matches].sort(
      (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
    );
  }, [entries, query, categoryFilter, sortBy]);

  const clearFilters = () => {
    setQuery('');
    setCategoryFilter('ALL');
  };

  return (
    <section className="section" id="explore" aria-labelledby="explore-heading">
      <div className="section__header-row">
        <div className="section__header">
          <span className="section__eyebrow font-mono">Explore Knowledge</span>
          <h2 id="explore-heading" className="section__heading">
            Discover connected <em>entries</em>.
          </h2>
          <p className="section__note">
            Search the living archive as editorial cards or switch to the
            interactive network view grouped by category. Every entry preserves
            contributor attribution and traceable sources.
          </p>
        </div>

        {/* Cards / Knowledge Graph View Switcher */}
        <div className="view-toggle" role="group" aria-label="Archive view mode">
          <button
            type="button"
            className={`view-toggle__btn font-mono${viewMode === 'cards' ? ' is-active' : ''}`}
            aria-pressed={viewMode === 'cards'}
            onClick={() => setViewMode('cards')}
          >
            Cards
          </button>
          <button
            type="button"
            className={`view-toggle__btn font-mono${viewMode === 'graph' ? ' is-active' : ''}`}
            aria-pressed={viewMode === 'graph'}
            onClick={() => setViewMode('graph')}
          >
            Graph
          </button>
        </div>
      </div>

      {/* Search & Sort Row */}
      <div className="explore-controls">
        <div className="explore-search">
          <label htmlFor="ks-search" className="sr-only">
            Search entries
          </label>
          <input
            id="ks-search"
            type="search"
            className="explore-input"
            value={query}
            placeholder="Search topics, contributors, or sources"
            onChange={(e) => setQuery(e.target.value)}
            disabled={!isConfigured}
          />
          {query && (
            <button
              type="button"
              className="explore-search__clear"
              aria-label="Clear search"
              onClick={() => setQuery('')}
            >
              ×
            </button>
          )}
        </div>

        <div className="explore-sort">
          <label htmlFor="ks-sort" className="explore-sort__label font-mono">
            Sort
          </label>
          <select
            id="ks-sort"
            className="explore-input explore-select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            disabled={!isConfigured}
          >
            <option value="newest">Newest</option>
            <option value="useful">Most useful</option>
          </select>
        </div>
      </div>

      {/* Category Filter Chips (cleanly wraps on narrow viewports — no ugly scrollbar) */}
      <div
        className="explore-chips"
        role="group"
        aria-label="Filter by category"
      >
        <button
          type="button"
          className={`explore-chip${categoryFilter === 'ALL' ? ' is-active' : ''}`}
          aria-pressed={categoryFilter === 'ALL'}
          disabled={!isConfigured}
          onClick={() => setCategoryFilter('ALL')}
        >
          All
        </button>
        {KNOWLEDGE_CATEGORIES.map((category) => {
          const isActive = categoryFilter === category;
          return (
            <button
              key={category}
              type="button"
              className={`explore-chip${isActive ? ' is-active' : ''}`}
              aria-pressed={isActive}
              disabled={!isConfigured}
              onClick={() => setCategoryFilter(category)}
            >
              {category}
            </button>
          );
        })}
      </div>

      <div className="explore-status font-mono" aria-live="polite">
        <span>
          {isLoading
            ? 'Loading entries...'
            : `${filteredEntries.length} of ${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}`}
        </span>
        <div className="explore-status__actions">
          {hasFilters && (
            <button
              type="button"
              className="explore-text-btn font-mono"
              onClick={clearFilters}
            >
              Reset filters
            </button>
          )}
          {isConfigured && (
            <button
              type="button"
              className="explore-text-btn font-mono"
              onClick={onRefresh}
              disabled={isLoading}
            >
              Refresh
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <div className="explore-alert" role="alert">
          {actionError}
        </div>
      )}

      {!isConfigured ? (
        <div className="explore-empty">
          <h3 className="explore-empty__title">Archive temporarily unavailable.</h3>
          <p className="explore-empty__copy">
            The shared knowledge archive is not currently connected. Please
            check back shortly.
          </p>
        </div>
      ) : error ? (
        <div className="explore-empty" role="alert">
          <h3 className="explore-empty__title">Couldn&apos;t load entries right now.</h3>
          <p className="explore-empty__copy">{error}</p>
          <button
            type="button"
            className="btn btn--secondary"
            onClick={onRefresh}
          >
            Try again
          </button>
        </div>
      ) : isLoading ? (
        <div className="explore-empty" role="status">
          <h3 className="explore-empty__title">Loading entries...</h3>
          <p className="explore-empty__copy">
            Gathering the latest contributions from the archive.
          </p>
        </div>
      ) : entries.length === 0 ? (
        <div className="explore-empty">
          <h3 className="explore-empty__title">No entries shared yet.</h3>
          <p className="explore-empty__copy">
            Be the first to share an observation, research note, or cultural
            reference with a verifiable source.
          </p>
          <a href="#contribute" className="btn btn--primary">
            Contribute Knowledge
          </a>
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="explore-empty">
          <h3 className="explore-empty__title">No matching entries found.</h3>
          <p className="explore-empty__copy">
            Try another keyword or clear your selected category to browse the
            full archive.
          </p>
          <button
            type="button"
            className="btn btn--secondary"
            onClick={clearFilters}
          >
            Reset filters
          </button>
        </div>
      ) : viewMode === 'graph' ? (
        <KnowledgeGraph
          entries={filteredEntries}
          onSelectEntry={onSelectEntry}
        />
      ) : (
        <div className="explore-grid">
          {filteredEntries.map((entry) => (
            <KnowledgeCard
              key={entry.id}
              entry={entry}
              userVote={votes[entry.id] ?? null}
              isVoting={Boolean(pendingVotes[entry.id])}
              onVote={onVote}
              onInspect={onSelectEntry}
            />
          ))}
        </div>
      )}
    </section>
  );
}
