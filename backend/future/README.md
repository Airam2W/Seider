# Seider Future Insights

Independent FastAPI service for financial projections. Django calls this service for the signed-in user; the browser communicates with Django.

## Local development

From `backend/future`:

```powershell
python -m venv venv
.\venv\Scripts\python.exe -m pip install -r requirements.txt
.\venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8001
```

Set `DATABASE_URL` in the service environment or `backend/future/.env` to the same PostgreSQL database used by Django. Django defaults to `http://127.0.0.1:8001` for `FUTURE_SERVICE_URL`.

## Deployment

Deploy `backend/future` as a separate private service reachable by Django. Install with `pip install -r requirements.txt` and start with `uvicorn main:app --host 0.0.0.0 --port $PORT`. Set `DATABASE_URL` on the service and `FUTURE_SERVICE_URL` on Django to the private service address. The service reads the existing Django tables and performs no migrations. `FUTURE_ALLOWED_ORIGINS` accepts a comma-separated list of origins when browser access is needed. The prediction endpoint accepts a user ID and is intended for private service-to-service use.

## Forecast behavior

- Horizons are today, tomorrow, the next 7 days, or the next 30 days. The latter two begin tomorrow.
- Today and tomorrow require one usable entry. If the regular model finds no pattern, a low-confidence estimate uses the closest historical day and historical medians. Today's records may be used only when no earlier usable records exist. With no usable records, an estimate cannot be produced.
- Week and month require at least 5 usable entries across 3 dates and never force a forecast. With 5–14 entries, historical weekday and month-day frequencies and medians are used. At 15 entries, a pooled random forest classifier and multi-output regressor are trained.
- Except for the today/tomorrow fallback, only lines with a pattern score of at least 0.55 are returned. Scores are heuristic or model estimates and are not calibrated probabilities of real transactions.
- Historical amounts are converted using each entry's saved rate. Entries without the requested rate are excluded. Current-day entries are excluded from training.
- The sample is limited to the last 730 days and 2,000 entries. Model training uses up to 365 days and the 64 most frequently observed category/subcategory pairs. A single prediction runs at a time, with one worker per forest.
- Forecasts are returned as projections and are never written to the financial timeline.

## Endpoints

- `GET /health` returns `{"status":"ok"}`.
- `POST /predict` accepts `user_id`, `horizon`, optional `history`, `reference_date`, and `currency`. An empty history loads the user's records from PostgreSQL. The response is a list of projected entries. Response headers describe the sample and method. Insufficient history returns HTTP 422.
