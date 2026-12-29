from collections import Counter, defaultdict
from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP
from html.parser import HTMLParser
from statistics import median

import numpy as np
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor

MIN_ENTRIES = 5
MIN_DAYS = 3
MODEL_THRESHOLD = 15
PROBABILITY = 0.55
MAX_SERIES = 64
TRAIN_DAYS = 365
HISTORY_DAYS = 730
HORIZON_DAYS = {"today": (0, 1), "tomorrow": (1, 1), "week": (1, 7), "month": (1, 30)}
Key = tuple[str, str]
Amounts = tuple[Decimal, Decimal]


class InsufficientHistory(ValueError):
    def __init__(self, count: int, days: int, minimum_entries: int = MIN_ENTRIES, minimum_days: int = MIN_DAYS):
        self.count, self.days = count, days
        self.minimum_entries, self.minimum_days = minimum_entries, minimum_days
        super().__init__(f"At least {minimum_entries} entries across {minimum_days} dates are required.")


def prepare_history(history: list[dict], reference_date: date, currency: str, include_today: bool = False) -> tuple[dict[Key, dict[date, Amounts]], int, int, int]:
    series: dict[Key, dict[date, Amounts]] = defaultdict(dict)
    count = skipped = 0
    days: set[date] = set()
    start = reference_date - timedelta(days=HISTORY_DAYS)
    for entry in sorted(history, key=lambda item: item["fecha"], reverse=True)[:2000]:
        day = entry["fecha"]
        if not start <= day <= reference_date or (day == reference_date and not include_today):
            continue
        base = entry.get("moneda") or currency
        rate = Decimal(1) if base == currency else Decimal(str((entry.get("tipos_cambio") or {}).get(currency, 0)))
        if not rate.is_finite() or rate <= 0:
            skipped += 1
            continue
        has_amount = False
        for group in entry.get("grupos", []):
            for line in group.get("lineas", []):
                income, expense = Decimal(str(line["income"])) * rate, Decimal(str(line["expense"])) * rate
                if not income and not expense:
                    continue
                key = (group["categoria"], line["subcategoria"])
                old_income, old_expense = series[key].get(day, (Decimal(0), Decimal(0)))
                series[key][day] = old_income + income, old_expense + expense
                has_amount = True
        if has_amount:
            count += 1
            days.add(day)
    return dict(series), count, len(days), skipped


def feature(day: date, last: date | None, index: int, size: int) -> np.ndarray:
    since = min(90, (day - last).days) if last else 90
    half_month = int(13 <= day.day <= 17 or day.day >= 28)
    row = np.zeros(4 + size, dtype=np.float32)
    row[:4] = day.weekday(), day.day, half_month, since
    row[4 + index] = 1
    return row


def forest_forecast(series: dict[Key, dict[date, Amounts]], dates: list[date], reference: date) -> dict[date, list[tuple[Key, Decimal, Decimal, float]]]:
    keys = list(series)
    start = max(min(min(values) for values in series.values()), reference - timedelta(days=TRAIN_DAYS))
    n_days = (reference - start).days
    if n_days < 2:
        return {}
    rows = n_days * len(keys)
    features = np.empty((rows, 4 + len(keys)), dtype=np.float32)
    occurred = np.zeros(rows, dtype=np.uint8)
    amounts = np.zeros((rows, 2), dtype=np.float32)
    last = [max((day for day in series[key] if day < start), default=None) for key in keys]
    row = 0
    for offset in range(n_days):
        day = start + timedelta(days=offset)
        for index, key in enumerate(keys):
            features[row] = feature(day, last[index], index, len(keys))
            value = series[key].get(day)
            if value:
                occurred[row] = 1
                amounts[row] = float(value[0]), float(value[1])
                last[index] = day
            row += 1
    if not occurred.any():
        return {}
    classifier = RandomForestClassifier(n_estimators=48, max_depth=8, min_samples_leaf=3, random_state=42, n_jobs=1)
    regressor = RandomForestRegressor(n_estimators=48, max_depth=8, min_samples_leaf=2, random_state=42, n_jobs=1)
    classifier.fit(features, occurred)
    regressor.fit(features[occurred == 1], amounts[occurred == 1])
    del features, occurred, amounts
    positive_index = list(classifier.classes_).index(1)
    result = {}
    for day in dates:
        x = np.stack([feature(day, last[i], i, len(keys)) for i in range(len(keys))])
        probabilities = classifier.predict_proba(x)[:, positive_index]
        estimates = regressor.predict(x)
        lines = []
        for i, key in enumerate(keys):
            probability = float(probabilities[i])
            if probability >= PROBABILITY:
                lines.append((key, Decimal(str(max(0, estimates[i, 0]))), Decimal(str(max(0, estimates[i, 1]))), probability))
                last[i] = day
        if lines:
            result[day] = lines
    return result


def heuristic_forecast(series: dict[Key, dict[date, Amounts]], dates: list[date], reference: date) -> dict[date, list[tuple[Key, Decimal, Decimal, float]]]:
    first = min(min(values) for values in series.values())
    weekdays, monthdays = Counter(), Counter()
    cursor = first
    while cursor < reference:
        weekdays[cursor.weekday()] += 1
        monthdays[cursor.day] += 1
        cursor += timedelta(days=1)
    result = {}
    for day in dates:
        lines = []
        for key, values in series.items():
            week_matches = sum(d.weekday() == day.weekday() for d in values)
            month_matches = sum(d.day == day.day for d in values)
            week_score = week_matches / max(1, weekdays[day.weekday()]) if week_matches >= 2 else 0
            month_score = month_matches / max(1, monthdays[day.day]) if month_matches >= 2 else 0
            score = max(week_score, month_score)
            if score >= PROBABILITY:
                lines.append((key, median([v[0] for v in values.values()]), median([v[1] for v in values.values()]), score))
        if lines:
            result[day] = lines
    return result


def rounded(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


class NoteText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data)

    def handle_endtag(self, tag):
        if tag in ("p", "li"):
            self.parts.append(" ")


def historical_notes(history: list[dict], reference: date):
    notes = []
    for entry in history:
        if entry["fecha"] > reference or not entry.get("notas"):
            continue
        parser = NoteText()
        parser.feed(entry["notas"])
        text = "".join(parser.parts).strip()[:1000]
        keys = {(group["categoria"], line["subcategoria"])
                for group in entry.get("grupos", []) for line in group["lineas"]}
        if text and keys:
            notes.append((keys, entry["fecha"], text))
    return notes


def nearest_forecast(series: dict[Key, dict[date, Amounts]], target: date) -> dict[date, list[tuple[Key, Decimal, Decimal, float]]]:
    # Select the closest observed day by calendar similarity, then use each
    # selected line's historical median. This is a fallback, not a probability.
    observed = {day for values in series.values() for day in values}
    if not observed:
        return {}

    def distance(day: date) -> tuple[float, int]:
        weekday_gap = abs(day.weekday() - target.weekday())
        weekday_gap = min(weekday_gap, 7 - weekday_gap)
        month_gap = abs(day.day - target.day)
        return (weekday_gap + month_gap / 31 + (target - day).days / 730 * 0.25, -day.toordinal())

    closest = min(observed, key=distance)
    lines = []
    for key, values in series.items():
        if closest in values:
            income = median(value[0] for value in values.values())
            expense = median(value[1] for value in values.values())
            lines.append((key, income, expense, 0.0))
    return {target: lines} if lines else {}


def forecast_with_metadata(history: list[dict], horizon: str, reference_date: date | None = None, currency: str = "USD") -> tuple[list[dict], dict]:
    if horizon not in HORIZON_DAYS:
        raise ValueError("Unknown horizon")
    reference = reference_date or date.today()
    short = horizon in ("today", "tomorrow")
    series, count, days, skipped = prepare_history(history, reference, currency)
    # Today is never used for model training. It can supply the last-resort
    # estimate when the account has no earlier usable observations.
    if short and not series:
        series, count, days, skipped = prepare_history(history, reference, currency, include_today=True)
    minimum_entries, minimum_days = (1, 1) if short else (MIN_ENTRIES, MIN_DAYS)
    if count < minimum_entries or days < minimum_days:
        raise InsufficientHistory(count, days, minimum_entries, minimum_days)
    series = dict(sorted(series.items(), key=lambda item: (-len(item[1]), item[0]))[:MAX_SERIES])
    offset, length = HORIZON_DAYS[horizon]
    dates = [reference + timedelta(days=offset + i) for i in range(length)]
    enough_for_model = count >= MIN_ENTRIES and days >= MIN_DAYS
    method = "random_forest" if count >= MODEL_THRESHOLD else "frequency"
    if enough_for_model:
        forecast = forest_forecast(series, dates, reference) if count >= MODEL_THRESHOLD else heuristic_forecast(series, dates, reference)
    else:
        forecast = {}
    if short and not forecast:
        forecast = nearest_forecast(series, dates[0])
        method = "nearest"

    notes = historical_notes(history, reference)
    result = []
    for day, lines in sorted(forecast.items()):
        groups: dict[str, list[dict]] = defaultdict(list)
        total = Decimal(0)
        for (category, subcategory), income, expense, confidence in lines:
            original_income, original_expense = income, expense
            income, expense = rounded(income), rounded(expense)
            if short:
                # Preserve a nonzero observation at the displayed precision.
                if original_income > 0 and not income:
                    income = Decimal("0.01")
                if original_expense > 0 and not expense:
                    expense = Decimal("0.01")
            if not income and not expense:
                continue
            total += income - expense
            groups[category].append({"subcategoria": subcategory, "income": income, "expense": expense,
                                     "confidence": round(confidence, 3)})
        if groups:
            keys = {(name, line["subcategoria"]) for name, items in groups.items() for line in items}
            matches = [(len(keys & source_keys), source_day, text)
                       for source_keys, source_day, text in notes if keys & source_keys]
            note = max(matches, key=lambda item: (item[0], item[1]))[2] if matches else ""
            result.append({"fecha": day, "notas": note, "total_final": rounded(total),
                           "grupos": [{"categoria": name, "lineas": items} for name, items in groups.items()],
                           "is_predicted": True})
    return result, {"count": count, "days": days, "skipped": skipped, "method": method}


def predict_entries(history: list[dict], horizon: str, reference_date: date | None = None, currency: str = "USD") -> list[dict]:
    return forecast_with_metadata(history, horizon, reference_date, currency)[0]
