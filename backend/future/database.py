import os
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine

load_dotenv(Path(__file__).resolve().parent / ".env")


@lru_cache(maxsize=1)
def get_engine() -> Engine:
    url = os.environ.get("DATABASE_URL", "")
    if not url:
        raise RuntimeError("DATABASE_URL is not configured")
    if url.startswith("postgres://"):
        url = "postgresql+psycopg://" + url.removeprefix("postgres://")
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url.removeprefix("postgresql://")
    return create_engine(url, pool_size=1, max_overflow=0, pool_pre_ping=True)


def load_history(user_id: int, reference_date: date, include_today: bool = False) -> list[dict]:
    # Limit the sample before joining lines so a large entry cannot displace other dates.
    statement = text("""
        WITH recent AS (
            SELECT id, entry_date, total, currency, rates, notes
            FROM api_entry
            WHERE user_id = :user_id AND entry_date >= :start AND entry_date < :end
            ORDER BY entry_date DESC, id DESC
            LIMIT 2000
        )
        SELECT e.id, e.entry_date, e.total, e.currency, e.rates, e.notes,
               c.name AS category, s.name AS subcategory, l.income, l.expense
        FROM recent e
        JOIN api_entryline l ON l.entry_id = e.id
        JOIN api_category c ON c.id = l.category_id
        LEFT JOIN api_subcategory s ON s.id = l.subcategory_id
        ORDER BY e.entry_date, e.id, c.id, s.id
    """)
    entries: dict[int, dict] = {}
    with get_engine().connect() as connection:
        connection.exec_driver_sql("SET TRANSACTION READ ONLY")
        rows = connection.execution_options(stream_results=True).execute(statement, {
            "user_id": user_id, "start": reference_date - timedelta(days=730), "end": reference_date + timedelta(days=1) if include_today else reference_date,
        }).mappings()
        for index, row in enumerate(rows):
            if index >= 20000:
                raise RuntimeError("History exceeds the supported line limit.")
            entry = entries.setdefault(row["id"], {
                "fecha": row["entry_date"], "total_final": row["total"], "moneda": row["currency"],
                "notas": row["notes"] or "",
                "tipos_cambio": row["rates"] or {}, "grupos": {},
            })
            if not row["subcategory"]:
                continue
            group = entry["grupos"].setdefault(row["category"], [])
            group.append({"subcategoria": row["subcategory"], "income": row["income"], "expense": row["expense"]})
    return [{**entry, "grupos": [{"categoria": name, "lineas": lines}
                                for name, lines in entry["grupos"].items()]}
            for entry in entries.values()]
