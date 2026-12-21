"""
Reproducible evaluation & error analysis script for Python FastAPI ML models.
"""
import json
from pathlib import Path
import joblib
from train_models import load_onet_training_records
from sklearn.metrics import classification_report
from sklearn.model_selection import train_test_split

ROOT = Path(__file__).resolve().parent.parent
ARTIFACT_PATH = ROOT / "data" / "models" / "careeriq_models.joblib"


def evaluate():
    if not ARTIFACT_PATH.exists():
        print("No trained joblib artifact found. Run train_models.py first.")
        return
    bundle = joblib.load(ARTIFACT_PATH)
    texts, labels = load_onet_training_records()
    _, X_test, _, y_test = train_test_split(texts, labels, test_size=0.15, random_state=42, stratify=labels)
    preds = bundle["logreg"].predict(X_test)
    print(f"Model Version: {bundle['version']}")
    print(classification_report(y_test, preds, zero_division=0))


if __name__ == "__main__":
    evaluate()
