"""Pruebas funcionales del motor con fechas y datos financieros deterministas."""
import asyncio
import json
import unittest
from datetime import date, timedelta
from decimal import Decimal

from main import app
from predictor import InsufficientHistory, forecast_with_metadata, prepare_history
from schemas import PredictionRequest

REFERENCE = date(2026, 6, 15)


def observation(day, currency="USD", rates=None):
    return {"fecha": day, "moneda": currency, "tipos_cambio": rates or {},
            "notas": "<p>Weekly groceries</p>", "total_final": Decimal("-25"),
            "grupos": [{"categoria": "Food", "lineas": [
                {"subcategoria": "Groceries", "income": Decimal(0), "expense": Decimal(25)}]}]}


class ForecastTests(unittest.TestCase):
    def test_health(self):
        # El servicio debe responder aunque no existan datos de entrenamiento.
        messages = []

        async def receive():
            return {"type": "http.request", "body": b"", "more_body": False}

        async def send(message):
            messages.append(message)

        scope = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1",
                 "method": "GET", "scheme": "http", "path": "/health",
                 "raw_path": b"/health", "query_string": b"", "headers": [],
                 "server": ("testserver", 80), "client": ("testclient", 123)}
        asyncio.run(app(scope, receive, send))
        self.assertEqual(messages[0]["status"], 200)
        self.assertEqual(json.loads(messages[1]["body"]), {"status": "ok"})

    def test_short_horizon_returns_nearest_estimate(self):
        # Hoy y mañana usan una estimación cercana con una sola observación.
        history = [observation(REFERENCE - timedelta(days=1))]
        for horizon, expected in (("today", REFERENCE), ("tomorrow", REFERENCE + timedelta(days=1))):
            with self.subTest(horizon=horizon):
                entries, meta = forecast_with_metadata(history, horizon, REFERENCE)
                self.assertEqual(len(entries), 1)
                self.assertEqual(entries[0]["fecha"], expected)
                self.assertEqual(entries[0]["total_final"], Decimal("-25.00"))
                self.assertTrue(entries[0]["is_predicted"])
                self.assertEqual(entries[0]["notas"], "Weekly groceries")
                self.assertEqual(meta["count"], 1)

    def test_week_requires_multiple_dates(self):
        # Los horizontes largos requieren suficiente historial.
        with self.assertRaises(InsufficientHistory):
            forecast_with_metadata([observation(REFERENCE - timedelta(days=1))], "week", REFERENCE)

    def test_frequency_and_conversion(self):
        # Las tasas históricas convierten importes antes de calcular el pronóstico.
        history = [observation(REFERENCE - timedelta(days=7 * n), "MXN", {"USD": "0.05"})
                   for n in range(1, 6)]
        series, count, days, skipped = prepare_history(history, REFERENCE, "USD")
        self.assertEqual((count, days, skipped), (5, 5, 0))
        self.assertEqual(next(iter(next(iter(series.values())).values()))[1], Decimal("1.25"))
        entries, meta = forecast_with_metadata(history, "week", REFERENCE, "USD")
        self.assertEqual(meta["method"], "frequency")
        self.assertEqual(entries[0]["total_final"], Decimal("-1.25"))

    def test_forest_and_schema(self):
        # La ruta de entrenamiento produce importes agrupados dentro del horizonte.
        history = [observation(REFERENCE - timedelta(days=n)) for n in range(1, 22)]
        payload = PredictionRequest(user_id=1, horizon="week", history=history, reference_date=REFERENCE)
        entries, meta = forecast_with_metadata([x.model_dump() for x in payload.history], "week", REFERENCE)
        self.assertEqual(meta["method"], "random_forest")
        self.assertTrue(entries)
        self.assertTrue(all(REFERENCE < entry["fecha"] <= REFERENCE + timedelta(days=7) for entry in entries))
        for entry in entries:
            self.assertEqual(entry["total_final"], Decimal("-25.00"))
            self.assertEqual(entry["grupos"][0]["categoria"], "Food")


if __name__ == "__main__":
    unittest.main()
