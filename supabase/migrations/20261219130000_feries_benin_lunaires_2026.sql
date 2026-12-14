-- Complément national BJ pour 2026 : loi 90-019 du 27 juillet 1990, art. 1–2.
-- Sources annuelles et limites de preuve : docs/JOURS-FERIES-MODELE-BENIN.md.
-- Korité 20/03 : communiqué rapporté par Benin News le 18/03/2026.
-- Tabaski 27/05 : communiqué n° 008 du 22/05/2026 (copie PDF lue).
-- Maouloud 25/08 : communiqué officiel indexé, recoupé presse.
-- Aucun changement des entreprises, overrides, autres pays ou fêtes existantes.
-- Non récurrent : ces dates ne valent PAS pour 2027.
-- Taux : valeur par défaut existante du catalogue, pas une nouvelle règle de paie.
INSERT INTO public.public_holidays
  (enterprise_id, country_code, name, date, is_recurring, is_worked)
SELECT NULL, 'BJ', ajout.name, ajout.date, false, false
FROM (VALUES
  ('Korité', DATE '2026-03-20'),
  ('Tabaski', DATE '2026-05-27'),
  ('Maouloud', DATE '2026-08-25')
) AS ajout(name, date)
WHERE NOT EXISTS (
  SELECT 1 FROM public.public_holidays AS existant
  WHERE existant.enterprise_id IS NULL
    AND upper(existant.country_code) IN ('BJ', 'BEN')
    AND existant.date = ajout.date
);
