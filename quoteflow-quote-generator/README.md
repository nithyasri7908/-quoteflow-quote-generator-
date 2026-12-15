# QUOTEFLOW

**Discover Words. Save Inspiration.**

QUOTEFLOW is a full-stack inspirational quote generator that fetches random quotes server-side from the DummyJSON Quotes API, prevents duplicate entries using SQLite unique constraints, and permanently archives every unique quote with searchable history and live statistics.

---

## Main Features

- **Server-Side Quote Discovery**: Fetches random quotes via the Flask backend (`https://dummyjson.com/quotes/random`) with timeout and payload validation—the browser never calls the external API directly.
- **Automatic Deduplication & Persistence**: Normalizes quote text and enforces uniqueness in SQLite so duplicate fetches preserve the original record and notify the user with `"Already in your history."`
- **Recent History (Latest 10)**: Displays up to the 10 most recently fetched unique quotes sorted by `fetched_at` descending.
- **Instant History Search**: Filter saved quotes by quote text or author name via parameterized SQLite queries.
- **Archive Statistics**: Tracks total unique quotes saved, history items displayed, and latest fetch date.
- **Copy & Share**: One-click clipboard copy (with fallback) and Web Share API integration (with clipboard fallback).
- **Dark & Light Theme**: Persistent theme preference stored in `localStorage`.
- **Resilient Error Handling**: Preserves visible history and displays friendly user messages if the external API times out or fails.

---

## Technology Stack

- **Frontend**: HTML5, CSS3, Vanilla JavaScript (zero build step required)
- **Backend**: Python 3, Flask, Flask-CORS, Requests, Gunicorn, python-dotenv
- **Database**: SQLite (configured via `DATABASE_PATH`)
- **External API**: `https://dummyjson.com/quotes/random`
- **Deployment**: GitHub, Netlify (Frontend), Render + Persistent Disk (Backend)

---

## Application Workflow

1. The user opens the QUOTEFLOW frontend and clicks **Generate New Quote** (or loads the page for the first time).
2. The frontend sends `GET /api/quote/random` to the backend.
3. The backend requests `https://dummyjson.com/quotes/random` with an 8-second timeout and validates the JSON payload.
4. The backend normalizes `quote_text` and `author`, checks SQLite for an existing match, and inserts only if unique (protected by a `UNIQUE` constraint and `IntegrityError` handling).
5. The backend returns the quote record and insertion status (`is_duplicate`), and the frontend refreshes `/api/quotes/history` and `/api/stats`.

---

## API Endpoint Documentation

| Method | Endpoint | Description | Success Status |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/quote/random` | Fetch random quote from DummyJSON, validate, save if unique | `201` (new) / `200` (duplicate) |
| `GET` | `/api/quotes/history?q=` | Retrieve latest 10 unique quotes sorted newest first (optional search `q`) | `200` |
| `GET` | `/api/stats` | Return `total_unique_quotes`, `displayed_history_count`, `latest_quote_date` | `200` |
| `GET` | `/api/health` | Return backend health and SQLite connection status | `200` / `503` |

### Error Responses

All errors return JSON without stack traces, for example:

```json
{
  "error": "Unable to fetch a new quote right now. Please try again."
}
```

---

## SQLite Database Structure

Table: `quotes`

| Column | Type | Constraints |
| :--- | :--- | :--- |
| `id` | `INTEGER` | `PRIMARY KEY AUTOINCREMENT` |
| `quote_text` | `TEXT` | `NOT NULL UNIQUE` |
| `author` | `TEXT` | `NOT NULL` |
| `fetched_at` | `TEXT` | `NOT NULL` (ISO 8601 UTC timestamp) |

Index: `idx_quotes_fetched_at ON quotes (fetched_at DESC, id DESC)`

---

## Project Folder Structure

```text
quoteflow-quote-generator/
├── frontend/
│   ├── index.html
│   ├── style.css
│   └── script.js
├── backend/
│   ├── app.py
│   ├── database.py
│   └── requirements.txt
├── screenshots/
│   └── README.md
├── .gitignore
└── README.md
```

---

## Local Installation & Run Instructions

### 1. Run the Flask Backend

```bash
cd quoteflow-quote-generator/backend
python3 -m venv .venv
source .venv/bin/activate   # On Windows: .venv\Scripts\activate
pip install -r requirements.txt
export DATABASE_PATH="./data/quotes.db"
python app.py
```

The Flask API starts on `http://127.0.0.1:5000`.

### 2. Run the Frontend

Because the frontend uses pure HTML, CSS, and JavaScript, serve `quoteflow-quote-generator/frontend/` with any static HTTP server:

```bash
cd quoteflow-quote-generator/frontend
python3 -m http.server 5500
```

Open `http://127.0.0.1:5500` in your browser. (`script.js` automatically targets `http://127.0.0.1:5000` when running on `localhost` or `127.0.0.1`.)

---

## GitHub Upload Instructions

```bash
cd quoteflow-quote-generator
git init
git add .
git commit -m "Initial commit: QUOTEFLOW full-stack quote generator"
git branch -M main
git remote add origin https://github.com/<your-username>/quoteflow-quote-generator.git
git push -u origin main
```

---

## Render Deployment (Backend + Persistent Disk)

1. Create a new **Web Service** on Render connected to your GitHub repository.
2. Configure the service settings:
   - **Root Directory**: `backend`
   - **Runtime**: `Python 3`
   - **Build Command**: `pip install -r requirements.txt`
   - **Start Command**: `gunicorn app:app`
3. Attach a **Persistent Disk** in Render:
   - **Mount Path**: `/var/data`
   - **Size**: `1 GB` (minimum)
4. Configure **Environment Variables** on Render:
   - `DATABASE_PATH` = `/var/data/quotes.db`
   - `ALLOWED_ORIGIN` = `https://<your-netlify-site>.netlify.app`
5. Deploy and verify `https://<your-render-service>.onrender.com/api/health`.

> **Important:** SQLite history survives restarts and redeployments on Render **only** when a Persistent Disk is attached and `DATABASE_PATH` points inside its mount path (`/var/data/quotes.db`).

---

## Netlify Deployment (Frontend)

1. Update `API_BASE_URL` in `frontend/script.js` so the production fallback points to your Render backend URL:
   ```js
   const API_BASE_URL =
     window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
       ? "http://127.0.0.1:5000"
       : "https://<your-render-service>.onrender.com";
   ```
2. Push the change to GitHub.
3. On Netlify, choose **Add new site -> Import an existing project**:
   - **Base directory**: `quoteflow-quote-generator/frontend` (or `frontend` if `quoteflow-quote-generator` is the repo root)
   - **Build command**: *(leave blank)*
   - **Publish directory**: `frontend` (or `.` if base directory is `frontend`)
4. Deploy and confirm `ALLOWED_ORIGIN` on Render matches your exact `https://<site>.netlify.app` URL.

---

## Testing Checklist

1. `GET /api/health` returns `{"status": "ok", "database": "connected"}`.
2. `GET /api/quote/random` fetches a real quote from DummyJSON and saves it to SQLite.
3. Repeatedly inserting the same quote preserves the original row and returns `"is_duplicate": true`.
4. `GET /api/quotes/history` returns at most 10 rows ordered newest first.
5. `GET /api/quotes/history?q=term` filters matching quote text or author.
6. `GET /api/stats` returns accurate `total_unique_quotes`, `displayed_history_count`, and `latest_quote_date`.
7. Restarting the backend preserves previously saved SQLite records.
8. Upstream timeout or HTTP error returns HTTP 504/502 with `"Unable to fetch a new quote right now. Please try again."` while existing history stays visible in the UI.

---

## Screenshots

See `screenshots/README.md` for screenshot capture slots.

---

## Future Enhancements

- Export quote history to JSON or CSV.
- Favorite/bookmark toggle for standout quotes.
- Pagination or full-archive view beyond the latest 10 quotes.
