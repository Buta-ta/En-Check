import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

// Simulation isolée de Postgres : ces migrations historiques ne doivent pas
// être appliquées telles quelles en production sans audit de leurs effets.
const scripts = [
  'supabase/migrations/20261217100000_taux_heures_complementaires.sql',
  'supabase/migrations/20261218000002_marche5_article_facultatif_et_origine.sql',
  'supabase/migrations/20261218000003_changement_fondement.sql',
  'docs/diagnostics/brouillons/notifications_actes_securite.sql',
  'docs/diagnostics/brouillons/notifications_heures_isolees.sql',
  'docs/diagnostics/brouillons/notifications_actes_transactionnelles.sql',
]
const SUPER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const ADMIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const ADMIN2 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const ENT = '11111111-1111-4111-8111-111111111111'
let db

async function endosser(id) {
  await db.exec('reset role')
  await db.query("select set_config('app.admin_id', $1, false)", [id])
  await db.exec('set role authenticated')
}
async function lire() {
  return (await db.query('select * from public.encheck_notifications_non_lues($1)', [ENT])).rows
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table public.admins (id uuid primary key, role text not null, is_active boolean not null default true, email text, enterprise_id uuid);
    create table public.enterprises (id uuid primary key, name text not null, timezone text default 'UTC', is_active boolean default true);
    create table public.admin_entreprises (admin_id uuid not null, enterprise_id uuid not null, is_active boolean not null default true, primary key (admin_id, enterprise_id));
    create function public.current_admin_id() returns uuid language sql stable as $$
      select nullif(current_setting('app.admin_id',true),'')::uuid $$;
    create function public.is_super_admin() returns boolean language sql stable security definer as $$
      select exists(select 1 from public.admins a where a.id=public.current_admin_id() and a.role='super_admin') $$;
    create function public.encheck_est_super_admin() returns boolean language sql stable as $$ select public.is_super_admin() $$;
    create function public.admin_has_access_to_enterprise(ent uuid) returns boolean language sql stable security definer as $$
      select exists(select 1 from public.admins a where a.id=public.current_admin_id()
        and (a.role='super_admin' or exists(select 1 from public.admin_entreprises ae where ae.admin_id=a.id and ae.enterprise_id=ent and ae.is_active))) $$;
    create function public.encheck_admin_channel_allowed() returns boolean language sql stable as $$ select coalesce(nullif(current_setting('app.channel',true),''),'true')='true' $$;
    create function public.encheck_mfa_access_allowed() returns boolean language sql stable as $$ select coalesce(nullif(current_setting('app.mfa',true),''),'true')='true' $$;
    create function public.encheck_custom_role_id() returns uuid language sql stable as $$ select nullif(current_setting('app.custom',true),'')::uuid $$;
    insert into public.admins (id,role) values ('${SUPER}','super_admin'),('${ADMIN}','admin'),('${ADMIN2}','admin');
    insert into public.enterprises (id,name) values ('${ENT}','Entreprise de test');
    insert into public.admin_entreprises (admin_id,enterprise_id) values ('${ADMIN}','${ENT}'),('${ADMIN2}','${ENT}');
  `)
  for (const script of scripts) await db.exec(readFileSync(script, 'utf8'))
  // Validation simulée uniquement dans cette base de test.
  await db.exec('update public.encheck_notifications_configuration set circuit_valide=true')
})
afterAll(async () => { await db?.close() })

describe('parcours isolé : acte réel et notifications personnelles', () => {
  it('ferme les RPC historiques et les lectures directes en cas de MFA manquant ou rôle personnalisé', async () => {
    await endosser(ADMIN)
    for (const [key, value] of [['app.mfa','false'], ['app.channel','false'], ['app.custom','dddddddd-dddd-4ddd-8ddd-dddddddddddd']]) {
      await db.query("select set_config($1,$2,false)", [key, value])
      await expect(db.query('select * from public.encheck_taux_hc_historique($1)', [ENT])).rejects.toThrow(/refusé/i)
      await expect(db.query("select public.encheck_taux_hc_ecrire($1,15,'entreprise',null,null,null,null,current_date,'Motif suffisamment long',null,null,null)", [ENT])).rejects.toThrow(/refusé/i)
      expect((await db.query('select * from public.encheck_taux_heures_complementaires')).rows).toEqual([])
      expect((await db.query('select * from public.encheck_changements_fondement')).rows).toEqual([])
      await db.query("select set_config($1,'',false)", [key])
    }
    await expect(db.query('select * from public.encheck_taux_hc_historique_interne($1)', [ENT])).rejects.toThrow(/permission denied/i)
    await expect(db.query("insert into public.encheck_changements_fondement(id) values(gen_random_uuid())")).rejects.toThrow(/permission denied/i)
  })
  it('demande, lecture, confirmation et application produisent les bonnes notifications', async () => {
    await endosser(ADMIN)
    const regle = (await db.query(`select public.encheck_taux_hc_ecrire($1,15,'entreprise',null,null,null,null,'2026-01-01',$2,null,null,null) as id`,
      [ENT, 'Aucune loi ni convention : taux retenu par l’employeur.'])).rows[0].id
    const acte = (await db.query(`select public.encheck_cf_demander($1,$2,$3,$4,$5,12,current_date+10,null,null) as id`,
      [ENT, regle, 'Convention collective de branche — commerce', 'art. 12', 'LU'])).rows[0].id
    const debut = await lire()
    expect(debut).toHaveLength(1)
    expect(debut[0]).toMatchObject({ type: 'changement_fondement_a_confirmer', acte_id: acte })
    await db.query('select public.encheck_marquer_notification_lue($1)', [debut[0].id])
    expect(await lire()).toEqual([])
    await endosser(ADMIN2)
    expect((await lire()).map((n) => n.id)).toContain(debut[0].id)
    await endosser(ADMIN)
    await db.query('select public.encheck_cf_confirmer($1,true,null)', [acte])
    await endosser(SUPER)
    await db.query('select public.encheck_cf_appliquer($1,false,null)', [acte])
    await endosser(ADMIN)
    const fin = await lire()
    expect(fin).toHaveLength(1)
    expect(fin[0]).toMatchObject({ type: 'changement_fondement_applique', acte_id: acte })
    const etat = await db.query('select notifiee_le from public.encheck_changements_fondement where id=$1', [acte])
    expect(etat.rows[0].notifiee_le).not.toBeNull()
  })
})
