"""Provision the two clients in the local Arr test Compose project."""

import json
import os
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


DMDL_URL = "http://dmdl:8080"
INTEGRATION_KEY = "dmdl-arr-local-testing-key"
NAME = "DMDL"


def request(origin, path, *, key=None, body=None):
    headers = {"X-Api-Key": key} if key else {}
    payload = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        payload = json.dumps(body).encode()
    with urlopen(Request(origin + path, payload, headers), timeout=20) as response:
        return response.read()


class ArrClient:
    def __init__(self, origin, key):
        self.origin = origin
        self.key = key

    def api(self, path, body=None):
        data = request(self.origin, "/api/v3/" + path, key=self.key, body=body)
        return json.loads(data) if data else None

    def ensure(self, resource, implementation, fields, **settings):
        items = self.api(resource)
        existing = next((item for item in items if item["name"] == NAME), None)
        if existing is not None:
            return existing
        schema = next(item for item in self.api(resource + "/schema") if item["implementation"] == implementation)
        for field in schema["fields"]:
            if field["name"] in fields:
                field["value"] = fields[field["name"]]
        schema.update(name=NAME, **settings)
        self.api(resource + "/test", schema)
        return self.api(resource, schema)


def wait_for(attempt, retry_statuses, timeout=None):
    deadline = None if timeout is None else time.monotonic() + timeout
    while deadline is None or time.monotonic() < deadline:
        try:
            return attempt()
        except HTTPError as error:
            if error.code not in retry_statuses:
                raise
        except (URLError, TimeoutError):
            pass
        time.sleep(3)
    raise RuntimeError("Service did not become ready within the expected time.")


def configure(name, port, category, category_field, newznab_category, library):
    client = ArrClient(f"http://{name}:{port}", os.environ[f"{name.upper()}_API_KEY"])
    wait_for(lambda: client.api("system/status"), {502, 503}, timeout=120)
    if not any(item["path"] == library for item in client.api("rootfolder")):
        client.api("rootfolder", {"path": library})
    download_client = client.ensure(
        "downloadclient",
        "Sabnzbd",
        {
            "host": "dmdl",
            "port": 8080,
            "urlBase": "/api/arr/sabnzbd",
            "apiKey": INTEGRATION_KEY,
            category_field: category,
            "useSsl": False,
        },
        enable=True,
        removeCompletedDownloads=False,
        removeFailedDownloads=False,
    )
    client.ensure(
        "indexer",
        "Newznab",
        {
            "baseUrl": DMDL_URL + "/api/arr/newznab",
            "apiPath": "/api",
            "apiKey": INTEGRATION_KEY,
            "categories": [newznab_category],
            "animeCategories": [],
        },
        enableRss=False,
        enableAutomaticSearch=True,
        enableInteractiveSearch=True,
        downloadClientId=download_client["id"],
    )
    print(f"{name.capitalize()} is configured with the DMDL indexer, download client, and library at {library}.")


def main():
    print("Waiting for the DMDL Sonarr / Radarr integration to be enabled in the web interface.")
    query = urlencode({"t": "caps", "apikey": INTEGRATION_KEY})
    wait_for(lambda: request(DMDL_URL, "/api/arr/newznab/api?" + query), {401, 404, 502, 503})
    configure("sonarr", 8989, "tv", "tvCategory", 5000, "/media/tv")
    configure("radarr", 7878, "movies", "movieCategory", 2000, "/media/movies")


if __name__ == "__main__":
    try:
        main()
    except HTTPError as error:
        path = error.url.partition("?")[0]
        raise SystemExit(f"Client setup failed with HTTP {error.code} at {path}.") from None
