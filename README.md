# Voice Notes App — Angular Frontend

A voice note recorder and transcription viewer built with Angular 21, deployed on Google Cloud Run.

**Live URL:** `https://voice-notes-ui-164894947577.us-central1.run.app`

---

## TL;DR

Everything you need to know in one place.

### What it does

PWA that lets you record a voice note, get it automatically transcribed via Google Speech-to-Text, then view, edit, play back, and delete notes. Works offline (app shell cached via service worker).

### Setup

**Prerequisites:** Node.js 22+, Angular CLI 21 (`npm install -g @angular/cli`), the .NET API running locally.

```bash
npm install
ng serve
# → http://localhost:4200
```

In dev, the app proxies API calls to `http://localhost:5116`. Start the .NET backend first.

```bash
ng test          # 35 unit tests via Vitest, no browser needed
ng build --configuration production   # output: dist/voice-notes-app/browser/
./deploy.sh      # builds Docker image, pushes to Artifact Registry, deploys to Cloud Run
```

### Architecture

Standalone Angular 21 app, no NgRx, no external UI library.

```
App (router outlet)
├── Landing                     — login page (/login)
└── Main                        — protected shell (/app, authGuard)
    ├── RecorderComponent       — mic capture → transcribe → save
    └── VoiceNotesListComponent — list, playback, edit, delete
```

**State:** Angular Signals (`signal`, `computed`, `effect`, `input`, `output`) throughout. Chosen over RxJS BehaviorSubjects to avoid subscription boilerplate. No NgRx — overkill for this scope.

**Inter-component communication:** `RecorderComponent` emits a `noteSaved` output → `Main` catches it, updates a `lastSavedNote` signal → `VoiceNotesListComponent` receives it as an input and uses `effect()` to prepend the new note. Neither child knows about the other.

**Auth:** Username + password → JWT, stored in `localStorage`. A functional `authGuard` protects `/app`. No token refresh — backend issues a static 24-hour JWT.

**HTTP:** `HttpClient` with headers attached per-request. No interceptor — there's only one authenticated service so an interceptor would be overhead without benefit here.

**Audio recording:** Native `MediaRecorder` API, `audio/webm`, 250ms chunks. On stop, chunks assemble into a `Blob` and a preview plays via `URL.createObjectURL`. Blob URLs are revoked on discard and component destroy.

**Audio playback:** Fetched blobs are cached in a `Map<noteId, objectUrl>` so replaying the same note skips the network. All cached URLs are revoked on `ngOnDestroy`.

**Deployment:** Multi-stage Docker build — Node 22 Alpine compiles, nginx 1.27 Alpine serves on port 8080 with SPA fallback and 1-year cache headers on versioned assets. Service worker enabled in production for offline app shell.

### Assumptions

- **Single tenant, single user per session.** No multi-tenant isolation or organisation concept. Username + password is the only auth method.
- **Audio format is always `audio/webm`.** No runtime codec negotiation. Safari on iOS records in `audio/mp4` — notes recorded on iOS may not play back correctly on other browsers.
- **API returns notes in reverse-chronological order.** The list doesn't re-sort on edits.
- **A newly saved note is prepended client-side** without re-fetching. Fine for a demo; in production this can get out of sync if the user has multiple sessions open.
- **No pagination.** All notes are fetched in a single `GET /notes` call. Acceptable at this scale.
- **No real-time updates.** The list only refreshes on load. Concurrent sessions won't see each other's changes.

### Libraries & Services

| Library / Service | Why |
|---|---|
| **Angular 21** | Already familiar with it; standalone components and signals are a clean fit for this type of app |
| **Angular Signals** | Fine-grained reactivity with no subscription lifecycle to manage |
| **Vitest** | Angular 21's default test runner — fast, no browser required |
| **`@angular/service-worker`** | PWA offline caching with no custom service worker code |
| **MediaRecorder API** | Native browser API, no third-party library needed |
| **Permissions API** | Checks mic permission state without triggering a browser prompt |
| **Google Cloud Run** | Free tier credits; keeps frontend and backend on the same platform as the API |
| **nginx** | Lightweight static server, handles SPA routing fallback |

---

## Architecture — In More Detail

### State management — Angular Signals

All component state is managed with `signal()` / `computed()`. Angular 19+ makes signals the idiomatic choice for component-local reactive state:

- No `subscribe`/`unsubscribe` boilerplate
- Fine-grained change detection without `OnPush` configuration
- `input()` and `output()` replace `@Input()` / `@Output()` decorators cleanly
- `effect()` in `VoiceNotesListComponent` reacts to the `latestNote` input and prepends to the list

NgRx would have been unnecessary overhead for this scope.

### Authentication & Routing

**Routes:**
- `/` → redirect to `/login`
- `/login` → `Landing` (public)
- `/app` → `Main` (protected by `authGuard`)
- `**` → redirect to `/login`

JWT is stored in `localStorage` under `vn_token`. The guard calls `AuthService.isLoggedIn()` — if false, redirects to `/login`. No client-side expiry check; the backend will reject an expired token and the UI will show an error.

### HTTP

Base URLs:
- **Dev:** `/api` — proxied to `http://localhost:5116` via `proxy.conf.json`
- **Prod:** `https://voice-notes-api-164894947577.us-central1.run.app/api`

No interceptors. Auth headers attached directly in `VoiceNotesApi.service.ts`. An interceptor would be cleaner if there were multiple authenticated services, but it's not worth the indirection here.

### Deployment

**Docker (multi-stage):**
1. Node 22 Alpine — `npm ci` + `ng build --configuration production`
2. nginx 1.27 Alpine — serves `dist/voice-notes-app/browser/` on port 8080

**nginx** is configured with `try_files $uri $uri/ /index.html` so Angular's client-side router handles all URL navigation. Versioned static assets get `Cache-Control: max-age=31536000`.

**Service worker** (`ngsw-config.json`) prefetches the app shell in production. Registered after 30 seconds of idle to not compete with initial load.

---

## Assumptions & Exclusions

| Feature | Not included because | Risk if added later |
|---|---|---|
| Pagination | Single `GET /notes` is fine for small datasets | At scale, needs cursor-based pagination and changes to the client-side prepend logic |
| Search / filter | No full-text search on the backend | Requires backend FTS and debounced input handling |
| Real-time updates | No WebSocket / polling | Concurrent sessions won't sync; would need SSE or WebSockets (SignalR on .NET side) |
| Token refresh | Backend issues a static 24-hour JWT | Long sessions silently fail; needs a 401 interceptor and refresh endpoint |
| Audio format negotiation | `audio/webm` hardcoded | Safari iOS records `audio/mp4` — cross-browser playback breaks without `MediaRecorder.isTypeSupported()` |
| E2E tests | Unit tests only | Full flow (record → transcribe → save → playback) needs Playwright or Cypress |
| Full accessibility | Basic `aria-label` attributes present | Edit modal has no keyboard trap or focus restoration — screen readers can't fully use it |

---

## Libraries & Services — Full List

| Library / Service | Version | Purpose |
|---|---|---|
| **Angular** | 21.2.0 | Framework — standalone components, signals, router, forms, HttpClient |
| **RxJS** | ~7.8.0 | Still used by Angular internals; avoided in app code where signals suffice |
| **`@angular/service-worker`** | 21.2.0 | PWA offline caching and app shell |
| **TypeScript** | ~5.9.2 | Language |
| **Vitest** | ^4.0.8 | Unit test runner (replaces Karma) |
| **Angular TestBed** | 21.2.0 | Component + DI testing harness |
| **Prettier** | ^3.8.1 | Code formatting |
| **MediaRecorder API** | (native) | Microphone capture |
| **Permissions API** | (native) | Mic permission query without prompting |
| **Docker + nginx** | Node 22, nginx 1.27 | Multi-stage build + static serving |
| **Google Cloud Run** | — | Serverless container hosting |
| **Artifact Registry** | — | Docker image storage |

---

## Project Structure

```
src/
  app/
    api/
      auth-api.service.ts          — POST /auth/login
      voice-notes-api.service.ts   — notes CRUD, transcribe, audio stream
    api.ts                         — barrel re-export
    auth.guard.ts                  — functional route guard
    auth.service.ts                — JWT token + user signal
    landing/                       — login page
    main/                          — shell: wires recorder ↔ list
    recorder/                      — mic capture, transcription, save flow
    voice-notes-list/              — notes list, playback, edit, delete
  environments/
    environment.ts                 — dev: apiBaseUrl → localhost:5116
    environment.production.ts      — prod: apiBaseUrl → Cloud Run URL
  styles.scss                      — design tokens, global styles
Dockerfile                         — multi-stage build (Node → nginx)
nginx.conf                         — SPA fallback, port 8080
deploy.sh                          — Cloud Run deploy script
ngsw-config.json                   — service worker asset config
proxy.conf.json                    — dev proxy to .NET API
```
