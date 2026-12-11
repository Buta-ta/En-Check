import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const migration = readFileSync(
  new URL('../../../supabase/migrations/20261212000004_employee_own_profile_read.sql', import.meta.url),
  'utf8',
)
let db
const employee1 = '20000000-0000-4000-8000-000000000001'
const employee2 = '20000000-0000-4000-8000-000000000002'
const auth1 = '30000000-0000-4000-8000-000000000001'
const auth2 = '30000000-0000-4000-8000-000000000002'

async function connectAs(userId, role = 'authenticated') {
  await db.exec(`reset role; set request.jwt.claim.sub='${userId || ''}'`)
  if (role) await db.exec(`set role ${role}`)
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create table public.employees (
      id uuid primary key,
      user_id uuid,
      enterprise_id uuid,
      is_active boolean,
      employee_portal_enabled boolean,
      matricule varchar(40), first_name varchar(80), last_name varchar(80),
      email varchar(200), phone varchar(40), photo_url text,
      department varchar(100), "position" varchar(100),
      date_of_birth date, place_of_birth varchar(100), nationality varchar(80),
      gender varchar(10), marital_status varchar(30), dependents_count integer,
      national_id_number varchar(100), hire_date date, contract_type varchar(40),
      contract_end_date date, professional_category varchar(100), echelon varchar(40),
      classification varchar(40), cnps_number varchar(100), tax_id_number varchar(100),
      manager_employee_id uuid,
      pin_hash varchar(255), password_hash varchar(255), qr_token varchar(255), machine_pin text,
      portal_login text, last_login_at timestamptz
    );
    insert into public.employees (
      id,user_id,enterprise_id,is_active,employee_portal_enabled,matricule,first_name,last_name,
      email,phone,department,"position",date_of_birth,place_of_birth,nationality,gender,
      marital_status,dependents_count,national_id_number,hire_date,contract_type,
      contract_end_date,professional_category,echelon,classification,cnps_number,tax_id_number,
      pin_hash,password_hash,qr_token,machine_pin,portal_login
    ) values
      ('${employee1}','${auth1}','40000000-0000-4000-8000-000000000001',true,true,'EMP-01','Awa','Test','awa@example.test','+229 00 00 00 01','Administration','Assistante','1990-02-03','Cotonou','Béninoise','F','marie',2,'ID-001','2020-03-01','CDI',null,'Employée','B2','employe','CNPS-01','IFU-01','secret-pin-hash','secret-password-hash','secret-qr','secret-machine-pin','legacy-login'),
      ('${employee2}','${auth2}','40000000-0000-4000-8000-000000000001',true,true,'EMP-02','Komi','Test','komi@example.test',null,'Technique','Technicien',null,null,null,null,null,0,null,'2021-04-01','CDD','2027-04-01',null,null,null,null,null,'other-pin','other-password','other-qr','other-machine','other-login');
    create function public.encheck_employe_courant() returns uuid
    language sql stable security definer as $$
      select e.id from public.employees e where e.user_id = auth.uid() limit 1
    $$;
  `)
  await db.exec(migration)
}, 30000)

afterAll(async () => { await db?.close() })

describe('lecture du dossier salarié par son propriétaire', () => {
  it('retourne les informations de la fiche liée à la session sans secret ni identifiant de cible', async () => {
    await connectAs(auth1)
    const { rows, fields } = await db.query('select * from public.encheck_employee_own_profile()')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      employee_id: employee1,
      matricule: 'EMP-01',
      first_name: 'Awa',
      last_name: 'Test',
      national_id_number: 'ID-001',
      cnps_number: 'CNPS-01',
      tax_id_number: 'IFU-01',
    })
    expect(rows[0].email).toBe('awa@example.test')
    expect(fields.map(({ name }) => name)).not.toContain('user_id')
    for (const secret of ['pin_hash', 'password_hash', 'qr_token', 'machine_pin', 'portal_login', 'last_login_at']) {
      expect(fields.map(({ name }) => name)).not.toContain(secret)
    }
  })

  it('déduit le dossier depuis chaque session, sans paramètre permettant de viser un tiers', async () => {
    await connectAs(auth2)
    const { rows } = await db.query('select * from public.encheck_employee_own_profile()')
    expect(rows).toHaveLength(1)
    expect(rows[0].employee_id).toBe(employee2)
    expect(rows[0].first_name).toBe('Komi')
  })

  it('refuse une session sans fiche et un portail désactivé', async () => {
    await connectAs('30000000-0000-4000-8000-000000000099')
    await expect(db.query('select * from public.encheck_employee_own_profile()')).rejects.toThrow('Aucune fiche employé')
    await connectAs(auth1, null)
    await db.exec(`update public.employees set employee_portal_enabled=false where id='${employee1}'`)
    await connectAs(auth1)
    await expect(db.query('select * from public.encheck_employee_own_profile()')).rejects.toThrow('L’accès à l’espace employé est désactivé')
  })

  it('n’accorde pas l’exécution à anon et la donne seulement aux rôles prévus', async () => {
    const { rows } = await db.query(`
      select has_function_privilege('anon','public.encheck_employee_own_profile()','execute') as anon_can,
             has_function_privilege('authenticated','public.encheck_employee_own_profile()','execute') as employee_can
    `)
    expect(rows[0]).toEqual({ anon_can: false, employee_can: true })
  })
})
