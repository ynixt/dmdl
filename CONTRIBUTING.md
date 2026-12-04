# Contributing to dmdl

Thanks for helping! Bug reports, ideas and pull requests are all welcome.

## Reporting bugs and ideas

- Search the existing issues first.
- Open a [new issue](https://github.com/ynixt/dmdl/issues/new/choose) and pick the **Bug report** or **Feature request** form; it asks for everything needed to act on it.
- For a bug, include the dmdl version (shown in the navbar), how you run it and the relevant part of the logs (**Logs** page or `docker compose logs dmdl`). Remove addon URLs, debrid links, tokens and passwords before posting.
- Security problems go through [SECURITY.md](SECURITY.md), never a public issue.

## Development setup

You need:

- JDK 25
- Node.js 24 (see `frontend/.nvmrc`) and npm
- Docker with Docker Compose (local Redis/aria2 and integration tests)
- Make (optional, for the shortcuts below)

### 1. Start Redis and aria2

```bash
make up-dev
```

This runs `docker-compose-dev.yml` with the values in [`dev.env`](dev.env): Redis on `127.0.0.1:6379` and aria2 RPC on `127.0.0.1:16843`, with `./media` mounted as aria2's download folder.

### 2. Run the backend

Export the same `dev.env` values and start Spring Boot. `bootRun` runs from the repository root, so the database ends up in `./data/dmdl.db` and downloads in `./media`.

```bash
set -a && . ./dev.env && set +a && cd backend && ./gradlew bootRun
```

The API listens on <http://localhost:8080>. IntelliJ users can use the shared `Application` run configuration and load `dev.env` into it.

### 3. Run the frontend

```bash
cd frontend && npm ci && npm start
```

Open <http://localhost:4200>. The dev server proxies `/api` to the backend on port 8080.

### Building the full image

`make up` builds the production image from source (`compose.build.yaml`) and starts it with Redis on <http://localhost:8080>.

### English demo catalog

Follow the [development setup](#development-setup) and open the dmdl development UI at `http://localhost:4200`. Set `DMDL_DB_PATH` to a fresh SQLite file before starting the backend if you want to keep an existing addon setup.

1. In setup or **Settings → Addons**, use `http://127.0.0.1:1880/metadata/manifest.json` for **Metadata addon** and `http://127.0.0.1:1880/search/manifest.json` for an enabled **Search addon**.
2. Set **Settings → General → Language** to **English (United States)**. Create a writable demo destination inside the configured media root and select it under **Settings → Storage** for the categories you want to test.
3. Open **Discovery** and advance a catalog row, or search for `Rook Fen` and open *The Quiet Aurora of Rook Fen*. For episode selection, open *Night Shift at Glasswater Pier* or *Asterbell Cloud Courier*.
4. Select a demo release, queue it to the demo destination, and open **Downloads**. Each movie and episode offers 10 fictional variants, including 4K REMUX, 1080p WEB-DL, and releases with different subtitle languages. The release labels, seeder counts, and cache states are simulated. Every variant downloads the same original MP4 over HTTP in about 30 seconds by default. Pause and resume a transfer to test the controls, then open the completed file from the destination folder. Use **Reload releases** if you still see a cached release list.

The Node-RED service publishes its endpoints on loopback by default. To open the demo on your LAN, set `DMDL_DEMO_BIND_ADDRESS` to the LAN IP of the **Docker host** before running `make up-dev`. Set `DMDL_DEMO_PORT` to change the port. Use the published address and port in both manifest URLs. The artwork URLs use the same address by default. Set `DMDL_DEMO_ARTWORK_BASE_URL` if browsers need a different address. aria2 uses the Compose service address for downloads. Set `DMDL_DEMO_DOWNLOAD_SECONDS` to adjust pacing, or set it to `0` to disable pacing. Recreate the service through Compose to apply these settings.

The 36 fictional titles, their artwork, and the shared silent MP4 are original demo fixtures. To regenerate the images and clip, run `python docker/demo-addons/generate-assets.py` with Pillow, FFmpeg, and DejaVu Sans or Arial installed.

### Sonarr and Radarr test stack

From a checkout with Docker Compose 2.24.4 or newer, build and start the dedicated [Arr test Compose file](compose.build-with-arr.yaml):

```sh
docker compose -f compose.build-with-arr.yaml up -d --build
```

1. Open [DMDL](http://localhost:8081), create a test account, and configure your Stremio addons. In the **Sonarr / Radarr** onboarding step, enable the integration, keep the suggested base URL `http://dmdl:8080`, and use `dmdl-arr-local-testing-key` as the API key. Save the setup.
2. Follow setup with `docker compose -f compose.build-with-arr.yaml logs -f arr-setup`. After you save in DMDL, this service adds and tests both the indexer and download client, binds them together, and creates the library roots.
3. Open [Sonarr](http://localhost:8989) or [Radarr](http://localhost:7878). Add a title available from your addons under `/media/tv` or `/media/movies`. Run an interactive search, select a **DMDL** release, and check the queue and library import.

The stack uses separate volumes and publishes all three UIs on localhost. The test clients start with local access and fixed test credentials. Stop the stack with `docker compose -f compose.build-with-arr.yaml down` to keep its saved configuration and files.

## Before opening a pull request

1. Run the checks and make sure they pass:

   ```bash
   make test
   ```

   That runs the backend unit tests, integration tests (needs Docker) and ktlint, then the frontend build, lint and tests.
2. Format what you touched: `./gradlew ktlintFormat` in `backend/`, `npm run prettier:fix && npm run lint:fix` in `frontend/`.
3. Follow the conventions in [AGENTS.md](AGENTS.md). The most common ones:
   - keep `domain/` free of Spring/JPA and of HTTP concepts (the ArchUnit tests check this);
   - add a new Flyway migration instead of editing a released one;
   - add every UI text to both `en-US.json` and `pt-BR.json`.
4. Add a line under **Unreleased** in [CHANGELOG.md](CHANGELOG.md) for any user-visible change.
5. Keep pull requests focused, and describe what changed and how you tested it. Screenshots help for UI changes.

Commit messages are short and in English; prefixes such as `feat:` and `fix:` are welcome but not required.

## Releases

First move the **Unreleased** entries of [CHANGELOG.md](CHANGELOG.md) under a new `## [X.Y.Z] - YYYY-MM-DD` heading and commit them. The GitHub Release uses that section as its notes.

With Make, Node.js and Git installed, run this from the repository root on Windows, Linux or macOS:

```sh
make release X.Y.Z
```

Use a version in `MAJOR.MINOR.PATCH` format, optionally prefixed with `v`. The command updates the versions in `frontend/package.json`, `frontend/package-lock.json` and `backend/build.gradle.kts`. It commits those files with the version tag as the commit message and creates the local tag. Other staged files stay staged. An existing tag causes the command to stop before changing files.

Push the release commit and its tag:

```sh
git push origin HEAD
git push origin vX.Y.Z
```

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
