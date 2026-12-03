ALTER TABLE download_request ADD COLUMN cleanup_pending INTEGER NOT NULL DEFAULT 0 CHECK (cleanup_pending IN (0, 1));

UPDATE download_request SET cleanup_pending = 1
WHERE (state = 'COMPLETED' AND json_extract(execution_json, '$.placement') = 'PLACED'
       AND json_extract(execution_json, '$.placementTemporaryPath') IS NOT NULL)
   OR (state = 'CANCELLED' AND COALESCE(json_extract(execution_json, '$.cancellationCleanupCompleted'), 0) = 0);

CREATE INDEX download_request_cleanup_pending ON download_request(id, generation) WHERE cleanup_pending = 1;
CREATE INDEX download_request_state_id ON download_request(state, id, generation);
