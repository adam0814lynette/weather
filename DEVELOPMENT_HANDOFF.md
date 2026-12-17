# Wichita Weather — Development Handoff

This is the living technical guide for Wichita Weather. Update it whenever behavior, data sources, storage formats, dependencies, deployment steps, or the application version changes.

## Project status

- Current version: **1.9.0**
- Architecture: static client-side Progressive Web App (PWA)
- Default location: Wichita, Kansas (`37.6872, -97.3301`)
- Build system: none
- Backend: none
- Intended hosting: GitHub Pages or any static HTTPS server
- Primary weather source: U.S. National Weather Service
- Radar: external link to the official NWS radar viewer
- Pollen: external location-aware link to Pollen.com
- Location-search source: Open-Meteo Geocoding API

## Development approach

The app was developed as a progressively enhanced static website:

1. Establish a mobile-first layout around the official NWS forecast data.
2. Add current observations, hourly forecasts, daily forecasts, and active alerts.
3. Add PWA installation and last-successful-forecast caching.
4. Add location search, favorite locations, accessibility improvements, and offline feedback.
5. Evaluate an embedded latest-frame radar map, then defer it after public basemap providers introduced access restrictions.
6. Validate each feature in a phone-sized browser using live API responses.

The project deliberately avoids a framework and compilation step. HTML, CSS, and JavaScript can be edited directly and deployed as static files.

## File map

| File | Purpose |
| --- | --- |
| `index.html` | Page structure, accessible labels, controls, forecast sections, solar times, and the official radar action |
| `styles.css` | Responsive layout, weather-responsive palettes, contrast rules, cards, forecast details, and accessibility helpers |
| `app.js` | API requests, rendering, weather-palette selection, solar calculations, caching, geolocation, and user interactions |
| `frost.js` | Pure windshield-frost estimation and NWS grid interval lookup; also exported for Node checks |
| `frost.test.cjs` | Focused checks for frost estimation, data coverage, and interval handling |
| `sw.js` | Service worker for caching the local application shell |
| `manifest.webmanifest` | Installable PWA metadata and icons |
| `icon.svg` | Source application artwork |
| `icon-192.png` | Standard PWA installation icon |
| `icon-512.png` | Large PWA installation icon |
| `README.md` | User-facing overview, local setup, deployment, privacy, and limitations |
| `LICENSE` | MIT License |
| `DEVELOPMENT_HANDOFF.md` | This development and maintenance guide |

## Application startup

At the end of `app.js`, startup occurs in this order:

1. Set the online/offline indicator.
2. Prepare the location-aware official radar link.
3. Load weather for the saved location or Wichita if no location has been saved.
4. Calculate sunrise/sunset and apply the current weather palette.
5. Register the service worker when the page is served over HTTP or HTTPS.

The app should be served over HTTP during development. Opening `index.html` directly may display weather, but service workers and browser geolocation have restrictions on `file://` pages.

```sh
python3 -m http.server 8000 --directory wichita-weather
```

Open `http://localhost:8000`.

## Weather-data flow

`loadWeather(location)` coordinates the weather request sequence:

1. Call `https://api.weather.gov/points/{latitude},{longitude}`.
2. Read the returned URLs for the hourly forecast, daily forecast, observation stations, and issuing forecast office.
3. Request hourly forecast, daily forecast, active alerts, and observation-station data concurrently.
4. Request observations from up to five nearby stations and use the nearest report no more than two hours old.
5. Request forecast-office information when available.
6. Combine the responses into one local object.
7. Save the successful result to `localStorage`.
8. Render current and extended observations, precipitation chart, hourly cards, dated daily details, alerts, relative data age, and forecast-office information.

If nearby observations are unavailable or more than two hours old, the current-conditions card falls back to the first hourly forecast period and labels the value as a forecast estimate. This prevents a stalled station's technically “latest” report from appearing current all day.

### NWS endpoints in use

- Raw grid forecast: discovered through `forecastGridData`; supplies forecast dew point and sky-cover intervals for windshield frost. This optional request runs with the other forecasts; failure does not prevent the rest of the app from loading. Only these two layers are retained in the cached forecast's optional `frostGrid` field. Existing cached forecasts remain compatible.
- Point metadata: `https://api.weather.gov/points/{latitude},{longitude}`
- Active alerts: `https://api.weather.gov/alerts/active?point={latitude},{longitude}`
- Forecast, hourly, office, station-list, and observation URLs are discovered from point metadata rather than constructed manually.

This discovery-based approach follows the linked structure of the NWS API and avoids hard-coding a Weather Forecast Office grid point.

## Location handling

The initial location is defined by `DEFAULT_LOCATION` in `app.js`.

Users can change it in two ways:

- Search for a U.S. city or ZIP code through Open-Meteo's geocoding endpoint.
- Grant browser geolocation access through the target button.

Up to five locations can be saved as compact shortcuts. The Save location button toggles the current location in that list; each shortcut can be loaded or removed independently.

Search requests are restricted to `countryCode=US` because the NWS point-forecast service is intended for the United States and its territories.

When the location changes:

- `activeLocation` is updated.
- The location is saved locally.
- Weather data is reloaded.
- The official radar link updates to the selected coordinates.
- The Pollen.com link updates to a representative ZIP code for the selected location.
- The Refresh button continues to use the active location.

## Rendering behavior

### Current conditions

The current card uses the nearest fresh station observation when possible. `getFreshObservation()` checks up to five stations in distance order and rejects reports older than `MAX_OBSERVATION_AGE` (currently two hours). Temperature values from station observations are converted from Celsius to Fahrenheit. Heat index or wind chill is calculated locally when conditions meet the applicable thresholds; otherwise the displayed feels-like value is the air temperature.

The expandable More conditions panel displays dew point, visibility, barometric pressure, and reported wind gusts. Missing station measurements are labeled clearly rather than inferred from forecast data.

### Hourly forecast

The first 24 NWS hourly periods are displayed in a horizontally scrollable track. Each card includes time, a weather symbol, temperature, and precipitation probability.

A compact bar chart summarizes NWS precipitation probabilities for the next 12 hourly periods.

### Windshield frost

The customizable Windshield frost panel estimates Low, Moderate, or High frost potential for the night ending at the next sunrise, using the location's solar times and time zone. Once night has begun, only remaining forecast hours are evaluated; the window says so explicitly. After sunrise the panel switches to the next morning. It estimates formation, not whether previously formed frost will still be present at departure.

`frost.js` combines hourly temperature and wind with raw-grid dew point and sky cover. Grid values are selected from their ISO 8601 validity intervals, including multi-hour durations. Missing grid dew point may fall back to the same hour's forecast dew point or a dew point derived from forecast relative humidity; current station observations are never substituted for future moisture. Missing cloud or wind data yields an incomplete estimate.

The heuristic estimates glass temperature as air temperature minus up to 3°C of radiative cooling, reduced linearly by cloud fraction and by winds from 0 to 12 mph. It converts subzero dew point to frost point over ice. High means estimated glass at or below 0°C and within 0.5°C of the frost point (or colder); Moderate allows glass up to 1.5°C and a moisture gap up to 2°C. Other complete hours are Low. The overnight category is the highest hourly category. These thresholds are a planning heuristic, not an empirically calibrated probability or an NWS frost product. The scientific basis is explained in the [NWS dew and frost training material](https://www.weather.gov/source/zhu/ZHU_Training_Page/fog_stuff/Dew_Frost/Dew_Frost.htm); the specific cooling allowance and category thresholds are our implementation choices.

The panel shows the first contiguous elevated-risk window, forecast air-temperature low, conditions, and practical advice. A partial forecast can show Moderate or High with a missing-hours notice; it cannot claim Low without full remaining-night coverage. No usable data, solar times unavailable, or forecasts retrieved more than three hours ago show Estimate unavailable. Recent offline data are labeled as saved. Freezing rain, freezing drizzle, and sleet in overnight forecast text produce a separate icing message even if frost cannot be assessed.

Assumptions are exposed in About this estimate: an unheated vehicle under an open sky; trees, shelter, residual engine heat, and microclimates can change the result. The app does not predict frost thickness or melting time. Future validation against observed windshield frost could refine the thresholds.

### Daily forecast

The NWS day/night periods are paired into up to seven rows. Each row displays both the weekday and calendar date. Rows use native `<details>` and `<summary>` elements so they are clickable and keyboard accessible. Expanded content shows the detailed NWS forecast, precipitation probability, and wind.

### Alerts

Active alerts are rendered as expandable cards. Alert descriptions and instructions remain collapsed until selected.

### Weather symbols

`symbolFor()` maps forecast text to names in the custom futuristic monochrome SVG set. `weatherIcon()` turns that name into a reference to the corresponding symbol defined in the hidden SVG sprite near the beginning of `index.html`. The underlying forecast text remains available to assistive technologies and should be treated as authoritative; the icon is only a visual summary.

To customize an icon, edit its `<symbol id="wx-…">` paths in `index.html`. All icons use a `48 × 48` viewBox, inherit `currentColor`, and share stroke settings from `.wx-icon` in `styles.css`. To change condition matching, edit the ordered checks inside `symbolFor()` in `app.js`. More specific conditions must remain above broad conditions such as clouds. New symbols should preserve the nearby textual forecast and screen-reader labels.

## Sunrise, sunset, and weather palettes

`solarTimes()` calculates civil dawn, sunrise, sunset, and civil dusk locally from the selected coordinates and the location time zone returned by the NWS `/points` endpoint. It uses the NOAA solar-equation approach, including the standard 90.833° sunrise/sunset zenith and 96° civil-twilight zenith. No additional network service is required.

`moonData()` estimates the lunar phase from a known new-moon epoch and the mean 29.53058867-day synodic month. The phase label and illumination percentage are approximate and intended for general weather-planning information rather than astronomical ephemeris work.

`weatherPalette()` selects one of these palettes from current conditions and solar time:

- `clear-day`: pale blue and white
- `golden`: peach, coral, and lavender within 75 minutes of sunrise or sunset
- `cloudy` / `fog`: silver-gray and white
- `rain`: cool blue-gray
- `snow`: icy cyan and white
- `storm`: dark slate with light typography
- `night`: deep navy with light typography

Each palette defines its own primary text, secondary text, links, borders, cards, control text, and alert text through CSS custom properties. Do not add fixed dark or light text colors to general components; use `var(--ink)`, `var(--muted)`, `var(--blue)`, or `var(--button-ink)` so contrast follows the active palette.

## Radar status

Embedded radar is currently deferred. Earlier versions combined NOAA's public MRMS WMS radar layer with third-party basemap tiles, but the unauthenticated basemap services produced access-block and API-key errors in real deployments. Version 1.2.2 removed Leaflet and all embedded tile requests. Version 1.3.0 adds a prominent official NWS radar action near the top of the forecast.

`radarURL(location)` generates the NWS viewer's versioned, Base64-encoded settings object. The `weather` agenda receives the active longitude and latitude as both its center and location, uses regional zoom level 7, and selects quality-controlled base reflectivity. `updateRadarLink()` refreshes the destination and location label whenever the forecast location changes.

If embedded radar is revisited, use a basemap provider with explicit terms for the expected traffic and a supported authentication method. Do not place a private API key directly in this static client.

## Pollen link

The app does not copy or embed Pollen.com forecast data. `updatePollenLink()` creates a direct link in the form `https://www.pollen.com/forecast/current/pollen/{ZIP}`. Wichita defaults to `67202`. Search results reuse the selected ZIP when one was entered or the first representative postal code returned by Open-Meteo. GPS and older saved locations use `resolvePostalCode()` to obtain a nearby representative ZIP from the city returned by the NWS point metadata. If resolution fails, the action safely links to the Pollen.com home page.

Postal codes are retained with the active and favorite location records so repeat visits do not require another lookup. Pollen conditions cover broad areas, so the linked ZIP is an area reference rather than a claim of address-level precision.

## Local browser storage

The following keys are currently used:

| Key | Stored value |
| --- | --- |
| `wichita-weather-last-forecast-v1` | Last successful combined forecast object |
| `wichita-weather-location-v1` | Active latitude, longitude, display label, and representative postal code |
| `wichita-weather-favorites-v1` | Up to five saved location shortcuts, including resolved postal codes |
| `wichita-weather-conditions-open-v1` | Whether the More conditions panel was left expanded |
| `wichita-weather-panel-layout-v1` | Ordered panel identifiers and the identifiers of hidden panels |

Storage values are read defensively through `readJSON()`. If a value is missing or malformed, the app falls back to safe defaults.

If a stored-data structure changes incompatibly, increment the suffix in its key and document the migration here.

## Offline behavior

There are two separate caching mechanisms:

### Application shell

`sw.js` stores the local HTML, CSS, JavaScript (including `frost.js`), manifest, and icons. The current service-worker cache is `wichita-weather-shell-v21`.

## Layout customization

The Customize button opens a native dialog that lists the seven movable data panels: radar, pollen, current conditions, windshield frost, hourly forecast, daily forecast, and astronomy. Users can show or hide each panel and move it up or down. `normalizePanelLayout()` validates saved identifiers, removes duplicates, and appends any panels introduced by a future release so an older preference cannot permanently omit new content.

`applyPanelLayout()` moves the existing DOM nodes rather than recreating them, preserving their event handlers and rendered weather data. Location controls and active alerts stay outside `#panelArea` and therefore remain fixed at the top. Restore defaults returns every panel to its original visible order. Do not move safety-critical alerts into the customizable region.

For same-origin application files, the service worker uses a network-first strategy and falls back to its cache when the network fails. Activating a new worker removes older application-shell caches.

### Forecast data

After every successful weather request, the combined forecast object is saved to `localStorage`. If a subsequent weather request fails, the saved forecast is rendered with a visible saved/offline message and its original retrieval time.

Third-party map resources and live radar tiles are not cached by the service worker.

## Refresh lifecycle

Live requests use `cache: "no-store"` to avoid reusing an old browser response. The app checks freshness every five minutes, whenever the page becomes visible, and on the browser `pageshow` event. It refreshes when the last successful data is more than 15 minutes old or when the calendar date changes in the forecast location's NWS time zone. This keeps an installed PWA or long-lived browser tab from showing the previous day's period labels. The visible retrieval age updates once per minute; its tooltip preserves the exact local timestamp.

## Color and contrast

The app no longer offers manual themes. `data-weather` on `<html>` controls the active palette. When adding a component, verify it in every weather palette—especially `night` and `storm`. Avoid fixed white backgrounds or text colors in general UI components because those can become unreadable when the palette changes.

## Accessibility conventions

- Controls use native buttons, forms, `<details>`, and `<summary>` wherever possible.
- Dynamic status text uses `role="status"` and `aria-live="polite"`.
- Icon-only buttons include accessible labels.
- Decorative weather symbols are hidden where nearby forecast text supplies the meaning.
- Focus styles must remain visible.
- The layout supports narrow screens and larger text without horizontal page scrolling.
- Motion is minimized when `prefers-reduced-motion` is enabled.

Any new interaction should work with touch, mouse, and keyboard before release.

## Versioning and release process

The visible version appears in the lower-right corner of the app and in `README.md` and this file.

Use semantic versions:

- Patch (`1.1.1`): bug fix or minor visual correction with no new feature.
- Minor (`1.2.0`): backward-compatible feature or meaningful interface addition.
- Major (`2.0.0`): incompatible storage change, major redesign, or architecture change.

For each release:

1. Update the visible version in `index.html`.
2. Update the version in `README.md` and this document.
3. Add a release entry to the change log below.
4. Increment the service-worker cache name if any cached application file changed.
5. Run syntax and browser tests.
6. Hard-refresh once after deployment and confirm the new version appears.

## Testing checklist

### Automated checks

```sh
node --check wichita-weather/app.js
node --check wichita-weather/frost.js
node wichita-weather/frost.test.cjs
node --check wichita-weather/sw.js
```

Validate that `manifest.webmanifest` parses as JSON and every referenced icon exists.

### Browser checks

Test at minimum:

- Mobile viewport around 390 × 844
- Desktop viewport
- Every weather-responsive palette, especially night and storm text contrast
- Civil dawn, sunrise, sunset, civil dusk, and moon values for the selected location and time zone
- Foreground, freshness, and local-date-change refresh behavior
- Wichita first-run forecast
- City search and ZIP-code search
- Saved location after reload
- Saving, loading, removing, and persisting favorite locations
- Twelve-hour precipitation chart and observation detail values
- Calendar dates on daily rows and relative retrieval-age updates
- Device-location denial and success paths
- Hourly horizontal scrolling
- Daily row expansion
- Active alert expansion when alerts are available
- Official NWS radar link
- Pollen.com link for Wichita, a city search, an exact ZIP search, and a GPS-style location
- Hiding, restoring, and reordering each customizable panel
- Persistence of customized layout after reload and restoration of the default layout
- Offline reload with a previously saved forecast
- Complete first load with no saved forecast and no network
- Keyboard navigation and visible focus
- PWA manifest and service-worker registration

Watch for `pageerror`, failed network requests, non-2xx responses, and console errors during browser testing.

## Deployment notes

All local asset URLs are relative, allowing deployment under a GitHub Pages repository path rather than only at a domain root.

GitHub Pages provides HTTPS, which is important for geolocation and service-worker support. After deploying a service-worker update, an already-open tab may continue using the prior worker until the page is closed or refreshed.

No API keys or secrets belong in this repository. If a future feature requires a secret, introduce a backend or serverless proxy rather than embedding the secret in client-side JavaScript.

## Known limitations

- Weather and radar coverage are limited to the NWS service area.
- The first observation station returned by NWS may not be the geographically closest under every condition.
- Unicode weather symbols can vary slightly across operating systems.
- The official radar viewer requires an internet connection.
- Location search depends on a third-party geocoding service.
- NWS or mapping-service outages can temporarily prevent live updates.

## Safe extension points

Good candidates for future work include:

- Temperature-unit preference
- Radar warning polygons
- Radar animation with explicit frame controls
- Air-quality or UV data from an authoritative source
- Automated Playwright regression tests in the repository

Before adding a weather-data source, document its ownership, update frequency, rate limits, attribution requirements, CORS behavior, and fallback behavior.

## Change log

### 1.9.0 — 2026-12-17

- Added a customizable Windshield frost panel with Low/Moderate/High risk, a possible formation window, conditions, and practical advice.
- Added optional NWS raw-grid dew point and sky-cover retrieval, with explicit missing-data and stale-cache behavior.
- Added a separate freezing-precipitation icing message, estimation assumptions, and focused calculation checks.
- Updated the service-worker cache to `wichita-weather-shell-v21`, including the new estimation module.

### 1.8.0 — 2026-10-23

- Added persistent panel visibility and up/down ordering controls in an accessible Customize dialog.
- Kept location controls and active weather alerts fixed outside the customizable region.
- Added saved-layout validation and a Restore defaults action.
- Updated the service-worker cache to `wichita-weather-shell-v20`.

### 1.7.0 — 2026-10-23

- Added a prominent location-aware link to current and five-day pollen information on Pollen.com.
- Added representative ZIP resolution for city searches, device locations, and older saved locations.
- Stored resolved ZIP codes with active and favorite locations and added a safe Pollen.com fallback.
- Updated privacy text, documentation, and the service-worker cache to `wichita-weather-shell-v19`.

### 1.6.3 — 2026-10-22

- Rejected NWS station observations older than two hours instead of treating a stale `/latest` response as current.
- Checked up to five nearby stations in distance order before falling back to the current hourly forecast.
- Clearly labeled forecast-derived current temperatures as estimates.
- Updated the service-worker cache to `wichita-weather-shell-v18`.

### 1.6.2 — 2026-10-01

- Enlarged precipitation-chart times and percentages for improved phone readability.
- Displayed numeric labels at consistent three-hour intervals while retaining all 12 hourly bars and accessible hourly values.
- Updated the service-worker cache to `wichita-weather-shell-v17`.

### 1.6.1 — 2026-10-01

- Clarified the hourly section with separate 12-hour precipitation and 24-hour conditions labels.
- Shortened precipitation time labels, added meaningful percentages, and retained all 12 data bars.
- Added an overflow-aware swipe cue to the hourly cards.
- Remembered the expanded state of More conditions and added refresh-button progress feedback.
- Improved older retrieval timestamps and renamed the variable-length daily section.
- Updated the service-worker cache to `wichita-weather-shell-v16`.

### 1.6.0 — 2026-09-30

- Added calendar dates to daily forecast rows and a continuously updated relative retrieval age.
- Added expandable dew point, visibility, barometric pressure, and wind-gust observations.
- Added up to five persistent favorite-location shortcuts.
- Added a compact 12-hour precipitation-probability chart.
- Updated the service-worker cache to `wichita-weather-shell-v15`.

### 1.5.1 — 2026-09-30

- Hid NWS `Overnight` and prior-date nighttime carryover periods from the daily list after local midnight.
- Kept overnight detail in the hourly forecast while making the daily list begin with the current calendar day.
- Updated the service-worker cache to `wichita-weather-shell-v14`.

### 1.5.0 — 2026-09-30

- Added automatic refresh after a local date change, when returning to the app, and when live data is older than 15 minutes.
- Disabled browser HTTP caching for live weather requests while retaining the explicit offline forecast fallback.
- Moved solar information into a dedicated section near the bottom of the screen.
- Added civil dawn, civil dusk, approximate moon phase, and illumination percentage.
- Updated the service-worker cache to `wichita-weather-shell-v13`.

### 1.4.0 — 2026-09-28

- Removed manual light, dark, and system theme controls.
- Added automatic clear-day, golden-hour, cloudy, fog, rain, snow, storm, and night palettes.
- Added palette-specific primary, secondary, control, link, and alert colors for readable contrast.
- Added locally calculated sunrise and sunset times using the selected coordinates and NWS time zone.
- Updated the browser theme color with the active weather palette.
- Updated the service-worker cache to `wichita-weather-shell-v12`.

### 1.3.3 — 2026-09-28

- Isolated the horizontal 24-hour forecast track from the root document layout on Android Chrome.
- Prevented off-screen hourly cards from widening and scaling the mobile page while retaining touch scrolling.
- Updated the service-worker cache to `wichita-weather-shell-v11`.

### 1.3.2 — 2026-09-28

- Changed the SVG symbol sheet to `display: none` so Android Chrome does not include invisible symbol stroke bounds in the document width.
- Hardened SVG definition containment while investigating Android viewport scaling.
- Updated the service-worker cache to `wichita-weather-shell-v10`.

### 1.3.1 — 2026-09-28

- Contained the hidden SVG symbol library so it cannot contribute to mobile document overflow.
- Clipped unintended horizontal overflow at the document boundary.
- Made new service workers activate and claim open pages immediately so obsolete cached map code does not linger.
- Updated the service-worker cache to `wichita-weather-shell-v9`.

### 1.3.0 — 2026-09-28

- Promoted the official NWS radar link into a prominent action near the top of the forecast.
- Added location-aware NWS radar settings centered on the active searched or GPS forecast location.
- Updated the service-worker cache to `wichita-weather-shell-v8`.

### 1.2.2 — 2026-09-28

- Removed the embedded Leaflet radar map after public basemap providers returned access-block and API-key errors.
- Added a lightweight direct link to the official NWS radar viewer.
- Removed external map-library and tile dependencies.
- Updated the service-worker cache to `wichita-weather-shell-v7`.

### 1.2.1 — 2026-09-28

- Replaced the blocked OpenStreetMap public tile endpoint with the CARTO Positron basemap.
- Preserved OpenStreetMap and CARTO attribution in the radar map.
- Updated the service-worker cache to `wichita-weather-shell-v6`.

### 1.2.0 — 2026-09-28

- Replaced operating-system emoji with a custom futuristic monochrome SVG weather-icon set.
- Added consistent theme-aware icon sizing, strokes, and restrained dark-mode glow.
- Centralized icon artwork in an SVG sprite and forecast matching in `symbolFor()`.
- Updated the service-worker cache to `wichita-weather-shell-v5`.

### 1.1.1 — 2026-09-28

- Corrected the Leaflet stylesheet loading and responsive sizing so map tiles fill the radar card after layout and viewport changes.
- Updated the service-worker cache to `wichita-weather-shell-v4`.

### 1.1.0 — 2026-09-28

- Added the latest NOAA/MRMS base-reflectivity radar map.
- Added radar timestamp, forecast-location marker, legend, and Recenter control.
- Added a visible application version for update monitoring.
- Updated the service-worker cache to `wichita-weather-shell-v3`.

### 1.0.0 — 2026-09-28

- Added current conditions, 24-hour forecast, expandable seven-day forecast, and NWS alerts.
- Added city/ZIP search, device location, and saved-location behavior.
- Added light, dark, and system themes.
- Added offline forecast fallback, PWA metadata, install icons, privacy text, and GitHub Pages documentation.

## Maintenance rule

Every functional change should update the relevant section of this guide. Every released change should also add a concise entry to the change log and update the version wherever it is displayed.
