/**
 * Central API configuration for QUOTEFLOW frontend.
 * Uses relative paths by default when served by the same origin,
 * or VITE_API_BASE_URL when pointing to a separate backend host.
 */
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

export const API_ENDPOINTS = {
  randomQuote: `${API_BASE_URL}/api/quote/random`,
  history: `${API_BASE_URL}/api/quotes/history`,
  stats: `${API_BASE_URL}/api/stats`,
  health: `${API_BASE_URL}/api/health`,
} as const;
