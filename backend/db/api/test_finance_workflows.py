"""Flujos financieros con SQLite de pruebas y servicios externos simulados."""
from datetime import date
from unittest.mock import patch

from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient


class FinanceWorkflows(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        response = self.client.post("/api/auth/register/", {
            "name": "Ana Test", "email": "ana@example.com", "password": "Example-Long-Password-123"
        }, format="json")
        self.assertEqual(response.status_code, 201)

    def onboarding(self):
        response = self.client.post("/api/onboarding/complete/", {
            "baseCurrency": "USD", "goal": "daily_spending", "discovery": "prefer_not_to_say"
        }, format="json")
        self.assertEqual(response.status_code, 200)
        return self.client.get("/api/categories/").data["categories"]

    def test_onboarding_templates_and_preferences(self):
        # Cambiar la meta no debe reemplazar las categorías existentes.
        categories = self.onboarding()
        self.assertIn("Income", [item["name"] for item in categories])
        before = {item["id"] for item in categories}
        response = self.client.patch("/api/preferences/", {"goal": "save_money"}, format="json")
        self.assertEqual(response.status_code, 200)
        after = self.client.get("/api/categories/").data["categories"]
        self.assertEqual(before, {item["id"] for item in after})

    def test_entry_search_and_analytics(self):
        # Una compra y un ingreso deben reflejarse en búsqueda y resúmenes.
        categories = {item["name"]: item for item in self.onboarding()}
        food = categories["Food"]
        income = categories["Income"]
        def line(category, incoming, outgoing):
            return {"categoryId": category["id"], "subcategoryId": category["subcategories"][0]["id"],
                    "income": incoming, "expense": outgoing}
        with patch("api.views._get_historical_rates", return_value=({"USD": 1}, date(2026, 6, 15))):
            response = self.client.post("/api/entries/", {
                "date": "2026-06-15", "currency": "USD", "notes": "Weekly groceries",
                "lines": [line(food, "0", "25"), line(income, "100", "0")]
            }, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        entry = response.data["entry"]
        self.assertEqual(len(entry["lines"]), 2)
        self.assertEqual(float(entry["total"]), 75)
        found = self.client.get("/api/entries/search/", {"q": "groceries"})
        self.assertEqual(found.status_code, 200)
        self.assertEqual(len(found.data["entries"]), 1)
        spending = self.client.get("/api/analytics/spending/", {"today": "2026-06-15", "range": "30", "currency": "USD"})
        self.assertEqual(spending.status_code, 200)
        self.assertEqual(float(spending.data["expense"]), 25)
        comparison = self.client.get("/api/analytics/compare/", {
            "today": "2026-06-15", "period": "month", "mode": "elapsed", "currency": "USD"})
        self.assertEqual(comparison.status_code, 200)
        self.assertEqual(len(comparison.data["history"]), 6)

    def test_report_download_and_support_forwarding(self):
        # El PDF se genera localmente y el envío se sustituye por un simulador.
        report = {"title": "Timeline", "subtitle": "June", "language": "es",
                  "action": "download", "sections": [{"heading": "Food", "rows": ["Groceries: 25 USD"]}]}
        response = self.client.post("/api/reports/", report, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.content.startswith(b"%PDF"))
        with patch("api.reports.forward_mail", return_value=True) as send:
            response = self.client.post("/api/support/", {
                "message": "I need help reviewing my financial timeline.", "language": "en"
            }, format="json")
        self.assertEqual(response.status_code, 202)
        send.assert_called_once()

    def test_entry_edit_and_delete(self):
        # Editar recalcula el total y eliminar retira el registro del Timeline.
        food = next(item for item in self.onboarding() if item["name"] == "Food")
        line = {"categoryId": food["id"], "subcategoryId": food["subcategories"][0]["id"],
                "income": "0", "expense": "12"}
        payload = {"date": "2026-06-15", "currency": "USD", "lines": [line], "notes": "Lunch"}
        with patch("api.views._get_historical_rates", return_value=({"USD": 1}, date(2026, 6, 15))):
            created = self.client.post("/api/entries/", payload, format="json")
            self.assertEqual(created.status_code, 201)
            entry_id = created.data["entry"]["id"]
            line["expense"] = "18"
            edited = self.client.put(f"/api/entries/{entry_id}/", payload, format="json")
        self.assertEqual(edited.status_code, 200)
        self.assertEqual(float(edited.data["entry"]["total"]), -18)
        self.assertEqual(self.client.delete(f"/api/entries/{entry_id}/").status_code, 204)
        self.assertEqual(self.client.get("/api/entries/").data["entries"], [])
