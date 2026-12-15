import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  QuoteHistoryResponse,
  QuoteRecord,
  QuoteStatsResponse,
  RandomQuoteResponse,
} from '../types/quote.ts';

const DUMMYJSON_RANDOM_URL = 'https://dummyjson.com/quotes/random';
const FETCH_TIMEOUT_MS = 8000;
const HISTORY_LIMIT = 10;

export function normalizeText(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

export function resolveDatabasePath(): string {
  const configured = process.env.DATABASE_PATH?.trim();
  if (configured) {
    return path.resolve(configured);
  }
  return path.resolve(process.cwd(), 'data', 'quotes.db');
}

export function initDatabase(dbPath: string = resolveDatabasePath()): DatabaseSync {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS quotes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      quote_text TEXT NOT NULL UNIQUE,
      author TEXT NOT NULL,
      fetched_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_quotes_fetched_at
      ON quotes (fetched_at DESC, id DESC);
  `);
  return db;
}

function escapeLikePattern(query: string): string {
  return query.replace(/[\\%_]/g, '\\$&');
}

function isUniqueConstraintError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { code?: string; message?: string; errcode?: number };
  return (
    record.code === 'ERR_SQLITE_CONSTRAINT' ||
    record.errcode === 2067 ||
    record.errcode === 1555 ||
    (typeof record.message === 'string' && record.message.toUpperCase().includes('UNIQUE'))
  );
}

export function saveUniqueQuote(
  db: DatabaseSync,
  rawQuoteText: string,
  rawAuthor: string,
  fetchedAt: string = new Date().toISOString(),
): RandomQuoteResponse {
  const quoteText = normalizeText(rawQuoteText);
  const author = normalizeText(rawAuthor);

  if (!quoteText || !author) {
    throw new Error('Quote text and author must be non-empty.');
  }

  const findStmt = db.prepare(
    'SELECT id, quote_text, author, fetched_at FROM quotes WHERE LOWER(quote_text) = LOWER(?) LIMIT 1',
  );
  const existing = findStmt.get(quoteText) as QuoteRecord | undefined;
  if (existing) {
    return {
      quote: existing,
      is_duplicate: true,
      message: 'Already in your history.',
    };
  }

  const insertStmt = db.prepare(
    'INSERT INTO quotes (quote_text, author, fetched_at) VALUES (?, ?, ?) RETURNING id, quote_text, author, fetched_at',
  );

  try {
    const inserted = insertStmt.get(quoteText, author, fetchedAt) as QuoteRecord | undefined;
    if (!inserted) {
      throw new Error('Failed to retrieve inserted quote record.');
    }
    return {
      quote: inserted,
      is_duplicate: false,
      message: 'Saved to your history.',
    };
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      const preserved = findStmt.get(quoteText) as QuoteRecord | undefined;
      if (preserved) {
        return {
          quote: preserved,
          is_duplicate: true,
          message: 'Already in your history.',
        };
      }
    }
    throw err;
  }
}

export function getQuoteHistory(
  db: DatabaseSync,
  searchQuery?: string,
  limit: number = HISTORY_LIMIT,
): QuoteHistoryResponse {
  const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
  const cleanedSearch = searchQuery ? normalizeText(searchQuery) : '';

  let rows: QuoteRecord[];
  if (cleanedSearch) {
    const pattern = `%${escapeLikePattern(cleanedSearch)}%`;
    const stmt = db.prepare(
      `SELECT id, quote_text, author, fetched_at
       FROM quotes
       WHERE quote_text LIKE ? ESCAPE '\\' OR author LIKE ? ESCAPE '\\'
       ORDER BY fetched_at DESC, id DESC
       LIMIT ?`,
    );
    rows = stmt.all(pattern, pattern, safeLimit) as unknown as QuoteRecord[];
  } else {
    const stmt = db.prepare(
      `SELECT id, quote_text, author, fetched_at
       FROM quotes
       ORDER BY fetched_at DESC, id DESC
       LIMIT ?`,
    );
    rows = stmt.all(safeLimit) as unknown as QuoteRecord[];
  }

  return {
    quotes: rows,
    count: rows.length,
  };
}

export function getQuoteStats(db: DatabaseSync): QuoteStatsResponse {
  const countRow = db.prepare('SELECT COUNT(*) AS total FROM quotes').get() as
    | { total: number }
    | undefined;
  const latestRow = db
    .prepare('SELECT fetched_at FROM quotes ORDER BY fetched_at DESC, id DESC LIMIT 1')
    .get() as { fetched_at: string } | undefined;

  const totalUnique = Number(countRow?.total ?? 0);
  const displayedCount = Math.min(totalUnique, HISTORY_LIMIT);

  return {
    total_unique_quotes: totalUnique,
    displayed_history_count: displayedCount,
    latest_quote_date: latestRow?.fetched_at ?? null,
  };
}

export function checkDatabaseHealth(db: DatabaseSync): boolean {
  try {
    const row = db.prepare('SELECT 1 AS ok').get() as { ok: number } | undefined;
    return row?.ok === 1;
  } catch {
    return false;
  }
}

export type FetchLike = typeof fetch;

export async function fetchAndSaveRandomQuote(
  db: DatabaseSync,
  fetchFn: FetchLike = fetch,
  timeoutMs: number = FETCH_TIMEOUT_MS,
): Promise<RandomQuoteResponse> {
  const response = await fetchFn(DUMMYJSON_RANDOM_URL, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    throw new Error(`Upstream quote service returned HTTP ${response.status}`);
  }

  const payload = (await response.json()) as unknown;
  if (!payload || typeof payload !== 'object') {
    throw new Error('Invalid JSON payload from upstream quote service.');
  }

  const record = payload as { quote?: unknown; author?: unknown };
  if (typeof record.quote !== 'string' || typeof record.author !== 'string') {
    throw new Error('Missing quote or author fields in upstream response.');
  }

  const normalizedQuote = normalizeText(record.quote);
  const normalizedAuthor = normalizeText(record.author);
  if (!normalizedQuote || !normalizedAuthor) {
    throw new Error('Upstream quote or author was empty.');
  }

  return saveUniqueQuote(db, normalizedQuote, normalizedAuthor);
}
