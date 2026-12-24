-- Non-secret session generation invalidates previously issued sessions on deactivation.
ALTER TABLE users ADD COLUMN session_version TEXT NOT NULL DEFAULT 'initial';
