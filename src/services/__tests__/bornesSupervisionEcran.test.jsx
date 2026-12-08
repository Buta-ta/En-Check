// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════
// 📟 L'ÉCRAN DE SUPERVISION, MONTÉ POUR DE VRAI
//
// Un module testé ne prouve pas que l'écran s'en sert. On monte donc le
// panneau avec la VRAIE réponse de `encheck_bornes_etat` et on lit ce que
// le patron voit : une ligne par tablette, les alertes en tête, et le mot
// « non vérifiée » là où le serveur n'a rien dit.
// ═══════════════════════════════════════════════════════════

import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import BornesSupervision, { RYTHME_LECTURE_MS } from '../../components/bornes/BornesSupervision'

const mock = vi.hoisted(() => ({ rpc: vi.fn() }))

vi.mock('../../lib/supabase', () => ({
  supabase: { rpc: mock.rpc },
}))

const MAINTENANT = new Date('2026-12-07T12:00:00Z')

//  La vraie réponse du serveur pour EN-NOUS, plus deux cas d'alerte.
const BORNE_VIDE = {
  device_id: 'Borne En-Nous',
  cree_le: '2026-11-07T11:07:39.909092+00:00',
  expire_le: '2026-12-20T11:07:39.475+00:00',
  revoque_le: null,
  dernier_heartbeat: null,
  version_app: null,
  derniere_synchro: null,
  batterie_pct: null,
  en_ligne: false,
}
const BORNE_EXPIREE = {
  ...BORNE_VIDE,
  device_id: 'Tablette entrée',
  expire_le: '2026-12-06T09:00:00+00:00',
  en_ligne: false,
}
const BORNE_BIENTOT = {
  ...BORNE_VIDE,
  device_id: 'Tablette atelier',
  expire_le: '2026-12-08T06:00:00+00:00',
  dernier_heartbeat: '2026-12-07T11:59:30+00:00', // elle vient de parler
  en_ligne: true,
  version_app: '2.4.1',
  batterie_pct: 82,
  derniere_synchro: '2026-12-07T11:58:00+00:00',
}
const BORNE_REVOQUEE = {
  ...BORNE_VIDE,
  device_id: 'Tablette partie',
  revoque_le: '2026-12-01T10:00:00+00:00',
  expire_le: '2026-12-02T10:00:00+00:00',
}

let hote, racine

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.resetAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(MAINTENANT)
  hote = document.createElement('div')
  document.body.append(hote)
  racine = createRoot(hote)
})

afterEach(async () => {
  await act(async () => racine.unmount())
  hote.remove()
  vi.useRealTimers()
})

async function monter(reponse, props = {}) {
  mock.rpc.mockResolvedValue({ data: reponse, error: null })
  await act(async () => {
    racine.render(<BornesSupervision enterpriseId="ent-ennous" enterpriseNom="EN-NOUS" {...props} />)
  })
  //  la promesse de lecture doit se résoudre avant qu'on lise le DOM
  await act(async () => { await Promise.resolve() })
}

const texte = () => hote.textContent

describe('la supervision s’affiche', () => {
  it('une ligne par tablette, avec les sept colonnes du brief et le lien', async () => {
    //  ⚠️ HUIT, ET LA HUITIÈME EST UNE CORRECTION. Les sept colonnes du
    //  brief ne disaient pas si « Révoquer » couperait le pointage — le
    //  7 décembre, il ne le coupait pas. Une colonne qui ne promet rien
    //  de plus qu'elle ne fait vaut mieux qu'un bouton qui promet trop.
    await monter({ ok: true, bornes: [BORNE_VIDE, BORNE_BIENTOT] })

    const entetes = [...hote.querySelectorAll('th')].map((t) => t.textContent.trim())
    expect(entetes).toEqual([
      'Borne', 'État', 'En ligne', 'Version', 'Batterie',
      'Dernière synchro', 'Fin de bail', 'Pointages après révocation',
    ])

    const lignes = hote.querySelectorAll('tbody tr')
    expect(lignes).toHaveLength(2)
    expect(lignes[0].textContent).toContain('Borne En-Nous')
    expect(lignes[1].textContent).toContain('Tablette atelier')
  })

  it('écrit « non vérifiée » et « non rapportée » au lieu d’inventer', async () => {
    await monter({ ok: true, bornes: [BORNE_VIDE] })
    expect(texte()).toContain('non rapportée')
    expect(texte()).toContain('non vérifiée')
    expect(texte()).toContain('jamais rapportée')
    //  ⚠️ Ni « 0 % », ni une date de 1970
    expect(texte()).not.toContain('0 %')
    expect(texte()).not.toContain('1970')
  })

  it('allume « En ligne » seulement quand le serveur le dit', async () => {
    await monter({ ok: true, bornes: [BORNE_BIENTOT, BORNE_VIDE] })
    const enLigne = hote.querySelectorAll('.cp-borne-ligne--en-ligne')
    expect(enLigne).toHaveLength(1)
    expect(enLigne[0].textContent).toContain('En ligne')
    //  La seconde n'a JAMAIS parlé : elle est « muette », pas « hors ligne ».
    expect(hote.querySelectorAll('.cp-borne-ligne--muette')).toHaveLength(1)
    expect(hote.querySelectorAll('.cp-borne-ligne--hors-ligne')).toHaveLength(0)
  })

  it('donne le compte des bornes et des présentes', async () => {
    await monter({ ok: true, bornes: [BORNE_BIENTOT, BORNE_VIDE, BORNE_REVOQUEE] })
    const compte = hote.querySelector('.cp-bornes-compte').textContent
    expect(compte).toContain('3 bornes')
    expect(compte).toContain('1')
    expect(compte).toContain('en ligne')
  })
})

describe('les alertes passent devant', () => {
  it('rouge pour le bail expiré, orange pour celui qui expire', async () => {
    await monter({ ok: true, bornes: [BORNE_EXPIREE, BORNE_BIENTOT] })

    //  Deux alertes de bail. BORNE_VIDE est écartée d'ici exprès : elle n'a
    //  jamais parlé, elle relève de « jamais connectée », pas du bail.
    const alertes = [...hote.querySelectorAll('.cp-borne-alerte')]
    const libelles = alertes.map((a) => a.textContent)
    //  La plus grave d'abord : le bail expiré, puis le bail qui court.
    expect(libelles[0]).toContain('Bail expiré')
    expect(alertes[0].className).toContain('erreur')
    expect(libelles[1]).toContain('Bail expire dans moins de 24 h')
    expect(alertes[1].className).toContain('attention')
    //  Et la troisième : BORNE_EXPIREE n'a jamais parlé non plus. Deux
    //  informations justes sur la même borne, deux mots différents.
    expect(libelles[2]).toContain('Jamais connectée')

    //  ⚠️ Elles vivent AVANT le tableau dans le document : le patron doit
    //  les voir sans faire défiler.
    const tableau = hote.querySelector('.cp-bornes-tableau')
    expect(alertes[0].compareDocumentPosition(tableau))
      .toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('une borne jamais branchée est annoncée en toutes lettres', async () => {
    //  Le cas exact de la base le 7/12 : aucune borne n'a jamais parlé.
    //  L'écran doit le dire en tête, pas laisser croire à un parc vivant
    //  dont tout serait simplement « hors ligne ».
    await monter({ ok: true, bornes: [BORNE_VIDE] })
    const alertes = [...hote.querySelectorAll('.cp-borne-alerte')]
    //  ⚠️ DEUX ALERTES, ET C'EST VOULU. La seconde est celle qui manquait
    //  le 7 décembre : cette borne n'a aucun appareil rattaché, donc la
    //  révoquer ne coupera PAS son pointage. Elle n'est pas seulement
    //  muette — elle est un bouton qui ne fait rien.
    expect(alertes).toHaveLength(2)
    expect(alertes[0].textContent).toContain('Jamais connectée')
    expect(alertes[0].textContent).toContain('Borne En-Nous')
    expect(alertes[1].textContent).toContain('Révoquer ne coupera pas le pointage')
    expect(texte()).toContain('muette')
  })

  it('une borne révoquée ne déclenche pas d’alerte', async () => {
    await monter({ ok: true, bornes: [BORNE_REVOQUEE] })
    expect(hote.querySelectorAll('.cp-borne-alerte')).toHaveLength(0)
    //  mais son état est bien écrit
    expect(hote.querySelector('.cp-borne-etat').textContent).toBe('Révoquée')
  })
})

describe('les cas où l’écran ne sait pas', () => {
  it('une lecture en panne ne se déguise pas en « aucune borne »', async () => {
    mock.rpc.mockResolvedValue({ data: null, error: { message: 'boom' } })
    await act(async () => {
      racine.render(<BornesSupervision enterpriseId="ent-ennous" />)
    })
    await act(async () => { await Promise.resolve() })

    expect(texte()).toContain('n’a pas pu être lue')
    expect(texte()).toContain('Ce n’est pas « aucune borne »')
    expect(texte()).not.toContain('Aucune borne autorisée')
    //  et aucun tableau vide qui laisserait croire à une lecture réussie
    expect(hote.querySelector('table')).toBeNull()
  })

  it('une réponse refusée par les droits est aussi une panne de lecture', async () => {
    await monter({ ok: false, message: 'Acces non autorise a cette entreprise.' })
    expect(texte()).toContain('n’a pas pu être lue')
  })

  it('une liste vide, elle, dit vraiment « aucune borne »', async () => {
    await monter({ ok: true, bornes: [] })
    expect(texte()).toContain('Aucune borne autorisée pour cette entreprise')
    expect(texte()).not.toContain('n’a pas pu être lue')
  })

  it('sans entreprise sélectionnée, l’écran le dit au lieu d’appeler le serveur', async () => {
    await monter({ ok: true, bornes: [] }, { enterpriseId: null })
    expect(texte()).toContain('Aucune entreprise n’est sélectionnée')
    expect(mock.rpc).not.toHaveBeenCalled()
  })
})

describe('le contrat de sécurité et de juste parole', () => {
  it('ne montre jamais de secret, même si la réponse en contenait', async () => {
    //  Le serveur ne les rend pas ; si un jour il le faisait, l'écran ne
    //  doit pas les peindre.
    await monter({
      ok: true,
      bornes: [{ ...BORNE_VIDE, secret_hash: '$2b$12$grainesale', secret: 'clair-123' }],
    })
    expect(hote.innerHTML).not.toContain('$2b$12$')
    expect(texte()).not.toContain('clair-123')
  })

  it('dit qu’il ne fait que lire, et où se font les gestes', async () => {
    await monter({ ok: true, bornes: [BORNE_VIDE] })
    expect(texte()).toContain('Cet écran lit seulement')
    expect(texte()).toContain('double authentification')
    expect(texte()).toContain('Aucun secret ni empreinte de jeton')
  })

  it('appelle la fonction du brief, avec l’entreprise demandée', async () => {
    await monter({ ok: true, bornes: [] })
    expect(mock.rpc).toHaveBeenCalledWith('encheck_bornes_etat', {
      p_enterprise_id: 'ent-ennous',
    })
  })
})

// ═══════════════════════════════════════════════════════════
// 8. LE RYTHME — un écran de supervision qui ne vieillit pas
// ═══════════════════════════════════════════════════════════

describe('8. le rafraîchissement', () => {
  it('se relit tout seul, sans qu’on touche à rien', async () => {
    //  ⚠️ Le défaut d'origine : une seule lecture au montage. L'écran
    //  pouvait afficher un vert de la veille avec l'autorité d'un état
    //  vivant. Ici, le temps passe et la lecture se répète.
    await monter({ ok: true, bornes: [BORNE_BIENTOT] })
    expect(mock.rpc).toHaveBeenCalledTimes(1)

    await act(async () => { vi.advanceTimersByTime(RYTHME_LECTURE_MS) })
    await act(async () => { await Promise.resolve() })
    expect(mock.rpc).toHaveBeenCalledTimes(2)

    await act(async () => { vi.advanceTimersByTime(RYTHME_LECTURE_MS) })
    await act(async () => { await Promise.resolve() })
    expect(mock.rpc).toHaveBeenCalledTimes(3)
  })

  it('se tait quand l’onglet est en arrière-plan', async () => {
    //  Une tablette laissée ouverte toute la nuit n'a aucune raison
    //  d'interroger la base pour un écran que personne ne regarde.
    await monter({ ok: true, bornes: [BORNE_BIENTOT] })
    expect(mock.rpc).toHaveBeenCalledTimes(1)

    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })

    await act(async () => { vi.advanceTimersByTime(RYTHME_LECTURE_MS * 3) })
    await act(async () => { await Promise.resolve() })
    expect(mock.rpc).toHaveBeenCalledTimes(1)

    Object.defineProperty(document, 'hidden', { value: false, configurable: true })
  })

  it('relit sur-le-champ au retour sur l’onglet', async () => {
    //  Sans cela, l'écran afficherait l'état d'il y a six heures pendant
    //  encore trente secondes — et sans le dire.
    await monter({ ok: true, bornes: [BORNE_BIENTOT] })
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(mock.rpc).toHaveBeenCalledTimes(1)

    Object.defineProperty(document, 'hidden', { value: false, configurable: true })
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
    await act(async () => { await Promise.resolve() })
    expect(mock.rpc).toHaveBeenCalledTimes(2)
  })

  it('dit de quand date ce qu’il montre, et son rythme', async () => {
    //  Un écran de supervision qui ne dit pas sa fraîcheur demande une
    //  confiance qu'il ne peut pas justifier.
    await monter({ ok: true, bornes: [BORNE_BIENTOT] })
    const fraicheur = hote.querySelector('.cp-bornes-fraicheur')
    expect(fraicheur).not.toBeNull()
    expect(fraicheur.textContent).toContain('Lu à')
    expect(fraicheur.textContent).toContain(`${RYTHME_LECTURE_MS / 1000} s`)
  })

  it('nomme la veille au lieu de laisser croire à une lecture figée', async () => {
    await monter({ ok: true, bornes: [BORNE_BIENTOT] })
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(hote.querySelector('.cp-bornes-fraicheur').textContent).toContain('en pause')
    Object.defineProperty(document, 'hidden', { value: false, configurable: true })
  })

  it('garde l’heure même quand la lecture échoue', async () => {
    //  « dernière lecture à 14 h 02, en échec » vaut mieux que rien.
    await monter({ ok: true, bornes: [] })
    //  La lecture suivante échoue : l'heure doit rester, et l'échec se lire.
    mock.rpc.mockResolvedValue({ data: null, error: new Error('réseau') })
    await act(async () => { vi.advanceTimersByTime(RYTHME_LECTURE_MS) })
    await act(async () => { await Promise.resolve() })
    expect(hote.querySelector('.cp-bornes-fraicheur').textContent).toContain('Lu à')
    expect(texte()).toContain('lecture impossible')
  })
})
