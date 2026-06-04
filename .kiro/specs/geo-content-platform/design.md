# Design Document: Geo Content Platform

## Overview

The Geo Content Platform is a mobile-first, vendor-agnostic application for sharing geolocated multimedia content. It prioritizes open-source tooling, contract-first development, and a Docker Compose local environment for verification and testing.

This design extends the high-level architecture with the API contracts and domain boundaries needed before task planning and implementation. The GraphQL contract is the primary integration agreement between the React Native frontend, the admin console, and the backend services.

## Architecture

### High-Level Architecture

```mermaid
graph TB
    subgraph "Clients"
        Mobile[React Native Mobile App]
        Admin[Admin Console]
    end

    subgraph "Platform"
        API[GraphQL API Service]
        Auth[OIDC Identity Service]
        DB[PostgreSQL + PostGIS]
        Cache[Redis]
        Storage[MinIO]
        Geocoder[Geocoding Service<br/>Nominatim / Photon]
        CDN[Vendor-agnostic CDN / Cache]
    end

    subgraph "DevOps"
        Compose[Docker Compose / Docker]
        K8S[Kubernetes / Helm]
        CI[Open-source CI]
    end

    Mobile --> API
    Admin --> API
    API --> Auth
    API --> DB
    API --> Cache
    API --> Storage
    API --> Geocoder
    Storage --> CDN
    Auth --> OAuth[OAuth Providers<br/>Google / Facebook / Apple]
    CI --> Compose
    CI --> K8S
```

### Local development and testing architecture

```mermaid
graph LR
    subgraph "Local Dev Environment"
        Frontend[React Native / Local App]
        Backend[GraphQL API]
        Auth[Local OIDC Identity Service]
        Postgres[PostgreSQL + PostGIS]
        Redis[Redis Cache]
        MinIO[MinIO Storage]
        Geocoder[Optional Local Geocoder / Fixtures]
        Tests[Test Runner / Contract Tests]
    end

    Frontend --> Backend
    Backend --> Auth
    Backend --> Postgres
    Backend --> Redis
    Backend --> MinIO
    Backend --> Geocoder
    Tests --> Backend
    Tests --> Auth
    Tests --> Postgres
    Tests --> Redis
    Tests --> MinIO
```

## Design principles

- Open-source and vendor neutral: use components that can run on any cloud or on-premises.
- Contract-first: define APIs and schema contracts before implementation.
- Test-first: write failing tests before implementing behavior.
- Containerized local development: run all services via `docker compose` for consistent validation.
- Minimal platform assumptions: avoid proprietary APIs, managed vendor lock-in, and licensed mapping services.
- Frontend-owned interaction state: map viewport, filters, upload progress, optimistic UI, and offline retry queues live in the client, while authoritative content, authorization, and media storage state live in the backend.

## Key platform capabilities

- Mobile-first interactive map using OpenStreetMap/MapLibre.
- Geospatial pins with associated multimedia content.
- Category-driven discovery and filtering.
- Social login support via OAuth integrated through open-source identity services.
- GraphQL backend for query-driven UI and contract validation.
- Location search through a provider-neutral geocoding boundary.
- Local Docker Compose test environment for entire stack verification.

## Recommended technology stack

- Frontend: React Native, OpenStreetMap/MapLibre, React Navigation, media capture libraries.
- API: Node.js + TypeScript, Apollo Server, GraphQL schema-first design.
- Database: PostgreSQL with PostGIS.
- Storage: MinIO for S3-compatible object storage.
- Cache/session: Redis.
- Identity: OIDC-compatible provider such as Keycloak, Ory, or another self-hostable service. Managed identity providers can be used only behind the same OIDC/JWT boundary.
- Geocoding: provider-neutral boundary backed by Nominatim, Photon, Pelias, or deterministic local fixtures for tests.
- Containerization: Docker, Docker Compose, Kubernetes, Helm.
- CI/CD: open-source pipeline tooling with self-hosted runners.

## Contract-first and test-first approach

1. Define GraphQL schema and API contracts before writing service implementations.
2. Create automated tests for each contract, including success, failure, and edge cases.
3. Generate frontend mocks from the GraphQL contract to validate UI flows early.
4. Implement backend and frontend features only after failing tests are in place.
5. Run contract and integration tests against the local Docker Compose environment.

## Component boundaries

| Component | Owns | Does not own |
| --- | --- | --- |
| React Native mobile app | OIDC client session, map viewport state, filters, camera/media capture, upload progress UI, optimistic updates, cached GraphQL reads | Authorization decisions, final media object keys, content visibility enforcement |
| Admin console | Category management screens, user/content review tooling, operational dashboards | Direct database writes outside approved admin API contracts |
| GraphQL API service | Schema contract, JWT validation, authorization, PostGIS queries, upload session creation, signed URL generation, mutation validation | Raw binary upload streaming, long-term auth session storage |
| OIDC identity provider | Sign-up, sign-in, token refresh, social provider integration, password reset | Platform domain data beyond identity claims |
| PostgreSQL + PostGIS | Pins, profiles, categories, media metadata, geospatial indexes, relational constraints | Raw media bytes |
| MinIO / S3-compatible storage | Original media objects, derived thumbnails/transcodes, object lifecycle policies | Pin/category relational data |
| Geocoding service | Location search results and optional reverse geocoding | Platform pin storage or authorization |
| Redis | Short-lived cache, rate limits, upload session cache, optional map tile/query caching | Durable source of truth |

## Frontend/API integration contract

### Transport

- GraphQL endpoint: `POST /graphql`
- Health endpoint: `GET /healthz`
- Readiness endpoint: `GET /readyz`
- Local GraphQL playground or Apollo Sandbox may be enabled only in development.
- The mobile app sends OIDC access tokens with `Authorization: Bearer <access_token>`.
- Clients should send `x-request-id` when available so logs, errors, and mobile bug reports can be correlated.
- JSON request and response bodies use `camelCase`.
- IDs are opaque strings in the API contract, backed by UUIDs in storage.
- Timestamps are ISO-8601 UTC strings.
- Coordinates use WGS84 latitude/longitude. API field names use `latitude` and `longitude`, never `lat`/`lng`, to avoid ambiguity in persisted contracts.

### Authentication flow

1. The mobile app authenticates with the configured OIDC provider using email/password or social providers.
2. The identity provider returns an access token and refresh token to the frontend.
3. The frontend stores session material using the platform-secure storage recommended for React Native.
4. Each GraphQL request includes the current access token.
5. The API validates the JWT signature, issuer, audience, and expiry against the configured provider JWKS endpoint.
6. The API maps the JWT `sub` claim to the platform user profile.
7. If a profile does not exist, the API creates one lazily on the first authenticated `me` query or mutation.

### Authorization rules

- `me`, profile updates, upload creation, and pin mutations require an authenticated user.
- Pin creation, update, and deletion are limited to the creator unless the JWT includes an admin role claim.
- Category read access is public to authenticated app users.
- Category write access requires an admin role claim.
- Public pins are visible to all authenticated users.
- Private pins are visible only to their creator and admins.
- Soft-deleted pins and media are hidden from normal queries and remain available to admins for audit workflows.

## Frontend operation map

The frontend should be built against named GraphQL documents rather than ad hoc query strings in components. These operation names become part of the contract tested in CI.

| Frontend area | GraphQL operations | Purpose |
| --- | --- | --- |
| App bootstrap and auth gate | `ViewerBootstrap` | Load the current profile and category list after sign-in, then navigate to map screen |
| Map exploration | `SearchLocations`, `MapPins`, `PinDetail` | Search places, render markers/clusters, and open marker details |
| Category filtering | `ViewerBootstrap`, `MapPins` | Reuse category metadata for filters and pass selected category IDs, content kinds, and ownership flag into map queries |
| Content creation | `RequestUpload`, direct object storage `PUT`, `CompleteUpload`, `CreatePin` | Upload media and create a geolocated pin |
| Text-only pin creation | `CreatePin` | Create a pin without object storage when all contents are text |
| My content | `MyPins`, `PinDetail`, `UpdatePin`, `DeletePin` | Let users review, edit pin metadata/content, and remove their pins |
| Profile settings | `ViewerBootstrap`, `UpdateMyProfile` | Show and update display profile metadata |
| Admin category management | `AdminCategoryList`, `CreateCategory`, `UpdateCategory` | Manage dynamic category metadata through admin-only operations |

Initial frontend implementation should include operation fixtures for each row in this table so screens can be mocked before the backend resolvers are complete.

**App flow after authentication:**
1. User completes OIDC sign-in flow
2. App runs `ViewerBootstrap` query to load profile and categories
3. App immediately navigates to the map screen (default landing screen)
4. Map screen requests GPS location and loads nearby pins (see "Initial map load with user location" diagram)
5. Profile and settings are accessible via navigation menu, not the default landing screen

## Use case sequence diagrams

The sequence diagrams below show how the mobile map, GraphQL API, PostgreSQL/PostGIS, Redis, and S3-compatible object storage work together for the primary content use cases. The app is mobile first, so the flows keep payloads small, avoid routing raw media bytes through GraphQL, prefer short-lived cache entries, and let the frontend update local UI state optimistically while the backend remains the source of truth.

### Initial map load with user location

When the app first launches or the user opens the map screen, the app should request the user's current GPS location and center the map on that location before loading nearby pins. This provides an immediate, personalized experience.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Map as React Native Map
    participant GPS as Device GPS
    participant GQL as GraphQL API
    participant Redis as Redis
    participant DB as PostgreSQL + PostGIS

    User->>Map: Open map screen
    Map->>GPS: Request location permission if not granted
    alt Permission granted
        GPS-->>Map: Permission granted
        Map->>GPS: Get current location
        GPS-->>Map: User coordinates (latitude, longitude)
        Map->>Map: Center map on user location with default zoom
        Map->>Map: Quantize viewport bounds around user location
        Map->>GQL: MapPins(bounds, zoom, filters, limit, cursor)
        GQL->>Redis: Read viewport cache by quantized key
        alt Cache hit
            Redis-->>GQL: Cached MapPin/cluster projection
        else Cache miss
            GQL->>DB: PostGIS bounds query for nearby pins
            DB-->>GQL: Pin ids, coordinates, category, creator, primary media
            GQL->>Redis: Store compact projection with short TTL
        end
        GQL-->>Map: MapPin/cluster payload
        Map->>Map: Render markers/clusters on map centered at user location
    else Permission denied
        GPS-->>Map: Permission denied
        Map->>Map: Center map on default location (e.g., world view or last known position)
        Map->>Map: Show optional banner: "Enable location for personalized content"
        Map->>GQL: MapPins(default bounds, zoom, filters, limit, cursor)
        GQL-->>Map: MapPin/cluster payload for default view
    end
```

Mobile efficiency requirements:

- Request location permission using platform-native dialogs with clear explanation.
- Cache the last known user location to provide instant map centering on subsequent app opens.
- Use a default zoom level that shows a reasonable radius around the user (e.g., zoom level 13-15).
- If permission is denied, gracefully fall back to a default view (world map or previously viewed location).
- Store the user's last viewport state so returning users see their last explored area if location is unavailable.

### View/retrieve content for area on map

The map uses a lightweight viewport query first, then loads full content only when the user taps a marker. Redis is an acceleration layer for repeated quantized viewport reads; PostgreSQL/PostGIS remains authoritative.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Map as React Native Map
    participant GQL as GraphQL API
    participant Redis as Redis
    participant DB as PostgreSQL + PostGIS
    participant Store as Object Store

    User->>Map: Pan or zoom map
    Map->>Map: Wait for viewport idle and debounce ~250ms
    Map->>Map: Quantize bounds, zoom, filters, and cursor
    Map->>GQL: MapPins(bounds, zoom, filters, limit, cursor)
    GQL->>Redis: Read viewport cache by quantized key
    alt Cache hit
        Redis-->>GQL: Cached MapPin/cluster projection
    else Cache miss
        GQL->>DB: PostGIS bounds query with visibility filters
        DB-->>GQL: Pin ids, coordinates, category, creator, primary media
        GQL->>Store: Sign thumbnail URLs only when needed
        GQL->>Redis: Store compact projection with short TTL
    end
    GQL-->>Map: MapPin/cluster payload
    Map->>Map: Render markers/clusters from normalized cache
    User->>Map: Tap marker
    Map->>GQL: PinDetail(id)
    GQL->>Redis: Read pin detail cache
    alt Detail cache hit
        Redis-->>GQL: Cached authorized detail projection
    else Detail cache miss
        GQL->>DB: Load pin, contents, creator, category, media metadata
        GQL->>Store: Sign original/thumbnail URLs for visible media
        GQL->>Redis: Store detail projection with short TTL
    end
    GQL-->>Map: Full Pin detail with signed media URLs
    Map->>Store: Fetch media bytes via signed URLs as needed
```

Mobile efficiency requirements:

- Debounce panning and query only after the map settles.
- Quantize viewport cache keys so tiny pan movements do not create unique backend work.
- Return `MapPin` and `PinCluster` from map reads, not full `Pin` content.
- Sign full media URLs only for detail views; map markers should use thumbnails or no media URL.
- Use cursor pagination and clustering for dense areas to protect mobile memory and render performance.

### Search for location and recenter map

Users can search for places by name or address and have the map automatically center on the search result. The geocoding service provides location suggestions as the user types, and the selected location becomes the new map center.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Map as React Native Map
    participant GQL as GraphQL API
    participant Geocoder as Geocoding Service
    participant Redis as Redis
    participant DB as PostgreSQL + PostGIS

    User->>Map: Tap search bar and enter location query
    Map->>Map: Debounce input (e.g., 300ms)
    Map->>GQL: SearchLocations(query, proximity, limit)
    GQL->>Geocoder: Forward search query with optional user proximity
    Geocoder-->>GQL: Location results with coordinates and bounds
    GQL-->>Map: LocationSearchResult array
    Map->>Map: Display search results dropdown
    User->>Map: Select a location from results
    Map->>Map: Animate map to center on selected coordinate
    alt Result includes bounds
        Map->>Map: Fit map viewport to result bounds
    else Result has coordinate only
        Map->>Map: Center on coordinate with appropriate zoom level
    end
    Map->>Map: Add temporary highlight/marker at searched location
    Map->>Map: Quantize new viewport bounds
    Map->>GQL: MapPins(new bounds, zoom, filters, limit, cursor)
    GQL->>Redis: Read viewport cache by quantized key
    alt Cache hit
        Redis-->>GQL: Cached MapPin/cluster projection
    else Cache miss
        GQL->>DB: PostGIS bounds query for pins in new area
        DB-->>GQL: Pin ids, coordinates, category, creator, primary media
        GQL->>Redis: Store compact projection with short TTL
    end
    GQL-->>Map: MapPin/cluster payload
    Map->>Map: Render markers/clusters in new viewport
    Map->>Map: Remove highlight marker after brief delay (optional)
```

Mobile efficiency requirements:

- Debounce search input to avoid excessive API calls while typing.
- Pass user's current location as `proximity` parameter to prioritize nearby results.
- Limit search results to a reasonable number (5-10) for mobile UI.
- Cache recent search queries and results locally for instant display.
- Provide search history with one-tap recall of previous searches.
- Clear search input with a visible X button.
- Animate map transitions smoothly to avoid jarring jumps.
- Support "Search this area" button to rerun search within current viewport.

### Filter pins by content type or ownership

Users can open a filter panel while viewing the map to narrow pins by category, content type (images, video, audio, text), or to show only their own pins. All active filters are applied together and persist during navigation.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Map as React Native Map
    participant GQL as GraphQL API
    participant Redis as Redis
    participant DB as PostgreSQL + PostGIS

    User->>Map: Tap filter icon on map screen
    Map->>Map: Open filter panel with current filter state
    Note over Map: Filter panel shows:<br/>• Category multi-select (from ViewerBootstrap)<br/>• Content type multi-select (IMAGE, AUDIO, VIDEO, TEXT)<br/>• "My Pins only" toggle

    alt User selects/deselects categories
        User->>Map: Toggle one or more category chips
        Map->>Map: Update local filter state (no query yet)
    end

    alt User selects/deselects content types
        User->>Map: Toggle IMAGE / AUDIO / VIDEO / TEXT chips
        Map->>Map: Update local filter state (no query yet)
    end

    alt User enables My Pins toggle
        User->>Map: Enable "My Pins only" toggle
        Map->>Map: Set creatorId filter to current user ID
    end

    User->>Map: Tap Apply / close filter panel
    Map->>Map: Persist filter state locally
    Map->>Map: Quantize current viewport bounds with updated filters
    Map->>GQL: MapPins(bounds, zoom, categoryIds, contentKinds, creatorId, limit, cursor)
    GQL->>Redis: Read viewport cache by quantized key (includes filter params)
    alt Cache hit
        Redis-->>GQL: Cached filtered MapPin/cluster projection
    else Cache miss
        GQL->>DB: PostGIS bounds query with category, content kind, and creator filters
        DB-->>GQL: Filtered pin ids, coordinates, category, creator, primary media
        GQL->>Redis: Store compact filtered projection with short TTL
    end
    GQL-->>Map: Filtered MapPin/cluster payload
    Map->>Map: Re-render markers/clusters with active filter indicators visible

    opt User taps "Reset filters"
        User->>Map: Tap reset all filters
        Map->>Map: Clear all filter state
        Map->>GQL: MapPins(bounds, zoom, no filters)
        GQL-->>Map: Unfiltered MapPin/cluster payload
        Map->>Map: Re-render all markers
    end
```

Mobile efficiency requirements:

- Hold filter state locally and apply it in a single `MapPins` query on panel close — avoid firing a query on every individual chip toggle.
- Include all active filter parameters in the Redis cache key so filtered and unfiltered viewports cache independently.
- Show a persistent badge or highlight on the filter icon when any filter is active so users know filters are applied.
- Preserve all filter state when the user pans, zooms, or searches so the view stays consistent.
- "My Pins" toggle uses the authenticated user's ID from the session — no extra API call needed.
- Reset all filters clears every active filter and reloads the unfiltered viewport in one operation.

### Pin/add content to map

Media uploads use a direct-to-object-storage handshake so mobile clients get progress events and the GraphQL service is not forced to stream large files. Text-only pins skip the upload handshake and go directly to `CreatePin`.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Map as React Native Map
    participant GQL as GraphQL API
    participant Redis as Redis
    participant DB as PostgreSQL + PostGIS
    participant Store as Object Store

    User->>Map: Tap plus, choose location, add text/media
    Map->>Map: Validate size/type and stage optimistic draft
    opt Media content exists
        Map->>GQL: RequestUpload(kind, contentType, byteSize, checksum)
        GQL->>Redis: Check upload rate limit and idempotency key
        GQL->>DB: Insert media_asset and upload_session
        GQL->>Store: Create short-lived signed PUT URL
        GQL-->>Map: uploadUrl, required headers, mediaAssetId
        Map->>Store: PUT media bytes directly with progress
        Store-->>Map: Upload accepted
        Map->>GQL: CompleteUpload(mediaAssetId, checksum)
        GQL->>Store: Verify object exists and metadata matches
        GQL->>DB: Mark media_asset as UPLOADED/READY
        GQL->>Redis: Expire upload session cache
        GQL-->>Map: MediaAsset with fresh signed URLs
    end
    Map->>GQL: CreatePin(coordinate, categoryId, contents)
    GQL->>Redis: Check mutation rate limit
    GQL->>DB: Validate category, media ownership, and insert pin/content
    GQL->>Redis: Invalidate affected viewport/detail cache keys
    GQL-->>Map: Created Pin
    Map->>Map: Replace optimistic draft with server pin
    Map->>GQL: MapPins(current quantized viewport)
    GQL->>DB: Read visible pins if cache is cold
    GQL-->>Map: Small MapPin/cluster payload
```

Mobile efficiency requirements:

- Upload media directly to object storage and keep GraphQL requests metadata-only.
- Use an idempotency key for retrying `RequestUpload`, `CompleteUpload`, and `CreatePin` after mobile network drops.
- Keep the optimistic draft local until the server returns an authoritative `Pin`.
- Refetch only the current quantized viewport after creation instead of refreshing the whole map.

### Update/edit content

Metadata edits should be small `UpdatePin` mutations. If a user replaces or adds media, the frontend completes the upload handshake first and then sends the mutation that attaches the completed media asset.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Map as React Native Map
    participant GQL as GraphQL API
    participant Redis as Redis
    participant DB as PostgreSQL + PostGIS
    participant Store as Object Store
    participant Worker as Cleanup Worker

    User->>Map: Edit title, category, visibility, text, or media
    Map->>Map: Apply local optimistic edit and keep rollback state
    opt New or replacement media
        Map->>GQL: RequestUpload(media metadata)
        GQL->>Redis: Check upload rate limit
        GQL->>DB: Insert replacement media_asset/upload_session
        GQL->>Store: Create signed PUT URL
        GQL-->>Map: uploadUrl and mediaAssetId
        Map->>Store: PUT replacement bytes directly
        Map->>GQL: CompleteUpload(mediaAssetId)
        GQL->>Store: Verify uploaded object
        GQL->>DB: Mark replacement media ready for attachment
    end
    Map->>GQL: UpdatePin(id, changed fields/content refs)
    GQL->>DB: Authorize owner/admin and load current pin
    GQL->>DB: Update pin/content rows in one transaction
    opt Replaced media is no longer referenced
        GQL->>DB: Mark old media_asset deleted or cleanup-pending
    end
    GQL->>Redis: Invalidate detail, owner list, and affected viewport keys
    GQL-->>Map: Updated Pin
    Map->>Map: Commit normalized cache update
    opt Category, visibility, coordinate, or thumbnail changed
        Map->>GQL: MapPins(current quantized viewport)
        GQL-->>Map: Refreshed markers/clusters
    end
    opt Cleanup work is due
        Worker->>DB: Scan cleanup-pending media after retention window
        Worker->>Store: Delete old original/thumbnail objects
        Worker->>DB: Mark media_asset as DELETED
    end
```

Mobile efficiency requirements:

- Send only changed fields from the edit sheet.
- Keep media replacement separate from pin metadata so upload retries do not duplicate pin updates.
- Refetch map markers only when map-visible fields change.
- Queue object cleanup outside the user-facing request so edits complete quickly on mobile connections.

### Delete content

Deletes are soft deletes in PostgreSQL so the marker disappears immediately while audit and cleanup workflows remain possible. Object removal should be asynchronous to keep the mobile request fast.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Map as React Native Map
    participant GQL as GraphQL API
    participant Redis as Redis
    participant DB as PostgreSQL + PostGIS
    participant Store as Object Store
    participant Worker as Cleanup Worker

    User->>Map: Delete pin from detail or my-content screen
    Map->>Map: Optimistically remove marker/detail from local cache
    Map->>GQL: DeletePin(id)
    GQL->>DB: Authorize owner/admin and lock pin row
    GQL->>DB: Set pin.deleted_at and hide child content
    GQL->>DB: Mark unreferenced media cleanup-pending
    GQL->>Redis: Invalidate detail, owner list, and affected viewport keys
    GQL-->>Map: deletedPinId
    Map->>Map: Finalize cache eviction
    opt Cleanup work is due
        Worker->>DB: Scan cleanup-pending media after retention window
        Worker->>Store: Delete original and derived media objects
        Worker->>DB: Mark media_asset as DELETED
    end
```

Mobile efficiency requirements:

- The delete mutation returns only `deletedPinId`.
- The frontend removes stale markers immediately and does not wait for object cleanup.
- The backend invalidates only affected cache keys instead of flushing all map cache data.
- A failed delete should restore the local marker from the normalized cache and show retry UI.

### View profile

When a user taps a creator's name or avatar — on a pin detail, a content card, or anywhere a user identity appears — the app shows that user's public profile along with a scrollable list of their public pins. Viewing your own profile also shows private pins and provides access to edit settings.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant App as React Native App
    participant GQL as GraphQL API
    participant Redis as Redis
    participant DB as PostgreSQL + PostGIS
    participant Store as Object Store

    User->>App: Tap creator avatar or username
    App->>App: Determine if profile is own user or another user
    App->>GQL: ViewerProfile(userId) or me (if own profile)
    GQL->>Redis: Read profile cache by userId
    alt Cache hit
        Redis-->>GQL: Cached profile projection
    else Cache miss
        GQL->>DB: Load user_profile by id
        GQL->>Store: Sign avatar URL if present
        GQL->>Redis: Store profile projection with short TTL
    end
    GQL-->>App: UserProfile (id, username, displayName, avatarUrl, createdAt)
    App->>GQL: MyPins(creatorId) or public pins for other user
    GQL->>Redis: Read pin list cache by userId
    alt Cache hit
        Redis-->>GQL: Cached pin list projection
    else Cache miss
        GQL->>DB: Load pins by creator, filtered by visibility rules
        DB-->>GQL: Pin list with coordinates, category, primary content kind
        GQL->>Redis: Store pin list with short TTL
    end
    GQL-->>App: PinConnection (paginated pin list)
    App->>App: Render profile screen with avatar, username, and pin grid/list

    alt User is viewing own profile
        App->>App: Show edit profile button and include private pins
        opt User taps edit profile
            User->>App: Tap edit profile
            App->>App: Navigate to profile settings screen
        end
    else User is viewing another user's profile
        App->>App: Show public pins only, no edit controls
    end

    opt User taps a pin in the profile list
        User->>App: Tap pin thumbnail
        App->>GQL: PinDetail(id)
        GQL-->>App: Full Pin detail with signed media URLs
        App->>App: Navigate to pin detail screen
    end
```

Mobile efficiency requirements:

- Reuse the `UserProfile` data already loaded in `ViewerBootstrap` for the current user's own profile to avoid a redundant query.
- Load the pin list separately from the profile so the profile header renders immediately while pins paginate in.
- Show thumbnail grid rather than full content on the profile screen to keep payload small.
- Paginate the pin list using cursor pagination — default limit of 20 per page.
- Cache the profile and pin list independently so a pin update does not invalidate the whole profile.
- Distinguish own-profile view from other-user view entirely on the frontend using the session user ID — no separate API variant needed.

### View author from pin detail and filter map by author

When a user is viewing a pin's detail screen, they can tap the creator's name or avatar to open that creator's profile — showing their bio and public pins. From the profile screen, a "Show on map" button recenters the map and applies a creator filter so the user can spatially explore all content from that creator.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant App as React Native App
    participant Map as React Native Map
    participant GQL as GraphQL API
    participant Redis as Redis
    participant DB as PostgreSQL + PostGIS

    User->>App: View pin detail screen
    App->>App: Display creator name, avatar, and bio snippet in detail header
    User->>App: Tap creator name or avatar
    App->>GQL: ViewerProfile(userId)
    GQL->>Redis: Read profile cache by userId
    alt Cache hit
        Redis-->>GQL: Cached profile projection
    else Cache miss
        GQL->>DB: Load user_profile by id
        GQL->>Redis: Store profile projection with short TTL
    end
    GQL-->>App: UserProfile (username, displayName, bio, avatarUrl, createdAt)
    App->>GQL: pinsInBounds or myPins(creatorId) for profile pin list
    GQL->>DB: Load public pins by creator_user_id
    GQL-->>App: PinConnection (paginated)
    App->>App: Render profile screen with bio, avatar, and pin grid
    App->>App: Show "Show on map" button in profile header

    User->>App: Tap "Show on map"
    App->>Map: Navigate to map screen
    App->>Map: Set creatorId filter to profile user's ID
    App->>Map: Retain current viewport or recenter on creator's most recent pin
    Map->>Map: Quantize viewport bounds with creatorId filter applied
    Map->>GQL: MapPins(bounds, zoom, creatorId, limit, cursor)
    GQL->>Redis: Read viewport cache by quantized key (includes creatorId)
    alt Cache hit
        Redis-->>GQL: Cached filtered MapPin projection
    else Cache miss
        GQL->>DB: PostGIS bounds query filtered by creator_user_id
        DB-->>GQL: Creator's pins with coordinates, category, primary media
        GQL->>Redis: Store filtered projection with short TTL
    end
    GQL-->>Map: Filtered MapPin/cluster payload
    Map->>Map: Render only this creator's pins with active filter badge showing creator's username
```

Mobile efficiency requirements:

- Display a short bio snippet (first ~100 characters) directly in the pin detail header so users get context before tapping through to the full profile.
- The profile screen loads avatar and bio first, then paginates the pin list below — same progressive pattern as the standard profile view.
- "Show on map" passes the creator's user ID as the `creatorId` filter; no new GraphQL operation is needed beyond `MapPins`.
- The active filter badge on the map should show the creator's username (e.g. "Pins by @jane") so it is clear a creator filter is applied.
- Clearing filters via the filter panel or reset button removes the creator filter and restores the full unfiltered map view.
- If the creator has no public pins in the current viewport, show an empty state with a prompt to zoom out.

 It is intentionally explicit about map reads, pin detail reads, media upload handshakes, and category management because those are the main frontend/backend hand-off points.

```graphql
scalar DateTime
scalar URL

directive @auth(requires: AuthRole = USER) on FIELD_DEFINITION

enum AuthRole {
  USER
  ADMIN
}

enum ContentKind {
  IMAGE
  AUDIO
  VIDEO
  TEXT
}

enum MediaKind {
  IMAGE
  AUDIO
  VIDEO
}

enum MediaStatus {
  UPLOAD_REQUESTED
  UPLOADED
  PROCESSING
  READY
  FAILED
  DELETED
}

enum PinVisibility {
  PUBLIC
  PRIVATE
}

enum PinSort {
  NEWEST
  OLDEST
  NEAREST
}

type PageInfo {
  hasNextPage: Boolean!
  endCursor: String
}

type PinEdge {
  cursor: String!
  node: Pin!
}

type PinConnection {
  edges: [PinEdge!]!
  pageInfo: PageInfo!
}

type GeoPoint {
  latitude: Float!
  longitude: Float!
}

type GeoBounds {
  north: Float!
  east: Float!
  south: Float!
  west: Float!
}

input GeoPointInput {
  latitude: Float!
  longitude: Float!
}

input GeoBoundsInput {
  north: Float!
  east: Float!
  south: Float!
  west: Float!
}

type UserProfile {
  id: ID!
  username: String!
  displayName: String
  bio: String
  avatarUrl: URL
  createdAt: DateTime!
}

input UpdateMyProfileInput {
  username: String
  displayName: String
  bio: String
  avatarMediaId: ID
}

type LocationSearchResult {
  id: ID!
  label: String!
  coordinate: GeoPoint!
  bounds: GeoBounds
  source: String!
}

input LocationSearchInput {
  query: String!
  proximity: GeoPointInput
  limit: Int = 10
}

type ContentCategory {
  id: ID!
  slug: String!
  name: String!
  description: String
  color: String!
  icon: String
  isActive: Boolean!
  sortOrder: Int!
  createdAt: DateTime!
  updatedAt: DateTime!
}

input CreateCategoryInput {
  slug: String!
  name: String!
  description: String
  color: String!
  icon: String
  sortOrder: Int
}

input UpdateCategoryInput {
  id: ID!
  name: String
  description: String
  color: String
  icon: String
  isActive: Boolean
  sortOrder: Int
}

type MediaAsset {
  id: ID!
  owner: UserProfile!
  kind: MediaKind!
  status: MediaStatus!
  contentType: String!
  byteSize: Int!
  width: Int
  height: Int
  durationMs: Int
  originalUrl(expiresInSeconds: Int = 900): URL
  thumbnailUrl(expiresInSeconds: Int = 900): URL
  createdAt: DateTime!
  updatedAt: DateTime!
}

type PinContent {
  id: ID!
  kind: ContentKind!
  text: String
  media: MediaAsset
  caption: String
  sortOrder: Int!
  createdAt: DateTime!
}

type Pin {
  id: ID!
  coordinate: GeoPoint!
  title: String
  category: ContentCategory!
  creator: UserProfile!
  visibility: PinVisibility!
  contents: [PinContent!]!
  createdAt: DateTime!
  updatedAt: DateTime!
}

type MapPin {
  id: ID!
  coordinate: GeoPoint!
  category: ContentCategory!
  creator: UserProfile!
  primaryContentKind: ContentKind!
  thumbnailUrl: URL
  createdAt: DateTime!
}

type PinCluster {
  id: ID!
  coordinate: GeoPoint!
  count: Int!
  categoryIds: [ID!]!
}

type PinsInBoundsResult {
  pins: [MapPin!]!
  clusters: [PinCluster!]!
  pageInfo: PageInfo!
}

input PinsInBoundsInput {
  bounds: GeoBoundsInput!
  zoom: Int!
  categoryIds: [ID!]
  contentKinds: [ContentKind!]
  creatorId: ID
  after: String
  limit: Int = 250
  sort: PinSort = NEWEST
  includeClusters: Boolean = true
}

input MyPinsInput {
  categoryIds: [ID!]
  visibility: PinVisibility
  after: String
  limit: Int = 50
}

input RequestMediaUploadInput {
  kind: MediaKind!
  fileName: String!
  contentType: String!
  byteSize: Int!
  checksumSha256: String
}

type RequestedUpload {
  mediaAsset: MediaAsset!
  uploadUrl: URL!
  uploadHeaders: [UploadHeader!]!
  expiresAt: DateTime!
  maxByteSize: Int!
}

type UploadHeader {
  name: String!
  value: String!
}

input CompleteMediaUploadInput {
  mediaAssetId: ID!
  checksumSha256: String
}

input CreatePinContentInput {
  kind: ContentKind!
  text: String
  mediaAssetId: ID
  caption: String
  sortOrder: Int = 0
}

input CreatePinInput {
  coordinate: GeoPointInput!
  categoryId: ID!
  title: String
  visibility: PinVisibility = PUBLIC
  contents: [CreatePinContentInput!]!
}

input UpdatePinContentInput {
  id: ID
  kind: ContentKind!
  text: String
  mediaAssetId: ID
  caption: String
  sortOrder: Int = 0
}

input UpdatePinInput {
  id: ID!
  coordinate: GeoPointInput
  title: String
  categoryId: ID
  visibility: PinVisibility
  contents: [UpdatePinContentInput!]
}

type DeletePinPayload {
  deletedPinId: ID!
}

type Query {
  me: UserProfile @auth
  searchLocations(input: LocationSearchInput!): [LocationSearchResult!]! @auth
  categories(includeInactive: Boolean = false): [ContentCategory!]! @auth
  pinsInBounds(input: PinsInBoundsInput!): PinsInBoundsResult! @auth
  pin(id: ID!): Pin @auth
  myPins(input: MyPinsInput): PinConnection! @auth
  mediaAsset(id: ID!): MediaAsset @auth
}

type Mutation {
  updateMyProfile(input: UpdateMyProfileInput!): UserProfile! @auth
  requestMediaUpload(input: RequestMediaUploadInput!): RequestedUpload! @auth
  completeMediaUpload(input: CompleteMediaUploadInput!): MediaAsset! @auth
  createPin(input: CreatePinInput!): Pin! @auth
  updatePin(input: UpdatePinInput!): Pin! @auth
  deletePin(id: ID!): DeletePinPayload! @auth
  createCategory(input: CreateCategoryInput!): ContentCategory! @auth(requires: ADMIN)
  updateCategory(input: UpdateCategoryInput!): ContentCategory! @auth(requires: ADMIN)
}
```

### Contract validation rules

- `GeoPointInput.latitude` must be between `-90` and `90`.
- `GeoPointInput.longitude` must be between `-180` and `180`.
- `GeoBoundsInput` must describe a valid viewport. Antimeridian-spanning bounds are allowed only when explicitly supported by the PostGIS query implementation.
- `PinsInBoundsInput.limit` must be between `1` and `500`.
- `PinsInBoundsInput.zoom` must be between `0` and `22`.
- `PinsInBoundsInput.creatorId`, when provided, must match the authenticated user's ID unless the JWT includes an admin role claim.
- `MyPinsInput.limit` must be between `1` and `100`.
- `LocationSearchInput.query` must be trimmed and contain at least `2` characters.
- `LocationSearchInput.limit` must be between `1` and `20`.
- `UpdateMyProfileInput.bio`, when provided, must be `500` characters or fewer after trimming.
- `UpdateMyProfileInput.username`, when provided, must be trimmed and match the allowed handle format.
- Category IDs in filters must exist and be active unless the user is an admin.
- `CreatePinInput.contents` must contain at least one item.
- When provided, `UpdatePinInput.contents` replaces the pin's ordered content collection and must contain at least one item.
- `UpdatePinContentInput.id` can reference only existing content on the pin being updated; omitted existing content is detached from the visible pin and becomes eligible for media cleanup if unreferenced.
- Text content must be `1000` characters or fewer.
- Image uploads accept `image/jpeg`, `image/png`, and `image/webp` up to `10MB`.
- Audio uploads accept `audio/mpeg`, `audio/aac`, and `audio/ogg` up to `25MB`.
- Video uploads accept `video/mp4` and `video/webm` up to `100MB`.
- A media asset can be attached to a pin only by the user who uploaded it.
- A media asset must be `UPLOADED` or `READY` before it can be attached to a pin.
- `mediaAsset(id)` returns assets owned by the current user, assets attached to visible pins, or any asset for admins.

## Frontend operation examples

### Bootstrap the signed-in app

The mobile app should run this after the OIDC session is available. The API may lazily create `me` from the JWT subject during this request.

Once this query completes successfully, the app should immediately navigate to the map screen as the default landing experience. The map screen will then request GPS location and load nearby pins.

```graphql
query ViewerBootstrap {
  me {
    id
    username
    displayName
    bio
    avatarUrl
    createdAt
  }
  categories {
    id
    slug
    name
    description
    color
    icon
    sortOrder
  }
}
```

**Post-bootstrap navigation:**
- Success → Navigate to map screen (default landing)
- Profile and settings accessible via hamburger menu or bottom navigation
- The map is the primary interface, not the profile screen

### Search for a location

The API should proxy the configured geocoder so the mobile app is not coupled to a specific search provider. Local development can use seeded fixtures or an open-source geocoder container.

```graphql
query SearchLocations($input: LocationSearchInput!) {
  searchLocations(input: $input) {
    id
    label
    coordinate {
      latitude
      longitude
    }
    bounds {
      north
      east
      south
      west
    }
    source
  }
}
```

Expected variables:

```json
{
  "input": {
    "query": "Cape Town",
    "proximity": {
      "latitude": -33.9249,
      "longitude": 18.4241
    },
    "limit": 10
  }
}
```

### Load map content for the current viewport

```graphql
query MapPins($input: PinsInBoundsInput!) {
  pinsInBounds(input: $input) {
    pins {
      id
      coordinate {
        latitude
        longitude
      }
      primaryContentKind
      thumbnailUrl
      createdAt
      category {
        id
        slug
        name
        color
        icon
      }
      creator {
        id
        username
        avatarUrl
      }
    }
    clusters {
      id
      coordinate {
        latitude
        longitude
      }
      count
      categoryIds
    }
    pageInfo {
      hasNextPage
      endCursor
    }
  }
}
```

Expected variables:

```json
{
  "input": {
    "bounds": {
      "north": 51.72,
      "east": 0.34,
      "south": 51.28,
      "west": -0.48
    },
    "zoom": 11,
    "categoryIds": ["cat_music", "cat_photos"],
    "contentKinds": ["IMAGE", "AUDIO"],
    "limit": 250,
    "includeClusters": true
  }
}
```

### Load pin details after tapping a map marker

```graphql
query PinDetail($id: ID!) {
  pin(id: $id) {
    id
    title
    visibility
    coordinate {
      latitude
      longitude
    }
    category {
      id
      name
      color
      icon
    }
    creator {
      id
      username
      displayName
      avatarUrl
    }
    contents {
      id
      kind
      text
      caption
      sortOrder
      media {
        id
        kind
        status
        contentType
        byteSize
        width
        height
        durationMs
        originalUrl
        thumbnailUrl
      }
    }
    createdAt
    updatedAt
  }
}
```

### Upload media and create a pin

The API does not accept raw file bytes through GraphQL. The frontend asks for a signed upload URL, uploads directly to object storage, completes the upload, and then creates the pin with the completed media asset ID.

```graphql
mutation RequestUpload($input: RequestMediaUploadInput!) {
  requestMediaUpload(input: $input) {
    mediaAsset {
      id
      status
    }
    uploadUrl
    uploadHeaders {
      name
      value
    }
    expiresAt
    maxByteSize
  }
}
```

```graphql
mutation CompleteUpload($input: CompleteMediaUploadInput!) {
  completeMediaUpload(input: $input) {
    id
    status
    originalUrl
    thumbnailUrl
  }
}
```

```graphql
mutation CreatePin($input: CreatePinInput!) {
  createPin(input: $input) {
    id
    coordinate {
      latitude
      longitude
    }
    category {
      id
      name
      color
    }
    contents {
      id
      kind
      text
      media {
        id
        status
        thumbnailUrl
      }
    }
    createdAt
  }
}
```

Expected text-only pin variables:

```json
{
  "input": {
    "coordinate": {
      "latitude": -33.9249,
      "longitude": 18.4241
    },
    "categoryId": "cat_story",
    "title": "A quiet corner",
    "visibility": "PUBLIC",
    "contents": [
      {
        "kind": "TEXT",
        "text": "Short note attached to this location.",
        "sortOrder": 0
      }
    ]
  }
}
```

Expected media pin variables after upload completion:

```json
{
  "input": {
    "coordinate": {
      "latitude": -33.9249,
      "longitude": 18.4241
    },
    "categoryId": "cat_photos",
    "title": "Signal Hill sunset",
    "visibility": "PUBLIC",
    "contents": [
      {
        "kind": "IMAGE",
        "mediaAssetId": "media_123",
        "caption": "Late afternoon light over the city.",
        "sortOrder": 0
      }
    ]
  }
}
```

### Review and manage my pins

```graphql
query MyPins($input: MyPinsInput) {
  myPins(input: $input) {
    edges {
      cursor
      node {
        id
        title
        visibility
        coordinate {
          latitude
          longitude
        }
        category {
          id
          name
          color
          icon
        }
        contents {
          id
          kind
          text
          caption
          media {
            id
            status
            thumbnailUrl
          }
        }
        createdAt
        updatedAt
      }
    }
    pageInfo {
      hasNextPage
      endCursor
    }
  }
}
```

```graphql
mutation UpdatePin($input: UpdatePinInput!) {
  updatePin(input: $input) {
    id
    title
    visibility
    coordinate {
      latitude
      longitude
    }
    category {
      id
      name
      color
    }
    contents {
      id
      kind
      text
      caption
      sortOrder
      media {
        id
        status
        thumbnailUrl
      }
    }
    updatedAt
  }
}
```

Expected content edit variables:

```json
{
  "input": {
    "id": "pin_123",
    "title": "Signal Hill sunset, edited",
    "categoryId": "cat_photos",
    "contents": [
      {
        "id": "content_123",
        "kind": "IMAGE",
        "mediaAssetId": "media_123",
        "caption": "Updated caption for the same image.",
        "sortOrder": 0
      },
      {
        "kind": "TEXT",
        "text": "A short extra note added from the edit sheet.",
        "sortOrder": 1
      }
    ]
  }
}
```

```graphql
mutation DeletePin($id: ID!) {
  deletePin(id: $id) {
    deletedPinId
  }
}
```

### Update my profile

```graphql
mutation UpdateMyProfile($input: UpdateMyProfileInput!) {
  updateMyProfile(input: $input) {
    id
    username
    displayName
    avatarUrl
    createdAt
  }
}
```

### Manage categories as an admin

```graphql
query AdminCategoryList {
  categories(includeInactive: true) {
    id
    slug
    name
    description
    color
    icon
    isActive
    sortOrder
    createdAt
    updatedAt
  }
}
```

```graphql
mutation CreateCategory($input: CreateCategoryInput!) {
  createCategory(input: $input) {
    id
    slug
    name
    color
    icon
    isActive
    sortOrder
  }
}
```

```graphql
mutation UpdateCategory($input: UpdateCategoryInput!) {
  updateCategory(input: $input) {
    id
    slug
    name
    description
    color
    icon
    isActive
    sortOrder
    updatedAt
  }
}
```

## Media upload flow

1. Frontend validates file type and size before calling the API.
2. Frontend calls `requestMediaUpload`.
3. API validates the authenticated user, content type, byte size, and rate limits.
4. API creates a `media_asset` row with `UPLOAD_REQUESTED`.
5. API returns a short-lived signed URL for MinIO or any S3-compatible storage.
6. Frontend uploads the file directly to the signed URL and shows upload progress.
7. Frontend calls `completeMediaUpload`.
8. API verifies the object exists, validates byte size and checksum when available, and marks the asset `UPLOADED`.
9. API or a background worker generates thumbnails/transcodes and updates status to `READY` when processing is complete.
10. Frontend can attach `UPLOADED` assets immediately for MVP; playback should prefer `READY` where derived media is required.

Upload failures should leave the `media_asset` in a recoverable state until expiry cleanup removes orphaned objects and stale upload records.

### Media status lifecycle

| Current status | Next status | Trigger |
| --- | --- | --- |
| `UPLOAD_REQUESTED` | `UPLOADED` | Frontend calls `completeMediaUpload` and API verifies the object |
| `UPLOAD_REQUESTED` | `FAILED` | Upload session expires or object verification fails |
| `UPLOADED` | `PROCESSING` | Background worker starts thumbnail, metadata, or transcode work |
| `PROCESSING` | `READY` | Background worker finishes required derived assets |
| `PROCESSING` | `FAILED` | Background worker cannot process the uploaded media |
| Any non-deleted status | `DELETED` | Owner deletes the associated pin/media or admin removes it |

For MVP, the frontend can poll `mediaAsset(id)` or refetch `pin(id)` to observe status changes. GraphQL subscriptions are not required for the first implementation.

## Data model

The relational model should be implemented through migrations before API resolver implementation. PostgreSQL is the source of truth for profile, category, pin, and media metadata. MinIO or another S3-compatible service is the source of truth for raw media bytes, while PostgreSQL stores object keys and processing state.

### Database extensions and conventions

- Required extensions: `postgis` for geospatial queries and either `citext` or functional lower-case indexes for case-insensitive usernames and category slugs.
- Recommended extension: `pgcrypto` for `gen_random_uuid()` if UUIDs are generated in the database.
- Primary keys are UUIDs stored as `uuid` in PostgreSQL and exposed as opaque GraphQL `ID` values.
- Timestamps use `timestamptz` and are stored in UTC.
- User-facing deletes use `deleted_at` soft deletes unless explicitly noted.
- Database enum names can mirror GraphQL enum names, or migrations can use constrained text columns if the team wants easier enum evolution.

### Entity relationship diagram

```mermaid
erDiagram
    USER_PROFILE ||--o{ PIN : creates
    USER_PROFILE ||--o{ MEDIA_ASSET : owns
    USER_PROFILE ||--o{ UPLOAD_SESSION : starts
    CONTENT_CATEGORY ||--o{ PIN : classifies
    PIN ||--o{ PIN_CONTENT : contains
    MEDIA_ASSET ||--o{ PIN_CONTENT : attaches_to
    MEDIA_ASSET ||--o{ UPLOAD_SESSION : uploaded_by
    MEDIA_ASSET ||--o| USER_PROFILE : avatar_for
```

### Tables

#### `user_profile`

Stores platform-owned profile data for an identity managed by the OIDC provider.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` | Primary key |
| `auth_subject` | `text` | Unique OIDC subject from JWT `sub` |
| `username` | `citext` or `text` | Required, unique case-insensitive public handle |
| `display_name` | `text` | Optional display name |
| `bio` | `text` | Optional user biography or description |
| `avatar_media_asset_id` | `uuid` | Optional FK to `media_asset.id` owned by this user |
| `created_at` | `timestamptz` | Required |
| `updated_at` | `timestamptz` | Required |
| `deleted_at` | `timestamptz` | Optional soft delete for account removal workflows |

Key constraints and indexes:

- `auth_subject` unique.
- `username` unique case-insensitive.
- `username` should be length-limited and restricted to the chosen handle format in API validation.
- `bio` should be length-limited to a reasonable maximum (e.g., 500 characters) enforced in API validation and optionally with a check constraint.
- `avatar_media_asset_id` should reference an image media asset. Because this is a cross-table ownership rule, enforce it in the API and optionally with a database trigger later.

#### `content_category`

Stores dynamic categories used by map filters and content creation.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` | Primary key |
| `slug` | `citext` or `text` | Required stable identifier for seeds/admin tools |
| `name` | `text` | Required display name |
| `description` | `text` | Optional |
| `color` | `text` | Required UI color token or hex value |
| `icon` | `text` | Optional icon token |
| `is_active` | `boolean` | Defaults to `true` |
| `sort_order` | `integer` | Defaults to `0` |
| `created_at` | `timestamptz` | Required |
| `updated_at` | `timestamptz` | Required |

Key constraints and indexes:

- `slug` unique case-insensitive.
- `(is_active, sort_order, name)` index for category list queries.
- Inactive categories remain attached to existing pins but are excluded from creation choices for non-admin users.

#### `pin`

Stores the geospatial marker and top-level ownership/category metadata.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` | Primary key |
| `creator_user_id` | `uuid` | Required FK to `user_profile.id` |
| `category_id` | `uuid` | Required FK to `content_category.id` |
| `title` | `text` | Optional, length-limited |
| `visibility` | `text` or enum | `PUBLIC` or `PRIVATE` |
| `location` | `geography(Point, 4326)` | Required WGS84 point |
| `created_at` | `timestamptz` | Required |
| `updated_at` | `timestamptz` | Required |
| `deleted_at` | `timestamptz` | Optional soft delete |

Key constraints and indexes:

- FK `creator_user_id` references `user_profile(id)` with restricted delete.
- FK `category_id` references `content_category(id)` with restricted delete.
- `visibility` constrained to the GraphQL `PinVisibility` values.
- GiST index on `location` for map viewport queries.
- Partial GiST index on `location` where `deleted_at is null and visibility = 'PUBLIC'` for common public map reads.
- Btree indexes on `(creator_user_id, created_at desc)`, `(category_id, created_at desc)`, and `(visibility, created_at desc)`.

#### `pin_content`

Stores ordered content items belonging to a pin. A pin can have text, media, or mixed content.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` | Primary key |
| `pin_id` | `uuid` | Required FK to `pin.id` |
| `kind` | `text` or enum | `IMAGE`, `AUDIO`, `VIDEO`, or `TEXT` |
| `text_body` | `text` | Required only for `TEXT` |
| `media_asset_id` | `uuid` | Required for image, audio, and video content |
| `caption` | `text` | Optional caption for media |
| `sort_order` | `integer` | Required ordering within the pin |
| `created_at` | `timestamptz` | Required |

Key constraints and indexes:

- FK `pin_id` references `pin(id)`. Physical cascade is acceptable only if pin rows are hard-deleted by maintenance jobs; user actions should soft-delete the parent pin.
- FK `media_asset_id` references `media_asset(id)` with restricted delete.
- Unique `(pin_id, sort_order)`.
- Check: `kind = 'TEXT'` requires `text_body is not null and media_asset_id is null`.
- Check: `kind in ('IMAGE', 'AUDIO', 'VIDEO')` requires `media_asset_id is not null`.
- Check: `length(text_body) <= 1000` when text is present.
- Index `(pin_id, sort_order)` for detail reads.
- Index `(media_asset_id)` for media ownership and cleanup checks.

#### `media_asset`

Stores metadata for an object in S3-compatible storage. This table never stores the raw file bytes.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` | Primary key |
| `owner_user_id` | `uuid` | Required FK to `user_profile.id` |
| `kind` | `text` or enum | `IMAGE`, `AUDIO`, or `VIDEO` |
| `status` | `text` or enum | Upload and processing lifecycle status |
| `bucket` | `text` | Required object storage bucket |
| `object_key` | `text` | Required storage key for original object |
| `thumbnail_object_key` | `text` | Optional storage key for thumbnail/preview |
| `content_type` | `text` | Required MIME type |
| `byte_size` | `bigint` | Required; API accepts only GraphQL `Int`-safe values |
| `checksum_sha256` | `text` | Optional checksum from client or storage verification |
| `width` | `integer` | Optional for images/videos |
| `height` | `integer` | Optional for images/videos |
| `duration_ms` | `integer` | Optional for audio/videos |
| `failure_reason` | `text` | Optional internal processing failure details |
| `created_at` | `timestamptz` | Required |
| `updated_at` | `timestamptz` | Required |
| `deleted_at` | `timestamptz` | Optional soft delete |

Key constraints and indexes:

- FK `owner_user_id` references `user_profile(id)` with restricted delete.
- Unique `(bucket, object_key)`.
- `kind` constrained to uploadable media kinds only: image, audio, video.
- `status` constrained to GraphQL `MediaStatus` values.
- `byte_size > 0`.
- Index `(owner_user_id, created_at desc)`.
- Index `(status, updated_at)` for upload expiry and worker processing scans.
- Partial index on `status` where status is `UPLOAD_REQUESTED`, `UPLOADED`, or `PROCESSING`.

#### `upload_session`

Tracks short-lived signed upload handshakes.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` | Primary key |
| `media_asset_id` | `uuid` | Required FK to `media_asset.id` |
| `owner_user_id` | `uuid` | Required FK to `user_profile.id` |
| `required_headers` | `jsonb` | Optional headers the client must send with the signed upload |
| `expires_at` | `timestamptz` | Required |
| `completed_at` | `timestamptz` | Optional |
| `created_at` | `timestamptz` | Required |

Key constraints and indexes:

- FK `media_asset_id` references `media_asset(id)`.
- FK `owner_user_id` references `user_profile(id)`.
- Unique active upload session per `media_asset_id`.
- Index `(owner_user_id, created_at desc)` for rate limits and auditing.
- Index `(expires_at)` for cleanup jobs.

### GraphQL to database mapping

| GraphQL type/operation | Database source | Resolver notes |
| --- | --- | --- |
| `UserProfile` | `user_profile` plus optional `media_asset` for avatar | `avatarUrl` is generated from `avatar_media_asset_id`, not stored as a permanent public URL |
| `ContentCategory` | `content_category` | `categories(includeInactive: false)` filters `is_active = true`; admin can include inactive |
| `MediaAsset` | `media_asset` | `originalUrl` and `thumbnailUrl` are signed at resolver time from bucket/object keys |
| `Pin` | `pin`, `content_category`, `user_profile`, `pin_content`, `media_asset` | Detail resolver should batch category, creator, contents, and media lookups |
| `MapPin` | `pin` joined to category, creator, and primary content/media | Optimized projection for map markers; avoid full `PinContent` payload |
| `PinCluster` | PostGIS query over `pin.location` | Computed response, not stored as a table |
| `Query.me` | `user_profile` by JWT `sub` | Lazily create profile if missing |
| `Query.categories` | `content_category` | Ordered by `sort_order`, then `name` |
| `Query.pinsInBounds` | `pin` with PostGIS bounds filter | Enforce visibility, soft delete, category filters, content-kind filters, and pagination |
| `Query.pin` | `pin` by ID | Return null for missing, soft-deleted, or unauthorized private pins |
| `Query.myPins` | `pin` where `creator_user_id = current_user.id` | Include private and public pins owned by the current user, excluding soft-deleted pins |
| `Query.mediaAsset` | `media_asset` by ID | Allow owner, admin, or users who can view an attached visible pin |
| `Mutation.updateMyProfile` | `user_profile` | Validate unique username and avatar ownership |
| `Mutation.requestMediaUpload` | `media_asset`, `upload_session` | Create both rows in one transaction, then return signed object storage URL |
| `Mutation.completeMediaUpload` | `media_asset`, `upload_session` | Verify object exists, mark session complete, update media status |
| `Mutation.createPin` | `pin`, `pin_content`, `media_asset` | Insert pin and contents in one transaction; validate category and media ownership |
| `Mutation.updatePin` | `pin`, optional `pin_content` and `media_asset` rows | Owner/admin only; update metadata and replace ordered content in one transaction when `contents` is provided |
| `Mutation.deletePin` | `pin`, optionally `media_asset` cleanup workflow | Soft-delete the pin and hide associated content from normal queries |
| `Mutation.createCategory` | `content_category` | Admin only; slug must be unique |
| `Mutation.updateCategory` | `content_category` | Admin only; inactive categories remain readable on existing pins |

### Core query shapes

Viewport reads should use PostGIS to filter before joining heavier tables:

```sql
select p.id
from pin p
where p.deleted_at is null
  and (p.visibility = 'PUBLIC' or p.creator_user_id = :current_user_id or :is_admin)
  and ST_Intersects(
    p.location,
    ST_MakeEnvelope(:west, :south, :east, :north, 4326)::geography
  )
  and (:category_ids_is_empty or p.category_id = any(:category_ids))
order by p.created_at desc
limit :limit_plus_one;
```

Pin detail reads should load the pin first with authorization filters, then batch related rows:

```sql
select p.*
from pin p
where p.id = :pin_id
  and p.deleted_at is null
  and (p.visibility = 'PUBLIC' or p.creator_user_id = :current_user_id or :is_admin);
```

```sql
select pc.*
from pin_content pc
where pc.pin_id = :pin_id
order by pc.sort_order asc;
```

### Migration order

1. Enable database extensions.
2. Create enum types or constrained text domains.
3. Create `user_profile`.
4. Create `content_category`.
5. Create `media_asset`.
6. Add `user_profile.avatar_media_asset_id` FK if the migration tool cannot handle the initial circular reference.
7. Create `pin`.
8. Create `pin_content`.
9. Create `upload_session`.
10. Add indexes, check constraints, and optional row-level ownership policies.
11. Seed categories and deterministic local test data.

## Map query behavior

The map screen should fetch content only after the viewport settles, not continuously while the user pans. The frontend should debounce viewport changes by roughly `250ms` and reuse cached results when the same quantized bounds, zoom, and filters are requested.

Backend behavior:

- Use PostGIS bounding-box filtering before expensive distance or sort calculations.
- Return clusters when `includeClusters` is true and the zoom level is too broad for individual pins.
- Return individual pins at higher zoom levels or when the result set is below the configured cluster threshold.
- Always enforce visibility and soft-delete filters in the database query.
- Avoid returning full media metadata in map queries; use `MapPin` to keep payloads small.
- Use cursor pagination for dense areas. Cursor values are opaque and must not be parsed by clients.

Frontend behavior:

- Use `searchLocations` for location search and then move the map to the returned coordinate or bounds.
- Use `pinsInBounds` for marker rendering.
- Use `pin(id)` only after the user selects a marker or detail sheet.
- Keep category and content kind filters in local navigation state.
- Refetch map content when filters, zoom bucket, or viewport bounds change.
- Show clusters as tappable markers that zoom into their area.

## Frontend cache and refresh rules

- Use GraphQL `__typename` and `id` as the normalized cache identity for `UserProfile`, `ContentCategory`, `Pin`, `MapPin`, and `MediaAsset`.
- Cache `categories` for the duration of the app session and refresh on app foreground or admin category mutation.
- Cache `me` until the auth session changes or `UpdateMyProfile` completes.
- Treat `pinsInBounds` results as viewport-scoped lists keyed by quantized bounds, zoom, category IDs, content kinds, cursor, and sort.
- Do not persist `originalUrl`, `thumbnailUrl`, or `uploadUrl` beyond their expiry. If playback or image loading fails with an authorization-style storage error, refetch `pin(id)` or `mediaAsset(id)` to receive fresh signed URLs.
- After `CreatePin`, add the returned pin to local detail cache and trigger a map refetch for the current viewport.
- After `UpdatePin`, update the normalized pin and refetch the current map viewport if category, visibility, or coordinates changed.
- After `DeletePin`, evict the deleted pin from normalized cache and remove matching map markers.
- Do not cache GraphQL errors as durable state. The frontend should map `extensions.code` to UI behavior and allow retry where appropriate.

## API versioning and compatibility

- The GraphQL schema SDL is the versioned source of truth for the API contract.
- Backward-compatible changes include adding nullable fields, adding optional input fields, and adding new enum values only when clients have defensive fallback behavior.
- Breaking changes include removing fields, changing field nullability from nullable to non-null, renaming fields, changing enum values, and changing authorization behavior.
- Breaking schema changes require a new contract review before task implementation.
- Deprecated fields must use GraphQL `@deprecated(reason: "...")` and remain available for at least one mobile release cycle after the replacement ships.
- Frontend operation documents must be validated against the schema in CI. A schema change is not considered ready if generated frontend types fail.

## Error contract

GraphQL errors must use stable `extensions.code` values so the frontend can provide predictable UI states.

| Code | Meaning | Frontend behavior |
| --- | --- | --- |
| `UNAUTHENTICATED` | Missing, expired, or invalid token | Refresh session or send user to sign-in |
| `FORBIDDEN` | User is authenticated but lacks access | Show permission message and stop retrying |
| `VALIDATION_FAILED` | Input failed contract validation | Show field-level messages where available |
| `NOT_FOUND` | Requested entity does not exist or is not visible | Remove stale cached entity or show empty state |
| `CONFLICT` | Request conflicts with current server state | Refetch affected object and ask user to retry |
| `PAYLOAD_TOO_LARGE` | Media exceeds configured size limit | Show file size guidance |
| `UNSUPPORTED_MEDIA_TYPE` | Media type is not accepted | Show accepted media formats |
| `UPLOAD_EXPIRED` | Signed upload URL or session expired | Request a new upload session |
| `RATE_LIMITED` | User exceeded rate limit | Back off and show retry-after messaging |
| `INTERNAL_ERROR` | Unexpected server failure | Show generic retry message and log request ID |

Validation errors should include field details in `extensions.fields`:

```json
{
  "errors": [
    {
      "message": "Validation failed",
      "extensions": {
        "code": "VALIDATION_FAILED",
        "fields": [
          {
            "path": "input.coordinate.latitude",
            "message": "Latitude must be between -90 and 90"
          }
        ],
        "requestId": "req_123"
      }
    }
  ]
}
```

## Contract testing strategy

- Store the GraphQL schema as versioned SDL in the API package.
- Generate TypeScript types for backend resolvers and frontend operations from the same schema.
- Keep frontend GraphQL documents in source control and validate them in CI against the schema.
- Add contract tests for every query and mutation listed in this document before resolver implementation.
- Add integration tests against Docker Compose for auth, PostGIS map queries, geocoding fixtures, media upload lifecycle, and category management.
- Use seeded local data for deterministic map bounds tests.
- Snapshot only stable schema and response shapes, not volatile signed URLs or timestamps.
- Generate Apollo or MSW mocks from representative operation fixtures so mobile screens can be built before backend completion.

## Contract artifacts needed before implementation

Before task breakdown, the implementation plan should identify where these artifacts will live in the repository:

| Artifact | Purpose |
| --- | --- |
| `schema.graphql` | Canonical GraphQL SDL used by backend, frontend codegen, mocks, and contract tests |
| Frontend operation documents | Named `.graphql` files for `ViewerBootstrap`, `SearchLocations`, `MapPins`, `PinDetail`, upload/create mutations, profile mutations, my-content queries, and admin category operations |
| Code generation config | Shared configuration for frontend operation types and backend resolver types |
| Seed data | Deterministic users, categories, pins, media metadata, and geocoding fixtures for local tests |
| Contract fixtures | Example request variables and expected response shapes for every frontend operation |
| Error fixtures | Representative GraphQL errors for each stable `extensions.code` |
| Migration files | Database tables, indexes, constraints, and optional row-level ownership policies |
| Local service config | Docker Compose definitions for API, OIDC provider, PostgreSQL/PostGIS, Redis, MinIO, and geocoding fixtures |
| Environment template | `.env.example` documenting local ports, OIDC issuer/audience/JWKS URL, database URL, Redis URL, object storage credentials, bucket names, and geocoder settings |

## Implementation readiness checklist

The project is ready to evaluate concrete implementation tasks when the following decisions are captured:

- Local identity provider selected for Docker Compose, with issuer, audience, roles claim, and JWKS URL documented.
- Database migration tool selected for PostgreSQL/PostGIS.
- GraphQL server package selected and schema-first workflow confirmed.
- Frontend GraphQL client selected and cache policy agreed.
- Object storage upload method confirmed as signed `PUT` URLs with explicit required headers.
- Media processing scope for MVP decided: metadata only, thumbnails, transcodes, or deferred processing.
- Geocoding local-test approach selected: fixtures, Nominatim, Photon, Pelias, or another provider behind the same API contract.
- Initial category seed list agreed for local development.
- Contract test runner selected and wired into the local Docker Compose workflow.
- Mobile screens mapped to the operation names in this design.

## Local development and test environment

The local environment is the primary validation point for this design. It should include:

- GraphQL API service
- Local OIDC identity provider
- PostgreSQL with PostGIS
- Redis cache/session store
- MinIO object storage
- Optional local geocoder or deterministic search fixtures
- Optional frontend/local admin tools
- Automated contract, integration, and property tests

### Local environment expectations

- `docker compose up` starts all required services with one command.
- Services expose documented local ports for API, auth console, database, and MinIO console.
- Startup runs database migrations automatically.
- Hot-reload is supported for backend and frontend changes.
- Tests can run locally against the compose stack.
- Geocoding tests must not depend on an external network call.
- Missing environment variables fail fast with clear messages.

### Local test-first diagram

```mermaid
graph TB
    subgraph "Local Testing"
        App[Frontend App]
        API[GraphQL API]
        Auth[Identity Service]
        DB[PostgreSQL + PostGIS]
        Cache[Redis]
        Storage[MinIO]
        Geocoder[Geocoder / Fixtures]
        Test[Automated Tests]
    end

    App --> API
    API --> Auth
    API --> DB
    API --> Cache
    API --> Storage
    API --> Geocoder
    Test --> API
    Test --> Auth
    Test --> DB
    Test --> Cache
    Test --> Storage
    Test --> Geocoder
```

## Deployment and infrastructure

- Use container images for all services so local and production deployments are consistent.
- Kubernetes and Helm are the preferred production target, but the architecture is provider-neutral.
- Infrastructure-as-code should describe the same services as local compose, not cloud-managed platform-specific services.
- Use an OCI-compatible registry and open-source pipeline tooling where possible.

## Summary

This design keeps the architecture vendor-neutral while defining the frontend/backend contract in enough detail to drive task planning. Implementation should begin with the GraphQL schema, database migrations, local Docker Compose services, and contract tests described above.
