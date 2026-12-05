CREATE TABLE metadata_addon_ordered (
    id TEXT PRIMARY KEY NOT NULL,
    revision INTEGER NOT NULL CHECK (revision > 0),
    name TEXT NOT NULL,
    manifest_url TEXT NOT NULL,
    manifest_json TEXT NOT NULL,
    enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
    display_order INTEGER NOT NULL CHECK (display_order >= 0)
);

INSERT INTO metadata_addon_ordered (id, revision, name, manifest_url, manifest_json, enabled, display_order)
SELECT id, revision, name, manifest_url, manifest_json, 1, 0
FROM metadata_addon;

DROP TABLE metadata_addon;
ALTER TABLE metadata_addon_ordered RENAME TO metadata_addon;

CREATE TABLE catalog_layout (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    preferences_json TEXT NOT NULL
);
