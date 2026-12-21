-- Lecture mode: a companion teaches a lesson section by section, the player can
-- raise a hand at any time, and homework comes out of it (src/lib/lecture/).
CREATE TABLE IF NOT EXISTS lectures (
    id TEXT PRIMARY KEY NOT NULL,
    subject_id TEXT NOT NULL,
    instance_id TEXT NOT NULL,   -- the companion who teaches
    character_id TEXT NOT NULL,
    topic TEXT NOT NULL,
    title TEXT NOT NULL,
    objectives TEXT NOT NULL DEFAULT '[]',  -- JSON: strings
    sections TEXT NOT NULL DEFAULT '[]',    -- JSON: { title, points[] }
    position INTEGER NOT NULL DEFAULT 0,    -- sections taught so far
    status TEXT NOT NULL DEFAULT 'planning', -- planning, running or done
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS lectures_subject ON lectures (subject_id);

CREATE TABLE IF NOT EXISTS lecture_turns (
    id TEXT PRIMARY KEY NOT NULL,
    lecture_id TEXT NOT NULL,
    who TEXT NOT NULL,        -- teacher or student
    kind TEXT NOT NULL,       -- lecture, hand, answer, recap or homework
    section INTEGER NOT NULL, -- which section it was said in; -1 before the first
    text TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS lecture_turns_lecture ON lecture_turns (lecture_id, created_at);

CREATE TABLE IF NOT EXISTS assignments (
    id TEXT PRIMARY KEY NOT NULL,
    subject_id TEXT NOT NULL,
    lecture_id TEXT,           -- null for one asked for on its own
    instance_id TEXT NOT NULL,
    character_id TEXT NOT NULL,
    title TEXT NOT NULL,
    instructions TEXT NOT NULL,
    kind TEXT NOT NULL,        -- short_answer, essay, exercise or reflection
    due_on TEXT NOT NULL,      -- a study day, YYYY-MM-DD
    status TEXT NOT NULL DEFAULT 'open', -- open, submitted or graded
    answer TEXT NOT NULL DEFAULT '',
    attempts INTEGER NOT NULL DEFAULT 0,
    score INTEGER,
    feedback TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    submitted_at TEXT,
    graded_at TEXT
);
CREATE INDEX IF NOT EXISTS assignments_subject ON assignments (subject_id);
