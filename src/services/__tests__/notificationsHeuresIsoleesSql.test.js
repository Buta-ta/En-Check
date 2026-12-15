import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const SQL = readFileSync('docs/diagnostics/brouillons/notifications_heures_isolees.sql', 'utf8')
const SUPER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const A2 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const B = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
const ENT_A = '11111111-1111-4111-8111-111111111111'
const ENT_B = '22222222-2222-4222-8222-222222222222'
let db

async function endosser(id) {
  await db.exec('reset role')
  await db.query("select set_config('app.admin_id', $1, false)", [id || ''])
  await db.exec('set role authenticated')
}
// Fixture privilégiée, jamais accessible aux utilisateurs de l'application.
async function notifier(ent = ENT_A) {
  await db.exec('reset role')
  return (await db.query(`insert into public.encheck_notifications_entreprise(enterprise_id,type,titre,corps)
    values ($1,'changement_fondement_applique','Une information','Une information explicite et suffisamment longue.') returning id`, [ent])).rows[0].id
}
async function lire(ent = ENT_A) {
  return (await db.query('select * from public.encheck_notifications_non_lues($1)', [ent])).rows
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated;
    create table public.admins (id uuid primary key, role text not null);
    create table public.enterprises (id uuid primary key);
    create table public.admin_entreprises (admin_id uuid, enterprise_id uuid, active boolean default true);
    create function public.encheck_admin_channel_allowed() returns boolean language sql stable as $$
      select coalesce(current_setting('app.channel', true), 'oui') = 'oui' $$;
    create function public.encheck_mfa_access_allowed() returns boolean language sql stable as $$
      select coalesce(current_setting('app.mfa', true), 'oui') = 'oui' $$;
    create function public.encheck_custom_role_id() returns uuid language sql stable as $$
      select nullif(current_setting('app.custom', true), '')::uuid $$;
    create function public.current_admin_id() returns uuid language sql stable as $$
      select nullif(current_setting('app.admin_id', true), '')::uuid $$;
    create function public.encheck_est_super_admin() returns boolean language sql stable security definer as $$
      select exists(select 1 from public.admins where id=public.current_admin_id() and role='super_admin') $$;
    create function public.admin_has_access_to_enterprise(p_ent uuid) returns boolean language sql stable security definer as $$
      select exists(select 1 from public.admins a where a.id=public.current_admin_id() and
        (a.role='super_admin' or exists(select 1 from public.admin_entreprises ae
          where ae.admin_id=a.id and ae.enterprise_id=p_ent and ae.active))) $$;
    insert into public.enterprises values ('${ENT_A}'),('${ENT_B}');
    insert into public.admins values ('${SUPER}','super_admin'),('${A}','admin'),('${A2}','admin'),('${B}','admin');
    insert into public.admin_entreprises (admin_id,enterprise_id) values ('${A}','${ENT_A}'),('${A2}','${ENT_A}'),('${B}','${ENT_B}');
  `)
  await db.exec(SQL)
})
afterAll(async () => { await db?.close() })
beforeEach(async () => {
  await db.exec("reset role; select set_config('app.channel','oui',false), set_config('app.mfa','oui',false), set_config('app.custom','',false); delete from public.encheck_notifications_lues; delete from public.encheck_notifications_entreprise; update public.encheck_notifications_configuration set circuit_valide=true;")
})

describe('socle isolé des notifications', () => {
  it('ne confirme jamais une liste vide si le circuit complet ne fonctionne pas encore', async () => {
    await db.exec('update public.encheck_notifications_configuration set circuit_valide=false')
    await endosser(A)
    await expect(lire()).rejects.toThrow(/circuit de notifications non activé/i)
    await expect(db.exec('update public.encheck_notifications_configuration set circuit_valide=true')).rejects.toThrow(/permission denied/i)
    await endosser(SUPER)
    await expect(lire()).rejects.toThrow(/circuit de notifications non activé/i)
    await expect(db.exec('update public.encheck_notifications_configuration set circuit_valide=true')).rejects.toThrow(/permission denied/i)
  })
  it('crée, lit et marque individuellement sans effacer pour les autres administrateurs', async () => {
    await endosser(SUPER); const id = await notifier()
    await endosser(A); expect((await lire()).map(n => n.id)).toEqual([id])
    await db.query('select public.encheck_marquer_notification_lue($1)', [id])
    await db.query('select public.encheck_marquer_notification_lue($1)', [id])
    expect(await lire()).toEqual([])
    await endosser(A2); expect((await lire()).map(n => n.id)).toEqual([id])
  })
  it('refuse même au superadmin de fabriquer une alerte ou un acte sans transition', async () => {
    await endosser(SUPER)
    for (const type of ['heures_complementaires_en_attente', 'changement_fondement_applique']) {
      await expect(db.query(`select public.encheck_notifier_entreprise($1, $2, 'Fausse alerte', 'Un texte suffisamment long pour ce faux message')`, [ENT_A,type])).rejects.toThrow(/permission denied/i)
    }
  })
  it('refuse un autre périmètre, y compris pour une liste vide', async () => {
    await endosser(SUPER); const id = await notifier()
    await endosser(B)
    await expect(lire()).rejects.toThrow(/accès aux notifications refusé/i)
    await expect(db.query('select public.encheck_marquer_notification_lue($1)', [id])).rejects.toThrow(/lecture de notification refusée/i)
    expect(await lire(ENT_B)).toEqual([])
  })
  it('refuse une session sans identité et les écritures directes', async () => {
    await endosser(''); await expect(lire()).rejects.toThrow(/accès aux notifications refusé/i)
    await endosser(A)
    await expect(db.query(`select public.encheck_notifier_entreprise($1,'changement_fondement_applique','Une information','Un texte suffisamment long pour ce faux message')`, [ENT_A])).rejects.toThrow(/permission denied/i)
    await expect(db.query(`insert into public.encheck_notifications_entreprise(enterprise_id,type,titre,corps)
      values ($1,'heures_complementaires_en_attente','Fausse alerte','Un texte assez long pour cette alerte')`, [ENT_A])).rejects.toThrow(/permission denied/i)
    await expect(db.query(`insert into public.encheck_notifications_lues(notification_id,admin_id) values (gen_random_uuid(),$1)`, [A])).rejects.toThrow(/permission denied/i)
  })
  it('refuse la MFA absente, un canal interdit et les rôles personnalisés non audités', async () => {
    await endosser(SUPER); const id = await notifier()
    await endosser(A)
    for (const [cle, valeur] of [['app.mfa','non'], ['app.channel','non'], ['app.custom',B]]) {
      await db.query('select set_config($1,$2,false)', [cle, valeur])
      await expect(lire()).rejects.toThrow(/accès aux notifications refusé/i)
      await expect(db.query('select public.encheck_marquer_notification_lue($1)', [id])).rejects.toThrow(/lecture de notification refusée/i)
      expect((await db.query('select * from public.encheck_notifications_entreprise')).rows).toEqual([])
      await db.query('select set_config($1,$2,false)', [cle, cle === 'app.custom' ? '' : 'oui'])
    }
  })
  it('interdit aux anonymes les fonctions de lecture et de marquage', async () => {
    await db.exec('reset role; set role anon')
    await expect(lire()).rejects.toThrow(/permission denied/i)
    await expect(db.query('select public.encheck_marquer_notification_lue(gen_random_uuid())')).rejects.toThrow(/permission denied/i)
  })
  it('plafonne la liste à 50 sans supprimer de données', async () => {
    await db.exec(`insert into public.encheck_notifications_entreprise(enterprise_id,type,titre,corps)
      select '${ENT_A}', 'changement_fondement_applique', 'Une information', 'Une information suffisamment longue.' from generate_series(1,51)`)
    await endosser(A); expect(await lire()).toHaveLength(50)
  })
  it('refuse de rejouer sur une installation existante', async () => {
    await expect(db.exec(SQL)).rejects.toThrow(/installation de notifications existante/i)
    await db.exec('rollback')
  })
})
