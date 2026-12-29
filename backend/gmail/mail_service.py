from email.message import EmailMessage
from email.utils import formataddr

from google.auth.transport.requests import AuthorizedSession
from google.oauth2.credentials import Credentials

# El endpoint "upload" admite adjuntos grandes (el normal en JSON se queda corto).
SEND_URL = "https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media"
TOKEN_URI = "https://oauth2.googleapis.com/token"
REQUIRED = ("GMAIL_CLIENT_ID", "GMAIL_CLIENT_SECRET", "GMAIL_REFRESH_TOKEN", "GMAIL_USER_EMAIL")


class MailError(Exception):
    def __init__(self, code):
        super().__init__(f"Gmail API error {code}")
        self.code = code


def build_message(sender, *, to, subject, plain_text, html, reply_to=None, pdf=None, filename=None):
    message = EmailMessage()
    message["From"] = formataddr(("Seider", sender))
    message["To"] = to
    message["Subject"] = subject
    if reply_to:
        message["Reply-To"] = reply_to
    message.set_content(plain_text)
    message.add_alternative(html, subtype="html")
    if pdf:
        message.add_attachment(pdf, maintype="application", subtype="pdf", filename=filename)
    return message


class GmailService:
    def __init__(self, env):
        missing = [key for key in REQUIRED if not (env.get(key) or "").strip()]
        if missing:
            raise RuntimeError(f"Missing Gmail configuration: {', '.join(missing)}")
        self.sender = env["GMAIL_USER_EMAIL"].strip()
        # Sin access token (o caducado) se renueva solo con el refresh token.
        self.credentials = Credentials(
            token=(env.get("GMAIL_ACCESS_TOKEN") or "").strip() or None,
            refresh_token=env["GMAIL_REFRESH_TOKEN"],
            token_uri=TOKEN_URI,
            client_id=env["GMAIL_CLIENT_ID"],
            client_secret=env["GMAIL_CLIENT_SECRET"],
        )

    def send(self, **mail):
        raw = build_message(self.sender, **mail).as_bytes()
        with AuthorizedSession(self.credentials) as session:
            response = session.post(SEND_URL, data=raw, headers={"Content-Type": "message/rfc822"}, timeout=30)
        if not response.ok:
            raise MailError(response.status_code)
