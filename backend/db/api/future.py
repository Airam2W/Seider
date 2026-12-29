import json
import os
import urllib.error
import urllib.request
from datetime import date
from decimal import Decimal, InvalidOperation

from rest_framework import status
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .authentication import CookieJWTAuthentication
from .comparison import CURRENCIES
from .models import Entry


def recorded_balance(user, reference, currency):
    balance = Decimal(0)
    today_balance = Decimal(0)
    missing = 0
    for entry in Entry.objects.filter(user=user, entry_date__lte=reference).only("total", "currency", "rates", "entry_date").iterator(chunk_size=500):
        try:
            rate = Decimal(1) if entry.currency == currency else Decimal(str(entry.rates.get(currency, "")))
            if not rate.is_finite() or rate <= 0:
                raise ValueError()
        except (InvalidOperation, ValueError):
            missing += 1
            continue
        balance += entry.total * rate
        if entry.entry_date == reference:
            today_balance += entry.total * rate
    return balance, today_balance, missing


@api_view(["POST"])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def future_insights(request):
    horizon = request.data.get("horizon", "week")
    currency = request.data.get("currency", "USD")
    try:
        reference = date.fromisoformat(request.data.get("referenceDate", ""))
        if abs((reference - date.today()).days) > 1 or horizon not in ("today", "tomorrow", "week", "month") or currency not in CURRENCIES:
            raise ValueError()
    except (ValueError, TypeError):
        return Response({"code": "invalid_settings"}, status=status.HTTP_400_BAD_REQUEST)

    payload = json.dumps({"user_id": request.user.pk, "horizon": horizon, "history": [],
                          "reference_date": reference.isoformat(), "currency": currency}).encode("utf-8")
    base = os.getenv("FUTURE_SERVICE_URL", "http://127.0.0.1:8001").rstrip("/")
    call = urllib.request.Request(f"{base}/predict", data=payload, headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(call, timeout=60) as response:
            entries = json.load(response)
            metadata = {
                "historyCount": int(response.headers.get("X-Seider-History-Count", "0")),
                "historyDays": int(response.headers.get("X-Seider-History-Days", "0")),
                "skipped": int(response.headers.get("X-Seider-Skipped", "0")),
                "method": response.headers.get("X-Seider-Method", "frequency"),
            }
        balance, today_balance, missing = recorded_balance(request.user, reference, currency)
        money = lambda value: str(value.quantize(Decimal("0.01")))
        return Response({"entries": entries, "currentBalance": money(balance),
                         "forecastBaseBalance": money(balance - today_balance if horizon == "today" else balance),
                         "balanceMissing": missing, **metadata})
    except urllib.error.HTTPError as exc:
        if exc.code == 422:
            try:
                detail = json.loads(exc.read()).get("detail", {})
                if isinstance(detail, dict) and detail.get("code") == "insufficient_history":
                    return Response(detail, status=status.HTTP_422_UNPROCESSABLE_ENTITY)
            except (ValueError, TypeError):
                pass
        return Response({"code": "forecast_unavailable"}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
    except (urllib.error.URLError, TimeoutError, OSError, ValueError):
        return Response({"code": "forecast_unavailable"}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
