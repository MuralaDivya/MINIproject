"""
Optional standalone FastAPI ML inference service (Port 8001).
Loads trained joblib artifacts from data/models/careeriq_models.joblib.
"""
import os
from pathlib import Path
from typing import List, Optional

import joblib
import numpy as np
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

ROOT = Path(__file__).resolve().parent.parent
MODELS_DIR = Path(os.environ.get("CAREERIQ_MODELS_DIR", ROOT / "data" / "models"))
ARTIFACT_PATH = MODELS_DIR / "careeriq_models.joblib"

app = FastAPI(title="CareerIQ ML Inference Service", version="1.0.0")
_bundle = None


def get_bundle():
    global _bundle
    if _bundle is None:
        if not ARTIFACT_PATH.exists():
            raise HTTPException(status_code=503, detail="ML model bundle not trained yet. Run train_models.py.")
        _bundle = joblib.load(ARTIFACT_PATH)
    return _bundle


class PredictRequest(BaseModel):
    text: str
    top_k: int = 5


class SimilarityRequest(BaseModel):
    query_text: str
    candidate_texts: List[str]


@app.get("/health")
def health():
    return {
        "status": "healthy" if ARTIFACT_PATH.exists() else "uninitialized",
        "model_loaded": ARTIFACT_PATH.exists(),
    }


@app.post("/predict-career")
def predict_career(req: PredictRequest):
    bundle = get_bundle()
    clf = bundle["logreg"]
    probs = clf.predict_proba([req.text.lower()])[0]
    classes = clf.classes_
    top_idx = np.argsort(probs)[::-1][: req.top_k]
    return {
        "version": bundle["version"],
        "predictions": [
            {"soc_major_group": str(classes[i]), "probability": round(float(probs[i]), 4)}
            for i in top_idx
        ],
    }


@app.post("/embed-similarity")
def embed_similarity(req: SimilarityRequest):
    if not req.candidate_texts:
        return {"similarities": [], "method": "tfidf_lsa_cosine"}
    bundle = get_bundle()
    vec = bundle["lsa_vec"]
    svd = bundle["lsa_svd"]
    norm = bundle["lsa_norm"]

    q_vec = norm.transform(svd.transform(vec.transform([req.query_text.lower()])))
    c_mat = norm.transform(svd.transform(vec.transform([t.lower() for t in req.candidate_texts])))
    sims = (c_mat @ q_vec.T).ravel()
    return {
        "method": "tfidf_lsa_cosine",
        "version": bundle["version"],
        "similarities": [round(float(max(0.0, min(1.0, s))), 4) for s in sims],
    }
