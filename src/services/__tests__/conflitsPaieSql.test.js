import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

// Simulation des identités : ne remplace pas une recette Auth/MFA réelle.
it('trace une conservation idempotente sans retirer les protections', async () => {
  const db = new PGlite()
  const ent = '10000000-0000-4000-8000-000000000001'
  const emp = '20000000-0000-4000-8000-000000000002'
  const adm = '30000000-0000-4000-8000-000000000003'
  const slip = '40000000-0000-4000-8000-000000000004'
  const request = '50000000-0000-4000-8000-000000000005'
  try {
    await db.exec(`create role anon; create role authenticated; create role encheck_paie_rpc_executor nologin; grant authenticated to encheck_paie_rpc_executor;
      create table admins(id uuid primary key, role text, is_active boolean);
      create table employees(id uuid primary key, enterprise_id uuid, is_active boolean);
      create table employee_payslips(id uuid primary key default gen_random_uuid(), enterprise_id uuid, employee_id uuid, slip_number text, period_start date, period_end date, status text, sent_at timestamptz, gross_salary numeric, net_salary numeric, employee_contributions numeric, worked_hours numeric, currency text, is_rectification boolean, original_payslip_id uuid, version integer, is_deleted boolean, est_vivant boolean default true, note_interne text,
        total_earnings numeric,total_deductions numeric,worked_days numeric,overtime_hours numeric,overtime_amount numeric,
        absence_days numeric,taxable_income numeric,income_tax numeric,employer_contributions numeric,bonuses_total numeric,
        deductions_total numeric,details jsonb,sent_by uuid,rectification_reason text,deleted_at timestamptz,deleted_by uuid,prise_en_charge_employeur numeric not null default 0);
      create unique index employee_payslips_periode_unique on employee_payslips(enterprise_id,employee_id,period_start,period_end,est_vivant);
      create table notifications_test(payslip_id uuid);
      create function trg_push_on_payslip() returns trigger language plpgsql as $$ begin insert into notifications_test values(new.id); return new; end $$;
      create trigger push_on_payslip after insert on employee_payslips for each row execute function trg_push_on_payslip();
      create table employee_payslips_archive(id uuid primary key, payslip_id uuid, ligne jsonb, motif text, archivee_le timestamptz);
      create table encheck_planning_case_verrous(enterprise_id uuid,employee_id uuid,jour date);
      create table encheck_planning_paie_periode_verrous(enterprise_id uuid,employee_id uuid,period_start date,period_end date);
      create table encheck_planning_bulletin_periodes(id bigint primary key, enterprise_id uuid, employee_id uuid, period_start date, period_end date, source_type text, source_id text);
      create table encheck_paie_bulletins_etablis(id uuid primary key default gen_random_uuid(),enterprise_id uuid,employee_id uuid,period_start date,period_end date,photographie jsonb,etabli_par uuid,etabli_le timestamptz default now());
      create table encheck_paie_bulletins_remis(etablissement_id uuid primary key,payslip_id uuid,remis_par uuid,remis_le timestamptz);
      create function encheck_planning_periode_bulletin_proteger(uuid,uuid,date,date,text,text) returns void language sql as $$
        insert into encheck_planning_bulletin_periodes select coalesce(max(id),0)+1,$1,$2,$3,$4,$5,$6 from encheck_planning_bulletin_periodes $$;
      create function current_admin_id() returns uuid language sql as $$ select nullif(current_setting('test.admin',true),'')::uuid $$;
      create function encheck_admin_channel_allowed() returns boolean language sql as $$ select true $$;
      create function encheck_mfa_access_allowed() returns boolean language sql as $$ select current_setting('test.mfa',true)='on' $$;
      create function encheck_custom_role_id() returns uuid language sql as $$ select null::uuid $$;
      create function admin_has_access_to_enterprise(uuid) returns boolean language sql as $$ select $1::text=current_setting('test.enterprise',true) $$;
      create function encheck_paie_evenement_immuable() returns trigger language plpgsql as $$ begin raise exception 'immuable'; end $$;
      insert into admins values ('${adm}','admin',true);
      insert into employees values ('${emp}','${ent}',true);
      insert into employee_payslips (id,enterprise_id,employee_id,slip_number,period_start,period_end,status,sent_at,gross_salary,net_salary,employee_contributions,worked_hours,currency,is_rectification,original_payslip_id,version,is_deleted,est_vivant,note_interne) values ('${slip}','${ent}','${emp}','FP-1','2026-11-01','2026-11-30','sent','2026-12-01',100,80,20,160,'XOF',false,null,1,false,true,null);
      insert into encheck_planning_bulletin_periodes values (1,'${ent}','${emp}','2026-11-01','2026-11-30','bulletin','${slip}');
      select set_config('test.admin','${adm}',false),set_config('test.enterprise','${ent}',false),set_config('test.mfa','on',false);`)
    await db.exec(readFileSync('supabase/migrations/20261223090000_paie_conflits_decisions.sql', 'utf8'))
    await db.exec(readFileSync('supabase/migrations/20261223091000_paie_rectification_conflit.sql', 'utf8'))
    const protectionsSql = readFileSync('supabase/migrations/20261219221725_planning_paie_verrous_confirmation.sql', 'utf8')
    const v2 = protectionsSql.match(/create function public\.encheck_paie_bulletin_etablir_v2\([\s\S]*?\nend \$\$;/)[0]
    await db.exec(readFileSync('supabase/migrations/20261223092000_paie_etablir_historique_verifie.sql', 'utf8'))
    // L'index peut avoir été activé avant le reste du lot : la migration doit
    // accepter cette configuration sans imposer la restauration de l'ancien.
    await db.exec(`drop index employee_payslips_periode_unique;
      create unique index employee_payslips_periode_vivante_unique on employee_payslips(enterprise_id,employee_id,period_start,period_end) where est_vivant is true;
      create unique index employee_payslips_rectification_original_unique on employee_payslips(original_payslip_id) where is_rectification is true and original_payslip_id is not null`)
    await db.exec(readFileSync('supabase/migrations/20261223093000_paie_finaliser_rectification.sql', 'utf8'))
    // Rejouer ensuite la transition depuis l'ancien index, pour tester aussi
    // le message de blocage et l'ancienne compatibilité avant la bascule.
    await db.exec(`drop index employee_payslips_periode_vivante_unique; drop index employee_payslips_rectification_original_unique;
      create unique index employee_payslips_periode_unique on employee_payslips(enterprise_id,employee_id,period_start,period_end,est_vivant)`)

    await db.exec(readFileSync('supabase/migrations/20261223094000_paie_remettre_rectification.sql', 'utf8'))
    // Prototype invoker : politiques et droits réels restent à valider séparément.
    await db.exec(`create function public.encheck_paie_verrou_historique_prive(uuid) returns void language sql as $$ select $$`)
    await db.exec(`grant select,insert,update on employee_payslips to encheck_paie_rpc_executor; grant execute on function encheck_paie_verrou_historique_prive(uuid) to encheck_paie_rpc_executor`);
    await db.exec(v2)
    const lire = () => db.query('select encheck_paie_conflits_lire_v1($1,$2,$3,$4) as v', [ent, emp, '2026-11-01', '2026-11-30'])
    const inventaire = (await lire()).rows[0].v
    expect(inventaire.protections[0].bulletin.slip_number).toBe('FP-1')
    const b = inventaire.protections[0].bulletin
    const args = [ent, emp, '2026-11-01', '2026-11-30', 1, JSON.stringify(b), 'Bulletin remis vérifié', request, true]
    const sql = 'select encheck_paie_conflit_conserver_v1($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9) as v'
    const premier = (await db.query(sql, args)).rows[0].v
    expect((await db.query(sql, args)).rows[0].v.id).toBe(premier.id)
    expect((await db.query('select count(*)::int as n from encheck_planning_bulletin_periodes')).rows[0].n).toBe(1)
    await expect(db.exec('delete from encheck_paie_conflits_decisions')).rejects.toThrow('immuable')
    await db.exec(`update admins set role='super_admin' where id='${adm}'`)
    expect((await lire()).rows[0].v.protections).toHaveLength(1)
    await db.exec(`update admins set role='manager' where id='${adm}'`)
    await expect(lire()).rejects.toThrow('Accès refusé')
    await db.exec(`update admins set role='admin' where id='${adm}'`)
    await db.exec("select set_config('test.enterprise','99999999-9999-4999-8999-999999999999',false)")
    await expect(lire()).rejects.toThrow('Accès refusé')
    await db.exec(`select set_config('test.enterprise','${ent}',false)`)
    await db.exec(`update encheck_planning_bulletin_periodes set period_start='2026-10-31' where id=1`)
    const wrongPeriodArgs = [...args]; wrongPeriodArgs[7] = '70000000-0000-4000-8000-000000000007'
    await expect(db.query(sql, wrongPeriodArgs)).rejects.toThrow('Bulletin modifié')
    await db.exec(`update encheck_planning_bulletin_periodes set period_start='2026-11-01' where id=1`)
    // Même une modification d'un champ non affiché doit invalider la décision observée.
    await db.exec(`update employee_payslips set note_interne='modifiée' where id='${slip}'`)
    const staleRevisionArgs = [...args]; staleRevisionArgs[7] = '80000000-0000-4000-8000-000000000008'
    await expect(db.query(sql, staleRevisionArgs)).rejects.toThrow('Bulletin modifié')
    await db.exec(`update employee_payslips set gross_salary=101 where id='${slip}'`)
    const staleArgs = [...args]; staleArgs[7] = '60000000-0000-4000-8000-000000000006'
    await expect(db.query(sql, staleArgs)).rejects.toThrow('Bulletin modifié')
    const archive = '90000000-0000-4000-8000-000000000009'
    await db.query(`insert into employee_payslips_archive values ($1,$2,$3::jsonb,'correction',now())`, [archive, slip, JSON.stringify({ enterprise_id: ent, employee_id: emp, period_start: '2026-11-01', period_end: '2026-11-30', gross_salary: 100, currency: 'XOF' })])
    await db.query(`insert into encheck_planning_bulletin_periodes values (2,$1,$2,'2026-11-01','2026-11-30','archive',$3)`, [ent, emp, archive])
    const protections = (await lire()).rows[0].v.protections
    expect(protections[1].archive.payslip_id).toBe(slip)
    const ecArgs = [ent, emp, '2026-11-01', '2026-11-30', JSON.stringify(protections[1]), 'Archive vérifiée', 'a0000000-0000-4000-8000-00000000000a', true]
    const ecSql = 'select encheck_paie_conflit_ecarter_v1($1,$2,$3,$4,$5::jsonb,$6,$7,$8) as v'
    const ec = (await db.query(ecSql, ecArgs)).rows[0].v
    expect(ec.decision).toBe('ecarter')
    const reuse = [...ecArgs]; reuse[5] = 'Autre motif'
    await expect(db.query(ecSql, reuse)).rejects.toThrow('déjà utilisé')
    const noConfirm = [...ecArgs]; noConfirm[7] = false
    await expect(db.query(ecSql, noConfirm)).rejects.toThrow('Confirmation')
    expect((await db.query(ecSql, ecArgs)).rows[0].v.id).toBe(ec.id)
    expect((await db.query('select count(*)::int as n from encheck_planning_bulletin_periodes')).rows[0].n).toBe(2)
    const vivantArgs = [...ecArgs]; vivantArgs[4] = JSON.stringify(protections[0]); vivantArgs[6] = 'b0000000-0000-4000-8000-00000000000b'
    await expect(db.query(ecSql, vivantArgs)).rejects.toThrow('non éligible')
    await db.query('update employee_payslips_archive set motif=$1 where id=$2', ['changé', archive])
    const obsoleteArgs = [...ecArgs]; obsoleteArgs[6] = 'c0000000-0000-4000-8000-00000000000c'
    await expect(db.query(ecSql, obsoleteArgs)).rejects.toThrow('modifié')
    const courant = (await lire()).rows[0].v.protections[0].bulletin
    const photo = { enterprise_id: ent, employee_id: emp, period_start: '2026-11-01', period_end: '2026-11-30', gross_salary: 120, net_salary: 90, currency: 'XOF', details: {}, status: 'sent', sent_at: '2026-12-01T00:00:00Z', sent_by: adm }
    const rectArgs = [ent, emp, '2026-11-01', '2026-11-30', 1, JSON.stringify(courant), JSON.stringify(photo), 'Correction justifiée', 'd0000000-0000-4000-8000-00000000000d', true]
    const rectSql = 'select encheck_paie_conflit_rectifier_v1($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10) as v'
    const fiscal = [...rectArgs]; fiscal[6] = JSON.stringify({ ...photo, details: { impot_a_verifier: true } })
    await expect(db.query(rectSql, fiscal)).rejects.toThrow('fiscales')
    await db.query('insert into encheck_planning_case_verrous values ($1,$2,$3)', [ent, emp, '2026-11-10'])
    await expect(db.query(rectSql, rectArgs)).rejects.toThrow('Verrou Planning')
    await db.exec('delete from encheck_planning_case_verrous')
    // La place historique false est déjà occupée ; aucune ligne ne doit bouger.
    const ancienne = '91000000-0000-4000-8000-000000000009'
    await db.query(`insert into employee_payslips(id,enterprise_id,employee_id,period_start,period_end,status,is_deleted,est_vivant,note_interne) values ($1,$2,$3,'2026-11-01','2026-11-30','sent',false,false,'à conserver')`, [ancienne,ent,emp])
    const notificationsAvant = (await db.query('select count(*)::int n from notifications_test')).rows[0].n
    const rect = (await db.query(rectSql, rectArgs)).rows[0].v
    expect(rect).toMatchObject({ original_id: slip, enregistre: true, statut: 'brouillon' })
    expect((await db.query(rectSql, rectArgs)).rows[0].v.id).toBe(rect.id)
    const created = (await db.query('select original_id,period_start,period_end,photographie,motif from encheck_paie_rectifications_demandes where rectification_id=$1', [rect.id])).rows[0]
    expect(created).toMatchObject({ original_id: slip, motif: 'Correction justifiée' })
    expect(created.photographie).toEqual(expect.objectContaining({ gross_salary: 120, net_salary: 90 }))
    expect(created.photographie).not.toHaveProperty('status')
    expect(created.photographie).not.toHaveProperty('sent_at')
    expect(created.photographie).not.toHaveProperty('sent_by')
    expect((await lire()).rows[0].v.rectifications[0]).toMatchObject({ id: rect.id, original_id: slip, statut: 'brouillon' })
    expect((await db.query('select count(*)::int n from notifications_test')).rows[0].n).toBe(notificationsAvant)
    expect((await db.query('select est_vivant,note_interne from employee_payslips where id=$1', [ancienne])).rows[0]).toEqual({ est_vivant: false, note_interne: 'à conserver' })
    expect((await db.query("select has_table_privilege('authenticated','public.encheck_paie_rectifications_demandes','SELECT') as ok")).rows[0].ok).toBe(false)
    await expect(db.query('delete from encheck_paie_rectifications_demandes')).rejects.toThrow('immuable')
    expect((await db.query('select status,est_vivant from employee_payslips where id=$1', [slip])).rows[0]).toEqual({ status: 'sent', est_vivant: true })
    const duplicate = [...rectArgs]; duplicate[8] = 'e0000000-0000-4000-8000-00000000000e'
    await expect(db.query(rectSql, duplicate)).rejects.toThrow('rectification existe déjà')
    const finalSql = 'select encheck_paie_rectification_finaliser_v1($1,$2,$3) as v'
    await expect(db.query(finalSql,[ent,rect.id,false])).rejects.toThrow('Confirmation explicite')
    await expect(db.query(finalSql,[ent,rect.id,true])).rejects.toThrow('autre conflit')
    const archiveActuelle = (await lire()).rows[0].v.protections.find(p => p.source_id === archive)
    await db.query(ecSql,[ent,emp,'2026-11-01','2026-11-30',JSON.stringify(archiveActuelle),'Archive relue','f1000000-0000-4000-8000-000000000001',true])
    await db.exec('begin')
    await db.query('update employee_payslips set note_interne=$1 where id=$2',['modifié après brouillon',slip])
    await expect(db.query(finalSql,[ent,rect.id,true])).rejects.toThrow('original modifié')
    await db.exec('rollback')
    await db.query('insert into encheck_planning_case_verrous values ($1,$2,$3)', [ent,emp,'2026-11-10'])
    await expect(db.query(finalSql,[ent,rect.id,true])).rejects.toThrow('Verrou Planning')
    await db.exec('delete from encheck_planning_case_verrous')
    // La compatibilité des anciens upserts prime : ne jamais écarter l'histoire
    // pour libérer la place. Le brouillon reste intact si elle est occupée.
    await expect(db.query(finalSql,[ent,rect.id,true])).rejects.toThrow('Place historique inactive occupée')
    expect((await db.query('select est_vivant,note_interne from employee_payslips where id=$1',[ancienne])).rows[0]).toEqual({est_vivant:false,note_interne:'à conserver'})
    expect((await db.query('select count(*)::int n from encheck_paie_rectifications_finalisees')).rows[0].n).toBe(0)
    // L'ancien client fonctionne tant que l'index historique est conservé.
    await db.exec('begin')
    await db.query(`insert into employee_payslips(enterprise_id,employee_id,period_start,period_end,est_vivant) values($1,$2,'2026-11-01','2026-11-30',true) on conflict (enterprise_id,employee_id,period_start,period_end,est_vivant) do update set est_vivant=excluded.est_vivant`,[ent,emp])
    await db.exec('rollback')
    // Migration atomique : anciens INSERT directs bloqués, RPCs préservées.
    // Une bascule préalable de l'index est prise en charge sans le recréer.
    await db.exec("select set_config('encheck.paie_anciens_clients_verifies','oui',false)")
    await db.exec(readFileSync('supabase/preparations/paie-index-rectification/bascule.sql','utf8'))
    await db.exec('grant insert on employee_payslips to authenticated')
    await db.exec(readFileSync('supabase/migrations/20261223095000_paie_index_rectification_rpc.sql','utf8'))
    expect((await db.query("select has_table_privilege('authenticated','employee_payslips','INSERT') as ok")).rows[0].ok).toBe(false)
    expect((await db.query("select has_table_privilege('encheck_paie_rpc_executor','employee_payslips','INSERT') as ok")).rows[0].ok).toBe(true)
    // Simulation RLS avec rôles Auth réels : la fonction reste soumise aux
    // politiques du rôle dédié ; cette simulation ne prouve pas le MFA réel.
    await db.exec(`begin;
      grant select,update on employee_payslips to authenticated;
      alter table employee_payslips enable row level security;
      create policy essai_lecture on employee_payslips for select to authenticated
        using (enterprise_id::text=current_setting('test.enterprise',true) and current_setting('test.mfa',true)='on');
      create policy essai_insertion on employee_payslips for insert to authenticated
        with check (enterprise_id::text=current_setting('test.enterprise',true) and current_setting('test.mfa',true)='on');
      create policy essai_modification on employee_payslips for update to authenticated
        using (enterprise_id::text=current_setting('test.enterprise',true) and current_setting('test.mfa',true)='on');
      set role authenticated; savepoint direct;`)
    await expect(db.query(`insert into employee_payslips(enterprise_id,employee_id,period_start,period_end) values($1,$2,'2026-09-01','2026-09-30')`,[ent,emp])).rejects.toThrow('permission denied')
    await db.exec("rollback to savepoint direct; select set_config('test.enterprise','99999999-9999-4999-8999-999999999999',true); savepoint interdit;")
    await expect(db.query('select encheck_paie_rectification_historique_v1($1,$2::jsonb,$3)',[slip,JSON.stringify({status:'draft'}),'Motif'])).rejects.toThrow('introuvable ou inaccessible')
    await db.exec(`rollback to savepoint interdit; select set_config('test.enterprise','${ent}',true); select set_config('test.mfa','off',true); savepoint sans_mfa;`)
    await expect(db.query('select encheck_paie_rectification_historique_v1($1,$2::jsonb,$3)',[slip,JSON.stringify({status:'draft'}),'Motif'])).rejects.toThrow('introuvable ou inaccessible')
    await db.exec("rollback to savepoint sans_mfa; select set_config('test.mfa','on',true)")
    const sousRls = (await db.query('select encheck_paie_rectification_historique_v1($1,$2::jsonb,$3) as id',[slip,JSON.stringify({status:'draft',gross_salary:125,net_salary:100,currency:'XOF',details:{}}),'Motif valable'])).rows[0].id
    expect((await db.query('select original_payslip_id,status from employee_payslips where id=$1',[sousRls])).rows[0]).toEqual({original_payslip_id:slip,status:'draft'})
    await db.exec('rollback')
    // Le prototype historique ne doit pas accepter une remise ou des colonnes de workflow forgées.
    await expect(db.query('select encheck_paie_rectification_historique_v1($1,$2::jsonb,$3)',[slip,JSON.stringify({status:'sent'}),'Motif'])).rejects.toThrow('non remise')
    await expect(db.query('select encheck_paie_rectification_historique_v1($1,$2::jsonb,$3)',[slip,JSON.stringify({employee_id:emp}),'Motif'])).rejects.toThrow('non autorisé')
    await expect(db.query(`insert into employee_payslips(enterprise_id,employee_id,period_start,period_end,est_vivant) values($1,$2,'2026-11-01','2026-11-30',true) on conflict (enterprise_id,employee_id,period_start,period_end,est_vivant) do nothing`,[ent,emp])).rejects.toThrow('no unique or exclusion constraint')
    // Sur un autre original fictif : la RPC écrit à côté sans toucher la source.
    await db.exec('begin')
    const originalTemp = 'f3000000-0000-4000-8000-000000000003'
    await db.query(`insert into employee_payslips(id,enterprise_id,employee_id,period_start,period_end,status,is_deleted,est_vivant,is_rectification) values($1,$2,$3,'2026-10-01','2026-10-31','sent',false,true,false)`,[originalTemp,ent,emp])
    const nouvelle = (await db.query('select encheck_paie_rectification_historique_v1($1,$2::jsonb,$3) as id',[originalTemp,JSON.stringify({gross_salary:125,net_salary:100,currency:'XOF',status:'draft',details:{}}),'Rectification vérifiée'])).rows[0].id
    expect((await db.query('select status,est_vivant,original_payslip_id from employee_payslips where id=$1',[nouvelle])).rows[0]).toEqual({status:'draft',est_vivant:false,original_payslip_id:originalTemp})
    expect((await db.query('select status,est_vivant from employee_payslips where id=$1',[originalTemp])).rows[0]).toEqual({status:'sent',est_vivant:true})
    await db.exec('rollback')
    const finalise = (await db.query(finalSql,[ent,rect.id,true])).rows[0].v
    expect(finalise).toMatchObject({ etabli: true, deja_etabli: false, original_id: slip })
    expect((await db.query(finalSql,[ent,rect.id,true])).rows[0].v).toMatchObject({ etabli: true, deja_etabli: true, id: finalise.id })
    const fiche = (await db.query('select status,est_vivant,is_rectification,original_payslip_id,sent_at from employee_payslips where id=$1',[finalise.id])).rows[0]
    expect(fiche).toMatchObject({status:'established',est_vivant:false,is_rectification:true,original_payslip_id:slip,sent_at:null})
    expect((await db.query('select count(*)::int n from notifications_test')).rows[0].n).toBe(notificationsAvant)
    expect((await db.query('select status,est_vivant from employee_payslips where id=$1',[slip])).rows[0]).toEqual({status:'sent',est_vivant:true})
    expect((await db.query('select est_vivant,note_interne from employee_payslips where id=$1',[ancienne])).rows[0]).toEqual({est_vivant:false,note_interne:'à conserver'})
    expect((await lire()).rows[0].v.rectifications[0]).toMatchObject({id:rect.id,statut:'etabli',payslip_id:finalise.id})
    await expect(db.query('delete from encheck_paie_rectifications_finalisees')).rejects.toThrow('immuable')
    await db.exec(`alter table employee_payslips enable row level security; grant select on employee_payslips to authenticated;
      create policy test_lecture_existante on employee_payslips for select to authenticated using (true);
      set role authenticated; select set_config('test.admin','',false);`)
    expect((await db.query('select count(*)::int n from employee_payslips where id=$1',[finalise.id])).rows[0].n).toBe(0)
    await db.query("select set_config('test.admin',$1,false)",[adm])
    expect((await db.query('select count(*)::int n from employee_payslips where id=$1',[finalise.id])).rows[0].n).toBe(1)
    await db.exec('reset role')
    const remiseSql = 'select encheck_paie_rectification_remettre_v1($1,$2,$3) as v'
    await expect(db.query(remiseSql,[ent,rect.id,false])).rejects.toThrow('Confirmation explicite')
    await db.exec('begin')
    await db.query('update employee_payslips set net_salary=1 where id=$1',[finalise.id])
    await expect(db.query(remiseSql,[ent,rect.id,true])).rejects.toThrow('rectificatif modifié')
    await db.exec('rollback')
    await db.exec('begin')
    await db.query('update employee_payslips set note_interne=$1 where id=$2',['original modifié',slip])
    await expect(db.query(remiseSql,[ent,rect.id,true])).rejects.toThrow('original modifié')
    await db.exec('rollback')
    await db.exec("select set_config('test.mfa','off',false)")
    await expect(db.query(remiseSql,[ent,rect.id,true])).rejects.toThrow('Accès refusé')
    await db.exec("select set_config('test.mfa','on',false)")
    await db.query('insert into encheck_planning_case_verrous values ($1,$2,$3)', [ent,emp,'2026-11-10'])
    await expect(db.query(remiseSql,[ent,rect.id,true])).rejects.toThrow('Verrou Planning')
    await db.exec('delete from encheck_planning_case_verrous')
    const remise = (await db.query(remiseSql,[ent,rect.id,true])).rows[0].v
    expect(remise).toMatchObject({remis:true,deja_remis:false,payslip_id:finalise.id,original_id:slip})
    expect((await db.query(remiseSql,[ent,rect.id,true])).rows[0].v).toMatchObject({remis:true,deja_remis:true,payslip_id:finalise.id})
    expect((await db.query('select status,sent_at from employee_payslips where id=$1',[finalise.id])).rows[0]).toMatchObject({status:'sent',sent_at:expect.anything()})
    expect((await db.query('select count(*)::int n from notifications_test where payslip_id=$1',[finalise.id])).rows[0].n).toBe(1)
    expect((await lire()).rows[0].v.rectifications[0]).toMatchObject({id:rect.id,statut:'remis'})
    await expect(db.query('delete from encheck_paie_rectifications_remises')).rejects.toThrow('immuable')

    await expect(db.query(`insert into employee_payslips(id,enterprise_id,employee_id,period_start,period_end,est_vivant) values(gen_random_uuid(),$1,$2,'2026-11-01','2026-11-30',true)`,[ent,emp])).rejects.toThrow('duplicate key')
    await expect(db.query(`insert into employee_payslips(id,enterprise_id,employee_id,period_start,period_end,est_vivant,is_rectification,original_payslip_id) values(gen_random_uuid(),$1,$2,'2026-11-01','2026-11-30',false,true,$3)`,[ent,emp,slip])).rejects.toThrow('duplicate key')
    // Autre salarié : établissement uniquement après chaque décision, sans toucher au registre.
    const emp2 = 'f0000000-0000-4000-8000-00000000000f'
    const ar2 = 'a1000000-0000-4000-8000-000000000001'
    const ar3 = 'a2000000-0000-4000-8000-000000000002'
    await db.query('insert into employees values ($1,$2,true)', [emp2, ent])
    const archiveLine = JSON.stringify({ enterprise_id: ent, employee_id: emp2, period_start: '2026-11-01', period_end: '2026-11-30' })
    for (const [id, n] of [[ar2, 3], [ar3, 4]]) {
      await db.query('insert into employee_payslips_archive values ($1,$2,$3::jsonb,$4,now())', [id, slip, archiveLine, 'ancienne version'])
      await db.query("insert into encheck_planning_bulletin_periodes values ($1,$2,$3,'2026-11-01','2026-11-30','archive',$4)", [n, ent, emp2, id])
    }
    const p2 = { ...photo, employee_id: emp2 }
    const v2Args = [ent, emp2, '2026-11-01', '2026-11-30', JSON.stringify(p2), true]
    const v2Sql = 'select encheck_paie_bulletin_etablir_v2($1,$2,$3,$4,$5::jsonb,$6) as v'
    const read2 = () => db.query('select encheck_paie_conflits_lire_v1($1,$2,$3,$4) as v', v2Args.slice(0,4))
    await expect(db.query(v2Sql, v2Args)).rejects.toThrow('Période déjà couverte')
    let list2 = (await read2()).rows[0].v.protections
    const dismiss = (item, requestId) => db.query(ecSql, [ent,emp2,'2026-11-01','2026-11-30',JSON.stringify(item),'Vérifiée',requestId,true])
    await dismiss(list2[0], 'b1000000-0000-4000-8000-000000000001')
    await expect(db.query(v2Sql, v2Args)).rejects.toThrow('Période déjà couverte')
    await dismiss(list2[1], 'b2000000-0000-4000-8000-000000000002')
    // Un brouillon encore en cours bloque même lorsque les archives sont écartées.
    await db.exec('begin')
    await db.query(`insert into encheck_paie_rectifications_demandes(request_id,enterprise_id,employee_id,period_start,period_end,original_id,protection_id,bulletin_observe,photographie,motif,auteur_id) values ($1,$2,$3,'2026-11-01','2026-11-30',$4,1,'{}','{}','test',$5)`, ['c2000000-0000-4000-8000-000000000002',ent,emp2,ancienne,adm])
    await expect(db.query(v2Sql, v2Args)).rejects.toThrow('Période déjà couverte')
    await db.exec('rollback')
    // Même sans registre cohérent, un bulletin vivant empêche un doublon.
    const occupant = 'c1000000-0000-4000-8000-000000000001'
    await db.query(`insert into employee_payslips(id,enterprise_id,employee_id,period_start,period_end,is_deleted,est_vivant) values ($1,$2,$3,'2026-11-05','2026-11-20',false,true)`, [occupant,ent,emp2])
    await expect(db.query(v2Sql, v2Args)).rejects.toThrow('Période déjà couverte')
    await db.query('delete from employee_payslips where id=$1', [occupant])
    const noConfirmV2 = [...v2Args]; noConfirmV2[5] = false
    await expect(db.query(v2Sql, noConfirmV2)).rejects.toThrow('confirmation explicite')
    const fiscalV2 = [...v2Args]; fiscalV2[4] = JSON.stringify({ ...p2, details: { impot_a_verifier: true } })
    await expect(db.query(v2Sql, fiscalV2)).rejects.toThrow('fiscales')
    await db.query('insert into encheck_planning_case_verrous values ($1,$2,$3)', [ent,emp2,'2026-11-15'])
    await expect(db.query(v2Sql, v2Args)).rejects.toThrow('verrouillée')
    await db.exec('delete from encheck_planning_case_verrous')
    await db.query('update employee_payslips_archive set motif=$1 where id=$2', ['changé', ar2])
    await expect(db.query(v2Sql, v2Args)).rejects.toThrow('Période déjà couverte')
    list2 = (await read2()).rows[0].v.protections
    await dismiss(list2[0], 'b3000000-0000-4000-8000-000000000003')
    const established = (await db.query(v2Sql, v2Args)).rows[0].v
    expect(established.etabli).toBe(true)
    expect((await db.query('select count(*)::int n from encheck_planning_bulletin_periodes where employee_id=$1', [emp2])).rows[0].n).toBe(3)
    // Un nouveau conflit après l'établissement doit encore bloquer la remise.
    const ar4 = 'a3000000-0000-4000-8000-000000000003'
    await db.query('insert into employee_payslips_archive values ($1,$2,$3::jsonb,$4,now())', [ar4, slip, archiveLine, 'nouveau'])
    await db.query("insert into encheck_planning_bulletin_periodes values (20,$1,$2,'2026-11-01','2026-11-30','archive',$3)", [ent, emp2, ar4])
    await expect(db.query('select encheck_paie_etablissement_remettre_v1($1,$2)', [ent,established.id])).rejects.toThrow('remise bloquée')
    list2 = (await read2()).rows[0].v.protections
    await dismiss(list2.find(p => p.source_id === ar4), 'b4000000-0000-4000-8000-000000000004')
    const remis = (await db.query('select encheck_paie_etablissement_remettre_v1($1,$2) as v', [ent,established.id])).rows[0].v
    expect(remis.remis).toBe(true)
    expect((await db.query('select count(*)::int n from notifications_test where payslip_id=$1', [remis.payslip_id])).rows[0].n).toBe(1)
    expect((await db.query('select count(*)::int n from encheck_planning_bulletin_periodes where employee_id=$1', [emp2])).rows[0].n).toBe(4)
    await db.exec("select set_config('test.mfa','off',false)")
    await expect(lire()).rejects.toThrow('Accès refusé')
    await expect(db.query(ecSql, ecArgs)).rejects.toThrow('Accès refusé')
    await expect(db.query(rectSql, rectArgs)).rejects.toThrow('Accès refusé')
    await expect(db.query(finalSql, [ent,rect.id,true])).rejects.toThrow('Accès refusé')
  } finally { await db.close() }
}, 30000)
