"""Diseño y nombres de los reportes financieros de Seider."""
import re
import unicodedata
from datetime import date
from html import escape
from io import BytesIO

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.platypus import LongTable, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

DARK = colors.HexColor("#183b54")
BLUE = colors.HexColor("#287fba")
LIGHT = colors.HexColor("#eef7fd")
INK = colors.HexColor("#263e50")
MUTED = colors.HexColor("#5e7485")
LINE = colors.HexColor("#dbe8f0")
WHITE = colors.white
JAPANESE, KOREAN = "HeiseiKakuGo-W5", "HYGothic-Medium"
for font in (JAPANESE, KOREAN):
    pdfmetrics.registerFont(UnicodeCIDFont(font))

LABELS = {
    "en": ("FINANCIAL REPORT", "Prepared", "Page", "Seider · Personal finance"),
    "es": ("REPORTE FINANCIERO", "Preparado", "Página", "Seider · Finanzas personales"),
    "ja": ("財務レポート", "作成日", "ページ", "Seider · 個人の財務管理"),
    "ko": ("재무 보고서", "작성일", "페이지", "Seider · 개인 금융"),
}
_RUNS = re.compile(r"([\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]+)|([\u3000-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]+)")
_REPLACE = str.maketrans({"\u202f": " ", "\u00a0": " ", "\u2009": " ", "\u2212": "-", "\u2192": "->", "₩": "KRW "})


def markup(value):
    text = re.sub(r"[\x00-\x08\x0b-\x1f]", "", str(value).translate(_REPLACE))
    parts, last = [], 0
    for match in _RUNS.finditer(text):
        parts.append(escape(text[last:match.start()], quote=False))
        parts.append(f'<font name="{KOREAN if match[1] else JAPANESE}">{escape(match[0])}</font>')
        last = match.end()
    parts.append(escape(text[last:], quote=False))
    return "".join(parts).replace("\n", "<br/>")


def report_filename(report):
    parts = [report.get("title", "report"), report.get("subtitle", "")]
    value = unicodedata.normalize("NFKC", "-".join(parts)).lower()
    slug = re.sub(r"[^\w]+", "-", value, flags=re.UNICODE).strip("-_")[:110].rstrip("-_")
    return f"seider-{slug or 'report'}.pdf"


def style(name, size, color, bold=False, **kwargs):
    return ParagraphStyle(name, fontName="Helvetica-Bold" if bold else "Helvetica",
                          fontSize=size, leading=size * 1.45, textColor=color,
                          splitLongWords=True, **kwargs)


TITLE = style("title", 23, DARK, True)
SUB = style("subtitle", 11, MUTED)
SECTION = style("section", 12, DARK, True)
ROW = style("row", 10, INK)
VALUE = style("value", 10, DARK, True, alignment=2)


def para(value, appearance):
    return Paragraph(markup(value) or "&#160;", appearance)


def decorate(canvas, doc):
    width, height = A4
    label, _, page, footer = LABELS.get(doc.language, LABELS["en"])
    canvas.saveState()
    canvas.setFillColor(DARK)
    canvas.rect(0, height - 23 * mm, width, 23 * mm, fill=1, stroke=0)
    # Seider mark, formed with three ascending bars.
    for index, bar in enumerate((3, 5, 7)):
        canvas.setFillColor(colors.HexColor(("#75bde6", "#4b9bcc", "#b8e2fa")[index]))
        canvas.roundRect((18 + index * 2.8) * mm, height - 15 * mm, 1.8 * mm, bar * mm, 0.8 * mm, fill=1, stroke=0)
    canvas.setFillColor(WHITE)
    canvas.setFont("Helvetica-Bold", 17)
    canvas.drawString(29 * mm, height - 14 * mm, "Seider")
    canvas.setStrokeColor(LINE)
    canvas.line(18 * mm, 17 * mm, width - 18 * mm, 17 * mm)
    canvas.setFillColor(MUTED)
    canvas.setFont("Helvetica", 8)
    canvas.drawRightString(width - 18 * mm, 11 * mm, str(doc.page))
    # Paragraph supports the same CJK fonts as the report body.
    small = style("footer", 8, MUTED)
    p = para(footer, small)
    p.wrapOn(canvas, 130 * mm, 12 * mm)
    p.drawOn(canvas, 18 * mm, 9 * mm)
    canvas.restoreState()


def render_report(report):
    language = report.get("language", "en")
    label, prepared, _, _ = LABELS.get(language, LABELS["en"])
    buffer = BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm,
                            topMargin=29 * mm, bottomMargin=23 * mm,
                            title=report["title"], author="Seider")
    doc.language = language
    width = A4[0] - 36 * mm
    eyebrow = style("eyebrow", 9, BLUE, True)
    hero = Table([[para(label, eyebrow)], [para(report["title"], TITLE)],
                  [para(report.get("subtitle", ""), SUB)],
                  [para(f"{prepared} · {date.today().isoformat()}", SUB)]],
                 colWidths=[width], hAlign="LEFT")
    hero.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), LIGHT),
        ("BOX", (0, 0), (-1, -1), 0.6, LINE),
        ("LINEBEFORE", (0, 0), (0, -1), 3, BLUE),
        ("LEFTPADDING", (0, 0), (-1, -1), 13),
        ("RIGHTPADDING", (0, 0), (-1, -1), 13),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("TOPPADDING", (0, 0), (-1, 0), 11),
        ("BOTTOMPADDING", (0, -1), (-1, -1), 11),
    ]))
    story = [hero, Spacer(1, 6 * mm)]
    for section in report.get("sections", []):
        data = [[para(section["heading"], SECTION), ""]]
        commands = [
            ("SPAN", (0, 0), (1, 0)), ("BACKGROUND", (0, 0), (-1, 0), LIGHT),
            ("LINEBELOW", (0, 0), (-1, 0), 0.8, BLUE),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("LEFTPADDING", (0, 0), (-1, -1), 10),
            ("RIGHTPADDING", (0, 0), (-1, -1), 10),
            ("TOPPADDING", (0, 0), (-1, -1), 7),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
        ]
        for row in section["rows"]:
            text = str(row)
            split = None
            for separator in (": ", " · "):
                if separator in text:
                    left, right = text.rsplit(separator, 1)
                    if len(right) < 85 and any(c.isdigit() for c in right):
                        split = (left, right)
                        break
            index = len(data)
            if split:
                data.append([para(split[0], ROW), para(split[1], VALUE)])
            else:
                data.append([para(text, ROW), ""])
                commands.append(("SPAN", (0, index), (1, index)))
            if index % 2 == 0:
                commands.append(("BACKGROUND", (0, index), (-1, index), colors.HexColor("#f8fafc")))
            commands.append(("LINEBELOW", (0, index), (-1, index), 0.35, LINE))
        table = LongTable(data, colWidths=[width * .65, width * .35], repeatRows=1,
                          splitInRow=1, hAlign="LEFT")
        table.setStyle(TableStyle(commands))
        story.extend([table, Spacer(1, 4 * mm)])
    doc.build(story, onFirstPage=decorate, onLaterPages=decorate)
    return buffer.getvalue()
