"""JWT de corta vida para que solo Django pueda llamar a Future."""
import base64
import hashlib
import hmac
import json
import time


def _b64(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def create_service_token(secret, user_id, body):
    if len(secret or "") < 32:
        raise ValueError("FUTURE_JWT_SECRET debe tener al menos 32 caracteres.")
    now = int(time.time())
    claims = {"iss": "seider-django", "aud": "seider-future", "sub": str(user_id),
              "iat": now, "exp": now + 60, "bh": hashlib.sha256(body).hexdigest()}
    signing_input = ".".join(_b64(json.dumps(part, separators=(",", ":")).encode())
                             for part in ({"alg": "HS256", "typ": "JWT"}, claims))
    signature = hmac.new(secret.encode(), signing_input.encode("ascii"), hashlib.sha256).digest()
    return f"{signing_input}.{_b64(signature)}"
