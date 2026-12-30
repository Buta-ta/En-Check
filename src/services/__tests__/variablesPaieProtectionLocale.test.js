import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'

// Reproduction locale des politiques inspectées en production ; ni JWT réel,
// ni MFA, ni politiques Supabase complètes. Aucun accès aux données réelles.
const sql = readFileSync('supabase/migrations/20261228234238_variables_paie_lot_atomique.sql', 'utf8')
const installationTemps = readFileSync('supabase/preparations/corrections-temps-paie/installation-candidat.sql', 'utf8')
const migrationsTemps = ['20261229115200_corrections_temps_stockage_prepare.sql', '20261229115247_corrections_temps_lecture_gardes.sql'].map(f => readFileSync(`supabase/migrations/${f}`, 'utf8'))
const source = readFileSync('supabase/migrations/20261228090100_paie_remboursement_etablissement.sql', 'utf8')
const start = source.indexOf('create or replace function public.encheck_paie_elements_maj_revision()')
const end = source.indexOf('revoke all on function public.encheck_paie_elements_maj_revision()', start)
const trigger = source.slice(start, end)
const ids = { admin:'10000000-0000-4000-8000-000000000001', user:'10000000-0000-4000-8000-000000000002', a:'10000000-0000-4000-8000-000000000003', b:'10000000-0000-4000-8000-000000000004', sa:'10000000-0000-4000-8000-000000000005', sb:'10000000-0000-4000-8000-000000000006' }
let pg
const call = (ent, emp, request, nom = 'Prime') => pg.query('select public.encheck_variables_paie_ajouter($1,$2,$3,$4,$5,$6)',[ent,'2026-10-01','2026-10-31',request,'Saisie',JSON.stringify([{employee_id:emp,nature:'gain',nom,montant:1000}])])
const appelTemps = (request, lignes, ent = ids.a) => pg.query('select public.encheck_corrections_temps_ajouter_candidat($1,$2,$3,$4,$5,$6) as resultat',[ent,'2026-10-01','2026-10-31',request,'Import contrôlé',JSON.stringify(lignes)])
const ligneTemps = (emp = ids.sa) => ({ employee_id: emp, nature: 'absence', action: 'remplacement', base: 2, quantite: 1, motif: 'Correction vérifiée' })
beforeAll(async () => {
  pg = new PGlite()
  await pg.exec(`
    create role anon; create role authenticated; create schema auth; grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
    create table public.admins(id uuid, user_id uuid, enterprise_id uuid, role text, is_active boolean);
    insert into public.admins values ('${ids.admin}','${ids.user}','${ids.a}','super_admin',true);
    create function public.encheck_admin_channel_allowed() returns boolean language sql stable as $$select coalesce(current_setting('test.canal',true),'ok')='ok'$$;
    create function public.encheck_mfa_access_allowed() returns boolean language sql stable as $$select coalesce(current_setting('test.mfa',true),'ok')='ok'$$;
    create function public.encheck_custom_role_id() returns uuid language sql stable as $$select case when coalesce(current_setting('test.custom',true),'non')='non' then null else '${ids.admin}'::uuid end$$;
    create function public.encheck_custom_row_allowed(text,text,jsonb) returns boolean language sql stable as $$
      select case when coalesce(current_setting('test.custom',true),'non')='non' then true
        when $1 in ('payroll_imports','payroll_import_rows') then false
        when $1='employees' then true
        when current_setting('test.custom',true)='all' then true
        when current_setting('test.custom',true)='no_read' and $2='read' then false
        when current_setting('test.custom',true)='no_create' and $2='create' then false
        else true end $$;
    create function public.current_admin_id() returns uuid language sql stable security definer as $$select id from public.admins where user_id=auth.uid() and is_active and public.encheck_admin_channel_allowed()$$;
    create function public.admin_has_access_to_enterprise(uuid) returns boolean language sql stable security definer as $$select public.current_admin_id() is not null and case coalesce(current_setting('test.scope',true),'both') when 'none' then false when 'principal' then $1='${ids.a}'::uuid when 'super' then true else $1 in ('${ids.a}'::uuid,'${ids.b}'::uuid) end$$;
    create function public.is_super_admin() returns boolean language sql stable security definer as $$select role='super_admin' from public.admins where id=public.current_admin_id()$$;
    create table public.employees(id uuid primary key, enterprise_id uuid, is_active boolean);
    insert into public.employees values ('${ids.sa}','${ids.a}',true),('${ids.sb}','${ids.b}',true);
    create table public.payroll_imports(id uuid primary key,enterprise_id uuid,period_start date,period_end date,file_name text,raw_data jsonb,imported_by uuid);
    create table public.payroll_import_rows(id uuid,enterprise_id uuid,employee_id uuid,payroll_import_id uuid,is_valid boolean);
    create table public.payroll_bonuses(id uuid primary key,enterprise_id uuid,employee_id uuid,period_start date,period_end date,code text,name text,amount numeric,is_taxable boolean,is_subject_to_contributions boolean,reason text,created_by uuid);
    create table public.payroll_deductions(id uuid primary key,enterprise_id uuid,employee_id uuid,period_start date,period_end date,code text,name text,amount numeric,reason text,created_by uuid,employee_deduction_id uuid,encheck_cle_remboursement uuid);
    create table public.encheck_paie_elements_revisions(enterprise_id uuid,employee_id uuid,revision integer, primary key(enterprise_id,employee_id));
    create table public.test_periodes_protegees(enterprise_id uuid,employee_id uuid,debut date,fin date);
    create function public.encheck_paie_elements_periode_protegee(uuid,uuid,date,date) returns boolean language sql stable security definer as $$select exists(select 1 from public.test_periodes_protegees where enterprise_id=$1 and employee_id=$2 and debut<=$4 and fin>=$3)$$;
    grant usage on schema public to authenticated; grant select on public.admins to authenticated;
    grant select,insert,update,delete on public.employees,public.payroll_imports,public.payroll_import_rows,public.payroll_bonuses,public.payroll_deductions to authenticated;
    alter table public.employees enable row level security;
    alter table public.payroll_imports enable row level security; alter table public.payroll_import_rows enable row level security;
    create policy old_imp on public.payroll_imports for all to authenticated using (exists(select 1 from public.admins where user_id=auth.uid() and enterprise_id=payroll_imports.enterprise_id));
    create policy old_rows on public.payroll_import_rows for all to authenticated using (exists(select 1 from public.admins where user_id=auth.uid() and enterprise_id=payroll_import_rows.enterprise_id));
    create policy custom_imp on public.payroll_imports as restrictive for all to authenticated using(public.encheck_custom_row_allowed('payroll_imports','read',to_jsonb(payroll_imports.*))) with check(public.encheck_custom_row_allowed('payroll_imports','create',to_jsonb(payroll_imports.*)));
    create policy custom_rows on public.payroll_import_rows as restrictive for all to authenticated using(public.encheck_custom_row_allowed('payroll_import_rows','read',to_jsonb(payroll_import_rows.*))) with check(public.encheck_custom_row_allowed('payroll_import_rows','create',to_jsonb(payroll_import_rows.*)));
    alter table public.payroll_bonuses enable row level security; alter table public.payroll_deductions enable row level security;
    create policy scope_bonus on public.payroll_bonuses for all to authenticated using(public.admin_has_access_to_enterprise(enterprise_id)) with check(public.admin_has_access_to_enterprise(enterprise_id));
    create policy scope_deduction on public.payroll_deductions for all to authenticated using(public.admin_has_access_to_enterprise(enterprise_id)) with check(public.admin_has_access_to_enterprise(enterprise_id));
    select set_config('test.uid','${ids.user}',false);
  `)
  await pg.exec(trigger)
  await pg.exec('create trigger garde_bonus before insert or update or delete on public.payroll_bonuses for each row execute function public.encheck_paie_elements_maj_revision(); create trigger garde_ded before insert or update or delete on public.payroll_deductions for each row execute function public.encheck_paie_elements_maj_revision();')
  await pg.exec(sql)
  await pg.exec(`
    create function public.encheck_paie_elements_revision(uuid,uuid) returns bigint language sql security definer as $$select coalesce((select revision from public.encheck_paie_elements_revisions where enterprise_id=$1 and employee_id=$2),0)$$;
    create table public.encheck_paie_bulletins_etablis(enterprise_id uuid, employee_id uuid, period_start date, period_end date, photographie jsonb);
    alter table public.encheck_paie_bulletins_etablis enable row level security;
    create table public.employee_payslips(enterprise_id uuid, employee_id uuid, period_start date, period_end date, details jsonb, original_payslip_id uuid, is_rectification boolean, id uuid default gen_random_uuid());
    alter table public.employee_payslips enable row level security;
  `)
  for (const migration of migrationsTemps) await pg.exec(migration)
}, 20000)
afterAll(async () => pg?.close())
describe('droits et protection reproduits localement', () => {
  it('utilise une installation assemblée identique aux trois sources candidates', () => {
    const corps = ['candidat.sql', 'lecture-candidat.sql', 'garde-remise-candidat.sql'].map(f => readFileSync(`supabase/preparations/corrections-temps-paie/${f}`, 'utf8')).join('\n')
    expect(installationTemps.endsWith(corps)).toBe(true)
  })
  it('refuse atomiquement un bulletin protégé avec le trigger réel du dépôt', async () => {
    await pg.query('insert into public.test_periodes_protegees values($1,$2,$3,$4)',[ids.a,ids.sa,'2026-10-01','2026-10-31'])
    await pg.exec('set role authenticated')
    try { await expect(call(ids.a,ids.sa,'20000000-0000-4000-8000-000000000001')).rejects.toThrow(/protection couvre/) } finally { await pg.exec('reset role') }
    expect((await pg.query('select count(*)::int n from public.payroll_imports')).rows[0].n).toBe(0)
    await pg.exec('truncate public.test_periodes_protegees')
  })
  it('enregistre dans l’entreprise principale et incrémente la révision', async () => {
    await pg.exec('set role authenticated')
    try { await call(ids.a,ids.sa,'20000000-0000-4000-8000-000000000002') } finally { await pg.exec('reset role') }
    expect((await pg.query('select revision from public.encheck_paie_elements_revisions where enterprise_id=$1 and employee_id=$2',[ids.a,ids.sa])).rows[0].revision).toBe(1)
  })
  it('autorise le lot dans une entreprise secondaire sans élargir les droits directs aux imports', async () => {
    await pg.exec('set role authenticated')
    try { await call(ids.b,ids.sb,'20000000-0000-4000-8000-000000000003') } finally { await pg.exec('reset role') }
    expect((await pg.query('select count(*)::int n from public.payroll_bonuses where enterprise_id=$1',[ids.b])).rows[0].n).toBe(1)
  })
  it('respecte les périmètres simulés administrateur et super-administrateur', async () => {
    await pg.exec("select set_config('test.scope','principal',false); set role authenticated")
    try { await expect(call(ids.b,ids.sb,'20000000-0000-4000-8000-000000000017','Refus')).rejects.toThrow(/non autorisé/) }
    finally { await pg.exec("reset role; select set_config('test.scope','super',false)") }
    const tierce='10000000-0000-4000-8000-000000000007', salarie='10000000-0000-4000-8000-000000000008'
    await pg.query('insert into public.employees values($1,$2,true)',[salarie,tierce])
    await pg.exec('set role authenticated')
    try { await call(tierce,salarie,'20000000-0000-4000-8000-000000000018','Super') }
    finally { await pg.exec("reset role; select set_config('test.scope','both',false)") }
    expect((await pg.query('select * from public.payroll_bonuses where employee_id=$1',[salarie])).rows).toHaveLength(1)
  })
  it('refuse l’exécution à un rôle anonyme', async () => {
    await pg.exec('set role anon')
    try { await expect(call(ids.a,ids.sa,'20000000-0000-4000-8000-000000000019','Anonyme')).rejects.toThrow(/permission denied/) }
    finally { await pg.exec('reset role') }
  })
  it('montre que les anciens imports de l’entreprise secondaire sont masqués par la RLS', async () => {
    const historique = '20000000-0000-4000-8000-000000000007'
    await pg.query('insert into public.payroll_imports(id,enterprise_id,period_start,period_end) values($1,$2,$3,$4)', [historique,ids.b,'2026-10-01','2026-10-31'])
    // Reconstitue un import antérieur à l'installation de la garde.
    await pg.exec('alter table public.payroll_import_rows disable trigger encheck_variables_garde_ligne')
    try { await pg.query('insert into public.payroll_import_rows(enterprise_id,employee_id,payroll_import_id,is_valid) values($1,$2,$3,true)', [ids.b,ids.sb,historique]) }
    finally { await pg.exec('alter table public.payroll_import_rows enable trigger encheck_variables_garde_ligne') }
    await pg.exec('set role authenticated')
    try {
      expect((await pg.query('select * from public.payroll_imports where id=$1', [historique])).rows).toHaveLength(0)
      expect((await pg.query('select * from public.payroll_import_rows where payroll_import_id=$1', [historique])).rows).toHaveLength(0)
    } finally { await pg.exec('reset role') }
    expect((await pg.query('select * from public.payroll_import_rows where payroll_import_id=$1', [historique])).rows).toHaveLength(1)
    await pg.query('delete from public.payroll_import_rows where payroll_import_id=$1', [historique])
    await pg.query('delete from public.payroll_imports where id=$1', [historique])
  })
  it('autorise un rôle personnalisé disposant de lecture et création Paie sans accès direct aux imports', async () => {
    await pg.exec("select set_config('test.custom','all',false); set role authenticated")
    try {
      expect((await call(ids.a,ids.sa,'20000000-0000-4000-8000-000000000008','Custom')).rows[0].encheck_variables_paie_ajouter.rejeu).toBe(false)
      expect((await pg.query('select * from public.payroll_imports')).rows).toHaveLength(0)
    } finally { await pg.exec("reset role; select set_config('test.custom','non',false)") }
  })
  it('refuse sans trace un rôle personnalisé privé de lecture ou de création Paie', async () => {
    for (const [role, request] of [['no_read','20000000-0000-4000-8000-000000000010'], ['no_create','20000000-0000-4000-8000-000000000011']]) {
      await pg.query("select set_config('test.custom',$1,false)", [role]); await pg.exec('set role authenticated')
      try { await expect(call(ids.a,ids.sa,request,'Autre')).rejects.toThrow(/non autorisé/) }
      finally { await pg.exec("reset role; select set_config('test.custom','non',false)") }
      expect((await pg.query('select * from encheck_variables_prive.lots where id=$1', [request])).rows).toHaveLength(0)
    }
  })
  it('interdit la lecture et la fabrication directe de traces au client authentifié', async () => {
    await pg.exec('set role authenticated')
    try {
      await expect(pg.query('select * from encheck_variables_prive.lots')).rejects.toThrow(/permission denied/)
      await expect(pg.query("insert into encheck_variables_prive.lots(id) values(gen_random_uuid())")).rejects.toThrow(/permission denied/)
      expect((await pg.query("select pg_has_role('authenticated','encheck_variables_executor','member') as autorise")).rows[0].autorise).toBe(false)
    } finally { await pg.exec('reset role') }
  })
  it('refuse un ancien import masqué en exposant seulement un message générique', async () => {
    const historique='20000000-0000-4000-8000-000000000012', request='20000000-0000-4000-8000-000000000013'
    await pg.query('insert into public.payroll_imports(id,enterprise_id,period_start,period_end) values($1,$2,$3,$4)', [historique,ids.b,'2026-10-01','2026-10-31'])
    // Reconstitue un import antérieur à l'installation de la garde.
    await pg.exec('alter table public.payroll_import_rows disable trigger encheck_variables_garde_ligne')
    try { await pg.query('insert into public.payroll_import_rows(enterprise_id,employee_id,payroll_import_id,is_valid) values($1,$2,$3,true)', [ids.b,ids.sb,historique]) }
    finally { await pg.exec('alter table public.payroll_import_rows enable trigger encheck_variables_garde_ligne') }
    await pg.exec('set role authenticated')
    try { await expect(call(ids.b,ids.sb,request,'Ancien')).rejects.toThrow('Une vérification préalable est nécessaire avant cet ajout.') }
    finally { await pg.exec('reset role') }
    expect((await pg.query('select * from encheck_variables_prive.lots where id=$1',[request])).rows).toHaveLength(0)
    await pg.query('delete from public.payroll_import_rows where payroll_import_id=$1',[historique]); await pg.query('delete from public.payroll_imports where id=$1',[historique])
  })
  it('refuse tout le lot si un salarié est hors périmètre', async () => {
    const request = '20000000-0000-4000-8000-000000000014'
    const lignes = [{employee_id:ids.sa,nature:'gain',nom:'Lot mixte',montant:10}, {employee_id:ids.sb,nature:'gain',nom:'Lot mixte',montant:20}]
    await pg.exec('set role authenticated')
    try { await expect(pg.query('select public.encheck_variables_paie_ajouter($1,$2,$3,$4,$5,$6)',[ids.a,'2026-10-01','2026-10-31',request,'Saisie',JSON.stringify(lignes)])).rejects.toThrow(/inaccessible/) }
    finally { await pg.exec('reset role') }
    expect((await pg.query('select * from encheck_variables_prive.lots where id=$1',[request])).rows).toHaveLength(0)
    expect((await pg.query("select * from public.payroll_bonuses where name='Lot mixte'")).rows).toHaveLength(0)
  })
  it('contrôle à nouveau les droits lors du rejeu après une perte de permission', async () => {
    const request='20000000-0000-4000-8000-000000000015'
    await pg.exec("select set_config('test.custom','all',false); set role authenticated")
    try {
      await call(ids.a,ids.sa,request,'Rejeu contrôlé')
      await pg.exec("select set_config('test.custom','no_create',false)")
      await expect(call(ids.a,ids.sa,request,'Rejeu contrôlé')).rejects.toThrow(/non autorisé/)
    } finally { await pg.exec("reset role; select set_config('test.custom','non',false)") }
  })
  it('interdit même au rôle technique la modification des imports historiques', async () => {
    const historique='20000000-0000-4000-8000-000000000016'
    await pg.query('insert into public.payroll_imports(id,enterprise_id,period_start,period_end) values($1,$2,$3,$4)', [historique,ids.a,'2026-10-01','2026-10-31'])
    await pg.exec('set role encheck_variables_executor')
    try {
      expect((await pg.query("update public.payroll_imports set file_name='altéré' where id=$1 returning id", [historique])).rows).toHaveLength(0)
      await expect(pg.query('insert into public.payroll_imports(id) values(gen_random_uuid())')).rejects.toThrow(/permission denied/)
    } finally { await pg.exec('reset role') }
    await pg.query('delete from public.payroll_imports where id=$1', [historique])
  })
  it('refuse une ligne historique ajoutée après la validation du nouveau lot', async () => {
    const historique='20000000-0000-4000-8000-000000000020', request='20000000-0000-4000-8000-000000000021'
    await pg.query('insert into public.payroll_imports(id,enterprise_id,period_start,period_end) values($1,$2,$3,$4)',[historique,ids.a,'2026-10-01','2026-10-31'])
    await pg.exec('set role authenticated')
    try {
      await call(ids.a,ids.sa,request,'Import tardif')
      await expect(pg.query('insert into public.payroll_import_rows(enterprise_id,employee_id,payroll_import_id,is_valid) values($1,$2,$3,true)',[ids.a,ids.sa,historique])).rejects.toThrow()
    } finally {
      await pg.exec('reset role')
      await pg.query('delete from public.payroll_import_rows where payroll_import_id=$1',[historique])
      await pg.query('delete from public.payroll_imports where id=$1',[historique])
    }
  })
  it('préserve le retrait de l’identifiant salarié sur une ancienne ligne', async () => {
    const historique='20000000-0000-4000-8000-000000000022'
    await pg.query('insert into public.payroll_imports(id,enterprise_id,period_start,period_end) values($1,$2,$3,$4)',[historique,ids.a,'2027-01-01','2027-01-31'])
    await pg.query('insert into public.payroll_import_rows(enterprise_id,employee_id,payroll_import_id,is_valid) values($1,$2,$3,true)',[ids.a,ids.sa,historique])
    await pg.query('update public.payroll_import_rows set employee_id=null where payroll_import_id=$1',[historique])
    expect((await pg.query('select employee_id from public.payroll_import_rows where payroll_import_id=$1',[historique])).rows[0].employee_id).toBeNull()
    await pg.query('delete from public.payroll_import_rows where payroll_import_id=$1',[historique]); await pg.query('delete from public.payroll_imports where id=$1',[historique])
  })
  it('interdit aux utilisateurs l’appel direct des fonctions de garde', async () => {
    await pg.exec('set role authenticated')
    try {
      await expect(pg.query('select encheck_variables_prive.verifier_ancien_import($1,$2,$3,$4)',[ids.a,ids.sa,'2026-10-01','2026-10-31'])).rejects.toThrow(/permission denied/)
      expect((await pg.query("select pg_has_role('authenticated','encheck_variables_guard','member') as autorise")).rows[0].autorise).toBe(false)
    } finally { await pg.exec('reset role') }
  })
  it('candidat temps : enregistrement atomique et rejeu idempotent, registre privé', async () => {
    const req='30000000-0000-4000-8000-000000000001', lignes=[ligneTemps()]
    await pg.exec('set role authenticated')
    try {
      expect((await appelTemps(req,lignes)).rows[0].resultat.rejeu).toBe(false)
      expect((await appelTemps(req,lignes)).rows[0].resultat.rejeu).toBe(true)
      await expect(appelTemps(req,[{ ...ligneTemps(), quantite: 2 }])).rejects.toThrow(/clé/)
      await expect(pg.query('select * from encheck_variables_prive.corrections_temps_candidat')).rejects.toThrow(/permission denied/)
    } finally { await pg.exec('reset role') }
    const result=await pg.query('select nature,action,base,quantite,motif,created_by from encheck_variables_prive.corrections_temps_candidat where lot_id=$1',[req])
    expect(result.rows).toMatchObject([{ nature:'absence',action:'remplacement',motif:'Correction vérifiée',created_by:ids.admin }])
  })
  it('candidat temps : bloque un ancien import même masqué dans les deux sens', async () => {
    const ancien='30000000-0000-4000-8000-000000000010', req='30000000-0000-4000-8000-000000000011'
    await pg.query('insert into public.payroll_imports(id,enterprise_id,period_start,period_end) values($1,$2,$3,$4)',[ancien,ids.b,'2026-10-01','2026-10-31'])
    await pg.exec('alter table public.payroll_import_rows disable trigger encheck_variables_garde_ligne')
    try { await pg.query('insert into public.payroll_import_rows(enterprise_id,employee_id,payroll_import_id,is_valid) values($1,$2,$3,true)',[ids.b,ids.sb,ancien]) }
    finally { await pg.exec('alter table public.payroll_import_rows enable trigger encheck_variables_garde_ligne') }
    await pg.exec('set role authenticated')
    try { await expect(pg.query('select public.encheck_corrections_temps_ajouter_candidat($1,$2,$3,$4,$5,$6)',[ids.b,'2026-10-01','2026-10-31',req,'Import',JSON.stringify([{...ligneTemps(),employee_id:ids.sb}])])).rejects.toThrow(/vérification préalable/) }
    finally { await pg.exec('reset role') }
    await pg.query('delete from public.payroll_import_rows where payroll_import_id=$1',[ancien]); await pg.query('delete from public.payroll_imports where id=$1',[ancien])
    await pg.query('insert into public.payroll_imports(id,enterprise_id,period_start,period_end) values($1,$2,$3,$4)',[ancien,ids.a,'2026-10-15','2026-11-15'])
    try { await expect(pg.query('insert into public.payroll_import_rows(enterprise_id,employee_id,payroll_import_id,is_valid) values($1,$2,$3,true)',[ids.a,ids.sa,ancien])).rejects.toThrow(/vérification préalable/) }
    finally { await pg.query('delete from public.payroll_imports where id=$1',[ancien]) }
  })
  it('candidat temps : refuse les corrections de même nature sur une période chevauchante', async () => {
    const req='30000000-0000-4000-8000-000000000004'
    await pg.exec('set role authenticated')
    try {
      await expect(pg.query('select public.encheck_corrections_temps_ajouter_candidat($1,$2,$3,$4,$5,$6)', [ids.a,'2026-10-15','2026-11-15',req,'Import contrôlé',JSON.stringify([ligneTemps()])])).rejects.toThrow(/vérification préalable/)
    } finally { await pg.exec('reset role') }
    expect((await pg.query('select count(*)::int n from encheck_variables_prive.corrections_lots_candidat where id=$1',[req])).rows[0].n).toBe(0)
  })
  it('candidat temps : lit complètement les corrections autorisées, jamais partiellement', async () => {
    const lire = employes => pg.query('select public.encheck_corrections_temps_lire_candidat($1,$2,$3,$4) as lignes',[ids.a,'2026-10-01','2026-10-31',employes])
    await pg.exec('set role authenticated')
    try {
      const result=(await lire([ids.sa])).rows[0].lignes
      expect(result).toHaveLength(1); expect(result[0]).toMatchObject({ employee_id:ids.sa, source:'Import contrôlé', nature:'absence' })
      await expect(lire([ids.sa,ids.sb])).rejects.toThrow(/inaccessible/)
      await expect(lire([ids.sa,ids.sa])).rejects.toThrow(/invalide/)
      await expect(pg.query('select public.encheck_corrections_temps_lire_candidat($1,$2,$3,$4)',[ids.a,'2026-10-15','2026-11-15',[ids.sa]])).rejects.toThrow(/vérification préalable/)
    } finally { await pg.exec('reset role') }
    await pg.exec("select set_config('test.custom','no_read',false); set role authenticated")
    try { await expect(lire([ids.sa])).rejects.toThrow(/inaccessible/) } finally { await pg.exec("reset role; select set_config('test.custom','non',false)") }
  })
  it('candidat temps : bloque une photo périmée ou différente avant établissement et remise', async () => {
    const req='30000000-0000-4000-8000-000000000001'
    const c=(await pg.query('select * from encheck_variables_prive.corrections_temps_candidat where lot_id=$1',[req])).rows[0]
    const revision=(await pg.query('select revision from public.encheck_paie_elements_revisions where enterprise_id=$1 and employee_id=$2',[ids.a,ids.sa])).rows[0].revision
    const correction={ type:'absence', action:'remplacement', avant:2, fourni:1, motif:'Correction vérifiée', provenance:{id:c.id,lotId:req,auteur:ids.admin,source:'Import contrôlé'} }
    const details={ elements_paie_revision:revision, sources:{encheck:{correctionsTemps:[correction]}} }
    const etab=d=>pg.query('insert into public.encheck_paie_bulletins_etablis values($1,$2,$3,$4,$5)',[ids.a,ids.sa,'2026-10-01','2026-10-31',JSON.stringify({details:d})])
    const remise=d=>pg.query('insert into public.employee_payslips(enterprise_id,employee_id,period_start,period_end,details,original_payslip_id,is_rectification) values($1,$2,$3,$4,$5,null,false)',[ids.a,ids.sa,'2026-10-01','2026-10-31',JSON.stringify(d)])
    await expect(etab({ ...details, elements_paie_revision:revision-1 })).rejects.toThrow(/recalculez/)
    await expect(remise({ ...details, sources:{encheck:{correctionsTemps:[{...correction, fourni:999}]}} })).rejects.toThrow(/recalculez/)
    await expect(remise({ ...details, sources:{encheck:{correctionsTemps:[]}} })).rejects.toThrow(/recalculez/)
    await etab(details)
    // Un remboursement à l'établissement incrémente la révision : seule la
    // photo établie exactement identique peut être remise après cet événement.
    await pg.query('update public.encheck_paie_elements_revisions set revision=revision+1 where enterprise_id=$1 and employee_id=$2',[ids.a,ids.sa])
    await expect(remise({ ...details, nouveau_champ:'altéré' })).rejects.toThrow(/recalculez/)
    await remise(details)
    const original=(await pg.query('select id from public.employee_payslips where employee_id=$1 and is_rectification is false',[ids.sa])).rows[0].id
    const rectifier=d=>pg.query('insert into public.employee_payslips(enterprise_id,employee_id,period_start,period_end,details,original_payslip_id,is_rectification) values($1,$2,$3,$4,$5,$6,true)',[ids.a,ids.sa,'2026-10-01','2026-10-31',JSON.stringify(d),original])
    await expect(rectifier({ ...details, sources:{encheck:{correctionsTemps:[]}} })).rejects.toThrow(/historique/)
    await rectifier(details)
  })
  it('candidat temps : refuse le lot entier si une période est protégée', async () => {
    const req='30000000-0000-4000-8000-000000000002'
    await pg.query('insert into public.test_periodes_protegees values($1,$2,$3,$4)',[ids.a,ids.sa,'2026-10-01','2026-10-31'])
    await pg.exec('set role authenticated')
    try { await expect(appelTemps(req,[{ ...ligneTemps(), nature:'heures_supplementaires', lundi:'2026-10-05', palier:'palier1', base:0, quantite:60 }])).rejects.toThrow(/protection couvre/) }
    finally { await pg.exec('reset role'); await pg.exec('truncate public.test_periodes_protegees') }
    expect((await pg.query('select count(*)::int n from encheck_variables_prive.corrections_lots_candidat where id=$1',[req])).rows[0].n).toBe(0)
  })
  it('candidat temps : annule la première ligne si la seconde est protégée', async () => {
    const emp='10000000-0000-4000-8000-000000000009', req='30000000-0000-4000-8000-000000000005'
    await pg.query('insert into public.employees values($1,$2,true)',[emp,ids.a])
    await pg.query('insert into public.test_periodes_protegees values($1,$2,$3,$4)',[ids.a,emp,'2026-10-01','2026-10-31'])
    const avant=(await pg.query('select revision from public.encheck_paie_elements_revisions where enterprise_id=$1 and employee_id=$2',[ids.a,ids.sa])).rows[0]?.revision
    const lignes=[{ ...ligneTemps(), nature:'heures_supplementaires', lundi:'2026-10-05', palier:'palier1', base:0, quantite:60 }, ligneTemps(emp)]
    await pg.exec('set role authenticated')
    try { await expect(appelTemps(req,lignes)).rejects.toThrow(/protection couvre/) }
    finally { await pg.exec('reset role'); await pg.exec('truncate public.test_periodes_protegees') }
    expect((await pg.query('select count(*)::int n from encheck_variables_prive.corrections_temps_candidat where lot_id=$1',[req])).rows[0].n).toBe(0)
    expect((await pg.query('select revision from public.encheck_paie_elements_revisions where enterprise_id=$1 and employee_id=$2',[ids.a,ids.sa])).rows[0]?.revision).toBe(avant)
  })
  it('candidat temps : refuse MFA, droits custom et semaine à cheval', async () => {
    const req='30000000-0000-4000-8000-000000000003'
    await pg.exec("select set_config('test.mfa','non',false); set role authenticated")
    try { await expect(appelTemps(req,[ligneTemps()])).rejects.toThrow(/non autorisé/) } finally { await pg.exec("reset role; select set_config('test.mfa','ok',false)") }
    await pg.exec("select set_config('test.custom','no_create',false); set role authenticated")
    try { await expect(appelTemps(req,[ligneTemps()])).rejects.toThrow(/non autorisé/) } finally { await pg.exec("reset role; select set_config('test.custom','non',false)") }
    await pg.exec('set role authenticated')
    try { await expect(appelTemps(req,[{ ...ligneTemps(), nature:'heures_supplementaires', lundi:'2026-10-26', palier:'palier1', base:0, quantite:60 }])).rejects.toThrow(/semaine/) }
    finally { await pg.exec('reset role') }
  })
  it('candidat temps : valide strictement type, signe, unité et contenu avant toute écriture', async () => {
    const req='30000000-0000-4000-8000-000000000006'
    const invalides=[
      { ...ligneTemps(), action:'remplacement', quantite:-1 },
      { ...ligneTemps(), action:'ajustement', base:2, quantite:-3 },
      { ...ligneTemps(), base:0.001 },
      { ...ligneTemps(), motif:'' },
      { ...ligneTemps(), cle_non_prevue:'x' },
      { ...ligneTemps(), nature:'heures_supplementaires', lundi:'2026-10-05', palier:'palier1', base:0, quantite:1.5 },
      { ...ligneTemps(), nature:'heures_supplementaires', lundi:'2026-10-06', palier:'palier1', base:0, quantite:60 },
    ]
    await pg.exec('set role authenticated')
    try { for (const ligne of invalides) await expect(appelTemps(req,[ligne])).rejects.toThrow() }
    finally { await pg.exec('reset role') }
    expect((await pg.query('select count(*)::int n from encheck_variables_prive.corrections_lots_candidat where id=$1',[req])).rows[0].n).toBe(0)
  })
  it('refuse les écritures lorsque la MFA ou le canal est bloqué', async () => {
    await pg.exec("select set_config('test.mfa','non',false); set role authenticated")
    try { await expect(call(ids.a,ids.sa,'20000000-0000-4000-8000-000000000004','Autre')).rejects.toThrow(/non autorisé/) } finally { await pg.exec("reset role; select set_config('test.mfa','ok',false)") }
  })
  it('refuse les écritures lorsque le canal administrateur est bloqué', async () => {
    await pg.exec("select set_config('test.canal','non',false); set role authenticated")
    try { await expect(call(ids.a,ids.sa,'20000000-0000-4000-8000-000000000009','Autre')).rejects.toThrow(/non autorisé/) }
    finally { await pg.exec("reset role; select set_config('test.canal','ok',false)") }
  })

})
