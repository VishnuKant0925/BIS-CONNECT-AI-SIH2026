FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
COPY requirements.txt requirements-llm.txt ./
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/* \\
    && python -m pip install --no-cache-dir --only-binary=:all: -r requirements.txt -r requirements-llm.txt
COPY main.py examples.json generator.py encoder.py weights.py ./
USER 10001
CMD ["python","-m","uvicorn","main:app","--host","0.0.0.0","--port","8000","--no-access-log"]
