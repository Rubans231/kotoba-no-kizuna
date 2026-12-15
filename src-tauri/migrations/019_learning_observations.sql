-- What was seen about the player in conversations: how a message showed them
-- to be, and how well they answered a check question (src/lib/learner/).
-- Findings are only drawn from these when they are certain.
CREATE TABLE IF NOT EXISTS learning_observations (
    id TEXT PRIMARY KEY NOT NULL,
    at TEXT NOT NULL,
    subject_id TEXT NOT NULL,
    character_id TEXT NOT NULL,
    kind TEXT NOT NULL, -- state or answer
    value TEXT NOT NULL,
    context TEXT NOT NULL DEFAULT '{}' -- JSON: what the player was reacting to
);
CREATE INDEX IF NOT EXISTS learning_observations_at ON learning_observations (at);
