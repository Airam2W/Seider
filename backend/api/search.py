from datetime import date
from decimal import Decimal, InvalidOperation

from django.db.models import Exists, OuterRef, Q, Prefetch
from rest_framework import status
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .authentication import CookieJWTAuthentication
from .models import Entry, EntryLine, Receipt
from .views import _entry_json


def positive_ids(params, key):
    values = params.getlist(key)
    if len(values) > 50 or any(not value.isdigit() or len(value) > 18 for value in values):
        raise ValueError("Invalid filter.")
    return [int(value) for value in values]


@api_view(["GET"])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def search_entries(request):
    params = request.query_params
    try:
        query = params.get("q", "").strip()
        if len(query) > 200:
            raise ValueError()
        categories = positive_ids(params, "category")
        subcategories = positive_ids(params, "subcategory")
        page = int(params.get("page", "1"))
        if page < 1 or page > 100000:
            raise ValueError()
        start = date.fromisoformat(params["start"]) if params.get("start") else None
        end = date.fromisoformat(params["end"]) if params.get("end") else None
        if start and end and start > end:
            raise ValueError()
        minimum = Decimal(params["min"]) if params.get("min") else None
        maximum = Decimal(params["max"]) if params.get("max") else None
        if any(value is not None and (not value.is_finite() or abs(value) > Decimal("99999999999999.99")) for value in (minimum, maximum)):
            raise ValueError()
        if minimum is not None and maximum is not None and minimum > maximum:
            raise ValueError()
        kind = params.get("kind", "all")
        ordering = {"newest": ("-entry_date", "-id"), "oldest": ("entry_date", "id"),
                    "highest": ("-total", "-entry_date", "-id"), "lowest": ("total", "-entry_date", "-id")}
        sort = params.get("sort", "newest")
        if kind not in ("all", "income", "expense", "mixed") or sort not in ordering:
            raise ValueError()
    except (ValueError, InvalidOperation, OverflowError):
        return Response({"error": "Invalid search filters."}, status=status.HTTP_400_BAD_REQUEST)

    entries = Entry.objects.filter(user=request.user)
    if start:
        entries = entries.filter(entry_date__gte=start)
    if end:
        entries = entries.filter(entry_date__lte=end)
    if minimum is not None:
        entries = entries.filter(total__gte=minimum)
    if maximum is not None:
        entries = entries.filter(total__lte=maximum)

    lines = EntryLine.objects.filter(entry_id=OuterRef("pk"))
    if categories:
        lines = lines.filter(category_id__in=categories)
    if subcategories:
        lines = lines.filter(subcategory_id__in=subcategories)
    if categories or subcategories:
        entries = entries.filter(Exists(lines))

    income = EntryLine.objects.filter(entry_id=OuterRef("pk"), income__gt=0)
    expense = EntryLine.objects.filter(entry_id=OuterRef("pk"), expense__gt=0)
    if kind in ("income", "mixed"):
        entries = entries.filter(Exists(income))
    if kind in ("expense", "mixed"):
        entries = entries.filter(Exists(expense))

    for word in query.split():
        matching_lines = EntryLine.objects.filter(entry_id=OuterRef("pk")).filter(
            Q(category__name__icontains=word) | Q(subcategory__name__icontains=word))
        matching_files = Receipt.objects.filter(entry_id=OuterRef("pk"), filename__icontains=word)
        entries = entries.filter(Q(notes__icontains=word) | Q(currency__icontains=word) |
                                 Q(Exists(matching_lines)) | Q(Exists(matching_files)))

    page_size = 20
    count = entries.count()
    entries = entries.order_by(*ordering[sort]).prefetch_related(
        Prefetch("lines", queryset=EntryLine.objects.select_related("category", "subcategory")),
        Prefetch("receipts", queryset=Receipt.objects.defer("data")),
    )[(page - 1) * page_size:page * page_size]
    return Response({"entries": [_entry_json(entry) for entry in entries], "count": count,
                     "page": page, "pageSize": page_size})
