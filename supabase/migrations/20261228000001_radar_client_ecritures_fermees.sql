-- Le Radar est consulté par le Dashboard et la page Signaux en lecture seule.
-- Aucun consommateur applicatif n'écrit directement dans ces trois tables.
-- Les écritures métier doivent passer par des détecteurs/RPC contrôlés :
-- une session navigateur ne doit pas pouvoir fabriquer/modifier un signal,
-- changer une configuration de canal ou écrire les préférences d'un autre compte.
-- Les SELECT existants et l'exécution des détecteurs par service_role restent
-- inchangés. Une future interface de réglage devra ajouter des RPC dédiées,
-- avec autorisation par entreprise/utilisateur, avant de rétablir ces droits.
begin;

revoke insert, update, delete, truncate, references, trigger
  on public.radar_signals from authenticated;
revoke insert, update, delete, truncate, references, trigger
  on public.radar_signal_config from authenticated;
revoke insert, update, delete, truncate, references, trigger
  on public.radar_user_preferences from authenticated;

-- Réaffirmer explicitement les lectures déjà prévues par le socle Radar.
grant select on public.radar_signals to authenticated;
grant select on public.radar_signal_config to authenticated;
grant select on public.radar_user_preferences to authenticated;

commit;
