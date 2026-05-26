ARG BRAINCORE_ACCELERATOR=cpu
ARG CUDA_VERSION=12.4.1
FROM nvidia/cuda:${CUDA_VERSION}-devel-ubuntu22.04 AS cuda
FROM python:3.11-slim AS cpu
FROM ${BRAINCORE_ACCELERATOR} AS runtime

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential cmake g++ wget curl ca-certificates python3 python3-pip python3-venv \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt .

ARG BRAINCORE_ACCELERATOR=cpu
RUN if [ "$BRAINCORE_ACCELERATOR" = "cuda" ]; then \
      CMAKE_ARGS="-DGGML_CUDA=on -DCMAKE_CUDA_ARCHITECTURES=all-major" FORCE_CMAKE=1 python3 -m pip install --no-cache-dir -r requirements.txt; \
    else \
      CMAKE_ARGS="-DGGML_CUDA=off -DGGML_BLAS=off" FORCE_CMAKE=1 python3 -m pip install --no-cache-dir -r requirements.txt; \
    fi

COPY app/ ./app/

RUN mkdir -p /models /chromadb /training /logs

ENV MODEL_DOWNLOAD_ENABLED=true \
    MODEL_DOWNLOAD_URL=https://huggingface.co/bartowski/gemma-2-2b-it-GGUF/resolve/main/gemma-2-2b-it-Q4_K_M.gguf \
    FALLBACK_MODEL_DOWNLOAD_URL=https://huggingface.co/microsoft/Phi-3-mini-4k-instruct-gguf/resolve/main/Phi-3-mini-4k-instruct-q4.gguf \
    OLLAMA_AUTO_PULL_ENABLED=true \
    BRAINCORE_ACCELERATOR=auto \
    N_GPU_LAYERS=-1

EXPOSE 8000

CMD ["python3", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
