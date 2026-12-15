# Debian slim rather than Alpine: OpenCV and NumPy publish manylinux wheels, not reliable musl ones.
FROM python:3.13-slim
WORKDIR /app
COPY requirements-lock.txt .
RUN apt-get update \
    && apt-get upgrade -y --no-install-recommends \
    && rm -rf /var/lib/apt/lists/* \
    && pip install --no-cache-dir -r requirements-lock.txt \
    && python -m pip uninstall -y pip \
    && useradd --create-home --uid 10001 appuser
COPY app ./app
USER appuser
EXPOSE 8100
CMD ["python","-m","uvicorn","app.main:app","--host","0.0.0.0","--port","8100"]
