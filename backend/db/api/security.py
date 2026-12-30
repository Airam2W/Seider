from django.conf import settings
from django.http import JsonResponse
from rest_framework.exceptions import ParseError
from rest_framework.parsers import JSONParser
from rest_framework.throttling import AnonRateThrottle

from . import crypto


class ObjectJSONParser(JSONParser):
    """Todos los endpoints esperan un objeto JSON, no listas ni valores sueltos."""

    def parse(self, stream, media_type=None, parser_context=None):
        data = super().parse(stream, media_type, parser_context)
        if not isinstance(data, dict):
            raise ParseError("Expected a JSON object.")
        return data


class OriginCheckMiddleware:
    """Protección CSRF: una petición que modifica datos solo puede venir de tu frontend."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        origin = request.headers.get("Origin")
        if request.method not in ("GET", "HEAD", "OPTIONS") and origin:
            own = f"{request.scheme}://{request.get_host()}"
            if origin != own and origin not in settings.CORS_ALLOWED_ORIGINS:
                return JsonResponse({"error": "Origin not allowed."}, status=403)
        return self.get_response(request)


class DataKeyMiddleware:
    """Garantiza que la clave de un usuario nunca pase a la siguiente petición."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        token = crypto.set_data_key(None)
        try:
            return self.get_response(request)
        finally:
            crypto.reset_data_key(token)


class LoginThrottle(AnonRateThrottle):
    scope = "login"

    def get_rate(self):
        return "10/min"


class RegisterThrottle(AnonRateThrottle):
    scope = "register"

    def get_rate(self):
        return "5/hour"
