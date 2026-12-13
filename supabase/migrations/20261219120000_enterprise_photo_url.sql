-- Ajout de la colonne photo_url sur enterprises (logo/photo de la fiche employeur)
-- Utilisée par FicheEmployeurModal (preview immédiate, upload bucket photos, max 5 Mo)
ALTER TABLE enterprises ADD COLUMN IF NOT EXISTS photo_url TEXT;

-- Recharger le cache schéma PostgREST après ajout de colonne
SELECT pg_notify('postgrest', 'reload');
