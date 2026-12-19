import hashlib

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.conf import settings
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.http import JsonResponse
from django.middleware.csrf import get_token
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from rest_framework import serializers, status
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .authentication import COOKIE_NAME, TOKEN_LIFETIME_SECONDS, CookieJWTAuthentication, create_access_token


class AuthValidationSerializer(serializers.Serializer):
    mode = serializers.ChoiceField(choices=("signup", "login"))
    name = serializers.CharField(required=False, allow_blank=False, max_length=80, trim_whitespace=True)
    email = serializers.EmailField(max_length=254)
    password = serializers.CharField(trim_whitespace=False, min_length=8, max_length=128, write_only=True)

    def validate(self, attrs):
        if attrs["mode"] == "signup":
            name = attrs.get("name", "").strip()
            if len(name) < 2:
                raise serializers.ValidationError({"name": "Name must contain at least 2 characters."})
            attrs["name"] = name
        return attrs


class SupportValidationSerializer(serializers.Serializer):
    name = serializers.CharField(required=False, allow_blank=True, max_length=100, trim_whitespace=True)
    email = serializers.EmailField(required=False, allow_blank=True, max_length=254)
    subject = serializers.CharField(required=False, allow_blank=True, max_length=120)
    message = serializers.CharField(trim_whitespace=True, min_length=20, max_length=3000)

    def validate(self, attrs):
        # The subject is assigned by the server so clients cannot disguise submissions.
        attrs["subject"] = "Message from Seider Support"
        if attrs.get("email") == "":
            attrs["email"] = None
        return attrs


@api_view(["POST"])
def validate_auth_input(request):
    """Validate future signup/login payloads. This endpoint does not authenticate or create accounts."""
    serializer = AuthValidationSerializer(data=request.data)
    if not serializer.is_valid():
        return Response({"valid": False, "errors": serializer.errors}, status=status.HTTP_400_BAD_REQUEST)
    return Response({"valid": True, "mode": serializer.validated_data["mode"], "message": "Input is valid. Authentication is not implemented yet."})


@api_view(["POST"])
def validate_support_input(request):
    """Validate the future anonymous support form. This endpoint does not send or store email."""
    serializer = SupportValidationSerializer(data=request.data)
    if not serializer.is_valid():
        return Response({"valid": False, "errors": serializer.errors}, status=status.HTTP_400_BAD_REQUEST)
    return Response({"valid": True, "subject": serializer.validated_data["subject"], "message": "Input is valid. Email delivery is not implemented yet."})


@ensure_csrf_cookie
@api_view(["GET"])
def csrf_token(request):
    return JsonResponse({"csrfToken": get_token(request)})


def _set_auth_cookie(response, user):
    response.set_cookie(
        COOKIE_NAME,
        create_access_token(user),
        max_age=TOKEN_LIFETIME_SECONDS,
        httponly=True,
        secure=settings.AUTH_COOKIE_SECURE,
        samesite=settings.AUTH_COOKIE_SAMESITE,
        path="/",
    )
    return response


@csrf_protect
@api_view(["POST"])
def register_account(request):
    serializer = AuthValidationSerializer(data={**request.data, "mode": "signup"})
    if not serializer.is_valid():
        return Response({"errors": serializer.errors}, status=status.HTTP_400_BAD_REQUEST)
    values = serializer.validated_data
    email = values["email"].strip().casefold()
    User = get_user_model()
    username = f"seider_{hashlib.sha256(email.encode()).hexdigest()}"
    user = User(username=username, email=email, first_name=values["name"])
    try:
        validate_password(values["password"], user=user)
    except DjangoValidationError as exc:
        return Response({"errors": {"password": list(exc.messages)}}, status=status.HTTP_400_BAD_REQUEST)
    try:
        with transaction.atomic():
            user = User.objects.create_user(
                username=username,
                email=email,
                password=values["password"],
                first_name=values["name"],
            )
    except IntegrityError:
        return Response({"errors": {"email": ["An account with this email already exists."]}}, status=status.HTTP_409_CONFLICT)
    response = Response({"authenticated": True, "user": {"name": user.first_name, "email": user.email}}, status=status.HTTP_201_CREATED)
    return _set_auth_cookie(response, user)


@csrf_protect
@api_view(["POST"])
def login_account(request):
    serializer = AuthValidationSerializer(data={**request.data, "mode": "login"})
    if not serializer.is_valid():
        return Response({"errors": serializer.errors}, status=status.HTTP_400_BAD_REQUEST)
    values = serializer.validated_data
    email = values["email"].strip().casefold()
    user = get_user_model().objects.filter(email__iexact=email, is_active=True).first()
    if user is not None and not user.check_password(values["password"]):
        user = None
    if user is None:
        return Response({"errors": {"credentials": ["Email or password is incorrect."]}}, status=status.HTTP_401_UNAUTHORIZED)
    response = Response({"authenticated": True, "user": {"name": user.first_name, "email": user.email}})
    return _set_auth_cookie(response, user)


@api_view(["GET"])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def current_session(request):
    return Response({
        "authenticated": True,
        "expiresAt": request.auth["exp"] * 1000,
        "user": {"name": request.user.first_name, "email": request.user.email},
    })


@csrf_protect
@api_view(["POST"])
def logout_account(request):
    response = Response({"authenticated": False})
    response.delete_cookie(COOKIE_NAME, path="/", samesite=settings.AUTH_COOKIE_SAMESITE)
    return response
