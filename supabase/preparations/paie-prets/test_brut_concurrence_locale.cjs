const { Client }=require('pg'); const fs=require('fs');const assert=require('assert/strict');
const cfg={host:'127.0.0.1',port:55439,user:'encheck',database:'postgres'}; const nom=`essai_brut_mensuel_${process.pid}`;
const E='10000000-0000-4000-8000-000000000001',S='20000000-0000-4000-8000-000000000001';
const conn=async database=>{const c=new Client({...cfg,database});await c.connect();await c.query("set statement_timeout='8s'");return c};
const sql=`select encheck_paie_brut_mensuel_simple_candidat($1,$2,'2026-10-01','2026-10-31',35)`;
async function attendBlocage(observateur,cible){for(let i=0;i<100;i++){let r=await observateur.query('select cardinality(pg_blocking_pids($1)) as n',[cible.processID]);if(+r.rows[0].n>0)return; await new Promise(r=>setTimeout(r,20))} throw Error('Le verrou attendu ne bloque pas');}
(async()=>{let admin=await conn('postgres'),cs=[],cree=false;try{
await admin.query(`create database ${nom}`);cree=true;const [setup,a,b,obs]=await Promise.all(Array.from({length:4},()=>conn(nom)));cs=[setup,a,b,obs];
await setup.query(`create table employees(id uuid,enterprise_id uuid,is_active boolean,salary_type text,salaire_base numeric);
create table payroll_settings(enterprise_id uuid,include_overtime_in_payroll boolean,use_imported_variables boolean);
create table employee_payroll_profiles(enterprise_id uuid,employee_id uuid,is_active boolean,transport_allowance numeric,housing_allowance numeric,fixed_bonus numeric,overtime_eligible boolean);
create table employee_allowances(id uuid,enterprise_id uuid,employee_id uuid,is_active boolean,start_date date,end_date date,calculation_type text,amount numeric,percentage numeric,encheck_arret_date date);
create table payroll_bonuses(id uuid,enterprise_id uuid,employee_id uuid,period_start date,period_end date,amount numeric);
create table payroll_imports(id uuid,enterprise_id uuid,period_start date,period_end date);
create table payroll_import_rows(id uuid,payroll_import_id uuid,enterprise_id uuid,employee_id uuid,is_valid boolean,data jsonb);
create function public.encheck_paie_elements_revision(uuid,uuid) returns bigint language sql as 'select 0::bigint';`);
await setup.query(fs.readFileSync('supabase/preparations/paie-prets/verification_montant_candidat.sql','utf8'));await setup.query(fs.readFileSync('supabase/preparations/paie-prets/brut_mensuel_simple_candidat.sql','utf8'));
await setup.query('insert into employees values($1,$2,true,\'monthly\',25)',[S,E]);await setup.query('insert into payroll_settings values($1,false,false)',[E]);await setup.query('insert into employee_payroll_profiles values($1,$2,true,10,0,0,true)',[E,S]);
const insertion="insert into payroll_bonuses values ('40000000-0000-4000-8000-000000000001',$1,$2,'2026-10-01','2026-10-31',5)";
// Un ancien parcours insère la prime sans avoir encore validé : l'aperçu doit être rejeté.
await a.query('begin');await a.query(insertion,[E,S]);await b.query('begin');const verification=b.query(sql,[E,S]).then(()=>null,e=>e);await attendBlocage(obs,b);await a.query('commit');let err=await verification;assert.match(err?.message||'',/Brut différent/);await b.query('rollback');
await setup.query('truncate payroll_bonuses');
// Réciproquement la validation garde les verrous jusqu'à sa transaction finale.
await b.query('begin');assert.equal((await b.query(sql,[E,S])).rows[0].encheck_paie_brut_mensuel_simple_candidat,35);await a.query('begin');const ecriture=a.query(insertion,[E,S]);await attendBlocage(obs,a);await b.query('commit');await ecriture;await a.query('commit');
// Le salaire est aussi protégé après lecture jusqu'au commit.
await setup.query('truncate payroll_bonuses');await b.query('begin');await b.query(sql,[E,S]);await a.query('begin');const salaire=a.query('update employees set salaire_base=30 where id=$1',[S]);await attendBlocage(obs,a);await b.query('commit');await salaire;await a.query('commit');
// Une ligne importée non validée ne doit pas disparaître de la vérification.
await setup.query('update employees set salaire_base=25');await setup.query('update payroll_settings set use_imported_variables=true');
await setup.query("insert into payroll_imports values ('50000000-0000-4000-8000-000000000001',$1,'2026-10-01','2026-10-31')",[E]);
const insImport="insert into payroll_import_rows values ('60000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001',$1,$2,true,'{\"prime\":5}')";
await a.query('begin');await a.query(insImport,[E,S]);await b.query('begin');const controleImport=b.query(sql,[E,S]).then(()=>null,e=>e);await attendBlocage(obs,b);await a.query('commit');err=await controleImport;assert.match(err?.message||'',/Brut différent/);await b.query('rollback');
// Les modifications du parent et des lignes attendent la fin de la vérification.
await setup.query('truncate payroll_import_rows');await b.query('begin');await b.query(sql,[E,S]);await a.query('begin');const ajoutImport=a.query(insImport,[E,S]);await attendBlocage(obs,a);await b.query('commit');await ajoutImport;await a.query('commit');
await setup.query('truncate payroll_import_rows');await b.query('begin');await b.query(sql,[E,S]);await a.query('begin');const parent=a.query("update payroll_imports set period_start='2026-09-01' where enterprise_id=$1",[E]);await attendBlocage(obs,a);await b.query('commit');await parent;await a.query('commit');
console.log('OK: primes et imports concurrents détectés ; écritures de primes, imports, parent et salaire bloquées jusqu’au commit');
}finally{for(const c of cs)await c.end().catch(()=>{});if(cree) await admin.query(`drop database ${nom}`);await admin.end()}})().catch(e=>{console.error(e);process.exitCode=1});
