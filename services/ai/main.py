"""Private, offline intent routing. No BIS document text is used for training."""
from pathlib import Path
import json
from fastapi import HTTPException
from encoder import encoder, slots
from generator import generate, Synthesis, generator
from weights import MODEL_ID

import numpy as np
from fastapi import FastAPI
from pydantic import BaseModel, ConfigDict, Field
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import FeatureUnion
from sklearn.decomposition import TruncatedSVD
from sklearn.preprocessing import normalize

app = FastAPI(title="BIS Connect intent service", docs_url=None, redoc_url=None)
SEEDS = json.loads(Path(__file__).with_name("examples.json").read_text(encoding="utf-8"))
TEXTS = [q for group in SEEDS.values() for q in group]
LABELS = np.array([label for label, group in SEEDS.items() for _ in group])
FEATURES = FeatureUnion([
    ("words", TfidfVectorizer(ngram_range=(1, 2))),
    ("spelling", TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5))),
])
MATRIX = FEATURES.fit_transform(TEXTS)
PROJECTOR = TruncatedSVD(n_components=18, random_state=7)
LATENT = normalize(PROJECTOR.fit_transform(MATRIX))
MODEL = LogisticRegression(C=6, max_iter=600, random_state=7).fit(MATRIX, LABELS)


class Question(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    text: str = Field(min_length=1, max_length=400)


class Prediction(BaseModel):
    intent: str
    confidence: float
    channel: str


@app.post("/v1/embed")
def embed(question: Question):
    # Short bounded queue for simultaneous users. Keep time for database ranking
    # inside the API's 1250 ms budget and degrade if inference remains busy.
    if not slots.acquire(timeout=0.65):
        raise HTTPException(503, "Encoder busy")
    try:
        model = encoder()
        if model is None:
            raise HTTPException(503, "Lexical mode")
        return {"model": MODEL_ID, "vector": model.encode([question.text])[0].tolist()}
    finally:
        slots.release()


@app.post("/v1/generate")
def synthesize(request: Synthesis):
    return generate(request)


def fuse(lists: list[np.ndarray]) -> list[int]:
    scores: dict[int, float] = {}
    for ranks in lists:
        for rank, idx in enumerate(ranks[:10], start=1):
            scores[int(idx)] = scores.get(int(idx), 0.0) + 1.0 / (60 + rank)
    return sorted(scores, key=lambda i: -scores[i])


@app.get("/health")
def health():
    return {"ok": True, "examples": len(TEXTS), "dense": encoder() is not None, "generation": generator() is not None}


@app.post("/v1/intent")
def classify(question: Question) -> Prediction:
    vector = FEATURES.transform([question.text])
    probs = MODEL.predict_proba(vector)[0]
    order = np.argsort(-probs)
    label = str(MODEL.classes_[order[0]])
    score = float(probs[order[0]])
    sparse = (MATRIX @ vector.T).toarray().ravel()
    lists = [np.argsort(-sparse)]
    latent = normalize(PROJECTOR.transform(vector))[0]
    lists.append(np.argsort(-(LATENT @ latent)))
    nearest = fuse(lists)[0]
    if (score < 0.38 or score - probs[order[1]] < 0.12
            or LABELS[nearest] != label or sparse.max() < 0.28):
        label = "unknown"
    return Prediction(intent=label, confidence=score, channel="tfidf+lsa")
