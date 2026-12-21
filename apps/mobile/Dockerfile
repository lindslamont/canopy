FROM node:20-alpine

WORKDIR /app

COPY package.json package-lock.json ./
COPY tsconfig.base.json ./
COPY apps/mobile/package.json ./apps/mobile/
COPY packages/graphql-schema/package.json ./packages/graphql-schema/

RUN npm ci --ignore-scripts --no-audit --no-fund

COPY apps/mobile/ ./apps/mobile/
COPY ui/ ./ui/
COPY packages/graphql-schema/ ./packages/graphql-schema/

EXPOSE 8081

CMD ["npm", "run", "start", "--workspace", "apps/mobile", "--", "--reset-cache"]
