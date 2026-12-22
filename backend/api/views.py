import hashlib
import json
import re
import urllib.parse
import urllib.request
from datetime import date
from decimal import Decimal, InvalidOperation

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
from .models import Category, Entry, EntryLine, Receipt, Subcategory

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


DEFAULT_CATEGORIES = {
    "electricity": ("Electricity", "#e88955", ["Bill"]),
    "water": ("Water", "#4c9bd1", ["Bill"]),
    "food": ("Food", "#69a982", ["Groceries", "Restaurant"]),
    "transport": ("Transport", "#cf7299", ["Bus", "Car", "Taxi"]),
    "entertainment": ("Entertainment", "#d79a52", ["Movies", "Games"]),
    "rent": ("Rent", "#907bc1", ["House", "Apartment"]),
}


def ensure_default_categories(user):
    for key, (name, color, children) in DEFAULT_CATEGORIES.items():
        category, _ = Category.objects.get_or_create(user=user, key=key, defaults={"name": name, "color": color, "is_default": True})
        for child in children:
            child_key = re.sub(r"[^a-z0-9]+", "-", child.lower()).strip("-")
            Subcategory.objects.get_or_create(category=category, key=child_key, defaults={"name": child, "is_default": True})


def _entry_categories(user):
    return [{"id": category.id, "key": category.key, "name": category.name, "color": category.color,
             "subcategories": [{"id": sub.id, "key": sub.key, "name": sub.name} for sub in category.subcategories.all()]}
            for category in Category.objects.filter(user=user).prefetch_related("subcategories")]


def _entry_json(entry):
    return {"id": entry.id, "date": entry.entry_date.isoformat(), "currency": entry.currency, "total": str(entry.total),
            "notes": entry.notes, "rates": entry.rates, "rateDate": entry.rate_date.isoformat() if entry.rate_date else None,
            "rateSource": entry.rate_source,
            "lines": [{"categoryId": line.category_id, "subcategoryId": line.subcategory_id,
                       "category": line.category.name, "subcategory": line.subcategory.name if line.subcategory else "",
                       "income": str(line.income), "expense": str(line.expense)} for line in entry.lines.select_related("category", "subcategory")],
            "receipts": [{"id": receipt.id, "name": receipt.filename, "contentType": receipt.content_type, "size": receipt.size,
                          "url": f"/api/receipts/{receipt.id}/"} for receipt in entry.receipts.all()]}


def _get_historical_rates(entry_date, base):
    # Frankfurter exposes historical daily reference rates without an API key.
    params = urllib.parse.urlencode({"date": entry_date.isoformat(), "base": base, "quotes": "USD,EUR,JPY,KRW,MXN,CAD,AUD,CHF,CNY,GBP,NZD,SEK"})
    url = f"https://api.frankfurter.dev/v2/rates?{params}"
    request = urllib.request.Request(url, headers={"User-Agent": "Seider/1.0"})
    with urllib.request.urlopen(request, timeout=8) as response:
        rows = json.loads(response.read().decode("utf-8"))
    rates = {base: 1.0}
    rate_date = None
    for row in rows:
        rates[row["quote"]] = float(row["rate"])
        rate_date = row.get("date", rate_date)
    if len(rates) < 2:
        raise ValueError("Historical rates unavailable for this date and currency.")
    return rates, date.fromisoformat(rate_date) if rate_date else entry_date


@api_view(["GET", "POST"])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def entries_api(request):
    if request.method == "GET":
        ensure_default_categories(request.user)
        entries = Entry.objects.filter(user=request.user).prefetch_related("lines__category", "lines__subcategory", "receipts")
        return Response({"entries": [_entry_json(item) for item in entries], "categories": _entry_categories(request.user)})
    data = request.data
    try:
        entry_date = date.fromisoformat(str(data.get("date", "")))
        currency = str(data.get("currency", "")).upper()
        if not re.fullmatch(r"[A-Z]{3}", currency):
            raise ValueError("Choose a valid currency.")
        raw_lines = json.loads(data.get("lines", "[]")) if isinstance(data.get("lines"), str) else data.get("lines", [])
        if not isinstance(raw_lines, list) or not raw_lines:
            raise ValueError("Add at least one entry line.")
        clean_lines, total = [], Decimal("0")
        for item in raw_lines:
            category = Category.objects.get(id=item["categoryId"], user=request.user)
            subcategory = None
            if item.get("subcategoryId"):
                subcategory = Subcategory.objects.get(id=item["subcategoryId"], category=category)
            income = Decimal(str(item.get("income", "0") or "0"))
            expense = Decimal(str(item.get("expense", "0") or "0"))
            if income < 0 or expense < 0 or income > Decimal("99999999999999.99") or expense > Decimal("99999999999999.99"):
                raise ValueError("Amounts must be positive and within the supported range.")
            if income or expense:
                clean_lines.append((category, subcategory, income, expense))
                total += income - expense
        if not clean_lines:
            raise ValueError("Enter an income or expense amount.")
        notes = str(data.get("notes", ""))[:10000]
        rates, rate_date = _get_historical_rates(entry_date, currency)
    except (ValueError, TypeError, KeyError, InvalidOperation, Category.DoesNotExist, Subcategory.DoesNotExist, json.JSONDecodeError) as exc:
        return Response({"error": str(exc) or "Invalid entry data."}, status=status.HTTP_400_BAD_REQUEST)
    except Exception:
        return Response({"error": "Historical exchange rates could not be loaded. Please try again."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
    files = request.FILES.getlist("receipts")
    if len(files) > 5:
        return Response({"error": "You can attach up to 5 receipts."}, status=status.HTTP_400_BAD_REQUEST)
    for file in files:
        if file.size > (10 * 1024 * 1024):
            return Response({"error": "Each receipt must be 10 MB or smaller."}, status=status.HTTP_400_BAD_REQUEST)
        content_type = file.content_type or ""
        signature = file.read(12)
        file.seek(0)
        heif_brand = signature[4:8] == b"ftyp" and signature[8:12] in (b"heic", b"heix", b"hevc", b"hevx", b"mif1", b"msf1")
        valid = ((content_type == "application/pdf" and signature.startswith(b"%PDF-")) or
                 (content_type == "image/jpeg" and signature.startswith(b"\xff\xd8\xff")) or
                 (content_type == "image/png" and signature.startswith(b"\x89PNG\r\n\x1a\n")) or
                 (content_type == "image/webp" and signature[:4] == b"RIFF" and signature[8:12] == b"WEBP") or
                 (content_type in ("image/heic", "image/heif") and heif_brand))
        if not valid:
            return Response({"error": "Upload a valid JPEG, PNG, WebP, HEIC image or PDF."}, status=status.HTTP_400_BAD_REQUEST)
    with transaction.atomic():
        entry = Entry.objects.create(user=request.user, entry_date=entry_date, currency=currency, total=total,
                                     notes=notes, rates=rates, rate_date=rate_date, rate_source="Frankfurter reference rates")
        EntryLine.objects.bulk_create([EntryLine(entry=entry, category=cat, subcategory=sub, income=income, expense=expense)
                                       for cat, sub, income, expense in clean_lines])
        for file in files:
            Receipt.objects.create(entry=entry, filename=file.name[:255], content_type=file.content_type,
                                   size=file.size, data=file.read())
    return Response({"entry": _entry_json(entry)}, status=status.HTTP_201_CREATED)


@api_view(["POST"])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def categories_api(request):
    name = str(request.data.get("name", "")).strip()
    category_id = request.data.get("categoryId")
    if len(name) < 2 or len(name) > 80:
        return Response({"error": "Names must contain 2 to 80 characters."}, status=status.HTTP_400_BAD_REQUEST)
    key = re.sub(r"[^a-z0-9]+", "-", name.casefold()).strip("-")[:60] or hashlib.sha256(name.encode()).hexdigest()[:12]
    if category_id:
        try:
            category = Category.objects.get(id=category_id, user=request.user)
        except Category.DoesNotExist:
            return Response({"error": "Category not found."}, status=status.HTTP_404_NOT_FOUND)
        subcategory, created = Subcategory.objects.get_or_create(category=category, key=key, defaults={"name": name})
        return Response({"id": subcategory.id, "key": subcategory.key, "name": subcategory.name}, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)
    category, created = Category.objects.get_or_create(user=request.user, key=key, defaults={"name": name, "color": "#4b9bcc"})
    return Response({"id": category.id, "key": category.key, "name": category.name, "color": category.color, "subcategories": []}, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)


@api_view(["GET"])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def receipt_api(request, receipt_id):
    try:
        receipt = Receipt.objects.get(id=receipt_id, entry__user=request.user)
    except Receipt.DoesNotExist:
        return Response(status=status.HTTP_404_NOT_FOUND)
    from django.http import HttpResponse
    response = HttpResponse(bytes(receipt.data), content_type=receipt.content_type)
    response["Content-Disposition"] = f'inline; filename="{receipt.filename.replace(chr(34), "")}"'
    response["X-Content-Type-Options"] = "nosniff"
    return response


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
            ensure_default_categories(user)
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
