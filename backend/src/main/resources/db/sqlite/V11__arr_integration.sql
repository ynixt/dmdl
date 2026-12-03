CREATE TABLE arr_release_ticket (
    id TEXT PRIMARY KEY NOT NULL,
    release_json TEXT NOT NULL,
    expires_at INTEGER NOT NULL
);

CREATE INDEX arr_release_ticket_expiry ON arr_release_ticket(expires_at);

CREATE TABLE arr_submission (
    id TEXT PRIMARY KEY NOT NULL,
    release_json TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    request_id TEXT UNIQUE REFERENCES download_request(id) DEFERRABLE INITIALLY DEFERRED,
    removed INTEGER NOT NULL DEFAULT 0 CHECK (removed IN (0, 1))
);

CREATE INDEX arr_submission_pending_expiry ON arr_submission(expires_at) WHERE request_id IS NULL;
