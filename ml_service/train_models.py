"""
Train CareerIQ AI scikit-learn career family classifiers & TF-IDF/LSA semantic index
directly from the real cleansed SQLite knowledge base (data/careeriq.sqlite).
Strictly enforces train/validation/test separation without title leakage.
"""
import json
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
from sklearn.calibration import CalibratedClassifierCV
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import StratifiedKFold, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import Normalizer
from sklearn.svm import LinearSVC

ROOT = Path(__file__).resolve().parent.parent
DB_PATH = Path(os.environ.get("CAREERIQ_DB_PATH", ROOT / "data" / "careeriq.sqlite"))
MODELS_DIR = Path(os.environ.get("CAREERIQ_MODELS_DIR", ROOT / "data" / "models"))


def load_onet_training_records():
    conn = sqlite3.connect(str(DB_PATH))
    cur = conn.cursor()
    cur.execute(
        "SELECT code, title, description, skills_json FROM occupations WHERE dataset_source = 'O*NET 29.1'"
    )
    texts, labels = [], []
    seen_texts = set()
    for code, title, desc, skills_json in cur.fetchall():
        skills = json.loads(skills_json or "[]")
        if len(skills) < 3:
            continue
        # Use SOC 2-digit major group as classification family
        major_group = str(code).split("-")[0]
        # Exclude title from text features to avoid label leakage
        feature_text = f"{' '.join(skills)} {desc or ''}".strip().lower()
        if feature_text in seen_texts:
            continue
        seen_texts.add(feature_text)
        texts.append(feature_text)
        labels.append(major_group)
    conn.close()

    # Keep classes with >= 12 samples for reliable stratified CV
    counts = {}
    for lbl in labels:
        counts[lbl] = counts.get(lbl, 0) + 1
    filtered = [(t, l) for t, l in zip(texts, labels) if counts[l] >= 12]
    return [x[0] for x in filtered], [x[1] for x in filtered]


def train_and_save():
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    texts, labels = load_onet_training_records()
    if len(texts) < 50:
        raise RuntimeError(f"Not enough training samples found in {DB_PATH}")

    X_train_val, X_test, y_train_val, y_test = train_test_split(
        texts, labels, test_size=0.15, random_state=42, stratify=labels
    )
    X_train, X_val, y_train, y_val = train_test_split(
        X_train_val, y_train_val, test_size=0.1765, random_state=42, stratify=y_train_val
    )

    logreg_pipe = Pipeline(
        [
            ("tfidf", TfidfVectorizer(ngram_range=(1, 2), max_features=8000, sublinear_tf=True)),
            ("clf", LogisticRegression(max_iter=1000, C=2.0, class_weight="balanced")),
        ]
    )
    svm_pipe = Pipeline(
        [
            ("tfidf", TfidfVectorizer(ngram_range=(1, 2), max_features=8000, sublinear_tf=True)),
            ("clf", CalibratedClassifierCV(LinearSVC(C=1.0, class_weight="balanced"))),
        ]
    )

    logreg_pipe.fit(X_train, y_train)
    svm_pipe.fit(X_train, y_train)

    lr_pred = logreg_pipe.predict(X_test)
    svm_pred = svm_pipe.predict(X_test)

    skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    lr_cv, svm_cv = [], []
    X_tv_arr = np.array(X_train_val)
    y_tv_arr = np.array(y_train_val)
    for tr_idx, va_idx in skf.split(X_tv_arr, y_tv_arr):
        logreg_pipe.fit(X_tv_arr[tr_idx], y_tv_arr[tr_idx])
        lr_cv.append(f1_score(y_tv_arr[va_idx], logreg_pipe.predict(X_tv_arr[va_idx]), average="macro"))
        svm_pipe.fit(X_tv_arr[tr_idx], y_tv_arr[tr_idx])
        svm_cv.append(f1_score(y_tv_arr[va_idx], svm_pipe.predict(X_tv_arr[va_idx]), average="macro"))

    # Refit final artifacts on train+val
    logreg_pipe.fit(X_train_val, y_train_val)
    svm_pipe.fit(X_train_val, y_train_val)

    # Fit semantic LSA vectorizer over all occupations
    lsa_vec = TfidfVectorizer(ngram_range=(1, 2), max_features=10000, sublinear_tf=True)
    lsa_svd = TruncatedSVD(n_components=min(256, max(32, len(texts) // 4)), random_state=42)
    lsa_norm = Normalizer(copy=False)
    X_tfidf = lsa_vec.fit_transform(texts)
    lsa_norm.fit_transform(lsa_svd.fit_transform(X_tfidf))

    version = "v1.0.0"
    artifact_path = MODELS_DIR / "careeriq_models.joblib"
    joblib.dump(
        {
            "version": version,
            "logreg": logreg_pipe,
            "svm": svm_pipe,
            "lsa_vec": lsa_vec,
            "lsa_svd": lsa_svd,
            "lsa_norm": lsa_norm,
        },
        artifact_path,
    )

    manifest = {
        "version": version,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "dataset_size": len(texts),
        "train_size": len(X_train),
        "val_size": len(X_val),
        "test_size": len(X_test),
        "num_classes": len(set(labels)),
        "models": {
            "tfidf_logreg": {
                "test_accuracy": round(float(accuracy_score(y_test, lr_pred)), 4),
                "test_macro_f1": round(float(f1_score(y_test, lr_pred, average="macro")), 4),
                "cv5_macro_f1_mean": round(float(np.mean(lr_cv)), 4),
                "cv5_macro_f1_std": round(float(np.std(lr_cv)), 4),
            },
            "tfidf_linear_svc": {
                "test_accuracy": round(float(accuracy_score(y_test, svm_pred)), 4),
                "test_macro_f1": round(float(f1_score(y_test, svm_pred, average="macro")), 4),
                "cv5_macro_f1_mean": round(float(np.mean(svm_cv)), 4),
                "cv5_macro_f1_std": round(float(np.std(svm_cv)), 4),
            },
        },
    }
    (MODELS_DIR / "python_ml_manifest.json").write_text(json.dumps(manifest, indent=2))
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    train_and_save()
