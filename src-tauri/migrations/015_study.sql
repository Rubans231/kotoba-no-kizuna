-- Decks and cards for any topic, replacing srs_registry and vocab_dictionary.
-- Those two are no longer read; they stay so that nothing is lost.
CREATE TABLE IF NOT EXISTS decks (
    id TEXT PRIMARY KEY NOT NULL,
    parent_id TEXT,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    options TEXT NOT NULL DEFAULT '{}', -- JSON, only what differs from the parent deck or the defaults
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cards (
    id TEXT PRIMARY KEY NOT NULL,
    deck_id TEXT NOT NULL,
    front TEXT NOT NULL,
    reading TEXT NOT NULL DEFAULT '',
    back TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    mnemonic TEXT NOT NULL DEFAULT '',
    tags TEXT NOT NULL DEFAULT '[]', -- JSON array
    character_id TEXT, -- the companion who taught it
    state TEXT NOT NULL DEFAULT 'new', -- new | learning | review | relearning
    due TEXT NOT NULL,
    stability REAL NOT NULL DEFAULT 0,
    difficulty REAL NOT NULL DEFAULT 0,
    scheduled_days REAL NOT NULL DEFAULT 0,
    step INTEGER NOT NULL DEFAULT 0,
    reps INTEGER NOT NULL DEFAULT 0,
    lapses INTEGER NOT NULL DEFAULT 0,
    last_review TEXT,
    suspended INTEGER NOT NULL DEFAULT 0,
    buried_until TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cards_deck ON cards (deck_id);

CREATE TABLE IF NOT EXISTS review_log (
    id TEXT PRIMARY KEY NOT NULL,
    card_id TEXT NOT NULL,
    deck_id TEXT NOT NULL,
    day TEXT NOT NULL, -- study day (YYYY-MM-DD, local, starting at the hour set in Settings)
    reviewed_at TEXT NOT NULL,
    rating INTEGER NOT NULL, -- 1 again, 2 hard, 3 good, 4 easy
    state_before TEXT NOT NULL,
    duration_ms INTEGER NOT NULL,
    practice INTEGER NOT NULL DEFAULT 0 -- 1: extra practice that didn't change the schedule
);
CREATE INDEX IF NOT EXISTS idx_review_log_day ON review_log (day);

CREATE TABLE IF NOT EXISTS focus_log (
    id TEXT PRIMARY KEY NOT NULL,
    day TEXT NOT NULL,
    minutes INTEGER NOT NULL,
    finished_at TEXT NOT NULL
);

-- Words taught so far, one deck per built-in companion under "Japanese".
-- (The app creates the same decks when they are missing.)
INSERT OR IGNORE INTO decks (id, parent_id, name, created_at)
    SELECT 'deck_japanese', NULL, 'Japanese', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    WHERE EXISTS (SELECT 1 FROM srs_registry);
INSERT OR IGNORE INTO decks (id, parent_id, name, created_at)
    SELECT DISTINCT 'deck_' || v.taught_by_character_id, 'deck_japanese',
        COALESCE(
            (SELECT p.specialty FROM procedural_characters p WHERE p.character_id = v.taught_by_character_id),
            CASE v.taught_by_character_id
                WHEN 'aoi_grammar' THEN 'Grammar'
                WHEN 'rin_slang' THEN 'Slang & Internet Culture'
                WHEN 'yui_kanji' THEN 'Kanji'
                WHEN 'sora_news' THEN 'News & Business Japanese'
                ELSE 'Other words'
            END),
        strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    FROM vocab_dictionary v WHERE EXISTS (SELECT 1 FROM srs_registry);

-- SM-2 to FSRS: the interval becomes the stability (both mean "90% recall after
-- this long"), and the ease factor maps onto the 1-10 difficulty scale.
INSERT OR IGNORE INTO cards (id, deck_id, front, reading, back, notes, mnemonic, tags, character_id, state, due,
                             stability, difficulty, scheduled_days, reps, last_review, created_at, updated_at)
    SELECT 'card_' || s.item_id,
        CASE WHEN v.word IS NULL THEN 'deck_japanese' ELSE 'deck_' || v.taught_by_character_id END,
        substr(s.item_id, instr(s.item_id, ':') + 1),
        COALESCE(v.reading, ''),
        COALESCE(v.meaning, ''),
        TRIM(COALESCE(v.nuance, '') || CASE
            WHEN json_array_length(COALESCE(v.related_words, '[]')) > 0
            THEN char(10) || 'Related: ' || (SELECT group_concat(r.value, ', ') FROM json_each(v.related_words) r)
            ELSE '' END, char(10)),
        COALESCE(v.mnemonic, ''),
        CASE WHEN COALESCE(v.meaning, '') = '' THEN '["incomplete"]' ELSE '[]' END,
        v.taught_by_character_id,
        CASE WHEN s.last_review_time IS NULL THEN 'new' ELSE 'review' END,
        s.next_review_time,
        CASE WHEN s.last_review_time IS NULL THEN 0 ELSE MAX(s.interval_days, 1) END,
        CASE WHEN s.last_review_time IS NULL THEN 0 ELSE MIN(10, MAX(1, 5 + (2.5 - s.ease_factor) * 4.17)) END,
        s.interval_days,
        s.repetitions,
        s.last_review_time,
        COALESCE(strftime('%Y-%m-%dT%H:%M:%fZ', v.first_taught_at), s.last_review_time, s.next_review_time),
        strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    FROM srs_registry s
    LEFT JOIN vocab_dictionary v ON v.word = substr(s.item_id, instr(s.item_id, ':') + 1);
