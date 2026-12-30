import os
from datetime import date
from pathlib import Path
from threading import BoundedSemaphore

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from predictor import InsufficientHistory, forecast_with_metadata
from schemas import PredictedEntry, PredictionRequest
from security import verify_service_token

load_dotenv(Path(__file__).resolve().parent / ".env")
MAX_BODY = 8 * 1024 * 1024

# Sin CORS ni documentación pública: solo Django llama a este servicio.
app = FastAPI(title="Seider Future Insights", version="1.1", docs_url=None, redoc_url=None, openapi_url=None)
forecast_slot = BoundedSemaphore(1)


async def require_django(request: Request) -> dict:
    body = await request.body()
    if len(body) > MAX_BODY:
        raise HTTPException(status_code=413, detail="Request is too large.")
    scheme, _, token = request.headers.get("Authorization", "").partition(" ")
    claims = verify_service_token(token if scheme.lower() == "bearer" else "", os.getenv("FUTURE_JWT_SECRET", ""), body)
    if not claims:
        raise HTTPException(status_code=401, detail="Unauthorized.")
    return claims


@app.exception_handler(RequestValidationError)
async def invalid_request(request: Request, exc: RequestValidationError) -> JSONResponse:
    # La respuesta por defecto repite los datos recibidos (montos, notas).
    return JSONResponse(status_code=422, content={"detail": "Invalid request."})


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/predict", response_model=list[PredictedEntry])
def predict(payload: PredictionRequest, response: Response, claims: dict = Depends(require_django)) -> list[dict]:
    if claims.get("sub") != str(payload.user_id):
        raise HTTPException(status_code=403, detail="Forbidden.")
    if not forecast_slot.acquire(blocking=False):
        raise HTTPException(status_code=429, detail="Forecast service is busy.")
    try:
        history = [entry.model_dump() for entry in payload.history]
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
