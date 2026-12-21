# Canopy Postman tests

Import [Canopy.postman_collection.json](./Canopy.postman_collection.json) into Postman and run the whole collection in order with Collection Runner. No environment file is required. With Newman installed, run this from the repository root.

```sh
newman run tests/Canopy.postman_collection.json
```

Use the local Docker Compose stack with migrations applied and the current API seed loaded. The map checks expect the five Johannesburg demo pins at their original coordinates. If the database needs those fixtures, run `docker compose exec api npm run db:seed --workspace apps/api` from the repository root.

The collection defaults to the development accounts in `infra/keycloak/realm-export.json`. Use only with a trusted development stack. Override the collection variables in a local Postman environment if your URLs or test credentials differ. Sign-in uses Keycloak's direct grant. The API may create a profile on first use. Tokens, profile IDs and pagination state last only for the run, so sending dependent requests individually will skip their setup.

## Coverage

- **Service health** checks API liveness, readiness, GraphQL execution, Keycloak discovery and signing keys, RustFS and Metro. PostgreSQL and Redis have no direct HTTP probes here. Use `docker compose ps` for their health checks.
- **Keycloak utilities** sign in the user and admin and check each session with UserInfo.
- **Authentication** verifies anonymous access is denied for each implemented field. A malformed authorization header currently returns HTTP 500 with `UNAUTHENTICATED` during Apollo context creation. Update the expected status if the API switches to 401.
- **Bootstrap** checks `me`, active categories, ordering and role-based filtering. The seed contains only active categories. To exercise the difference between roles, include an extra inactive category in the test database.
- **Map** checks `pinsInBounds` at different zoom levels and bounds, clustering, category and primary content filters, creator permissions, sorting, cursor pagination and invalid inputs.

The remaining GraphQL operations are stubs. Keep running the API integration tests for private visibility, cache isolation and other cases that require controlled database fixtures.
