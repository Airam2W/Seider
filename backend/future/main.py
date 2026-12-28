import os
from datetime import date
from threading import BoundedSemaphore

from fastapi import FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.exc import SQLAlchemyError

from database import load_history
from predictor import InsufficientHistory, forecast_with_metadata
from schemas import PredictedEntry, PredictionRequest

app = FastAPI(title="Seider Future Insights", version="1.0")
origins = [value.strip() for value in os.getenv("FUTURE_ALLOWED_ORIGINS", "http://localhost:5173").split(",") if value.strip()]
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST"], allow_headers=["Content-Type"])
forecast_slot = BoundedSemaphore(1)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/predict", response_model=list[PredictedEntry])
def predict(payload: PredictionRequest, response: Response) -> list[dict]:
    if not forecast_slot.acquire(blocking=False):
        raise HTTPException(status_code=429, detail="Forecast service is busy.")
    try:
        try:
            history = [entry.model_dump() for entry in payload.history] if payload.history else load_history(payload.user_id, payload.reference_date, include_today=payload.horizon in ("today", "tomorrow"))
        except (SQLAlchemyError, RuntimeError) as exc:
            raise HTTPException(status_code=503, detail="History is temporarily unavailable.") from exc
        entries, metadata = forecast_with_metadata(history, payload.horizon, payload.reference_date, payload.currency)
        response.headers["X-Seider-History-Count"] = str(metadata["count"])
        response.headers["X-Seider-History-Days"] = str(metadata["days"])
        response.headers["X-Seider-Skipped"] = str(metadata["skipped"])
        response.headers["X-Seider-Method"] = metadata["method"]
        return entries
    except InsufficientHistory as exc:
        raise HTTPException(status_code=422, detail={
            "code": "insufficient_history", "historyCount": exc.count, "historyDays": exc.days,
            "minimumEntries": exc.minimum_entries, "minimumDays": exc.minimum_days,
        }) from exc
    finally:
        forecast_slot.release()
