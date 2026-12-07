-- L'ancienne page efface toute la table malgré un compteur limité à la période.
-- Suspendre le droit direct avant l'activation du correctif limité aux IDs.
revoke delete on public.push_logs from authenticated;
