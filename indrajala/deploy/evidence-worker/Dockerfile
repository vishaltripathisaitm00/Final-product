FROM mcr.microsoft.com/playwright/python:v1.45.1-jammy

ENV PYTHONUNBUFFERED=1 \
    EVIDENCE_WORKDIR=/evidence/work

RUN pip install --no-cache-dir reportlab weasyprint

RUN groupadd -g 10002 evidence && useradd -r -u 10002 -g evidence -d /evidence evidence \
  && mkdir -p /evidence/work \
  && chown -R evidence:evidence /evidence

COPY worker.py /evidence/worker.py
RUN chmod +x /evidence/worker.py

USER evidence
WORKDIR /evidence
ENTRYPOINT ["python", "/evidence/worker.py"]
