"""Plantillas de correo de Seider."""
from html import escape

COPY = {
    "en": {
        "subject": "Seider financial report · {title}",
        "label": "FINANCIAL REPORT",
        "greeting": "Hello,",
        "body": "Your requested report, {title}, is attached as a PDF for your records.",
        "attachment": "PDF attachment",
        "thanks": "Thank you for using Seider.",
        "ignore": "If you did not request this report, you may safely disregard this message.",
        "contact": "Seider support message", "fields": ("Name", "Reply email", "Language", "Message"),
        "anonymous": "Not provided",
    },
    "es": {
        "subject": "Reporte financiero de Seider · {title}",
        "label": "REPORTE FINANCIERO",
        "greeting": "Hola:",
        "body": "Adjuntamos en PDF el reporte que solicitaste, {title}, para que puedas consultarlo o conservarlo.",
        "attachment": "Archivo PDF adjunto",
        "thanks": "Gracias por utilizar Seider.",
        "ignore": "Si no solicitaste este reporte, puedes ignorar este mensaje.",
        "contact": "Mensaje de soporte de Seider", "fields": ("Nombre", "Correo de respuesta", "Idioma", "Mensaje"),
        "anonymous": "Sin indicar",
    },
    "ja": {
        "subject": "Seider 財務レポート · {title}",
        "label": "財務レポート",
        "greeting": "こんにちは。",
        "body": "ご依頼のレポート「{title}」を PDF にて添付いたしました。記録の確認にお役立てください。",
        "attachment": "添付 PDF",
        "thanks": "Seider をご利用いただきありがとうございます。",
        "ignore": "お心当たりがない場合は、このメールを破棄してください。",
        "contact": "Seider サポートメッセージ", "fields": ("名前", "返信先", "言語", "メッセージ"),
        "anonymous": "未記入",
    },
    "ko": {
        "subject": "Seider 재무 보고서 · {title}",
        "label": "재무 보고서",
        "greeting": "안녕하세요.",
        "body": "요청하신 {title} 보고서를 PDF로 첨부했습니다. 기록을 확인하거나 보관하실 때 이용해 주세요.",
        "attachment": "PDF 첨부 파일",
        "thanks": "Seider를 이용해 주셔서 감사합니다.",
        "ignore": "요청하지 않은 보고서라면 이 메시지를 무시하셔도 됩니다.",
        "contact": "Seider 지원 메시지", "fields": ("이름", "회신 이메일", "언어", "메시지"),
        "anonymous": "미입력",
    },
}


def layout(language, label, content, footer):
    return f"""<!doctype html>
<html lang="{language}"><body style="margin:0;padding:24px 12px;background:#edf4f9;font-family:Arial,Helvetica,sans-serif;color:#263e50">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;margin:0 auto;background:#fff;border:1px solid #dbe8f0;border-radius:14px;overflow:hidden">
<tr><td style="background:#183b54;padding:24px 30px;color:#fff;font-size:25px;font-weight:700;letter-spacing:-1px">Seider<span style="color:#75bde6">.</span></td></tr>
<tr><td style="height:4px;background:#4b9bcc;font-size:0">&nbsp;</td></tr>
<tr><td style="padding:28px 30px 12px"><div style="font-size:11px;font-weight:700;letter-spacing:1.5px;color:#287fba">{escape(label)}</div></td></tr>
<tr><td style="padding:0 30px 26px;font-size:15px;line-height:1.65;color:#263e50">{content}</td></tr>
<tr><td style="padding:16px 30px;background:#f2f7fb;border-top:1px solid #dbe8f0;font-size:12px;line-height:1.5;color:#5e7485">{escape(footer)}</td></tr>
</table></body></html>"""


def make_report_email(title, language):
    t = COPY.get(language, COPY["en"])
    title = " ".join(title.split())
    body = t["body"].format(title=title)
    lines = [t["greeting"], body, t["thanks"], t["ignore"]]
    content = (
        f'<p style="margin:0 0 14px;font-weight:700">{escape(t["greeting"])}</p>'
        f'<p style="margin:0 0 18px">{escape(body)}</p>'
        '<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>'
        f'<td style="padding:14px 16px;background:#eef7fd;border:1px solid #dbe8f0;border-left:4px solid #287fba;border-radius:8px">'
        f'<span style="font-size:11px;color:#287fba;font-weight:700">PDF</span><br>'
        f'<strong style="color:#183b54">{escape(t["attachment"])}</strong><br>'
        f'<span style="font-size:13px;color:#5e7485">{escape(title)}</span></td></tr></table>'
        f'<p style="margin:20px 0 0">{escape(t["thanks"])}</p>'
    )
    return {"subject": t["subject"].format(title=title[:100]), "plain_text": "\n\n".join(lines),
            "html": layout(language if language in COPY else "en", t["label"], content, t["ignore"])}


def make_contact_email(*, name, email, message, language):
    t = COPY.get(language, COPY["en"])
    fields = list(zip(t["fields"], (name or t["anonymous"], email or t["anonymous"], language, message)))
    content = "".join(
        f'<p style="margin:12px 0 3px;font-size:12px;color:#287fba;font-weight:700">{escape(label)}</p>'
        f'<p style="margin:0 0 12px;white-space:pre-wrap">{escape(value)}</p>'
        for label, value in fields
    )
    result = {"subject": t["contact"], "plain_text": "\n\n".join(f"{k}:\n{v}" for k, v in fields),
              "html": layout(language if language in COPY else "en", t["contact"], content, "Seider · Support")}
    if email:
        result["reply_to"] = email
    return result
