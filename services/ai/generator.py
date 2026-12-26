"""Constrained generation over retrieved, allowlisted claim variants only."""
import json
from functools import lru_cache
from threading import Lock

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field
from typing import Annotated

from weights import GEN_DIR, GGUF, GEN_FILES, valid

lock = Lock()


class Synthesis(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question: str = Field(min_length=1, max_length=400)
    claims: list[Annotated[str, Field(min_length=5, max_length=360)]] = Field(min_length=2, max_length=4)


@lru_cache(maxsize=1)
def generator():
    path = GEN_DIR / GGUF
    if not path.is_file():
        return None
    if not valid(path, GEN_FILES[GGUF]):
        raise RuntimeError("Invalid generator file")
    from llama_cpp import Llama
    return Llama(model_path=str(path), n_ctx=1536, n_batch=180, n_threads=3, n_threads_batch=3,
                 verbose=False, seed=42, use_mmap=True)


def generate(request: Synthesis):
    if not lock.acquire(blocking=False):
        raise HTTPException(503, "Generator busy")
    try:
        llm = generator()
        if llm is None:
            raise HTTPException(503, "Extractive mode")
        from llama_cpp import LlamaGrammar
        claims = [json.dumps(c, ensure_ascii=False) for c in request.claims]
        grammar = LlamaGrammar.from_string("root ::= " + " | ".join(claims), verbose=False)
        prompt = ("<|im_start|>system\nAnswer the user using only the most relevant sentence from "
                  "the evidence. Prefer product scope unless they ask about certification or dates."
                  "<|im_end|>\n<|im_start|>user\nQuestion: " + request.question.replace("<", " ") +
                  "\nEvidence:\n" + "\n".join(request.claims) + "<|im_end|>\n<|im_start|>assistant\n")
        if len(llm.tokenize(prompt.encode(), special=True)) > 1330:
            raise HTTPException(422, "Context too large")
        completion = llm(prompt, grammar=grammar, max_tokens=192, temperature=0.0, echo=False)
        text = completion["choices"][0]["text"].strip()
        if text not in request.claims:
            raise HTTPException(503, "Incomplete generation")
        return {"text": text}
    finally:
        lock.release()
