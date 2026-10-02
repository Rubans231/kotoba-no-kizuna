-- Transparent character sprite (layered over the chat scene) plus provenance
-- for the sprite and the gacha splash art. *_source records which identity
-- source produced the image - none | prompt | ipadapter | lora - so art made
-- before a character's LoRA existed can be regenerated once she has one.
ALTER TABLE character_art ADD COLUMN sprite_image_path TEXT;
ALTER TABLE character_art ADD COLUMN sprite_source TEXT NOT NULL DEFAULT 'none';
ALTER TABLE character_art ADD COLUMN splash_source TEXT NOT NULL DEFAULT 'none';
