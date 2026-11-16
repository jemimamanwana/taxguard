# --- build the web app
FROM node:26.13-slim AS web
WORKDIR /web
COPY web/package*.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build

# --- API + data generator + built web
FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --uid 10001 taxguard
WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY data_gen/ data_gen/
COPY api/ api/
COPY eval/ eval/
COPY --from=web /web/dist web/dist
COPY docker-entrypoint.sh .
RUN chmod 0555 docker-entrypoint.sh && mkdir -p /app/data /app/eval/output && chown -R taxguard:taxguard /app/data /app/eval/output
USER taxguard
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health')"
CMD ["./docker-entrypoint.sh"]
