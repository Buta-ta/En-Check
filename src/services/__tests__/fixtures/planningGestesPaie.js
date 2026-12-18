// Schéma jetable uniquement ; la garde Planning est extraite du vrai SQL.
// Les helpers d'identité/rôle sont fictifs : aucune preuve Supabase Auth ici.
import { readFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

export function migrationGestesPaie() {
  const chemin = 'supabase/migrations/20261220000000_planning_gestes_contrat.sql'
  return existsSync(chemin) ? readFileSync(chemin, 'utf8') : execFileSync('git', [
    'show', `b3f0e0228e9f3fd9f58a8e11412fa4f29e79bab7:${chemin}`,
  ], { encoding: 'utf8' })
}
export async function installerPlanningPaie(sql, ent, emp) {
  await sql.exec(`create role anon; create role authenticated; create role service_role;
    create table enterprises(id uuid primary key,timezone text,module_planning boolean,is_active boolean);
    create table employees(id uuid primary key,enterprise_id uuid,is_active boolean);
    alter table enterprises enable row level security; alter table employees enable row level security;
    create function current_admin_id() returns uuid language sql stable as $$ select '${emp}'::uuid $$;
    create function encheck_admin_channel_allowed() returns boolean language sql stable as $$ select true $$;
    create function encheck_mfa_access_allowed() returns boolean language sql stable as $$ select true $$;
    create function admin_has_access_to_enterprise(uuid) returns boolean language sql stable as $$ select $1='${ent}'::uuid $$;
    create function encheck_custom_role_id() returns uuid language sql stable as $$ select '${emp}'::uuid $$;
    create function encheck_custom_has_permission(text,text,uuid) returns boolean language sql stable as $$
      select $1='planning' and $3='${ent}'::uuid and $2=any(string_to_array(current_setting('test.permissions',true),',')) $$;
    insert into enterprises values('${ent}','UTC',true,true); insert into employees values('${emp}','${ent}',true);`)
  const garde = readFileSync('supabase/migrations/20261215234304_fiche_planning_modales.sql', 'utf8')
    .split('begin;')[1].split('revoke all on function public.encheck_fiche_planning_autorise')[0]
  await sql.exec(garde)
  await sql.exec(migrationGestesPaie())
  await sql.query("select set_config('test.permissions','read,create,update',false)")
}
