-- Every image made for a character, including ones that were rejected or
-- replaced. Shown in the Archive tab. Rows are never deleted.
CREATE TABLE IF NOT EXISTS character_images (
    path TEXT PRIMARY KEY NOT NULL,
    character_id TEXT NOT NULL,
    kind TEXT NOT NULL, -- design | view | training | scene | sprite | splash | lora_test
    prompt TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_character_images_character ON character_images (character_id);

-- What existed before this table.
INSERT OR IGNORE INTO character_images (path, character_id, kind)
    SELECT base_image_path, character_id, 'design' FROM character_lora_pipeline WHERE base_image_path IS NOT NULL;
INSERT OR IGNORE INTO character_images (path, character_id, kind)
    SELECT image.value, p.character_id, 'view' FROM character_lora_pipeline p, json_each(p.view_profile_paths) image;
INSERT OR IGNORE INTO character_images (path, character_id, kind)
    SELECT json_extract(image.value, '$.path'), p.character_id, 'training'
    FROM character_lora_pipeline p, json_each(p.training_set_paths) image;
INSERT OR IGNORE INTO character_images (path, character_id, kind)
    SELECT chat_background_image_path, character_id, 'scene' FROM character_art WHERE chat_background_image_path IS NOT NULL;
INSERT OR IGNORE INTO character_images (path, character_id, kind)
    SELECT sprite_image_path, character_id, 'sprite' FROM character_art WHERE sprite_image_path IS NOT NULL;
INSERT OR IGNORE INTO character_images (path, character_id, kind)
    SELECT splash_image_path, character_id, 'splash' FROM character_art WHERE splash_image_path IS NOT NULL;
