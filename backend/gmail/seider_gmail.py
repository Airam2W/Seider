"""PDF de los reportes de Seider. Django lo importa: from seider_gmail import render_report.

Solo depende de reportlab.
"""
import re
from datetime import date
from html import escape
from io import BytesIO

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.platypus import HRFlowable, Paragraph, SimpleDocTemplate, Spacer

# Cambia estos valores para igualar el CSS de Seider.
PRIMARY = colors.HexColor("#4b9bcc")
DARK = colors.HexColor("#24495f")
TEXT = colors.HexColor("#425766")
MUTED = colors.HexColor("#7b8d9a")
LINE = colors.HexColor("#dce7f0")

JAPANESE, KOREAN = "HeiseiKakuGo-W5", "HYGothic-Medium"
for _font in (JAPANESE, KOREAN):
    pdfmetrics.registerFont(UnicodeCIDFont(_font))

_HANGUL = r"\u1100-\u11ff\u3130-\u318f\uac00-\ud7af"
_CJK = r"\u3000-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef"
_RUNS = re.compile(f"([{_HANGUL}]+)|([{_CJK}]+)")
_REPLACE = str.maketrans({"\u202f": " ", "\u00a0": " ", "\u2009": " ", "\u2212": "-", "\u2192": "->", "₩": "KRW "})


def _markup(text):
    """Escapa el texto y elige la fuente según el alfabeto de cada tramo."""
    text = str(text).translate(_REPLACE)
    text = re.sub(r"[\x00-\x08\x0b-\x1f]", "", text)
    out, last = [], 0
    for match in _RUNS.finditer(text):
        out.append(escape(text[last:match.start()], quote=False))
        font = KOREAN if match[1] else JAPANESE
        out.append(f'<font name="{font}">{match[0]}</font>')
        last = match.end()
    out.append(escape(text[last:], quote=False))
    return "".join(out).replace("\n", "<br/>")


def _style(name, size, color, font="Helvetica", **extra):
    return ParagraphStyle(name, fontName=font, fontSize=size, leading=size * 1.45, textColor=color, **extra)


TITLE = _style("title", 20, DARK, "Helvetica-Bold", spaceAfter=4)
SUBTITLE = _style("subtitle", 10, MUTED)
HEADING = _style("heading", 13, DARK, "Helvetica-Bold", spaceBefore=14, spaceAfter=4, keepWithNext=1)
ROW = _style("row", 10, TEXT, spaceAfter=5)


def _decorate(canvas, doc):
    width, height = A4
    canvas.saveState()
    canvas.setFont("Helvetica-Bold", 16)
    canvas.setFillColor(DARK)
    canvas.drawString(18 * mm, height - 16 * mm, "seider")
    canvas.setFillColor(PRIMARY)
    canvas.drawString(18 * mm + canvas.stringWidth("seider", "Helvetica-Bold", 16), height - 16 * mm, ".")
    canvas.setStrokeColor(PRIMARY)
    canvas.setLineWidth(1.5)
    canvas.line(18 * mm, height - 20 * mm, width - 18 * mm, height - 20 * mm)
    canvas.setFont("Helvetica", 8)
    canvas.setFillColor(MUTED)
    canvas.drawString(18 * mm, 11 * mm, date.today().isoformat())
    canvas.drawRightString(width - 18 * mm, 11 * mm, str(doc.page))
    canvas.restoreState()


def render_report(report):
    """report = {"title", "subtitle"?, "sections": [{"heading", "rows": [str]}]} -> bytes del PDF."""
    buffer = BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm,
                            topMargin=27 * mm, bottomMargin=20 * mm, title=report["title"], author="Seider")
    story = [Paragraph(_markup(report["title"]), TITLE)]
    if report.get("subtitle"):
        story.append(Paragraph(_markup(report["subtitle"]), SUBTITLE))
    story.append(Spacer(1, 4 * mm))
    for section in report["sections"]:
        story.append(Paragraph(_markup(section["heading"]), HEADING))
        story.append(HRFlowable(width="100%", color=LINE, spaceAfter=6))
        story.extend(Paragraph(_markup(row) or "&nbsp;", ROW) for row in section["rows"])
    doc.build(story, onFirstPage=_decorate, onLaterPages=_decorate)
    return buffer.getvalue()
