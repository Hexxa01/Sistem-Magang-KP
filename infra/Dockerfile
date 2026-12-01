FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN --mount=type=secret,id=registry_ca \
    if [ -r /run/secrets/registry_ca ]; then \
      NODE_EXTRA_CA_CERTS=/run/secrets/registry_ca npm ci; \
    else npm ci; fi
COPY apps/api apps/api
COPY packages/contracts/openapi.json packages/contracts/openapi.json
RUN npm run build -w @rancak/api \
    && chmod a+r package.json package-lock.json \
    && chmod -R a+rX apps packages
USER node
