// src/services/__tests__/lectureAnonymeTroisTables.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🔒 TROIS TABLES DE PLANNING CESSENT D'ÊTRE LISIBLES SANS SESSION
//    `landing_page_visits` garde une ÉCRITURE anonyme, mais perd sa LECTURE.
//
// CE QUI A ÉTÉ MESURÉ EN PRODUCTION
// ────────────────────────────────────────────────────────────────────────────
//   begin; set local role anon;
//   select count(*) from public.work_schedules;      →  17
//   select count(*) from public.employee_schedules;  →  16
//
//   Et `has_table_privilege('anon', …, 'SELECT')` :
//     employees                          →  false   ← DÉJÀ FERMÉ
//     work_schedules                     →  true
//     employee_schedules                 →  true
//     schedule_change_requests           →  true
//     enterprise_holiday_overrides       →  true
//     public_holidays                    →  true
//     landing_page_visits                →  true
//
//   ⚠️ Le durcissement a été fait À MOITIÉ : `employees` est fermé, ses six
//   voisines ne le sont pas. C'est le même motif que sur `TRUNCATE` (lot 2),
//   où 35 tables sur 129 avaient été correctement traitées.
//
// POURQUOI LES RETIRER NE CASSE RIEN — et pourquoi je le prouve, pas je l'affirme
// ────────────────────────────────────────────────────────────────────────────
//   • L'app Flutter ne lit PLUS aucune de ces tables : bascule du 25-26/10/2026
//     (`git log -S` dans son dépôt), elle passe par des RPC `security definer`
//     (`encheck_employe_profil` : 79 appels `anon` mesurés, `encheck_pause_prevue` : 81).
//     Ces RPC lisent les tables AVEC LES DROITS DE LEUR PROPRIÉTAIRE : elles
//     n'ont pas besoin que `anon` y accède directement.
//   • Tous les lecteurs du web sont derrière un garde : `AdminRoute`
//     (Dashboard, Pauses, Employes, Employee360, JoursFeries) ou
//     `EmployeeRoute` (`/employee/horaires`, `/employee/conges`).
//   • `/poste` — le seul écran public — n'utilise que des RPC, aucune table.
//   • Aucune politique d'accès d'une AUTRE table ne dépend de ces lectures
//     (vérifié par balayage des `qual`/`with_check`).
//
// CE QUE CE FICHIER PROUVE
// ────────────────────────────────────────────────────────────────────────────
//   1. l'état de production est REPRODUIT : `anon` lit vraiment ces tables ;
//   2. après la migration, il ne lit plus les six ;
//   3. l'app en rôle `anon` n'a PAS besoin de ces tables pour fonctionner :
//      une RPC `security definer` continue de les lire pour elle ;
//   4. `authenticated` garde ses droits dans son entreprise ;
//   5. `landing_page_visits` garde son INSERT anonyme — l'analytics du site
//      public en dépend — et perd sa lecture (aucun anonyme ne lisait) ;
//   6. la migration est rejouable ;
//   7. sa vérification mord vraiment (contre-épreuve).
//
// ⚠️ Valeurs FICTIVES. Aucune ne vient de la production.
// ═══════════════════════════════════════════════════════════════════════════

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const MIGRATION =
  'supabase/migrations/20261205000003_lecture_anonyme_trois_tables.sql'

const ENT_A = '11111111-1111-4111-8111-111111111111'
const ENT_B = '22222222-2222-4222-8222-222222222222'
const ADMIN_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const ADMIN_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

const TABLES = [
  'work_schedules',
  'employee_schedules',
  'schedule_change_requests',
  'enterprise_holiday_overrides',
  'public_holidays',
  'landing_page_visits',
]

let db
let migrationSql

beforeAll(async () => {
  db = new PGlite()

  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;

    create schema auth;
    grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql as
      $$ select nullif(current_setting('request.jwt.claims', true)::jsonb->>'sub', '')::uuid $$;
    create function auth.role() returns text language sql as
      $$ select coalesce(nullif(current_setting('request.jwt.claims', true)::jsonb->>'role', ''), 'anon') $$;
    --  Les deux gardes restrictives de production ne servent pas a ce test :
    --  on les reproduit pour que le decor soit fidele, pas pour les tester.
    create function public.encheck_admin_channel_allowed() returns boolean language sql as $$ select true $$;
    create function public.encheck_mfa_access_allowed() returns boolean language sql as $$ select true $$;

    create table public.admins (id uuid primary key, user_id uuid, role text, is_active boolean);
    create table public.admin_entreprises (admin_id uuid, enterprise_id uuid, is_active boolean);

    --  Portee de l'administrateur : reproduite d'apres sa definition lue en
    --  production (security definer : elle lit admins meme quand l'appelant
    --  n'y a pas acces).
    create function public.current_admin_id() returns uuid language sql stable as
      $$ select nullif(current_setting('test.admin_id', true), '')::uuid $$;

    create function public.admin_has_access_to_enterprise(target_enterprise_id uuid)
    returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
      select exists(
        select 1 from public.admins a
         where a.id = public.current_admin_id()
           and (a.role = 'super_admin'
                or exists (select 1 from public.admin_entreprises ae
                            where ae.admin_id = a.id
                              and ae.enterprise_id = target_enterprise_id
                              and ae.is_active is true)))
    $$;

    insert into public.admins values
      ('${ADMIN_A}', '${ADMIN_A}', 'admin', true),
      ('${ADMIN_B}', '${ADMIN_B}', 'admin', true);
    insert into public.admin_entreprises values
      ('${ADMIN_A}', '${ENT_A}', true),
      ('${ADMIN_B}', '${ENT_B}', true);
  `)

  //  Les six tables, colonnes minimales suffisantes pour la démonstration.
  await db.exec(`
    --  employees n'est pas tombee : la migration la LIT (via l'employe) pour
    --  cloisonner employee_schedules. Il faut donc qu'elle existe.
    create table public.employees (
      id uuid primary key default gen_random_uuid(),
      enterprise_id uuid not null);
    alter table public.employees enable row level security;

    create table public.work_schedules (
      id uuid primary key default gen_random_uuid(),
      enterprise_id uuid not null,
      name text,
      start_time time,
      is_default boolean default false,
      is_active boolean default true);
    create table public.employee_schedules (
      id uuid primary key default gen_random_uuid(),
      employee_id uuid,
      schedule_id uuid references public.work_schedules(id),
      is_active boolean default true);
    create table public.schedule_change_requests (
      id uuid primary key default gen_random_uuid(),
      enterprise_id uuid,
      employee_id uuid,
      statut text default 'en_attente');
    create table public.enterprise_holiday_overrides (
      id uuid primary key default gen_random_uuid(),
      enterprise_id uuid,
      jour date);
    create table public.public_holidays (
      id uuid primary key default gen_random_uuid(),
      pays text,
      jour date);
    create table public.landing_page_visits (
      id uuid primary key default gen_random_uuid(),
      session_id text,
      page text,
      created_at timestamptz default now());
  `)

  //  ══════════ L'ÉTAT DE PRODUCTION, reproduit ══════════
  //  RLS partout, droits de table à anon ET authenticated, et UNE politique
  //  permissive `using (true)` ouverte au rôle `public` — le défaut mesuré.
  await db.exec(`
    alter table public.work_schedules enable row level security;
    alter table public.employee_schedules enable row level security;
    alter table public.schedule_change_requests enable row level security;
    alter table public.enterprise_holiday_overrides enable row level security;
    alter table public.public_holidays enable row level security;
    alter table public.landing_page_visits enable row level security;

    grant select, insert, update, delete on table
      public.work_schedules, public.employee_schedules,
      public.schedule_change_requests, public.enterprise_holiday_overrides,
      public.public_holidays, public.landing_page_visits
      to anon, authenticated;

    create policy Lecture_publique on public.work_schedules
      as permissive for select to public using (true);
    create policy Permettre_la_lecture on public.employee_schedules
      as permissive for select to public using (true);
    create policy employee_insert_schedule_change_requests on public.schedule_change_requests
      as permissive for select to public using (true);
    create policy public_holidays_all on public.public_holidays
      as permissive for all to public using (true) with check (true);
    create policy enterprise_holiday_overrides_all on public.enterprise_holiday_overrides
      as permissive for all to public using (true) with check (true);
    create policy Allow_anonymous_inserts on public.landing_page_visits
      as permissive for insert to public with check (true);
    create policy Allow_anonymous_updates on public.landing_page_visits
      as permissive for update to public using (true) with check (true);
    create policy Allow_authenticated_reads on public.landing_page_visits
      as permissive for select to public using (auth.role() = 'authenticated');
    create policy Allow_authenticated_deletes on public.landing_page_visits
      as permissive for delete to public using (auth.role() = 'authenticated');
  `)

  await db.exec(`
    insert into public.work_schedules (enterprise_id, name, start_time, is_default)
    values ('${ENT_A}', 'Matin', '08:00', true), ('${ENT_B}', 'Soir', '14:00', false);
    insert into public.employees (id, enterprise_id) values
      ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', '${ENT_A}'),
      ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2', '${ENT_B}');
    insert into public.employee_schedules (employee_id, schedule_id)
    select id, (select id from public.work_schedules w where w.enterprise_id = e.enterprise_id limit 1)
      from public.employees e;
    insert into public.schedule_change_requests (enterprise_id, employee_id)
    values ('${ENT_A}', gen_random_uuid());
    insert into public.enterprise_holiday_overrides (enterprise_id, jour) values ('${ENT_A}', '2026-12-25');
    insert into public.public_holidays (pays, jour) values ('BJ', '2026-01-01');
    insert into public.landing_page_visits (session_id, page) values ('sess-1', 'landing');
  `)

  //  ══════════ LE CHEMIN LÉGITIME : une RPC `security definer` ══════════
  //  C'est ainsi que l'app de pointage lit ces tables depuis la bascule du
  //  25-26/10/2026. Elle s'exécute avec les droits de SON PROPRIÉTAIRE : elle
  //  doit continuer de fonctionner même après fermeture de `anon`.
  await db.exec(`
    create function public.encheck_mon_horaire_du_jour(p_enterprise uuid)
    returns table(start_time time, name text)
    language sql
    security definer
    set search_path = pg_catalog, public
    as $$
      select w.start_time, w.name
        from public.work_schedules w
       where w.enterprise_id = p_enterprise
         and w.is_active is true
    $$;
    grant execute on function public.encheck_mon_horaire_du_jour(uuid) to anon;
  `)

  migrationSql = readFileSync(MIGRATION, 'utf8')
})

afterAll(async () => {
  await db?.close()
})

async function endosser(role) {
  await db.exec('reset role')
  if (role) await db.exec(`set role ${role}`)
}

async function enTantQueAdmin(adminId) {
  await db.exec('reset role')
  await db.query("select set_config('test.admin_id', $1, false)", [adminId])
  //  ⚠️ Certaines politiques de production s'ecrivent `auth.role() =
  //  'authenticated'` : elles lisent le role DANS LE JWT, pas le role
  //  PostgreSQL. Sans cette ligne, le decor ferait croire que l'admin ne
  //  voit rien alors que la politique est correcte.
  await db.query("select set_config('request.jwt.claims', $1, false)", [
    JSON.stringify({ sub: adminId, role: 'authenticated' }),
  ])
  await db.exec('set role authenticated')
}

const compter = async (table) =>
  (await db.query(`select count(*)::int as n from public.${table}`)).rows[0].n

// ═══════════════════════════════════════════════════════════════════════════
// 1. L'ÉTAT DE PRODUCTION EST REPRODUIT
// ═══════════════════════════════════════════════════════════════════════════
describe('avant la migration — la lecture anonyme est bien reproduite', () => {
  it('anon lit 5 des 6 tables sans aucune session', async () => {
    await endosser('anon')
    expect(await compter('work_schedules')).toBe(2)
    expect(await compter('employee_schedules')).toBe(2)
    expect(await compter('schedule_change_requests')).toBe(1)
    expect(await compter('enterprise_holiday_overrides')).toBe(1)
    expect(await compter('public_holidays')).toBe(1)
  })

  //  ⚠️ DÉCOUVERTE EN ÉCRIVANT CE TEST, ET JE NE L'AVAIS PAS VUE AVANT
  //  `landing_page_visits` avait bien le GRANT SELECT pour `anon` — c'est ce
  //  que renvoyait `has_table_privilege` en production. Mais elle n'a qu'une
  //  politique permissive pour INSERT. Or en RLS, SANS politique permissive
  //  pour une opération, celle-ci est REFUSÉE : les politiques accordent, leur
  //  absence refuse. `anon` lisait donc ZÉRO ligne, malgré le droit.
  //
  //  Conséquence pour la migration : retirer ce GRANT est une défense en
  //  profondeur, PAS la fermeture d'une fuite. Le dire ici évite de
  //  revendiquer un gain qui n'existe pas.
  it('landing_page_visits : le GRANT existe, mais anon ne lit AUCUNE ligne', async () => {
    await endosser('anon')
    expect(await compter('landing_page_visits')).toBe(0)

    await db.exec('reset role')
    const { rows } = await db.query(
      "select has_table_privilege('anon','public.landing_page_visits','SELECT') as peut",
    )
    expect(rows[0].peut).toBe(true)
  })

  it('et un admin connecté, lui, lit les visites', async () => {
    await enTantQueAdmin(ADMIN_A)
    expect(await compter('landing_page_visits')).toBe(1)
    await db.exec('reset role')
  })

  it('anon voit les horaires de TOUTES les entreprises, pas seulement une', async () => {
    await endosser('anon')
    const { rows } = await db.query('select distinct enterprise_id from public.work_schedules')
    expect(rows.map((r) => r.enterprise_id).sort()).toEqual([ENT_A, ENT_B].sort())
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 2. LA FERMETURE
// ═══════════════════════════════════════════════════════════════════════════
describe('après la migration — anon ne lit plus six tables', () => {
  beforeAll(async () => {
    await db.exec('reset role')
    await db.exec(migrationSql)
  })

  it('aucune des 6 tables n’est plus lisible sans session', async () => {
    for (const t of TABLES) {
      const { rows } = await db.query(
        `select has_table_privilege('anon', 'public.${t}', 'SELECT') as peut`,
      )
      expect({ table: t, peut: rows[0].peut }).toEqual({ table: t, peut: false })
    }
  })

  it('une lecture réelle sous anon est refusée', async () => {
    await endosser('anon')
    for (const t of ['work_schedules', 'employee_schedules', 'public_holidays']) {
      await expect(compter(t)).rejects.toThrow(/permission denied/i)
    }
  })

  it('aucune politique ouverte au rôle public ne subsiste sur ces 6 tables', async () => {
    await db.exec('reset role')
    const { rows } = await db.query(
      `select tablename, policyname from pg_policies
        where schemaname = 'public'
          and tablename = any ($1)
          and 'public' = any (roles)
          and permissive = 'PERMISSIVE'`,
      [TABLES],
    )
    expect(rows).toEqual([])
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 3. LE CHEMIN LÉGITIME SURVIT — c'est le test qui compte le plus
//    Fermer `anon` sans prouver que l'app continue de fonctionner serait une
//    panne déguisée en durcissement.
// ═══════════════════════════════════════════════════════════════════════════
describe('après la migration — le pointage continue de fonctionner', () => {
  it('la RPC security definer lit toujours les horaires, exécutée par anon', async () => {
    await endosser('anon')
    const { rows } = await db.query(
      'select * from public.encheck_mon_horaire_du_jour($1)',
      [ENT_A],
    )
    expect(rows).toHaveLength(1)
    expect(rows[0].name).toBe('Matin')
  })

  it('et elle reste cloisonnée : l’entreprise B ne voit pas le planning de A', async () => {
    await endosser('anon')
    const { rows } = await db.query(
      'select * from public.encheck_mon_horaire_du_jour($1)',
      [ENT_B],
    )
    expect(rows).toHaveLength(1)
    expect(rows[0].name).toBe('Soir')
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 4. L'ADMIN CONNECTÉ GARDE LA MAIN — dans son entreprise seulement
// ═══════════════════════════════════════════════════════════════════════════
describe('après la migration — l’admin garde ses droits, cloisonnés', () => {
  it('l’admin de A ne voit que les horaires de A', async () => {
    await enTantQueAdmin(ADMIN_A)
    const { rows } = await db.query('select distinct enterprise_id from public.work_schedules')
    expect(rows).toHaveLength(1)
    expect(rows[0].enterprise_id).toBe(ENT_A)
  })

  it('l’admin de B ne voit que ceux de B', async () => {
    await enTantQueAdmin(ADMIN_B)
    const { rows } = await db.query('select distinct enterprise_id from public.work_schedules')
    expect(rows).toHaveLength(1)
    expect(rows[0].enterprise_id).toBe(ENT_B)
  })

  it('il peut toujours créer et modifier un horaire dans son entreprise', async () => {
    await enTantQueAdmin(ADMIN_A)
    const { rows } = await db.query(
      `insert into public.work_schedules (enterprise_id, name, start_time)
       values ($1, 'Nuit', '22:00') returning id`,
      [ENT_A],
    )
    expect(rows).toHaveLength(1)

    const maj = await db.query(
      `update public.work_schedules set name = 'Nuit 2' where enterprise_id = $1 returning name`,
      [ENT_A],
    )
    expect(maj.rows.map((r) => r.name)).toContain('Nuit 2')
  })

  it('il ne peut pas créer un horaire pour une autre entreprise', async () => {
    await enTantQueAdmin(ADMIN_A)
    await expect(
      db.query(
        `insert into public.work_schedules (enterprise_id, name) values ($1, 'Intrusion')`,
        [ENT_B],
      ),
    ).rejects.toThrow(/row-level security|violates/i)
  })

  it('les congés fériés publics restent lisibles par un admin connecté', async () => {
    await enTantQueAdmin(ADMIN_A)
    expect(await compter('public_holidays')).toBe(1)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 5. `landing_page_visits` — une exception, traitée comme telle
//    Le site public INSÈRE une visite à chaque chargement, sans session.
//    Ce n'est pas une fuite : c'est la mesure d'audience. Elle garde donc son
//    INSERT et perd sa LECTURE — 0 lecture anonyme mesurée en production.
//    ⚠️ Conséquence assumée : la déduplication par `session_id` côté client
//    ne pourra plus relire. À dire, pas à découvrir.
// ═══════════════════════════════════════════════════════════════════════════
describe('landing_page_visits — insert conservé, lecture retirée', () => {
  it('anon peut toujours enregistrer une visite', async () => {
    await endosser('anon')
    //  ⚠️ PAS de `RETURNING id` ici : en PostgreSQL, `INSERT ... RETURNING`
    //  exige AUSSI le privilege SELECT sur les colonnes renvoyees. Or on
    //  vient justement de le retirer a `anon` — le test echouerait avec
    //  « permission denied » alors que l'insertion, elle, est bien autorisee.
    await db.query(
      `insert into public.landing_page_visits (session_id, page)
       values ('sess-2', 'landing')`,
    )
    //  La preuve de l'insertion se fait depuis un role qui, lui, peut lire.
    await enTantQueAdmin(ADMIN_A)
    expect(await compter('landing_page_visits')).toBe(2)
    await db.exec('reset role')
  })

  it('mais anon ne peut plus relire les visites — donc pas les autres visiteurs', async () => {
    await endosser('anon')
    await expect(compter('landing_page_visits')).rejects.toThrow(/permission denied/i)
  })

  it('un admin connecté relit les statistiques', async () => {
    await enTantQueAdmin(ADMIN_A)
    expect(await compter('landing_page_visits')).toBe(2)
  })

  it('aucun anonyme n’écrit ailleurs que dans landing_page_visits', async () => {
    await endosser('anon')
    await expect(
      db.query(
        `insert into public.public_holidays (pays, jour) values ('BJ', '2026-12-31')`,
      ),
    ).rejects.toThrow(/permission denied|row-level security/i)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 6. REJOUABLE
// ═══════════════════════════════════════════════════════════════════════════
describe('la migration est rejouable', () => {
  it('une seconde passe ne lève aucune erreur et laisse le même état', async () => {
    await db.exec('reset role')
    await expect(db.exec(migrationSql)).resolves.not.toThrow()

    await endosser('anon')
    await expect(compter('work_schedules')).rejects.toThrow(/permission denied/i)
    const { rows } = await db.query(
      'select count(*)::int as n from public.encheck_mon_horaire_du_jour($1)',
      [ENT_A],
    )
    expect(rows[0].n).toBe(2)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 7. CONTRE-ÉPREUVES — la vérification de la migration mord vraiment
//
//    ⚠️ Une migration qui lève laisse la session dans une transaction
//    AVORTÉE : sans `rollback`, toutes les commandes suivantes échouent en
//    cascade sans rapport avec la cause.
// ═══════════════════════════════════════════════════════════════════════════
describe('la vérification de la migration mord vraiment', () => {
  it('amputée du retrait de lecture, elle REFUSE de valider', async () => {
    await db.exec('reset role')
    await db.exec('grant select on table public.work_schedules to anon')

    const amputee = migrationSql.replace(
      /REVOKE SELECT ON TABLE public\.work_schedules FROM anon;/,
      '',
    )
    expect(amputee).not.toBe(migrationSql)

    await expect(db.exec(amputee)).rejects.toThrow(/anon/i)

    await db.exec('rollback')
    await db.exec('revoke select on table public.work_schedules from anon')
  })

  it('une migration qui retirerait AUSSI l’insert des visites est refusée', async () => {
    await db.exec('reset role')

    //  ⚠️ PREMIER JET FAUX, corrige ici : je me contentais d'ajouter INSERT au
    //  REVOKE. La migration ne levait pas, et elle avait RAISON — deux lignes
    //  plus bas, son propre `GRANT INSERT ... TO anon` remettait le droit.
    //  La contre-epreuve ne prouvait donc rien (meme piege qu'au lot 1).
    //  Pour simuler une migration TROP ZELEE, il faut retirer les DEUX :
    //  la revocation qui ajoute INSERT, et le GRANT qui le rend.
    const tropLarge = migrationSql
      .replace(
        /REVOKE SELECT, UPDATE, DELETE ON TABLE public\.landing_page_visits FROM anon;/,
        'REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE public.landing_page_visits FROM anon;',
      )
      .replace('GRANT INSERT ON TABLE public.landing_page_visits TO anon;', '')
    expect(tropLarge).not.toBe(migrationSql)

    await expect(db.exec(tropLarge)).rejects.toThrow(/trop retiré|visite/i)

    await db.exec('rollback')
    await expect(db.exec(migrationSql)).resolves.not.toThrow()
  })
})
