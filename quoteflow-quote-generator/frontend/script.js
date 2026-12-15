/**
 * QUOTEFLOW Frontend Configuration & Application Logic
 * Replace YOUR_RENDER_BACKEND_URL with your deployed Render backend URL before publishing to Netlify.
 */
const API_BASE_URL =
  window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
    ? "http://127.0.0.1:5000"
    : "YOUR_RENDER_BACKEND_URL";

const API_ENDPOINTS = {
  randomQuote: `${API_BASE_URL}/api/quote/random`,
  history: `${API_BASE_URL}/api/quotes/history`,
  stats: `${API_BASE_URL}/api/stats`,
  health: `${API_BASE_URL}/api/health`,
};

const state = {
  featuredQuote: null,
  history: [],
  searchQuery: "",
  isGenerating: false,
  feedbackTimer: null,
  searchTimer: null,
};

const elements = {
  themeToggle: document.getElementById("theme-toggle"),
  themeIcon: document.getElementById("theme-icon"),
  themeLabel: document.getElementById("theme-label"),
  quoteLoading: document.getElementById("quote-loading"),
  quoteFigure: document.getElementById("quote-figure"),
  featuredQuoteText: document.getElementById("featured-quote-text"),
  featuredQuoteAuthor: document.getElementById("featured-quote-author"),
  featuredQuoteDate: document.getElementById("featured-quote-date"),
  feedbackBanner: document.getElementById("feedback-banner"),
  feedbackIcon: document.getElementById("feedback-icon"),
  feedbackText: document.getElementById("feedback-text"),
  generateBtn: document.getElementById("generate-btn"),
  generateSpinner: document.getElementById("generate-btn-spinner"),
  generateLabel: document.getElementById("generate-btn-label"),
  copyBtn: document.getElementById("copy-btn"),
  shareBtn: document.getElementById("share-btn"),
  statTotal: document.getElementById("stat-total"),
  statDisplayed: document.getElementById("stat-displayed"),
  statLatest: document.getElementById("stat-latest"),
  historySearch: document.getElementById("history-search"),
  clearSearchBtn: document.getElementById("clear-search-btn"),
  historyGrid: document.getElementById("history-grid"),
  historyEmpty: document.getElementById("history-empty"),
  emptyTitle: document.getElementById("empty-title"),
  emptyDescription: document.getElementById("empty-description"),
  emptyActionBtn: document.getElementById("empty-action-btn"),
};

function initTheme() {
  const saved = localStorage.getItem("quoteflow-theme");
  const prefersDark =
    window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  const theme = saved === "dark" || saved === "light" ? saved : prefersDark ? "dark" : "light";
  applyTheme(theme);
}

function applyTheme(theme) {
  if (theme === "dark") {
    document.documentElement.classList.add("dark");
    elements.themeLabel.textContent = "Light Mode";
    elements.themeIcon.textContent = "☀";
  } else {
    document.documentElement.classList.remove("dark");
    elements.themeLabel.textContent = "Dark Mode";
    elements.themeIcon.textContent = "☾";
  }
  localStorage.setItem("quoteflow-theme", theme);
}

function formatDateTime(isoString) {
  if (!isoString) return "—";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function formatShortDate(isoString) {
  if (!isoString) return "No quotes yet";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "No quotes yet";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function showFeedback(type, message, durationMs = 4500) {
  elements.feedbackBanner.className = `feedback-banner feedback-banner--${type}`;
  elements.feedbackIcon.textContent = type === "success" ? "✓" : type === "info" ? "i" : "!";
  elements.feedbackText.textContent = message;

  if (state.feedbackTimer) {
    clearTimeout(state.feedbackTimer);
    state.feedbackTimer = null;
  }
  if (durationMs > 0) {
    state.feedbackTimer = setTimeout(() => {
      elements.feedbackBanner.className = "feedback-banner hidden";
    }, durationMs);
  }
}

function setFeaturedQuote(quote) {
  state.featuredQuote = quote;
  if (!quote) {
    elements.featuredQuoteText.textContent =
      "Select Generate New Quote below to fetch your first inspirational quote.";
    elements.featuredQuoteAuthor.textContent = "—";
    elements.featuredQuoteDate.textContent = "Not fetched yet";
    elements.copyBtn.disabled = true;
    elements.shareBtn.disabled = true;
    return;
  }

  elements.featuredQuoteText.textContent = quote.quote_text;
  elements.featuredQuoteAuthor.textContent = `— ${quote.author}`;
  elements.featuredQuoteDate.textContent = `Saved ${formatDateTime(quote.fetched_at)}`;
  elements.copyBtn.disabled = false;
  elements.shareBtn.disabled = false;
}

function setGeneratingState(loading) {
  state.isGenerating = loading;
  elements.generateBtn.disabled = loading;
  elements.generateSpinner.classList.toggle("hidden", !loading);
  elements.generateLabel.textContent = loading ? "Fetching Quote..." : "Generate New Quote";
  elements.quoteLoading.classList.toggle("hidden", !loading);
}

async function copyTextWithFallback(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

async function copyQuote(quote) {
  if (!quote) return;
  const formatted = `"${quote.quote_text}" — ${quote.author}`;
  const ok = await copyTextWithFallback(formatted);
  if (ok) {
    showFeedback("success", "Quote copied to clipboard.");
  } else {
    showFeedback("error", "Clipboard access was blocked by your browser.");
  }
}

async function shareQuote(quote) {
  if (!quote) return;
  const formatted = `"${quote.quote_text}" — ${quote.author}`;

  if (navigator.share) {
    try {
      await navigator.share({
        title: "QUOTEFLOW Inspiration",
        text: formatted,
      });
      showFeedback("success", "Quote shared successfully.");
      return;
    } catch (err) {
      if (err && err.name === "AbortError") {
        return;
      }
    }
  }

  const copied = await copyTextWithFallback(formatted);
  if (copied) {
    showFeedback("info", "Web Share is unavailable — quote copied to clipboard instead.");
  } else {
    showFeedback("error", "Sharing is unavailable in this browser.");
  }
}

function renderHistory(quotes) {
  elements.historyGrid.textContent = "";

  if (!quotes.length) {
    elements.historyEmpty.classList.remove("hidden");
    if (state.searchQuery.trim()) {
      elements.emptyTitle.textContent = "No matching quotes found";
      elements.emptyDescription.textContent = `No saved quotes matched "${state.searchQuery.trim()}". Try another keyword or clear your search.`;
      elements.emptyActionBtn.textContent = "Clear Search";
    } else {
      elements.emptyTitle.textContent = "Your quote history is empty";
      elements.emptyDescription.textContent =
        "Generate your first quote above and QUOTEFLOW will automatically store every unique discovery here.";
      elements.emptyActionBtn.textContent = "Generate First Quote";
    }
    return;
  }

  elements.historyEmpty.classList.add("hidden");

  quotes.forEach((item) => {
    const card = document.createElement("article");
    card.className = "history-card glass-surface";

    const quoteParagraph = document.createElement("p");
    quoteParagraph.className = "history-quote-text";
    quoteParagraph.textContent = `"${item.quote_text}"`;

    const footer = document.createElement("div");
    footer.className = "history-card-footer";

    const meta = document.createElement("div");
    meta.className = "history-meta";

    const authorEl = document.createElement("p");
    authorEl.className = "history-author";
    authorEl.textContent = item.author;

    const dateEl = document.createElement("p");
    dateEl.className = "history-date";
    dateEl.textContent = formatDateTime(item.fetched_at);

    meta.appendChild(authorEl);
    meta.appendChild(dateEl);

    const actions = document.createElement("div");
    actions.className = "history-card-actions";

    const copyCardBtn = document.createElement("button");
    copyCardBtn.type = "button";
    copyCardBtn.className = "icon-btn";
    copyCardBtn.textContent = "Copy";
    copyCardBtn.setAttribute("aria-label", `Copy quote by ${item.author}`);
    copyCardBtn.addEventListener("click", () => copyQuote(item));

    const shareCardBtn = document.createElement("button");
    shareCardBtn.type = "button";
    shareCardBtn.className = "icon-btn";
    shareCardBtn.textContent = "Share";
    shareCardBtn.setAttribute("aria-label", `Share quote by ${item.author}`);
    shareCardBtn.addEventListener("click", () => shareQuote(item));

    actions.appendChild(copyCardBtn);
    actions.appendChild(shareCardBtn);

    footer.appendChild(meta);
    footer.appendChild(actions);

    card.appendChild(quoteParagraph);
    card.appendChild(footer);

    elements.historyGrid.appendChild(card);
  });
}

function renderStats(stats) {
  elements.statTotal.textContent = String(stats.total_unique_quotes ?? 0);
  elements.statDisplayed.textContent = String(stats.displayed_history_count ?? 0);
  elements.statLatest.textContent = formatShortDate(stats.latest_quote_date ?? null);
}

async function fetchHistoryAndStats(search = "") {
  const historyUrl = search.trim()
    ? `${API_ENDPOINTS.history}?q=${encodeURIComponent(search.trim())}`
    : API_ENDPOINTS.history;

  const [historyRes, statsRes] = await Promise.all([
    fetch(historyUrl, { headers: { Accept: "application/json" } }),
    fetch(API_ENDPOINTS.stats, { headers: { Accept: "application/json" } }),
  ]);

  if (!historyRes.ok || !statsRes.ok) {
    throw new Error("Unable to load history or statistics from the backend.");
  }

  const historyData = await historyRes.json();
  const statsData = await statsRes.json();

  state.history = Array.isArray(historyData.quotes) ? historyData.quotes : [];
  renderHistory(state.history);
  renderStats(statsData);
  return state.history;
}

async function generateRandomQuote() {
  if (state.isGenerating) return;
  setGeneratingState(true);

  try {
    const response = await fetch(API_ENDPOINTS.randomQuote, {
      method: "GET",
      headers: { Accept: "application/json" },
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.quote) {
      throw new Error(data.error || "Unable to fetch a new quote right now. Please try again.");
    }

    setFeaturedQuote(data.quote);
    if (data.is_duplicate) {
      showFeedback("info", "Already in your history — displaying the original saved quote.");
    } else {
      showFeedback("success", "New unique quote saved to your SQLite history.");
    }

    try {
      await fetchHistoryAndStats(state.searchQuery);
    } catch {
      // Preserve existing visible history if stats/history refresh fails
    }
  } catch (err) {
    showFeedback(
      "error",
      err && err.message ? err.message : "Unable to fetch a new quote right now. Please try again.",
      6000
    );
  } finally {
    setGeneratingState(false);
  }
}

function bindEvents() {
  elements.themeToggle.addEventListener("click", () => {
    const isDark = document.documentElement.classList.contains("dark");
    applyTheme(isDark ? "light" : "dark");
  });

  elements.generateBtn.addEventListener("click", generateRandomQuote);
  elements.copyBtn.addEventListener("click", () => copyQuote(state.featuredQuote));
  elements.shareBtn.addEventListener("click", () => shareQuote(state.featuredQuote));

  elements.historySearch.addEventListener("input", (event) => {
    state.searchQuery = event.target.value;
    elements.clearSearchBtn.classList.toggle("hidden", !state.searchQuery);

    if (state.searchTimer) {
      clearTimeout(state.searchTimer);
    }
    state.searchTimer = setTimeout(() => {
      fetchHistoryAndStats(state.searchQuery).catch(() => {
        showFeedback("error", "Unable to search quote history right now.");
      });
    }, 220);
  });

  elements.clearSearchBtn.addEventListener("click", () => {
    state.searchQuery = "";
    elements.historySearch.value = "";
    elements.clearSearchBtn.classList.add("hidden");
    fetchHistoryAndStats("").catch(() => {});
    elements.historySearch.focus();
  });

  elements.emptyActionBtn.addEventListener("click", () => {
    if (state.searchQuery.trim()) {
      state.searchQuery = "";
      elements.historySearch.value = "";
      elements.clearSearchBtn.classList.add("hidden");
      fetchHistoryAndStats("").catch(() => {});
    } else {
      generateRandomQuote();
    }
  });
}

async function bootstrap() {
  initTheme();
  bindEvents();

  try {
    const loaded = await fetchHistoryAndStats("");
    if (loaded.length > 0) {
      setFeaturedQuote(loaded[0]);
    } else {
      await generateRandomQuote();
    }
  } catch {
    setFeaturedQuote(null);
    showFeedback(
      "error",
      "Backend server is unavailable right now. Please ensure the Flask API is running.",
      6000
    );
  }
}

document.addEventListener("DOMContentLoaded", bootstrap);
