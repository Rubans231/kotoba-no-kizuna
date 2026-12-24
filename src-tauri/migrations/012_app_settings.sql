-- Values are JSON. A missing key means the default in src/core/types/settings.ts.
CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
);
