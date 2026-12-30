import { beforeAll, afterAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { sourcesConventions, versionsConventions, reperesConventions } from '../../lib/referentielConventions'
let db
const user = '20000000-0000-4000-8000-000000000001'
const source = '30000000-0000-4000-8000-000000000001'
async function identity(superAdmin) {
  await db.exec(`reset role; set app.mfa = 'yes'; set app.user_id='${user}'; set app.super='${superAdmin ? 'yes' : 'no'}'; set role authenticated`)
}
beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated;
    create function public.encheck_mfa_access_allowed() returns boolean language sql stable as $$select current_setting('app.mfa',true) = 'yes'$$; create schema auth;
    grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('app.user_id',true),'')::uuid$$;
    create function public.encheck_est_super_admin() returns boolean language sql stable as $$select current_setting('app.super',true)='yes'$$;
    create table public.encheck_socle_sources(id uuid primary key);
    insert into public.encheck_socle_sources values ('${source}');`)
  await db.exec(readFileSync(new URL('../../../supabase/migrations/20261230110000_conventions_referentiel_prepare.sql', import.meta.url),'utf8'))
})
afterAll(async () => db.close())
describe('référentiel documentaire préparé', () => {
  let texte, version, regle
  it('enregistre texte, version, clause et avis attribué côté serveur', async () => {
    await identity(true)
    texte = (await db.query(`insert into public.convention_textes(pays_code,titre,champ) values ('BJ','Convention','Champ à vérifier') returning *`)).rows[0]
    version = (await db.query(`insert into public.convention_versions(texte_id,source_id,libelle,fin_statut,limites) values ($1,$2,'Transcription','inconnue','Avenants à vérifier') returning *`,[texte.id,source])).rows[0]
    regle = (await db.query(`insert into public.convention_regles_documentaires(version_id,contexte,articles,description,limites) values ($1,'primes','65','Ancienneté','À vérifier') returning *`,[version.id])).rows[0]
    const avis = (await db.query(`insert into public.convention_examens(regle_id,nature,decision,justification) values ($1,'documentaire','a_revoir','Copie signée absente') returning *`,[regle.id])).rows[0]
    expect(avis.examine_par).toBe(user)
    expect(version.fin).toBeNull()
  })
  it('interdit écriture directe des acteurs et altération de l’historique', async () => {
    await identity(true)
    await expect(db.query(`insert into public.convention_examens(regle_id,nature,decision,justification,examine_par) values ($1,'juridique','validee','test',$2)`,[regle.id,user])).rejects.toThrow()
    await expect(db.query('update public.convention_examens set decision = $1',['validee'])).rejects.toThrow()
    await expect(db.query('delete from public.convention_regles_documentaires')).rejects.toThrow()
  })
  it('bloque la lecture et l’écriture si la garde MFA refuse la session', async () => {
    await identity(true)
    await db.exec(`set app.mfa = 'no'`)
    expect((await db.query('select * from public.convention_textes')).rows).toHaveLength(0)
    await expect(db.query(`insert into public.convention_textes(pays_code,titre,champ) values ('BJ','Test','Test')`)).rejects.toThrow()
  })
  it('bloque les comptes non super-admin et les sources inexistantes', async () => {
    await identity(false)
    expect((await db.query('select * from public.convention_textes')).rows).toHaveLength(0)
    await expect(db.query(`insert into public.convention_textes(pays_code,titre,champ) values ('BJ','Test','Test')`)).rejects.toThrow()
    await identity(true)
    await expect(db.query(`insert into public.convention_versions(texte_id,source_id,libelle,fin_statut,limites) values ($1,$2,'Test','inconnue','Test')`,[texte.id,'30000000-0000-4000-8000-000000000002'])).rejects.toThrow()
    await expect(db.query(`insert into public.convention_versions(texte_id,source_id,libelle,fin_statut,limites) values ($1,$2,'Test','connue','Test')`,[texte.id,source])).rejects.toThrow()
  })
})


it('charge le premier inventaire dans une base locale éphémère sans le déclarer validé', async () => {
  await identity(true)
  // La table du socle est simulée : chaque source reçoit ici un identifiant
  // local ; aucune correspondance avec une source de production n'est présumée.
  const sources = new Map()
  await db.exec('reset role')
  for (const sourceItem of sourcesConventions) {
    const id = crypto.randomUUID()
    await db.query('insert into public.encheck_socle_sources(id) values ($1)', [id])
    sources.set(sourceItem.id, id)
  }
  await identity(true)
  const versions = new Map()
  for (const item of versionsConventions) {
    const texte = (await db.query(
      'insert into public.convention_textes(pays_code,titre,champ) values ($1,$2,$3) returning id',
      [item.pays, item.titre, item.champ],
    )).rows[0]
    const sourceItem = sourcesConventions.find((candidate) => candidate.id === item.sourceId)
    expect(sourceItem?.pays).toBe(item.pays)
    const version = (await db.query(
      'insert into public.convention_versions(texte_id,source_id,libelle,debut,fin,fin_statut,limites) values ($1,$2,$3,$4,$5,$6,$7) returning id',
      [texte.id, sources.get(item.sourceId), item.version, item.debut, item.fin, item.finStatut, sourceItem.limites],
    )).rows[0]
    versions.set(item.id, version.id)
  }
  for (const item of reperesConventions) {
    expect(item.etat).toBe('a_verifier')
    await db.query(
      'insert into public.convention_regles_documentaires(version_id,contexte,articles,description,limites) values ($1,$2,$3,$4,$5)',
      [versions.get(item.versionId), item.contexte, item.articles, item.note, 'Repère documentaire à vérifier ; aucune validation ni applicabilité établie.'],
    )
  }
  const result = await db.query(`select
    (select count(*)::int from public.convention_versions where id = any($1::uuid[])) as versions,
    (select count(*)::int from public.convention_regles_documentaires where version_id = any($1::uuid[])) as reperes,
    (select count(*)::int from public.convention_examens e join public.convention_regles_documentaires r on r.id=e.regle_id where r.version_id = any($1::uuid[])) as avis`, [[...versions.values()]])
  expect(result.rows[0]).toEqual({ versions: versionsConventions.length, reperes: reperesConventions.length, avis: 0 })
})
