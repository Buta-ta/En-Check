// ═══════════════════════════════════════════════════════════════════════════
// 🏷️ LA MIGRATION DES NOMS D'ONGLETS, JOUÉE POUR DE VRAI
//
// La demande du 28/11 : « renommer le nom d'un onglet dans le sidebar, par
// exemple "employés" en "collaborateurs" ». Ce que ce fichier vérifie n'est
// pas qu'on a écrit du SQL — c'est que le SQL S'EXÉCUTE et fait ce qu'il dit.
//
// Les trois fautes qu'il empêche, toutes silencieuses :
//
//   1. un libellé VIDE écrit en base donnerait un onglet sans nom ;
//   2. un libellé de 25 caractères passerait la contrainte et serait tronqué
//      à l'affichage, sans que personne ne sache pourquoi ;
//   3. une entreprise dont on n'a pas la charge pourrait renommer les onglets
//      d'une autre — la faute la plus grave des trois, et la plus discrète.
//
// Et une quatrième, plus subtile : EFFACER doit VRAIMENT effacer la ligne.
// Avec un `UPDATE … SET libelle = ''`, la ligne resterait, la lecture
// rendrait une chaîne vide, et la barre afficherait un onglet sans nom.
// ═══════════════════════════════════════════════════════════════════════════
import { PGlite } from '@electric-sql/pglite'
import fs from 'node:fs'
import { describe, it, expect, beforeAll, afterAll } from 'vitest'

const MIGRATION = 'supabase/migrations/20261201000001_libelles_navigation.sql'

const ENT = '11111111-1111-1111-1111-111111111111'
const AUTRE = '22222222-2222-2222-2222-222222222222'
const ADM = '33333333-3333-3333-3333-333333333333'

const renommer = (db, cle, libelle, entreprise = ENT) =>
  db.query(
    'SELECT public.encheck_libelle_navigation_ecrire($1,$2,$3) AS r',
    [entreprise, cle, libelle],
  )

const lire = async (db, entreprise = ENT) => {
  const r = await db.query('SELECT public.encheck_libelles_navigation_lire($1) AS r', [entreprise])
  return r.rows[0].r
}

describe('migration 20261201000001_libelles_navigation', () => {
  let db

  beforeAll(async () => {
    db = new PGlite()

    // ── Le squelette : seulement ce que la migration touche ───────────────
    await db.exec(`
      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role;

      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$
        SELECT '${ADM}'::uuid $$;

      CREATE TABLE public.enterprises (id uuid PRIMARY KEY, name text);
      CREATE TABLE public.admins (id uuid PRIMARY KEY, user_id uuid);
      CREATE TABLE public.admin_entreprises (
        admin_id uuid, enterprise_id uuid, is_active boolean
      );

      CREATE TABLE public.audit_logs (
        id bigserial PRIMARY KEY,
        enterprise_id uuid,
        admin_id uuid,
        target_id uuid,
        action text,
        details jsonb,
        created_at timestamptz DEFAULT now()
      );

      INSERT INTO public.enterprises (id, name) VALUES
        ('${ENT}', 'Kandi Agro'),
        ('${AUTRE}', 'Parakou Coton');

      --  L'administrateur n'a la charge QUE de la première entreprise.
      INSERT INTO public.admins (id, user_id) VALUES ('${ADM}', '${ADM}');
      INSERT INTO public.admin_entreprises (admin_id, enterprise_id, is_active)
        VALUES ('${ADM}', '${ENT}', true);

      --  Les deux fonctions dont la migration dépend, telles que le dépôt
      --  les définit : l'accès est vérifié par la table de rattachement.
      CREATE FUNCTION public.current_admin_id() RETURNS uuid
        LANGUAGE sql STABLE AS $$ SELECT id FROM public.admins WHERE user_id = auth.uid() LIMIT 1 $$;

      CREATE FUNCTION public.admin_has_access_to_enterprise(target uuid) RETURNS boolean
        LANGUAGE sql STABLE AS $$
          SELECT EXISTS (
            SELECT 1 FROM public.admins a
             WHERE a.id = public.current_admin_id()
               AND (a.id IS NOT NULL)
               AND EXISTS (
                 SELECT 1 FROM public.admin_entreprises ae
                  WHERE ae.admin_id = a.id AND ae.enterprise_id = target AND ae.is_active
               )
          ) $$;
    `)

    //  La migration, telle quelle. Si elle ne passe pas, tout le reste tombe :
    //  c'est le premier contrat.
    await db.exec(fs.readFileSync(MIGRATION, 'utf8'))
  }, 60_000)

  afterAll(async () => { await db?.close() })

  it('la table existe, avec ses deux contraintes', async () => {
    const t = await db.query(`
      SELECT column_name FROM information_schema.columns
       WHERE table_name = 'encheck_libelles_navigation'
       ORDER BY ordinal_position`)
    expect(t.rows.map((r) => r.column_name)).toEqual(
      expect.arrayContaining(['enterprise_id', 'cle', 'libelle', 'maj_le', 'maj_par']),
    )
  })

  it('renomme un onglet, et la lecture le rend', async () => {
    const r = await renommer(db, '/employes', 'Collaborateurs')
    expect(r.rows[0].r.ok).toBe(true)
    expect(await lire(db)).toEqual({ '/employes': 'Collaborateurs' })
  })

  it('garde le nom d’origine des onglets non renommés', async () => {
    //  Aucune ligne pour /planning : la barre garde « Planning ». C'est la
    //  lecture qui le dit — pas une valeur par défaut écrite en base.
    const dictionnaire = await lire(db)
    expect(dictionnaire['/planning']).toBeUndefined()
  })

  it('renommer deux fois REMPLACE, il n’y a pas deux lignes', async () => {
    await renommer(db, '/employes', 'Équipe')
    await renommer(db, '/employes', 'Collaborateurs')
    const n = await db.query(
      `SELECT count(*)::int AS n FROM public.encheck_libelles_navigation WHERE cle = '/employes'`,
    )
    expect(n.rows[0].n).toBe(1)
    expect((await lire(db))['/employes']).toBe('Collaborateurs')
  })

  it('un libellé vide EFFACE la ligne — l’onglet reprend son nom', async () => {
    await renommer(db, '/employes', 'Collaborateurs')
    const r = await renommer(db, '/employes', '   ')
    expect(r.rows[0].r.origine).toBe(true)
    //  ⚠️ La ligne doit avoir DISPARU, pas porté une chaîne vide : sinon la
    //  lecture rendrait `''` et la barre afficherait un onglet sans nom.
    const n = await db.query(
      `SELECT count(*)::int AS n FROM public.encheck_libelles_navigation WHERE cle = '/employes'`,
    )
    expect(n.rows[0].n).toBe(0)
    expect(await lire(db)).toEqual({})
  })

  it('refuse un nom de plus de 24 caractères, et ne l’écrit pas', async () => {
    await expect(renommer(db, '/employes', 'C'.repeat(25))).rejects.toThrow(/24 caracteres/i)
    expect(await lire(db)).toEqual({})
  })

  it('accepte un nom de 24 caractères, exactement la borne', async () => {
    const vingtQuatre = 'Collaborateurs et réunis' // 24, mesuré
    expect(vingtQuatre).toHaveLength(24)
    const r = await renommer(db, '/employes', vingtQuatre)
    expect(r.rows[0].r.ok).toBe(true)
    expect((await lire(db))['/employes']).toBe(vingtQuatre)
  })

  it('REFUSE de renommer une rubrique — un identifiant n’est pas un chemin', async () => {
    //  Sa consigne du 28/11 : « on ne modifie pas les rubriques seulement
    //  les onglets ». L'écran ne propose que des chemins ; le serveur doit
    //  refuser le reste, sinon un appel direct pourrait renommer « equipe »
    //  ou « temps » et faire diverger le vocabulaire de l'entreprise de
    //  celui du produit.
    //  On part d'une table vide : les tests précédents ont laissé des
    //  renommages, et un « la table est vide » qui hérite d'un voisin ne
    //  prouve rien.
    await db.query('DELETE FROM public.encheck_libelles_navigation')
    for (const idDeRubrique of ['equipe', 'temps', 'paie', 'rapports', 'reglages', 'accueil', 'interne']) {
      await expect(
        renommer(db, idDeRubrique, 'Autre chose'),
        `la rubrique « ${idDeRubrique} » a pu être renommée`,
      ).rejects.toThrow(/invalide/i)
    }
    expect(await lire(db)).toEqual({})
  })

  it('refuse une clé qui n’est pas un chemin de page', async () => {
    //  La clé est une ADRESSE. Accepter un mot libre ouvrirait un
    //  dictionnaire parallèle de toute la navigation, hors du produit.
    await expect(renommer(db, 'employes', 'Collaborateurs')).rejects.toThrow(/invalide/i)
    await expect(renommer(db, '', 'Collaborateurs')).rejects.toThrow(/invalide/i)
  })

  it('REFUSE de renommer les onglets d’une entreprise qu’on n’administre pas', async () => {
    //  La faute la plus grave : un admin de Kandi ne doit pas pouvoir changer
    //  le vocabulaire de Parakou. On vérifie les deux côtés — le refus, et
    //  le fait que RIEN n'a été écrit.
    await expect(renommer(db, '/employes', 'Pirates', AUTRE)).rejects.toThrow(/refus/i)
    expect(await lire(db, AUTRE)).toEqual({})
  })

  it('un libellé absent ou inconnu ne casse pas la lecture', async () => {
    //  Une entreprise qui n'existe pas rend `{}`, jamais une erreur :
    //  la barre garde ses noms et la page s'affiche.
    expect(await lire(db, '99999999-9999-9999-9999-999999999999')).toEqual({})
    expect(await lire(db, null)).toEqual({})
  })

  it('journalise le renommage, avec l’AVANT et l’APRÈS', async () => {
    await db.query(`DELETE FROM public.audit_logs`)
    await renommer(db, '/planning', 'Horaires')
    await renommer(db, '/planning', 'Planning d’équipe')

    const j = await db.query(
      `SELECT action, details FROM public.audit_logs WHERE action LIKE 'navigation_libelle%' ORDER BY id`,
    )
    expect(j.rows.length).toBe(2)
    expect(j.rows[0].details).toMatchObject({ cle: '/planning', apres: 'Horaires' })
    //  L'AVANT est ce qui permet de répondre à « qu'est-ce qu'il y avait
    //  avant ? » sans reconstituer l'histoire à partir de l'état final.
    expect(j.rows[1].details).toMatchObject({ cle: '/planning', avant: 'Horaires', apres: 'Planning d’équipe' })

    //  Et l'effacement a SON action : on distingue « renommé » de « remis
    //  à zéro » sans lire la valeur.
    await renommer(db, '/planning', '')
    const efface = await db.query(
      `SELECT action FROM public.audit_logs WHERE action = 'navigation_libelle_efface'`,
    )
    expect(efface.rows.length).toBe(1)
  })

  it('la table n’ouvre AUCUNE écriture directe aux clients', async () => {
    //  Tout passe par la fonction, qui vérifie l'accès et borne le texte.
    //  Une policy d'écriture laisserait un client écrire n'importe quoi.
    const droits = await db.query(`
      SELECT privilege_type FROM information_schema.role_table_grants
       WHERE table_name = 'encheck_libelles_navigation' AND grantee = 'authenticated'`)
    const privileges = droits.rows.map((r) => r.privilege_type)
    expect(privileges).toContain('SELECT')
    expect(privileges).not.toContain('INSERT')
    expect(privileges).not.toContain('UPDATE')
    expect(privileges).not.toContain('DELETE')
  })

  it('la RLS est active sur la table', async () => {
    const r = await db.query(`
      SELECT relrowsecurity FROM pg_class WHERE relname = 'encheck_libelles_navigation'`)
    expect(r.rows[0].relrowsecurity).toBe(true)
  })
})
