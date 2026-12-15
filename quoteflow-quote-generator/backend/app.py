"""Flask backend API for QUOTEFLOW."""

from __future__ import annotations

import logging
import os
import sqlite3
from datetime import datetime, timezone
from typing import Any, Dict, Tuple

import requests
from dotenv import load_dotenv
from flask import Flask, Response, jsonify, request
from flask_cors import CORS

from database import (
    check_db_health,
    get_quote_history,
    get_quote_stats,
    init_db,
    normalize_text,
    save_unique_quote,
)

load_dotenv()

DUMMYJSON_RANDOM_URL = "https://dummyjson.com/quotes/random"
REQUEST_TIMEOUT_SECONDS = 8
FRIENDLY_FETCH_ERROR = "Unable to fetch a new quote right now. Please try again."

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("quoteflow")


def _parse_allowed_origins() -> Any:
    raw = os.environ.get("ALLOWED_ORIGIN", "").strip()
    if not raw:
        return [
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "http://localhost:5500",
            "http://127.0.0.1:5500",
            "http://localhost:8080",
            "http://127.0.0.1:8080",
        ]
    origins = [origin.strip() for origin in raw.split(",") if origin.strip()]
    return origins


def create_app() -> Flask:
    app = Flask(__name__)

    allowed_origins = _parse_allowed_origins()
    CORS(
        app,
        resources={r"/api/*": {"origins": allowed_origins}},
        methods=["GET", "OPTIONS"],
        allow_headers=["Content-Type"],
    )

    # Ensure SQLite database and schema are initialized automatically on startup
    init_db()

    @app.get("/api/health")
    def health() -> Tuple[Response, int]:
        connected = check_db_health()
        status_code = 200 if connected else 503
        return (
            jsonify(
                {
                    "status": "ok" if connected else "error",
                    "database": "connected" if connected else "disconnected",
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                }
            ),
            status_code,
        )

    @app.get("/api/quote/random")
    def random_quote() -> Tuple[Response, int]:
        try:
            upstream = requests.get(
                DUMMYJSON_RANDOM_URL,
                headers={"Accept": "application/json"},
                timeout=REQUEST_TIMEOUT_SECONDS,
            )
            upstream.raise_for_status()
        except requests.Timeout:
            logger.warning("Upstream quote API timed out after %ss.", REQUEST_TIMEOUT_SECONDS)
            return jsonify({"error": FRIENDLY_FETCH_ERROR}), 504
        except requests.RequestException as exc:
            logger.warning("Upstream quote API request failed: %s", exc)
            return jsonify({"error": FRIENDLY_FETCH_ERROR}), 502

        try:
            payload: Dict[str, Any] = upstream.json()
        except ValueError:
            logger.warning("Upstream quote API returned invalid JSON.")
            return jsonify({"error": FRIENDLY_FETCH_ERROR}), 502

        if not isinstance(payload, dict):
            return jsonify({"error": FRIENDLY_FETCH_ERROR}), 502

        raw_quote = payload.get("quote")
        raw_author = payload.get("author")

        if not isinstance(raw_quote, str) or not isinstance(raw_author, str):
            logger.warning("Upstream payload missing quote or author fields.")
            return jsonify({"error": FRIENDLY_FETCH_ERROR}), 502

        quote_text = normalize_text(raw_quote)
        author = normalize_text(raw_author)
        if not quote_text or not author:
            logger.warning("Upstream payload contained empty quote or author.")
            return jsonify({"error": FRIENDLY_FETCH_ERROR}), 502

        try:
            result = save_unique_quote(quote_text, author)
            status_code = 200 if result["is_duplicate"] else 201
            return jsonify(result), status_code
        except sqlite3.Error as exc:
            logger.error("SQLite error while saving quote: %s", exc)
            return jsonify({"error": "Unable to save quote right now. Please try again."}), 500

    @app.get("/api/quotes/history")
    def quotes_history() -> Tuple[Response, int]:
        search = request.args.get("q", default="", type=str)
        try:
            history = get_quote_history(search_query=search)
            return jsonify(history), 200
        except sqlite3.Error as exc:
            logger.error("SQLite error while reading quote history: %s", exc)
            return jsonify({"error": "Unable to load quote history right now. Please try again."}), 500

    @app.get("/api/stats")
    def stats() -> Tuple[Response, int]:
        try:
            summary = get_quote_stats()
            return jsonify(summary), 200
        except sqlite3.Error as exc:
            logger.error("SQLite error while reading stats: %s", exc)
            return jsonify({"error": "Unable to load quote statistics right now."}), 500

    return app


app = create_app()

if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    app.run(host="0.0.0.0", port=port, debug=False)
