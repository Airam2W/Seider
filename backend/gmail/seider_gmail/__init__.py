import importlib
import os
from io import BytesIO

from flask import Flask, Response, request
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer
from xml.sax.saxutils import escape


def render_report(report):
    language = report.get("language", "en")
    font = {"ja": "HeiseiMin-W3", "ko": "HYGoThic-Medium"}.get(language, "Helvetica")
    if font != "Helvetica" and font not in pdfmetrics.getRegisteredFontNames():
        pdfmetrics.registerFont(UnicodeCIDFont(font))
    buffer = BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=(210 * mm, 297 * mm),
                            rightMargin=20 * mm, leftMargin=20 * mm,
                            topMargin=25 * mm, bottomMargin=22 * mm)
    styles = getSampleStyleSheet()
    body = ParagraphStyle("SeiderBody", parent=styles["BodyText"], fontName=font,
                          textColor=colors.HexColor("#263c50"), leading=15, wordWrap="CJK")
    title = ParagraphStyle("SeiderTitle", parent=body, fontSize=22, leading=28,
                           textColor=colors.HexColor("#176b9e"))
    heading = ParagraphStyle("SeiderHeading", parent=body, fontSize=15, leading=20,
                             textColor=colors.HexColor("#176b9e"), spaceBefore=12)
    def paragraph(value, style=body):
        return Paragraph(escape(str(value)).replace("\n", "<br/>"), style)
    story = [paragraph("SEIDER", heading), paragraph(report["title"], title),
             paragraph(report.get("subtitle", "")), Spacer(1, 8 * mm)]
    for section in report.get("sections", []):
        story.append(paragraph(section.get("heading", ""), heading))
        for row in section.get("rows", []):
            story.extend([paragraph(row), Spacer(1, 2 * mm)])
    def footer(canvas, document):
        canvas.setStrokeColor(colors.HexColor("#d8e7f1"))
        canvas.line(20 * mm, 17 * mm, 190 * mm, 17 * mm)
        canvas.setFont("Helvetica", 9)
        canvas.setFillColor(colors.HexColor("#61788a"))
        canvas.drawString(20 * mm, 12 * mm, "Seider")
        canvas.drawRightString(190 * mm, 12 * mm, str(document.page))
    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    return buffer.getvalue()


def load_mailer():
    """Load the delivery function supplied by the deployment."""
    location = os.getenv("SEIDER_MAIL_ADAPTER", "")
    if not location:
        return None
    module, name = location.split(":", 1)
    return getattr(importlib.import_module(module), name)


def create_app(mailer=None):
    app = Flask(__name__)
    send = mailer if mailer is not None else load_mailer()
    app.config["MAX_CONTENT_LENGTH"] = 16 * 1024 * 1024

    def deliver(**message):
        if send is None:
            return {"code": "delivery_not_configured"}, 503
        try:
            send(**message)
        except Exception:
            return {"code": "delivery_failed"}, 502
        return {"sent": True}, 202

    @app.get("/health")
    def health():
        return {"status": "ok", "service": "seider-gmail-pdf"}

    @app.post("/reports/pdf")
    def pdf():
        report = request.get_json()
        if not isinstance(report, dict):
            return {"code": "invalid_report"}, 400
        try:
            return Response(render_report(report), mimetype="application/pdf")
        except (KeyError, TypeError, ValueError):
            return {"code": "invalid_report"}, 400

    @app.post("/api/contact")
    def contact():
        data = request.get_json(silent=True) or {}
        if not isinstance(data, dict):
            return {"code": "invalid_contact"}, 400
        language = data.get("language", "en")
        name = str(data.get("name") or "").strip()
        email = str(data.get("email") or "").strip()
        message = str(data.get("message") or "").strip()
        if language not in ("en", "es", "ja", "ko") or len(name) > 80 or not 20 <= len(message) <= 3000 or len(email) > 254:
            return {"code": "invalid_contact"}, 400
        subjects = {"en": "Anonymous Seider support message", "es": "Mensaje anónimo de soporte de Seider",
                    "ja": "Seider サポートへの匿名メッセージ", "ko": "Seider 익명 지원 메시지"}
        return deliver(to="airam2ww@gmail.com", subject=subjects[language],
                       text=f"{name or '—'}\n{email or '—'}\n\n{message}",
                       reply_to=email or None, attachment=None)

    @app.post("/api/reports/email")
    def report_email():
        data = request.get_json(silent=True) or {}
        if not isinstance(data, dict):
            return {"code": "invalid_report"}, 400
        recipient = data.get("recipient", "")
        report = data.get("report")
        if not isinstance(recipient, str) or not recipient or not isinstance(report, dict):
            return {"code": "invalid_report"}, 400
        try:
            attachment = render_report(report)
            subject, message = email_content(report["title"], report.get("language", "en"))
        except (KeyError, TypeError, ValueError):
            return {"code": "invalid_report"}, 400
        return deliver(to=recipient, subject=subject, text=message,
                       reply_to=None, attachment=attachment)

    return app


def email_content(kind, language):
    copy = {
        "en": ("Your Seider report", "Your requested report is attached as a PDF."),
        "es": ("Tu reporte de Seider", "Adjuntamos en PDF el reporte que solicitaste."),
        "ja": ("Seider レポート", "ご依頼のレポートを PDF で添付しました。"),
        "ko": ("Seider 보고서", "요청하신 보고서를 PDF로 첨부했어요."),
    }
    subject, message = copy.get(language, copy["en"])
    return subject, message
