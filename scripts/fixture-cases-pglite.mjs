// Processus isolé pour le test jsdom : données synthétiques et PGlite en mémoire.
// Aucun réseau, aucune connexion Supabase.
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
const db = new PGlite()
const ent = '10000000-0000-0000-0000-000000000001'
const emp = '20000000-0000-0000-0000-000000000001'
try {
  await db.exec(`create role anon; create role authenticated;
    create table enterprises(id uuid primary key,timezone text,module_planning boolean,is_active boolean);
    create table employees(id uuid primary key,enterprise_id uuid,is_active boolean);
    create function current_admin_id() returns uuid language sql as $$ select '${emp}'::uuid $$;
    create function encheck_fiche_planning_autorise(uuid,text) returns boolean language sql as $$ select $1='${ent}'::uuid $$;
    insert into enterprises values('${ent}','UTC',true,true);
    insert into employees values('${emp}','${ent}',true);`)
  await db.exec(readFileSync('supabase/preparations/horaires/20261217235900_cases_planning_existant.sql','utf8'))
  process.send?.({ ready:true })
  process.on('message', async ({ id, nom, args }) => {
    try {
      let result
      if (nom === 'encheck_planning_cases_lire') result = await db.query('select encheck_planning_cases_lire($1,$2,$3,$4) r',[args.p_enterprise,args.p_employees,args.p_debut,args.p_fin])
      else if (nom === 'encheck_planning_cases_ecrire') result = await db.query('select encheck_planning_cases_ecrire($1,$2,$3,$4) r',[args.p_enterprise,args.p_employee,args.p_jours,args.p_motif])
      else throw new Error('RPC interdite')
      process.send?.({ id, data:result.rows[0].r })
    } catch (error) { process.send?.({ id, error:String(error.message) }) }
  })
  process.on('disconnect', async () => { await db.close(); process.exit(0) })
} catch (error) { process.send?.({ fatal:String(error.message) }); await db.close(); process.exit(1) }
