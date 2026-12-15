export interface QuoteRecord {
  id: number;
  quote_text: string;
  author: string;
  fetched_at: string;
}

export interface RandomQuoteResponse {
  quote: QuoteRecord;
  is_duplicate: boolean;
  message: string;
}

export interface QuoteHistoryResponse {
  quotes: QuoteRecord[];
  count: number;
}

export interface QuoteStatsResponse {
  total_unique_quotes: number;
  displayed_history_count: number;
  latest_quote_date: string | null;
}

export interface HealthResponse {
  status: 'ok' | 'error';
  database: 'connected' | 'disconnected';
  timestamp: string;
}
