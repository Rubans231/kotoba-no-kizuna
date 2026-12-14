-- What the player learns. Each subject has its own deck, materials, times of
-- day, and its own chat with every companion.
CREATE TABLE IF NOT EXISTS subjects (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '', -- the goal, and what to stick to
    level TEXT NOT NULL DEFAULT '',
    topics TEXT NOT NULL DEFAULT '[]', -- JSON array
    language TEXT NOT NULL DEFAULT '', -- ISO code when the subject is a language, e.g. ja
    deck_id TEXT NOT NULL,
    schedule TEXT NOT NULL DEFAULT '[]', -- JSON array of {days, start, end}
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subject_materials (
    id TEXT PRIMARY KEY NOT NULL,
    subject_id TEXT NOT NULL,
    title TEXT NOT NULL,
    url TEXT NOT NULL DEFAULT '',
    text TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_subject_materials_subject ON subject_materials (subject_id);

-- Replaces conversation_logs, which could only hold one chat per companion.
CREATE TABLE IF NOT EXISTS chat_messages (
    id TEXT PRIMARY KEY NOT NULL,
    conversation_id TEXT NOT NULL, -- <subject>:<companion instance>, or 'headmaster'
    sender TEXT CHECK(sender IN ('player', 'companion')) NOT NULL,
    text TEXT NOT NULL,
    translation TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '{}', -- JSON: taught words, quote, sources, proposals
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chat_messages_conversation ON chat_messages (conversation_id, created_at);

INSERT OR IGNORE INTO chat_messages (id, conversation_id, sender, text, details, created_at)
    SELECT message_id, 'subject_japanese:' || instance_id, sender, raw_text,
        CASE WHEN json_valid(japanese_tokens) THEN json_object('vocab', json(japanese_tokens)) ELSE '{}' END,
        strftime('%Y-%m-%dT%H:%M:%fZ', timestamp)
    FROM conversation_logs ORDER BY timestamp, rowid;

-- Explanations the player asked for, shown when hovering over the passage.
CREATE TABLE IF NOT EXISTS annotations (
    id TEXT PRIMARY KEY NOT NULL,
    message_id TEXT NOT NULL,
    start_offset INTEGER NOT NULL,
    end_offset INTEGER NOT NULL,
    meaning TEXT NOT NULL,
    context TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_annotations_message ON annotations (message_id);
