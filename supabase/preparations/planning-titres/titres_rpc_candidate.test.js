import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

// Les RPC sont extraites de la migration candidate et exécutées sur des
// identités synthétiques. Cela couvre les contrats métier, pas l'Auth/RLS live.
const migration = readFileSync('supabase/migrations/20261219032908_planning_titre_carte_par_case.sql', 'utf8')
const migrationCorrection = readFileSync('supabase/migrations/20261219033108_planning_titre_carte_whitespace_fix.sql', 'utf8')
const migrationPermissions = readFileSync('supabase/migrations/20261219033200_planning_titre_carte_permissions.sql', 'utf8')
const ENT = '10000000-0000-4000-8000-000000000001'
const AUTRE_ENT = '10000000-0000-4000-8000-000000000002'
const ADMIN = '20000000-0000-4000-8000-000000000001'
const MANAGER = '20000000-0000-4000-8000-000000000002'
const EMP = '30000000-0000-4000-8000-000000000001'
const EMP2 = '30000000-0000-4000-8000-000000000002'
const EMP_AUTRE = '30000000-0000-4000-8000-000000000003'
const MANAGER_EMP = '30000000-0000-4000-8000-000000000004'
let db

function extraireFonction(nom) {
  const match = migration.match(new RegExp(
    `create\\s+function public\\.${nom}\\([\\s\\S]*?end \\$\\$;`, 'i',
  ))
  if (!match) throw new Error(`Fonction candidate absente : ${nom}`)
  return match[0]
}

const tableTitres = migration.match(/create table if not exists public\.encheck_planning_titres_cartes\s*\([\s\S]*?\n\);/i)?.[0]
if (!tableTitres) throw new Error('Table candidate des titres absente')
const rpcLire = extraireFonction('encheck_planning_titres_cartes_lire')
const rpcEnregistrer = extraireFonction('encheck_planning_titre_carte_enregistrer')
const contrainteTitreCorrigee = migrationCorrection.match(
  /alter table public\.encheck_planning_titres_cartes\s+add constraint[\s\S]*?\n {2}\);/i,
)?.[0]
const rpcEnregistrerCorrige = migrationCorrection.match(
  /create or replace function public\.encheck_planning_titre_carte_enregistrer\([\s\S]*?end \$\$;/i,
)?.[0]
const rpcEnregistrerPermissions = migrationPermissions.match(
  /create or replace function public\.encheck_planning_titre_carte_enregistrer\([\s\S]*?end \$\$;/i,
)?.[0]
if (!contrainteTitreCorrigee || !rpcEnregistrerCorrige || !rpcEnregistrerPermissions) {
  throw new Error('Correction SQL des titres absente')
}

async function contexte({ auth = 'oui', acteur = ADMIN, custom = 'non', managerCible = 'oui', read = 'oui', create = 'oui', update = 'oui' } = {}) {
  await db.query(
    "select set_config('test.auth',$1,true),set_config('test.actor',$2,true),set_config('test.custom',$3,true),set_config('test.read',$4,true),set_config('test.create',$5,true),set_config('test.update',$6,true)",
    [auth, acteur, custom, read, create, update],
  )
  await db.query(
    'update public.employees set manager_employee_id = case when $1 = \'oui\' then $2::uuid else null end where id = $3',
    [managerCible, MANAGER_EMP, EMP],
  )
}

async function erreurEchec(action) {
  await db.exec('savepoint essai')
  let erreur
  try { await action() } catch (error) { erreur = error }
  if (!erreur) {
    await db.exec('release savepoint essai')
    throw new Error('Refus attendu, mais opération réussie')
  }
  await db.exec('rollback to savepoint essai; release savepoint essai')
  return erreur
}

const date = '2026-11-24'
async function ecrire(employee, jour, titre) {
  return db.query('select public.encheck_planning_titre_carte_enregistrer($1,$2,$3::date,$4) data', [ENT, employee, jour, titre])
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create schema auth;
    create table public.admins(id uuid primary key, role text not null, is_active boolean not null, user_id uuid);
    create table public.enterprises(id uuid primary key, module_planning boolean not null);
    create table public.employees(
      id uuid primary key, enterprise_id uuid not null, is_active boolean not null,
      user_id uuid, manager_employee_id uuid
    );
    insert into public.admins values
      ('${ADMIN}','admin',true,'${ADMIN}'),
      ('${MANAGER}','manager',true,'${MANAGER}');
    insert into public.enterprises values ('${ENT}',true),('${AUTRE_ENT}',true);
    insert into public.employees values
      ('${EMP}','${ENT}',true,null,null),
      ('${EMP2}','${ENT}',true,null,null),
      ('${EMP_AUTRE}','${AUTRE_ENT}',true,null,null),
      ('${MANAGER_EMP}','${ENT}',true,'${MANAGER}',null);

    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('test.actor',true),'')::uuid $$;
    create function public.current_admin_id() returns uuid language sql stable as $$
      select case when current_setting('test.auth',true)='non' then null
        else coalesce(nullif(current_setting('test.actor',true),''),'${ADMIN}')::uuid end $$;
    create function public.encheck_custom_role_id() returns uuid language sql stable as $$
      select case when current_setting('test.custom',true)='oui'
        then '40000000-0000-4000-8000-000000000001'::uuid else null end $$;
    create function public.encheck_fiche_planning_autorise(p_enterprise uuid,p_action text)
      returns boolean language sql stable as $$
      select p_enterprise='${ENT}'::uuid
        and current_setting('test.'||p_action,true) is distinct from 'non'
        and exists(select 1 from public.enterprises e where e.id=p_enterprise and e.module_planning is true) $$;
  `)
  await db.exec(tableTitres)
  await db.exec(rpcLire)
  await db.exec(rpcEnregistrer)
  await db.exec('alter table public.encheck_planning_titres_cartes drop constraint encheck_planning_titres_cartes_titre_valide')
  await db.exec(contrainteTitreCorrigee)
  await db.exec(rpcEnregistrerCorrige)
  await db.exec(rpcEnregistrerPermissions)
})

beforeEach(async () => {
  await db.exec('begin')
  await contexte()
})
afterEach(async () => db.exec('rollback'))
afterAll(async () => db?.close())

describe('RPC candidat des titres par carte', () => {
  it('lit les titres d’un employé sur une plage complète, séparés par date', async () => {
    await ecrire(EMP, '2026-11-23', 'Matin')
    await ecrire(EMP, '2026-11-24', 'Garde de nuit')
    await ecrire(EMP2, '2026-11-24', 'Remplacement')
    const resultat = await db.query(
      'select public.encheck_planning_titres_cartes_lire($1,$2::uuid[],$3::date,$4::date) data',
      [ENT, `{${EMP},${EMP2}}`, '2026-11-23', '2026-11-25'],
    )

    expect(resultat.rows[0].data).toEqual({
      entreprise_id: ENT,
      employees: [EMP, EMP2],
      du: '2026-11-23', au: '2026-11-25', complet: true,
      titres: [
        { employee_id: EMP, date: '2026-11-23', titre: 'Matin' },
        { employee_id: EMP, date: '2026-11-24', titre: 'Garde de nuit' },
        { employee_id: EMP2, date: '2026-11-24', titre: 'Remplacement' },
      ],
    })
  })

  it('ne mélange pas les titres des autres employés ou des autres dates', async () => {
    await ecrire(EMP, date, 'Case visée')
    await ecrire(EMP2, date, 'Autre personne')
    await ecrire(EMP, '2026-11-25', 'Autre date')
    const resultat = await db.query(
      'select public.encheck_planning_titres_cartes_lire($1,$2::uuid[],$3::date,$4::date) data',
      [ENT, `{${EMP}}`, date, date],
    )
    expect(resultat.rows[0].data.titres).toEqual([{ employee_id: EMP, date, titre: 'Case visée' }])
  })

  it('efface le titre de la case sans toucher aux autres titres ni aux exceptions horaires', async () => {
    await ecrire(EMP, date, 'Garde de nuit')
    await ecrire(EMP, '2026-11-25', 'Matin')
    const resultat = await ecrire(EMP, date, '   ')
    const lignes = await db.query('select employee_id,date_travail::text date,titre from public.encheck_planning_titres_cartes order by date_travail')

    expect(resultat.rows[0].data).toMatchObject({ enregistre: true, employee_id: EMP, jour: date, titre: null })
    expect(lignes.rows).toEqual([{ employee_id: EMP, date: '2026-11-25', titre: 'Matin' }])
  })

  it('permet un libellé rétroactif sans toucher aux heures ou au verrou paie', async () => {
    const resultat = await ecrire(EMP, '2020-01-01', 'Archive paie — titre seulement')
    expect(resultat.rows[0].data).toMatchObject({ enregistre: true, employee_id: EMP, jour: '2020-01-01' })
    expect((await db.query('select count(*)::int n from public.encheck_planning_titres_cartes')).rows[0].n).toBe(1)
  })

  it('préserve les lettres adjacentes aux blancs et ne retire que les espaces de bord', async () => {
    expect((await ecrire(EMP, date, 'nuit')).rows[0].data.titre).toBe('nuit')
    expect((await ecrire(EMP, '2026-11-25', '  Matin  ')).rows[0].data.titre).toBe('Matin')
  })

  it('valide la longueur et refuse les titres sur plusieurs lignes', async () => {
    expect((await erreurEchec(() => ecrire(EMP, date, 'x'.repeat(61)))).code).toBe('22023')
    expect((await erreurEchec(() => ecrire(EMP, date, 'ligne 1\nligne 2'))).code).toBe('22023')
    expect((await ecrire(EMP, date, 'x'.repeat(60))).rows[0].data.titre).toBe('x'.repeat(60))
  })

  it('rejette un périmètre lecture incomplet, dupliqué, hors entreprise ou inactif', async () => {
    const lecture = (employees, debut = date, fin = date) => db.query(
      'select public.encheck_planning_titres_cartes_lire($1,$2::uuid[],$3::date,$4::date)',
      [ENT, employees, debut, fin],
    )
    expect((await erreurEchec(() => lecture('{}'))).code).toBe('42501')
    expect((await erreurEchec(() => lecture(`{${EMP},${EMP}}`))).code).toBe('22023')
    expect((await erreurEchec(() => lecture(`{${EMP_AUTRE}}`))).code).toBe('42501')
    expect((await erreurEchec(() => lecture(`{${EMP}}`, date, '2027-11-25'))).code).toBe('22023')
    await db.query('update public.employees set is_active=false where id=$1', [EMP])
    expect((await erreurEchec(() => lecture(`{${EMP}}`))).code).toBe('42501')
  })

  it('exige une identité active, les permissions Planning et l’accès à la bonne entreprise', async () => {
    expect((await erreurEchec(() => contexte({ auth: 'non' }).then(() => ecrire(EMP, date, 'Non autorisé')))).code).toBe('42501')
    expect((await erreurEchec(() => contexte({ custom: 'oui' }).then(() => ecrire(EMP, date, 'Rôle personnalisé')))).code).toBe('42501')
    expect((await erreurEchec(() => contexte({ update: 'non' }).then(() => ecrire(EMP, date, 'Lecture seule')))).code).toBe('42501')
    expect((await erreurEchec(() => db.query(
      'select public.encheck_planning_titre_carte_enregistrer($1,$2,$3::date,$4)',
      [AUTRE_ENT, EMP_AUTRE, date, 'Autre entreprise'],
    ))).code).toBe('42501')
  })

  it('autorise le titre d’une carte au responsable Planning sans lien hiérarchique personnel', async () => {
    await contexte({ acteur: MANAGER, managerCible: 'non' })
    await db.query('update public.employees set user_id=null where id=$1', [MANAGER_EMP])
    expect((await ecrire(EMP, date, 'Titre autorisé par le Planning')).rows[0].data.titre)
      .toBe('Titre autorisé par le Planning')
  })
})
