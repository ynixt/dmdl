# Sonarr and Radarr

DMDL can serve as a Newznab indexer and a SABnzbd-compatible download client. Sonarr and Radarr choose a release and import the completed file. DMDL gets the HTTP stream from the configured Stremio addon and downloads it through aria2.

1. Configure a metadata addon and at least one enabled stream addon. In the optional **Sonarr / Radarr** setup step or under **Settings → Sonarr / Radarr**, enable the integration and enter the DMDL base URL that both clients can reach. For example, use `http://dmdl:8080` on a shared Docker network. For a reverse proxy, include its scheme, host, port, and any path prefix. Use **Generate API key** or enter your own integration key, then save.

2. In each application's **Settings → Download Clients**, add **SABnzbd**. Set the host, port and SSL to match the DMDL address. Set **URL Base** to `/api/arr/sabnzbd` (after any proxy path prefix), use the integration key, and set the category to `tv` in Sonarr or `movies` in Radarr. Use **Test** and save.
3. Under **Settings → Indexers**, add **Newznab**. Set the URL to the DMDL address plus `/api/arr/newznab`, the API path to `/api`, and the API key to the same value. Select **TV** categories for Sonarr and **Movies** categories for Radarr. Turn off **Enable RSS** and bind the indexer to the DMDL download client in the indexer's advanced settings. Use **Test** and save, then try an interactive search.

DMDL supports movies and standard season/episode numbering. A season search returns individual episode releases. Search results are HTTP(S) streams with a known file size, supplied by the addon or obtained from a bounded HTTP probe. The indexer's recent feed contains a connection-test entry. New releases are found when Sonarr or Radarr runs a search.

The Sonarr / Radarr form lets you customize the Newznab release title with one Mustache template and preview cached and uncached releases. The default preserves the original release name with spaces in place of dots, shows the upstream addon and debrid service (for example, `Torrentio (Torbox)`), and adds ⚡ for confirmed cache or a seed count when available.

Use `{{#cached}}...{{/cached}}` and `{{^cached}}...{{/cached}}` to customize the two cases. `{{upstreamAddon}}` resolves to the addon that supplied the release. `{{addon}}` shows the configured addon, such as AIOStreams. `{{#hasSeeds}} 👤 {{seeds}}{{/hasSeeds}}` shows the icon and number together when the count is known.

Both default title formats start with `#{{releasePosition}}`. This number starts at 1 and uses as many digits as the total number of matching results across all pages. In Radarr, sort by **Title** ascending to see the DMDL results in the order returned by the indexer.

DMDL delivers files under `/media/.arr` inside the container. Mount the same underlying folder into Sonarr and Radarr. If either application sees it under a different path, add a **Remote Path Mapping** with the DMDL download client's host, remote path `/media/.arr/`, and the local path to that directory. Run the applications with a shared user or group that can read the delivered files and, if using **Remove Completed** or moving files, write to the delivery directories. Keep this directory outside the media library roots.

Sonarr and Radarr import and organize the files in their own libraries. When a client asks to remove a completed job and delete its files, DMDL removes only the job's remaining delivery file. A request to remove history alone keeps the file.

For local development, see the [Sonarr and Radarr test stack](../CONTRIBUTING.md#sonarr-and-radarr-test-stack).
