"""Private inference service. Only the release build writes the model bundle."""
from contextlib import asynccontextmanager
import logging
from pathlib import Path

import joblib
import numpy as np
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sklearn.calibration import CalibratedClassifierCV

from .evaluation_schema import build_evaluation
from .features import FEATURE_NAMES, LABEL_ORDER, record_to_features
from .score_dispute import StringLabelXGBClassifier

MODEL_PATH = Path(__file__).resolve().parents[2] / "model.pkl"
MODEL_TYPE = "Calibrated XGBoost"
_bundle = {}
_evaluation = None


def predict(model, vector):
    probabilities = model.predict_proba([vector])[0]
    if (len(probabilities) != len(LABEL_ORDER) or not np.isfinite(probabilities).all()
            or min(probabilities) < 0 or max(probabilities) > 1
            or not np.isclose(sum(probabilities), 1)):
        raise ValueError("Invalid probabilities")
    return float(probabilities[list(model.classes_).index("won")])


def load_model():
    global _bundle, _evaluation
    _bundle, _evaluation = {}, None
    try:
        candidate = joblib.load(MODEL_PATH)
        model = candidate["model"]
        classifier = model.named_steps["classifier"]
        if (candidate["feature_names"] != FEATURE_NAMES or candidate["label_order"] != LABEL_ORDER
                or list(model.classes_) != LABEL_ORDER
                or not isinstance(classifier, CalibratedClassifierCV)
                or classifier.method not in ("sigmoid", "isotonic")
                or candidate["version"] != "xgb-v1-" + classifier.method
                or len(classifier.calibrated_classifiers_) != 5
                or not all(isinstance(f.estimator, StringLabelXGBClassifier)
                           and list(f.estimator.classes_) == LABEL_ORDER
                           for f in classifier.calibrated_classifiers_)):
            raise ValueError("Incompatible bundle")
        predict(model, [0.0] * len(FEATURE_NAMES))
        _bundle = candidate
    except Exception as error:
        logging.error("Model initialization failed (%s)", type(error).__name__)
        return
    try:
        _evaluation = build_evaluation(bundle=_bundle)
    except Exception as error:
        logging.error("Evaluation failed (%s)", type(error).__name__)


@asynccontextmanager
async def lifespan(app):
    load_model()
    yield


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc):
    return JSONResponse({"error": "Invalid dispute features"}, status_code=422)


class DisputeFeatures(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)
    txn_amount: float = Field(gt=0, le=10000000)
    previous_txns_from_device: float = Field(ge=0, le=100000, multiple_of=1)
    customer_txn_history_count: float = Field(ge=0, le=100000, multiple_of=1)
    customer_disputed_before_count: float = Field(ge=0, le=100000, multiple_of=1)
    device_id_match: bool
    cvv_match: bool
    avs_match: bool
    is_first_time_customer: bool
    delivery_address_match_billing: bool
    three_ds_authenticated: bool
    refund_issued: bool
    cardholder_ip_country: str | None = Field(None, pattern="^[A-Z]{2}$")
    billing_country: str | None = Field(None, pattern="^[A-Z]{2}$")
    ip_country_matches_billing_country: bool | None = None
    completeness_score: float | None = Field(None, ge=0, le=1)

    @model_validator(mode="after")
    def check_geo(self):
        ip, billing = self.cardholder_ip_country, self.billing_country
        match = self.ip_country_matches_billing_country
        if bool(ip) != bool(billing) or (not ip and match is None):
            raise ValueError("Supply both countries or the match flag")
        if ip and match is not None and match != (ip == billing):
            raise ValueError("Conflicting geography")
        return self


@app.get("/health")
def health():
    loaded = bool(_bundle)
    return {"status": "ok" if loaded else "model_not_loaded", "modelLoaded": loaded,
            "service": "DisputeWinProbabilityAgent", "modelType": MODEL_TYPE if loaded else None,
            "version": _bundle.get("version")}


@app.get("/ready")
def ready():
    return JSONResponse(health(), status_code=200 if _bundle else 503)


@app.post("/score")
def score(features: DisputeFeatures):
    if not _bundle:
        raise HTTPException(503, "Model unavailable")
    try:
        probability = predict(_bundle["model"], record_to_features(features.model_dump()))
    except Exception:
        raise HTTPException(503, "Scoring unavailable") from None
    return {"winProbability": round(probability, 4), "agent": "DisputeWinProbabilityAgent",
            "modelType": MODEL_TYPE, "version": _bundle.get("version"),
            "dataNotice": "Trained on rule-derived synthetic disputes."}


@app.get("/api/model/evaluation")
def get_model_evaluation():
    return _evaluation or {"schemaVersion": "1.0", "evaluation": {
        "status": "unavailable", "reason": "Evaluation unavailable"}}


class TomQuestion(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    message: str = Field(min_length=1, max_length=500)


@app.post("/tom/intent")
def classify_intent(question: TomQuestion):
    from .tom import classify
    return classify(question.message)
