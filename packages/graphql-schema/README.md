# GraphQL Schema Package

Shared GraphQL schema definitions for the Geo Content Platform.

## Overview

This package contains the canonical GraphQL schema (SDL) that defines the API contract between:
- React Native mobile app
- Admin web console
- GraphQL API backend service

## Schema Structure

The schema includes:

### Core Types
- `UserProfile` - User profile information
- `Pin` - Full pin with all content and metadata
- `MapPin` - Lightweight pin for map rendering
- `PinCluster` - Clustered pins for efficient map rendering
- `PinContent` - Individual content items attached to pins
- `MediaAsset` - Uploaded media files with signed URLs
- `ContentCategory` - Content categories for organizing pins
- `LocationSearchResult` - Location search results from geocoding

### Input Types
- Geographic: `GeoPointInput`, `GeoBoundsInput`
- Queries: `PinsInBoundsInput`, `MyPinsInput`, `LocationSearchInput`
- Mutations: `CreatePinInput`, `UpdatePinInput`, `UpdateMyProfileInput`
- Media: `RequestMediaUploadInput`, `CompleteMediaUploadInput`
- Categories: `CreateCategoryInput`, `UpdateCategoryInput`

### Enums
- `ContentKind` - IMAGE, AUDIO, VIDEO, TEXT
- `MediaKind` - IMAGE, AUDIO, VIDEO
- `MediaStatus` - Upload and processing states
- `PinVisibility` - PUBLIC, PRIVATE
- `PinSort` - NEWEST, OLDEST, NEAREST
- `AuthRole` - USER, ADMIN

### Directives
- `@auth(requires: AuthRole = USER)` - Field-level authorization

## Usage

### In Backend (Node.js + Apollo Server)

```typescript
import { readFileSync } from 'fs';
import { join } from 'path';

const typeDefs = readFileSync(
  join(__dirname, '../../packages/graphql-schema/schema.graphql'),
  'utf-8'
);
```

### In Frontend (Code Generation)

Configure GraphQL Code Generator to use this schema:

```yaml
# codegen.yml
schema: ./packages/graphql-schema/schema.graphql
generates:
  src/generated/graphql.ts:
    plugins:
      - typescript
      - typescript-operations
      - typescript-react-apollo
```

## Contract Validation Rules

See the design document for complete validation rules. Key constraints:

- Coordinates: latitude [-90, 90], longitude [-180, 180]
- Limits: pinsInBounds [1, 500], myPins [1, 100], searchLocations [1, 20]
- Text: bio ≤500 chars, pin text content ≤1000 chars
- Media: images ≤10MB, audio ≤25MB, video ≤100MB
- Content: pins must have at least one content item

## Version

Current version: 0.1.0

The schema SDL is the versioned source of truth for the API contract.
