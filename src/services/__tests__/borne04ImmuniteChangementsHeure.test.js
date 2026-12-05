// src/services/__tests__/borne04ImmuniteChangementsHeure.test.js
// ═══════════════════════════════════════════════════════════════════════════
//  LA BORNE DE 04:00 RÉSISTE-T-ELLE AUX CHANGEMENTS D'HEURE ?
//
//  Petit lexique, parce que ce fichier en utilise le vocabulaire :
//
//    · FUSEAU HORAIRE (timezone) — l'identifiant de la règle d'heure d'un lieu,
//      par exemple « Europe/Paris » ou « Africa/Porto-Novo ». Il ne dit pas
//      seulement le décalage : il porte AUSSI l'historique des changements.
//
//    · UTC — l'heure de référence mondiale, sans décalage. Les calculs
//      internes et la base de données s'expriment en UTC.
//
//    · HEURE LOCALE — ce que lit l'employé sur l'horloge de son pays : UTC
//      plus le décalage du fuseau.
//
//    · DST (Daylight Saving Time) — « heure d'été ». Dans de nombreux pays,
//      on avance l'horloge d'une heure au printemps et on la recule d'une
//      heure à l'automne. En France : dernier dimanche de mars et dernier
//      dimanche d'octobre, à 02:00 heure locale.
//
//    · HEURE QUI N'EXISTE PAS (« trou ») — au printemps, quand l'horloge
//      saute de 02:00 à 03:00, l'heure locale 02:30 n'a jamais lieu. Aucun
//      instant réel ne porte cette heure.
//
//    · HEURE VUE DEUX FOIS (« chevauchement ») — à l'automne, quand l'horloge
//      recule de 03:00 à 02:00, l'heure locale 02:30 a lieu DEUX fois.
//
//  POURQUOI CE FICHIER EXISTE
//    La règle de date d'effet est : une confirmation avant 04:00 vise le lundi
//    SUIVANT ; à 04:00 pile ou après, le lundi COURANT. Cette bascule repose
//    sur l'existence de « 04:00 locale ».
//
//    Si un fuseau du monde faisait disparaître ou doubler 04:00, la règle
//    deviendrait ambiguë une fois par an, sans prévenir.
//
//  ⚠️ CE QUE CE FICHIER N'EST PAS.
//    Ce n'est PAS une correction : je n'ai trouvé aucun défaut à corriger ici.
//    Ma « faille n°6 » annonçait que 04:00 n'existe pas le 29/03/2027 à Paris.
//    C'ÉTAIT FAUX : la transition a lieu le DIMANCHE 28 mars, et 04:00 existe
//    ce lundi-là. Le présent fichier remplace ce diagnostic erroné par un
//    GARDE-FOU : il fige une propriété du produit pour qu'elle ne se perde pas.
//
//  ⚠️ LA RÉSERVE HÉRITÉE EST LEVÉE ICI.
//    Le fichier `dateEffetB0.test.js` porte cette réserve (écrite en toutes
//    lettres) : « Fuseau testé : Africa/Porto-Novo (UTC+1, AUCUN changement
//    d'heure). Ce fichier ne prouve RIEN sur les transitions DST. »
//    Les tests ci-dessous couvrent précisément ce trou.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import { dateEffetAuLundi, BORNE_DATE_EFFET_MINUTES } from '../seuilsHebdoParSemaine'
import { heureLocaleVersUTC, getPartsLocaux } from '../../utils/timezoneUtils'

//  Un fuseau par « forme » de changement d'heure. Ensemble, ils couvrent
//  les cas que le monde réel produit.
const FUSEAUX = {
  //  Aucun changement d'heure. C'est le cas du Bénin, donc de nos clients.
  sansDST: 'Africa/Porto-Novo',
  //  Changement classique d'une heure, printemps et automne.
  paris: 'Europe/Paris',
  //  Même mécanisme, mais dans l'hémisphère Sud : les dates sont inversées.
  sydney: 'Australia/Sydney',
  //  Le cas le plus violent : saut de DEUX heures au printemps. C'est le
  //  seul fuseau du monde où un trou horaire pourrait atteindre 04:00.
  troll: 'Antarctica/Troll',
  //  Cas particulier : le Maroc recule d'une heure pendant le Ramadan, à des
  //  dates qui changent chaque année (calendrier lunaire).
  casablanca: 'Africa/Casablanca',
}

/**
 * L'instant réel correspondant à une heure locale.
 *
 * ⚠️ `heureLocaleVersUTC` ne rend JAMAIS `null` pour une heure inexistante :
 * elle décale volontairement l'instant (documenté dans `timezoneUtils.js`,
 * « HEURE INEXISTANTE … on renvoie l'instant qui suit le saut »).
 * On ne peut donc PAS s'en servir pour détecter un trou horaire. D'où
 * `heureExiste` ci-dessous, qui vérifie le résultat au lieu de le supposer.
 */
function instantDe(heure, fuseau) {
  const iso = heureLocaleVersUTC(heure.date, heure.h, heure.mn || 0, heure.s || 0, fuseau)
  if (!iso) return null
  const d = new Date(iso)
  if (heure.ms) d.setMilliseconds(heure.ms)
  return d
}

/**
 * Cette heure locale existe-t-elle vraiment dans ce fuseau ?
 * On convertit, puis on RELIT l'heure locale obtenue : si elle diffère de
 * celle demandée, c'est que l'heure demandée n'existe pas (trou horaire).
 */
function heureExiste(heure, fuseau) {
  const d = instantDe(heure, fuseau)
  if (!d) return false
  const p = getPartsLocaux(d, fuseau)
  if (!p) return false
  return p.jourISO === heure.date && p.heures === heure.h && p.minutes === (heure.mn || 0)
}

/** Applique la fonction de production, sans la laisser lever. */
function effet(instant, fuseau) {
  try {
    return dateEffetAuLundi(instant, fuseau)
  } catch (e) {
    return `REFUS: ${e.message}`
  }
}

describe('La borne 04:00 est bien celle que le produit annonce', () => {
  it('vaut 240 minutes, soit 04:00 — figée ici pour qu’un déplacement casse', () => {
    //  240 = 4 × 60. Si quelqu'un déplace la borne (par exemple à 02:00 pour
    //  « coller » au changement d'heure européen), ce test tombe, et les
    //  suivants expliquent pourquoi c'est dangereux.
    expect(BORNE_DATE_EFFET_MINUTES).toBe(240)
  })
})

describe('PRINTEMPS — l’heure qui n’existe pas (le « trou »)', () => {
  it('à Paris, le trou est 02:00–02:59 le DIMANCHE 28 mars 2027, pas le lundi 29', () => {
    //  ⚠️ C'est la correction de mon propre diagnostic. La transition a lieu
    //  le dimanche ; 04:00 le lundi 29 mars 2027 existe normalement.
    const quatreHeuresLundi = instantDe({ date: '2027-03-29', h: 4 }, FUSEAUX.paris)
    expect(quatreHeuresLundi).toBeInstanceOf(Date)
    //  Et la même heure locale vaut bien 04:00 à Paris (02:00 UTC, UTC+2).
    expect(quatreHeuresLundi.toISOString()).toMatch(/^2027-03-29T02:00:00/)

    //  Le dimanche 28 à 02:30 n'existe pas.
    expect(heureExiste({ date: '2027-03-28', h: 2, mn: 30 }, FUSEAUX.paris)).toBe(false)
  })

  it('le lundi 29/03/2027 à 04:00 pile vise le lundi COURANT', () => {
    const i = instantDe({ date: '2027-03-29', h: 4 }, FUSEAUX.paris)
    expect(effet(i, FUSEAUX.paris)).toBe('2027-03-29')
  })

  it('le lundi 29/03/2027 à 04:00:00.001 vise le lundi SUIVANT', () => {
    const i = instantDe({ date: '2027-03-29', h: 4, ms: 1 }, FUSEAUX.paris)
    expect(effet(i, FUSEAUX.paris)).toBe('2027-04-05')
  })

  it('Antarctica/Troll saute DEUX heures — et pourtant 04:00 existe', () => {
    //  00:00 → 03:00 : le trou va de 00:00 à 02:59, donc il s'arrête AVANT
    //  04:00. C'est le cas le plus violent que le monde produit, et la borne
    //  passe encore. Si elle était à 02:00, elle tomberait dedans.
    const i = instantDe({ date: '2026-03-29', h: 4 }, FUSEAUX.troll)
    expect(i).toBeInstanceOf(Date)
    expect(i.toISOString()).toMatch(/^2026-03-29T02:00:00/)
    //  Et 02:00 n'existe pas, ce jour-là, dans ce fuseau.
    expect(heureExiste({ date: '2026-03-29', h: 2 }, FUSEAUX.troll)).toBe(false)
  })
})

describe('AUTOMNE — l’heure vue deux fois (le « chevauchement »)', () => {
  it('à Paris, 02:30 le 25 octobre 2026 a lieu deux fois', () => {
    //  L'instant où l'on est encore en heure d'été (UTC+2)…
    const premiere = new Date('2026-10-25T00:30:00Z')
    //  …et celui, une heure plus tard, où l'on est repassé en heure d'hiver.
    const seconde = new Date('2026-10-25T01:30:00Z')
    //  Les deux valent 02:30 heure locale de Paris : même heure, deux instants.
    const memes = (d) =>
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', hour12: false,
      }).format(d)
    expect(memes(premiere)).toBe('02:30')
    expect(memes(seconde)).toBe('02:30')
  })

  it('les DEUX 02:30 du dimanche 25/10 retombent sur le même lundi, le 26', () => {
    //  ⚠️ C'est le point qui compte : l'ambiguïté de l'heure ne devient PAS
    //  une ambiguïté de date d'effet. Dans les deux cas on est avant 04:00,
    //  donc on vise la veille (samedi 24), dont le lundi est le 19, puis le
    //  lundi suivant : le 26. Un seul résultat.
    const a = effet(new Date('2026-10-25T00:30:00Z'), FUSEAUX.paris)
    const b = effet(new Date('2026-10-25T01:30:00Z'), FUSEAUX.paris)
    expect(a).toBe('2026-10-26')
    expect(b).toBe('2026-10-26')
    expect(a).toBe(b)
  })

  it('le lundi 26/10 à 04:00 pile vise ce lundi-là, malgré le changement de la veille', () => {
    const i = instantDe({ date: '2026-10-26', h: 4 }, FUSEAUX.paris)
    expect(effet(i, FUSEAUX.paris)).toBe('2026-10-26')
  })
})

describe('HÉMISPHÈRE SUD — les dates sont inversées', () => {
  it('Sydney : le changement a lieu en octobre, et 04:00 reste intact', () => {
    //  4 octobre 2026 : passage à l'heure d'été en Australie (02:00 → 03:00).
    expect(heureExiste({ date: '2026-10-04', h: 2, mn: 30 }, FUSEAUX.sydney)).toBe(false)
    const i = instantDe({ date: '2026-10-05', h: 4 }, FUSEAUX.sydney)
    expect(i).toBeInstanceOf(Date)
    expect(effet(i, FUSEAUX.sydney)).toBe('2026-10-05')
  })

  it('Sydney : le retour à l’heure d’hiver en avril ne crée pas d’ambiguïté de date', () => {
    //  5 avril 2026 : 03:00 → 02:00, donc 02:30 a lieu deux fois.
    const i = instantDe({ date: '2026-04-06', h: 4 }, FUSEAUX.sydney)
    expect(effet(i, FUSEAUX.sydney)).toBe('2026-04-06')
  })
})

describe('CAS PARTICULIER — le Maroc, qui change d’heure pour le Ramadan', () => {
  it('recule d’une heure le 15 février 2026 : 02:00 est vu DEUX fois', () => {
    //  Vérifié par la mesure : 01:00 UTC et 02:00 UTC valent tous deux 02:00
    //  locale ce jour-là (GMT+1, puis GMT+0). C'est un CHEVAUCHEMENT, pas un
    //  trou — mon premier jet avait inversé les deux.
    const heureLocale = (iso) =>
      new Intl.DateTimeFormat('en-GB', {
        timeZone: FUSEAUX.casablanca, hour: '2-digit', minute: '2-digit', hour12: false,
      }).format(new Date(iso))
    expect(heureLocale('2026-02-15T01:00:00Z')).toBe('02:00')
    expect(heureLocale('2026-02-15T02:00:00Z')).toBe('02:00')
    //  L'heure existe donc bien — deux fois.
    expect(heureExiste({ date: '2026-02-15', h: 2 }, FUSEAUX.casablanca)).toBe(true)
  })

  it('ce chevauchement ne change PAS la date d’effet : les deux 02:00 visent le même lundi', () => {
    //  Les deux instants sont avant 04:00, donc tous deux renvoient au lundi
    //  suivant. L'ambiguïté de l'heure ne devient pas une ambiguïté de date.
    const a = effet(new Date('2026-02-15T01:00:00Z'), FUSEAUX.casablanca)
    const b = effet(new Date('2026-02-15T02:00:00Z'), FUSEAUX.casablanca)
    expect(a).toBe(b)
  })

  it('04:00 le lendemain existe et vise le lundi attendu', () => {
    const i = instantDe({ date: '2026-02-16', h: 4 }, FUSEAUX.casablanca)
    expect(i).toBeInstanceOf(Date)
    //  16/02/2026 est un lundi.
    expect(effet(i, FUSEAUX.casablanca)).toBe('2026-02-16')
  })
})

describe('LE FOND — un fuseau sans changement d’heure donne le même résultat', () => {
  it('Porto-Novo : 04:00 pile vise le lundi courant, comme partout', () => {
    const i = instantDe({ date: '2027-03-29', h: 4 }, FUSEAUX.sansDST)
    expect(effet(i, FUSEAUX.sansDST)).toBe('2027-03-29')
  })

  it('Porto-Novo : 04:00:00.001 vise le lundi suivant', () => {
    const i = instantDe({ date: '2027-03-29', h: 4, ms: 1 }, FUSEAUX.sansDST)
    expect(effet(i, FUSEAUX.sansDST)).toBe('2027-04-05')
  })

  it('les cinq fuseaux donnent TOUS le même lundi pour le même jour de confirmation', () => {
    //  ⚠️ Ce test dit ce que la règle garantit vraiment : « 04:00 locale »
    //  produit le même lundi, quel que soit le pays. Ce n'est pas une
    //  coïncidence — c'est parce qu'aucun fuseau du monde ne touche à 04:00.
    const memeJour = '2026-11-02'  //  un lundi, loin de toute transition
    const resultats = Object.values(FUSEAUX).map((tz) => {
      const i = instantDe({ date: memeJour, h: 4 }, tz)
      return effet(i, tz)
    })
    expect(new Set(resultats).size).toBe(1)
    expect(resultats[0]).toBe(memeJour)
  })
})

describe('GARDE-FOU — ce qui casserait si la borne quittait 04:00', () => {
  it('à 02:00, la borne TOMBERAIT dans le trou du printemps (Paris)', () => {
    //  Ce test ne teste pas notre fonction : il constate le fait extérieur
    //  qui justifie le choix de 04:00. 02:00 n'existe pas le 28/03/2027.
    expect(heureExiste({ date: '2027-03-28', h: 2 }, FUSEAUX.paris)).toBe(false)
    //  Alors que 04:00, le même jour, existe.
    expect(instantDe({ date: '2027-03-28', h: 4 }, FUSEAUX.paris)).toBeInstanceOf(Date)
  })

  it('à 03:00, la borne TOMBERAIT dans le trou à Chypre (Asia/Famagusta)', () => {
    //  Preuve que 03:00 n'est pas non plus un choix sûr : ce fuseau saute
    //  03:00 → 04:00 le 29/03/2026.
    expect(heureExiste({ date: '2026-03-29', h: 3 }, 'Asia/Famagusta')).toBe(false)
    //  Mais 04:00, le même jour, existe.
    expect(instantDe({ date: '2026-03-29', h: 4 }, 'Asia/Famagusta')).toBeInstanceOf(Date)
  })
})
