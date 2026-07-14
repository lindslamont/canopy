# Geo Content Platform

Cloud-native mobile application for sharing location-based multimedia content.

## Overview

The Geo Content Platform enables users to share location-based content through an interactive global map interface. Built with open-source technologies and designed to run on any cloud provider or on-premises infrastructure.

## Project Structure

This is a monorepo managed with npm workspaces:

```
geo-content-platform/
├── apps/
│   ├── api/           # Node.js GraphQL API backend
│   ├── mobile/        # React Native mobile application
│   └── admin/         # Vite + React admin console
├── packages/
│   └── graphql-schema/ # Shared GraphQL schema definitions
├── .env.example       # Environment variable template
├── package.json       # Root workspace configuration
└── docker-compose.yml # Local development environment
```

## Getting Started

### Prerequisites

- Node.js >= 18.0.0
- npm >= 9.0.0
- Docker and Docker Compose (for local development)

### Installation

1. Clone the repository
2. Copy environment variables:
   ```bash
   cp .env.example .env
   ```
3. Install dependencies:
   ```bash
   npm install
   ```

### Local Development

Start all services with Docker Compose:
```bash
docker compose up
```

This starts:
- GraphQL API on http://localhost:4000
- PostgreSQL + PostGIS on localhost:5432
- Redis on localhost:6379
- MinIO on http://localhost:9000 (console: http://localhost:9001)
- Keycloak on http://localhost:8080
- Mobile Metro bundler on http://localhost:8081
- Admin console on http://localhost:3001

### Development Commands

```bash
# Install dependencies for all workspaces
npm install

# Lint all code
npm run lint

# Format all code
npm run format

# Check code formatting
npm run format:check
```

## Technology Stack

- **Frontend**: React Native, OpenStreetMap/MapLibre, React Navigation
- **API**: Node.js, TypeScript, Apollo Server, GraphQL
- **Database**: PostgreSQL with PostGIS extension
- **Cache**: Redis
- **Storage**: MinIO (S3-compatible)
- **Identity**: Keycloak (OIDC/OAuth2)
- **Geocoding**: Nominatim (provider-neutral integration)

## Architecture

See `.kiro/specs/geo-content-platform/design.md` for detailed architecture documentation.

## Requirements

See `.kiro/specs/geo-content-platform/requirements.md` for complete requirements specification.

## Implementation Plan

See `.kiro/specs/geo-content-platform/tasks.md` for the implementation task list.

## License

[License information to be added]
