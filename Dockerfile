# syntax=docker/dockerfile:1
FROM node:24-alpine AS frontend
WORKDIR /build
COPY frontend/ .
RUN --mount=type=secret,id=forge_ca \
    if [ -f /run/secrets/forge_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/forge_ca; fi; \
    npm ci --no-audit --no-fund && VITE_FORGE_BACKEND=legacy npm run build && rm -rf node_modules /root/.npm

FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 FORGE_DATA=/app/data FORGE_DIST=/app/frontend/dist
COPY backend/requirements.txt /tmp/requirements.txt
RUN --mount=type=secret,id=forge_ca \
    if [ -f /run/secrets/forge_ca ]; then cat /etc/ssl/certs/ca-certificates.crt /run/secrets/forge_ca > /tmp/forge-ca.pem && export PIP_CERT=/tmp/forge-ca.pem; fi; \
    pip install --no-cache-dir -r /tmp/requirements.txt && rm -f /tmp/forge-ca.pem \
    && groupadd --system forge \
    && useradd --system --gid forge forge \
    && install -d -o forge -g forge -m 0700 /app/data
COPY --chown=forge:forge backend ./backend
COPY --chown=forge:forge scripts/start.sh ./start.sh
COPY --chown=forge:forge --from=frontend /build/dist ./frontend/dist
USER forge
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:'+__import__('os').getenv('PORT','3000')+'/api/health',timeout=3)"
CMD ["sh", "./start.sh"]
