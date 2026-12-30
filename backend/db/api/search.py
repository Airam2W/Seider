from datetime import date
from decimal import Decimal, InvalidOperation

from django.db.models import Exists, OuterRef, Prefetch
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
        sort = params.get("sort", "newest")
        if kind not in ("all", "income", "expense", "mixed") or sort not in ("newest", "oldest", "highest", "lowest"):
            raise ValueError()
    except (ValueError, InvalidOperation, OverflowError):
        return Response({"error": "Invalid search filters."}, status=status.HTTP_400_BAD_REQUEST)

    # 1) SQL: solo lo que no está cifrado (dueño, fechas e IDs de categoría).
    entries = Entry.objects.filter(user=request.user)
    if start:
        entries = entries.filter(entry_date__gte=start)
    if end:
        entries = entries.filter(entry_date__lte=end)

    lines = EntryLine.objects.filter(entry_id=OuterRef("pk"))
    if categories:
        lines = lines.filter(category_id__in=categories)
    if subcategories:
        lines = lines.filter(subcategory_id__in=subcategories)
    if categories or subcategories:
        entries = entries.filter(Exists(lines))

    order = ("entry_date", "id") if sort == "oldest" else ("-entry_date", "-id")
    entries = entries.order_by(*order).prefetch_related(
        Prefetch("lines", queryset=EntryLine.objects.select_related("category", "subcategory")),
        Prefetch("receipts", queryset=Receipt.objects.defer("data")),
    )

    page_size = 20
    first, last = (page - 1) * page_size, page * page_size
    words = [word.casefold() for word in query.split()]
    needs_scan = (words or kind != "all" or sort in ("highest", "lowest")
                  or minimum is not None or maximum is not None)

    if not needs_scan:
        count, results = entries.count(), entries[first:last]
    else:
        # 2) El resto se evalúa en Python, ya descifrado.
        matched = [entry for entry in entries.iterator(chunk_size=500)
                   if _matches(entry, words, kind, minimum, maximum)]
        if sort in ("highest", "lowest"):
            matched.sort(key=lambda entry: entry.total, reverse=sort == "highest")
        count, results = len(matched), matched[first:last]

    return Response({"entries": [_entry_json(entry) for entry in results], "count": count,
                     "page": page, "pageSize": page_size})


def _matches(entry, words, kind, minimum, maximum):
    if (minimum is not None and entry.total < minimum) or (maximum is not None and entry.total > maximum):
        return False
    lines = entry.lines.all()
    if kind in ("income", "mixed") and not any(line.income > 0 for line in lines):
        return False
    if kind in ("expense", "mixed") and not any(line.expense > 0 for line in lines):
        return False
    if not words:
        return True
    texts = [entry.notes, entry.currency]
    for line in lines:
        texts.append(line.category.name)
        if line.subcategory:
            texts.append(line.subcategory.name)
    texts.extend(receipt.filename for receipt in entry.receipts.all())
    texts = [text.casefold() for text in texts]
    return all(any(word in text for text in texts) for word in words)
