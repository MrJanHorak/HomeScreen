# Smart TV Dashboard - Firebase Cloud Functions Backend

This backend provides dashboard data for the Smart TV React Native client, integrating **Google Calendar**, **Google Tasks**, **Google Fit**, **OpenWeatherMap**, and an optional **Google Sheets** dinner plan. The summary reads a ten-minute Firestore cache first and awaits cache writes on a miss. Shared weather has its own cache per city: current conditions for 30 minutes and the forecast for 60. Summary cache hits recheck it so the two TTLs do not compound. See [security and retention setup](../SECURITY.md) for rules, TTL, and account controls.

Weather uses the free current and five-day/three-hour endpoints in Fahrenheit. The saved default city query takes precedence over legacy coordinates. `high` and `low` are emitted only with `highLowPeriod: "rest_of_day"`, using future samples on the location's current calendar date; they are not full-day observed extrema. Extended daily ranges aggregate future three-hour samples. `observedAt` is the provider's observation timestamp, `fetchedAt` is our fetch time, and `resolvedLocation` contains the provider's returned name, country and coordinates. City strings and legacy city objects share a versioned cache key, and simultaneous requests within one Functions instance share an upstream fetch. Forecast failures preserve current conditions and the forecast already known, and are retried after ten minutes.

A city that is watched all day costs at most 72 OpenWeather calls (48 current, 24 forecast), however many homes share it. When OpenWeather fails or its limit is reached, `services/metNorway.ts` supplies the forecast instead, and OpenWeather is tried again once that answer expires. The backup needs coordinates, so it works only for cities OpenWeather has found before (kept for a week) or locations saved with coordinates. Set `MET_USER_AGENT` if the contact address in its default identification stops being public. `provider` names the source, and clients must credit it. If both fail, conditions up to three hours old are returned with their original times.

Updated TVs preload all secondary saved cities and ask for them every ten minutes while foregrounded (the shared cache answers most of these), increasing the interval for large lists to leave headroom in the 60-lookups/hour application quota. Selecting a tab reuses those results. The UI preserves newer usable observations when an older summary or failed lookup arrives and displays observation time in the weather location's local time. Both the Functions changes and a new TV build are needed for the complete behavior; old cached H/L values are hidden by the updated TV until refreshed.

The [October 5 security review](../SECURITY_REVIEW.md) records source fixes and
remaining release gates. Unmanaged legacy TV sessions now fail with `401` and must
pair again; installation-key migration is removed. Only a Google browser owner can
authorize another TV. Account controls cancel pending consent and obsolete writes,
and deleting an account requires a Google sign-in within five minutes.

---

## 🏗 Architecture & Features

```
server/functions/src/
├── index.ts                     # Main entrypoint exporting Cloud Functions (v2)
├── authDevice.ts                # TV device-code request and polling
├── getDashboardSummary.ts       # Unified dashboard endpoint (Calendar, Tasks, Fit, Weather, Meals)
├── executeAction.ts             # TV remote quick actions (e.g. complete task, update preferences)
├── syncUserData.ts              # Authenticated on-demand sync and Firestore caching
├── getLocationWeather.ts       # Weather for a selected city
├── googlePairing.ts             # Google OAuth flows for TV, Photos, and Meals
├── googlePhotosPicker.ts        # Select and save up to eight Google Photos
├── accountSecurity.ts           # Disconnect data, revoke sessions, delete account
├── mealSheetConfig.ts           # Connect or disconnect a meal Sheet
├── userAppearance.ts            # Read and save dashboard appearance
├── guestContent.ts             # Weather and built-in headlines for a TV with no account
├── calendarLinks.ts            # Add, rename and remove calendars published by link
├── linkedDevices.ts             # Owner TV list/name/revocation and TV self-disconnect
├── services/
│   ├── googleAuth.ts            # OAuth2Client setup & token refresh handling
│   ├── calendarLinks.ts         # Encrypted calendar addresses, 30-minute event cache, outage fallback
│   ├── icsCalendar.ts           # iCalendar parsing: repeats, exceptions and time zones
│   ├── googleCalendar.ts        # Google Calendar API (today and 14 upcoming days)
│   ├── googleFit.ts             # Google Fitness API (daily steps, distance, calories)
│   ├── googleTasks.ts           # Google Tasks API (active tasks & task completion)
│   ├── mealSheet.ts             # Google Sheets dinner-plan reader
│   └── weatherService.ts        # OpenWeatherMap API (current weather + forecast) and the shared cache
│   └── metNorway.ts             # Backup forecast when OpenWeather fails
├── utils/
│   ├── crypto.ts                # AES-256-GCM encryption/decryption for OAuth refresh tokens
│   ├── dashboardLayout.ts       # Pure shared grid contract and geometry
│   ├── cardStyle.ts             # Pure per-card surface validation and contrast helpers
│   └── db.ts                    # Firestore database helpers (users, cache, device codes)
└── types/
    └── index.ts                 # Strongly-typed TypeScript interfaces
```

---

## 🚀 Cloud Function Endpoints

### 1. `getDashboardSummary` (`GET`)
Aggregates Calendar events, Tasks, Fitness activity, local Weather, and optional Meals in parallel using `Promise.allSettled`. An upstream failure can leave the other cards available.
- **Header**: `Authorization: Bearer <Firebase_ID_Token>`. The verified token determines the UID.

- **Response**:
  ```json
  {
    "schedule": [
      { "id": "...", "title": "Team Standup", "time": "9:00 AM", "endTime": "9:30 AM", "category": "work", "color": "blue" }
    ],
    "tasks": [
      { "id": "...", "title": "Review PR", "due": "Sep 28", "completed": false }
    ],
    "health": {
      "steps": 7800,
      "stepGoal": 10000,
      "distance": 6.2,
      "distanceGoal": 8,
      "calories": 428,
      "activeMinutes": 74,
      "progress": 0.78
    },
    "weather": {
      "temp": "72°",
      "condition": "Clear",
      "feelsLike": 70,
      "humidity": 54,
      "windSpeed": 4,
      "windDirection": "NW",
      "high": 78,
      "low": 61,
      "highLowPeriod": "rest_of_day",
      "forecast": []
    },
    "upcomingEvents": [],
    "meals": { "status": "not_connected", "items": [] },
    "updatedAt": "2026-09-28T20:00:00.000Z"
  }
  ```

Calendar occurrences also include `date` (YYYY-MM-DD), `startMs`/`endMs` (absolute
Unix milliseconds), `allDay`, and the response's `timeZone`. Windows are clipped
to each occupied calendar day, so overnight events have separate day occurrences
and all-day events honor daylight saving boundaries. Updated TVs use these
optional fields with their device clock for scheduled in-progress status and
preview expiration, retaining the full fetched day in details. Old clients ignore
them; cached older summaries keep legacy behavior until the normal cache refresh.
Deploy updated Functions and TV code to enable this behavior.

### 2. `authDevice` (`POST`)
Implements TV device code authentication (RFC 8628 style pairing flow):
- `POST /authDevice?action=request-code`: Generates a displayed 6-character code and a private `pollSecret`. Keep the secret on the TV only.
- `POST /authDevice?action=poll` (body: `{ code, pollSecret }`): TV polls until authorization and receives a one-time custom token.

### 3. `beginGoogleLink` (`POST`), `googleServices` and `googleOAuthCallback` (`GET`)
The pairing site sends the displayed code to `beginGoogleLink` with the signed-in owner's Firebase ID token. The TV is linked at once and the reply is `{ "connected": true }`; no Google permission is requested.

Google Calendar and Tasks each ask for their own permission when someone adds them. `GET /googleServices` returns `{ "services": { "calendar": true, "tasks": false } }`. `POST` with `{ "action": "connect", "service": "calendar" }` creates a one-time OAuth state and PKCE challenge and returns a Google consent URL; `disconnect` forgets that service only. Google returns to `googleOAuthCallback`, which exchanges the code, checks that the Google account matches the Firebase user, confirms the permission was really granted and stores encrypted tokens for that service. Activity is a third service only while `ACTIVITY_ENABLED=true`. Accounts paired earlier hold one shared set of tokens, which keeps working for whatever it covered.

### 4. `executeAction` (`POST`)
Handles actions triggered by the TV remote:
- Requires `Authorization: Bearer <Firebase_ID_Token>`; the verified token determines the UID.
- Complete a task:
  ```json
  {
    "action": "completeTask",
    "payload": { "taskId": "..." }
  }
  ```
- Update user preferences:
  ```json
  {
    "action": "updatePreferences",
    "payload": { "stepGoal": 12000, "weatherCity": "San Francisco" }
  }
  ```

### 5. `syncUserData` (`POST`)
Requires `Authorization: Bearer <Firebase_ID_Token>` and updates the verified user's dashboard cache on demand. The current code does not schedule this function.

### 6. Weather, appearance, meals, and photos

- `GET /getLocationWeather?city=...` returns live weather for a saved city.
- `GET /guestContent?city=...` and `POST /guestContent` with `{urls}` serve a TV that has no account. They need no sign-in, so feeds are limited to the built-in list, each network address gets 240 requests an hour, and all guest TVs together get 2,000 weather lookups a day beyond the shared cache.
- `GET /userPreferences` returns only saved cities, active city ID, activity targets, a settings revision, and whether cities are stored. `PUT` accepts `{preferences, expectedUpdatedAtMs}` with one default city and an active ID in the saved list. It replaces legacy coordinates with the chosen default city and invalidates dashboard weather cache. Stale writes return `409`. Updated TVs and the companion share this endpoint.
- `GET` and `PUT /deviceApps?id=...` let the Google account owner read and save per-TV favorite app visibility and ordered packages with revision checks. Managed TV tokens use `?current=1` and can access only their own device record. Only a TV may report its installed `{packageName, label}` inventory and initial local preferences. Inventory refresh preserves existing companion preferences. Reads return no app icons or Google credentials.
- `GET /userAppearance` also returns `photoUpdatedAtMs`, the latest gallery/background revision. Updated TVs compare this small value and fetch saved photos only when it changes. `googlePhotosPicker?action=create` returns a session ID; companion polls supply it with `action=poll&sessionId=...`. `POST` with `action=choose` and `{photoId}` sets a saved gallery image as background. Photo downloads commit only if the picker session is still current.
- `GET` and `PUT /userAppearance` read and save the signed-in user's palette, background, layout, card, ambient settings, and optional version-1 free layout grid. `GET` returns `{appearance, updatedAtMs, seededFromWeb}`. `PUT` accepts `{appearance, source?, expectedUpdatedAtMs?}` and returns `{updatedAtMs}`; a stale revision returns `409` without writing. Saves use a Firestore transaction and a monotonically increasing revision. The server validates the 12-by-6 grid, visible-card membership, minimum 3-by-2 sizes, bounds, and overlaps. `grid: null` selects automatic rows. A legacy client omitting `grid` preserves an existing grid, and incompatible visibility edits return `400`. The full card list remains the fallback for older TVs. See the [layout contract](../pairing-web/DASHBOARD_LAYOUT.md).
- `POST /beginGoogleMeals` starts incremental Google Sheets consent. `GET`, `PUT`, and `DELETE /mealSheetConfig` manage the selected Sheet. `PUT` accepts `{ "url": "https://docs.google.com/spreadsheets/d/..." }`, checks access and the Date/meal header, then stores the spreadsheet ID and title with an encrypted meal OAuth token. The dashboard response includes `meals.status` and dated `meals.items`.
- `POST /beginGooglePhotos` starts Google Photos Picker consent. `GET` and `POST /googlePhotosPicker?action=...` provide connection status, create or poll a picker session, and return saved background or gallery photos. The picker accepts up to eight photos.
- `GET /accountSecurity` returns connection flags without exposing Google credentials. `POST /accountSecurity` accepts `disconnectPhotos`, `disconnectGoogle`, `signOutEverywhere`, or `deleteAccount`. Both require the owner's Google browser sign-in; TV custom-token sessions cannot manage the account. Disconnect actions revoke all Firebase sessions and managed TV records so connected TVs clear old data. Account deletion removes nested Firestore user data and the Firebase Auth user.
- `GET /linkedDevices` lists the owner's managed TVs. `PUT` accepts `{id, name}` to rename one; `DELETE` accepts `{id}` to remove its access without revoking other sessions. These operations require Google browser sign-in. `GET /linkedDevices?current=1` returns the calling TV's name and canonical companion URL; `DELETE /linkedDevices?current=1` lets a TV remove its own session. IDs are server-issued custom-token claims, never client-supplied identity. Older TV tokens require re-pairing to gain individual device management.

These endpoints require a Firebase ID token, except for the public device-code request/poll and the OAuth callback. See the [TV app guide](../../HomeScreen/README.md) for the corresponding settings controls and screenshots and the [pairing site guide](../pairing-web/README.md) for meal setup.

Appearance also accepts optional `cardStyles`, a map keyed by the six existing
card IDs: `{meal: {backgroundColor: "#EFE5CE", opacity: 0.9}}`. Colors must be
six-digit hex values and opacity a finite number in `[0,1]`. Unknown card IDs or
style fields are rejected. Missing entries use the palette surface. An older
client omitting the map preserves stored styles; an explicit `{}` restores theme
surfaces. The TV applies surface opacity separately from content and chooses
themed foreground colors for the estimated composite. The companion reuses
authenticated Photos `background`/`gallery` reads to display saved images; no
additional scopes are needed for those reads. Optional `backgroundZoom` accepts
finite values in `[1,1.5]`; legacy saves preserve an existing zoom. Both clients
default missing zoom to `1.05` using the pure `utils/photoFraming.ts` contract.
No public image URL is introduced.

---

## Additional implemented endpoints

The dashboard summary includes optional `sources.calendar` and `sources.tasks`
records with `status` (`ok`, `unavailable`, `not_connected`) and a last-success
`updatedAt` when available. A failed provider retains its previous feed for at
most seven days without renewing that timestamp. A successful empty response
clears saved items; disconnected accounts do not reuse old feeds. Calendar list
or per-calendar read failures propagate to this status instead of returning a
successful empty agenda. Outage cache entries retry providers on the next request
under the existing quota rather than delaying recovery for ten minutes.
Deploy `getDashboardSummary` and `syncUserData` with the updated TV for the full
failure/freshness UI; the additive contract remains compatible with older clients.

The export manifest in [`src/index.ts`](src/index.ts) is authoritative. In addition to the endpoints above:

- `appearanceStudio` manages owner drafts, named designs, history, and revision checks; TV sessions can read saved designs only.
- `polls` manages owner templates/rounds; `pollFeed` serves TV summaries; `pollParticipant` handles public voting credentials and cookies. `pollRetention` is a scheduled daily archived-ballot cleanup, not a dashboard-sync trigger. See [Polls](../pairing-web/POLLS.md).
- `people` manages invitations/shares, `beginGoogleActivity` starts participant-only activity consent, and `peopleActivity` serves authorized activity summaries. See [People](../pairing-web/PEOPLE.md).
- `feeds` reads authenticated public HTTPS RSS/Atom sources with bounded parsing, private-network/redirect protection and per-account cached fallback. See [Feed widgets](../pairing-web/FEEDS.md), including `feedCache.expiresAt` TTL configuration.
- Appearance supports additive `widgetLayout` instances for built-ins, polls, people activity and feeds, and typed `reading` preferences; legacy cards/grid remain compatibility fields. Card styles also accept validated `useThemeSurface`, `borderWidth` (0–4) and integer `borderRadius` (0–32). See [layout contract](../pairing-web/DASHBOARD_LAYOUT.md).

The older directory tree and JSON example above illustrate core modules/data rather than enumerate every field/file. Polls and shared activity use separate feeds instead of the ten-minute dashboard summary cache.

## ⚙️ Google Cloud & API Configuration

1. In **[Google Cloud Console](https://console.cloud.google.com/)**:
   - Enable the following APIs:
     - **Google Calendar API**
     - **Google Tasks API**
     - **Fitness API**, only with `ACTIVITY_ENABLED=true`
     - **Google Sheets API** for optional meals
     - **Google Photos Picker API** for optional personal backgrounds
   - Create an **OAuth 2.0 Client ID** (Web application). Add the exact `GOOGLE_REDIRECT_URI` function URL as an authorized redirect URI.
   - Add scopes:
     - `https://www.googleapis.com/auth/calendar.readonly`
     - `https://www.googleapis.com/auth/tasks`
     - `https://www.googleapis.com/auth/fitness.activity.read` and `https://www.googleapis.com/auth/fitness.location.read`, only with `ACTIVITY_ENABLED=true`
     - `https://www.googleapis.com/auth/spreadsheets.readonly` for optional meals
     - `https://www.googleapis.com/auth/photospicker.mediaitems.readonly` for optional personal backgrounds
2. In **[OpenWeatherMap](https://openweathermap.org/api)**:
   - Create an API key.
   Activity is off by default. Without it, pairing asks only for Calendar and Tasks, the dashboard never contacts Google Fit, and activity invitations are closed. To use it, set `ACTIVITY_ENABLED=true` here, `EXPO_PUBLIC_ACTIVITY_ENABLED=true` for the TV build and `VITE_ACTIVITY_ENABLED=true` for the companion build.
3. Copy `.env.example` to `.env` in `server/functions`, then set `GOOGLE_CLIENT_ID`, `GOOGLE_REDIRECT_URI`, and `PAIRING_URL`. Provision the private values as Firebase function secrets:
   ```bash
   firebase functions:secrets:set GOOGLE_CLIENT_SECRET
   firebase functions:secrets:set OPENWEATHER_API_KEY
   firebase functions:secrets:set TOKEN_ENCRYPTION_KEY
   ```
4. For the 2nd gen `beginGoogleLink` function, grant its runtime service account **Service Account Token Creator** on the service account that signs Firebase custom tokens. Check the runtime account in your project; the existing deployment used `488478409476-compute@developer.gserviceaccount.com`. Grant the role on that service account resource rather than across the whole project. Without `iam.serviceAccounts.signBlob`, TV pairing fails when `auth.createCustomToken()` runs.

---

## 🛠 Local Development & Deployment

```bash
# In server/functions:
npm install
npm run build
npm run lint
npm test

# Run Firebase Emulators locally:
npm run serve

# Deploy to Google Cloud / Firebase:
npm run deploy
```
