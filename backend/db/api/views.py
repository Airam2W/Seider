import hashlib
import json
import re
import urllib.parse
import urllib.request
from cryptography.exceptions import InvalidTag
from datetime import date
from decimal import Decimal, InvalidOperation
from html import escape
from html.parser import HTMLParser

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.conf import settings
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.db.models import ProtectedError
from django.http import JsonResponse
from django.middleware.csrf import get_token
from django.utils.http import content_disposition_header
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from rest_framework import serializers, status
from rest_framework.decorators import api_view, authentication_classes, permission_classes, throttle_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from .models import Category, Entry, EntryLine, Receipt, Subcategory, UserProfile

from .authentication import COOKIE_NAME, TOKEN_LIFETIME_SECONDS, CookieJWTAuthentication, create_access_token
from .comparison import CURRENCIES
from .keys import unlock_data_key
from .security import LoginThrottle, RegisterThrottle

MAX_LINES = 100
MAX_AMOUNT = Decimal("99999999999999.99")


def _clean_name(value):
    """Nombre sin caracteres de control."""
    return re.sub(r"[\x00-\x1f\x7f]", "", str(value)).strip()


def _valid_id(value):
    return str(value).isdecimal() and len(str(value)) <= 18


def _name_taken(queryset, name):
    # Los nombres están cifrados: se comparan después de descifrar.
    return any(item.name.casefold() == name.casefold() for item in queryset)


def _display_name(user):
    profile = UserProfile.objects.filter(user=user).first()
    return (profile.full_name if profile else "") or user.first_name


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


class RichNotesSanitizer(HTMLParser):
    allowed_tags = {"p", "br", "strong", "b", "em", "i", "u", "ul", "ol", "li", "span"}
    void_tags = {"br"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.output = []

    def handle_starttag(self, tag, attrs):
        if tag not in self.allowed_tags:
            return
        if tag == "span":
            color = next((value for key, value in attrs if key == "style" and value), "")
            match = re.search(r"(?:^|;)\s*color\s*:\s*(#[0-9a-fA-F]{6})\s*(?:;|$)", color)
            self.output.append(f'<span style="color:{match.group(1)}">' if match else "<span>")
        else:
            self.output.append(f"<{tag}>")

    def handle_endtag(self, tag):
        if tag in self.allowed_tags and tag not in self.void_tags:
            self.output.append(f"</{tag}>")

    def handle_data(self, data):
        self.output.append(escape(data))


def sanitize_rich_notes(value):
    sanitizer = RichNotesSanitizer()
    sanitizer.feed(value)
    return "".join(sanitizer.output)


def _entry_categories(user):
    return [{"id": category.id, "key": category.key, "name": category.name, "color": category.color, "isDefault": category.is_default,
             "subcategories": [{"id": sub.id, "key": sub.key, "name": sub.name, "isDefault": sub.is_default} for sub in category.subcategories.all()]}
            for category in Category.objects.filter(user=user).prefetch_related("subcategories")]


def _entry_json(entry):
    return {"id": entry.id, "date": entry.entry_date.isoformat(), "currency": entry.currency, "total": str(entry.total),
            "notes": entry.notes, "rates": entry.rates, "rateDate": entry.rate_date.isoformat() if entry.rate_date else None,
            "rateSource": entry.rate_source,
            "lines": [{"categoryId": line.category_id, "subcategoryId": line.subcategory_id,
                       "category": line.category.name, "subcategory": line.subcategory.name if line.subcategory else "",
                       "income": str(line.income), "expense": str(line.expense)} for line in (entry.lines.all() if "lines" in getattr(entry, "_prefetched_objects_cache", {}) else entry.lines.select_related("category", "subcategory"))],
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


@api_view(["GET", "POST", "PUT", "DELETE"])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def entries_api(request, entry_id=None):
    if request.method == "GET":
        entries = Entry.objects.filter(user=request.user).prefetch_related("lines__category", "lines__subcategory", "receipts")
        return Response({"entries": [_entry_json(item) for item in entries], "categories": _entry_categories(request.user)})
    existing_entry = None
    if entry_id is not None:
        try:
            existing_entry = Entry.objects.get(id=entry_id, user=request.user)
        except Entry.DoesNotExist:
            return Response({"error": "Entry not found."}, status=status.HTTP_404_NOT_FOUND)
    if request.method == "DELETE":
        existing_entry.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
    data = request.data
    try:
        entry_date = date.fromisoformat(str(data.get("date", "")))
        if not 1900 <= entry_date.year <= 2100:
            raise ValueError("Choose a valid date.")
        currency = str(data.get("currency", "")).upper()
        if currency not in CURRENCIES:
            raise ValueError("Choose a valid currency.")
        raw_lines = json.loads(data.get("lines", "[]")) if isinstance(data.get("lines"), str) else data.get("lines", [])
        if not isinstance(raw_lines, list) or not raw_lines:
            raise ValueError("Add at least one entry line.")
        if len(raw_lines) > MAX_LINES:
            raise ValueError("Too many entry lines.")
        clean_lines, total = [], Decimal("0")
        for item in raw_lines:
            if not isinstance(item, dict) or not _valid_id(item.get("categoryId")):
                raise ValueError("Invalid entry data.")
            category = Category.objects.get(id=item["categoryId"], user=request.user)
            subcategory = None
            if not item.get("subcategoryId"):
                raise ValueError("Choose a subcategory for every entry line.")
            if not _valid_id(item["subcategoryId"]):
                raise ValueError("Invalid entry data.")
            subcategory = Subcategory.objects.get(id=item["subcategoryId"], category=category)
            income = Decimal(str(item.get("income", "0") or "0"))
            expense = Decimal(str(item.get("expense", "0") or "0"))
            if not income.is_finite() or not expense.is_finite() or not 0 <= income <= MAX_AMOUNT or not 0 <= expense <= MAX_AMOUNT:
                raise ValueError("Amounts must be positive and within the supported range.")
            income, expense = income.quantize(Decimal("0.01")), expense.quantize(Decimal("0.01"))
            if income or expense:
                clean_lines.append((category, subcategory, income, expense))
                total += income - expense
        if not clean_lines:
            raise ValueError("Enter an income or expense amount.")
        if abs(total) > MAX_AMOUNT:
            raise ValueError("Amounts must be positive and within the supported range.")
        notes = sanitize_rich_notes(str(data.get("notes", ""))[:10000])
        remove_ids = data.get("removeReceiptIds", "[]")
        if isinstance(remove_ids, str):
            remove_ids = json.loads(remove_ids)
        if not isinstance(remove_ids, list) or len(remove_ids) > 50 or not all(_valid_id(value) for value in remove_ids):
            raise ValueError("Invalid entry data.")
        rates, rate_date = _get_historical_rates(entry_date, currency)
    except (ValueError, TypeError, KeyError, InvalidOperation, Category.DoesNotExist, Subcategory.DoesNotExist, json.JSONDecodeError) as exc:
        # Solo se muestran nuestros propios mensajes, nunca errores internos.
        message = str(exc) if type(exc) is ValueError else "Invalid entry data."
        return Response({"error": message}, status=status.HTTP_400_BAD_REQUEST)
    except Exception:
        return Response({"error": "Historical exchange rates could not be loaded. Please try again."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
    files = request.FILES.getlist("receipts")
    kept = existing_entry.receipts.exclude(id__in=remove_ids).count() if existing_entry else 0
    if kept + len(files) > 5:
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
        if existing_entry:
            entry = existing_entry
            entry.entry_date, entry.currency, entry.total = entry_date, currency, total
            entry.notes, entry.rates, entry.rate_date = notes, rates, rate_date
            entry.rate_source = "Frankfurter reference rates"
            entry.save()
            entry.lines.all().delete()
        else:
            entry = Entry.objects.create(user=request.user, entry_date=entry_date, currency=currency, total=total,
                                         notes=notes, rates=rates, rate_date=rate_date, rate_source="Frankfurter reference rates")
        EntryLine.objects.bulk_create([EntryLine(entry=entry, category=cat, subcategory=sub, income=income, expense=expense)
                                       for cat, sub, income, expense in clean_lines])
        for receipt_id in remove_ids:
            Receipt.objects.filter(id=receipt_id, entry=entry).delete()
        for file in files:
            Receipt.objects.create(entry=entry, filename=file.name[:255], content_type=file.content_type,
                                   size=file.size, data=file.read())
    return Response({"entry": _entry_json(entry)}, status=status.HTTP_200_OK if existing_entry else status.HTTP_201_CREATED)


@api_view(["GET", "POST", "PATCH", "DELETE"])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def categories_api(request):
    if request.method == "GET":
        return Response({"categories": _entry_categories(request.user)})
    category_id = request.data.get("categoryId")
    subcategory_id = request.data.get("subcategoryId")
    target_type = request.data.get("targetType", "category")
    if any(value not in (None, "") and not _valid_id(value) for value in (category_id, subcategory_id)):
        return Response({"error": "Invalid identifier."}, status=status.HTTP_400_BAD_REQUEST)
    if request.method in ("PATCH", "DELETE"):
        try:
            category = Category.objects.get(id=category_id, user=request.user)
        except Category.DoesNotExist:
            return Response({"error": "Category not found."}, status=status.HTTP_404_NOT_FOUND)
        if target_type == "subcategory":
            try:
                subcategory = Subcategory.objects.get(id=subcategory_id, category=category)
            except Subcategory.DoesNotExist:
                return Response({"error": "Subcategory not found."}, status=status.HTTP_404_NOT_FOUND)
            if request.method == "DELETE":
                if category.subcategories.count() <= 1:
                    return Response({"error": "A category must keep at least one subcategory."}, status=status.HTTP_400_BAD_REQUEST)
                try:
                    subcategory.delete()
                except ProtectedError:
                    return Response({"error": "This subcategory is used by saved entries."}, status=status.HTTP_409_CONFLICT)
                return Response(status=status.HTTP_204_NO_CONTENT)
            name = _clean_name(request.data.get("name", ""))
            if len(name) < 2 or len(name) > 80:
                return Response({"error": "Names must contain 2 to 80 characters."}, status=status.HTTP_400_BAD_REQUEST)
            if _name_taken(Subcategory.objects.filter(category=category).exclude(id=subcategory.id), name):
                return Response({"error": "A subcategory with this name already exists."}, status=status.HTTP_409_CONFLICT)
            subcategory.name, subcategory.is_default = name, False
            try:
                subcategory.save()
            except IntegrityError:
                return Response({"error": "A subcategory with this name already exists."}, status=status.HTTP_409_CONFLICT)
            return Response({"id": subcategory.id, "key": subcategory.key, "name": name, "isDefault": False})
        if request.method == "DELETE":
            try:
                category.delete()
            except ProtectedError:
                return Response({"error": "This category is used by saved entries."}, status=status.HTTP_409_CONFLICT)
            return Response(status=status.HTTP_204_NO_CONTENT)
        name = _clean_name(request.data.get("name", ""))
        if len(name) < 2 or len(name) > 80:
            return Response({"error": "Names must contain 2 to 80 characters."}, status=status.HTTP_400_BAD_REQUEST)
        if _name_taken(Category.objects.filter(user=request.user).exclude(id=category.id), name):
            return Response({"error": "A category with this name already exists."}, status=status.HTTP_409_CONFLICT)
        category.name, category.is_default = name, False
        try:
            category.save()
        except IntegrityError:
            return Response({"error": "A category with this name already exists."}, status=status.HTTP_409_CONFLICT)
        return Response({"id": category.id, "key": category.key, "name": name, "color": category.color, "isDefault": False})
    name = _clean_name(request.data.get("name", ""))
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
    if not created:
        return Response({"error": "A category with this name already exists."}, status=status.HTTP_409_CONFLICT)
    subcategory_name = _clean_name(request.data.get("subcategoryName", ""))
    if len(subcategory_name) < 2 or len(subcategory_name) > 80:
        if created:
            category.delete()
        return Response({"error": "A new category needs its first subcategory."}, status=status.HTTP_400_BAD_REQUEST)
    subcategory_key = re.sub(r"[^a-z0-9]+", "-", subcategory_name.casefold()).strip("-")[:60] or hashlib.sha256(subcategory_name.encode()).hexdigest()[:12]
    subcategory, _ = Subcategory.objects.get_or_create(category=category, key=subcategory_key, defaults={"name": subcategory_name})
    return Response({"id": category.id, "key": category.key, "name": category.name, "color": category.color,
                     "subcategories": [{"id": item.id, "key": item.key, "name": item.name} for item in category.subcategories.all()]}, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)


@api_view(["PATCH"])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def profile_api(request):
    name = _clean_name(request.data.get("name", ""))
    if len(name) < 2 or len(name) > 80:
        return Response({"error": "Name must contain 2 to 80 characters."}, status=status.HTTP_400_BAD_REQUEST)
    profile, _ = UserProfile.objects.get_or_create(user=request.user)
    profile.full_name = name
    profile.save(update_fields=["full_name"])
    return Response({"name": name, "email": request.user.email})


@api_view(["POST"])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def delete_entries_api(request):
    password = str(request.data.get("password", ""))
    phrase = str(request.data.get("confirmation", ""))
    if not request.user.check_password(password):
        return Response({"error": "The password is incorrect."}, status=status.HTTP_400_BAD_REQUEST)
    if phrase != "DELETE ENTRIES":
        return Response({"error": "Confirmation phrase does not match."}, status=status.HTTP_400_BAD_REQUEST)
    Entry.objects.filter(user=request.user).delete()
    return Response({"deleted": True})


@api_view(["POST"])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def delete_account_api(request):
    password = str(request.data.get("password", ""))
    phrase = str(request.data.get("confirmation", ""))
    if not request.user.check_password(password):
        return Response({"error": "The password is incorrect."}, status=status.HTTP_400_BAD_REQUEST)
    if phrase != "DELETE MY ACCOUNT":
        return Response({"error": "Confirmation phrase does not match."}, status=status.HTTP_400_BAD_REQUEST)
    response = Response({"deleted": True})
    with transaction.atomic():
        Entry.objects.filter(user=request.user).delete()
        Category.objects.filter(user=request.user).delete()
        request.user.delete()
    response.delete_cookie(COOKIE_NAME, path="/", samesite=settings.AUTH_COOKIE_SAMESITE)
    return response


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
    filename = re.sub(r'[\x00-\x1f\x7f"\\]', "", receipt.filename) or "receipt"
    response["Content-Disposition"] = content_disposition_header(False, filename)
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


def _set_auth_cookie(response, user, data_key):
    response.set_cookie(
        COOKIE_NAME,
        create_access_token(user, data_key),
        max_age=TOKEN_LIFETIME_SECONDS,
        httponly=True,
        secure=settings.AUTH_COOKIE_SECURE,
        samesite=settings.AUTH_COOKIE_SAMESITE,
        path="/",
    )
    return response


@csrf_protect
@api_view(["POST"])
@authentication_classes([])
@throttle_classes([RegisterThrottle])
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
            user = User.objects.create_user(username=username, email=email, password=values["password"])
            data_key = unlock_data_key(user, values["password"])
            UserProfile.objects.filter(user=user).update(full_name=values["name"])
    except IntegrityError:
        return Response({"errors": {"email": ["An account with this email already exists."]}}, status=status.HTTP_409_CONFLICT)
    response = Response({"authenticated": True, "user": {"name": values["name"], "email": user.email}}, status=status.HTTP_201_CREATED)
    return _set_auth_cookie(response, user, data_key)


@csrf_protect
@api_view(["POST"])
@authentication_classes([])
@throttle_classes([LoginThrottle])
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
    try:
        data_key = unlock_data_key(user, values["password"])
    except InvalidTag:
        # La contraseña se cambió fuera de la app y ya no abre los datos.
        return Response({"errors": {"credentials": ["Your encrypted data could not be unlocked."]}}, status=status.HTTP_409_CONFLICT)
    response = Response({"authenticated": True, "user": {"name": _display_name(user), "email": user.email}})
    return _set_auth_cookie(response, user, data_key)


@api_view(["GET"])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def current_session(request):
    profile, _ = UserProfile.objects.get_or_create(user=request.user)
    return Response({
        "authenticated": True,
        "expiresAt": request.auth["exp"] * 1000,
        "user": {"name": profile.full_name or request.user.first_name, "email": request.user.email, "createdAt": request.user.date_joined.isoformat(),
                 "baseCurrency": profile.base_currency, "goal": profile.goal, "onboardingCompleted": profile.onboarding_completed},
    })


@csrf_protect
@api_view(["POST"])
@authentication_classes([])
def logout_account(request):
    response = Response({"authenticated": False})
    response.delete_cookie(COOKIE_NAME, path="/", samesite=settings.AUTH_COOKIE_SAMESITE)
    return response
