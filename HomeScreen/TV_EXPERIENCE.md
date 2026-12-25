# TV experience and performance

Implemented in source October 22, 2026. Native changes require a new Android app
build; JavaScript updates alone do not add the new native functions. Physical-TV
verification and before/after performance measurements remain required. Source
inspiration and licensing are recorded in [third-party notices](THIRD_PARTY_NOTICES.md).

## App discovery and background work

The native app catalog caches installed-app labels and 160×90 artwork in process
memory. Ordinary returns from another app reuse it. Package install, update,
removal, and enabled-state broadcasts invalidate the snapshot; several broadcasts
while covered lead to one rebuild on return. Foreground updates are coalesced for
150 ms. A change arriving during discovery remains invalidated for the next read.
Settings → Apps → Refresh bypasses the cache, including for changed labels or OEMs
that miss broadcasts. A new process starts with an empty catalog. Favorites remain
keyed by package name, including while an app is temporarily unavailable.

The dashboard clock updates at minute boundaries and at registered poll closing
times, and catches up immediately on resume. It has no background timer. Favorites and appearance polling skip
background/inactive work; favorite preferences refresh on resume. The dashboard
summary's existing foreground-aware refresh/cache behavior is retained.

## Focus and motion

Dashboard widgets, favorite apps, and Settings register stable focus
IDs with screen-local memory. The dashboard stays mounted beneath ambient mode,
preserving measurements and state while disabling focus/accessibility on its controls.
Closing a detail panel, waking from ambient mode,
or returning from another app restores the selected ID after the next layout
commit. Removed items fall back to a neighboring registered entry. Detail controls
do not overwrite the dashboard return target. This does not introduce global
remote interception or system Home-button remapping.

The October 23 ambient wake fix adds a focusable native surface over ambient
content. It handles the four arrows and Select/Enter locally, consumes both
halves of the press, then returns focus to the saved dashboard entry. It requests
focus again when the Settings modal's window finishes closing. Back retains the
existing app handler; system and media keys keep their normal routing. Native
TV-event key releases and focus/blur events do not reset the idle timer or dismiss
a newly opened preview. This requires rebuilding/installing the TV APK because
the existing local module now exports `AmbientWakeView`.

Settings → Accessibility → Motion offers **Use device setting** and **Reduce motion**.
It is saved on this TV, independently of account appearance. The system setting
is observed through Android accessibility or the browser's reduced-motion media
query. Reduced motion removes control zoom/parallax, long modal fades, ambient
photo pan/zoom, and plasma movement. Photos and information still rotate; the
ambient information block changes corner every 90 seconds to avoid keeping it in
one position. Ambient animation loops and timers stop when backgrounded.

## Ready-made layouts

Settings → **Layout** offers three row layouts and six grid layouts: Calendar wall,
Photo first, Movie night, Kitchen, Side panel and Morning paper. A layout moves cards
and hides the ones it leaves out. Colors, fonts, photos and card styles stay the same.
**My arrangement** returns to your own card places; it is kept until the app restarts.
For longer, save the design on the companion site first.

## Activity

Activity is left out of version 1. Builds without `EXPO_PUBLIC_ACTIVITY_ENABLED=true`
hide activity cards, the People section and the ambient activity option, and never ask
for shared activity. A saved design keeps its activity cards until its layout or cards
are edited, so they return when Activity does.

## Themes, fonts and card looks

Settings → **Themes** sets the colors, font, card look and background in one step
without touching the layout. **Colors** changes the card look and corners on their own,
and **Fonts & reading** has the fonts. The TV loads only the font in use. See the
[appearance contract](../server/pairing-web/DASHBOARD_LAYOUT.md) before adding a theme.

## Time, units and leaving the app

Settings → Device → **Time and units** offers Automatic, 12-hour or 24-hour, and
Automatic, °F/miles or °C/kilometers. Automatic follows the device region; the
United Kingdom gets °C with miles. The choice is saved on this TV. Feeds and saved
snapshots stay in °F, mph, km and 12-hour text; `DashboardContext` and
`PeopleContext` convert a display copy, so cards must not convert values again.
Celsius is converted from the feed's whole °F and can differ by one degree.

On the dashboard, Back asks before leaving and a second Back exits. Select keeps
the app open. Home always goes to the TV's own launcher.

## TV controls

Open **Settings → Device** for TV controls. It shows
Wi-Fi/Ethernet/offline status, Network settings and Android settings shortcuts,
and visible passthrough inputs reported by Android's `TvInputManager`, using custom
input names when available. Devices with no reported inputs show no input list.
Use **Refresh TV status** after connecting a source; status also refreshes after
returning from system settings. Firmware that does not expose standard controls
may require the remote's Settings/Input button. No SSID/location permission or
vendor-specific service invocation is added.

## Verification

From `HomeScreen`:

```powershell
npm run typecheck
npm test
npm run test:experience
# Browser checks need Playwright and Chromium (as with the other browser fixtures).
npm run test:experience:browser
```

Native cache regression tests, with the Android SDK and JDK configured:

```powershell
cd android
.\gradlew.bat :tv-watch-next:testDebugUnitTest
```

October 22 verification: TV TypeScript checks, all 102 default unit tests,
5 focus/motion browser checks, 27 existing settings browser checks, 4 native cache
unit tests, native Kotlin compilation, Android Metro/Hermes export, and the
benchmark's dry run passed. Browser checks used installed Chrome with bundled
Playwright. They do not establish native TV focus behavior or a hardware speedup.

Later that evening, five passes per build were completed on a Sony BRAVIA VU1
(Android 11), and the header shortcut was removed and verified on the TV. Results,
the resume-timing correction, and outstanding hardware checks are in the
[dated benchmark report](../docs/reviews/tv-benchmark-2026-10-22.md). TV TypeScript
checks and all 112 current unit tests passed. Frame-timing results are mixed;
an overall speedup has not been established.

On a physical TV, verify return focus after an app launch, a detail panel, Android
settings, and ambient mode. Also remove/reorder the focused widget through the
companion. Install/update/disable an app while another app is foregrounded, then
return and confirm the app list is current. Check both motion choices, the OS's
animation setting, input naming/switching, and devices without HDMI inputs.

October 25 current-build Sony verification passed install, label/artwork update,
disable, re-enable and removal with a temporary unselected fixture while Android
Settings covered HomeScreen. The same dashboard process updated its Apps list
without manual Refresh; the fixture was removed and the original visible grid
and focus restored. See the [package-change report](../docs/reviews/tv-package-changes-2026-10-25.md).
Other OEMs, selected-favorite unavailability and remaining baseline checks are
still unverified.

The [October 25 motion pass](../docs/reviews/tv-motion-2026-10-25.md) confirmed
reduced card zoom, sampled static plasma for the explicit app preference and
the Android transition-animation setting, and live stop/resume in the same
process. The original My photos backdrop, Use device setting and Android values
were restored. These samples do not establish frame smoothness, complete
photo/detail rotation, TalkBack/audio or support on other OEMs.

For a USB install, the [remote-only smoke test](TV_TEST_CHECKLIST.md) is the first
step. It also records the checked APK identity and keeps actual TV results separate
from local build verification.

## Repeatable device benchmark

Use the same TV, firmware, account, layout, wallpaper, motion preference and release
build mode for both revisions. Close dialogs, start on the dashboard, let content
settle, then run five repetitions per revision. Connect with the normal ADB
workflow in [RELEASE.md](RELEASE.md) first. The script requires an explicit device
and does not install builds or change the default launcher.

```powershell
node scripts/benchmark-tv.cjs --help
node scripts/benchmark-tv.cjs --serial 192.168.1.103:5555 --label before --build-id OLD_COMMIT --runs 5
# Install the comparison build using the release guide, then repeat:
node scripts/benchmark-tv.cjs --serial 192.168.1.103:5555 --label after --build-id NEW_COMMIT --runs 5
```

Optional `--adb` selects the executable, `--component` selects an activity within
`--package`, and `--out` selects a result directory. `--dry-run` prints the planned
ADB commands without contacting the TV. The real run force-stops HomeScreen for
cold launches, opens Android Settings for resume measurements, and sends a fixed
sequence of arrow keys. Do not run it during normal household use.

Results are timestamped JSON in `artifacts/tv-benchmarks` relative to the working
directory. Compare all repetitions, including outliers. The records contain model,
Android/firmware, Android activity launch/wait times, navigation frame percentiles,
Android's jank counts, and final process PSS memory. Unavailable metrics are null.
Raw dumps and other apps' process lists are not saved.

New schema-2 recordings also save the scenario's exact delays/key sequence,
component, and installed app version/debuggable flag. `--build-id` is an
operator-supplied source label, not an independently verified installed commit.
Older schema-1 recordings remain readable by the comparison tool.

Compare the two result files without contacting the TV:

```powershell
node scripts/compare-tv-benchmarks.cjs "artifacts/tv-benchmarks/before-TIMESTAMP.json" "artifacts/tv-benchmarks/after-TIMESTAMP.json"
# Save a reviewable report, refusing to replace an existing file:
node scripts/compare-tv-benchmarks.cjs "before.json" "after.json" --out "comparison.md"
# Machine-readable summary:
node scripts/compare-tv-benchmarks.cjs "before.json" "after.json" --format json
```

The report shows medians, signed changes, valid sample counts, retained outliers
above twice the median, frame-weighted jank, and the final PSS snapshot. Its frame
p50/p95 rows are medians of per-run percentiles, not pooled percentiles. Jank delta
is in percentage points. Missing values stay missing and percentage changes from
a zero baseline are omitted. Known model/Android/firmware, package, scenario, or
debuggable-mode mismatches stop comparison; missing legacy metadata is called out.
The operator still needs to use the same TV, layout, data, wallpaper and motion
setting. These small samples do not establish statistical significance.

The comparison follow-up passed all 111 default unit tests, including 9 report
regressions covering outliers, weighted jank, missing/zero metrics, metadata
mismatches, legacy data, installed-app metadata, file handling and CLI output.
The schema-2 benchmark dry run passed. No new TV app build is needed for these
desktop tooling changes.

Cold launch uses Android `TotalTime`; resume comparison uses `WaitTime`. The
Sony BRAVIA Android 11 test repeats cold `TotalTime` values when an existing
activity resumes, so those values must not be presented as fresh resume timings.
`WaitTime` measures the activity-manager command wait, not first-frame readiness.

Android launch timing measures activity startup, not first populated dashboard
content. Frame duration measures drawing, not key-to-focus latency. The frame ring
buffer is only a sample, while Android's total/janky frame counters can cover a
larger window. This initial harness does not measure idle CPU or provide Perfetto
traces. Supplement it with Android tracing when investigating a specific stall;
do not infer a speedup from source changes or browser results alone.
