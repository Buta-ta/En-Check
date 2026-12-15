import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

const SQL = readFileSync('docs/diagnostics/brouillons/notifications_actes_transactionnelles.sql', 'utf8')
const ENT = '11111111-1111-4111-8111-111111111111'
const ACTE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const REGLE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
let db

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated;
    create function public.current_admin_id() returns uuid language sql as $$ select null::uuid $$;
    create function public.encheck_cf_appliquer(uuid, boolean, text) returns uuid language sql as $$ select null::uuid $$;
    create function public.encheck_cf_confirmer(uuid, boolean, text) returns text language sql as $$ select null::text $$;
    create table public.encheck_changements_fondement (
      id uuid primary key, enterprise_id uuid not null, regle_id uuid not null,
      etape text not null, sans_confirmation boolean not null default false
    );
    create table public.encheck_notifications_entreprise (
      id uuid primary key default gen_random_uuid(), enterprise_id uuid not null,
      type text not null, titre text not null, corps text not null, gravite text not null,
      acte_id uuid, regle_id uuid, creee_par uuid
    );
  `)
  await db.exec(SQL)
})
afterAll(async () => { await db?.close() })
beforeEach(async () => {
  await db.exec('delete from public.encheck_notifications_entreprise; delete from public.encheck_changements_fondement')
})
const inserer = (etape, sansConfirmation = false) => db.query(`
  insert into public.encheck_changements_fondement (id, enterprise_id, regle_id, etape, sans_confirmation) values ($1, $2, $3, $4, $5)`,
[ACTE, ENT, REGLE, etape, sansConfirmation])
const etape = (valeur, sansConfirmation = false) => db.query(`
  update public.encheck_changements_fondement set etape=$2, sans_confirmation=$3 where id=$1`,
[ACTE, valeur, sansConfirmation])
const notifications = async () => (await db.query('select type, gravite, enterprise_id, acte_id from public.encheck_notifications_entreprise order by type')).rows

describe('brouillon du pont transactionnel pour les actes', () => {
  it('notifie la demande une seule fois même si la transition est répétée', async () => {
    await inserer('a_confirmer')
    await etape('a_confirmer')
    expect(await notifications()).toEqual([{ type: 'changement_fondement_a_confirmer', gravite: 'attention', enterprise_id: ENT, acte_id: ACTE }])
  })
  it('distingue application confirmée et exceptionnelle', async () => {
    await inserer('confirmee')
    expect((await db.query('select notifiee_le from public.encheck_changements_fondement')).rows[0].notifiee_le).toBeNull()
    await etape('appliquee')
    expect((await db.query('select notifiee_le from public.encheck_changements_fondement')).rows[0].notifiee_le).not.toBeNull()
    expect((await notifications())[0]).toMatchObject({ type: 'changement_fondement_applique', gravite: 'information' })
    await db.exec('delete from public.encheck_notifications_entreprise; delete from public.encheck_changements_fondement')
    await inserer('a_confirmer'); await etape('appliquee', true)
    expect(await notifications()).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'changement_fondement_sans_confirmation', gravite: 'critique' }),
    ]))
  })
  it('notifie le refus mais pas la confirmation isolée', async () => {
    await inserer('demandee'); await etape('confirmee')
    expect(await notifications()).toEqual([])
    await etape('refusee')
    expect((await notifications())[0].type).toBe('changement_fondement_refuse')
  })
  it('annule la transition si le dépôt échoue', async () => {
    await inserer('confirmee')
    await db.exec("alter table public.encheck_notifications_entreprise add constraint test_refus check (type <> 'changement_fondement_applique')")
    await expect(etape('appliquee')).rejects.toThrow(/test_refus/)
    expect((await db.query('select etape from public.encheck_changements_fondement where id=$1', [ACTE])).rows[0].etape).toBe('confirmee')
    await db.exec('alter table public.encheck_notifications_entreprise drop constraint test_refus')
  })
  it('refuse une coexistence avec les anciens ponts', async () => {
    await expect(db.exec(SQL)).rejects.toThrow(/pont de notifications des actes existe déjà/i)
    await db.exec('rollback')
  })
  it('ne rend pas le déclencheur exécutable par le client', async () => {
    const { rows } = await db.query("select has_function_privilege('authenticated','public.encheck_cf_notification_transition()','EXECUTE') as permis")
    expect(rows[0].permis).toBe(false)
  })
})
