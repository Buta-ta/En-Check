// ═══════════════════════════════════════════════════════════
// 📟 LA SUPERVISION DES BORNES — ce que le serveur dit, et rien de plus
//
// Le brief de l'app de pointage tient en cinq règles. Ces tests les
// prennent une par une, avec les vraies réponses de
// `encheck_bornes_etat` :
//
//   1. une ligne par tablette, avec état, en ligne, version,
//      batterie, synchro et fin de bail ;
//   2. les alertes en tête : orange < 24 h, rouge expiré ;
//   3. une donnée vide s'écrit « non vérifiée », jamais supposée ;
//   4. « En ligne » vient du serveur, on ne le recalcule pas ;
//   5. aucun secret ni empreinte ne sort de l'écran.
// ═══════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import {
  ETATS,
  alertesDesBornes,
  bornesDeLaReponse,
  descriptionDeLaBorne,
  etatDeLaBorne,
  instant,
  ligneDeBorne,
} from '../bornesSupervision'

//  ⚠️ La VRAIE réponse du serveur, recopiée champ pour champ. Un test qui
//  invente sa forme ne prouve rien : c'est exactement la faute du 6/12 (des
//  `Map` de nombres là où l'application passait des `Set`).
const REPONSE_SERVEUR = {
  ok: true,
  bornes: [
    {
      device_id: 'Borne En-Nous',
      cree_le: '2026-11-07T11:07:39.909092+00:00',
      expire_le: '2026-12-07T11:07:39.475+00:00',
      revoque_le: null,
      dernier_heartbeat: null,
      version_app: null,
      derniere_synchro: null,
      batterie_pct: null,
      en_ligne: false,
    },
  ],
}

const MAINTENANT = new Date('2026-12-07T12:00:00Z')

describe('une ligne par tablette', () => {
  it('lit la réponse du serveur telle quelle', () => {
    const lignes = bornesDeLaReponse(REPONSE_SERVEUR)
    expect(lignes).toHaveLength(1)
    expect(lignes[0].deviceId).toBe('Borne En-Nous')
    expect(lignes[0].enLigne).toBe(false)
  })

  it('ne rend pas « aucune borne » quand la réponse est illisible', () => {
    //  ⚠️ La confusion dangereuse : « zéro borne » rassure, « lecture
    //  impossible » alerte. Ce sont deux informations opposées.
    expect(bornesDeLaReponse(null)).toBeNull()
    expect(bornesDeLaReponse({ ok: false })).toBeNull()
    expect(bornesDeLaReponse({ ok: true })).toBeNull() // pas de liste
    expect(bornesDeLaReponse({ ok: true, bornes: 'x' })).toBeNull()
  })

  it('accepte une liste vide — là, il n’y a vraiment aucune borne', () => {
    expect(bornesDeLaReponse({ ok: true, bornes: [] })).toEqual([])
  })
})

describe('l’état d’une borne, déduit de ses deux dates', () => {
  it('révoquée : la révocation prime sur tout', () => {
    //  Une borne révoquée ET expirée reste « Révoquée » : c'est un geste
    //  volontaire, pas une panne de bail.
    const etat = etatDeLaBorne(
      { revoque_le: '2026-12-01T10:00:00Z', expire_le: '2026-12-07T11:07:39Z' },
      MAINTENANT,
    )
    expect(etat.etat).toBe(ETATS.REVOQUEE)
    expect(etat.revoquee).toBe(true)
    expect(etat.expiree).toBe(false)
  })

  it('expirée : le bail est dépassé sans révocation', () => {
    const etat = etatDeLaBorne(
      { revoque_le: null, expire_le: '2026-12-07T11:07:39Z' },
      MAINTENANT,
    )
    expect(etat.etat).toBe(ETATS.EXPIREE)
    expect(etat.expiree).toBe(true)
    expect(etat.mot).toBe('Bail expiré')
  })

  it('active : le bail court encore', () => {
    const etat = etatDeLaBorne(
      { revoque_le: null, expire_le: '2026-12-20T11:07:39Z' },
      MAINTENANT,
    )
    expect(etat.etat).toBe(ETATS.ACTIVE)
    expect(etat.mot).toBe('Active')
    expect(etat.bailBientotFini).toBe(false)
  })

  it('le seuil des 24 h est respecté à la minute près', () => {
    const dans23h = etatDeLaBorne(
      { expire_le: '2026-12-08T11:00:00Z' },
      MAINTENANT,
    )
    expect(dans23h.bailBientotFini).toBe(true)
    const dans25h = etatDeLaBorne(
      { expire_le: '2026-12-08T13:00:00Z' },
      MAINTENANT,
    )
    expect(dans25h.bailBientotFini).toBe(false)
  })

  it('une date illisible n’est pas une date passée', () => {
    //  ⚠️ On ne condamne pas une borne sur une donnée qu'on n'a pas su lire.
    const etat = etatDeLaBorne({ expire_le: 'pas-une-date' }, MAINTENANT)
    expect(etat.etat).toBe(ETATS.INCONNUE)
    expect(etat.finDuBailInconnue).toBe(true)
    expect(etat.expiree).toBe(false)
  })

  it('sans fin de bail, la borne est active mais le bail est inconnu', () => {
    const etat = etatDeLaBorne({ expire_le: null }, MAINTENANT)
    expect(etat.etat).toBe(ETATS.INCONNUE)
    expect(etat.mot).toMatch(/fin de bail inconnue/)
    expect(etat.expiree).toBe(false)
  })

  it('ne rend jamais « NaN » sur une entrée vide', () => {
    const etat = etatDeLaBorne({}, MAINTENANT)
    expect(etat.etat).toBe(ETATS.INCONNUE)
    expect(Number.isNaN(etat.finDuBail)).toBe(false)
  })
})

describe('les alertes remontent en tête', () => {
  it('rouge pour les bail expirés, orange pour ceux qui expirent', () => {
    const lignes = [
      //  ⚠️ Rattachées, sinon l'alerte « révoquer ne coupera pas le
      //  pointage » s'ajoute — et elle aurait raison de le faire.
      ligneDeBorne({ device_id: 'expirée', device_alias: 'a1', expire_le: '2026-12-01T00:00:00Z', dernier_heartbeat: '2026-12-06T00:00:00Z' }, MAINTENANT),
      ligneDeBorne({ device_id: 'bientôt', device_alias: 'a2', expire_le: '2026-12-08T08:00:00Z', dernier_heartbeat: '2026-12-06T00:00:00Z' }, MAINTENANT),
      ligneDeBorne({ device_id: 'tranquille', device_alias: 'a3', expire_le: '2027-01-01T00:00:00Z', dernier_heartbeat: '2026-12-06T00:00:00Z' }, MAINTENANT),
    ]
    const alertes = alertesDesBornes(lignes)
    expect(alertes.map((a) => a.cle)).toEqual(['expiree', 'bientot'])
    expect(alertes[0].ton).toBe('erreur')
    expect(alertes[0].libelle).toBe('Bail expiré')
    expect(alertes[0].appareils).toEqual(['expirée'])
    expect(alertes[1].ton).toBe('attention')
    expect(alertes[1].libelle).toBe('Bail expire dans moins de 24 h')
    expect(alertes[1].appareils).toEqual(['bientôt'])
  })

  it('une borne révoquée ne crie pas au loup', () => {
    //  Elle a été coupée exprès : ni « expirée », ni « à renouveler ».
    const lignes = [
      ligneDeBorne(
        { device_id: 'coupée', revoque_le: '2026-12-01T00:00:00Z', expire_le: '2026-12-02T00:00:00Z' },
        MAINTENANT,
      ),
    ]
    expect(alertesDesBornes(lignes)).toEqual([])
  })

  it('« jamais connectée » n’est pas « hors ligne » — et cela se voit en tête', () => {
    //  Le cas réel du 7/12 : « Borne 1 » autorisée pour EN-NOUS, bail jusqu'au
    //  6 janvier, AUCUN heartbeat. Écrire « hors ligne » ferait chercher une
    //  panne réseau là où il n'y a qu'une installation jamais terminée.
    const muette = ligneDeBorne(
      //  Rattachée : ce test parle de la présence, pas du lien.
      { device_id: 'Borne 1', device_alias: 'a1', expire_le: '2027-01-06T00:00:00Z', dernier_heartbeat: null },
      MAINTENANT,
    )
    expect(muette.enLigne).toBe(false)
    expect(muette.dejaParle).toBe(false)
    expect(muette.presenceMot).toBe('muette')
    expect(muette.presenceNote).toMatch(/aucun contact/)

    //  Et elle remonte, pour qu'on ne croie pas superviser une flotte.
    const alertes = alertesDesBornes([muette])
    expect(alertes.map((a) => a.cle)).toEqual(['muette'])
    expect(alertes[0].libelle).toBe('Jamais connectée')
    expect(alertes[0].appareils).toEqual(['Borne 1'])

    //  Une borne qui a parlé, puis s'est tue, n'est PAS « jamais connectée ».
    const tombee = ligneDeBorne(
      { device_id: 'ancienne', device_alias: 'a2', expire_le: '2027-01-06T00:00:00Z', dernier_heartbeat: '2026-12-01T00:00:00Z' },
      MAINTENANT,
    )
    expect(tombee.presenceMot).toBe('Hors ligne')
    expect(alertesDesBornes([tombee])).toEqual([])
  })

  it('aucune alerte quand tout va bien', () => {
    //  Elle a parlé, son bail est loin : rien à signaler.
    const lignes = [
      ligneDeBorne(
        { device_alias: 'a1', expire_le: '2027-06-01T00:00:00Z', dernier_heartbeat: '2026-12-06T00:00:00Z' },
        MAINTENANT,
      ),
    ]
    expect(alertesDesBornes(lignes)).toEqual([])
    expect(alertesDesBornes([])).toEqual([])
    expect(alertesDesBornes(null)).toEqual([])
  })
})

describe('une donnée vide n’est jamais supposée', () => {
  it('le cas réel d’EN-NOUS : tout est vide, et l’écran le dit', () => {
    //  La vraie borne en base n'a jamais rapporté : pas de version, pas de
    //  batterie, pas de synchro, pas de heartbeat. L'écran ne doit pas
    //  afficher « 0 % » (déchargée) ni « version 0 ».
    const [ligne] = bornesDeLaReponse(REPONSE_SERVEUR)
    expect(ligne.version).toBeNull()
    expect(ligne.versionMot).toBe('non rapportée')
    expect(ligne.batterie).toBeNull()
    expect(ligne.batterieMot).toBe('non vérifiée')
    expect(ligne.derniereSynchro).toBeNull()
    expect(ligne.derniereSynchroMot).toBe('jamais rapportée')
    expect(ligne.enLigne).toBe(false)
  })

  it('une batterie à 0 est une vraie information, pas une absence', () => {
    //  ⚠️ `Number(null)` vaut 0 : sans garde-fou, « jamais vérifiée »
    //  deviendrait « 0 % ». C'est la faute du 6/12, en plus discret.
    const vide = ligneDeBorne({ batterie_pct: null }, MAINTENANT)
    expect(vide.batterie).toBeNull()
    const zero = ligneDeBorne({ batterie_pct: 0 }, MAINTENANT)
    expect(zero.batterie).toBe(0)
    expect(zero.batterieMot).toBe('0 %')
  })

  it('borne la batterie entre 0 et 100, sans laisser passer un NaN', () => {
    expect(ligneDeBorne({ batterie_pct: 150 }, MAINTENANT).batterie).toBe(100)
    expect(ligneDeBorne({ batterie_pct: -3 }, MAINTENANT).batterie).toBe(0)
    expect(ligneDeBorne({ batterie_pct: 'abc' }, MAINTENANT).batterie).toBeNull()
    expect(ligneDeBorne({ batterie_pct: '82' }, MAINTENANT).batterie).toBe(82)
  })

  it('une version faite d’espaces vaut « non rapportée »', () => {
    expect(ligneDeBorne({ version_app: '   ' }, MAINTENANT).versionMot).toBe('non rapportée')
    expect(ligneDeBorne({ version_app: '2.4.1' }, MAINTENANT).versionMot).toBe('2.4.1')
  })
})

describe('« En ligne » vient du serveur, jamais d’un calcul local', () => {
  it('un heartbeat très frais ne rend pas la borne en ligne si le serveur dit non', () => {
    //  ⚠️ C'est la règle du brief, et elle est stricte. Le serveur calcule
    //  « en ligne » avec SA montre et SON seuil (5 min). Si l'horloge du
    //  navigateur avance de deux heures, recalculer ici allumerait un vert
    //  que le serveur n'a pas donné.
    const ligne = ligneDeBorne(
      {
        dernier_heartbeat: new Date().toISOString(), // « à l'instant »
        en_ligne: false, // le serveur, lui, dit non
      },
      MAINTENANT,
    )
    expect(ligne.enLigne).toBe(false)
  })

  it('seul `true` allume le vert — ni « 1 », ni « oui », ni une chaîne', () => {
    expect(ligneDeBorne({ en_ligne: true }, MAINTENANT).enLigne).toBe(true)
    expect(ligneDeBorne({ en_ligne: 1 }, MAINTENANT).enLigne).toBe(false)
    expect(ligneDeBorne({ en_ligne: 'true' }, MAINTENANT).enLigne).toBe(false)
    expect(ligneDeBorne({}, MAINTENANT).enLigne).toBe(false)
  })
})

describe('le contrat de l’écran : aucun secret', () => {
  it('la ligne ne porte aucun champ de secret ni d’empreinte', () => {
    //  ⚠️ Une garde sur la FORME de ce qu'on rend, pas sur l'intention.
    //  Si quelqu'un ajoute demain `secret_hash` à la ligne « pour déboguer »,
    //  ce test le voit.
    const ligne = ligneDeBorne(
      {
        device_id: 'borne',
        //  même si le serveur en renvoyait — il ne le fait pas — on ne les lit pas
        secret_hash: '$2b$12$abcdef',
        secret: 'clair',
        jeton: 'abc.def.ghi',
      },
      MAINTENANT,
    )
    const champs = Object.keys(ligne).join(' ').toLowerCase()
    expect(champs).not.toContain('secret')
    expect(champs).not.toContain('hash')
    expect(champs).not.toContain('jeton')
    expect(champs).not.toContain('token')
    expect(JSON.stringify(ligne)).not.toContain('$2b$12$')
  })
})

describe('ce que lit le lecteur d’écran', () => {
  it('la couleur est doublée d’un mot', () => {
    const ligne = ligneDeBorne(
      { device_id: 'tablette', expire_le: '2026-12-20T00:00:00Z', en_ligne: true, batterie_pct: 82, version_app: '2.4.1' },
      MAINTENANT,
    )
    expect(descriptionDeLaBorne(ligne)).toBe('Active · en ligne · version 2.4.1 · batterie 82 %')
  })

  it('dit aussi les manques', () => {
    const [ligne] = bornesDeLaReponse(REPONSE_SERVEUR)
    const texte = descriptionDeLaBorne(ligne)
    expect(texte).toContain('hors ligne')
    expect(texte).toContain('non rapportée')
    expect(texte).toContain('non vérifiée')
  })
})

describe('lire un instant', () => {
  it('une chaîne vide n’est pas le 1er janvier 1970', () => {
    //  ⚠️ `new Date('')` donne « Invalid Date », mais `new Date(null)` donne
    //  l'époque : sans garde, une synchro jamais faite s'afficherait en 1970.
    expect(instant(null)).toBeNull()
    expect(instant('')).toBeNull()
    expect(instant(undefined)).toBeNull()
    expect(instant('pas une date')).toBeNull()
    expect(instant('2026-12-07T11:07:39Z')).toBeInstanceOf(Date)
  })
})
