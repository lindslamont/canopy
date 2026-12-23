FROM node:20-alpine

WORKDIR /app

# Copy root workspace manifests first for layer caching
COPY package.json package-lock.json ./
COPY tsconfig.base.json ./

# Copy workspace package manifests
COPY apps/api/package.json ./apps/api/
COPY packages/graphql-schema/package.json ./packages/graphql-schema/

# Install all workspace dependencies
RUN npm install

# Copy source code
COPY apps/api/ ./apps/api/
COPY seed-pins/seed-pins.md seed-pins/*.jpg seed-pins/*.jpeg ./seed-pins/
COPY packages/graphql-schema/ ./packages/graphql-schema/

# Run from the workspace root so ts-node-dev resolves hoisted node_modules correctly
WORKDIR /app

EXPOSE 4000

# Copy and prepare the entrypoint that runs migrations + seed before starting the server
COPY apps/api/entrypoint.sh ./apps/api/entrypoint.sh
RUN chmod +x ./apps/api/entrypoint.sh

# Run migrations, seed, then start the hot-reload dev server
CMD ["sh", "apps/api/entrypoint.sh"]
