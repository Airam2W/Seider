from datetime import date, timedelta
from decimal import Decimal, InvalidOperation

from django.db.models import Prefetch
from rest_framework import status
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .authentication import CookieJWTAuthentication
from .models import Entry, EntryLine

CURRENCIES = {"USD", "EUR", "JPY", "KRW", "MXN", "CAD", "AUD", "CHF", "CNY", "GBP", "NZD", "SEK"}


def period_start(day, period):
    if period == "week":
        return day - timedelta(days=day.weekday())
    if period == "month":
        return day.replace(day=1)
    return day.replace(month=1, day=1)


def shift_period(start, period, offset):
    if period == "week":
        return start + timedelta(weeks=offset)
    if period == "year":
        return start.replace(year=start.year + offset)
    month_index = start.year * 12 + start.month - 1 + offset
    year, month = divmod(month_index, 12)
    return date(year, month + 1, 1)


def empty_totals():
    return {"income": Decimal(0), "expense": Decimal(0), "net": Decimal(0), "count": 0, "unconverted": 0}


def add_amounts(totals, income, expense):
    totals["income"] += income
    totals["expense"] += expense
    totals["net"] += income - expense


def serialize_totals(totals):
    return {key: str(value.quantize(Decimal("0.01"))) if isinstance(value, Decimal) else value
            for key, value in totals.items()}


@api_view(["GET"])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def compare_periods(request):
    params = request.query_params
    try:
        today = date.fromisoformat(params.get("today", ""))
        period = params.get("period", "month")
        currency = params.get("currency", "USD")
        mode = params.get("mode", "elapsed")
        if not 1900 <= today.year <= 2100 or period not in ("week", "month", "year") or currency not in CURRENCIES or mode not in ("elapsed", "full"):
            raise ValueError()
    except ValueError:
        return Response({"error": "Invalid comparison settings."}, status=status.HTTP_400_BAD_REQUEST)

    current_start = period_start(today, period)
    previous_start = shift_period(current_start, period, -1)
    current_end = today + timedelta(days=1)
    previous_end = current_start if mode == "full" else min(
        current_start, previous_start + (current_end - current_start))
    starts = [shift_period(current_start, period, offset) for offset in range(-5, 1)]
    history = [{"start": start, "end": shift_period(start, period, 1), "totals": empty_totals()} for start in starts]
    current, previous = empty_totals(), empty_totals()
    categories, subcategories = {}, {}
    category_history, subcategory_history = {}, {}

    def add_history(groups, item, parent, bucket_index, income, expense):
        if item.id not in groups:
            groups[item.id] = {"id": item.id, "key": item.key, "name": item.name,
                               "isDefault": item.is_default, "parent": parent,
                               "values": [empty_totals() for _ in starts]}
        add_amounts(groups[item.id]["values"][bucket_index], income, expense)

    def add_group(groups, key, label, is_default, parent, income, expense, side):
        if key not in groups:
            groups[key] = {"key": label, "default": is_default, "parent": parent,
                           "current": empty_totals(), "previous": empty_totals()}
        add_amounts(groups[key][side], income, expense)

    entries = Entry.objects.filter(user=request.user, entry_date__gte=starts[0], entry_date__lt=current_end).prefetch_related(
        Prefetch("lines", queryset=EntryLine.objects.select_related("category", "subcategory")))
    for entry in entries.iterator(chunk_size=500):
        day = entry.entry_date
        side = "current" if current_start <= day < current_end else "previous" if previous_start <= day < previous_end else None
        bucket_index = next((index for index, item in enumerate(history) if item["start"] <= day < item["end"]), None)
        bucket = history[bucket_index]["totals"] if bucket_index is not None else None
        try:
            rate = Decimal(1) if entry.currency == currency else Decimal(str(entry.rates.get(currency, "")))
            if not rate.is_finite() or rate <= 0:
                raise ValueError()
        except (InvalidOperation, ValueError):
            for totals in ([current if side == "current" else previous] if side else []) + ([bucket] if bucket is not None else []):
                totals["unconverted"] += 1
            continue
        income = sum((line.income for line in entry.lines.all()), Decimal(0)) * rate
        expense = sum((line.expense for line in entry.lines.all()), Decimal(0)) * rate
        for totals in ([current if side == "current" else previous] if side else []) + ([bucket] if bucket is not None else []):
            totals["count"] += 1
            add_amounts(totals, income, expense)
        if side or bucket_index is not None:
            for line in entry.lines.all():
                line_income, line_expense = line.income * rate, line.expense * rate
                if side:
                    add_group(categories, line.category_id, line.category.key, line.category.is_default, None,
                              line_income, line_expense, side)
                    if line.subcategory:
                        add_group(subcategories, line.subcategory_id, line.subcategory.key, line.subcategory.is_default,
                                  line.category.name, line_income, line_expense, side)
                if bucket_index is not None:
                    add_history(category_history, line.category, None, bucket_index, line_income, line_expense)
                    if line.subcategory:
                        add_history(subcategory_history, line.subcategory, line.category.name, bucket_index, line_income, line_expense)

    def groups_json(groups):
        return [{"id": key, "name": None, "key": value["key"],
                 "isDefault": value["default"], "parent": value["parent"],
                 "current": serialize_totals(value["current"]), "previous": serialize_totals(value["previous"])}
                for key, value in sorted(groups.items(), key=lambda pair: abs(pair[1]["current"]["net"] - pair[1]["previous"]["net"]), reverse=True)]

    # Resolve display names in one query per level, including custom labels.
    from .models import Category, Subcategory
    category_names = dict(Category.objects.filter(user=request.user, id__in=categories).values_list("id", "name"))
    subcategory_names = dict(Subcategory.objects.filter(category__user=request.user, id__in=subcategories).values_list("id", "name"))
    category_data = groups_json(categories)
    subcategory_data = groups_json(subcategories)
    for item in category_data:
        item["name"] = category_names.get(item["id"], item["key"])
    for item in subcategory_data:
        item["name"] = subcategory_names.get(item["id"], item["key"])

    def interval(start, end, totals):
        return {"start": start.isoformat(), "end": (end - timedelta(days=1)).isoformat(), "totals": serialize_totals(totals)}

    def history_json(groups):
        return [{**item, "values": [serialize_totals(value) for value in item["values"]]}
                for item in sorted(groups.values(), key=lambda item: item["name"].casefold())]

    return Response({"currency": currency, "current": interval(current_start, current_end, current),
                     "previous": interval(previous_start, previous_end, previous),
                     "history": [interval(item["start"], min(item["end"], current_end), item["totals"]) for item in history],
                     "categories": category_data, "subcategories": subcategory_data,
                     "categoryHistory": history_json(category_history), "subcategoryHistory": history_json(subcategory_history)})
