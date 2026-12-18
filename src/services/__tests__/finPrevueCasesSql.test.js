import { afterAll, beforeAll, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

let db
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated;
    create table enterprises(id uuid primary key,timezone text,module_planning boolean,is_active boolean);
    create table employees(id uuid primary key,enterprise_id uuid,is_active boolean);
    create function current_admin_id() returns uuid language sql as $$ select null::uuid $$;
    create function encheck_fiche_planning_autorise(uuid,text) returns boolean language sql as $$ select false $$;`)
  const source = readFileSync('supabase/migrations/20261016000001_fondations_auto_close_structure.sql','utf8')
  const debut = source.indexOf('CREATE OR REPLACE FUNCTION public.encheck_heure_de_fin_prevue(')
  const fin = source.indexOf('\n$$;',debut)
  if (debut < 0 || fin < 0) throw new Error('Fonction historique introuvable')
  await db.exec(source.slice(debut,fin + 4))
  await db.exec('revoke all on function public.encheck_heure_de_fin_prevue(timestamptz,jsonb,text) from public,anon; grant execute on function public.encheck_heure_de_fin_prevue(timestamptz,jsonb,text) to authenticated;')
  await db.exec(readFileSync('supabase/preparations/horaires/20261217235900_cases_planning_existant.sql','utf8'))
})
afterAll(async () => db?.close())
const finPrevue = async (entree,grille,fuseau='UTC') => (await db.query(
  'select encheck_heure_de_fin_prevue($1,$2,$3) as fin',[entree,grille,fuseau])).rows[0].fin
const nuit = { date_jour:'2025-01-05', start_time:'22:00',end_time:'06:00',start_minutes:1320,end_minutes:360,bascule_minutes:0 }

it('utilise le jour de la grille nocturne lorsque l’entrée est après minuit',async()=>{
  expect((await finPrevue('2025-01-06T02:00:00Z',nuit)).toISOString()).toBe('2025-01-06T06:00:00.000Z')
})
it('préserve le calcul historique pour une entrée avant minuit et une grille de jour',async()=>{
  expect((await finPrevue('2025-01-05T22:00:00Z',nuit)).toISOString()).toBe('2025-01-06T06:00:00.000Z')
  expect((await finPrevue('2025-01-05T09:00:00Z',{...nuit,start_time:'08:00',end_time:'16:00',start_minutes:480,end_minutes:960})).toISOString()).toBe('2025-01-05T16:00:00.000Z')
})
it('utilise le fuseau et le changement d’heure pour une grille de la veille',async()=>{
  const grille = {...nuit,date_jour:'2025-03-29'}
  expect((await finPrevue('2025-03-30T01:30:00Z',grille,'Europe/Paris')).toISOString()).toBe('2025-03-30T04:00:00.000Z')
  expect(await finPrevue('2025-03-30T04:30:00Z',grille,'Europe/Paris')).toBeNull()
})
it('conserve les permissions existantes sur la fonction remplacée',async()=>{
  const droits = (await db.query(`select
    has_function_privilege('anon','public.encheck_heure_de_fin_prevue(timestamptz,jsonb,text)','execute') a,
    has_function_privilege('authenticated','public.encheck_heure_de_fin_prevue(timestamptz,jsonb,text)','execute') b`)).rows[0]
  expect(droits).toEqual({a:false,b:true})
})
