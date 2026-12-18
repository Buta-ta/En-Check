-- LABORATOIRE PGlite UNIQUEMENT. Ne pas déployer : identité, droits et sources
-- paie sont des fixtures, aucun branchement aux données ni aux RPC réelles.
-- L'absence de synchronisation avec les autres clients existants empêche toute
-- utilisation comme protection serveur de production.
do $$ begin
  if current_setting('lab.execution_autorisee', true) is distinct from 'oui' then
    raise exception 'Laboratoire désactivé : ne pas déployer';
  end if;
end $$;
create schema lab_planning;
create table lab_planning.personnes (id text primary key, entreprise text not null, role text not null, planning boolean not null, paie boolean not null);
create table lab_planning.salaries (id text primary key, entreprise text not null);
create table lab_planning.regles (entreprise text primary key, jours integer not null check(jours in (7,30)), revision integer not null check(revision>0));
create table lab_planning.regles_journal (entreprise text, acteur text, ancien integer, nouveau integer, revision integer, modifie_le timestamptz default now());
create table lab_planning.bulletins (id bigint generated always as identity primary key, entreprise text not null, salarie text not null, debut date not null, fin date not null, contenu jsonb not null, etabli_par text not null, etabli_le timestamptz default now(), check(debut<=fin), unique(entreprise,salarie,debut,fin));
create table lab_planning.exceptions (entreprise text not null, salarie text not null, jour date not null, etat text not null, horaire jsonb, revision integer not null, primary key(entreprise,salarie,jour));
create table lab_planning.exceptions_journal (entreprise text, salarie text, jour date, acteur text, motif text, avant jsonb, apres jsonb, bulletin_protege boolean, modifie_le timestamptz default now());

-- Fixtures explicites : valeurs données par les tests, JAMAIS des informations
-- provenant d'un utilisateur réel ou de localStorage.
create function lab_planning.acteur(p_entreprise text, p_module text) returns text language plpgsql as $$
declare p lab_planning.personnes%rowtype;
begin
 select * into p from lab_planning.personnes where id=current_setting('lab.acteur',true) and entreprise=p_entreprise;
 if not found or p.role not in ('admin','manager') or (p_module='planning' and p.planning is not true) or (p_module='paie' and p.paie is not true) then raise exception 'Accès refusé' using errcode='42501'; end if;
 return p.role;
end $$;

create function lab_planning.regler(p_entreprise text, p_jours integer, p_revision integer) returns integer language plpgsql as $$
declare r lab_planning.regles%rowtype; acteur text := current_setting('lab.acteur',true); ancienne integer;
begin
 if lab_planning.acteur(p_entreprise,'planning') <> 'admin' then raise exception 'Administrateur requis' using errcode='42501'; end if;
 if p_jours not in (7,30) or p_jours is null or p_revision is null or p_revision<0 then raise exception 'Règle invalide' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('lab-regles:'||p_entreprise,0));
 select * into r from lab_planning.regles where entreprise=p_entreprise for update;
 ancienne := case when found then r.jours else 7 end;
 if coalesce(r.revision,0) <> p_revision then raise exception 'Règle modifiée ailleurs' using errcode='40001'; end if;
 insert into lab_planning.regles values(p_entreprise,p_jours,p_revision+1) on conflict(entreprise) do update set jours=excluded.jours, revision=excluded.revision;
 insert into lab_planning.regles_journal(entreprise,acteur,ancien,nouveau,revision) values(p_entreprise,acteur,ancienne,p_jours,p_revision+1);
 return p_revision+1;
end $$;

-- Un établissement est une action distincte d'un simple aperçu. Il enregistre
-- une photographie immuable dans CE LABORATOIRE ; aucun envoi ou recalcul.
create function lab_planning.etablir(p_entreprise text,p_salarie text,p_debut date,p_fin date,p_contenu jsonb) returns bigint language plpgsql as $$
declare ident bigint; acteur text := current_setting('lab.acteur',true);
begin
 perform lab_planning.acteur(p_entreprise,'paie');
 if not exists(select 1 from lab_planning.salaries where id=p_salarie and entreprise=p_entreprise) then raise exception 'Salarié indisponible' using errcode='42501'; end if;
 if p_debut is null or p_fin is null or p_fin<p_debut or jsonb_typeof(p_contenu) is distinct from 'object' or p_contenu='{}'::jsonb then raise exception 'Bulletin invalide' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('lab-salarie:'||p_entreprise||':'||p_salarie,0));
 insert into lab_planning.bulletins(entreprise,salarie,debut,fin,contenu,etabli_par) values(p_entreprise,p_salarie,p_debut,p_fin,p_contenu,acteur) returning id into ident;
 return ident;
end $$;

-- Aujourd'hui est une entrée de fixture. En vrai il doit venir de l'horloge
-- serveur et du fuseau validé de l'entreprise, jamais du navigateur.
create function lab_planning.corriger(p_entreprise text,p_salarie text,p_jour date,p_aujourdhui date,p_attendu integer,p_etat text,p_horaire jsonb,p_motif text,p_confirmation boolean) returns integer language plpgsql as $$
declare role_acteur text; delai integer; precedent lab_planning.exceptions%rowtype; avant jsonb; nouveau jsonb; protege boolean; acteur text:=current_setting('lab.acteur',true);
begin
 role_acteur := lab_planning.acteur(p_entreprise,'planning');
 if not exists(select 1 from lab_planning.salaries where id=p_salarie and entreprise=p_entreprise) then raise exception 'Salarié indisponible' using errcode='42501'; end if;
 if p_jour is null or p_aujourdhui is null or p_attendu is null or p_attendu<0 or p_etat not in ('travail','repos','entreprise') or p_etat is null then raise exception 'Entrée invalide' using errcode='22023'; end if;
 if (p_etat='travail' and jsonb_typeof(p_horaire) is distinct from 'object') or (p_etat <> 'travail' and p_horaire is not null) then raise exception 'Horaire invalide' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('lab-regles:'||p_entreprise,0));
 select jours into delai from lab_planning.regles where entreprise=p_entreprise;
 delai := coalesce(delai,7);
 if p_aujourdhui-p_jour > delai then raise exception 'Hors limite' using errcode='22023'; end if;
 if p_jour<p_aujourdhui and (p_motif is null or length(btrim(p_motif))=0) then raise exception 'Motif requis' using errcode='22023'; end if;
 -- Les deux actions partagent le même verrou : aucun établissement concurrent
 -- du laboratoire ne passe entre la vérification et l'écriture.
 perform pg_advisory_xact_lock(hashtextextended('lab-salarie:'||p_entreprise||':'||p_salarie,0));
 select exists(select 1 from lab_planning.bulletins where entreprise=p_entreprise and salarie=p_salarie and p_jour between debut and fin) into protege;
 if protege and role_acteur <> 'admin' then raise exception 'Administrateur requis' using errcode='42501'; end if;
 if protege and (p_motif is null or length(btrim(p_motif))=0 or p_confirmation is distinct from true) then raise exception 'Motif et confirmation requis' using errcode='22023'; end if;
 select * into precedent from lab_planning.exceptions where entreprise=p_entreprise and salarie=p_salarie and jour=p_jour for update;
 if coalesce(precedent.revision,0) <> p_attendu then raise exception 'Exception modifiée ailleurs' using errcode='40001'; end if;
 avant := case when precedent.revision is null then null else jsonb_build_object('etat',precedent.etat,'horaire',precedent.horaire,'revision',precedent.revision) end;
 nouveau := jsonb_build_object('etat',p_etat,'horaire',p_horaire,'revision',p_attendu+1);
 insert into lab_planning.exceptions values(p_entreprise,p_salarie,p_jour,p_etat,p_horaire,p_attendu+1) on conflict(entreprise,salarie,jour) do update set etat=excluded.etat,horaire=excluded.horaire,revision=excluded.revision;
 insert into lab_planning.exceptions_journal(entreprise,salarie,jour,acteur,motif,avant,apres,bulletin_protege) values(p_entreprise,p_salarie,p_jour,acteur,p_motif,avant,nouveau,protege);
 return p_attendu+1;
end $$;

-- L'immutabilité est vérifiée dans la maquette même en cas d'accès SQL direct.
create function lab_planning.refuser_mutation_historique() returns trigger language plpgsql as $$
begin raise exception 'Historique immuable' using errcode='55000'; end $$;
create trigger bulletin_immuable before update or delete on lab_planning.bulletins for each row execute function lab_planning.refuser_mutation_historique();
create trigger journal_exception_immuable before update or delete on lab_planning.exceptions_journal for each row execute function lab_planning.refuser_mutation_historique();
create trigger journal_regles_immuable before update or delete on lab_planning.regles_journal for each row execute function lab_planning.refuser_mutation_historique();
revoke all on schema lab_planning from public;
revoke all on all tables in schema lab_planning from public;
revoke all on all functions in schema lab_planning from public;
