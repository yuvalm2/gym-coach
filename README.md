# Gym Coach

A local-first **mobile PWA** that plans and tracks machine-based gym workouts across multiple gyms.

It separates three things:
- **Muscles** — a fixed taxonomy.
- **Exercises/machines** — each mapped to primary/secondary muscles, with *complexity* and *joint-load* tags plus safety *mitigation cues*.
- **Gyms** — each holds the subset of machines actually available there.

Your **plan targets muscles, not machines**. At workout time you pick a gym and the app resolves each
movement-pattern slot to an *available* machine there, **rotating** away from what you used last visit —
filtered to your joint-care and complexity limits, and occasionally introducing a new joint-friendly option.

## Run it

It's a no-build static PWA. Serve the folder over HTTP (a service worker needs `https` or `localhost`):

```bash
cd C:\code\gym-coach
python -m http.server 8000
```

Then open **http://localhost:8000** on your computer.

## Install on your phone

**Live deployment: <https://yuvalm2.github.io/gym-coach/>** — deploying an update is just
`git push` (GitHub Pages rebuilds in ~1 minute; the network-first service worker picks the
new version up on the next online launch).

A real install (standalone window + offline) requires a **secure origin**: `localhost` or any
HTTPS host. Over plain-HTTP LAN IP the app only runs as a browser tab — no service worker,
no install prompt. On the HTTPS URL above:

- **Android Chrome**: menu → *Add to Home screen → Install*.
- **iOS Safari**: share sheet → *Add to Home Screen*.

Workout data lives in IndexedDB **per origin** — settle on the long-term URL before logging
history, or move it later with Profile → Export/Import (or turn on Cloud sync, below).

Updates: the service worker is network-first, so any deployed change is picked up on the next
online launch; offline it falls back to the cached app (worst case after a 3 s timeout).

## Cloud sync (optional)

Sign in with Google (Profile → **Cloud sync**) to keep gyms, workout history, custom machines
and settings in sync across phones and computers. It's off until `firebase-config.js` holds a
Firebase web config; without it the app is purely local, exactly as before.

How it works ([sync.js](sync.js)):
- **IndexedDB stays primary** — the app opens and logs fully offline; Firestore is a per-user
  mirror at `users/{uid}/…`. The Firebase SDK is loaded on demand from gstatic, only when configured.
- Every synced record carries `updatedAt`; merging is **last-write-wins per record**, deletes are
  tombstones. On each start a full two-way reconcile runs against the server snapshot (offline
  cache snapshots are ignored, so an offline start can't overwrite newer cloud data); after that,
  changes flow live both ways. The workout-rotation counter never goes backwards on merge.
- **Stays on the device:** exercise photos, the Anthropic API key, the current gym, and unsaved
  in-progress sets (only *Finish & save* creates a synced session).
- Status: a ☁ tag next to the gym picker (Synced / Offline · N waiting / Sync error) and the
  Profile card (account, last sync, counts, Sync now, Sign out).

One-time setup (Firebase **Spark** = free plan):
1. <https://console.firebase.google.com> → **Add project**.
2. **Build → Authentication → Get started → Sign-in method → Google → Enable**.
3. **Authentication → Settings → Authorized domains → Add** `yuvalm2.github.io`
   (`localhost` is there by default).
4. **Build → Firestore Database → Create database** (Standard edition, production mode, nearest location) →
   **Rules** tab → paste [firestore.rules](firestore.rules) → **Publish**.
5. **Project settings → Your apps → Web (`</>`)** → register → copy the `firebaseConfig`
   object into [firebase-config.js](firebase-config.js) → `git push`.

The config values are not secrets; access is enforced by the rules: only Google accounts on
the `allowedEmails()` list can sync, each limited to its own data. To let someone else in, add
their email there and publish the rules. Anyone else who signs in gets a "Sync error" and stays
local-only.

## Screens

- **Today** — pick a gym → generated session (supersets/finisher tuned to your goal) → log sets/reps/weight → *Finish & save*. Tap **↻ swap** to cycle alternatives. Each exercise shows a machine illustration and its muscles; tap **ⓘ Guide** for a detailed drawing, the muscles worked (primary/secondary), and how-to / efficiency / safety notes — or attach your own photo. Tap any muscle name for a body-map tooltip. A **muscle-coverage** map fills in as you log: green = worked this visit, amber = in the plan but not yet, grey = not in today's plan.
- **Gyms** — add a gym (pre-filled with common machines), tick what's available, ★ favourite / 🚫 avoid any exercise, add a custom machine — or **photograph one**: *Add by photo* sends the picture to Claude, which matches it against the catalog or drafts a fully tagged entry (muscles, complexity, joint load + mitigation cue) for you to review and accept.
- **History** — past sessions, expandable.
- **Profile** — goal *(configurable)*, days/week, variety, joint handling, knee/back/shoulder care, complexity. Export/Import a JSON backup (photos excluded). Holds your **Anthropic API key** for photo ID — stored only in this device's IndexedDB, sent only to api.anthropic.com (browser-direct, no middle server).

## Default profile (all editable in-app)

The app ships tuned for cautious machine-based training: weight loss / conditioning · 3 days/week · gradual variety · joint-friendly + cues · knee & lower-back care · avoid complex lifts.

## Files

| File | Role |
|------|------|
| `index.html` | App shell + bottom nav |
| `styles.css` | Mobile-first dark theme |
| `db.js` | IndexedDB wrapper (meta / gyms / sessions / exercises); `updatedAt` stamps + tombstones for sync |
| `sync.js` | Optional cloud sync — Google sign-in + Firestore mirror, last-write-wins reconcile |
| `firebase-config.js` | Firebase web config (`null` = sync off) |
| `firestore.rules` | Firestore security rules (per-user access) |
| `library.js` | Built-in tagged exercise catalog (`MUSCLES`, `PATTERNS`, `LIBRARY`) |
| `engine.js` | Goal presets, day templates, session generator |
| `identify.js` | Photo → machine ID via the Claude API (`claude-opus-4-8`, strict-JSON output; SDK loaded on demand from jsDelivr) |
| `art.js` | Inline SVG visuals: per-machine line icons + detailed illustrations, and the front/back muscle body-map (highlight, primary/secondary, coverage) |
| `guide.js` | Per-exercise instructions — how-to / efficiency / injury-prevention |
| `app.js` | UI, state, event wiring |
| `sw.js` | Offline cache (network-first with cache fallback) |
| `tools/make_icons.py` | Regenerates the icon set (stdlib only) |

## Tests

The pure workout engine ([engine.js](engine.js)) has unit tests using the
built-in Node test runner (no dependencies):

```bash
node --test
```

They cover day-template selection and fallback, joint-care/complexity filtering,
machine rotation (never-used beats recently-used), gym availability, and
superset block building. A second suite ([tests/content.test.js](tests/content.test.js))
guards the content: every machine has a line icon, a detailed illustration and a
per-exercise guide, and every muscle has a body-map region. A third
([tests/sync.test.js](tests/sync.test.js)) covers the sync merge rules (last-write-wins,
tombstones, device-only fields, rotation counter). CI runs them on every
push/PR via [.github/workflows/tests.yml](.github/workflows/tests.yml).

## Roadmap

- Progress charts; rest timer; weekly volume per muscle.
- Sync photos (needs blob storage) and the in-progress workout.
