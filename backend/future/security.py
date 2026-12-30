"""Verifica el JWT que firma Django."""
import base64
import hashlib
import hmac
import json
import time


def _decode(value):
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def verify_service_token(token, secret, body):
    """Devuelve los datos del token, o None si no es válido."""
    if len(secret or "") < 32 or not token or len(token) > 2048:
        return None
    try:
        header, payload, signature = token.split(".")
        expected = hmac.new(secret.encode(), f"{header}.{payload}".encode("ascii"), hashlib.sha256).digest()
        if not hmac.compare_digest(expected, _decode(signature)):
            return None
        if json.loads(_decode(header)).get("alg") != "HS256":
            return None
        claims = json.loads(_decode(payload))
        now = int(time.time())
        if claims.get("iss") != "seider-django" or claims.get("aud") != "seider-future":
            return None
        # 30 s de margen por diferencias de reloj entre servidores.
        if not now - 30 < claims["exp"] <= now + 90 or claims["iat"] > now + 30:
            return None
        if claims.get("bh") != hashlib.sha256(body).hexdigest():
            return None
        return claims
    except (ValueError, TypeError, KeyError, AttributeError):
        return None
