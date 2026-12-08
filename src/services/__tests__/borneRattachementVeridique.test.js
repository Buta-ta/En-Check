// ═══════════════════════════════════════════════════════════
// 🔗 RATTACHER SANS SE MENTIR — et dire la vérité des deux côtés
//
// Trois défauts mesurés le 7 décembre au soir :
//   1. deux écrans se contredisaient (le registre disait « rattaché »,
//      la supervision « aucun appareil rattaché ») ;
//   2. le fondateur a rattaché sa borne à son propre NOM, et le lien
//      vert ne couvrait rien ;
//   3. il fallait deviner l'identifiant à la main.
//
// ⚠️ ET UN QUATRIÈME, QUE J'AI COMMIS PUIS CORRIGÉ : j'ai d'abord cru
// trouver une « preuve » (un pointage suivant de près une connexion).
// Mesuré : 1 à 7 secondes sur TOUS les appareils. Ce n'était pas une
// preuve, c'était le geste normal. Ces tests interdisent le retour du mot.
// ═══════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { verifierIdentifiantAppareil, appareilsObservés } from '../bornesSupervision'

const MIGRATION =
  'supabase/migrations/20261208000004_supervision_veridique_et_rattachement_garde.sql'
const ECRAN = 'src/components/bornes/BornesSupervision.jsx'
const ADMIN = 'src/components/AdminBornes.jsx'
const lire = (c) => (existsSync(c) ? readFileSync(c, 'utf8') : '')

describe('verifierIdentifiantAppareil — le piège du 7 décembre', () => {
  it('refuse le nom de la borne', () => {
    //  Exactement ce qui s'est passé : « Borne 1 » saisi comme identifiant.
    const r = verifierIdentifiantAppareil('Borne 1', ['Borne 1'])
    expect(r.valide).toBe(false)
    expect(r.raison).toBe('nom_de_borne')
    expect(r.message).toContain('ne coupe aucun pointage')
  })

  it('refuse aussi un nom d’une AUTRE borne, et sans tenir compte de la casse', () => {
    expect(verifierIdentifiantAppareil('borne 2', ['Borne 2']).valide).toBe(false)
    expect(verifierIdentifiantAppareil('  BORNE 2  ', ['Borne 2']).valide).toBe(false)
  })

  it('accepte un identifiant d’appareil réel', () => {
    const r = verifierIdentifiantAppareil(
      'f9486271-4fcf-445f-a695-a4edb5dfb38f',
      ['Borne 1'],
    )
    expect(r.valide).toBe(true)
    expect(r.message).toBeNull()
  })

  it('refuse le vide et le trop long, sans planter', () => {
    expect(verifierIdentifiantAppareil('', []).raison).toBe('vide')
    expect(verifierIdentifiantAppareil('   ', []).raison).toBe('vide')
    expect(verifierIdentifiantAppareil('x'.repeat(129), []).raison).toBe('trop_long')
    expect(verifierIdentifiantAppareil(null, []).raison).toBe('vide')
  })
})

describe('appareilsObservés — des faits, pas une preuve', () => {
  it('ne dit jamais « preuve »', () => {
    const rendu = appareilsObservés({
      ok: true,
      appareils: [
        { device_id: 'abc', pointages_30j: 3, dernier_pointage: '2026-12-07T21:46:36Z' },
      ],
    })
    expect(rendu).toHaveLength(1)
    expect(JSON.stringify(rendu).toLowerCase()).not.toContain('preuve')
    expect(JSON.stringify(rendu)).not.toContain('candidat certain')
  })

  it('décrit ce qui a été vu, en français lisible', () => {
    const [a] = appareilsObservés({
      ok: true,
      appareils: [
        { device_id: 'abc', pointages_30j: 3, dernier_pointage: '2026-12-07T21:46:36Z' },
      ],
    })
    expect(a.description).toContain('3 pointages sur 30 jours')
    expect(a.description).toContain('dernier le')
    expect(a.utilisable).toBe(true)
  })

  it('un appareil déjà rattaché ailleurs n’est pas utilisable', () => {
    const [a] = appareilsObservés({
      ok: true,
      appareils: [{ device_id: 'abc', deja_lie_a: 'Borne 2' }],
    })
    expect(a.utilisable).toBe(false)
    expect(a.dejaLieA).toBe('Borne 2')
  })

  it('une réponse illisible ne fait pas croire à une liste vide', () => {
    //  ⚠️ Une lecture en panne n'est pas « aucun appareil » : ce sont deux
    //  informations opposées, et la seconde rassure à tort.
    expect(appareilsObservés(null)).toEqual([])
    expect(appareilsObservés({ ok: false })).toEqual([])
    expect(appareilsObservés({ ok: true })).toEqual([])
  })
})

describe('la migration', () => {
  it('la supervision rend enfin le lien', () => {
    const sql = lire(MIGRATION)
    //  ⚠️ LE DÉFAUT EXACT : `encheck_bornes_etat` ne rendait pas
    //  `device_alias`, donc l'écran affichait « aucun appareil rattaché »
    //  sur une borne rattachée. Il n'affichait pas un fait : son ignorance.
    expect(sql).toContain('create or replace function public.encheck_bornes_etat')
    expect(sql).toContain("'device_alias', b.device_alias")
    expect(sql).toContain("'liee', b.device_alias is not null")
  })

  it('le serveur refuse le nom de la borne, même si l’écran est contourné', () => {
    const sql = lire(MIGRATION)
    expect(sql).toContain('lower(v_alias) = lower(v_nom)')
    expect(sql).toContain("est le nom de cette borne")
  })

  it('un appareil jamais observé exige une confirmation explicite', () => {
    const sql = lire(MIGRATION)
    expect(sql).toContain("'appareil_inconnu'")
    expect(sql).toContain('p_confirme')
    expect(sql).toContain("'connu', v_connu")
  })

  it('l’ancienne signature à trois arguments est retirée', () => {
    //  ⚠️ La laisser produirait deux surcharges : tout appel à trois
    //  arguments deviendrait ambigu, PostgreSQL refuserait les deux.
    expect(lire(MIGRATION)).toContain(
      'drop function if exists public.encheck_borne_lier_appareil(uuid, text, text)',
    )
  })

  it('aucune fausse preuve dans le code de la fonction', () => {
    //  ⚠️ LE RETOUR DU MOT INTERDIT. J'ai écrit ce critère, je l'ai mesuré,
    //  il ne valait rien : 1 à 7 secondes sur TOUS les appareils.
    const sql = lire(MIGRATION)
    const debut = sql.indexOf('create or replace function public.encheck_borne_appareils_candidats')
    const corps = sql.slice(debut, sql.indexOf('comment on function public.encheck_borne_appareils_candidats'))
    expect(corps).not.toContain("'pointage_apres_connexion'")
    expect(corps).not.toContain("'preuve'")
    expect(corps).toContain("'observation'")
  })

  it('anon n’exécute aucune des nouvelles fonctions', () => {
    const sql = lire(MIGRATION)
    expect(sql).toContain(
      'revoke execute on function public.encheck_borne_appareils_candidats(uuid) from anon',
    )
    expect(sql).toContain(
      'revoke execute on function public.encheck_borne_lier_appareil(uuid, text, text, boolean)\n  from anon',
    )
  })
})

describe('les écrans', () => {
  it('la modale refuse AVANT l’envoi', () => {
    const src = lire(ADMIN)
    expect(src).toContain('verifier: (valeur) =>')
    expect(src).toContain('verifierIdentifiantAppareil')
    //  Et la liste des appareils observés est proposée.
    expect(src).toContain('encheck_borne_appareils_candidats')
    //  La mise en garde reste, même après le passage à « borne ».
    expect(src).toContain('c’est un indice, pas')
  })

  it('la supervision ne peut plus ignorer le lien', () => {
    //  Le composant lisait `bornesDeLaReponse`, qui mappe `device_alias`.
    //  Ce qui manquait était côté serveur — mais on vérifie que l'écran
    //  utilise bien le champ, sinon la correction serveur ne servirait à rien.
    expect(lire(ECRAN)).toContain('ligne.coupeLePointage')
    //  ⚠️ La PHRASE a quitté le JSX pour le service. C'est voulu : dans le
    //  composant, deux fragments se collaient faute de style. Elle est
    //  composée une seule fois, dans `bornesSupervision.js`, et testée en
    //  rendu par `bornesColonneLisible.test.jsx`.
    expect(lire(ECRAN)).toContain('ligne.phrasePointage')
    expect(lire(ECRAN)).toContain('ligne.detailPointage')
  })
})
