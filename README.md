# Debrid Media Downloader (dmdl)

[![Docker build status](https://github.com/ynixt/dmdl/actions/workflows/docker-publish.yml/badge.svg?branch=master&event=push)](https://github.com/ynixt/dmdl/actions/workflows/docker-publish.yml?query=branch%3Amaster+event%3Apush)
[![Latest release](https://img.shields.io/github/v/release/ynixt/dmdl?label=release)](https://github.com/ynixt/dmdl/releases/latest)

Debrid Media Downloader (dmdl) is a self-hosted app for finding and downloading movies, series and anime through Stremio addons and debrid services such as TorBox, Real-Debrid and AllDebrid.

> [!WARNING]
> dmdl does not host, index or provide any content. It only downloads links returned by the addons and debrid services **you** configure. You are solely responsible for what you download and for complying with the copyright laws of your country and with your debrid provider's terms of service. Running several downloads at the same time on one debrid account may break your provider's rules.


<a href="./screenshots/1.1.0/1_home.png"><img src="./screenshots/1.1.0/1_home.png" width="800"/></a>
<a href="./screenshots/1.0.0/2_movie.png"><img src="./screenshots/1.0.0/2_movie.png" width="400"/></a>
<a href="./screenshots/1.0.0/3_download.png"><img src="./screenshots/1.0.0/3_download.png" width="400"/></a>

## Features

- Multilingual interface in English, Português (Brasil), Español, and 简体中文.
- Search with Stremio metadata and stream addons, and compare releases by cache status, quality and language.
- Track aria2 downloads in real time and pause, resume, cancel or retry them.
- Save downloads to destination folders with editable, Jellyfin-friendly naming templates.
- Send download events to Jellyfin, Home Assistant, ntfy or another HTTP service. See the [webhooks guide](docs/webhooks.md).
- Use dmdl as a Newznab indexer and SABnzbd-compatible download client. See the [Sonarr and Radarr setup guide](docs/sonarr-radarr.md).

## How to use

You need Docker with Docker Compose and Stremio addons configured for your debrid service.

### 1. Get the files

Put [compose.yaml](compose.yaml) and [.env.example](.env.example) in an empty folder. Save the second file as `.env`, or download both with:

```bash
curl -fsSLo compose.yaml https://raw.githubusercontent.com/ynixt/dmdl/master/compose.yaml
curl -fsSLo .env https://raw.githubusercontent.com/ynixt/dmdl/master/.env.example
```

In `.env`, set `DMDL_REDIS_PASSWORD` and point `DMDL_MEDIA_PATH` to the host folder where you want to save downloads.

### 2. Start dmdl

```bash
docker compose up -d
```

Open <http://localhost:8080> or use the port set in `DMDL_PORT`.

> [!IMPORTANT]
> Create your admin account before exposing dmdl to the internet. Until that account exists, anyone who can reach the instance can claim it. See [first-start recovery](docs/configuration.md#first-start-recovery) if you lose access during setup.

### 3. Finish setup and download

1. Create the admin account and follow the setup wizard.
2. Add the manifest URL of a metadata addon such as [AIOMetadata](https://aiometadata.elfhosted.com/configure) and at least one stream addon such as [AIOStreams](https://aiostreams.viren070.me/). Configure your debrid service in the stream addon so it returns download links.
3. Add a destination for each category you want to use. Use paths inside the container, such as `/media/movies`.
4. Search for a title, choose a release and destination, and start the download.

## Updating

```bash
docker compose pull
docker compose up -d
```

The `application_data` volume keeps your settings and history. The example Compose file follows `latest`. To pin a version, use an image tag from the [releases page](https://github.com/ynixt/dmdl/releases). Use `edge` for the latest build from `master`.

## Documentation and contributing

- [Configuration guide](docs/configuration.md) for storage, file permissions, Redis, environment variables and logs.
- [Contributing guide](CONTRIBUTING.md) for development, testing and bug reports.
- [Changelog](CHANGELOG.md) for release notes and [security policy](SECURITY.md) for private reports.

## Credits

The default release badges reuse artwork from these community projects. The images are loaded from their repositories, not shipped with dmdl, and belong to their authors:

- [BetterFormatter](https://github.com/9mousaa/BetterFormatter) by [9mousaa](https://github.com/9mousaa) – quality, resolution, HDR/Dolby Vision, audio and channel badges.
- [cardgenerator](https://github.com/je19921/cardgenerator.github.io) by [je19921](https://github.com/je19921) – streaming service, SDR and codec badges.

Streaming service names and logos are trademarks of their respective owners and are used only to identify the source of a release.

## License

[MIT](LICENSE)
