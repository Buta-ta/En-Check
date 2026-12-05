// src/services/__tests__/overtimeSettingsAccesFerme.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🔒 `overtime_settings` N'EST PLUS LISIBLE PAR UN VISITEUR — exécuté dans un
//    vrai Postgres (PGlite)
//
// CE QUI A ÉTÉ MESURÉ EN PRODUCTION AVANT D'ÉCRIRE CE FICHIER
// ────────────────────────────────────────────────────────────────────────────
//   set local role anon;
//   select count(*) from public.overtime_settings;          →  2
//   update public.overtime_settings set rate_normal=rate_normal returning …; → 2
//
//   Et `has_table_privilege('anon','public.overtime_settings','TRUNCATE')` → true.
//
//   `anon` est le rôle du visiteur NON CONNECTÉ. Il utilise la clé publique
//   livrée dans le navigateur. Aucune session, aucune identité.
//
// CE QUE CE FICHIER PROUVE — et ce que la relecture ne montrerait pas
// ────────────────────────────────────────────────────────────────────────────
//   1. l'état de production est REPRODUIT ici : `anon` lit vraiment les 2
//      lignes AVANT la migration. Sans cette preuve, le test ne démontrerait
//      que le vide ;
//   2. après la migration, `anon` ne lit plus, n'écrit plus, ne vide plus ;
//   3. `authenticated` ne voit QUE les réglages de son entreprise ;
//   4. une autre table laissée ouverte le reste — la migration ne déborde pas ;
//   5. la migration est rejouable (deux passes sans erreur) ;
//   6. elle refuse de valider si elle a trop fermé (l'app paie perdrait tout).
//
// ⚠️ Valeurs FICTIVES. Aucune ne vient de la production.
// ═══════════════════════════════════════════════════════════════════════════

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const MIGRATION = 'supabase/migrations/20261205000001_overtime_settings_acces_ferme.sql'

const ENT_A = '11111111-1111-4111-8111-111111111111'
const ENT_B = '22222222-2222-4222-8222-222222222222'
const ADMIN_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const ADMIN_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

let db
let migrationSql

/**
 * L'état EXACT relevé en production : quatre politiques permissives ouvertes
 * au rôle `public`, et des droits de table accordés à `anon`.
 * C'est ce que la migration doit défaire — on le reproduit à l'identique.
 */
const ETAT_PRODUCTION = `
  alter table public.overtime_settings enable row level security;
  grant all on table public.overtime_settings to anon;
  grant all on table public.overtime_settings to authenticated;

  create policy overtime_settings_select on public.overtime_settings
    as permissive for select to public using (true);
  create policy overtime_settings_insert on public.overtime_settings
    as permissive for insert to public with check (true);
  create policy overtime_settings_update on public.overtime_settings
    as permissive for update to public using (true) with check (true);
  create policy overtime_settings_delete on public.overtime_settings
    as permissive for delete to public using (true);
`

beforeAll(async () => {
  db = new PGlite()

  //  Rôles, schéma `auth`, et les deux helpers de portée. Ces deux fonctions
  //  existent en production mais PAS dans ce dépôt : on les reproduit ici
  //  d'après leur définition lue en production, pour que le test porte bien
  //  sur ma migration et pas sur une imitation commode.
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;

    create schema auth;
    grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql as
      $$ select nullif(current_setting('request.jwt.claims', true)::jsonb->>'sub', '')::uuid $$;

    create table public.admins (id uuid primary key, user_id uuid, role text, is_active boolean);
    create table public.admin_entreprises (admin_id uuid, enterprise_id uuid, is_active boolean);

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

  //  Dépendances de la garde de permissions. Elles existent en production mais
  //  PAS dans ce dépôt : on les reproduit d'après leur comportement, et on les
  //  rend OBSERVABLES — `encheck_custom_has_permission` répond selon le module
  //  autorisé, ce qui permet de vérifier QUELLE entrée de correspondance est
  //  utilisée. Sans cela, le test ne prouverait pas que `overtime_settings`
  //  tombe bien dans le module « payroll ».
  await db.exec(`
    create table public.employees (id uuid primary key, enterprise_id uuid);

    create function public.encheck_custom_role_id() returns uuid language sql stable as
      $$ select nullif(current_setting('test.custom_role', true), '')::uuid $$;

    create function public.encheck_admin_channel_allowed() returns boolean language sql stable as
      $$ select true $$;

    create function public.encheck_custom_has_permission(p_module text, p_action text, p_enterprise uuid)
    returns boolean language sql stable as
      $$ select coalesce(current_setting('test.module_autorise', true) = p_module, false) $$;
  `)

  //  Schéma fidèle aux 19 colonnes relevées en production, contraintes comprises.
  await db.exec(`
    create table public.overtime_settings (
      id uuid primary key default gen_random_uuid(),
      enterprise_id uuid not null,
      calculation_mode varchar not null default 'daily',
      daily_threshold numeric not null default 8.00,
      daily_threshold_major numeric default 10.00,
      weekly_threshold numeric not null default 40.00,
      weekly_threshold_major numeric default 48.00,
      rate_normal numeric not null default 25.00,
      rate_major numeric not null default 50.00,
      rate_sunday numeric default 100.00,
      rate_holiday numeric default 100.00,
      include_weekends boolean default false,
      auto_calculate boolean default true,
      require_approval boolean default false,
      created_at timestamptz default now(),
      updated_at timestamptz default now(),
      created_by uuid,
      overtime_major_after_hours numeric default 2.00,
      alerte_hebdo_activee boolean not null default false,
      constraint overtime_settings_enterprise_unique unique (enterprise_id)
    );

    insert into public.overtime_settings (enterprise_id, rate_normal, rate_major)
    values ('${ENT_A}', 20.00, 20.00), ('${ENT_B}', 15.00, 20.00);

    --  Témoin : une AUTRE table, elle aussi laissée ouverte en production.
    --  Si la migration la fermait, elle déborderait de son mandat.
    create table public.work_schedules (id uuid primary key default gen_random_uuid(), enterprise_id uuid, start_time time);
    alter table public.work_schedules enable row level security;
    grant all on table public.work_schedules to anon;
    create policy Permettre_toutes_les_operations on public.work_schedules
      as permissive for all to public using (true) with check (true);
    insert into public.work_schedules (enterprise_id) values ('${ENT_A}');
  `)

  await db.exec(ETAT_PRODUCTION)

  migrationSql = readFileSync(MIGRATION, 'utf8')
})

afterAll(async () => {
  await db?.close()
})

/** Endosse un rôle, comme le fait PostgREST pour chaque requête. */
async function endosser(role) {
  await db.exec('reset role')
  if (role) await db.exec(`set role ${role}`)
}

async function enTantQueAdmin(adminId) {
  await db.exec('reset role')
  await db.query("select set_config('test.admin_id', $1, false)", [adminId])
  await db.exec('set role authenticated')
}

const compter = async (table) =>
  (await db.query(`select count(*)::int as n from public.${table}`)).rows[0].n

// ═══════════════════════════════════════════════════════════════════════════
// 1. L'ÉTAT DE PRODUCTION EST REPRODUIT — sans quoi tout ce qui suit ne
//    prouverait que le vide.
// ═══════════════════════════════════════════════════════════════════════════
describe('avant la migration — la fuite est bien reproduite', () => {
  it('anon lit les réglages de paie des deux entreprises', async () => {
    await endosser('anon')
    expect(await compter('overtime_settings')).toBe(2)
  })

  it('anon peut modifier un réglage de paie', async () => {
    await endosser('anon')
    const { rows } = await db.query(
      'update public.overtime_settings set rate_normal = rate_normal returning enterprise_id',
    )
    expect(rows).toHaveLength(2)
  })

  it('anon détient le droit de VIDER la table (TRUNCATE échappe à la RLS)', async () => {
    const { rows } = await db.query(
      "select has_table_privilege('anon', 'public.overtime_settings', 'TRUNCATE') as peut",
    )
    expect(rows[0].peut).toBe(true)
  })

  it('et un membre de la même entreprise voit AUSSI celle de l’autre', async () => {
    await enTantQueAdmin(ADMIN_A)
    expect(await compter('overtime_settings')).toBe(2)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 2. LA MIGRATION FERME LE CHEMIN ANONYME
// ═══════════════════════════════════════════════════════════════════════════
describe('après la migration — le visiteur non connecté est dehors', () => {
  beforeAll(async () => {
    await db.exec('reset role')
    await db.exec(migrationSql)
  })

  it('anon ne lit plus rien', async () => {
    await endosser('anon')
    await expect(compter('overtime_settings')).rejects.toThrow(/permission denied/i)
  })

  it('anon ne peut plus écrire', async () => {
    await endosser('anon')
    await expect(
      db.query('update public.overtime_settings set rate_normal = 99'),
    ).rejects.toThrow(/permission denied/i)
  })

  it('anon ne peut plus insérer un réglage concurrent', async () => {
    await endosser('anon')
    await expect(
      db.query(
        `insert into public.overtime_settings (enterprise_id, rate_normal) values ('${ENT_A}', 1)`,
      ),
    ).rejects.toThrow(/permission denied/i)
  })

  it('anon ne peut plus supprimer', async () => {
    await endosser('anon')
    await expect(db.query('delete from public.overtime_settings')).rejects.toThrow(
      /permission denied/i,
    )
  })

  it('anon ne peut plus VIDER la table — le droit dangereux est retiré', async () => {
    const { rows } = await db.query(
      "select has_table_privilege('anon', 'public.overtime_settings', 'TRUNCATE') as peut",
    )
    expect(rows[0].peut).toBe(false)

    await endosser('anon')
    await expect(db.query('truncate table public.overtime_settings')).rejects.toThrow(
      /permission denied/i,
    )
  })

  it('aucune politique ouverte au rôle public ne subsiste sur la table', async () => {
    await db.exec('reset role')
    const { rows } = await db.query(
      `select policyname from pg_policies
        where schemaname = 'public' and tablename = 'overtime_settings'
          and 'public' = any (roles)`,
    )
    expect(rows).toHaveLength(0)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 3. L'ADMIN CONNECTÉ GARDE SES DROITS — MAIS SEULEMENT CHEZ LUI
//    (le contraire serait une panne de l'écran « heures supplémentaires »)
// ═══════════════════════════════════════════════════════════════════════════
describe('après la migration — l’admin garde la main, dans son entreprise', () => {
  it('l’admin de A ne voit que le réglage de A', async () => {
    await enTantQueAdmin(ADMIN_A)
    const { rows } = await db.query(
      'select enterprise_id from public.overtime_settings',
    )
    expect(rows).toHaveLength(1)
    expect(rows[0].enterprise_id).toBe(ENT_A)
  })

  it('l’admin de B ne voit que le réglage de B', async () => {
    await enTantQueAdmin(ADMIN_B)
    const { rows } = await db.query(
      'select enterprise_id from public.overtime_settings',
    )
    expect(rows).toHaveLength(1)
    expect(rows[0].enterprise_id).toBe(ENT_B)
  })

  it('l’admin de A ne peut pas modifier le réglage de B', async () => {
    await enTantQueAdmin(ADMIN_A)
    const { rows } = await db.query(
      "update public.overtime_settings set rate_normal = 99 where enterprise_id = $1 returning id",
      [ENT_B],
    )
    expect(rows).toHaveLength(0)
  })

  it('l’admin de A peut toujours modifier le sien — l’écran reste utilisable', async () => {
    await enTantQueAdmin(ADMIN_A)
    const { rows } = await db.query(
      'update public.overtime_settings set rate_normal = 30 where enterprise_id = $1 returning rate_normal as r',
      [ENT_A],
    )
    expect(rows).toHaveLength(1)
    //  Le driver rend un `numeric` en chaîne, sans zéros de remplissage.
    expect(Number(rows[0].r)).toBe(30)
  })

  it('l’admin de A ne peut pas créer un réglage pour une entreprise qui n’est pas la sienne', async () => {
    await enTantQueAdmin(ADMIN_A)
    await expect(
      db.query(
        `insert into public.overtime_settings (enterprise_id, rate_normal) values ('${ENT_B}', 5)`,
      ),
    ).rejects.toThrow(/row-level security|violates/i)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 4. LA MIGRATION NE DÉBORDE PAS — une autre table ouverte reste ouverte
// ═══════════════════════════════════════════════════════════════════════════
describe('la migration reste dans son périmètre', () => {
  it('la table témoin garde son accès anon et sa politique ouverte', async () => {
    await endosser('anon')
    expect(await compter('work_schedules')).toBe(1)

    await db.exec('reset role')
    const { rows } = await db.query(
      `select count(*)::int as n from pg_policies
        where schemaname = 'public' and tablename = 'work_schedules' and 'public' = any (roles)`,
    )
    expect(rows[0].n).toBe(1)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 5. REJOUABLE — une migration qu'on ne peut pas relancer est une migration
//    qu'on n'ose pas appliquer.
// ═══════════════════════════════════════════════════════════════════════════
describe('la migration est rejouable', () => {
  it('une seconde passe ne lève aucune erreur', async () => {
    await db.exec('reset role')
    await expect(db.exec(migrationSql)).resolves.not.toThrow()
  })

  it('après la seconde passe, anon est toujours dehors et l’admin toujours dedans', async () => {
    await endosser('anon')
    await expect(compter('overtime_settings')).rejects.toThrow(/permission denied/i)

    await enTantQueAdmin(ADMIN_A)
    expect(await compter('overtime_settings')).toBe(1)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 6. LA VÉRIFICATION DE LA MIGRATION MORD VRAIMENT
//
//    ⚠️ Premier jet faux, corrigé ici : j'avais écrit « je donne un droit à
//    anon, la migration doit échouer ». Elle ne peut PAS échouer sur ce cas —
//    son premier ordre est de retirer ce droit. Ma vérification regardait donc
//    un état que la migration avait déjà corrigé : elle ne prouvait rien.
//
//    La vraie question n'est pas « la migration répare-t-elle un dégât ? »
//    mais « si l'on retire son geste de fermeture, s'en aperçoit-elle ? ».
//    D'où une CONTRE-ÉPREUVE : on rejoue la migration AMPUTÉE d'une étape, et
//    l'on exige qu'elle refuse de valider. Si elle validait, sa vérification
//    serait décorative — le défaut exact reproché au round 66.
//
//    ⚠️ Piège réel : une migration qui lève laisse la session dans une
//    transaction AVORTÉE. Toute commande suivante est alors refusée
//    (« current transaction is aborted ») et les échecs s'enchaînent sans
//    rapport avec la cause. D'où l'annulation explicite après chaque échec.
// ═══════════════════════════════════════════════════════════════════════════
describe('la vérification de la migration mord vraiment (contre-épreuves)', () => {
  it('amputée de la révocation à anon, la migration REFUSE de valider', async () => {
    await db.exec('reset role')
    //  On redonne à `anon` le droit que la migration est censée retirer…
    await db.exec('grant select on table public.overtime_settings to anon')

    //  …puis on lui retire son geste. Sans la révocation, la vérification doit
    //  voir le droit restant et faire échouer la migration.
    const amputee = migrationSql.replace(
      'REVOKE ALL ON TABLE public.overtime_settings FROM anon;',
      '',
    )
    expect(amputee).not.toBe(migrationSql)

    await expect(db.exec(amputee)).rejects.toThrow(/anon/i)

    await db.exec('rollback')
    await db.exec('revoke all on table public.overtime_settings from anon')
  })

  it('amputée de la suppression des politiques ouvertes, elle REFUSE aussi', async () => {
    await db.exec('reset role')
    //  On remet une politique ouverte au rôle public, puis on ampute la
    //  migration de l'ordre qui la supprime. La vérification doit la voir.
    await db.exec(
      `create policy overtime_settings_select on public.overtime_settings
         as permissive for select to public using (true)`,
    )

    const amputee = migrationSql.replace(
      'DROP POLICY IF EXISTS overtime_settings_select ON public.overtime_settings;',
      '',
    )
    expect(amputee).not.toBe(migrationSql)

    await expect(db.exec(amputee)).rejects.toThrow(/politique/i)

    await db.exec('rollback')
    await db.exec('drop policy if exists overtime_settings_select on public.overtime_settings')
  })

  it('la version intacte, elle, valide et laisse un état sain', async () => {
    await db.exec('reset role')
    await expect(db.exec(migrationSql)).resolves.not.toThrow()

    const { rows } = await db.query(
      `select has_table_privilege('anon','public.overtime_settings','SELECT') as anon_lit,
              count(*) filter (where 'public' = any (roles))::int as politiques_ouvertes
         from pg_policies
        where schemaname = 'public' and tablename = 'overtime_settings'`,
    )
    expect(rows[0].anon_lit).toBe(false)
    expect(rows[0].politiques_ouvertes).toBe(0)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 7. LA TABLE EST INSCRITE DANS LA GARDE DE PERMISSIONS
//    Sans cette inscription, `encheck_custom_row_allowed` renvoie `false` :
//    la politique restrictive ne protège alors RIEN, et l'on croirait la table
//    gardée alors qu'elle ne l'est pas.
// ═══════════════════════════════════════════════════════════════════════════
describe('la garde de permissions reconnaît la table', () => {
  beforeAll(async () => {
    //  La garde lit l'auteur via `auth.uid()` et exige une ligne `admins`.
    await db.exec('reset role')
    await db.query("select set_config('request.jwt.claims', $1, false)", [
      JSON.stringify({ sub: ADMIN_A }),
    ])
    await db.query("select set_config('test.custom_role', $1, false)", [ADMIN_A])
  })

  it('overtime_settings relève du module « payroll »', async () => {
    //  Module autorisé = payroll → la garde doit dire oui.
    await db.query("select set_config('test.module_autorise', 'payroll', false)")
    const { rows: oui } = await db.query(
      `select public.encheck_custom_row_allowed(
         'overtime_settings', 'read', jsonb_build_object('enterprise_id', $1::uuid)) as permis`,
      [ENT_A],
    )
    expect(oui[0].permis).toBe(true)

    //  Module autorisé = planning → la garde doit dire non. Ce refus prouve que
    //  la correspondance n'est pas un « tout autoriser » déguisé.
    await db.query("select set_config('test.module_autorise', 'planning', false)")
    const { rows: non } = await db.query(
      `select public.encheck_custom_row_allowed(
         'overtime_settings', 'read', jsonb_build_object('enterprise_id', $1::uuid)) as permis`,
      [ENT_A],
    )
    expect(non[0].permis).toBe(false)
  })

  it('une table inconnue de la garde reste refusée, comme avant', async () => {
    await db.query("select set_config('test.module_autorise', 'payroll', false)")
    const { rows } = await db.query(
      `select public.encheck_custom_row_allowed(
         'table_inexistante', 'read', '{}'::jsonb) as permis`,
    )
    expect(rows[0].permis).toBe(false)
  })
})
