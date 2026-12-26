from datetime import date, timedelta
from decimal import Decimal, InvalidOperation

from django.db.models import Min, Prefetch
from rest_framework import status
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .authentication import CookieJWTAuthentication
from .comparison import CURRENCIES, period_start, shift_period
from .models import Entry, EntryLine


def money(value):
    return str(value.quantize(Decimal("0.01")))


@api_view(["GET"])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def spending_insights(request):
    params = request.query_params
    try:
        today = date.fromisoformat(params.get("today", ""))
        span = params.get("range", "30")
        currency = params.get("currency", "USD")
        if not 1900 <= today.year <= 2100 or span not in ("7", "30", "90", "365", "all") or currency not in CURRENCIES:
            raise ValueError()
    except ValueError:
        return Response({"error": "Invalid insight settings."}, status=status.HTTP_400_BAD_REQUEST)

    end = today + timedelta(days=1)
    owned = Entry.objects.filter(user=request.user, entry_date__lt=end)
    if span == "all":
        start = owned.aggregate(first=Min("entry_date"))["first"] or today
        previous_start = start
    else:
        start = end - timedelta(days=int(span))
        previous_start = start - timedelta(days=int(span))
    if span in ("7", "30"):
        step = "day"
    elif span == "90":
        step = "week"
    elif span == "365" or (today - start).days <= 1095:
        step = "month"
    else:
        step = "year"

    def bucket_start(day):
        return day if step == "day" else period_start(day, step)

    def next_bucket(day):
        return day + timedelta(days=1) if step == "day" else shift_period(day, step, 1)

    buckets = {}
    cursor = bucket_start(start)
    while cursor < end:
        buckets[cursor] = {"expense": Decimal(0)}
        cursor = next_bucket(cursor)

    income = expense = previous_expense = Decimal(0)
    expense_count = unconverted = previous_unconverted = 0
    largest = None
    categories, subcategories = {}, {}
    entries = owned.filter(entry_date__gte=previous_start).prefetch_related(
        Prefetch("lines", queryset=EntryLine.objects.select_related("category", "subcategory")))
    for entry in entries.iterator(chunk_size=500):
        current = entry.entry_date >= start
        try:
            rate = Decimal(1) if entry.currency == currency else Decimal(str(entry.rates.get(currency, "")))
            if not rate.is_finite() or rate <= 0:
                raise ValueError()
        except (InvalidOperation, ValueError):
            if current:
                unconverted += 1
            else:
                previous_unconverted += 1
            continue

        lines = list(entry.lines.all())
        entry_expense = sum((line.expense for line in lines), Decimal(0)) * rate
        if not current:
            previous_expense += entry_expense
            continue
        income += sum((line.income for line in lines), Decimal(0)) * rate
        expense += entry_expense
        if entry_expense > 0:
            expense_count += 1
            if largest is None or entry_expense > largest["amount"]:
                largest = {"amount": entry_expense, "date": entry.entry_date.isoformat(), "id": entry.id}
        bucket = bucket_start(entry.entry_date)
        buckets[bucket]["expense"] += entry_expense
        for line in lines:
            amount = line.expense * rate
            if not amount:
                continue
            for groups, item, parent in ((categories, line.category, None),
                                         (subcategories, line.subcategory, line.category_id)):
                if item is None:
                    continue
                if item.id not in groups:
                    groups[item.id] = {"id": item.id, "key": item.key, "name": item.name,
                                      "isDefault": item.is_default, "parentId": parent, "expense": Decimal(0), "series": {}}
                groups[item.id]["expense"] += amount
                key = bucket.isoformat()
                series = groups[item.id]["series"]
                series[key] = series.get(key, Decimal(0)) + amount

    def group_data(groups):
        return [{**item, "expense": money(item["expense"]), "series": {key: money(value) for key, value in item["series"].items()}}
                for item in sorted(groups.values(), key=lambda item: item["expense"], reverse=True)]

    return Response({
        "currency": currency, "start": start.isoformat(), "end": today.isoformat(), "step": step,
        "previousStart": previous_start.isoformat() if span != "all" else None,
        "previousEnd": (start - timedelta(days=1)).isoformat() if span != "all" else None,
        "income": money(income), "expense": money(expense), "net": money(income - expense),
        "previousExpense": money(previous_expense) if span != "all" else None,
        "expenseCount": expense_count, "unconverted": unconverted, "previousUnconverted": previous_unconverted,
        "averageExpense": money(expense / expense_count) if expense_count else None,
        "largest": {**largest, "amount": money(largest["amount"])} if largest else None,
        "series": [{"key": day.isoformat(), "date": max(day, start).isoformat(), "expense": money(value["expense"])} for day, value in buckets.items()],
        "categories": group_data(categories), "subcategories": group_data(subcategories),
    })
