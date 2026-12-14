FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY alembic.ini .
COPY alembic ./alembic
COPY app ./app
RUN useradd --create-home --uid 10001 app && chown -R app /app
USER app
EXPOSE 8000
# Migrate, register sources (and optionally demo data), then serve. The in-process scheduler runs inside uvicorn.
CMD ["sh", "-c", "alembic upgrade head && python -m app.seed ${SEED_DEMO:+--demo} && exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips='*'"]
