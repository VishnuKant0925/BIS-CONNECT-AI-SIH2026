"""Explicit, pinned download. Serving the API never contacts a model registry."""
import hashlib
import os
import tempfile
from pathlib import Path
from urllib.request import urlopen

MODEL = "Xenova/multilingual-e5-small"
REV = "761b726dd34fb83930e26aab4e9ac3899aa1fa78"
MODEL_ID = f"{MODEL}@{REV}/int8-v1"
DEFAULT = Path(__file__).resolve().parent.parent.parent / ".local" / "e5"
DIRECTORY = Path(os.getenv("BIS_E5_DIR", str(DEFAULT)))
FILES = {
    "onnx/model_quantized.onnx": (118308185, "f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193"),
    "tokenizer.json": (17082730, "0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39"),
}


def valid(path: Path, expected: tuple[int,str]) -> bool:
    if not path.is_file() or path.stat().st_size != expected[0]:
        return False
    with path.open("rb") as fh:
        return hashlib.file_digest(fh, "sha256").hexdigest() == expected[1]


GEN_DIR = Path(os.getenv("BIS_QWEN_DIR", str(DEFAULT.parent / "qwen")))
GEN_MODEL = "Qwen/Qwen2.5-0.5B-Instruct-GGUF"
GEN_REV = "9217f5db79a29953eb74d5343926648285ec7e67"
GGUF = "qwen2.5-0.5b-instruct-q4_k_m.gguf"
GEN_FILES = {GGUF: (491400032, "74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db")}


def download(model=MODEL, rev=REV, files=FILES, directory=DIRECTORY):
    directory.mkdir(exist_ok=True, parents=True)
    for filename, expected in files.items():
        dest = directory / Path(filename).name
        if valid(dest, expected):
            dest.chmod(0o644)
            continue
        url = f"https://huggingface.co/{model}/resolve/{rev}/{filename}"
        with tempfile.NamedTemporaryFile(dir=directory, delete=False) as out:
            path = Path(out.name)
        try:
            with urlopen(url, timeout=90) as response, path.open("wb") as output:
                while chunk := response.read(1024 * 1024):
                    output.write(chunk)
                    if output.tell() > expected[0]:
                        raise ValueError("Model exceeded pinned size")
            if not valid(path, expected):
                raise ValueError("Model checksum mismatch")
            path.chmod(0o644)  # Public model weights are readable by the container user.
            path.replace(dest)
        finally:
            path.unlink(missing_ok=True)
    print("Verified", model, rev)


if __name__ == "__main__":
    import sys
    download()
    if "--generator" in sys.argv:
        download(GEN_MODEL, GEN_REV, GEN_FILES, GEN_DIR)
