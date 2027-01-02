-- Stockage privé uniquement ; canaux fermés, aucune RPC ni planification.
begin;
create table public.prototype_rappel_accident (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.enterprises(id) on delete cascade,
  accident_id uuid not null references public.work_accidents(id) on delete restrict,
  createur_id uuid not null references public.admins(id) on delete restrict,
  -- Instantané d'identité et des événements pour invalider l'autorisation si
  -- le compte change ou subit une action de sécurité après la création.
  createur_auth_id uuid not null references auth.users(id) on delete restrict,
  auth_modifie_le timestamptz not null,
  dernier_evenement_id bigint not null,
  demarche text not null check (demarche in ('cnss','inspection','les_deux')),
  echeance timestamptz not null check (isfinite(echeance)),
  email boolean not null,
  push boolean not null,
  etat text not null default 'programme' check (etat in ('programme','en_traitement','annule')),
  cree_le timestamptz not null default now(),
  reclame_le timestamptz,
  check (email or push)
);
create index prototype_rappel_accident_a_traiter on public.prototype_rappel_accident(echeance,id) where etat='programme';
alter table public.prototype_rappel_accident enable row level security;
revoke all on public.prototype_rappel_accident from public, anon, authenticated;
grant all on public.prototype_rappel_accident to service_role;

-- Une ligne par canal ; une tentative démarrée ne repart jamais automatiquement.
create table public.prototype_rappel_livraison (
  rappel_id uuid not null references public.prototype_rappel_accident(id) on delete cascade,
  canal text not null check (canal in ('email','push')),
  etat text not null default 'attente' check (etat in ('attente','envoi','accepte','echec','incertain','annule')),
  code text,
  modifie_le timestamptz not null default now(),
  primary key(rappel_id,canal)
);
alter table public.prototype_rappel_livraison enable row level security;
revoke all on public.prototype_rappel_livraison from public,anon,authenticated;
grant all on public.prototype_rappel_livraison to service_role;

-- Interrupteurs fermés par défaut, modifiables uniquement côté serveur après
-- revue et vérification des services, jamais par le navigateur.
create table public.prototype_rappel_configuration (
  singleton boolean primary key default true check(singleton),
  email_actif boolean not null default false,
  push_actif boolean not null default false
);
insert into public.prototype_rappel_configuration(singleton) values(true);
alter table public.prototype_rappel_configuration enable row level security;
revoke all on public.prototype_rappel_configuration from public,anon,authenticated;
grant all on public.prototype_rappel_configuration to service_role;

commit;
