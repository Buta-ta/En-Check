import { beforeEach, afterEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { sourcesConventions, versionsConventions, reperesConventions } from '../../lib/referentielConventions'

let db
const user = '20000000-0000-4000-8000-000000000001'
const s1 = '30000000-0000-4000-8000-000000000001'
const s2 = '30000000-0000-4000-8000-000000000002'
async function identity(superAdmin = true, mfa = true) {
  await db.exec(`reset role; set app.uid='${user}'; set app.super='${superAdmin ? 'yes' : 'no'}'; set app.mfa='${mfa ? 'yes' : 'no'}'; set role authenticated`)
}
async function importer(a = s1, b = s2) {
  return db.query('select public.encheck_import_conventions_bj_premier_lot($1,$2) as statut', [a, b])
}
beforeEach(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated; create schema auth;
    grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('app.uid',true),'')::uuid$$;
    create function public.encheck_est_super_admin() returns boolean language sql stable as $$select current_setting('app.super',true)='yes'$$;
    create function public.encheck_mfa_access_allowed() returns boolean language sql stable as $$select current_setting('app.mfa',true)='yes'$$;
    create table public.encheck_socle_sources(id uuid primary key, pays_code text, nature text, url text);`)
  await db.query("insert into public.encheck_socle_sources values ($1,'BJ','CONVENTION',$2),($3,'BJ','CONVENTION',$4)", [s1, sourcesConventions[0].url, s2, sourcesConventions[1].url])
  for (const file of ['20261230110000_conventions_referentiel_prepare.sql', '20261230120000_conventions_import_premier_lot_prepare.sql']) {
    await db.exec(readFileSync(new URL(`../../../supabase/migrations/${file}`, import.meta.url), 'utf8'))
  }
})
afterEach(async () => db.close())

describe('import préparatoire du référentiel', () => {
  it('importe atomiquement, attribue l’acteur et réessaie sans doublon', async () => {
    await identity()
    expect((await importer()).rows[0].statut).toBe('importe')
    expect((await importer()).rows[0].statut).toBe('deja_importe')
    await expect(importer(s2, s1)).rejects.toThrow('autres sources')
    const versions = (await db.query('select libelle, fin, fin_statut from public.convention_versions')).rows
    const reperes = (await db.query('select contexte, articles, description from public.convention_regles_documentaires')).rows
    expect(versions).toHaveLength(versionsConventions.length)
    expect(versions.every((v) => v.fin === null && v.fin_statut === 'inconnue')).toBe(true)
    expect(reperes).toHaveLength(reperesConventions.length)
    for (const r of reperesConventions) expect(reperes).toContainEqual({ contexte: r.contexte, articles: r.articles, description: r.note })
    expect((await db.query('select * from public.convention_examens')).rows).toHaveLength(0)
    expect((await db.query('select importe_par from public.convention_imports_preparatoires')).rows[0].importe_par).toBe(user)
    await expect(db.query("insert into public.convention_imports_preparatoires(cle,source_generale,source_absu,texte_general,texte_absu) values ('x',$1,$2,$1,$2)", [s1,s2])).rejects.toThrow()
  })
  it('refuse le compte sans droit, la session MFA refusée et les mauvaises sources', async () => {
    await identity(false)
    await expect(importer()).rejects.toThrow('Accès refusé')
    await identity(true, false)
    await expect(importer()).rejects.toThrow('Accès refusé')
    await identity()
    await expect(importer(s2,s1)).rejects.toThrow('Sources du socle')
    expect((await db.query('select * from public.convention_textes')).rows).toHaveLength(0)
  })
  it('refuse un texte potentiellement préexistant sans créer de lot partiel', async () => {
    await identity()
    await db.query("insert into public.convention_textes(pays_code,titre,champ) values ('BJ','Convention collective générale du travail','À vérifier')")
    await expect(importer()).rejects.toThrow('rapprochement manuel')
    expect((await db.query('select * from public.convention_versions')).rows).toHaveLength(0)
    expect((await db.query('select * from public.convention_imports_preparatoires')).rows).toHaveLength(0)
  })
  it('annule toutes les écritures si une insertion intermédiaire échoue', async () => {
    await db.exec(`create function public.refuser_repere_test() returns trigger language plpgsql as $$begin raise exception 'échec simulé'; end;$$;
      create trigger refuser_repere before insert on public.convention_regles_documentaires for each row execute function public.refuser_repere_test();`)
    await identity()
    await expect(importer()).rejects.toThrow('échec simulé')
    for (const table of ['convention_textes', 'convention_versions', 'convention_regles_documentaires', 'convention_imports_preparatoires']) {
      expect((await db.query(`select * from public.${table}`)).rows).toHaveLength(0)
    }
  })

})
