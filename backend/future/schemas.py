from datetime import date
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field, model_validator

Horizon = Literal["today", "tomorrow", "week", "month"]


class Line(BaseModel):
    subcategoria: str = Field(min_length=1, max_length=80)
    income: Decimal = Field(default=Decimal(0), ge=0, max_digits=16, decimal_places=2)
    expense: Decimal = Field(default=Decimal(0), ge=0, max_digits=16, decimal_places=2)


class Group(BaseModel):
    categoria: str = Field(min_length=1, max_length=80)
    lineas: list[Line] = Field(max_length=100)


class HistoryEntry(BaseModel):
    fecha: date
    notas: str | None = None
    total_final: Decimal = Decimal(0)
    grupos: list[Group] = Field(max_length=100)
    moneda: str | None = Field(default=None, pattern=r"^[A-Z]{3}$")
    tipos_cambio: dict[str, Decimal] = Field(default_factory=dict)


class PredictionRequest(BaseModel):
    user_id: int = Field(gt=0)
    horizon: Horizon
    history: list[HistoryEntry] = Field(default_factory=list, max_length=2000)
    reference_date: date = Field(default_factory=date.today)
    currency: str = Field(default="USD", pattern=r"^[A-Z]{3}$")

    @model_validator(mode="after")
    def limit_lines(self):
        if sum(len(group.lineas) for entry in self.history for group in entry.grupos) > 20000:
            raise ValueError("History exceeds the supported line limit.")
        return self


class PredictedLine(BaseModel):
    subcategoria: str
    income: Decimal
    expense: Decimal
    confidence: float = Field(ge=0, le=1)


class PredictedGroup(BaseModel):
    categoria: str
    lineas: list[PredictedLine]


class PredictedEntry(BaseModel):
    fecha: date
    notas: str = ""
    total_final: Decimal
    grupos: list[PredictedGroup]
    is_predicted: Literal[True] = True
