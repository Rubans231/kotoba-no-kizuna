-- What the background generation made that isn't a character's art: shop item
-- pictures, expression frames, a face's position (src/lib/generation/). The
-- value is a file path or JSON. A missing key is what gets made next.
CREATE TABLE IF NOT EXISTS generated_assets (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL,
    created_at TEXT NOT NULL
);
