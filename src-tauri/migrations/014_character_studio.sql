-- The player approves a character's design and her training images, so stages
-- now say who is up next (see src/core/types/studio.ts):
--   design -> design_review -> training_set -> set_review -> ready
-- A failure is an error_message on the current stage instead of its own stage,
-- and a trained LoRA is a lora_path.

-- The player's own look for her. Null means the one she was created with.
ALTER TABLE character_lora_pipeline ADD COLUMN design_prompt TEXT;
ALTER TABLE character_lora_pipeline ADD COLUMN design_tags TEXT;

-- Characters with a finished set keep it. Reopen her in the Studio to review it.
UPDATE character_lora_pipeline SET
    stage = CASE
        WHEN base_image_path IS NULL THEN 'design'
        WHEN lora_path IS NOT NULL OR json_array_length(training_set_paths) >= 24 THEN 'ready'
        WHEN json_array_length(view_profile_paths) > 0 THEN 'training_set'
        ELSE 'design_review'
    END,
    error_message = NULL;
