import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

// Contrats Planning extraits du candidat SQL et exécutés sur des tables et
// identités synthétiques. Ce test ne valide ni l'installation complète, ni
// Auth/RLS de production, ni les clients historiques.
const migration = readFileSync('supabase/migrations/20261219172413_planning_exception_dates_et_protection_bulletins.sql', 'utf8')
const migrationReglesAdminOnly = readFileSync('supabase/migrations/20261220113655_planning_regles_admin_only.sql', 'utf8')
const migrationPaieVerrous = readFileSync('supabase/migrations/20261219221725_planning_paie_verrous_confirmation.sql', 'utf8')
const migrationRetraitDate = readFileSync('supabase/migrations/20261221100000_planning_retrait_exception_datee.sql', 'utf8')
const ENT = '10000000-0000-0000-0000-000000000001'
const ADMIN = '20000000-0000-0000-0000-000000000001'
const MANAGER = '20000000-0000-0000-0000-000000000002'
const EMP = '30000000-0000-0000-0000-000000000001'
let db

function extraireDerniereFonction(nom) {
  const matches = [...migration.matchAll(new RegExp(
    `create\\s+(?:or\\s+replace\\s+)?function public\\.${nom}\\([\\s\\S]*?end \\$\\$;`, 'gi',
  ))]
  if (!matches.length) throw new Error(`Fonction candidate absente : ${nom}`)
  return matches.at(-1)[0].replace(/^create\\s+(?:or\\s+replace\\s+)?function /i, 'create or replace function ')
}

function extraireFonctionDepuis(source, nom) {
  const match = source.match(new RegExp(
    `create\\s+(?:or\\s+replace\\s+)?function public\\.${nom}\\([\\s\\S]*?end \\$\\$;`, 'i',
  ))
  if (!match) throw new Error(`Fonction candidate absente : ${nom}`)
  return match[0].replace(/^create\\s+(?:or\\s+replace\\s+)?function /i, 'create or replace function ')
}

const rpcException = extraireDerniereFonction('encheck_horaire_exception_datee_enregistrer')
const rpcExceptionsLire = extraireDerniereFonction('encheck_horaire_exception_datee_lire')
const rpcPreparerCorrection = extraireDerniereFonction('encheck_planning_correction_v1_preparer')
const rpcPreparerDates = extraireDerniereFonction('encheck_planning_exceptions_datees_v1_preparer')
const rpcEnregistrerDates = extraireDerniereFonction('encheck_planning_exceptions_datees_v1_enregistrer')
const rpcCorrigerException = extraireDerniereFonction('encheck_planning_exception_corriger_v1')
const rpcHistoriqueLire = extraireDerniereFonction('encheck_planning_exception_historique_lire')
const rpcReglesLire = extraireDerniereFonction('encheck_planning_regles_v1_lire')
const rpcReglesEnregistrer = extraireDerniereFonction('encheck_planning_regles_v1_enregistrer')
const rpcProtegerPeriode = extraireDerniereFonction('encheck_planning_periode_bulletin_proteger')
const rpcPaieVerrouAvant = extraireDerniereFonction('encheck_planning_paie_verrou_avant')
const rpcPaieVerrouApres = extraireDerniereFonction('encheck_planning_paie_verrou_apres')
const rpcArchiveVerrouAvant = extraireDerniereFonction('encheck_planning_archive_verrou_avant')
const rpcArchiveVerrouApres = extraireDerniereFonction('encheck_planning_archive_verrou_apres')
const rpcEnregistrerDatesEnveloppe = extraireFonctionDepuis(
  migrationPaieVerrous,
  'encheck_planning_exceptions_datees_v1_enregistrer',
)

function extraireDdlExceptionDatee() {
  const table = migration.match(/create table if not exists public\.encheck_horaire_exception_datee\s*\([\s\S]*?\n\);/i)?.[0]
  const index = migration.match(/create index if not exists encheck_horaire_exception_datee_lecture_idx[\s\S]*?;/i)?.[0]
  const contraintes = migration.match(/alter table public\.encheck_horaire_exception_datee\s+drop constraint[\s\S]*?;\s*alter table public\.encheck_horaire_exception_datee\s+add constraint[\s\S]*?;/i)?.[0]
  if (!table || !index || !contraintes) throw new Error('DDL de compatibilité des exceptions datées absent')
  return [table, index, contraintes].join('\n')
}

function extraireAclPlanning() {
  const debutRevoke = migration.toLowerCase().lastIndexOf('revoke all on function public.encheck_planning_regles_v1_lire')
  const finRevoke = migration.indexOf(';', debutRevoke)
  const debutGrant = migration.toLowerCase().indexOf('grant execute on function public.encheck_planning_regles_v1_lire', finRevoke)
  const finGrant = migration.indexOf(';', debutGrant)
  if (debutRevoke < 0 || finRevoke < 0 || debutGrant < 0 || finGrant < 0) throw new Error('ACL RPC Planning candidates absentes')
  const revoke = migration.slice(debutRevoke, finRevoke + 1)
  const grant = migration.slice(debutGrant, finGrant + 1)
  const extraireSignatures = statement => [...statement.matchAll(
    /public\.(?:encheck_planning_[a-z0-9_]+|encheck_horaire_exception_datee_[a-z0-9_]+)\([^)]*\)/gi,
  )].map(([signature]) => signature)
  const signaturesRevoke = extraireSignatures(revoke)
  const signaturesGrant = extraireSignatures(grant)
  const rolesRevoke = revoke.match(/\bfrom\s+([^;]+);/i)?.[1]?.replace(/\s/g, '').toLowerCase()
  const roleGrant = grant.match(/\bto\s+([^;]+);/i)?.[1]?.trim().toLowerCase()
  if (!signaturesRevoke.length || JSON.stringify(signaturesRevoke) !== JSON.stringify(signaturesGrant) ||
      rolesRevoke !== 'public,anon,authenticated' || roleGrant !== 'authenticated') {
    throw new Error('ACL Planning candidates ne correspondent pas au contrat attendu')
  }
  const revokePlanning = `revoke all on function ${signaturesRevoke.join(',\n  ')} from ${rolesRevoke};`
  const grantPlanning = `grant execute on function ${signaturesGrant.join(',\n  ')} to ${roleGrant};`
  return { signatures: signaturesGrant, sql: `${revokePlanning}\n${grantPlanning}` }
}

async function contexte({ auth = 'oui', acteur = ADMIN, custom = 'non', acces = 'oui', cible = 'oui' } = {}) {
  await db.query(
    "select set_config('test.auth',$1,true),set_config('test.actor',$2,true),set_config('test.custom',$3,true),set_config('test.access',$4,true),set_config('test.manager_cible',$5,true)",
    [auth, acteur, custom, acces, cible],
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

async function codeEchec(action) {
  return (await erreurEchec(action)).code
}

async function aujourdhui() {
  return (await db.query("select to_char((clock_timestamp() at time zone 'UTC')::date,'YYYY-MM-DD') jour")).rows[0].jour
}

function decalageDate(date, jours) {
  const resultat = new Date(`${date}T00:00:00Z`)
  resultat.setUTCDate(resultat.getUTCDate() + jours)
  return resultat.toISOString().slice(0, 10)
}

async function enregistrer(jours) {
  return db.query(
    'select public.encheck_horaire_exception_datee_enregistrer($1,$2,$3::jsonb) data',
    [ENT, EMP, JSON.stringify(jours)],
  )
}

async function retirer(jour, revision = 0) {
  return db.query(
    'select public.encheck_planning_exception_retirer_v1($1,$2,$3::date,$4) data',
    [ENT, EMP, jour, revision],
  )
}

async function preparerDates(dates) {
  return db.query(
    'select public.encheck_planning_exceptions_datees_v1_preparer($1,$2,$3::jsonb) data',
    [ENT, EMP, JSON.stringify(dates)],
  )
}

async function enregistrerDates(jours, { motif = null, confirmation = false } = {}) {
  return db.query(
    'select public.encheck_planning_exceptions_datees_v1_enregistrer($1,$2,$3::jsonb,$4,$5) data',
    [ENT, EMP, JSON.stringify(jours), motif, confirmation],
  )
}

async function corriger(jour, { revision = 0, motif = 'Correction de planning', confirmation = false, etat = 'entreprise' } = {}) {
  return db.query(
    'select public.encheck_planning_exception_corriger_v1($1,$2,$3::date,$4,$5,$6::jsonb,$7,$8) data',
    [ENT, EMP, jour, revision, etat, null, motif, confirmation],
  )
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create table public.admins(id uuid primary key, role text, is_active boolean not null, user_id uuid);
    create table public.enterprises(id uuid primary key, timezone text not null, module_planning boolean not null);
    create table public.employees(id uuid primary key, enterprise_id uuid not null, is_active boolean not null, user_id uuid, manager_employee_id uuid);
    create table public.encheck_planning_regles(enterprise_id uuid primary key, delai_jours integer not null, revision integer not null, modifie_par uuid, modifie_le timestamptz default clock_timestamp());
    create table public.encheck_planning_bulletin_periodes(
      id bigint generated always as identity primary key, enterprise_id uuid not null, employee_id uuid not null,
      period_start date not null, period_end date not null, source_type text, source_id text
    );
    create table public.employee_payslips(
      id uuid primary key, enterprise_id uuid not null, employee_id uuid not null,
      period_start date not null, period_end date not null, gross_salary numeric, net_salary numeric
    );
    create table public.employee_payslips_archive(id uuid primary key, ligne jsonb not null);
    create table public.encheck_horaire_exception_datee(
      enterprise_id uuid not null, employee_id uuid not null, date_travail date not null,
      etat text not null constraint encheck_horaire_exception_datee_etat_check
        check (etat in ('travail','repos','entreprise')), horaire jsonb,
      revision integer not null check (revision>0), modifie_par uuid not null,
      modifie_le timestamptz default clock_timestamp(),
      primary key (enterprise_id,employee_id,date_travail),
      constraint encheck_horaire_exception_datee_check check (
        (etat='travail' and jsonb_typeof(horaire)='object')
        or (etat in ('repos','entreprise') and horaire is null)
      )
    );
    create index encheck_horaire_exception_datee_lecture_idx
      on public.encheck_horaire_exception_datee(enterprise_id,employee_id,date_travail);
    create table public.encheck_planning_exception_historique(
      id bigint generated always as identity primary key, enterprise_id uuid not null, employee_id uuid not null,
      jour date not null, acteur uuid not null, motif text, avant jsonb, apres jsonb not null,
      bulletin_protege boolean not null, modifie_le timestamptz default clock_timestamp()
    );
    create table public.encheck_planning_exception_write_context (
      transaction_id bigint not null, admin_id uuid not null, enterprise_id uuid not null,
      employee_id uuid not null, jour date not null, motif text, confirmation boolean not null,
      cree_le timestamptz default clock_timestamp(),
      primary key (transaction_id,enterprise_id,employee_id,jour), check (isfinite(jour))
    );
    create table public.encheck_planning_regles_historique(
      id bigint generated always as identity primary key, enterprise_id uuid not null, acteur uuid not null,
      delai_avant integer not null, delai_apres integer not null, revision integer not null,
      modifie_le timestamptz default clock_timestamp()
    );
    insert into public.admins values
      ('${ADMIN}', 'admin', true, '${ADMIN}'),
      ('${MANAGER}', 'manager', true, '${MANAGER}');
    insert into public.enterprises values ('${ENT}', 'UTC', true);
    insert into public.employees values ('${EMP}', '${ENT}', true, null, null);
    revoke all on public.encheck_horaire_exception_datee, public.encheck_planning_bulletin_periodes,
      public.encheck_planning_exception_historique, public.encheck_planning_regles,
      public.encheck_planning_regles_historique from public,anon,authenticated;

    create function public.current_admin_id() returns uuid language sql stable as $$
      select case when current_setting('test.auth',true)='non' then null
        else coalesce(nullif(current_setting('test.actor',true),''),'${ADMIN}')::uuid end $$;
    create function public.encheck_custom_role_id() returns uuid language sql stable as $$
      select case when current_setting('test.custom',true)='oui' then '40000000-0000-0000-0000-000000000001'::uuid else null end $$;
    create function public.encheck_fiche_planning_autorise(p_enterprise uuid,p_action text)
      returns boolean language sql stable as $$ select current_setting('test.access',true) is distinct from 'non' $$;
    create function public.encheck_planning_manager_cible_autorise(p_enterprise uuid,p_employee uuid)
      returns boolean language sql stable as $$ select current_setting('test.manager_cible',true) is distinct from 'non' $$;
    create function public.encheck_horaire_exception_datee_lire(
      p_enterprise uuid,p_employee uuid,p_du date,p_au date
    ) returns jsonb language sql stable as $$ select '{}'::jsonb $$;
    create function public.encheck_horaire_exception_datee_enregistrer(
      p_enterprise uuid,p_employee uuid,p_jours jsonb
    ) returns jsonb language sql as $$ select '{}'::jsonb $$;
  `)
  await db.exec(extraireDdlExceptionDatee())
  await db.exec(rpcProtegerPeriode)
  await db.exec(rpcPaieVerrouAvant)
  await db.exec(rpcPaieVerrouApres)
  await db.exec(rpcArchiveVerrouAvant)
  await db.exec(rpcArchiveVerrouApres)
  await db.exec(`
    create trigger encheck_00_planning_paie_verrou_avant_trg
      before insert or update or delete on public.employee_payslips
      for each row execute function public.encheck_planning_paie_verrou_avant();
    create trigger encheck_planning_paie_verrou_apres_trg
      after insert or update or delete on public.employee_payslips
      for each row execute function public.encheck_planning_paie_verrou_apres();
    create trigger encheck_planning_archive_verrou_avant_trg
      before insert on public.employee_payslips_archive
      for each row execute function public.encheck_planning_archive_verrou_avant();
    create trigger encheck_planning_archive_verrou_apres_trg
      after insert on public.employee_payslips_archive
      for each row execute function public.encheck_planning_archive_verrou_apres();
  `)
  await db.exec(rpcException)
  await db.exec(rpcExceptionsLire)
  await db.exec(rpcPreparerCorrection)
  await db.exec(rpcPreparerDates)
  await db.exec(rpcEnregistrerDates)
  await db.exec(rpcCorrigerException)
  await db.exec(rpcHistoriqueLire)
  await db.exec(rpcReglesLire)
  await db.exec(rpcReglesEnregistrer)
  await db.exec(extraireAclPlanning().sql)
  await db.exec(migrationReglesAdminOnly)
  await db.exec(`alter function public.encheck_planning_exceptions_datees_v1_enregistrer(uuid,uuid,jsonb,text,boolean)
    rename to encheck_planning_exceptions_datees_v1_enregistrer_interne`)
  await db.exec(rpcEnregistrerDatesEnveloppe)
  await db.exec(`revoke all on function public.encheck_planning_exceptions_datees_v1_enregistrer(uuid,uuid,jsonb,text,boolean)
    from public,anon,authenticated;
    grant execute on function public.encheck_planning_exceptions_datees_v1_enregistrer(uuid,uuid,jsonb,text,boolean)
    to authenticated;`)
  await db.exec(migrationRetraitDate)
})

beforeEach(async () => {
  await db.exec('begin')
  await contexte()
})
afterEach(async () => db.exec('rollback'))
afterAll(async () => db?.close())

describe('RPC Planning extraites du candidat, sans Auth/RLS réels', () => {
  it('enregistre une date future unique et journalise la révision', async () => {
    const future = decalageDate(await aujourdhui(), 1)
    const resultat = await enregistrer([{ date: future, revision_attendue: 0, etat: 'entreprise', horaire: null }])
    expect(resultat.rows[0].data).toEqual({ enregistre: true, jours: [{ date: future, revision: 1 }] })
    const ligne = await db.query('select etat,revision from public.encheck_horaire_exception_datee')
    const historique = await db.query('select motif,bulletin_protege,apres from public.encheck_planning_exception_historique')
    expect(ligne.rows).toEqual([{ etat: 'entreprise', revision: 1 }])
    expect(historique.rows[0]).toMatchObject({ motif: null, bulletin_protege: false, apres: { etat: 'entreprise', revision: 1 } })
  })

  it('retire une carte comme état distinct, historisé et limité à sa date', async () => {
    const future = decalageDate(await aujourdhui(), 1)
    const resultat = await retirer(future)

    expect(resultat.rows[0].data).toEqual({
      enregistre: true,
      intention: 'retrait',
      etat: 'retire',
      jours: [{ date: future, revision: 1 }],
    })
    expect((await db.query('select etat,horaire,revision from public.encheck_horaire_exception_datee')).rows)
      .toEqual([{ etat: 'retire', horaire: null, revision: 1 }])
    expect((await db.query('select apres from public.encheck_planning_exception_historique')).rows)
      .toEqual([{ apres: { etat: 'retire', horaire: null, revision: 1 } }])
    expect((await db.query('select count(*)::int n from public.encheck_planning_exception_write_context')).rows[0].n).toBe(0)
  })

  it('refuse une révision périmée sans réécrire le retrait daté', async () => {
    const future = decalageDate(await aujourdhui(), 1)
    await retirer(future)

    const erreur = await erreurEchec(() => retirer(future, 0))

    expect(erreur.code).toBe('40001')
    expect((await db.query('select etat,revision from public.encheck_horaire_exception_datee')).rows)
      .toEqual([{ etat: 'retire', revision: 1 }])
    expect((await db.query('select count(*)::int n from public.encheck_planning_exception_historique')).rows[0].n).toBe(1)
  })

  it('réserve l’état retire à la RPC dédiée et refuse le générique repos/travail/entreprise', async () => {
    const future = decalageDate(await aujourdhui(), 1)

    const erreur = await erreurEchec(() => enregistrer([
      { date: future, revision_attendue: 0, etat: 'retire', horaire: null },
    ]))

    expect(erreur.code).toBe('22023')
    expect(erreur.message).toContain('Exception datée invalide.')
    expect((await db.query('select count(*)::int n from public.encheck_horaire_exception_datee')).rows[0].n).toBe(0)
  })

  it('refuse un retrait daté couvert par un bulletin sans motif ni confirmation', async () => {
    const future = decalageDate(await aujourdhui(), 1)
    await db.query(
      "insert into public.encheck_planning_bulletin_periodes(enterprise_id,employee_id,period_start,period_end,source_type,source_id) values($1,$2,$3,$3,'etablissement','preuve')",
      [ENT, EMP, future],
    )

    const erreur = await erreurEchec(() => retirer(future))

    expect(erreur.code).toBe('22023')
    expect(erreur.message).toContain('Motif requis.')
    expect((await db.query('select count(*)::int n from public.encheck_horaire_exception_datee')).rows[0].n).toBe(0)
    expect((await db.query('select count(*)::int n from public.encheck_planning_exception_historique')).rows[0].n).toBe(0)
  })

  it('sépare le refus d’une révision invalide de celui d’une date passée', async () => {
    const today = await aujourdhui(), future = decalageDate(today, 1), hier = decalageDate(today, -1)
    const revision = await erreurEchec(() => enregistrer([{ date: future, revision_attendue: -1, etat: 'repos', horaire: null }]))
    expect(revision.code).toBe('22023')
    expect(revision.message).toContain('Exception datée invalide.')
    expect(revision.message).not.toContain('date passée')

    const date = await erreurEchec(() => enregistrer([{ date: hier, revision_attendue: 0, etat: 'repos', horaire: null }]))
    expect(date.code).toBe('22023')
    expect(date.message).toContain('Une date passée ne peut pas être enregistrée comme exception.')
  })

  it('refuse les dates dupliquées avant la première écriture', async () => {
    const future = decalageDate(await aujourdhui(), 1)
    const valeur = { date: future, revision_attendue: 0, etat: 'repos', horaire: null }
    expect(await codeEchec(() => enregistrer([valeur, valeur]))).toBe('22023')
    expect((await db.query('select count(*)::int n from public.encheck_horaire_exception_datee')).rows[0].n).toBe(0)
  })

  it('refuse une révision périmée sans appliquer les autres dates du lot', async () => {
    const today = await aujourdhui(), premiere = decalageDate(today, 1), seconde = decalageDate(today, 2)
    await db.query(
      `insert into public.encheck_horaire_exception_datee values ($1,$2,$3,'repos',null,4,$4,clock_timestamp())`,
      [ENT, EMP, seconde, ADMIN],
    )
    const lot = [
      { date: premiere, revision_attendue: 0, etat: 'repos', horaire: null },
      { date: seconde, revision_attendue: 3, etat: 'entreprise', horaire: null },
    ]
    expect(await codeEchec(() => enregistrer(lot))).toBe('40001')
    expect((await db.query('select date_travail::text as date_travail,revision from public.encheck_horaire_exception_datee order by date_travail')).rows)
      .toEqual([{ date_travail: seconde, revision: 4 }])
    expect((await db.query('select count(*)::int n from public.encheck_planning_exception_historique')).rows[0].n).toBe(0)
  })

  it('refuse une date couverte par une période protégée', async () => {
    const future = decalageDate(await aujourdhui(), 1)
    await db.query(
      "insert into public.encheck_planning_bulletin_periodes(enterprise_id,employee_id,period_start,period_end,source_type,source_id) values($1,$2,$3,$3,'etablissement','preuve')",
      [ENT, EMP, future],
    )
    expect(await codeEchec(() => enregistrer([{ date: future, revision_attendue: 0, etat: 'repos', horaire: null }]))).toBe('23505')
    expect((await db.query('select count(*)::int n from public.encheck_horaire_exception_datee')).rows[0].n).toBe(0)
  })

  it('prépare ensemble aujourd’hui, le futur et la frontière rétroactive selon le fuseau et le réglage', async () => {
    const today = await aujourdhui(), hier = decalageDate(today, -1), demain = decalageDate(today, 1)
    const resultat = (await preparerDates([hier, today, demain])).rows[0].data
    expect(resultat).toMatchObject({
      entreprise_id: ENT, employee_id: EMP, aujourdhui: today,
      delai_jours: 7, protection_active: true, complet: true,
    })
    expect(resultat.jours).toEqual([
      { date: hier, autorise: true, motif_requis: true, bulletin_protege: false, raison: null },
      { date: today, autorise: true, motif_requis: false, bulletin_protege: false, raison: null },
      { date: demain, autorise: true, motif_requis: false, bulletin_protege: false, raison: null },
    ])
  })

  it('applique atomiquement une sélection passée, courante et future avec un seul motif et journal avant/après', async () => {
    const today = await aujourdhui(), hier = decalageDate(today, -1), demain = decalageDate(today, 1)
    const horaire = { debut: '05:50', fin: '17:00', pause: true, pause_debut: '12:00', pause_fin: '13:00' }
    const resultat = await enregistrerDates([
      { date: hier, revision_attendue: 0, etat: 'travail', horaire },
      { date: today, revision_attendue: 0, etat: 'repos', horaire: null },
      { date: demain, revision_attendue: 0, etat: 'entreprise', horaire: null },
    ], { motif: 'Correction du planning' })
    expect(resultat.rows[0].data).toEqual({ enregistre: true, jours: [
      { date: hier, revision: 1 }, { date: today, revision: 1 }, { date: demain, revision: 1 },
    ] })
    const historique = await db.query('select jour::text jour,motif,bulletin_protege,avant,apres from public.encheck_planning_exception_historique order by jour')
    expect(historique.rows).toHaveLength(3)
    expect(historique.rows.map(ligne => [ligne.jour, ligne.motif, ligne.bulletin_protege])).toEqual([
      [hier, 'Correction du planning', false], [today, 'Correction du planning', false], [demain, 'Correction du planning', false],
    ])
    expect(historique.rows[0].avant).toBeNull()
    expect(historique.rows[0].apres).toMatchObject({ etat: 'travail', revision: 1, horaire })
  })

  it('refuse en lot les dates hors fenêtre et le passé sans motif, sans aucune écriture', async () => {
    const today = await aujourdhui(), horsLimite = decalageDate(today, -8), hier = decalageDate(today, -1)
    expect((await preparerDates([horsLimite])).rows[0].data.jours[0]).toMatchObject({ autorise: false, raison: 'hors_limite' })
    expect(await codeEchec(() => enregistrerDates([
      { date: horsLimite, revision_attendue: 0, etat: 'repos', horaire: null },
    ], { motif: 'Trop ancien' }))).toBe('22023')
    expect(await codeEchec(() => enregistrerDates([
      { date: hier, revision_attendue: 0, etat: 'repos', horaire: null },
    ]))).toBe('22023')
    expect((await db.query('select count(*)::int n from public.encheck_horaire_exception_datee')).rows[0].n).toBe(0)
    expect((await db.query('select count(*)::int n from public.encheck_planning_exception_historique')).rows[0].n).toBe(0)
  })

  it('refuse les doublons et une révision périmée sans appliquer les autres dates du lot', async () => {
    const today = await aujourdhui(), premiere = decalageDate(today, 1), seconde = decalageDate(today, 2)
    const valeur = { date: premiere, revision_attendue: 0, etat: 'repos', horaire: null }
    expect(await codeEchec(() => enregistrerDates([valeur, valeur]))).toBe('22023')
    await db.query(
      `insert into public.encheck_horaire_exception_datee values ($1,$2,$3,'repos',null,4,$4,clock_timestamp())`,
      [ENT, EMP, seconde, ADMIN],
    )
    expect(await codeEchec(() => enregistrerDates([
      valeur,
      { date: seconde, revision_attendue: 3, etat: 'entreprise', horaire: null },
    ]))).toBe('40001')
    expect((await db.query('select date_travail::text as date_travail,revision from public.encheck_horaire_exception_datee order by date_travail')).rows)
      .toEqual([{ date_travail: seconde, revision: 4 }])
    expect((await db.query('select count(*)::int n from public.encheck_planning_exception_historique')).rows[0].n).toBe(0)
  })

  it('enregistre les périodes des bulletins et archives par déclencheur avant/après', async () => {
    const today = await aujourdhui(), demain = decalageDate(today, 1)
    const payslipId = '50000000-0000-0000-0000-000000000001'
    await db.query(
      'insert into public.employee_payslips(id,enterprise_id,employee_id,period_start,period_end,gross_salary,net_salary) values($1,$2,$3,$4,$5,250000,225000)',
      [payslipId, ENT, EMP, today, demain],
    )
    expect((await db.query('select source_type,source_id,period_start::text,period_end::text from public.encheck_planning_bulletin_periodes')).rows)
      .toEqual([{ source_type: 'bulletin', source_id: payslipId, period_start: today, period_end: demain }])
    expect((await preparerDates([today])).rows[0].data.jours[0]).toMatchObject({
      autorise: true, motif_requis: true, bulletin_protege: true,
    })
    const jourProtege = [{ date: today, revision_attendue: 0, etat: 'repos', horaire: null }]
    await contexte({ acteur: MANAGER, cible: 'oui' })
    expect(await codeEchec(() => enregistrerDates(jourProtege, { motif: 'Correction connue', confirmation: true }))).toBe('42501')
    await contexte()
    expect((await enregistrerDates(jourProtege, { motif: 'Correction confirmée', confirmation: true })).rows[0].data.enregistre).toBe(true)
    const paieApresCorrection = (await db.query(
      'select gross_salary,net_salary,period_start::text,period_end::text from public.employee_payslips where id=$1', [payslipId],
    )).rows[0]
    expect(Number(paieApresCorrection.gross_salary)).toBe(250000)
    expect(Number(paieApresCorrection.net_salary)).toBe(225000)
    expect(paieApresCorrection).toMatchObject({ period_start: today, period_end: demain })

    const archiveStart = decalageDate(today, 3), archiveEnd = decalageDate(today, 4)
    const archiveId = '60000000-0000-0000-0000-000000000001'
    await db.query(
      'insert into public.employee_payslips_archive(id,ligne) values($1,$2::jsonb)',
      [archiveId, JSON.stringify({ enterprise_id: ENT, employee_id: EMP, period_start: archiveStart, period_end: archiveEnd })],
    )
    expect((await db.query(
      "select source_type,source_id,period_start::text,period_end::text from public.encheck_planning_bulletin_periodes where source_type='archive'",
    )).rows).toEqual([{ source_type: 'archive', source_id: archiveId, period_start: archiveStart, period_end: archiveEnd }])
    expect((await preparerDates([archiveStart])).rows[0].data.jours[0]).toMatchObject({
      autorise: true, motif_requis: true, bulletin_protege: true,
    })
  })

  it('protège en lot une période de bulletin : manager refusé, admin avec motif et confirmation, sans recalcul', async () => {
    const today = await aujourdhui()
    await db.query(
      "insert into public.encheck_planning_bulletin_periodes(enterprise_id,employee_id,period_start,period_end,source_type,source_id) values($1,$2,$3,$3,'etablissement','preuve')",
      [ENT, EMP, today],
    )
    expect((await preparerDates([today])).rows[0].data.jours[0]).toMatchObject({
      autorise: true, motif_requis: true, bulletin_protege: true,
    })
    await contexte({ acteur: MANAGER, cible: 'oui' })
    expect((await preparerDates([today])).rows[0].data.jours[0]).toMatchObject({
      autorise: false, motif_requis: true, bulletin_protege: true, raison: 'bulletin_protege',
    })
    expect(await codeEchec(() => enregistrerDates([
      { date: today, revision_attendue: 0, etat: 'repos', horaire: null },
    ], { motif: 'Correction' }))).toBe('42501')
    await contexte()
    const cible = [{ date: today, revision_attendue: 0, etat: 'repos', horaire: null }]
    expect(await codeEchec(() => enregistrerDates(cible, { motif: 'Correction' }))).toBe('22023')
    expect((await enregistrerDates(cible, { motif: 'Correction validée', confirmation: true })).rows[0].data.enregistre).toBe(true)
    expect((await db.query('select bulletin_protege,motif from public.encheck_planning_exception_historique')).rows)
      .toEqual([{ bulletin_protege: true, motif: 'Correction validée' }])
  })

  it('respecte le réglage 30 jours, les permissions et le périmètre manager', async () => {
    const today = await aujourdhui(), trente = decalageDate(today, -30), trenteEtUn = decalageDate(today, -31)
    await db.query('insert into public.encheck_planning_regles(enterprise_id,delai_jours,revision,modifie_par) values($1,30,1,$2)', [ENT, ADMIN])
    expect((await preparerDates([trente])).rows[0].data.jours[0]).toMatchObject({ autorise: true, motif_requis: true })
    expect((await preparerDates([trenteEtUn])).rows[0].data.jours[0]).toMatchObject({ autorise: false, raison: 'hors_limite' })
    await contexte({ acteur: MANAGER, cible: 'non' })
    expect(await codeEchec(() => preparerDates([today]))).toBe('42501')
    await contexte({ custom: 'oui' })
    expect(await codeEchec(() => preparerDates([today]))).toBe('42501')
    await contexte({ auth: 'non' })
    expect(await codeEchec(() => enregistrerDates([
      { date: today, revision_attendue: 0, etat: 'repos', horaire: null },
    ]))).toBe('42501')
  })

  it('limite les écritures d’exception datée du manager à ses collaborateurs directs', async () => {
    const today = await aujourdhui()
    const future = decalageDate(today, 1)
    const hier = decalageDate(today, -1)
    const selection = [{ date: future, revision_attendue: 0, etat: 'repos', horaire: null }]

    await contexte({ acteur: MANAGER, cible: 'non' })
    expect(await codeEchec(() => preparerDates([future]))).toBe('42501')
    expect(await codeEchec(() => enregistrerDates(selection))).toBe('42501')
    expect(await codeEchec(() => corriger(hier))).toBe('42501')

    await contexte({ acteur: MANAGER, cible: 'oui' })
    expect((await preparerDates([future])).rows[0].data.jours[0]).toMatchObject({ autorise: true })
    expect((await enregistrerDates(selection)).rows[0].data.enregistre).toBe(true)
    expect((await corriger(hier)).rows[0].data).toMatchObject({ enregistre: true, date: hier })
  })

  it('prépare les limites inclusives selon l’horloge et le rôle du serveur', async () => {
    const today = await aujourdhui()
    const lire = async jour => (await db.query(
      'select public.encheck_planning_correction_v1_preparer($1,$2,$3::date) data', [ENT, EMP, jour],
    )).rows[0].data
    const memeJour = await lire(today)
    const limite = await lire(decalageDate(today, -7))
    const horsLimite = await lire(decalageDate(today, -8))
    expect(memeJour).toMatchObject({ autorise: true, motif_requis: false, bulletin_protege: false, delai_jours: 7 })
    expect(limite).toMatchObject({ autorise: true, motif_requis: true, bulletin_protege: false, delai_jours: 7 })
    expect(horsLimite).toMatchObject({ autorise: false, motif_requis: true, delai_jours: 7 })
    await db.query('insert into public.encheck_planning_regles(enterprise_id,delai_jours,revision,modifie_par) values($1,30,1,$2)', [ENT, ADMIN])
    expect(await lire(decalageDate(today, -30))).toMatchObject({ autorise: true, delai_jours: 30 })
    expect(await lire(decalageDate(today, -31))).toMatchObject({ autorise: false, delai_jours: 30 })
    await contexte({ acteur: MANAGER, cible: 'oui' })
    expect(await lire(decalageDate(today, -1))).toMatchObject({ autorise: true })
    await contexte({ acteur: MANAGER, cible: 'non' })
    expect(await codeEchec(() => lire(decalageDate(today, -1)))).toBe('42501')
    await contexte({ custom: 'oui' })
    expect(await codeEchec(() => lire(decalageDate(today, -1)))).toBe('42501')
  })

  it('exige un motif pour le passé, accepte aujourd’hui et journalise les deux corrections', async () => {
    const today = await aujourdhui(), hier = decalageDate(today, -1)
    const memeJour = await corriger(today, { motif: null })
    expect(memeJour.rows[0].data).toMatchObject({ date: today, revision: 1, enregistre: true })
    expect(await codeEchec(() => corriger(hier, { motif: null }))).toBe('22023')
    expect((await db.query('select count(*)::int n from public.encheck_horaire_exception_datee')).rows[0].n).toBe(1)
    const resultat = await corriger(hier)
    expect(resultat.rows[0].data).toMatchObject({ date: hier, revision: 1, enregistre: true })
    const historique = await db.query('select jour::text as jour,motif,bulletin_protege from public.encheck_planning_exception_historique order by jour')
    expect(historique.rows).toEqual([
      { jour: hier, motif: 'Correction de planning', bulletin_protege: false },
      { jour: today, motif: null, bulletin_protege: false },
    ])
  })

  it('refuse une correction rétroactive si la révision a changé', async () => {
    const hier = decalageDate(await aujourdhui(), -1)
    await db.query(
      `insert into public.encheck_horaire_exception_datee values ($1,$2,$3,'repos',null,4,$4,clock_timestamp())`,
      [ENT, EMP, hier, ADMIN],
    )
    expect(await codeEchec(() => corriger(hier, { revision: 3 }))).toBe('40001')
    expect((await db.query('select revision,etat from public.encheck_horaire_exception_datee')).rows)
      .toEqual([{ revision: 4, etat: 'repos' }])
    expect((await db.query('select count(*)::int n from public.encheck_planning_exception_historique')).rows[0].n).toBe(0)
  })

  it('réserve les périodes protégées à l’admin avec motif et confirmation', async () => {
    const hier = decalageDate(await aujourdhui(), -1)
    await db.query(
      "insert into public.encheck_planning_bulletin_periodes(enterprise_id,employee_id,period_start,period_end,source_type,source_id) values($1,$2,$3,$3,'bulletin','source')",
      [ENT, EMP, hier],
    )
    const preparation = (await db.query(
      'select public.encheck_planning_correction_v1_preparer($1,$2,$3::date) data', [ENT, EMP, hier],
    )).rows[0].data
    expect(preparation).toMatchObject({ autorise: true, motif_requis: true, bulletin_protege: true })
    await contexte({ acteur: MANAGER })
    expect(await codeEchec(() => corriger(hier, { confirmation: true }))).toBe('42501')
    await contexte()
    expect(await codeEchec(() => corriger(hier, { confirmation: false }))).toBe('22023')
    expect((await corriger(hier, { confirmation: true })).rows[0].data).toMatchObject({ enregistre: true, revision: 1 })
    expect((await db.query('select bulletin_protege from public.encheck_planning_exception_historique')).rows)
      .toEqual([{ bulletin_protege: true }])
  })

  it('renvoie la plage d’exceptions complète et distingue les dates absentes', async () => {
    const today = await aujourdhui(), debut = decalageDate(today, -1), fin = decalageDate(today, 1)
    await db.query(
      `insert into public.encheck_horaire_exception_datee values ($1,$2,$3,'travail',$4::jsonb,1,$5,clock_timestamp())`,
      [ENT, EMP, today, JSON.stringify({ debut: '09:00', fin: '17:00', pause: false }), ADMIN],
    )
    const resultat = (await db.query(
      'select public.encheck_horaire_exception_datee_lire($1,$2,$3::date,$4::date) data', [ENT, EMP, debut, fin],
    )).rows[0].data
    expect(resultat).toMatchObject({ complet: true, du: debut, au: fin, nombre_exceptions: 1 })
    expect(resultat.jours.map(jour => [jour.date, jour.statut, jour.revision])).toEqual([
      [debut, 'absent', 0], [today, 'present', 1], [fin, 'absent', 0],
    ])
    expect(resultat.jours[1].exception).toMatchObject({ etat: 'travail', horaire: { debut: '09:00', fin: '17:00', pause: false } })
    const lire = () => db.query(
      'select public.encheck_horaire_exception_datee_lire($1,$2,$3::date,$4::date) data', [ENT, EMP, debut, fin],
    )
    expect(await codeEchec(() => db.query(
      'select public.encheck_horaire_exception_datee_lire($1,$2,$3::date,$4::date)', [ENT, EMP, fin, debut],
    ))).toBe('22023')
    await contexte({ acteur: MANAGER, cible: 'non' })
    expect(await codeEchec(lire)).toBe('42501')
    await contexte({ acteur: MANAGER, cible: 'oui' })
    expect((await lire()).rows[0].data).toMatchObject({ complet: true, nombre_exceptions: 1 })
    await contexte({ auth: 'non' })
    expect(await codeEchec(lire)).toBe('42501')
  })

  it('limite la lecture de l’historique au rôle et au périmètre serveur', async () => {
    const hier = decalageDate(await aujourdhui(), -1)
    await db.query(
      `insert into public.encheck_planning_exception_historique(enterprise_id,employee_id,jour,acteur,motif,avant,apres,bulletin_protege)
       values($1,$2,$3,$4,'motif','null'::jsonb,'{"etat":"repos"}'::jsonb,false)`,
      [ENT, EMP, hier, ADMIN],
    )
    const lire = () => db.query(
      'select public.encheck_planning_exception_historique_lire($1,$2,$3::date,$4::date) data',
      [ENT, EMP, hier, hier],
    )
    expect((await lire()).rows[0].data).toMatchObject({ complet: true, du: hier, au: hier, historique: [{ motif: 'motif', bulletin_protege: false }] })
    await contexte({ acteur: MANAGER, cible: 'oui' })
    expect((await lire()).rows[0].data.historique).toHaveLength(1)
    await contexte({ acteur: MANAGER, cible: 'non' })
    expect(await codeEchec(lire)).toBe('42501')
    await contexte({ custom: 'oui' })
    expect(await codeEchec(lire)).toBe('42501')
  })

  it('sert 7 jours par défaut, journalise le réglage 30 jours et refuse une révision périmée', async () => {
    const lire = () => db.query('select public.encheck_planning_regles_v1_lire($1) data', [ENT])
    const lireParAdmin = (delai, revision) => db.query(
      'select public.encheck_planning_regles_v1_enregistrer($1,$2,$3) data', [ENT, delai, revision],
    )
    expect((await lire()).rows[0].data).toMatchObject({ delai_jours: 7, revision: 0, peut_modifier: true, protection_active: true })
    const sauvegarde = (await lireParAdmin(30, 0)).rows[0].data
    expect(sauvegarde).toMatchObject({ delai_jours: 30, revision: 1, peut_modifier: true, protection_active: true })
    expect((await db.query('select delai_avant,delai_apres,revision from public.encheck_planning_regles_historique')).rows)
      .toEqual([{ delai_avant: 7, delai_apres: 30, revision: 1 }])
    expect(await codeEchec(() => lireParAdmin(7, 0))).toBe('40001')
    await contexte({ acteur: MANAGER })
    expect(await codeEchec(lire)).toBe('42501')
    expect(await codeEchec(() => lireParAdmin(7, 1))).toBe('42501')
    await contexte({ custom: 'oui' })
    expect(await codeEchec(() => lireParAdmin(7, 1))).toBe('42501')
  })

  it('refuse toute écriture directe sur les exceptions et le registre de paie protégé', async () => {
    const sql = migration.replace(/\s+/g, ' ').toLowerCase()
    expect(sql).toContain('revoke all on public.encheck_horaire_exception_datee from public, anon, authenticated;')
    expect(sql).toContain('public.encheck_planning_bulletin_periodes from public,anon,authenticated;')

    const droits = await db.query(`
      select has_table_privilege('authenticated','public.encheck_horaire_exception_datee','insert') as exception_insert,
        has_table_privilege('authenticated','public.encheck_horaire_exception_datee','update') as exception_update,
        has_table_privilege('authenticated','public.encheck_horaire_exception_datee','delete') as exception_delete,
        has_table_privilege('authenticated','public.encheck_planning_bulletin_periodes','insert') as paie_insert
    `)
    expect(droits.rows[0]).toEqual({ exception_insert: false, exception_update: false, exception_delete: false, paie_insert: false })

    await db.exec('set local role authenticated')
    const insert = await erreurEchec(() => db.query(
      `insert into public.encheck_horaire_exception_datee(enterprise_id,employee_id,date_travail,etat,horaire,revision,modifie_par)
       values($1,$2,current_date,'repos',null,1,$3)`, [ENT, EMP, ADMIN],
    ))
    expect(insert.code).toBe('42501')
    expect(await codeEchec(() => db.query('update public.encheck_horaire_exception_datee set etat=\'repos\''))).toBe('42501')
    expect(await codeEchec(() => db.query('delete from public.encheck_horaire_exception_datee'))).toBe('42501')
    expect(await codeEchec(() => db.query(
      `insert into public.encheck_planning_bulletin_periodes(enterprise_id,employee_id,period_start,period_end,source_type,source_id)
       values($1,$2,current_date,current_date,'bulletin','direct')`, [ENT, EMP],
    ))).toBe('42501')
    await db.exec('reset role')
  })

  it('refuse un administrateur actif sans rôle explicite dans les RPC Planning', async () => {
    await db.exec(`update public.admins set role=null where id='${ADMIN}'`)
    const future = decalageDate(await aujourdhui(), 1)
    expect(await codeEchec(() => enregistrer([
      { date: future, revision_attendue: 0, etat: 'repos', horaire: null },
    ]))).toBe('42501')
    expect(await codeEchec(() => db.query(
      'select public.encheck_horaire_exception_datee_lire($1,$2,$3::date,$4::date)',
      [ENT, EMP, future, future],
    ))).toBe('42501')
    expect(await codeEchec(() => db.query(
      'select public.encheck_planning_regles_v1_lire($1)', [ENT],
    ))).toBe('42501')
    expect(await codeEchec(() => db.query(
      'select public.encheck_planning_regles_v1_enregistrer($1,30,0)', [ENT],
    ))).toBe('42501')
    expect(await codeEchec(() => db.query(
      'select public.encheck_planning_exception_historique_lire($1,$2,$3::date,$4::date)',
      [ENT, EMP, future, future],
    ))).toBe('42501')
  })

  it('met à jour les fonctions, index et contraintes d’exceptions déjà présents en production', async () => {
    const sql = migration.replace(/\s+/g, ' ').toLowerCase()
    expect(sql).toContain('create index if not exists encheck_horaire_exception_datee_lecture_idx')
    const lire = [...migration.matchAll(/create(?:\s+or\s+replace)?\s+function public\.encheck_horaire_exception_datee_lire\(/gi)]
    const enregistrer = [...migration.matchAll(/create(?:\s+or\s+replace)?\s+function public\.encheck_horaire_exception_datee_enregistrer\(/gi)]
    expect(lire).toHaveLength(1)
    expect(lire[0][0].replace(/\s+/g, ' ').toLowerCase().startsWith('create or replace function')).toBe(true)
    expect(enregistrer).toHaveLength(1)
    expect(enregistrer[0][0].replace(/\s+/g, ' ').toLowerCase().startsWith('create or replace function')).toBe(true)

    const index = await db.query("select indexname from pg_indexes where schemaname='public' and tablename='encheck_horaire_exception_datee'")
    expect(index.rows.map(row => row.indexname)).toContain('encheck_horaire_exception_datee_lecture_idx')
    const contraintes = await db.query(
      "select conname,pg_get_constraintdef(oid) definition from pg_constraint where conrelid='public.encheck_horaire_exception_datee'::regclass",
    )
    expect(contraintes.rows.map(row => row.conname)).toContain('encheck_horaire_exception_datee_etat_check')
    expect(contraintes.rows.find(row => row.conname === 'encheck_horaire_exception_datee_etat_check').definition).toContain('entreprise')
  })

  it('acquiert le verrou paie avant le trigger historique qui archive les bulletins', () => {
    const verrou = 'encheck_00_planning_paie_verrou_avant_trg'
    expect(verrou < 'encheck_archiver_bulletin_trg').toBe(true)
    expect(migration).toContain(`create trigger ${verrou}\n  before insert or update or delete on public.employee_payslips`)
  })

  it('accorde les RPC Planning candidates à authenticated, pas à anon/Public', async () => {
    const { signatures } = extraireAclPlanning()
    expect(signatures).toHaveLength(9)
    for (const signature of signatures) {
      const droits = await db.query(
        "select has_function_privilege('anon',$1,'execute') as anon, has_function_privilege('authenticated',$1,'execute') as authentifie",
        [signature],
      )
      expect(droits.rows[0], signature).toEqual({ anon: false, authentifie: true })
    }
    const droitsRetrait = await db.query(
      "select has_function_privilege('anon','public.encheck_planning_exception_retirer_v1(uuid,uuid,date,integer)','execute') as anon, has_function_privilege('authenticated','public.encheck_planning_exception_retirer_v1(uuid,uuid,date,integer)','execute') as authentifie",
    )
    expect(droitsRetrait.rows[0]).toEqual({ anon: false, authentifie: true })

    const droitsRegles = await db.query(`
      select has_function_privilege('anon',p.oid,'execute') as anon,
        has_function_privilege('authenticated',p.oid,'execute') as authentifie,
        has_function_privilege('service_role',p.oid,'execute') as service
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and p.proname='encheck_planning_regles_v1_lire'
    `)
    expect(droitsRegles.rows).toEqual([{ anon: false, authentifie: true, service: true }])
    expect(migrationReglesAdminOnly.toLowerCase()).toContain("v_role not in ('admin','super_admin')")
    expect(migrationReglesAdminOnly.toLowerCase()).not.toContain("'manager'")
  })

  it('réévalue la date locale après les verrous et avant les écritures', () => {
    const indexVerrouCorrection = rpcCorrigerException.indexOf("perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'")
    const indexHorlogeCorrection = rpcCorrigerException.indexOf('v_today:=(clock_timestamp() at time zone v_fuseau)::date;', indexVerrouCorrection)
    const indexLimiteCorrection = rpcCorrigerException.indexOf('if v_limite not in', indexHorlogeCorrection)
    expect(indexVerrouCorrection).toBeGreaterThanOrEqual(0)
    expect(indexHorlogeCorrection).toBeGreaterThan(indexVerrouCorrection)
    expect(indexLimiteCorrection).toBeGreaterThan(indexHorlogeCorrection)

    const indexVerrouException = rpcException.lastIndexOf("perform pg_advisory_xact_lock(hashtextextended('horaire-exception:'")
    const indexRecontroleException = rpcException.indexOf("where (j.value->>'date')::date < (clock_timestamp() at time zone v_fuseau)::date", indexVerrouException)
    const indexEcritureException = rpcException.indexOf('insert into public.encheck_horaire_exception_datee', indexVerrouException)
    expect(indexVerrouException).toBeGreaterThanOrEqual(0)
    expect(indexRecontroleException).toBeGreaterThan(indexVerrouException)
    expect(indexEcritureException).toBeGreaterThan(indexRecontroleException)
  })
})
