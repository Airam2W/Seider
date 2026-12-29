from html import escape

SUPPORT_SUBJECT = "Mensaje anónimo de soporte de Seider"

COPY = {
    "es": {
        "subject": "Tu reporte de Seider · {title}",
        "greeting": "Hola:",
        "body": "Te enviamos el reporte que solicitaste, «{title}», en el PDF adjunto.",
        "thanks": "Gracias por usar Seider.",
        "ignore": "Si no solicitaste este correo, puedes ignorarlo.",
    },
    "en": {
        "subject": "Your Seider report · {title}",
        "greeting": "Hello,",
        "body": "The report you requested, “{title}”, is attached as a PDF.",
        "thanks": "Thank you for using Seider.",
        "ignore": "If you did not request this email, you can ignore it.",
    },
    "ja": {
        "subject": "Seiderレポート · {title}",
        "greeting": "こんにちは。",
        "body": "ご依頼のレポート「{title}」をPDFで添付いたします。",
        "thanks": "Seiderをご利用いただきありがとうございます。",
        "ignore": "このメールに心当たりがない場合は、破棄してください。",
    },
    "ko": {
        "subject": "Seider 보고서 · {title}",
        "greeting": "안녕하세요.",
        "body": "요청하신 보고서 ‘{title}’을(를) PDF로 첨부해 드립니다.",
        "thanks": "Seider를 이용해 주셔서 감사합니다.",
        "ignore": "요청하지 않은 메일이라면 무시하셔도 됩니다.",
    },
}


def _layout(language, content):
    return (
        f'<!doctype html><html lang="{language}"><body style="margin:0;background:#f3f7fb;padding:24px">'
        '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;margin:auto;'
        'background:#ffffff;border:1px solid #dce7f0;border-radius:16px;overflow:hidden">'
        '<tr><td style="padding:22px 28px;background:#eaf3fa;color:#2f678c;font:800 23px Arial,sans-serif">'
        'seider<span style="color:#4b9bcc">.</span></td></tr>'
        f'<tr><td style="padding:26px 28px;font:14px/1.7 Arial,sans-serif;color:#425766">{content}</td></tr>'
        "</table></body></html>"
    )


def make_report_email(title, language):
    t = COPY[language]
    title = " ".join(title.split())
    lines = [t["greeting"], t["body"].format(title=title), t["thanks"], t["ignore"]]
    return {
        "subject": t["subject"].format(title=title[:100]),
        "plain_text": "\n\n".join(lines),
        "html": _layout(language, "".join(f"<p>{escape(line)}</p>" for line in lines)),
    }


def make_contact_email(*, name, email, message, language):
    fields = [("Nombre", name or "Anónimo"), ("Correo de respuesta", email or "Anónimo"),
              ("Idioma", language), ("Mensaje", message)]
    result = {
        "subject": SUPPORT_SUBJECT,
        "plain_text": "\n\n".join(f"{label}:\n{value}" for label, value in fields),
        "html": _layout("es", "".join(
            f'<p style="margin:0 0 4px;font-weight:700;color:#24495f">{label}</p>'
            f'<p style="margin:0 0 18px;white-space:pre-wrap">{escape(value)}</p>'
            for label, value in fields)),
    }
    if email:
        result["reply_to"] = email
    return result
