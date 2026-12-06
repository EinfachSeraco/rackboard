FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

COPY requirements.txt .
RUN pip install -r requirements.txt

COPY app/ .

RUN useradd --system --uid 10001 rackboard
USER rackboard

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/healthz', timeout=3)" || exit 1

# Ein Worker, damit Cache und Pi-hole-Sitzung geteilt werden; Threads für parallele Abrufe
CMD ["gunicorn", "--workers", "1", "--threads", "8", "--timeout", "30", "--bind", "0.0.0.0:8080", "server:app"]
