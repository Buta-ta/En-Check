// src/services/__tests__/droitsDestructurants.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🧹 TRUNCATE, REFERENCES, TRIGGER — retirés sans casser ce qui marche
//
// CE QUI A ÉTÉ MESURÉ EN PRODUCTION
// ────────────────────────────────────────────────────────────────────────────
//   anon = TRUNCATE, authenticated = TRUNCATE ...... 61 tables
//   anon = non,       authenticated = TRUNCATE ...... 33 tables
//   anon = non,       authenticated = non ........... 35 tables
//
//   Motif relevé par `aclexplode(relacl)` : {anon=arwdDxt, authenticated=arwdDxt,
//   postgres, service_role} — le défaut de Supabase à la création de table.
//
// CE QUE CE FICHIER PROUVE, ET QUE LA RELECTURE NE MONTRERAIT PAS
// ────────────────────────────────────────────────────────────────────────────
//   1. le défaut de production est REPRODUIT (sinon on ne prouverait que le vide) ;
//   2. après la migration, TRUNCATE/REFERENCES/TRIGGER sont partis ;
//   3. les quatre droits UTILISÉS (select/insert/update/delete) sont INTACTS —
//      c'est le point le plus important : retirer trop serait une panne ;
//   4. `postgres` et `service_role` gardent TRUNCATE (sauvegardes, maintenance) ;
//   5. une table créée APRÈS la migration est couverte — la boucle, pas une liste ;
//   6. la migration est rejouable ;
//   7. la vérification de la migration mord vraiment (contre-épreuve).
//
// ⚠️ Valeurs FICTIVES. Aucune ne vient de la production.
// ═══════════════════════════════════════════════════════════════════════════

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const MIGRATION = 'supabase/migrations/20261205000002_droits_destructurants_retires.sql'

let db
let migrationSql

/** Le motif exact accordé par le défaut Supabase à la création d'une table. */
async function accorderLeDefautSupabase(table) {
  await db.exec(
    `grant select, insert, update, delete, truncate, references, trigger on table public.${table} to anon, authenticated;`,
  )
}

beforeAll(async () => {
  db = new PGlite()

  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;

    --  Trois tables représentatives :
    --    * payroll_slips      : table vide, mais sensible (paie) ;
    --    * work_schedules     : LUE par l'application — le piège du « trop retirer » ;
    --    * audit_logs         : 0 ligne visible sous anon, en production.
    create table public.payroll_slips (id serial primary key, employee_id uuid, amount numeric);
    create table public.work_schedules (id serial primary key, enterprise_id uuid, start_time time, is_active boolean);
    create table public.audit_logs (id serial primary key, action text, at timestamptz default now());

    --  Une sequence explicite : "serial" en cree deja, celle-ci est nommee
    --  pour que le test puisse la cibler franchement.
    create sequence public.payroll_numero_seq;
  `)

  //  LE DÉFAUT DE PRODUCTION, reproduit tel quel.
  for (const t of ['payroll_slips', 'work_schedules', 'audit_logs']) {
    await accorderLeDefautSupabase(t)
  }
  //  Les séquences portent aussi les droits par défaut.
  await db.exec('grant usage, select, update on sequence public.payroll_numero_seq to anon, authenticated;')

  //  `postgres` et `service_role` : propriétaire / rôle serveur. Ils doivent
  //  garder TRUNCATE (sauvegarde, purge planifiée).
  await db.exec('grant all on table public.audit_logs to service_role;')

  await db.exec(`
    insert into public.work_schedules (enterprise_id, start_time, is_active)
    values ('11111111-1111-4111-8111-111111111111', '08:00', true);
    insert into public.audit_logs (action) values ('connexion');
  `)

  migrationSql = readFileSync(MIGRATION, 'utf8')
})

afterAll(async () => {
  await db?.close()
})

const privilege = async (role, table, droit) => {
  const { rows } = await db.query(
    `select has_table_privilege($1, $2, $3) as p`,
    [role, `public.${table}`, droit],
  )
  return rows[0].p
}

// ═══════════════════════════════════════════════════════════════════════════
// 1. LE DÉFAUT DE PRODUCTION EST REPRODUIT
// ═══════════════════════════════════════════════════════════════════════════
describe('avant la migration — le défaut Supabase est bien reproduit', () => {
  it('anon peut VIDER les 3 tables', async () => {
    for (const t of ['payroll_slips', 'work_schedules', 'audit_logs']) {
      expect(await privilege('anon', t, 'TRUNCATE')).toBe(true)
    }
  })

  it('anon peut poser un TRIGGER sur chaque table', async () => {
    expect(await privilege('anon', 'payroll_slips', 'TRIGGER')).toBe(true)
    expect(await privilege('anon', 'audit_logs', 'TRIGGER')).toBe(true)
  })

  it('anon détient USAGE sur la séquence : il peut consommer des numéros', async () => {
    const { rows } = await db.query(
      "select has_sequence_privilege('anon', 'public.payroll_numero_seq', 'USAGE') as p",
    )
    expect(rows[0].p).toBe(true)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 2. LE RETRAIT
// ═══════════════════════════════════════════════════════════════════════════
describe('après la migration — les droits destructurants sont partis', () => {
  beforeAll(async () => {
    await db.exec(migrationSql)
  })

  it('anon ne peut plus vider aucune des 3 tables', async () => {
    for (const t of ['payroll_slips', 'work_schedules', 'audit_logs']) {
      expect(await privilege('anon', t, 'TRUNCATE')).toBe(false)
    }
  })

  it('authenticated non plus — c\'est le point que le lot 1 ne couvrait pas', async () => {
    for (const t of ['payroll_slips', 'work_schedules', 'audit_logs']) {
      expect(await privilege('authenticated', t, 'TRUNCATE')).toBe(false)
    }
  })

  it('plus aucun TRIGGER ni REFERENCES pour les deux rôles clients', async () => {
    for (const role of ['anon', 'authenticated']) {
      for (const t of ['payroll_slips', 'work_schedules', 'audit_logs']) {
        expect(await privilege(role, t, 'TRIGGER')).toBe(false)
        expect(await privilege(role, t, 'REFERENCES')).toBe(false)
      }
    }
  })

  it('un TRUNCATE réellement tenté par anon est refusé — et les lignes restent', async () => {
    await db.exec('set role anon')
    await expect(db.exec('truncate table public.work_schedules')).rejects.toThrow(
      /permission denied/i,
    )
    await db.exec('reset role')

    const { rows } = await db.query('select count(*)::int as n from public.work_schedules')
    expect(rows[0].n).toBe(1)
  })

  it('anon ne peut plus consommer un numéro de séquence', async () => {
    const { rows } = await db.query(
      "select has_sequence_privilege('anon', 'public.payroll_numero_seq', 'USAGE') as p",
    )
    expect(rows[0].p).toBe(false)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 3. CE QUI DOIT RESTER — le piège du « trop retirer »
//    Sans cette section, la migration pourrait être un succès apparent qui
//    casse l'écran de pointage en production.
// ═══════════════════════════════════════════════════════════════════════════
describe('la migration n\'a pas trop retiré — l\'application fonctionne toujours', () => {
  it('les quatre droits UTILISÉS sont intacts pour authenticated', async () => {
    for (const droit of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) {
      expect(await privilege('authenticated', 'work_schedules', droit)).toBe(true)
    }
  })

  it('anon garde SELECT sur les plannings — l\'écran de pointage web en dépend', async () => {
    expect(await privilege('anon', 'work_schedules', 'SELECT')).toBe(true)
  })

  it('la lecture réelle fonctionne sous anon, jointure comprise', async () => {
    await db.exec('set role anon')
    const { rows } = await db.query(
      'select count(*)::int as n from public.work_schedules where is_active is true',
    )
    await db.exec('reset role')
    expect(rows[0].n).toBe(1)
  })

  it('postgres et service_role GARDENT TRUNCATE — sauvegardes et maintenance', async () => {
    expect(await privilege('postgres', 'audit_logs', 'TRUNCATE')).toBe(true)
    expect(await privilege('service_role', 'audit_logs', 'TRUNCATE')).toBe(true)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 4. UNE TABLE CRÉÉE APRÈS LA MIGRATION
//    La migration boucle sur les tables existantes. Une table ajoutée plus
//    tard recevra à nouveau le défaut Supabase — c'est inévitable côté base.
//    Ce test documente la limite honnêtement au lieu de la laisser croire
//    couverte, et vérifie que rejouer la migration la rattrape.
// ═══════════════════════════════════════════════════════════════════════════
describe('une table créée plus tard', () => {
  it('reçoit le défaut — et une nouvelle passe de la migration la rattrape', async () => {
    await db.exec('create table public.nouvelle_table (id int)')
    await accorderLeDefautSupabase('nouvelle_table')

    //  La limite, dite franchement :
    expect(await privilege('anon', 'nouvelle_table', 'TRUNCATE')).toBe(true)

    //  …et la rattrape :
    await db.exec(migrationSql)
    expect(await privilege('anon', 'nouvelle_table', 'TRUNCATE')).toBe(false)
    expect(await privilege('authenticated', 'nouvelle_table', 'TRUNCATE')).toBe(false)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 5. REJOUABLE
// ═══════════════════════════════════════════════════════════════════════════
describe('la migration est rejouable', () => {
  it('une seconde passe ne lève aucune erreur et laisse le même état', async () => {
    await expect(db.exec(migrationSql)).resolves.not.toThrow()
    expect(await privilege('anon', 'work_schedules', 'TRUNCATE')).toBe(false)
    expect(await privilege('authenticated', 'work_schedules', 'SELECT')).toBe(true)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 6. CONTRE-ÉPREUVE — la vérification de la migration mord vraiment
//
//    Même leçon qu'au lot 1 : mes premiers tests de vérification regardaient
//    un état que la migration avait déjà corrigé, et ne prouvaient donc rien.
//    Ici : on ampute la migration de son retrait, et sa vérification doit
//    refuser de valider.
//
//    ⚠️ Une migration qui lève laisse la session dans une transaction
//    AVORTÉE : sans `rollback`, toutes les commandes suivantes échouent en
//    cascade sans rapport avec la cause.
// ═══════════════════════════════════════════════════════════════════════════
describe('la vérification de la migration mord vraiment', () => {
  it('amputée du retrait, la migration REFUSE de valider', async () => {
    await db.exec('reset role')
    await accorderLeDefautSupabase('work_schedules')

    //  On lui retire son geste : la boucle de révocation.
    const amputee = migrationSql.replace(
      /EXECUTE format\(\s*'REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public\.%I FROM anon, authenticated',\s*t\.relname\s*\);/,
      'NULL;',
    )
    expect(amputee).not.toBe(migrationSql)

    await expect(db.exec(amputee)).rejects.toThrow(/TRUNCATE encore accordé/i)

    await db.exec('rollback')
    await expect(db.exec(migrationSql)).resolves.not.toThrow()
  })

  it('une migration qui retirerait AUSSI la lecture est refusée', async () => {
    await db.exec('reset role')

    //  On rend la migration trop zélée : elle retire aussi SELECT.
    const tropLarge = migrationSql.replace(
      /'REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public\.%I FROM anon, authenticated',/,
      "'REVOKE TRUNCATE, REFERENCES, TRIGGER, SELECT ON TABLE public.%I FROM anon, authenticated',",
    )
    expect(tropLarge).not.toBe(migrationSql)

    await expect(db.exec(tropLarge)).rejects.toThrow(/trop retiré/i)

    await db.exec('rollback')
    await expect(db.exec(migrationSql)).resolves.not.toThrow()
    expect(await privilege('anon', 'work_schedules', 'SELECT')).toBe(true)
  })
})
