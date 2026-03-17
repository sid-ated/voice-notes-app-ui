# Voice Notes App — Angular Frontend

A voice note recorder and transcription viewer built with Angular 21, deployed on Google Cloud Run.

**Live URL:** `https://voice-notes-ui-164894947577.us-central1.run.app`

---

## Setup

### Prerequisites

- Node.js 22+
- Angular CLI 21: `npm install -g @angular/cli`

### Local development

```bash
npm install
ng serve
# → http://localhost:4200
```

The app calls the API at `http://localhost:5116` in development (configured in `src/environments/environment.ts`). Start the .NET API locally before using the recorder.

### Running tests

```bash
ng test
# Runs 35 unit tests via Vitest — no browser required
```

### Production build

```bash
ng build --configuration production
# Output: dist/voice-notes-app/browser/
```

### Deploying to Cloud Run

```bash
./deploy.sh
# Builds Docker image, pushes to Artifact Registry, deploys as Cloud Run service
```

The `deploy.sh` script assumes `gcloud` is authenticated and the Artifact Registry repo exists at `us-central1-docker.pkg.dev/<project-id>/voice-notes/ui`.

---

## Architecture

### Component tree

```
App (router outlet)
├── Landing          — login page
└── Main             — protected route (/app)
    ├── RecorderComponent     — mic capture, transcription, save
    └── VoiceNotesListComponent — list, playback, edit, delete
```

### State management — Angular Signals

All component state uses `signal()` / `computed()` (Angular 16+) instead of `BehaviorSubject` or NgRx. Signals were chosen because:

- No subscription boilerplate (`subscribe` / `unsubscribe`)
- Change detection is fine-grained by default in the signal-based model
- `input()` signal inputs and `output()` typed events replace `@Input()` / `@Output()` decorators cleanly
- `effect()` in `VoiceNotesListComponent` reactively prepends a new note when the parent passes `latestNote` down

**Alternative Options:** NgRx Signals Store-unnecessary overhead since it is only an assignment.

### Inter-component communication

```
RecorderComponent  →  (noteSaved) output  →  MainComponent.onNoteSaved()

                                              ↓ sets lastSavedNote signal

VoiceNotesListComponent  ←  [latestNote] input  ←  lastSavedNote()
```

The parent (`Main`) acts as a coordinator. it holds one signal and wires the two children together. Neither child knows about the other.

### Auth

JWT token is stored in `localStorage` under `vn_token`. `AuthService` exposes a readonly signal (`user`) that all components read. An `authGuard` functional guard protects `/app` and redirects to `/login` if no token is present.

**What we can do further:** token refresh, token expiry checks, or OAuth flows. The backend issues a static JWT on login.

### HTTP

`HttpClient` is used for all API calls via `VoiceNotesApi` and `AuthApi` services. Auth headers are attached per-request from `AuthService.getToken()` rather than via an interceptor — kept simple given there is only one authenticated service.

**What I could have used alterantively:** An `HttpInterceptor` would be cleaner if there were multiple services or header variants. But actually it will be too much for an assignment.

### Audio recording

`MediaRecorder` API captures audio in `audio/webm` chunks (250 ms timeslices). On stop, chunks are assembled into a single `Blob` and a preview `<audio>` element is created via `URL.createObjectURL`.

Blob URLs are revoked on discard and on component destroy to avoid memory leaks.

### Audio playback

Fetched audio blobs are cached in a `Map<noteId, objectUrl>` inside `VoiceNotesListComponent`. Replaying the same note skips the network request and plays from the cached URL. All cached object URLs are revoked on `ngOnDestroy`.

### Deployment -> 

**This is where I spent 5-6 hours. Beyond my expectation. As I was facing some issues with AWS, so went for GCP (Google Cloud Platform) and as I was new to it, I spent most hours learning it. Bad decision, I agree. But in API README.md I have explained it more.**

- **Container:** Multi-stage Docker build — Node 22 Alpine compiles the app, nginx 1.27 Alpine serves the static output on port 8080.
- **nginx config:** SPA fallback (`try_files $uri $uri/ /index.html`) so Angular's client-side router works on direct URL navigation. Static assets get a `1y` cache header.
- **Service Worker:** `@angular/service-worker` is registered in production for offline caching of the app shell.
- **CORS:** The .NET API's `Cors:AllowedOrigins` is configured via Cloud Run env vars to allow both the stable Cloud Run URL and the `localhost:4200` dev origin.

---

## Libraries and services used

| Library / Service | Why | Alternative |
|---|---|---|
| **Angular 21** | I was well versed with Angular. | React + hand-rolled routing/DI |
| **Angular Signals** | I came to know about these recently, so thought of trying it. But apart from this it provides fine-grained reactivity without RxJS for local component state | NgRx, BehaviorSubject |
| **Vitest** | Angular 21's default test runner (replaces Karma/Jest); fast, no browser required | Jest (requires additional transform setup) which was overhead for an assignment prohject |
| **Angular TestBed** | Official Angular unit test harness for component + DI testing | Shallow render libraries |
| **`@angular/service-worker`** | PWA offline support and app-shell caching with zero custom code | Workbox |
| **Google Cloud Run** | Got free credits :P. Though serverless container hosting| Firebase Hosting -> But due to backend constraints of integrating speech to text model went with GCP|
| **MediaRecorder API** | Native browser API for microphone capture — no third-party library needed | `recordrtc`, `opus-media-recorder` |
| **Permissions API** | Queries mic permission state without triggering a browser prompt | `try/catch` around `getUserMedia` only |

---

## Assumptions and exclusions

### Assumptions

- One user per session — auth is username/password with a static JWT; no multi-tenant isolation. As it would have required complimentary implementation in API. 
- Audio quality: `audio/webm` is recorded without codec constraints. Playback relies on the browser's native decoder.
- The API returns notes in reverse-chronological order. The list does not re-sort after edits.
- A newly saved note is prepended to the list client-side without re-fetching from the API. I would not have gone for this in production for consistencies.

### Excluded features

| Feature | Reason excluded | Risk if added later |
|---|---|---|
| **Pagination / infinite scroll** | Notes list fetches all notes in a single `GET /notes` call. Acceptable for this usecase of assignment. | At scale (thousands of notes), this becomes slow and expensive. The list component would need cursor-based pagination and the "prepend on save" client-side logic would need to account for page boundaries. I could have used libraries like PrimeNG and displayed a proper table.|
| **Search / filter** | No search UI or API endpoint. | Requires backend full-text search (e.g. Firestore, Elasticsearch) and debounced input handling on the frontend. |
| **Real-time updates** | No WebSocket or polling. Transcription for large audios can take time so better implementation would be starting a job and save the note. And then in the voice notes list we can show the transcription progress using polling (SignalR). Also the voice notes list only refreshes on load or manual Refresh click. | Concurrent users editing the same account would not see each other's changes. Would require SSE or WebSockets. |
| **Token refresh / expiry** | JWT is accepted until the backend rejects it; no expiry check or refresh flow. | Long sessions will silently fail API calls. Needs a 401 interceptor and refresh token endpoint. |
| **Error retry** | API errors show an error message only; no automatic retry with back-off. | Transient network failures require a manual page reload. `RxJS retry()` or `retryWhen()` would help. |
| **Accessibility (full)** | Basic `aria-label` attributes are present but no keyboard trap management in the modal, no focus restoration after close. | Screen reader users cannot fully operate the edit modal. |
| **E2E tests** | Only unit tests are written. Angular CLI scaffolds `ng e2e` but no framework was configured. | Playwright or Cypress would be needed for full flow coverage (record → transcribe → save → playback). |
| **Audio format negotiation** | `audio/webm` is hardcoded. Safari on iOS records in a different format (`audio/mp4`). | Playback of notes recorded on one browser may fail on another. `MediaRecorder.isTypeSupported()` should be used to select a format at runtime. |

---

## Project structure

```
src/
  app/
    api/
      auth-api.service.ts       — login endpoint
      voice-notes-api.service.ts — notes CRUD + audio endpoints
    api.ts                      — barrel re-export
    auth.guard.ts               — route guard
    auth.service.ts             — JWT token + user signal
    landing/                    — login page component
    main/                       — shell: wires recorder ↔ list
    recorder/                   — mic capture, transcription, save
    voice-notes-list/           — notes list, playback, edit, delete
  environments/
    environment.ts              — apiBaseUrl (localhost)
    environment.production.ts   — apiBaseUrl (Cloud Run)
  styles.scss                   — design tokens, shared component styles
Dockerfile                      — multi-stage build (Node → nginx)
nginx.conf                      — SPA config, port 8080
deploy.sh                       — Cloud Run deploy script
```
