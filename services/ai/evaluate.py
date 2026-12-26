"""Development diagnostic only. These examples have not received independent review."""
from collections import Counter
from time import perf_counter
import json

from sklearn.metrics import accuracy_score, f1_score
from main import classify, Question, TEXTS

questions = {
    "standard": ["search by IS number", "पुराना मानक", "find this specification"],
    "product": ["what fits a toy", "my wooden train", "kaunsa manak hai"],
    "certification": ["get a licence", "how to register a factory", "प्रमाणन कैसे करें"],
    "lab": ["get my product tested", "testing centre in town", "जांच केंद्र बताएं"],
    "hallmark": ["how to verify a ring", "सोने की जांच", "jewellery purity"],
    "consumer": ["how do I complain", "report a wrong mark", "शिकायत कैसे करें"],
    "learning": ["clubs for students", "training programme", "प्रशिक्षण कैसे लें"],
    "unknown": ["movie reviews", "capital of Japan", "मुझे कहानी सुनाओ"]
}
actual, predicted, elapsed = [], [], []
for intent, texts in questions.items():
    for text in texts:
        assert text not in TEXTS
        start = perf_counter()
        response = classify(Question(text=text))
        elapsed.append((perf_counter() - start)*1000)
        actual.append(intent)
        predicted.append(response.intent)

print(json.dumps({
    "metric_scope": "offline intent model only, not end-to-end assistant quality",
    "training_examples": len(TEXTS),
    "development_questions": len(actual),
    "channel": response.channel,
    "accuracy": round(accuracy_score(actual, predicted), 3),
    "macro_f1": round(f1_score(actual, predicted, average="macro"), 3),
    "misses": dict(Counter(a for a,b in zip(actual,predicted) if a != b)),
    "p50_ms": round(sorted(elapsed)[len(elapsed)//2], 2),
    "p95_ms": round(sorted(elapsed)[int(len(elapsed)*0.95)], 2)
}, indent=2))
