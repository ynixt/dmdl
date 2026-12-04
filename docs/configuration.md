# Configuration

For the default Docker Compose setup, see [How to use](../README.md#how-to-use).

## First-start recovery

If someone claimed the first admin account before you finished setup, run `docker compose down -v` and start again. This deletes the `application_data` and `redis_data` volumes, including settings and login sessions.

## File ownership

By default aria2 and the backend run as root, so downloaded files and folders belong to root on your machine and other apps (for example Jellyfin deleting a watched episode) may not be able to change them. To make them belong to your user, set `DMDL_PUID` and `DMDL_PGID` on the `dmdl` service (run `id` on the host to see yours):

```yaml
    environment:
      DMDL_PUID: 1000
      DMDL_PGID: 1000
      # Optional: 002 also gives the group write access.
      # DMDL_UMASK: "002"
```

Do not use Compose's `user:` option instead: the container has to start as root to prepare its runtime folders, and it stops with an error if it does not.

On every start dmdl gives that user ownership of `/data` and of its staging folder `/media/.dmdl`. It does not touch the rest of your library, and it stops with an error if the user cannot write to `/media`. Files and folders created by an earlier root run keep their owner; give them to your user once on the host, for example `sudo chown -R 1000:1000 /path/to/media`, or dmdl may fail to save into those folders.

## Extra destination folders

To save to more than one disk, mount each folder into the `dmdl` service in `compose.yaml` and register its container path in **Settings**. For example, adding `D:/Movies:/media/hdd/movies` and `E:/Series:/media/ssd/series` under `volumes:` lets you use `/media/hdd/movies` and `/media/ssd/series` as destinations.

## Using your own Redis

Remove the `redis` service (and `depends_on`) from `compose.yaml` and point dmdl at your server with `DMDL_REDIS_HOST`, `DMDL_REDIS_PORT`, `DMDL_REDIS_PASSWORD` and, if needed, `DMDL_REDIS_USERNAME` and `DMDL_REDIS_DATABASE`.

dmdl stores login sessions in Redis and needs Redis keyspace notifications to clean up expired sessions. By default it enables them itself at startup with `CONFIG GET` / `CONFIG SET`, which requires admin permissions. If your Redis user is not allowed to run `CONFIG` (for example an ACL user with `-@admin`, which fails with `NOPERM ... 'config|get'`), configure the notifications on the Redis server instead and tell dmdl to skip that step:

1. Add this line to your `redis.conf` and restart Redis:

   ```conf
   notify-keyspace-events Egx
   ```

2. Set `DMDL_REDIS_CONFIGURE_ACTION: none` on the `dmdl` service.

Skipping step 1 does not break startup, but expired sessions are then never cleaned up from Redis.

## Environment variables

These go in `.env` and are used by the example [compose.yaml](../compose.yaml):

| Variable | Default | Description |
| --- | --- | --- |
| `DMDL_PORT` | `8080` | Port on your machine where the web UI is published. |
| `DMDL_MEDIA_PATH` | `./media` | Folder on your machine where downloads are saved. It is mounted at `/media` inside the container. |
| `DMDL_REDIS_PASSWORD` | – | Password of the bundled Redis container. Always set one. |
| `DMDL_SESSION_TIMEOUT` | `30d` | How long you stay signed in without activity, e.g. `12h`, `7d`, `30d`. |
| `DMDL_JAVA_OPTS` | Image defaults | Optional JVM options passed to the container. |

These are read by the `dmdl` container and can be set under its `environment:`:

| Variable | Default | Description |
| --- | --- | --- |
| `DMDL_PUID` | `0` (root) | User id that aria2 and the backend run as, and that owns downloaded files. See [File ownership](#file-ownership). |
| `DMDL_PGID` | `DMDL_PUID` | Group id for the same processes and files. |
| `DMDL_UMASK` | `022` | umask for created files and folders, e.g. `002` to give the group write access. |
| `DMDL_REDIS_HOST` | `localhost` | Redis host name only, without port or database. The example sets it to `redis`. |
| `DMDL_REDIS_PORT` | `6379` | Redis port. |
| `DMDL_REDIS_USERNAME` | empty | Optional Redis ACL user. Leave empty to authenticate with the password only (the `default` user). |
| `DMDL_REDIS_PASSWORD` | empty | Redis password. |
| `DMDL_REDIS_DATABASE` | `0` | Redis database number, e.g. `2` to keep dmdl apart from other apps on the same server. |
| `DMDL_REDIS_CONFIGURE_ACTION` | `notify-keyspace-events` | `notify-keyspace-events` makes dmdl enable Redis keyspace notifications at startup (needs `CONFIG` permission). `none` skips it: then you **must** add `notify-keyspace-events Egx` to your Redis server's `redis.conf`. See [Using your own Redis](#using-your-own-redis). |
| `DMDL_SESSION_TIMEOUT` | `30d` | Login session and cookie lifetime. |
| `DMDL_ARIA2_RPC_SECRET` | random on each start | Secret for the internal aria2 RPC. Only set it if you need a fixed value. |
| `DMDL_ARIA2_POLL_INTERVAL` | `1s` | How often download status is read from aria2. |
| `DMDL_ARIA2_PROGRESS_PUBLICATION_INTERVAL` | `1s` | How often live progress is pushed to the browser. |
| `DMDL_ARIA2_SAVE_SESSION_INTERVAL` | `30` | Seconds between saves of the aria2 session (used to resume after a restart). |
| `DMDL_ARIA2_LOG_LEVEL` | `notice` | How much aria2 writes to the container log: `debug`, `info`, `notice`, `warn` or `error`. Use `info` to see why connections are dropped. **Warning:** at `info` and `debug` aria2 logs download URLs, and debrid links can carry access tokens, so don't share those logs as they are. Any other value stops the container at startup. |
| `DMDL_NGINX_ACCESS_LOG` | `false` | `true` writes one nginx access line per request to the container log. Off by default because the web UI polls and streams constantly. nginx errors are always logged. |
| `DMDL_DB_BUSY_TIMEOUT_MILLIS` | `5000` | How long the SQLite database waits for a lock before failing. |
| `DMDL_JAVA_OPTS` | `-Xms32m -Xmx192m -XX:+UseSerialGC` | Space-separated JVM options. Set a nonempty value in the Compose environment or its `.env` file to replace the complete default list, for example `-Xms48m -Xmx256m -XX:+UseG1GC`. Unset or empty uses the default. |

## Logs

Signed-in users can open **Logs** (`/logs`), including during onboarding. The page combines backend, nginx and processed aria2 records, with source, literal text and severity filters, older history and pause/resume. A pause stops browser delivery while collection continues. The page reports expired history, source capture failures and truncated records.

The image initializes `/run/dmdl/logs` on every start, including a restart of an existing container. Each source keeps one active JSONL segment and two archives, each at most 10 MiB (30 MiB per source, 90 MiB total). This temporary history is separate from `/data` and is cleared at startup. Capture also forwards the original output to the container console. nginx access capture follows `DMDL_NGINX_ACCESS_LOG`, and aria2 capture follows `DMDL_ARIA2_LOG_LEVEL` after allocation-readout processing.

For separate-process development, set `DMDL_LOG_DIRECTORY` on the backend to a dedicated capture directory. Initialize it once before starting any services, then pipe each service's combined output through its own collector. For example, from the repository root in a POSIX shell with Python 3 installed, capture the backend with the commands below. Use `--source nginx` or `--source aria2` for the other processes. Pipe the aria2 wrapper output so allocation processing stays upstream. Each source uses a single collector per execution. The API reports sources without a collector as unavailable.

```bash
export DMDL_LOG_DIRECTORY="$PWD/.runtime-logs"
python3 docker/app/log-collector.py --directory "$DMDL_LOG_DIRECTORY" --initialize
sh backend/gradlew -p backend bootRun 2>&1 | python3 docker/app/log-collector.py --directory "$DMDL_LOG_DIRECTORY" --source backend
```

The backend defaults to 200 records per history query and accepts at most 1,000. Records are capped at 64 Ki characters, the parsed history at 50,000 records or 45 Mi characters, and the browser at 2,000 records. Capture rotation and parsed-history eviction both produce explicit cursor gaps. History and SSE endpoints require a session and return `Cache-Control: no-store`.

`docker compose logs dmdl` shows the backend, nginx errors and aria2. Every aria2 line starts with `[aria2] `, so you can show only those:

```bash
docker compose logs dmdl | grep '\[aria2\]'
```

The example compose files keep at most three 10 MB log files per service.

The navbar shows the release tag for a published release, the short commit for an `edge` image, or `local` for an image built without `make up`.
