"""Fixed CPU encoder shared by the offline publisher and private query service."""
from functools import lru_cache
from pathlib import Path
from threading import BoundedSemaphore

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

from weights import DIRECTORY, FILES, valid

slots = BoundedSemaphore(3)


class Encoder:
    def __init__(self):
        for name, expected in FILES.items():
            if not valid(DIRECTORY / Path(name).name, expected):
                raise RuntimeError("Invalid E5 assets. Run npm run models.")
        self.tokenizer = Tokenizer.from_file(str(DIRECTORY / "tokenizer.json")).compile()
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 2
        opts.inter_op_num_threads = 1
        self.session = ort.InferenceSession(str(DIRECTORY / "model_quantized.onnx"), opts,
                                            providers=["CPUExecutionProvider"])

    def encode(self, texts: list[str], prefix="query") -> np.ndarray:
        batch = self.tokenizer.encode_batch([f"{prefix}: {t}" for t in texts])
        # Bound sequences while keeping XLM-R's end-of-sequence token.
        ids = [e.ids[:-1][:127] + [e.ids[-1]] for e in batch]
        width = max(map(len, ids))
        tokens = np.asarray([v + [1] * (width - len(v)) for v in ids], dtype=np.int64)
        mask = (tokens != 1).astype(np.int64)
        inputs = {"input_ids": tokens, "attention_mask": mask, "token_type_ids": np.zeros_like(mask)}
        output = self.session.run(None, {x.name: inputs[x.name] for x in self.session.get_inputs()})[0]
        pooled = (output * mask[:, :, None]).sum(axis=1) / mask.sum(axis=1)[:, None]
        vectors = (pooled / np.linalg.norm(pooled, axis=1, keepdims=True)).astype("<f4")
        if vectors.shape != (len(batch), 384) or not np.isfinite(vectors).all():
            raise ValueError("Invalid encoder result")
        return vectors


@lru_cache(maxsize=1)
def encoder():
    return Encoder() if (DIRECTORY / "model_quantized.onnx").is_file() else None
