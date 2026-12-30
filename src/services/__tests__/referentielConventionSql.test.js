import { beforeAll, afterAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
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
