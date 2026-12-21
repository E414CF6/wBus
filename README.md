# wBus

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Next.js 16](https://img.shields.io/badge/Next.js-16.4-black?logo=next.js)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19.3-61DAFB?logo=react)](https://react.dev/)
[![TypeScript 6](https://img.shields.io/badge/TypeScript-6.0-3178C6?logo=typescript)](https://www.typescriptlang.org/)
[![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4.3-38B2AC?logo=tailwind-css)](https://tailwindcss.com/)
[![MapLibre GL](https://img.shields.io/badge/MapLibre_GL-6.14-blue?logo=maplibre)](https://maplibre.org/)
[![Vitest](https://img.shields.io/badge/Vitest-5.1_(484_Passed)-729B1B?logo=vitest)](https://vitest.dev/)

> *A high-performance, real-time public transit tracking platform supporting 140 municipalities across South Korea.*

## Table of Contents

- [Overview](#-overview)
- [Key Features](#-key-features)
    - [1. Real-Time Interactive Map & Telemetry](#1-real-time-interactive-map--telemetry)
    - [2. Nationwide Coverage (140 Cities & Counties)](#2-nationwide-coverage-140-cities--counties)
    - [3. Dynamic OSRM Road-Snapped Geometries](#3-dynamic-osrm-road-snapped-geometries)
    - [4. Multi-Tier Caching & Fault-Tolerant Pipeline](#4-multi-tier-caching--fault-tolerant-pipeline)
- [System Architecture](#-system-architecture)
- [Data Pipeline](#-data-pipeline)
- [Technology Stack](#-technology-stack)
- [API Reference](#-api-reference)
- [Getting Started](#-getting-started)
- [Available Scripts](#-available-scripts)
- [Automated Sync](#-automated-sync)
- [Testing & Quality](#-testing--quality)
- [License](#-license)

## 📋 Overview

`wBus` is a real-time public transit web platform built with **Next.js 16**, **React 19**, and **MapLibre GL 6** to
provide unified, low-latency bus tracking across South Korea.

By combining national public transit OpenAPIs with road-network geometry matching, multi-tier serverless caching, and
physics-based client interpolation, `wBus` delivers smooth 60fps vehicle motion across **140 supported cities and
counties** while minimizing upstream API load and mobile battery usage.

Core engineering pillars:

1. **Unified Nationwide Transit Data**: Integrates the Ministry of Land, Infrastructure and Transport (**MOLIT TAGO
   OpenAPI**) for regional municipalities alongside the **Seoul TOPIS (`ws.bus.go.kr`)** API behind consistent schemas
   and city-boundary guards.
2. **Smooth Physics-Based Telemetry**: Snaps 10-second telemetry updates onto road-matched OSRM polylines and
   interpolates vehicle motion using stop dwell-time modeling and server latency (`ageMs`) compensation.
3. **Serverless Multi-Tier Resiliency**: Combines L1 in-memory LRU caching, L2 **Upstash Redis** distributed caching,
   **Vercel Blob** durable artifact storage, **Neon Serverless Postgres** (via Drizzle ORM) for the collaborative
   map-pin Wiki, in-flight request coalescing, and Zod runtime validation.
4. **Adaptive Client Efficiency**: Stores bulky stop/route metadata asynchronously in **IndexedDB**, chunks multi-route
   telemetry polling, and pauses background loops via the Page Visibility API.

## ✨ Key Features

### 1. Real-Time Interactive Map & Telemetry

- **Hardware-Accelerated Rendering (`MapLibre GL 6`)**:
    - WebGL vector map rendering with smooth 60fps pan, zoom, pitch, and bearing interactions.
    - Automatic synchronization between dark (`Darker`) and light (`Liberty`) map themes via `next-themes`.
- **Road-Snapped Dead Reckoning (`useAnimatedPosition`)**:
    - Projects live vehicle positions along road-snapped route polylines between 10-second polling intervals.
    - Accounts for upstream/cache response age (`serverAgeMs`) to compensate for telemetry delay, filters backward GPS
      jitter, and smoothly interpolates bearing angles.
- **Route Variations & Active Bus Drawer**:
    - Detects and groups sub-route variations under a shared route number with per-branch active vehicle counts.
    - Synchronizes the directional stop timeline with the active vehicle closest to the viewport center.
- **Stop Arrival Predictions & Spatial Search**:
    - Live stop arrival ETAs and remaining stop counts (`/api/bus-arrival/[busStopId]`).
    - Coordinate-based nearby stop discovery sorted by Haversine distance (`/api/stops/nearby`).

### 2. Nationwide Coverage (140 Cities & Counties)

- **Centralized City Directory (`/api/cities`)**:
    - Covers Special & Metropolitan Cities (Seoul, Sejong, Busan, Daegu, Incheon, Gwangju, Daejeon/Gyeryong, Ulsan,
      Jeju)
      and 131 provincial cities and counties nationwide.
- **City Switcher & GPS Auto-Detection (`CitySelectModal`)**:
    - Province-categorized browser with Korean initial-consonant (Choseong) search and one-click GPS city detection.
- **City Boundary Integrity**:
    - Enforces strict municipal boundary filters (`src/entities/city/routeBoundary.ts`) to keep cross-border route
      prefixes isolated cleanly per selected city.

### 3. Dynamic OSRM Road-Snapped Geometries

- **On-Demand Polyline Synthesis (`/api/polyline/[routeId]`)**:
    - Chunks ordered TAGO/TOPIS stop sequences through the OSRM routing engine to generate road-snapped vector
      geometries
      on demand.
    - Detects routing detours (`OSRM_DETOUR_TTL_MS = 15 min` temporary cache) and falls back gracefully to smooth spline
      geometry when needed.
    - Persists generated route geometries across serverless cold starts via **Vercel Blob** (with `/tmp` and `public/`
      filesystem fallbacks).

### 4. Multi-Tier Caching & Fault-Tolerant Pipeline

- **3-Tier Server Cache + Durable Artifact Store**:
    - **L1 Memory LRU (`CacheManager`)**: Sub-millisecond hits per warm serverless instance with bounded revalidation
      tracking (max 2,000 keys) and in-flight request deduplication.
    - **L2 Distributed Cache (`Upstash Redis`)**: Shared cache state across serverless instances (`KV_REST_API_*` /
      `UPSTASH_REDIS_REST_*`), including L2 `stale-if-error` fallback on cold starts.
    - **CDN Edge Micro-Caching & Poisoning Protection**: Prevents empty arrays (`[]`) or degraded fallback responses
      from
      entering shared caches (`Cache-Control: no-store` on degraded responses).
    - **Durable Artifact Store (`Vercel Blob`)**: Persists JSON route and dataset snapshots across deployments and cold
      starts.
- **Upstream Resiliency (`SharedCircuitBreaker` & `fetchWithRetry`)**:
    - 3-state circuit breakers (`CLOSED` ➔ `OPEN` ➔ `HALF_OPEN`), exponential backoff with jitter, bounded concurrency
      (`mapWithConcurrencyLimit`), and round-robin `DATA_GO_KR_SERVICE_KEYS` rotation with per-key rate-limit cooldowns.
- **Client Offline & Storage Optimization**:
    - IndexedDB storage (`src/shared/cache/browser.ts` / `idbStorage.ts`) for large stop and route datasets instead of
      synchronous `localStorage`, cleared automatically alongside `localStorage` from Settings.
    - Same-origin Service Worker (`public/sw.js`, `wbus-v8`) static asset pre-caching and PWA Add-to-Home-Screen
      support.

## 🏗️ System Architecture

`wBus` follows **Feature-Sliced Design (FSD)** principles with strict, unidirectional module dependencies (`app` ➔
`widgets` ➔ `features` ➔ `entities` ➔ `shared`) and explicit Client/Server entrypoints (`*/server.ts` guarded by
`server-only`).

```text
src/
├── proxy.ts                      # Next.js 16 Proxy (redirects legacy `/?page=wiki` while keeping `/` static)
├── app/                          # Next.js App Router (Pages & Serverless API Routes)
│   ├── api/
│   │   ├── bus/                  # Batched & single-route live bus telemetry + health check
│   │   ├── bus-arrival/          # Real-time stop arrival predictions
│   │   ├── bus-stops/            # Ordered stop sequences by route ID
│   │   ├── cities/               # Directory of 140 supported cities and city codes
│   │   ├── cron/refresh/         # Scheduled dataset & route catalog synchronization
│   │   ├── notice/               # Transit notice list, detail & proxied image assets
│   │   ├── polyline/             # On-demand OSRM road-snapped route polyline generator
│   │   ├── route-stops/          # Directional (UP/DOWN) stop lists by route number
│   │   ├── routes/               # Per-city route catalog & manual synchronization
│   │   ├── schedule/             # Route schedule metadata & refresh endpoint
│   │   ├── stops/nearby/         # Coordinate-based spatial search for nearby bus stops
│   │   └── wiki/                 # Collaborative map-pin Wiki pages, revisions, pins & discussions
│   ├── wiki/[slug]/              # Legacy redirect to the in-map Wiki modal (`/?wiki=<slug>`)
│   ├── privacy/ & terms/         # Legal & privacy policy pages
│   ├── globals.css               # Tailwind CSS 4 theme tokens, MapLibre styles & global utilities
│   ├── layout.tsx                # Root layout (metadata, theme & global providers)
│   └── page.tsx                  # Statically prerendered interactive map application entry
├── entities/                     # Core domain models, API adapters & business services
│   ├── bus/                      # Client-safe types/icons (`index.ts`) & TAGO/TOPIS server API (`server.ts`)
│   ├── city/                     # 140 city codes, municipal bounds, boundary filters, CityContext
│   ├── notice/                   # Transit notice DOM scraper, API client & domain model
│   ├── route/                    # Route sync service (`server.ts`), OSRM client, polyline chunker & colors
│   ├── schedule/                 # Timetable dataset loader, variant resolver, DOM scraper
│   ├── station/                  # Opposite-stop pairing, IndexedDB stop cache, arrival & nearby hooks
│   └── wiki/                     # Neon/Drizzle Wiki & discussion stores, mutation client, pin color themes
├── features/                     # User-facing interactive workflows
│   ├── city-select/              # Nationwide city selector modal & GPS auto-detection
│   ├── live-tracking/            # BusLocationStore (15-route chunking, latency tracking), snapService
│   ├── map-view/                 # Map viewport storage, route selector, schedule modal & header controls
│   ├── onboarding/               # First-run onboarding modal
│   ├── settings/                 # App settings modal (general, map, data/cache management)
│   └── wiki/                     # Wiki markdown editor/renderer, conflict diff, history & discussions
├── shared/                       # Shared infrastructure, validation, caching & UI primitives
│   ├── animation/                # useAnimatedPosition (dead reckoning, duration/polling timing, snap mode)
│   ├── api/                      # adminAuth, createApiHandler, upstreamClient, Zod schemas, validators
│   ├── cache/                    # Strict split: `server.ts` (L1 LRU, Redis, Blob) & `browser.ts` (IndexedDB)
│   ├── config/                   # Storage keys, polling config, settings cookie & locale strings
│   ├── context/                  # AppMapContext, AppSettingsContext & typed MapUIContext
│   ├── db/                       # Neon Serverless Postgres client & Drizzle ORM schema
│   ├── types/                    # Canonical transit DTOs (`transit.ts`), API & navigation types
│   ├── ui/                       # Modal, BottomSheet, ToggleSwitch, LegalPageHeader, MarqueeText, Footer, hooks
│   └── utils/                    # Geo math (`LatLngTuple`/`LngLatTuple`), Hangul, time, MapLibre worker, sync storage
└── widgets/                      # Self-contained composite UI blocks
    ├── AppShell/                 # Thin application composition shell & URL navigation hook
    ├── BottomNav/                # Floating navigation bar, stop search & active bus drawer
    ├── MapContainer/             # MapLibre GL canvas, bus/stop/timetable/wiki markers & BusStopDetailPanel
    ├── WikiWorkspace/            # Wiki pin workspace orchestrator, overlay, modals & context menu
    └── YonseiTimetableWidget/    # Embedded Yonsei Mirae campus bus & shuttle timetable view
```

## 🔄 Data Pipeline

```mermaid
flowchart TD
    subgraph External["Upstream Data Sources"]
        TAGO["MOLIT TAGO OpenAPI<br/>(National Regional Transit Data)"]
        TOPIS["Seoul TOPIS API<br/>(Seoul Metropolitan Bus Telemetry)"]
        OSRM["OSRM Routing Engine<br/>(Road-Network Map Matching)"]
    end

    subgraph Server["Next.js 16 Serverless API Layer"]
        VALID["Zod Runtime Validation<br/>+ SharedCircuitBreaker + Retry"]
        L1["L1 Memory Cache (LRU)<br/>+ In-Flight Coalescing"]
        L2["L2 Upstash Redis<br/>(Distributed Serverless Cache)"]
        BLOB["Vercel Blob Store<br/>(Durable JSON Artifacts)"]
        ROUTES["API Route Handlers<br/>(/api/bus, /api/bus-arrival, /api/routes, /api/polyline)"]
    end

    subgraph Client["Browser Runtime (React 19 & MapLibre GL 6)"]
        STORE["BusLocationStore<br/>(15-Route Chunking / Visibility Sleep)"]
        IDB["IndexedDB Stop Cache"]
        PHYSICS["useAnimatedPosition<br/>(Road Snapping & Latency Compensation)"]
        MAP["MapLibre GL 6 WebGL Canvas<br/>(60fps Markers & Directional Polylines)"]
    end

    TAGO --> VALID
    TOPIS --> VALID
    OSRM --> VALID
    VALID --> L1
    L1 <--> L2
    VALID --> BLOB
    L1 --> ROUTES
    BLOB --> ROUTES
    ROUTES --> STORE
    ROUTES --> IDB
    ROUTES --> PHYSICS
    STORE --> PHYSICS
    PHYSICS --> MAP
```

## 🛠️ Technology Stack

| Layer | Technology | Version | Role & Highlights |
| :--- | :--- | :--- | :--- |
| **Framework** | Next.js (App Router) | `16.4.1` | Turbopack dev server, Serverless Route Handlers, RSC |
| **UI Library** | React | `19.3.1` | Concurrent rendering, external telemetry stores & animation hooks |
| **Language** | TypeScript | `6.0.3` | Strict type checking across geospatial, API, and UI layers |
| **Validation** | Zod | `4.6.7` | Runtime validation for upstream TAGO/OSRM payloads & JSON artifacts |
| **Styling** | Tailwind CSS | `4.3.3` | Zero-runtime CSS-first styling with adaptive light/dark themes |
| **Map Engine** | MapLibre GL / react-map-gl | `6.14.0` / `8.1.3` | WebGL vector tile rendering, pitch/bearing controls |
| **Database & ORM** | `@neondatabase/serverless` / `drizzle-orm` | `1.2.1` / `0.45.4` | Neon Serverless Postgres & type-safe schema for collaborative map-pin Wiki |
| **Server Storage** | `@upstash/redis` / `@vercel/blob` | `1.41.0` / `2.4.0` | L2 distributed serverless cache & durable artifact persistence |
| **Parsing** | `node-html-parser` | `9.0.7` | Resilient DOM parsing for transit timetable and advisory feeds |
| **Client Fetching** | SWR | `2.5.1` | Client revalidation paired with IndexedDB & external stores |
| **Routing Engine** | OSRM (Driving Profile) | — | Stop-sequence road matching and fallback spline synthesis |
| **Testing** | Vitest | `5.1.1` | 77 test files / 484 unit & integration tests |
| **Observability** | Vercel Analytics / Speed Insights | `2.0.1` / `2.0.0` | Real-user Core Web Vitals & telemetry |

## 📡 API Reference

All API handlers apply standardized error handling, Zod/parameter validation, and anti-poisoning `Cache-Control` rules
(`no-store` automatically on degraded upstream responses).

| Method | Endpoint | Description | Cache Policy (`Cache-Control`) |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/bus?routeName=...&routeIds=...&cityCode=...` | Batched live bus telemetry by route name or route IDs | `max-age=2, s-maxage=10`, SWR `5s`, `stale-if-error=60` |
| `GET` | `/api/bus/[routeId]?cityCode=...` | Live bus telemetry and direction for a single route | `max-age=2, s-maxage=10`, SWR `5s`, `stale-if-error=60` |
| `GET` | `/api/bus/health` | Circuit breakers, key pool, L1 cache, and Redis/Blob backend health | `no-store` |
| `GET` | `/api/bus-arrival/[busStopId]?cityCode=...` | Live approaching bus ETAs for a specific stop | `max-age=1, s-maxage=3`, SWR `5s`, `stale-if-error=60` |
| `GET` | `/api/bus-stops/[routeId]?cityCode=...` | Ordered stop sequence for a specific route | `s-maxage=86400`, SWR `86400s` (+ L2 Redis) |
| `GET` | `/api/route-stops/[routeName]?cityCode=...` | Directional (`UP`/`DOWN`) stop lists grouped by route number | `s-maxage=86400`, SWR `86400s` (+ L2 Redis) |
| `GET` | `/api/routes?cityCode=...` | Route catalog for a given municipality | `max-age=3600, s-maxage=86400`, SWR `7d` (+ L2 Redis) |
| `GET` | `/api/polyline/[routeId]?cityCode=...` | Road-snapped OSRM vector polyline for a route | `max-age=86400, s-maxage=604800`, SWR `30d` (+ Blob) |
| `GET` | `/api/stops/nearby?lat=...&lng=...&limit=...` | Nearby bus stops sorted by Haversine distance | `max-age=30, s-maxage=60`, SWR `120s` |
| `GET` | `/api/cities` | Nationwide directory of all 140 supported cities and city codes | `s-maxage=86400`, SWR `86400s` |
| `GET` | `/api/schedule` | Route timetable snapshot & refresh metadata | `max-age=60`, SWR `300s` |
| `GET` | `/api/notice`, `/api/notice/[id]`, `/api/notice/asset` | Transit advisory list, notice detail & proxied image assets | L1/L2 cached (short-lived) |
| `GET/POST` | `/api/wiki` | List/search collaborative map-pin Wiki pages & create new pages | `no-store` |
| `GET/PUT/PATCH/DELETE` | `/api/wiki/[slug]` | Read/edit Wiki page; admin protection lock (`PATCH`) & delete (`DELETE`) | `no-store` (Admin Bearer for `PATCH`/`DELETE`) |
| `PATCH/POST/GET` | `/api/wiki/[slug]/{pin,revert,revisions}` | Update pin coordinates/color, revert revisions & list/diff revision history | `no-store` |
| `GET/POST/PATCH` | `/api/wiki/[slug]/discussions[...]` | List/create discussion threads, update thread status & post comments | `no-store` |
| `GET/POST` | `/api/routes/refresh` | Manual route catalog & geometry resynchronization | `no-store` (Bearer Auth) |
| `GET/POST` | `/api/schedule/refresh` | On-demand schedule snapshot refresh & tag invalidation | `no-store` (Bearer Auth / cooldown) |
| `GET/POST` | `/api/cron/refresh?target=...` | Scheduled Vercel refresh endpoint (`schedule`, `routes`, `auto`, `all`) | `no-store` (Bearer Auth) |

## ⚡️ Getting Started

### Prerequisites

- **Node.js**: `20.18.0` or higher (LTS recommended)
- **npm**: `10.x` or higher

### 1. Clone & Install Dependencies

```bash
git clone https://github.com/kernelily/wBus.git && cd wBus
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` (or pull linked environment variables via `vercel env pull`):

```bash
cp .env.example .env.local
```

Configure the keys in `.env.local`:

```dotenv
# Required: Korea Public Data Portal (TAGO OpenAPI & Seoul TOPIS) Service Key
# Comma-separated keys are supported for automatic rotation.
DATA_GO_KR_SERVICE_KEY="YOUR_PUBLIC_DATA_PORTAL_KEY"
# DATA_GO_KR_SERVICE_KEYS="KEY_1,KEY_2,KEY_3"

# Optional: OSRM Routing Engine endpoint (defaults to public OSRM server)
# OSRM_API_URL="https://router.project-osrm.org/route/v1/driving"

# Optional: Secret token for Vercel Schedules / Cron & refresh endpoints (>= 16 chars)
# CRON_SECRET=""

# Optional: L2 Distributed Cache (Upstash Redis or Vercel KV; falls back to L1 memory)
# UPSTASH_REDIS_REST_URL=""
# UPSTASH_REDIS_REST_TOKEN=""

# Optional: Durable Artifact Store (Vercel Blob; falls back to /tmp & public/)
# BLOB_READ_WRITE_TOKEN=""
# BLOB_ACCESS="private"

# Optional: Neon Serverless Postgres (Primary store for collaborative map-pin Wiki)
# DATABASE_URL=""
# DATABASE_URL_UNPOOLED=""
```

> [!NOTE]
> `DATA_GO_KR_SERVICE_KEY` can be issued from the [Korea Public Data Portal (data.go.kr)](https://www.data.go.kr/) for
the MOLIT Bus Location & Bus Route OpenAPIs and Seoul TOPIS endpoints. Without Redis or Blob credentials configured,
`wBus` automatically falls back to L1 in-memory caching and local filesystem storage.

### 3. Start the Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## 📜 Available Scripts

```bash
# Start local development server with Turbopack
npm run dev

# Build production bundle (webpack)
npm run build

# Start production server
npm run start

# Run ESLint static analysis
npm run lint

# Run ESLint with auto-fixes
npm run lint:fix

# Run TypeScript type checking
npm run typecheck

# Run full Vitest test suite
npm run test

# Sync public/workers/maplibre-gl-worker.mjs (and .map) after upgrading maplibre-gl
npm run sync:map-worker
```

## ⏱️ Automated Sync

`wBus` uses **Vercel Schedules** configured in [`vercel.json`](./vercel.json) to synchronize datasets automatically:

- **`daily-refresh` (`0 4 * * *` `Asia/Seoul`)**:
    - Triggers `GET /api/cron/refresh?target=schedule` to refresh timetable snapshots and invalidate Next.js schedule
      cache tags (`invalidateScheduleTag`).
- **`weekly-route-sync` (`15 4 * * 0,3` `Asia/Seoul`)**:
    - Triggers `GET /api/cron/refresh?target=routes&mode=full&resume=true` to synchronize route catalogs and
      road-snapped
      geometries incrementally across deployments (or on demand via `?target=all`).
- **Authentication**:
    - Protected in production via `Authorization: Bearer <CRON_SECRET>` (or `ADMIN_KEY`).

```bash
# Example: Manually trigger a full refresh against a deployed instance
curl -X GET "https://your-domain.vercel.app/api/cron/refresh?target=all" \
  -H "Authorization: Bearer YOUR_CRON_SECRET"
```

## 🧪 Testing & Quality

`wBus` passes **77 test files (484 tests)** under Vitest covering:

- **Geospatial & Dead Reckoning**: Road-network snapping, dwell-time modulation, animation timing/snap controls
  (`interpolationEngine`), latency compensation, and city boundary filtering (`routeBoundary`, `geo`,
  `polylineChunker`, `snapService`).
- **Resilience & Caching**: `CacheManager` LRU/TTL bounds & health metrics, `createApiHandler` URL parsing &
  anti-poisoning headers, `adminAuth`, `distributedCache` L2 fallback, multi-key cooldown rotation (`seoulApi`),
  `AppSettingsContext` localStorage + IndexedDB cleanup, `useSyncedLocalStorage`, and `BusLocationStore` batching.
- **Validation, Parsing & Wiki**: Zod upstream schemas (`schemas.test.ts`), HTML DOM scrapers (`itsScraper.test.ts`,
  `noticeScraper.test.ts`), Wiki API routes & mutation client (`wikiRoutes.test.ts`, `entities/wiki/api.test.ts`),
  schedule variant logic, and `mapWorkerSync.test.ts` worker bundle parity.

```bash
npm run test && npm run typecheck && npm run lint
```

## 📄 License

Distributed under the [MIT License](./LICENSE).
