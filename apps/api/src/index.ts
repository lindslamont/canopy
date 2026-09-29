import 'dotenv/config';
import { validateEnv, getConfig } from './config/env';

// Validate required env vars before anything else — halts with a clear error if missing
validateEnv();

import express from 'express';
import cors from 'cors';
import http from 'http';
import { ApolloServer } from '@apollo/server';
import { expressMiddleware } from '@as-integrations/express4';
import { ApolloServerPluginDrainHttpServer } from '@apollo/server/plugin/drainHttpServer';
import { ApolloServerPluginLandingPageDisabled } from '@apollo/server/plugin/disabled';
import { ApolloServerPluginLandingPageLocalDefault } from '@apollo/server/plugin/landingPage/default';
import { buildSchema } from './schema';
import { getS3Storage } from './storage/s3';
import { getRedisCache } from './cache/redis';
import { authenticateRequest } from './auth/jwt';

async function main() {
  const config = getConfig();
  const app = express();
  const httpServer = http.createServer(app);

  const schema = buildSchema();

  // Ensure Redis is reachable before accepting traffic.
  const redis = getRedisCache(config.redis);
  await redis.connect();
  console.log('[Redis] Connected');

  // Ensure required S3/MinIO buckets exist before accepting traffic
  const s3 = getS3Storage(config.s3);
  await s3.ensureBucketsExist();

  // Landing page: Apollo Sandbox in development, disabled in production
  const landingPagePlugin = config.apolloSandboxEnabled
    ? ApolloServerPluginLandingPageLocalDefault({ embed: true })
    : ApolloServerPluginLandingPageDisabled();

  const server = new ApolloServer({
    schema,
    plugins: [
      ApolloServerPluginDrainHttpServer({ httpServer }),
      landingPagePlugin,
    ],
    // Introspection only in development/sandbox mode
    introspection: config.apolloSandboxEnabled,
  });

  await server.start();

  // Health endpoint — returns 200 as soon as the process is alive
  app.get('/healthz', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  // Readiness endpoint — returns 200 when the server is ready to handle traffic
  app.get('/readyz', (_req, res) => {
    res.status(200).json({ status: 'ready' });
  });

  // GraphQL endpoint with CORS and Apollo middleware
  app.use(
    '/graphql',
    cors<cors.CorsRequest>({
      origin:
        config.corsAllowedOrigins.length > 0 ? config.corsAllowedOrigins : true,
      credentials: true,
    }),
    express.json(),
    expressMiddleware(server, {
      context: async ({ req }) => {
        const auth = await authenticateRequest(req.headers.authorization, config);

        return {
          requestId:
            (req.headers['x-request-id'] as string | undefined) ??
            crypto.randomUUID(),
          token: auth.token,
          user: auth.user,
        };
      },
    }),
  );

  await new Promise<void>((resolve) => {
    httpServer.listen({ port: config.port }, resolve);
  });

  const sandboxNote = config.apolloSandboxEnabled
    ? ` — Apollo Sandbox: http://localhost:${config.port}/graphql`
    : '';

  console.log(`🚀  API ready at http://localhost:${config.port}${sandboxNote}`);
}

main().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
