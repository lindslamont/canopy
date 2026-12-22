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
- **Geocoding**: Photon, local fixtures or Nominatim

## Stories of Johannesburg

In development the API seeds 13 public sample stories from [seed-pins.md](seed-pins/seed-pins.md) under `@canopy_stories`. Search for Airdlin Road in Paulshof and tap a numbered marker at street zoom to choose a story. Restarting the API adds missing IDs and leaves existing records alone.

The blue gum and confluence use the supplied coordinates. Other locations are approximate landmarks or street references. These include the [Tana Road East trailhead](https://www.trailforks.com/trails/tana-road-east/), [Dr Xuma's house](https://artefacts.co.za/main/Buildings/bldgframes.php?bldgid=16847) and [Airdlin Road for the Beekeepers Hub](https://beekeepers.co.za/equipment). Confirm sites and access before publishing. Photo credits and streaming references link to their original pages. Suggested media briefs remain in the source document.

## Map appearance

MapLibre renders Canopy's botanical map using [OpenFreeMap](https://openfreemap.org/quick_start/) vector tiles and fonts. The app requests map tiles for the visible area directly from that service. Keep attribution enabled for OpenFreeMap, OpenMapTiles and OpenStreetMap contributors.

Edit `apps/mobile/src/screens/botanicalMapStyle.ts` to change the palette, roads and labels. Pin colours come from the content categories and are drawn separately.

### Pixel 10 Pro emulator on Windows

If street labels are missing, use the Vulkan renderer for the emulator build. This works around [MapLibre Native issue 3648](https://github.com/maplibre/maplibre-native/issues/3648). With the x86_64 Pixel running, Metro available and JDK 17 configured, run these PowerShell commands from the repository root.

```powershell
Push-Location apps/mobile/android
.\gradlew.bat :app:installDebug "-PreactNativeArchitectures=x86_64" "-Porg.maplibre.reactnative.nativeVariant=vulkan" --max-workers=2
Pop-Location
```

Open Canopy on the emulator. A normal Android rebuild uses the default OpenGL renderer again, so repeat the command after rebuilding native dependencies.

## Location search

Set `GEOCODING_ADAPTER=photon` in `.env` for street and address autocomplete. Recreate the API with `docker compose up -d --no-deps --force-recreate api` after changing providers. Use `fixture` for offline tests.

Photon receives search text after two characters and, when available, coordinates rounded to two decimal places. Results depend on [OpenStreetMap coverage](https://www.openstreetmap.org/copyright). The [Photon demo server](https://github.com/komoot/photon#demo-server) is for occasional testing. For regular use, set `PHOTON_BASE_URL` to your own Photon server root. Only use the Nominatim adapter with a server that allows autocomplete. The [public Nominatim service](https://operations.osmfoundation.org/policies/nominatim/) prohibits it.

## Architecture

See `.kiro/specs/geo-content-platform/design.md` for detailed architecture documentation.

## Requirements

See `.kiro/specs/geo-content-platform/requirements.md` for complete requirements specification.

## Implementation Plan

See `.kiro/specs/geo-content-platform/tasks.md` for the implementation task list.

## License

[License information to be added]
