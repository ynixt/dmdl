# Changelog

All notable changes to dmdl are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/). While the version is below 1.0.0, a minor release may contain breaking changes; they are listed under **Changed** or **Removed**. Versions before 0.1.0 predate the public repository and have no tags.

## [1.1.0] - 2026-12-05

### Added

- Multiple metadata addons in priority order: titles come from the first one that has them.
- Discovery shows catalogs from all addons, with no ten-row limit. A pencil beside the title lets you reorder, show and hide them.
- Global search across all catalogs, with results grouped by catalog. You can choose which catalogs appear in search and in the global search.
- "Browse all" button on each catalog row, opening a page with the full catalog.

### Special Thanks

- [Splendidcobra](https://github.com/Splendidcobra) for the suggestion in [#23](https://github.com/ynixt/dmdl/issues/23).

## [1.0.0] - 2026-12-03

### Added

- Added optional Sonarr and Radarr integration in onboarding and Settings, with a configurable DMDL base URL and an API key that can be generated in the interface. DMDL acts as a Newznab indexer and a SABnzbd-compatible download client, using Stremio addons to find releases and aria2 to download them. [Setup and configuration](docs/sonarr-radarr.md)
- Added Spanish (`es-ES`) and Simplified Chinese (`zh-CN`) interface translations, available from registration onward.
- Added a Security settings section for changing the account password after verifying the current one, plus password strength feedback when creating or changing a password.

### Changed

- Replaced the Settings tab bar with grouped sidebar navigation on desktop and a section list on mobile. Section links still support the `tab` query parameter, and the navigation shows which sections have unsaved changes.
- Moved the interface language selector from Metadata to General settings and placed it at the start of onboarding. Language names are translated and sorted according to the active interface language.
- Reduced backend idle memory usage by querying SQLite in batches for active downloads and pending cleanup work. A migration records outstanding cleanup for existing completed and cancelled downloads.
- Set the container JVM defaults to `-Xms32m -Xmx192m -XX:+UseSerialGC`. A nonempty `DMDL_JAVA_OPTS` value in Compose replaces the full default list.
- Reorganized the Angular source by feature and aligned ESLint and Prettier rules. Added `npm run codestyle:fix` and documented the requirement to keep all four frontend translation catalogs up to date.
- Updated Spring Boot to `4.2.0`, the Gradle wrapper to `9.9.2`, and the Compose Redis image to `8.12.0-alpine`.
- Updated CodeMirror commands to `6.11.2`, CodeMirror view to `6.44.2`, Chart.js to `4.6.2`, Angular Build to `21.2.31`, Angular CLI to `22.3.0`, `angular-eslint` to `22.8.0`, ESLint to `10.15.0`, PostCSS to `8.5.34`, and `typescript-eslint` to `8.74.0`. Raised the `glob` override to `14.0.7` and updated `cross-spawn` to `7.1.2` and `minimatch` to `11.0.10`. Removed the unused transitive `tar` dependency.

### Fixed

- Retry interrupted cleanup of completed and cancelled downloads, including staging files that appear after cancellation. A failed cleanup no longer prevents later batches from being processed.
- Downloads and Logs now share one live SSE connection across tabs in the same browser session and origin, avoiding per-tab connections on HTTP/1.1 self-hosted installs. If the tab holding the connection closes, another takes over and each Logs tab resumes with its own filters and cursor.

### Special Thanks

- [ablakers](https://github.com/ablakers) for the suggestion in [#14](https://github.com/ynixt/dmdl/issues/14).

## [0.1.3] - 2026-11-18

### Changed

- Replaced PrimeNG, PrimeUIX Themes and PrimeIcons with the MIT-licensed community fork Optimus UI 1.0.2, Optimus UI Themes and OpenNG Icons. Updated component imports, theme configuration, styles and Dependabot rules while retaining Angular 21 support.

## [0.1.2] - 2026-11-16

### Added

- `DMDL_PUID`, `DMDL_PGID` and `DMDL_UMASK` run aria2 and the backend as a chosen user, so downloaded files belong to that user instead of root (for example so Jellyfin can delete them). The container still starts as root and now stops with a clear message when started with Compose's `user:` option. Without these variables nothing changes. See [File ownership](docs/configuration.md#file-ownership).

### Changed

- Dependency update: jsdom 31.0.1.

## [0.1.1] - 2026-11-15

Maintenance release: dependency updates and test fixes, no change in behavior.

### Changed

- Dependency updates: Gradle 9.9.1, Chart.js 4.6.1, Angular CLI and build 21.2.30, Prettier 3.10.1.
- The Docker image workflow uses the latest major versions of `actions/checkout` and the Docker actions.
- Dependabot no longer proposes major versions of PrimeNG, PrimeIcons, `@primeuix/*`, TypeScript and Vitest; they need Angular 22 and will be upgraded together with it.

### Fixed

- Frontend unit tests failed on Node 25 and newer, because Node's built-in `localStorage` hid the jsdom one.

## [0.1.0] - 2026-11-15

First public release.

dmdl searches movies, series and anime through Stremio metadata addons, finds releases through Stremio stream addons (with the debrid service configured in the addon) and downloads them with aria2 into Jellyfin-friendly folders. It ships as one Docker image (`ghcr.io/ynixt/dmdl`, linux/amd64 and linux/arm64) plus Redis. See the [README](https://github.com/ynixt/dmdl#how-to-use) for setup.

### Added

- `SECURITY.md`, `CONTRIBUTING.md`, this changelog and `AGENTS.md`.
- Issue forms for bug reports and feature requests.
- Dependabot configuration for Gradle, npm, Docker images and GitHub Actions.
- README: warning to create the admin account before exposing a new instance, and credits for the default badge artwork.

## 0.0.9 - 2026-11-15

### Changed

- Logs page entries are sorted.

## 0.0.8 - 2026-11-15

### Added

- Webhooks: HTTP requests with optional Mustache bodies sent when downloads change state or on demand, with presets for Jellyfin, Home Assistant and ntfy.
- Logs page showing the backend, nginx and aria2 logs collected inside the container.
- Finalization progress on the downloads page (progress bar, processed bytes, throughput and remaining time).
- Configurable integrity checks in **Settings → Storage**: downloaded-file SHA-256 (on by default), copy verification and final-file verification (off by default).
- Media pages can be opened directly by link.
- Favicon.

### Changed

- Finalization hashes each physical file at most once; cleanup checks identity and size instead of re-hashing, and an interrupted cross-filesystem copy is redone.

### Removed

- The built-in Jellyfin integration, replaced by the Jellyfin webhook preset. Upgrading converts its settings and notification history to a Jellyfin webhook on `download.completed`. To downgrade, restore a backup of the `application_data` volume taken before the upgrade.

## 0.0.7 - 2026-11-14

### Added

- Disk activity next to the download speed, and a button to restart aria2.

### Changed

- Download speed shows the real transfer rate.
- More reliable live download updates (SSE).

## 0.0.6 - 2026-11-14

### Added

- Offline page shown while the backend is unavailable.
- Show/hide toggle for password and secret fields.
- Downloads page: request and start times, a speed and connections chart, and a toggle for the event list.
- `DMDL_NGINX_ACCESS_LOG` and `DMDL_ARIA2_LOG_LEVEL`.
- Ratings and a refreshed UI, with settings split into tabs.

### Changed

- The per-connection minimum speed is now opt-in (off by default) and the default retry wait is 10 s, so downloads keep all their connections.
- The container log is quieter: nginx access logging is off by default, aria2 lines are prefixed with `[aria2] ` and its per-second readout is no longer logged. Compose examples rotate logs.

## 0.0.5 - 2026-11-13

### Fixed

- Jellyfin 10.11+ answered HTTP 401 to the connection test and library refresh.

## 0.0.4 - 2026-11-13

### Added

- `DMDL_REDIS_CONFIGURE_ACTION` to skip enabling Redis keyspace notifications for Redis users without `CONFIG` permission.

## 0.0.3 - 2026-11-13

### Added

- `DMDL_REDIS_DATABASE` to choose the Redis database.

## 0.0.2 - 2026-11-13

### Added

- Redis username authentication (`DMDL_REDIS_USERNAME`).

### Fixed

- Docker image build that never finished.

## 0.0.1 - 2026-11-13

First version: search through Stremio addons, download with aria2, setup wizard, Docker image for linux/amd64 and linux/arm64.

[1.1.0]: https://github.com/ynixt/dmdl/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/ynixt/dmdl/compare/v0.1.3...v1.0.0
[0.1.3]: https://github.com/ynixt/dmdl/compare/v0.1.2...v0.1.3
[0.1.2]: https://github.com/ynixt/dmdl/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/ynixt/dmdl/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/ynixt/dmdl/releases/tag/v0.1.0
