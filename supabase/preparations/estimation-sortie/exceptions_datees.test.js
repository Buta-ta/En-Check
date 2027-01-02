import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { beforeAll, afterAll, beforeEach, afterEach, describe, expect, it } from 'vitest'

const DIR = 'supabase/migrations/'
const fichiers = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort()

// Dernière définition d'une fonction dans les migrations (ordre chronologique).
function derniereDefinition(nom) {
  const re = new RegExp(`CREATE OR REPLACE FUNCTION public\\.${nom}\\s*\\([\\s\\S]*?\\n\\$\\$;`, 'g')
  let dernier = null
  for (const f of fichiers) {
    const texte = readFileSync(DIR + f, 'utf8')
    for (const m of texte.matchAll(re)) dernier = m[0]
  }
  if (!dernier) throw new Error(`Définition introuvable : ${nom}`)
  return dernier
}

const ENT = '10000000-0000-0000-0000-000000000001'
const EMP = '30000000-0000-0000-0000-000000000001'
const AUTRE = '30000000-0000-0000-0000-000000000002'
const LUNDI = '2026-12-14'
const MARDI = '2026-12-15'

let db
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated;
    create table attendances(id uuid primary key, enterprise_id uuid, employee_id uuid, check_type text, check_time timestamptz, geofence_id uuid);
    create table employee_schedules(id uuid primary key default gen_random_uuid(), employee_id uuid, enterprise_id uuid,
      schedule_id uuid, is_active boolean, use_custom_hours boolean, custom_start_time text, custom_end_time text,
      custom_work_days jsonb, custom_has_break boolean, custom_break_start text, custom_break_end text, custom_bascule text,
      valide_du date, valide_au date, created_at timestamptz default now(), updated_at timestamptz);
    create table work_schedules(id uuid primary key default gen_random_uuid(), enterprise_id uuid, name text,
      start_time text, end_time text, work_days jsonb, has_break boolean, break_start text, break_end text,
      late_tolerance_minutes int, bascule text, is_default boolean, is_active boolean, created_at timestamptz default now(),
      valide_du date, valide_au date);
    create table encheck_horaire_exception_datee(enterprise_id uuid not null, employee_id uuid not null,
      date_travail date not null, etat text not null check (etat in ('travail','repos','entreprise')),
      horaire jsonb, revision int not null default 1, primary key (enterprise_id, employee_id, date_travail));
  `)
  const fonctions = [
    'encheck_colonne_existe', 'encheck_duree_circulaire', 'encheck_minutes_de_bascule',
    'encheck_grille_au_jour', 'encheck_heure_de_fin_prevue',
  ]
  for (const nom of fonctions) await db.exec(derniereDefinition(nom))
  const migration = readFileSync(DIR + '20270101000000_estimation_sortie_exceptions_datees.sql', 'utf8')
  await db.exec(migration)
  await db.exec(`insert into work_schedules(id, enterprise_id, name, start_time, end_time, work_days, has_break, is_default, is_active)
    values ('40000000-0000-0000-0000-000000000001', '${ENT}', 'Standard', '08:00', '16:00', '[1,2,3,4,5,6,7]', false, true, true);`)
})
afterAll(async () => db.close())
beforeEach(async () => db.exec('begin'))
afterEach(async () => db.exec('rollback'))

const grille = async (emp, date) => {
  const r = await db.query(
    'select public.encheck_grille_au_jour_datee($1::uuid,$2::uuid,$3::date) as g',
    [emp, ENT, date],
  )
  return r.rows[0].g
}
const exception = (date, etat, horaire = null, emp = EMP) => db.query(
  `insert into encheck_horaire_exception_datee(enterprise_id, employee_id, date_travail, etat, horaire)
   values ($1,$2,$3,$4,$5)`,
  [ENT, emp, date, etat, horaire === null ? null : JSON.stringify(horaire)],
)

describe('heure prévue : exceptions datées puis horaire récurrent', () => {
  it('sans exception, reprend l’horaire récurrent de l’entreprise', async () => {
    const g = await grille(EMP, LUNDI)
    expect(g.trouvee).toBe(true)
    expect(g.source).toBe('defaut')
    expect(g.end_time).toBe('16:00')
  })

  it('une exception « travail » remplace l’horaire récurrent et décompte la pause', async () => {
    await exception(LUNDI, 'travail', { debut: '09:00', fin: '13:30', pause: true, pause_debut: '12:00', pause_fin: '12:30' })
    const g = await grille(EMP, LUNDI)
    expect(g.source).toBe('exception_datee')
    expect(g.end_time).toBe('13:30')
    expect(g.amplitude_minutes).toBe(270)
    expect(g.pause_minutes).toBe(30)
    expect(g.service_attendu_minutes).toBe(240)
  })

  it('une exception ne s’applique qu’à sa date et à son salarié', async () => {
    await exception(LUNDI, 'travail', { debut: '09:00', fin: '13:30', pause: false })
    expect((await grille(EMP, MARDI)).end_time).toBe('16:00')
    expect((await grille(AUTRE, LUNDI)).end_time).toBe('16:00')
  })

  it('une exception « repos » ne fournit aucune heure de fin', async () => {
    await exception(LUNDI, 'repos')
    const g = await grille(EMP, LUNDI)
    expect(g.trouvee).toBe(false)
    expect(g.source).toBe('exception_datee')
  })

  it('la fin prévue utilisée par la proposition est celle de l’exception', async () => {
    await exception(LUNDI, 'travail', { debut: '09:00', fin: '13:30', pause: false })
    const g = await grille(EMP, LUNDI)
    const r = await db.query(
      `select to_char(public.encheck_heure_de_fin_prevue($1::timestamptz, $2::jsonb, 'UTC') at time zone 'UTC', 'HH24:MI') as fin`,
      ['2026-12-14 08:55:00+00', JSON.stringify(g)],
    )
    expect(r.rows[0].fin).toBe('13:30')
  })
})
