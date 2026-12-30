"""Pruebas de entrega simulada y generación de PDF, sin enviar correos reales."""
import unittest

from app import create_app
from email_templates import make_report_email
from pdf_reports import render_report, report_filename


class RecordingMailer:
    def __init__(self):
        self.messages = []

    def send(self, **message):
        self.messages.append(message)


class GmailTests(unittest.TestCase):
    def setUp(self):
        self.mailer = RecordingMailer()
        self.app = create_app({"SEIDER_JWT_SECRET": "test-only-" * 5}, mailer=self.mailer)
        self.client = self.app.test_client()
        self.headers = {"Authorization": "Bearer " + "test-only-" * 5}
        self.report = {"title": "Spending insights", "subtitle": "Last 30 days",
                       "language": "en", "sections": [
                           {"heading": "Food", "rows": ["Groceries: $25.00"]}]}

    def test_health(self):
        self.assertEqual(self.client.get("/health").json["status"], "ok")

    def test_contact_delivery(self):
        # El correo de soporte admite un remitente anónimo.
        response = self.client.post("/api/contact", headers=self.headers, json={
            "message": "I would like help reviewing my monthly report.", "language": "en"})
        self.assertEqual(response.status_code, 202)
        self.assertEqual(self.mailer.messages[0]["to"], "airam2ww@gmail.com")

    def test_report_attachment_and_filename(self):
        # El adaptador recibe un PDF real y un nombre que identifica el reporte.
        response = self.client.post("/api/reports/email", headers=self.headers, json={
            "recipient": "reader@example.com", "report": self.report})
        self.assertEqual(response.status_code, 202)
        message = self.mailer.messages[0]
        self.assertEqual(message["to"], "reader@example.com")
        self.assertTrue(message["pdf"].startswith(b"%PDF"))
        self.assertIn("spending-insights", message["filename"])

    def test_localized_reports(self):
        # Cada idioma debe poder generar tanto el documento como el mensaje.
        for language in ("en", "es", "ja", "ko"):
            with self.subTest(language=language):
                report = {**self.report, "language": language}
                self.assertTrue(render_report(report).startswith(b"%PDF"))
                self.assertTrue(make_report_email(report["title"], language)["subject"])
                self.assertTrue(report_filename(report).endswith(".pdf"))


if __name__ == "__main__":
    unittest.main()
