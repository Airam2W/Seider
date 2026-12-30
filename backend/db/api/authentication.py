import base64
import binascii
import hashlib
import hmac
import json
import time

from django.conf import settings
from rest_framework.authentication import BaseAuthentication
from rest_framework.exceptions import AuthenticationFailed

from . import crypto


COOKIE_NAME = "seider_access"
TOKEN_LIFETIME_SECONDS = 60 * 60 * 24


def _b64encode(value):
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode("ascii")


def _b64decode(value):
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def create_access_token(user, data_key):
    now = int(time.time())
    header = _b64encode(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode())
    payload = _b64encode(json.dumps({"sub": str(user.pk), "iat": now, "exp": now + TOKEN_LIFETIME_SECONDS, "iss": "seider", "dk": crypto.seal_for_session(data_key, settings.SECRET_KEY, user.pk)}, separators=(",", ":")).encode())
    signing_input = f"{header}.{payload}".encode("ascii")
    signature = hmac.new(settings.SECRET_KEY.encode(), signing_input, hashlib.sha256).digest()
    return f"{header}.{payload}.{_b64encode(signature)}"


def decode_access_token(token):
    try:
        header, payload, signature = token.split(".")
        signing_input = f"{header}.{payload}".encode("ascii")
        expected = hmac.new(settings.SECRET_KEY.encode(), signing_input, hashlib.sha256).digest()
        if not hmac.compare_digest(expected, _b64decode(signature)):
            raise ValueError("Invalid signature")
        header_claims = json.loads(_b64decode(header))
        if header_claims.get("alg") != "HS256":
            raise ValueError("Unsupported signing algorithm")
        claims = json.loads(_b64decode(payload))
        if claims.get("iss") != "seider" or claims.get("exp", 0) <= int(time.time()):
            raise ValueError("Expired token")
        return claims
    except (ValueError, TypeError, KeyError, AttributeError, UnicodeError, binascii.Error, json.JSONDecodeError) as exc:
        raise AuthenticationFailed("Your session has expired. Please sign in again.") from exc


class CookieJWTAuthentication(BaseAuthentication):
    def authenticate_header(self, request):
        return "JWT"

    def authenticate(self, request):
        token = request.COOKIES.get(COOKIE_NAME)
        if not token:
            return None
        claims = decode_access_token(token)
        from django.contrib.auth import get_user_model

        try:
            user = get_user_model().objects.get(pk=claims["sub"], is_active=True)
        except (get_user_model().DoesNotExist, KeyError, ValueError) as exc:
            raise AuthenticationFailed("Your session is no longer available.") from exc
        try:
            crypto.set_data_key(crypto.open_from_session(claims["dk"], settings.SECRET_KEY, user.pk))
        except Exception as exc:
            # Sesiones anteriores al cifrado: hay que volver a iniciar sesión.
            raise AuthenticationFailed("Your session has expired. Please sign in again.") from exc
        return user, claims
