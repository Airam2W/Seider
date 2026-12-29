"""Servidor Gmail de Seider. Solo lo llama Django (nunca el navegador)."""
import hmac
import logging
import math
import os
import re
import threading
import time
from pathlib import Path

from dotenv import load_dotenv
from flask import Flask, jsonify, request
from werkzeug.exceptions import HTTPException

from email_templates import COPY, make_contact_email, make_report_email
from pdf_reports import render_report, report_filename

log = logging.getLogger("seider-gmail")
EMAIL = re.compile(r"[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+")
MAX_BODY = 10 * 1024 * 1024
MAX_ROWS = 20000


class RateLimiter:
    """Ventana fija en memoria (usar un solo worker)."""

    def __init__(self, limit, window):
        self.limit, self.window = limit, window
        self._hits = {}
        self._lock = threading.Lock()

    def allow(self, key):
        now = time.monotonic()
        with self._lock:
            self._hits = {k: v for k, v in self._hits.items() if v[1] > now}
            count, reset = self._hits.get(key, (0, now + self.window))
            self._hits[key] = (count + 1, reset)
        return count < self.limit


def _is_email(value):
    return isinstance(value, str) and len(value) <= 254 and bool(EMAIL.fullmatch(value))


def _text(value, maximum, required=False):
    """Texto recortado, o None si no es válido."""
    if not isinstance(value, str) or len(value.strip()) > maximum or (required and not value.strip()):
        return None
    return value.strip()


def parse_contact(body):
    name = _text(body.get("name", ""), 80)
    email = _text(body.get("email", ""), 254)
    message = _text(body.get("message"), 3000, required=True)
    language = body.get("language", "en")
    if (name is None or re.search(r"[\r\n\0]", name) or email is None or (email and not _is_email(email))
            or message is None or len(message) < 20 or language not in COPY):
        return None
    return {"name": name, "email": email, "message": message, "language": language}


def parse_report(report):
    if not isinstance(report, dict):
        return None
    title = _text(report.get("title"), 200, required=True)
    subtitle = _text(report.get("subtitle", ""), 300)
    language = report.get("language", "en")
    sections = report.get("sections")
    if title is None or subtitle is None or language not in COPY or not isinstance(sections, list) or len(sections) > 5000:
        return None
    total = 0
    for section in sections:
        if not isinstance(section, dict):
            return None
        rows = section.get("rows")
        if (_text(section.get("heading"), 200) is None or not isinstance(rows, list)
                or any(_text(row, 3000) is None for row in rows)):
            return None
        total += len(rows) + 1
    if total > MAX_ROWS:
        return None
    return {"title": title, "subtitle": subtitle, "language": language, "sections": sections}


def create_app(env=None, mailer=None):
    if env is None:
        load_dotenv(Path(__file__).with_name(".env"))
        env = os.environ
    secret = env.get("SEIDER_JWT_SECRET") or ""
    if len(secret) < 32:
        raise RuntimeError("SEIDER_JWT_SECRET debe tener al menos 32 caracteres (el mismo en Django).")
    support_email = (env.get("SEIDER_SUPPORT_EMAIL") or "airam2ww@gmail.com").strip()
    if not _is_email(support_email):
        raise RuntimeError("SEIDER_SUPPORT_EMAIL no es una dirección válida.")
    if mailer is None:
        from mail_service import GmailService
        mailer = GmailService(env)

    app = Flask(__name__)
    app.config["MAX_CONTENT_LENGTH"] = MAX_BODY
    contact_limit = RateLimiter(30, 60 * 60)  # global: Django ya limita por visitante
    report_limit = RateLimiter(10, 60 * 60)   # por destinatario

    def error(code, status):
        return jsonify(code=code), status

    @app.before_request
    def authenticate():
        if request.path.startswith("/api/"):
            given = request.headers.get("Authorization", "")
            if not hmac.compare_digest(given.encode(), f"Bearer {secret}".encode()):
                return error("unauthorized", 401)
        return None

    def deliver(**mail):
        try:
            mailer.send(**mail)
        except Exception as exc:
            log.error("Gmail delivery failed: %s", getattr(exc, "code", type(exc).__name__))
            return error("delivery_failed", 502)
        return jsonify(sent=True), 202

    @app.get("/health")
    def health():
        return jsonify(status="ok", service="seider-gmail")

    @app.post("/api/contact")
    def contact():
        body = request.get_json(silent=True)
        values = parse_contact(body) if isinstance(body, dict) else None
        if not values:
            return error("invalid_request", 400)
        if not contact_limit.allow("contact"):
            return error("rate_limited", 429)
        return deliver(to=support_email, **make_contact_email(**values))

    @app.post("/api/reports/email")
    def report_email():
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            return error("invalid_request", 400)
        recipient, report = body.get("recipient"), parse_report(body.get("report"))
        if not _is_email(recipient) or not report:
            return error("invalid_request", 400)
        if not report_limit.allow(recipient.lower()):
            return error("rate_limited", 429)
        return deliver(to=recipient, pdf=render_report(report), filename=report_filename(report),
                       **make_report_email(report["title"], report["language"]))

    @app.errorhandler(Exception)
    def unexpected(exc):
        if isinstance(exc, HTTPException):
            return exc
        log.error("Request failed: %s", type(exc).__name__)
        return error("server_error", 500)

    return app


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    application = create_app()
    application.run(host=os.environ.get("HOST", "127.0.0.1"), port=int(os.environ.get("PORT", 4000)))
