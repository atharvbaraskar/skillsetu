FROM python:3.13-alpine
WORKDIR /app
COPY requirements-lock.txt .
RUN apk upgrade --no-cache \
    && pip install --no-cache-dir -r requirements-lock.txt \
    && python -m pip uninstall -y pip \
    && adduser -D appuser
COPY app ./app
USER appuser
EXPOSE 8100
CMD ["python","-m","uvicorn","app.main:app","--host","0.0.0.0","--port","8100"]
