-- Plusieurs images par actualité et par spectacle (carrousel).
-- image_url est conservée : elle contient toujours la première image (couverture des listes et de l'accueil).
-- Idempotent : peut être rejouée sans risque.

ALTER TABLE spectacles ADD COLUMN IF NOT EXISTS images JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE actualites ADD COLUMN IF NOT EXISTS images JSONB NOT NULL DEFAULT '[]'::jsonb;

UPDATE spectacles SET images = jsonb_build_array(image_url)
 WHERE image_url IS NOT NULL AND image_url <> '' AND images = '[]'::jsonb;
UPDATE actualites SET images = jsonb_build_array(image_url)
 WHERE image_url IS NOT NULL AND image_url <> '' AND images = '[]'::jsonb;
