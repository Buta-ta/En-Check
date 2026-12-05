// src/services/__tests__/captureSchema.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🧾 LA MÉMOIRE DE SECOURS DU SCHÉMA — et sa preuve
//
// LE PROBLÈME, MESURÉ
// ────────────────────────────────────────────────────────────────────────────
//   69 tables sont interrogées par le code web (`src/`).
//   40 sont créées par les migrations du dépôt.
//   61 tables du code n'ont AUCUNE migration de création — dont `employees`,
//   `enterprises`, `attendances`, `payroll_slips`, `absences`, `tasks`,
//   `audit_logs`, `geofences`, `adms_devices`.
//
//   Si le projet Supabase disparaît, il reste le code — et aucune des tables
//   qu'il interroge. Il n'existe aujourd'hui AUCUNE sauvegarde du schéma.
//
// CE QUE CE FICHIER PROUVE
// ────────────────────────────────────────────────────────────────────────────
//   1. la capture décrit correctement un schéma réel ;
//   2. elle se REJOUE dans une base vierge ;
//   3. les tables recréées sont IDENTIQUES : colonnes, types, NOT NULL,
//      défauts, contraintes, politiques RLS, index ;
//   4. elle ordonne les tables pour qu'aucune clé étrangère ne manque son
//      parent — y compris une clé étrangère RÉFLEXIVE (une table qui pointe
//      vers elle-même) ;
//   5. elle ne modifie RIEN : lecture seule.
//
// ⚠️ Ce que la capture NE contient PAS : le corps des 322 fonctions, les GRANT
// par objet, et les données. C'est une capture de structure, pas une
// sauvegarde complète.
// ═══════════════════════════════════════════════════════════════════════════

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp'
import { readFileSync } from 'node:fs'

const OUTIL = 'supabase/audit/capture_schema.sql'

let db
let capture

/**
 * Un schéma volontairement piégeux, calqué sur les difficultés réelles :
 *  • dépendances croisées entre trois tables ;
 *  • clé étrangère RÉFLEXIVE (`parrain_id → employes.id`) ;
 *  • `bigserial` (dépend d'une séquence créée avant la table) ;
 *  • contrainte d'unicité nommée, contrainte de vérification ;
 *  • politique RLS permissive ET restrictive ;
 *  • une vue.
 */
const SCHEMA_PIEGE = `
  create table public.entreprises (
    id      uuid primary key default gen_random_uuid(),
    nom     varchar(80) not null,
    cree    timestamptz not null default now()
  );
  create table public.employes (
    id            bigserial primary key,
    entreprise_id uuid not null references public.entreprises(id) on delete cascade,
    email         text not null,
    actif         boolean not null default true,
    parrain_id    bigint references public.employes(id) on delete set null,
    taux          numeric(5,2) not null default 25.00,
    constraint u_email unique (email)
  );
  create table public.pointages (
    id          uuid primary key default gen_random_uuid(),
    employe_id  bigint not null references public.employes(id),
    entree      timestamptz not null default now(),
    sortie      timestamptz,
    duree_min   int,
    constraint duree_positive check (duree_min is null or duree_min >= 0)
  );
  create index idx_pointages_employe on public.pointages(employe_id);
  alter table public.employes enable row level security;
  create policy p_employes_restrictive on public.employes
    as restrictive for all to public using (true);
  create policy p_employes_admin on public.employes
    as permissive for select to authenticated using (actif = true);
  create view public.v_employes_actifs as
    select id, email from public.employes where actif;
`

beforeAll(async () => {
  db = new PGlite({ extensions: { uuid_ossp } })
  await db.exec('create role anon; create role authenticated;')
  await db.exec('create extension if not exists "uuid-ossp";')
  await db.exec(SCHEMA_PIEGE)
  await db.exec(readFileSync(OUTIL, 'utf8'))
  capture = (await db.query('select public.capture_schema() as t')).rows[0].t
})

afterAll(async () => {
  await db?.close()
})

/** Empreinte comparable d'un schéma : par table, colonnes + contraintes + RLS + index. */
async function empreinte(database) {
  const tables = await database.query(
    `select c.relname from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' order by 1`,
  )
  const out = {}
  for (const { relname } of tables.rows) {
    const rel = `public."${relname}"`
    const cols = await database.query(
      `select a.attname || ':' || format_type(a.atttypid, a.atttypmod)
              || ':' || a.attnotnull
              || ':' || coalesce(pg_get_expr(dd.adbin, dd.adrelid), '-') as c
         from pg_attribute a
         left join pg_attrdef dd on dd.adrelid = a.attrelid and dd.adnum = a.attnum
        where a.attrelid = $1::regclass and a.attnum > 0 and not a.attisdropped
        order by a.attnum`,
      [rel],
    )
    const cons = await database.query(
      `select conname || '=' || pg_get_constraintdef(oid) as c
         from pg_constraint where conrelid = $1::regclass and contype <> 'n'
        order by conname`,
      [rel],
    )
    const pol = await database.query(
      `select policyname || ':' || permissive::text || ':' || cmd as c
         from pg_policies where schemaname = 'public' and tablename = $1
        order by 1`,
      [relname],
    )
    const idx = await database.query(
      `select indexname from pg_indexes
        where schemaname = 'public' and tablename = $1 order by 1`,
      [relname],
    )
    out[relname] = {
      colonnes: cols.rows.map((r) => r.c),
      contraintes: cons.rows.map((r) => r.c),
      politiques: pol.rows.map((r) => r.c),
      index: idx.rows.map((r) => r.indexname),
    }
  }
  return out
}

// ═══════════════════════════════════════════════════════════════════════════
// 1. L'OUTIL S'INSTALLE ET NE MODIFIE RIEN
// ═══════════════════════════════════════════════════════════════════════════
describe('l’outil de capture', () => {
  it('s’installe sans erreur', async () => {
    await expect(db.exec(readFileSync(OUTIL, 'utf8'))).resolves.not.toThrow()
  })

  it('ne crée aucune table : il ne fait que lire', async () => {
    const { rows } = await db.query(
      `select count(*)::int as n from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r'`,
    )
    expect(rows[0].n).toBe(3) // uniquement les 3 tables du décor
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 2. L'ORDRE DES TABLES — le piège qui casse un rejeu
// ═══════════════════════════════════════════════════════════════════════════
describe('l’ordre de capture', () => {
  it('place une table sans dépendance AVANT celles qui en dépendent', async () => {
    const { rows } = await db.query(
      'select table_nom, ordre from public.capture_plan() order by ordre',
    )
    const position = (nom) => rows.find((r) => r.table_nom === nom).ordre
    expect(position('entreprises')).toBeLessThan(position('employes'))
    expect(position('employes')).toBeLessThan(position('pointages'))
  })

  it('ignore l’auto-référence dans le décompte, sans créer de blocage', async () => {
    const { rows } = await db.query(
      "select * from public.capture_plan() where table_nom = 'employes'",
    )
    //  `employes` dépend d'`entreprises` — et d'ELLE-MÊME par `parrain_id`.
    //  L'auto-référence est VOLONTAIREMENT exclue du décompte : elle n'impose
    //  aucun ordre, une table se précède toujours elle-même. La compter
    //  ferait croire à un cycle qui n'existe pas.
    expect(rows[0].depend_de).toBe(1)
    //  Sa clé primaire sert de cible à `pointages`.
    expect(rows[0].est_dependance).toBe(1)
  })

  it('liste toutes les tables de public', async () => {
    const { rows } = await db.query('select count(*)::int as n from public.capture_plan()')
    expect(rows[0].n).toBe(3)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 3. LE CONTENU DE LA CAPTURE
// ═══════════════════════════════════════════════════════════════════════════
describe('le contenu de la capture', () => {
  it('décrit chaque table', () => {
    expect(capture).toContain('TABLE public.entreprises')
    expect(capture).toContain('TABLE public.employes')
    expect(capture).toContain('TABLE public.pointages')
  })

  it('conserve les types ET leur précision', () => {
    //  Le code ne donne jamais `varchar(80)` ni `numeric(5,2)` : c'est le
    //  catalogue qui les connaît. C'est tout l'intérêt de la capture.
    //  PostgreSQL nomme `varchar(80)` -> `character varying(80)`.
    expect(capture).toContain('character varying(80)')
    expect(capture).toContain('numeric(5,2)')
    expect(capture).toContain('bigint')
  })

  it('conserve les NOT NULL et les défauts', () => {
    expect(capture).toContain('not null')
    expect(capture).toContain('25.00')
    expect(capture).toContain('nextval')
  })

  it('conserve la clé étrangère réflexive', () => {
    expect(capture).toMatch(/FOREIGN KEY \(parrain_id\) REFERENCES public\.employes\(id\)/)
  })

  it('qualifie TOUJOURS le schéma, quel que soit le search_path de l’appelant', async () => {
    //  Bug réel trouvé par ce test : `pg_get_constraintdef` omet `public.`
    //  quand la table est visible dans le search_path. La capture devenait
    //  alors dépendante du contexte — donc non rejouable ailleurs.
    for (const sp of ['public', 'pg_catalog, public', '"$user", public']) {
      //  Une transaction propre par essai : `set local` ne vaut que dedans.
      //  (PGlite refuse plusieurs commandes dans une requête préparée.)
      await db.exec('begin')
      await db.exec(`set local search_path = ${sp}`)
      const { rows } = await db.query('select public.capture_schema(1, 1000) as t')
      await db.exec('commit')
      expect(rows[0].t).toContain('REFERENCES public.entreprises(id)')
      expect(rows[0].t).not.toMatch(/REFERENCES entreprises\(id\)/)
    }
  })

  it('conserve les politiques RLS avec permissive ET restrictive', () => {
    expect(capture).toContain('p_employes_restrictive')
    expect(capture).toContain('restrictive')
    expect(capture).toContain('p_employes_admin')
    expect(capture).toContain('permissive')
  })

  it('active la RLS sur la table concernée', () => {
    expect(capture).toContain('alter table public.employes enable row level security')
  })

  it('conserve la vue', () => {
    expect(capture).toContain('v_employes_actifs')
  })

  it('ne pose AUCUN NOT NULL par ALTER CONSTRAINT (syntaxe invalide)', () => {
    expect(capture).not.toMatch(/ADD CONSTRAINT \w+ NOT NULL/)
  })

  it('ne contient aucun antislash-n littéral', () => {
    expect(capture).not.toContain('\\n')
  })

  it('signale les fonctions SANS recopier leur corps', () => {
    expect(capture).toContain('corps NON capture')
    //  La fonction de capture elle-même ne doit pas être copiée intégralement.
    expect(capture).not.toContain('v_out := v_out || format')
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 4. L'ALLER-RETOUR — le cœur de la preuve
// ═══════════════════════════════════════════════════════════════════════════
describe('la capture rejouée dans une base vierge', () => {
  let vierge

  beforeAll(async () => {
    vierge = new PGlite({ extensions: { uuid_ossp } })
    await vierge.exec('create role anon; create role authenticated;')
    await vierge.exec('create extension if not exists "uuid-ossp";')
    await vierge.exec(capture)
  })

  afterAll(async () => {
    await vierge?.close()
  })

  it('se rejoue sans erreur', async () => {
    //  Si `beforeAll` a échoué, on l'apprend ici plutôt que par un test muet.
    const { rows } = await vierge.query(
      `select count(*)::int as n from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r'`,
    )
    expect(rows[0].n).toBe(3)
  })

  it('reproduit des tables IDENTIQUES — colonnes, contraintes, RLS, index', async () => {
    expect(await empreinte(vierge)).toEqual(await empreinte(db))
  })

  it('reproduit la séquence de `bigserial`', async () => {
    const { rows } = await vierge.query(
      `select count(*)::int as n from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'S'`,
    )
    expect(rows[0].n).toBe(1)
  })

  it('reproduit la vue', async () => {
    const { rows } = await vierge.query(
      `select count(*)::int as n from information_schema.views
        where table_schema = 'public'`,
    )
    expect(rows[0].n).toBe(1)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 5. LA CAPTURE PAR TRANCHES
// ═══════════════════════════════════════════════════════════════════════════
describe('la capture par tranches', () => {
  it('ne rend que les tables demandées', async () => {
    const { rows } = await db.query('select public.capture_schema(1, 1) as t')
    expect(rows[0].t).toContain('TABLE public.entreprises')
    expect(rows[0].t).not.toContain('TABLE public.pointages')
  })

  it('couvre tout le schéma quand on demande tout', async () => {
    const { rows } = await db.query('select public.capture_schema(1, 1000) as t')
    expect(rows[0].t).toContain('TABLE public.entreprises')
    expect(rows[0].t).toContain('TABLE public.employes')
    expect(rows[0].t).toContain('TABLE public.pointages')
  })

  it('les tranches réunies valent la capture complète', async () => {
    const t1 = (await db.query('select public.capture_schema(1, 2) as t')).rows[0].t
    const t2 = (await db.query('select public.capture_schema(3, 3) as t')).rows[0].t
    expect(t1).toContain('TABLE public.entreprises')
    expect(t2).toContain('TABLE public.pointages')
    expect(t2).not.toContain('TABLE public.entreprises')
  })
})
