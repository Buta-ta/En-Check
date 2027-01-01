import { PDFDocument, rgb } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'

// Positionnement sur le recto numérisé du modèle 100 transmis (593 × 842 pt).
// Les coordonnées sont relevées sur la reproduction de 1104 × 1568 unités.
// Les cadres « réservé à la Caisse », signature et cachet restent intacts.
const ZONES = [
  ['employeur.nom', 'Nom employeur', 207, 345, 380],
  ['employeur.profession', 'Profession employeur', 207, 367, 380],
  ['employeur.adressePostale', 'Adresse employeur', 207, 389, 380],
  ['employeur.telephone', 'Téléphone employeur', 207, 410, 380],
  ['chantier', 'Chantier ou succursale', 207, 432, 250],
  ['employeur.numeroCnss', 'Numéro établissement', 634, 376, 246],
  ['effectif', 'Effectif', 642, 445, 238],
  ['nomComplet', 'Nom et prénoms de la victime', 160, 522, 450],
  ['victime.numeroCnss', 'Numéro du travailleur', 634, 538, 245],
  ['nomJeuneFille', 'Nom de jeune fille', 285, 541, 322],
  ['victime.adressePostale', 'Adresse de la victime', 167, 559, 260],
  ['victime.paysOrigine', 'Pays d’origine', 547, 559, 340],
  ['victime.naissance', 'Date de naissance', 518, 577, 180],
  ['victime.sexe', 'Sexe', 744, 577, 142],
  ['victime.embauche', 'Date d’embauche', 282, 595, 160],
  ['ancienneteProfession', 'Ancienneté dans la profession', 660, 595, 225],
  ['victime.profession', 'Profession', 156, 614, 260],
  ['victime.qualification', 'Qualification professionnelle', 563, 614, 325],
  ['dateAccident', 'Date de l’accident', 296, 667, 364],
  ['heureAccident', 'Heure de l’accident', 768, 667, 119],
  ['heuresEcoulees', 'Heures écoulées depuis la prise du travail', 509, 686, 378],
  ['matinDebut', 'Début matin', 505, 706, 67],
  ['matinFin', 'Fin matin', 608, 706, 68],
  ['apresMidiDebut', 'Début après-midi', 707, 706, 53],
  ['apresMidiFin', 'Fin après-midi', 835, 706, 48],
  ['lieuAccident', 'Lieu de l’accident', 213, 729, 674],
  ['travailEffectue', 'Nature du travail', 348, 749, 540],
  ['lesions', 'Nature des lésions', 220, 770, 668],
  ['siegeLesions', 'Siège des lésions', 515, 790, 370],
  ['elementMateriel', 'Élément matériel', 199, 812, 687],
  ['circonstances', 'Circonstances', 186, 837, 650, 3, 21],
  ['autresVictimes', 'Autres victimes', 995, 880, 57],
  ['transport', 'Lieu de transport', 293, 900, 380],
  ['hospitalisation', 'Hospitalisation', 800, 900, 104],
  ['lieuHospitalisation', 'Lieu d’hospitalisation', 941, 900, 110],
  ['dateArret', 'Date de l’arrêt', 621, 922, 210],
  ['temoins', 'Témoins', 218, 986, 290, 2, 19],
  ['rapportPolice', 'Rapport de police', 218, 1025, 290, 3, 19],
  ['tiersNomAdresse', 'Tiers', 676, 985, 373, 2, 19],
  ['tiersAssurance', 'Assurance du tiers', 676, 1043, 373, 2, 19],
  ['signataire', 'Nom et qualité du signataire', 264, 1331, 500],
  ['lieuSignature', 'Lieu de signature', 814, 1332, 230],
  ['maintienSalaire', 'Maintien du salaire', 808, 1428, 216],
]

// Quatre lignes de salaire ; colonnes distinctes pour préserver les périodes.
const COLONNES_SALAIRE = [
  ['echeance', 'Date de paie', 44, 90], ['debut', 'Début de période', 139, 80],
  ['fin', 'Fin de période', 223, 80], ['brut', 'Montant brut', 309, 96],
  ['avantages', 'Avantages en nature', 411, 135], ['frais', 'Frais professionnels', 553, 89],
  ['versement', 'Date de versement différé', 653, 84], ['differeDebut', 'Début de période différée', 746, 83],
  ['differeFin', 'Fin de période différée', 830, 79], ['differeMontant', 'Montant différé', 915, 142],
]

function lire(champ) {
  if (!champ || !['a_confirmer', 'saisi'].includes(champ.statut)) return ''
  return String(champ.valeur ?? '').trim()
}
function texteSimple(valeur) {
  return typeof valeur === 'string' ? valeur.trim().replace(/[\t\r\n]+/g, ' ').replace(/\s+/g, ' ') : ''
}
function dateFr(valeur) {
  const match = String(valeur || '').match(/^(\d{4})-(\d{2})-(\d{2})/)
  return match ? `${match[3]}/${match[2]}/${match[1]}` : texteSimple(valeur)
}
function donnees({ identites = {}, accident = {}, complements = {} }) {
  const e = identites.employeur || {}
  const v = identites.victime || {}
  const moment = String(accident.survenu_le || '')
  return {
    ...complements,
    'employeur.nom': lire(e.nom), 'employeur.adressePostale': lire(e.adressePostale),
    'employeur.profession': lire(e.profession), 'employeur.telephone': lire(e.telephone), 'employeur.numeroCnss': lire(e.numeroCnss),
    nomComplet: [lire(v.nom), lire(v.prenoms)].filter(Boolean).join(' '),
    'victime.sexe': lire(v.sexe), 'victime.paysOrigine': lire(v.paysOrigine), 'victime.qualification': lire(v.qualification),
    'victime.numeroCnss': lire(v.numeroCnss), 'victime.adressePostale': lire(v.adressePostale),
    'victime.naissance': dateFr(lire(v.naissance)), 'victime.embauche': dateFr(lire(v.embauche)),
    'victime.profession': lire(v.profession), dateAccident: dateFr(moment),
    heureAccident: moment.match(/T(\d{2}:\d{2})/)?.[1] || '',
    circonstances: accident.circonstances || '', temoins: accident.temoins || '',
    dateArret: dateFr(accident.debut_arret),
  }
}

/** Produit le PDF à partir du document fourni, sans réseau ni envoi. */
export async function remplirFormulaireAccidentCnss({ modele, policeBytes, identites, accident, complements = {} }) {
  const pdf = await PDFDocument.load(modele)
  const pages = pdf.getPages()
  if (pages.length !== 2 || Math.abs(pages[0].getWidth() - 593) > 1 || Math.abs(pages[0].getHeight() - 842) > 1) {
    throw new Error('Le modèle CNSS ne correspond pas au document attendu.')
  }
  if (!policeBytes) throw new Error('Police du formulaire indisponible. Réessayez.')
  pdf.registerFontkit(fontkit)
  const police = await pdf.embedFont(policeBytes, { subset: true })
  const caracteres = new Set(police.getCharacterSet())
  const page = pages[0]
  const w = page.getWidth()
  const h = page.getHeight()
  const valeurs = donnees({ identites, accident, complements })
  const zones = [...ZONES]
  for (let i = 0; i < 4; i += 1) {
    for (const [cle, libelle, x, largeur] of COLONNES_SALAIRE) {
      zones.push([`salaire${i + 1}_${cle}`, `${libelle}, ligne ${i + 1}`, x, 1213 + 27 * i, largeur])
    }
  }
  for (const [cle, libelle, px, py, largeur, maxLignes = 1, intervalle = 0] of zones) {
    const contenu = texteSimple(valeurs[cle])
    if (!contenu) continue
    if ([...contenu].some(caractere => !caracteres.has(caractere.codePointAt(0)))) {
      throw new Error(`Le champ « ${libelle} » contient un caractère non pris en charge ; modifiez-le.`)
    }
    const taille = 6.4
    const largeurPt = largeur / 1104 * w
    let lignes = ['']
    try {
      for (const mot of contenu.split(' ')) {
        const index = lignes.length - 1
        const essai = lignes[index] ? `${lignes[index]} ${mot}` : mot
        if (police.widthOfTextAtSize(essai, taille) <= largeurPt) lignes[index] = essai
        else {
          if (police.widthOfTextAtSize(mot, taille) > largeurPt) throw new Error('long')
          lignes.push(mot)
        }
      }
    } catch {
      throw new Error(`Le champ « ${libelle} » contient un caractère ou un mot non imprimable ; modifiez-le.`)
    }
    if (lignes.length > maxLignes) throw new Error(`Le champ « ${libelle} » est trop long pour le formulaire CNSS. Raccourcissez-le.`)
    for (const [i, ligne] of lignes.entries()) {
      page.drawText(ligne, {
        x: px / 1104 * w,
        y: h - ((py + i * intervalle) / 1568 * h) + 1.5,
        size: taille, font: police, color: rgb(0.05, 0.15, 0.32),
      })
    }
  }
  // Le modèle demande de rayer les mentions inutiles ; sans choix explicite,
  // aucune mention n'est barrée ni déduite de l'arrêt saisi ailleurs.
  const choixSuite = complements.suiteProbable
  const mentions = [
    ['sans_arret', 185, 307],
    ['arret_plus_24h', 307, 457],
    ['deces', 839, 937],
  ]
  if (mentions.some(([cle]) => cle === choixSuite)) {
    for (const [cle, debut, fin] of mentions) {
      if (cle === choixSuite) continue
      const y = h - 922 / 1568 * h + 3
      page.drawLine({ start: { x: debut / 1104 * w, y }, end: { x: fin / 1104 * w, y }, thickness: 0.7, color: rgb(0.05, 0.15, 0.32) })
    }
  }
  return pdf.save()
}
