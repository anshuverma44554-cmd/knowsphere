import { useCallback, useMemo, useState } from 'react';
import { AIIntelligenceStudio } from './components/AIIntelligenceStudio.jsx';
import { ArchitectureHeroStage } from './components/ArchitectureHeroStage.jsx';
import { CaptureForm } from './components/CaptureForm.jsx';
import { CinematicIntro } from './components/CinematicIntro.jsx';
import { EntryDetailDrawer } from './components/EntryDetailDrawer.jsx';
import { KnowledgeArchive } from './components/KnowledgeArchive.jsx';
import { MagneticLink } from './components/MagneticLink.jsx';
import { ScrollProgressRail } from './components/ScrollProgressRail.jsx';
import { ThemeSwitch } from './components/ThemeSwitch.jsx';
import { useKnowledgeArchive } from './hooks/useKnowledgeArchive.js';
import { useScrollReveal } from './hooks/useScrollReveal.js';
import { getInitialIntroVariant, prefersReducedMotion } from './utils/intro.js';

const CONTRIBUTE_PRINCIPLES = [
  {
    num: '01',
    title: 'Clear Observation',
    desc: 'Write a focused title and concise description that captures what you saw, studied, or discovered.',
  },
  {
    num: '02',
    title: 'Named Attribution',
    desc: 'Every entry carries its contributor name so knowledge remains accountable and human-centred.',
  },
  {
    num: '03',
    title: 'Traceable Source',
    desc: 'Pair every claim with a working web link or clear archival citation others can independently verify.',
  },
];

const TRUST_PILLARS = [
  {
    num: '01',
    title: 'Original Contributor',
    desc: 'Human authorship stays attached to every record. Original titles and descriptions are never overwritten.',
    ai: false,
  },
  {
    num: '02',
    title: 'Source Reference',
    desc: 'Safe web links and archival citations sit directly inside every card, graph detail view, and AI comparison.',
    ai: false,
  },
  {
    num: '03',
    title: 'Community Feedback',
    desc: 'Open useful / not useful signals help readers surface practical knowledge while preventing inflated repeat clicks.',
    ai: false,
  },
  {
    num: '04',
    title: 'AI Insights Separated',
    desc: 'Model-generated summaries and confidence estimates are labeled clearly as estimates — never presented as verified fact.',
    ai: true,
  },
];

function BrandMark() {
  return (
    <svg
      className="site-brand__mark"
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="5"
        y="5"
        width="30"
        height="30"
        stroke="currentColor"
        strokeWidth="1.2"
        opacity="0.32"
      />
      <line
        x1="12"
        y1="26"
        x2="20"
        y2="13"
        stroke="var(--accent-primary)"
        strokeWidth="1.6"
      />
      <line
        x1="20"
        y1="13"
        x2="29"
        y2="24"
        stroke="currentColor"
        strokeWidth="1.4"
        opacity="0.72"
      />
      <line
        x1="12"
        y1="26"
        x2="29"
        y2="24"
        stroke="var(--accent-ai)"
        strokeWidth="1.2"
        opacity="0.82"
      />
      <circle cx="20" cy="13" r="2.7" fill="var(--accent-primary)" />
      <circle cx="12" cy="26" r="2.4" fill="currentColor" />
      <circle cx="29" cy="24" r="2.4" fill="var(--accent-ai)" />
    </svg>
  );
}

function App() {
  useScrollReveal();

  const {
    isConfigured,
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
    cooldownSeconds,
    addEntry,
    voteOnEntry,
    extractEntry,
    refresh,
  } = useKnowledgeArchive();

  const [introVariant, setIntroVariant] = useState(() => getInitialIntroVariant());
  const [introKey, setIntroKey] = useState(0);
  const [isSiteRevealed, setIsSiteRevealed] = useState(
    () => getInitialIntroVariant() === null
  );
  const [selectedEntryId, setSelectedEntryId] = useState(null);

  const selectedEntry = useMemo(
    () => entries.find((item) => item.id === selectedEntryId) ?? null,
    [entries, selectedEntryId]
  );

  // Real statistics computed strictly from fetched Supabase records
  const archiveStats = useMemo(() => {
    const categories = new Set();
    const contributors = new Set();
    let usefulVotes = 0;

    entries.forEach((entry) => {
      if (entry.category) categories.add(entry.category);
      if (entry.contributor) {
        contributors.add(entry.contributor.trim().toLowerCase());
      }
      usefulVotes += entry.feedback.useful;
    });

    return {
      entriesCount: entries.length,
      categoriesCount: categories.size,
      contributorsCount: contributors.size,
      usefulVotes,
    };
  }, [entries]);

  const showRealStats = isConfigured && !isLoading && !error;

  const handleBeginReveal = useCallback(() => {
    setIsSiteRevealed(true);
  }, []);

  const handleIntroComplete = useCallback(() => {
    setIntroVariant(null);
    setIsSiteRevealed(true);
  }, []);

  const handleReplayIntro = useCallback(() => {
    const nextVariant = prefersReducedMotion() ? 'reduced' : 'first';
    setIsSiteRevealed(false);
    setIntroKey((prev) => prev + 1);
    setIntroVariant(nextVariant);
  }, []);

  const handleSelectEntry = useCallback((entry) => {
    setSelectedEntryId(entry?.id ?? null);
  }, []);

  const handleCloseDrawer = useCallback(() => {
    setSelectedEntryId(null);
  }, []);

  return (
    <>
      {introVariant !== null && (
        <CinematicIntro
          key={introKey}
          variant={introVariant}
          onBeginReveal={handleBeginReveal}
          onComplete={handleIntroComplete}
        />
      )}

      <a className="skip-link" href="#main-content">
        Skip to content
      </a>

      <ScrollProgressRail />

      <div
        className={`app-shell ${isSiteRevealed ? 'is-revealed' : 'is-behind-intro'}`}
        id="top"
      >
        <header className="site-header">
          <div className="site-header__inner">
            <a className="site-brand" href="#top">
              <BrandMark />
              <span className="site-brand__text">
                <span className="site-brand__wordmark">KNOWSPHERE</span>
                <span className="site-brand__sub">Living Intelligence Network</span>
              </span>
            </a>

            <div className="site-header__right">
              <nav className="site-nav" aria-label="Primary navigation">
                <a className="site-nav__link" href="#explore">
                  Explore
                </a>
                <a className="site-nav__link site-nav__link--ai" href="#studio">
                  AI Studio
                </a>
                <a className="site-nav__link" href="#trust">
                  Trust
                </a>
                <a
                  className="site-nav__link site-nav__link--cta"
                  href="#contribute"
                >
                  Contribute
                </a>
              </nav>

              <ThemeSwitch />
            </div>
          </div>
        </header>

        <main className="app-main" id="main-content">
          {/* SECTION 1 — Full-Bleed Immersive Living 3D Hero */}
          <section className="hero-world" aria-labelledby="hero-title">
            {isSiteRevealed && (
              <ArchitectureHeroStage
                entries={entries}
                onSelectEntry={handleSelectEntry}
              />
            )}

            <div className="hero-world__inner">
              <div className="hero-world__copy">
                <p className="hero__eyebrow font-mono">
                  <span className="hero__eyebrow-dot" aria-hidden="true" />
                  The Living Intelligence Network
                </p>

                <h1 id="hero-title" className="hero__title">
                  Every piece of knowledge <em>connects</em> to something
                  bigger.
                </h1>

                <p className="hero__summary">
                  Discover human knowledge, explore connected ideas, and
                  contribute information that others can trace and learn from.
                </p>

                <div className="hero__actions">
                  <MagneticLink className="btn btn--primary" href="#explore">
                    Explore Knowledge
                  </MagneticLink>
                  <MagneticLink className="btn btn--secondary" href="#contribute">
                    Contribute Knowledge
                  </MagneticLink>
                </div>
              </div>
            </div>

            <div className="hero-world__footer">
              <dl className="hero__stats" aria-label="Live archive statistics">
                <div className="hero__stat">
                  <dt className="font-mono">Entries</dt>
                  <dd>{showRealStats ? archiveStats.entriesCount : '—'}</dd>
                </div>
                <div className="hero__stat">
                  <dt className="font-mono">Categories</dt>
                  <dd>{showRealStats ? archiveStats.categoriesCount : '—'}</dd>
                </div>
                <div className="hero__stat">
                  <dt className="font-mono">Contributors</dt>
                  <dd>{showRealStats ? archiveStats.contributorsCount : '—'}</dd>
                </div>
                <div className="hero__stat">
                  <dt className="font-mono">Useful Votes</dt>
                  <dd>{showRealStats ? archiveStats.usefulVotes : '—'}</dd>
                </div>
              </dl>

              <a className="scroll-cue font-mono" href="#explore">
                <span className="scroll-cue__line" aria-hidden="true" />
                <span>Scroll to explore</span>
              </a>
            </div>
          </section>

          {/* SECTION 2 — Interactive Knowledge Universe (Cards + Living Graph) */}
          <div className="band band--secondary">
            <div className="band__inner" data-reveal>
              <KnowledgeArchive
                isConfigured={isConfigured}
                entries={entries}
                votes={votes}
                isLoading={isLoading}
                pendingVotes={pendingVotes}
                error={error}
                actionError={actionError}
                onVote={voteOnEntry}
                onRefresh={refresh}
                onSelectEntry={handleSelectEntry}
              />
            </div>
          </div>

          {/* SECTION 3 — AI Intelligence Studio (Observatory Centerpiece) */}
          <div className="band band--studio">
            <div className="band__inner" data-reveal>
              <AIIntelligenceStudio
                entries={entries}
                extractions={extractions}
                extractionsUnavailable={extractionsUnavailable}
                pendingExtractions={pendingExtractions}
                extractionErrors={extractionErrors}
                onExtractEntry={extractEntry}
                onSelectEntry={handleSelectEntry}
              />
            </div>
          </div>

          {/* SECTION 4 — Contribution Studio */}
          <div className="band band--secondary">
            <div className="band__inner" data-reveal>
              <section
                className="section"
                id="contribute"
                aria-labelledby="contribute-heading"
              >
                <div className="contribute-layout">
                  <div className="contribute-aside">
                    <div className="section__header">
                      <span className="section__eyebrow font-mono">
                        Contribution Studio
                      </span>
                      <h2 id="contribute-heading" className="section__heading">
                        Add to the <em>living</em> record.
                      </h2>
                      <p className="section__note">
                        Every submission strengthens a shared, traceable body of
                        knowledge. Include your name and a clear source so
                        readers can verify and build upon your note.
                      </p>
                    </div>

                    <ol className="contribute-principles">
                      {CONTRIBUTE_PRINCIPLES.map((item) => (
                        <li key={item.num}>
                          <span className="contribute-principles__num">
                            {item.num}
                          </span>
                          <h3 className="contribute-principles__title">
                            {item.title}
                          </h3>
                          <p className="contribute-principles__desc">
                            {item.desc}
                          </p>
                        </li>
                      ))}
                    </ol>
                  </div>

                  <div className="contribute-main">
                    <CaptureForm
                      onSubmit={addEntry}
                      isConfigured={isConfigured}
                      isSubmitting={isSubmitting}
                      cooldownSeconds={cooldownSeconds}
                    />
                  </div>
                </div>
              </section>
            </div>
          </div>

          {/* SECTION 5 — Trust & Traceability (Editorial Manifesto) */}
          <div className="band band--canvas">
            <div className="band__inner" data-reveal>
              <section
                className="section"
                id="trust"
                aria-labelledby="trust-heading"
              >
                <div className="section__header">
                  <span className="section__eyebrow font-mono">
                    Trust &amp; Traceability
                  </span>
                  <h2 id="trust-heading" className="sr-only">
                    Trust and traceability principles
                  </h2>
                </div>

                <p className="trust-manifesto">
                  Every claim keeps its <span>origin</span>.
                </p>

                <div className="trust-grid">
                  {TRUST_PILLARS.map((pillar) => (
                    <article key={pillar.num} className="trust-item">
                      <span
                        className={`trust-item__index font-mono${pillar.ai ? ' trust-item__index--ai' : ''}`}
                      >
                        {pillar.num}
                      </span>
                      <h3 className="trust-item__title">{pillar.title}</h3>
                      <p className="trust-item__desc">{pillar.desc}</p>
                    </article>
                  ))}
                </div>
              </section>
            </div>
          </div>
        </main>

        {/* SECTION 6 — Memorable Architectural Footer */}
        <div className="band band--recessed">
          <div className="band__inner">
            <footer className="site-footer">
              <div className="site-footer__brand">
                <div className="site-footer__wordmark-row">
                  <BrandMark />
                  <span className="site-footer__wordmark">KNOWSPHERE</span>
                </div>
                <p className="site-footer__desc">
                  The Living Intelligence Network — a human-centred platform for
                  sourced, searchable, and traceable knowledge.
                </p>
              </div>

              <div className="site-footer__right">
                <nav className="site-footer__links font-mono" aria-label="Footer">
                  <a className="site-footer__link" href="#explore">
                    Explore
                  </a>
                  <a className="site-footer__link" href="#studio">
                    AI Studio
                  </a>
                  <a className="site-footer__link" href="#contribute">
                    Contribute
                  </a>
                  <a className="site-footer__link" href="#trust">
                    Trust
                  </a>
                  <button
                    type="button"
                    className="site-footer__link font-mono"
                    onClick={handleReplayIntro}
                  >
                    Replay intro
                  </button>
                </nav>
                <p className="site-footer__copy font-mono">
                  © 2026 KNOWSPHERE · Human Experience, Made Searchable and Traceable.
                </p>
              </div>
            </footer>
          </div>
          <div className="footer-monument" aria-hidden="true">
            KNOWSPHERE
          </div>
        </div>
      </div>

      {/* Accessible Entry Detail Slide-Over Drawer */}
      <EntryDetailDrawer
        entry={selectedEntry}
        userVote={selectedEntry ? (votes[selectedEntry.id] ?? null) : null}
        isVoting={selectedEntry ? Boolean(pendingVotes[selectedEntry.id]) : false}
        extraction={selectedEntry ? (extractions[selectedEntry.id] ?? null) : null}
        isExtracting={
          selectedEntry ? Boolean(pendingExtractions[selectedEntry.id]) : false
        }
        extractionError={
          selectedEntry ? (extractionErrors[selectedEntry.id] ?? null) : null
        }
        onExtractEntry={extractEntry}
        onVote={voteOnEntry}
        onClose={handleCloseDrawer}
      />
    </>
  );
}

export default App;
