FROM node:22-bookworm-slim AS node
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts

FROM python:3.11-slim-bookworm
ENV OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1 \
    NODE_ENV=production HOST=0.0.0.0 PORT=10000
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 libstdc++6 && rm -rf /var/lib/apt/lists/*
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /app/node_modules ./node_modules
COPY src/ml ./src/ml
COPY data/ml ./data/ml
RUN python -m src.ml.train && python -c "from src.ml import service as s; s.load_model(); assert s.health()['modelLoaded'] and s._evaluation['evaluation']['status']=='success'"
COPY package.json start.sh ./
COPY data/disputes.json ./data/
COPY src/server ./src/server
COPY src/engine ./src/engine
COPY src/public ./src/public
USER 10001
EXPOSE 10000
CMD ["bash", "start.sh"]
