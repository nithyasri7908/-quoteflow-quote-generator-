import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  Copy,
  Database,
  Info,
  Loader2,
  Moon,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import { API_ENDPOINTS } from './config/api';
import type {
  QuoteHistoryResponse,
  QuoteRecord,
  QuoteStatsResponse,
  RandomQuoteResponse,
} from './types/quote';

type ThemeMode = 'light' | 'dark';

interface FeedbackBanner {
  type: 'success' | 'info' | 'error';
  text: string;
}

function formatDateTime(isoString: string | null): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

function formatShortDate(isoString: string | null): string {
  if (!isoString) return 'No quotes yet';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'No quotes yet';
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

async function copyTextWithFallback(text: string): Promise<boolean> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea copy
    }
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    if (typeof window === 'undefined') return 'light';
    const saved = window.localStorage.getItem('quoteflow-theme');
    if (saved === 'dark' || saved === 'light') return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  const [featuredQuote, setFeaturedQuote] = useState<QuoteRecord | null>(null);
  const [history, setHistory] = useState<QuoteRecord[]>([]);
  const [stats, setStats] = useState<QuoteStatsResponse>({
    total_unique_quotes: 0,
    displayed_history_count: 0,
    latest_quote_date: null,
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);
  const [copiedId, setCopiedId] = useState<number | 'featured' | null>(null);

  const feedbackTimerRef = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    window.localStorage.setItem('quoteflow-theme', theme);
  }, [theme]);

  const showFeedback = useCallback((next: FeedbackBanner, autoClearMs = 4500) => {
    setFeedback(next);
    if (feedbackTimerRef.current) {
      window.clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
    if (autoClearMs > 0) {
      feedbackTimerRef.current = window.setTimeout(() => {
        setFeedback(null);
      }, autoClearMs);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const fetchHistoryAndStats = useCallback(async (query = '') => {
    const historyUrl = query.trim()
      ? `${API_ENDPOINTS.history}?q=${encodeURIComponent(query.trim())}`
      : API_ENDPOINTS.history;

    const [historyRes, statsRes] = await Promise.all([
      fetch(historyUrl, { headers: { Accept: 'application/json' } }),
      fetch(API_ENDPOINTS.stats, { headers: { Accept: 'application/json' } }),
    ]);

    if (!historyRes.ok || !statsRes.ok) {
      throw new Error('Unable to communicate with the QUOTEFLOW backend.');
    }

    const historyData = (await historyRes.json()) as QuoteHistoryResponse;
    const statsData = (await statsRes.json()) as QuoteStatsResponse;

    setHistory(Array.isArray(historyData.quotes) ? historyData.quotes : []);
    setStats(statsData);

    return historyData.quotes;
  }, []);

  const handleGenerateQuote = useCallback(async () => {
    if (isGenerating) return;
    setIsGenerating(true);

    try {
      const response = await fetch(API_ENDPOINTS.randomQuote, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });

      const data = (await response.json().catch(() => ({}))) as Partial<RandomQuoteResponse> & {
        error?: string;
      };

      if (!response.ok || !data.quote) {
        throw new Error(data.error || 'Unable to fetch a new quote right now. Please try again.');
      }

      setFeaturedQuote(data.quote);

      if (data.is_duplicate) {
        showFeedback({
          type: 'info',
          text: 'Already in your history — displaying the original saved quote.',
        });
      } else {
        showFeedback({
          type: 'success',
          text: 'New unique quote saved to your SQLite history.',
        });
      }

      try {
        await fetchHistoryAndStats(searchQuery);
      } catch {
        // Keep previously loaded history visible if refresh fails
      }
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to fetch a new quote right now. Please try again.';
      showFeedback(
        {
          type: 'error',
          text: message,
        },
        6000,
      );
    } finally {
      setIsGenerating(false);
    }
  }, [fetchHistoryAndStats, isGenerating, searchQuery, showFeedback]);

  // Load saved history on startup; if empty, fetch the first quote automatically
  useEffect(() => {
    let active = true;

    async function bootstrap() {
      try {
        const loadedQuotes = await fetchHistoryAndStats('');
        if (!active) return;

        if (loadedQuotes.length > 0) {
          setFeaturedQuote(loadedQuotes[0]);
        } else {
          // Fetch an initial real quote from DummyJSON via backend if DB is empty
          const res = await fetch(API_ENDPOINTS.randomQuote, {
            headers: { Accept: 'application/json' },
          });
          if (res.ok && active) {
            const payload = (await res.json()) as RandomQuoteResponse;
            setFeaturedQuote(payload.quote);
            await fetchHistoryAndStats('');
          }
        }
      } catch {
        if (active) {
          showFeedback(
            {
              type: 'error',
              text: 'Unable to reach the backend right now. Please refresh or try again.',
            },
            6000,
          );
        }
      } finally {
        if (active) {
          setIsInitialLoading(false);
        }
      }
    }

    void bootstrap();
    return () => {
      active = false;
    };
  }, [fetchHistoryAndStats, showFeedback]);

  // Debounced server-side search for history
  useEffect(() => {
    if (isInitialLoading) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      try {
        await fetchHistoryAndStats(searchQuery);
      } catch {
        if (active) {
          showFeedback({
            type: 'error',
            text: 'Unable to search quote history right now.',
          });
        }
      } finally {
        if (active) setIsSearching(false);
      }
    }, 220);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [fetchHistoryAndStats, isInitialLoading, searchQuery, showFeedback]);

  const handleCopyQuote = useCallback(
    async (quote: QuoteRecord, target: number | 'featured') => {
      const formatted = `"${quote.quote_text}" — ${quote.author}`;
      const copied = await copyTextWithFallback(formatted);
      if (copied) {
        setCopiedId(target);
        window.setTimeout(() => {
          setCopiedId((current) => (current === target ? null : current));
        }, 1800);
        showFeedback({
          type: 'success',
          text: 'Quote copied to clipboard.',
        });
      } else {
        showFeedback({
          type: 'error',
          text: 'Clipboard access was blocked by your browser.',
        });
      }
    },
    [showFeedback],
  );

  const handleShareQuote = useCallback(
    async (quote: QuoteRecord) => {
      const formatted = `"${quote.quote_text}" — ${quote.author}`;
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          await navigator.share({
            title: 'QUOTEFLOW Inspiration',
            text: formatted,
          });
          showFeedback({
            type: 'success',
            text: 'Quote shared successfully.',
          });
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') {
            return;
          }
          // Fall through to clipboard fallback if Web Share is disallowed in iframe
        }
      }

      const copied = await copyTextWithFallback(formatted);
      if (copied) {
        showFeedback({
          type: 'info',
          text: 'Web Share is unavailable here — quote copied to clipboard instead.',
        });
      } else {
        showFeedback({
          type: 'error',
          text: 'Sharing is unavailable in this browser context.',
        });
      }
    },
    [showFeedback],
  );

  const visibleHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return history.slice(0, 10);
    return history
      .filter(
        (item) =>
          item.quote_text.toLowerCase().includes(q) || item.author.toLowerCase().includes(q),
      )
      .slice(0, 10);
  }, [history, searchQuery]);

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FB] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 transition-colors duration-200 relative overflow-x-hidden">
      {/* Ambient gradient mesh backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden -z-10"
      >
        <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[960px] h-[520px] rounded-full bg-gradient-to-tr from-blue-200/45 via-indigo-100/35 to-sky-100/40 dark:from-blue-950/50 dark:via-indigo-950/30 dark:to-slate-900/20 blur-3xl" />
        <div className="absolute bottom-0 right-0 w-[640px] h-[420px] rounded-full bg-gradient-to-tl from-slate-200/45 via-blue-100/25 to-transparent dark:from-slate-900/60 dark:via-blue-950/20 dark:to-transparent blur-3xl" />
      </div>

      {/* Top Navigation Bar (3-zone contract) */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-slate-800/80 bg-[#F5F7FB]/85 dark:bg-[#0B1120]/85 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element brand wordmark */}
          <a
            href="#home"
            className="font-display text-xl font-semibold tracking-tight text-slate-950 dark:text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-md px-1"
          >
            QUOTEFLOW
          </a>

          {/* Zone 2: Clean single-line text navigation links */}
          <nav
            aria-label="Primary"
            className="hidden sm:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300"
          >
            <a
              href="#home"
              className="hover:text-slate-950 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 py-1"
            >
              Home
            </a>
            <a
              href="#history"
              className="hover:text-slate-950 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 py-1"
            >
              Quote History
            </a>
            <a
              href="#about"
              className="hover:text-slate-950 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 py-1"
            >
              About
            </a>
          </nav>

          {/* Zone 3: Theme Toggle Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white/80 dark:bg-slate-900/80 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-4 h-4 text-amber-400" aria-hidden="true" />
                  <span>Light Mode</span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4 text-slate-600" aria-hidden="true" />
                  <span>Dark Mode</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-14">
        {/* Main Quote Hero Section */}
        <section id="home" aria-labelledby="hero-heading" className="space-y-8">
          <div className="max-w-2xl space-y-3">
            <p className="text-sm font-medium text-blue-700 dark:text-blue-400">
              Discover Words. Save Inspiration.
            </p>
            <h1
              id="hero-heading"
              className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-slate-950 dark:text-white text-balance leading-[1.12]"
            >
              Find Your Daily Inspiration
            </h1>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
              A new thought can change your day.
            </p>
          </div>

          {/* Glassmorphism Quote Card */}
          <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800/90 bg-white/75 dark:bg-slate-900/75 backdrop-blur-xl shadow-sm p-6 sm:p-10 transition-colors">
            <div className="space-y-8">
              {isInitialLoading ? (
                <div className="py-8 flex flex-col items-start gap-4" role="status" aria-live="polite">
                  <div className="flex items-center gap-3 text-sm font-medium text-slate-600 dark:text-slate-300">
                    <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
                    <span>Loading your daily inspiration...</span>
                  </div>
                  <div className="w-full max-w-2xl space-y-3">
                    <div className="h-7 bg-slate-200/70 dark:bg-slate-800 rounded w-11/12" />
                    <div className="h-7 bg-slate-200/70 dark:bg-slate-800 rounded w-3/4" />
                    <div className="h-4 bg-slate-200/70 dark:bg-slate-800 rounded w-44 mt-4" />
                  </div>
                </div>
              ) : featuredQuote ? (
                <figure className="space-y-5">
                  <div
                    aria-hidden="true"
                    className="font-display text-5xl leading-none text-blue-600/35 dark:text-blue-400/35 select-none"
                  >
                    “
                  </div>
                  <blockquote className="font-display text-2xl sm:text-3xl lg:text-[2rem] leading-snug sm:leading-[1.35] text-slate-900 dark:text-slate-50 tracking-tight">
                    {featuredQuote.quote_text}
                  </blockquote>
                  <figcaption className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600 dark:text-slate-300 pt-1">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      — {featuredQuote.author}
                    </span>
                    <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">
                      ·
                    </span>
                    <span className="font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
                      Saved {formatDateTime(featuredQuote.fetched_at)}
                    </span>
                  </figcaption>
                </figure>
              ) : (
                <div className="py-6 space-y-2">
                  <p className="font-display text-xl text-slate-900 dark:text-white">
                    Ready when you are.
                  </p>
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    Select Generate New Quote below to fetch a quote from the server and save it to your SQLite archive.
                  </p>
                </div>
              )}

              {/* Contextual Feedback Message */}
              {feedback && (
                <div
                  role="status"
                  aria-live="polite"
                  className={`flex items-center gap-2.5 text-sm font-medium px-4 py-3 rounded-xl border ${
                    feedback.type === 'success'
                      ? 'bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/70 text-emerald-800 dark:text-emerald-200'
                      : feedback.type === 'info'
                        ? 'bg-blue-50/90 dark:bg-blue-950/40 border-blue-200 dark:border-blue-900/70 text-blue-800 dark:text-blue-200'
                        : 'bg-rose-50/90 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900/70 text-rose-800 dark:text-rose-200'
                  }`}
                >
                  {feedback.type === 'success' && (
                    <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                  )}
                  {feedback.type === 'info' && (
                    <Info className="w-4 h-4 shrink-0" aria-hidden="true" />
                  )}
                  {feedback.type === 'error' && (
                    <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{feedback.text}</span>
                </div>
              )}

              {/* Primary & Secondary Actions */}
              <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
                <button
                  type="button"
                  onClick={handleGenerateQuote}
                  disabled={isGenerating}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 disabled:opacity-70 disabled:cursor-not-allowed text-white text-sm font-semibold shadow-sm transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 cursor-pointer"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Fetching Quote...</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-4 h-4" aria-hidden="true" />
                      <span>Generate New Quote</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => featuredQuote && handleCopyQuote(featuredQuote, 'featured')}
                  disabled={!featuredQuote}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed text-slate-700 dark:text-slate-200 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer"
                >
                  {copiedId === 'featured' ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" aria-hidden="true" />
                      <span>Copy Quote</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => featuredQuote && handleShareQuote(featuredQuote)}
                  disabled={!featuredQuote}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed text-slate-700 dark:text-slate-200 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer"
                >
                  <Share2 className="w-4 h-4" aria-hidden="true" />
                  <span>Share Quote</span>
                </button>
              </div>
            </div>
          </div>

          {/* Statistics Strip */}
          <div
            aria-label="Quote archive statistics"
            className="grid grid-cols-1 sm:grid-cols-3 rounded-2xl border border-slate-200/90 dark:border-slate-800/90 bg-white/70 dark:bg-slate-900/70 backdrop-blur-md divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-slate-800/80"
          >
            <div className="p-6 space-y-1">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Total Unique Quotes Saved
              </p>
              <p className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-slate-950 dark:text-white">
                {stats.total_unique_quotes}
              </p>
            </div>
            <div className="p-6 space-y-1">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Quotes Displayed in History
              </p>
              <p className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-slate-950 dark:text-white">
                {stats.displayed_history_count}
                <span className="text-sm font-normal text-slate-500 dark:text-slate-400 ml-1">
                  / 10 max
                </span>
              </p>
            </div>
            <div className="p-6 space-y-1">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Latest Quote Fetched
              </p>
              <p className="font-mono-tabular text-lg sm:text-xl font-semibold text-slate-950 dark:text-white pt-1">
                {formatShortDate(stats.latest_quote_date)}
              </p>
            </div>
          </div>
        </section>

        {/* Recent Quote History Section */}
        <section id="history" aria-labelledby="history-heading" className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1">
              <h2
                id="history-heading"
                className="font-display text-2xl sm:text-3xl font-semibold text-slate-950 dark:text-white tracking-tight"
              >
                Quote History
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Latest 10 unique quotes saved permanently in SQLite, sorted newest first.
              </p>
            </div>

            {/* Search Input */}
            <div className="relative w-full sm:w-80">
              <Search
                className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search quotes or authors..."
                aria-label="Search quote history by text or author"
                className="w-full min-h-[42px] pl-10 pr-9 py-2 rounded-xl border border-slate-200 dark:border-slate-700/90 bg-white/90 dark:bg-slate-900/90 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent transition-shadow"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {isSearching && (
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Updating results...
            </p>
          )}

          {visibleHistory.length === 0 ? (
            <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800/90 bg-white/70 dark:bg-slate-900/70 backdrop-blur-md p-10 text-center space-y-4">
              <div className="mx-auto w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400">
                <BookOpen className="w-5 h-5" aria-hidden="true" />
              </div>
              {searchQuery.trim() ? (
                <>
                  <div className="space-y-1">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      No matching quotes found
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                      No saved quotes matched &ldquo;{searchQuery.trim()}&rdquo;. Try another keyword or clear your search filter.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="inline-flex items-center justify-center px-4 py-2 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                  >
                    Clear Search
                  </button>
                </>
              ) : (
                <>
                  <div className="space-y-1">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      Your quote history is empty
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                      Generate your first quote above and QUOTEFLOW will automatically store every unique discovery here.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleGenerateQuote}
                    disabled={isGenerating}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[40px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" aria-hidden="true" />
                    <span>Generate First Quote</span>
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {visibleHistory.map((item) => (
                <article
                  key={item.id}
                  className="group rounded-xl border border-slate-200/90 dark:border-slate-800/90 bg-white/75 dark:bg-slate-900/75 backdrop-blur-md p-6 flex flex-col justify-between gap-5 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
                >
                  <p className="text-base leading-relaxed text-slate-800 dark:text-slate-100">
                    &ldquo;{item.quote_text}&rdquo;
                  </p>

                  <div className="flex items-center justify-between gap-4 pt-3 border-t border-slate-200/60 dark:border-slate-800/70">
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {item.author}
                      </p>
                      <p className="font-mono-tabular text-xs text-slate-500 dark:text-slate-400">
                        {formatDateTime(item.fetched_at)}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopyQuote(item, item.id)}
                        aria-label={`Copy quote by ${item.author}`}
                        className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200/80 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer"
                      >
                        {copiedId === item.id ? (
                          <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                        ) : (
                          <Copy className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleShareQuote(item)}
                        aria-label={`Share quote by ${item.author}`}
                        className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200/80 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer"
                      >
                        <Share2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* About Section */}
        <section
          id="about"
          aria-labelledby="about-heading"
          className="pt-8 border-t border-slate-200/80 dark:border-slate-800/80 space-y-6"
        >
          <div className="max-w-2xl space-y-1.5">
            <h2
              id="about-heading"
              className="font-display text-2xl font-semibold text-slate-950 dark:text-white tracking-tight"
            >
              About QUOTEFLOW
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Built for focused daily reflection with server-side API orchestration, automatic deduplication, and durable SQLite persistence.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="rounded-xl border border-slate-200/90 dark:border-slate-800/90 bg-white/60 dark:bg-slate-900/60 p-6 space-y-2.5">
              <RefreshCw className="w-5 h-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Server-Side API Fetching
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Every quote request routes through the backend API with request timeouts and validation, keeping your browsing session resilient even if an upstream service pauses.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200/90 dark:border-slate-800/90 bg-white/60 dark:bg-slate-900/60 p-6 space-y-2.5">
              <ShieldCheck className="w-5 h-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Duplicate Prevention
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Normalized quote text is enforced by a SQLite unique constraint so previously discovered quotes are recognized without cluttering your history.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200/90 dark:border-slate-800/90 bg-white/60 dark:bg-slate-900/60 p-6 space-y-2.5">
              <Database className="w-5 h-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Permanent SQLite Archive
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Unique quotes and timestamps persist in SQLite across page refreshes and server restarts, searchable by quote text or author at any time.
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200/80 dark:border-slate-800/80 bg-white/40 dark:bg-slate-950/40">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <p>
            <span className="font-semibold text-slate-700 dark:text-slate-200">QUOTEFLOW</span>
            <span aria-hidden="true" className="mx-2">·</span>
            <span>Discover Words. Save Inspiration.</span>
          </p>
          <div className="flex items-center gap-6">
            <a href="#home" className="hover:text-slate-900 dark:hover:text-white transition-colors">
              Home
            </a>
            <a href="#history" className="hover:text-slate-900 dark:hover:text-white transition-colors">
              Quote History
            </a>
            <a href="#about" className="hover:text-slate-900 dark:hover:text-white transition-colors">
              About
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
