// ═══════════════════════════════════════════════════════════════════════════
// 💰 CE QUE L'ÉQUIPE COÛTE VRAIMENT — et qui compte dans le total
//
// La carte « Coût du personnel » de la page Employés annonçait 379 999 F,
// et ce chiffre était faux de trois façons :
//
// ⚠️ 1. IL N'Y AVAIT AUCUNE COTISATION PATRONALE.
//   Le montant additionnait les salaires bruts. Chez EN-NOUS, l'employeur
//   paie en plus 27,33 % de cotisations (pensions 8 %, prestations familiales
//   10,03 %, accidents du travail 2,25 %, assurance maladie 4,55 %, fonds de
//   construction 2 %, ACPE/FONEA 0,5 %). Le vrai coût de l'équipe est donc
//   supérieur d'environ un quart au chiffre affiché.
//
// ⚠️ 2. UNE PERSONNE PARTIE RESTAIT DANS LE TOTAL.
//   La fiche de paie de « lulu lula » (35 000 F) est encore active alors que
//   la personne est désactivée. Elle pesait 9 % du total, et une entreprise
//   plus grande verrait la part des partis grossir sans le savoir.
//
// ⚠️ 3. LE DÉCOMPTE ET LES BARRES NE PARLAIENT PAS DES MÊMES GENS.
//   La légende comptait « 2 personnes », les barres en montraient 3 — l'une
//   étant une personne partie, l'autre une personne dont le coût tombe à 0.
//
// Ce module ne refait PAS le calcul de la paie : elle appartient aux fonctions
// de la base (`encheck_cout_employe`), qui connaissent les taux, les bornes et
// les heures supplémentaires. Il décide seulement QUI compte, COMMENT le
// total se répartit, et QUAND un chiffre ne veut rien dire.
// ═══════════════════════════════════════════════════════════════════════════

/** Un nombre lisible, jamais `NaN` : ce qui n'est pas un nombre vaut 0. */
const nombre = (v) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

/**
 * Le nom du service d'une personne — le même mot que dans l'annuaire.
 * ⚠️ `||` et non `??` : un service saisi « » doit tomber sur le suivant.
 */
export function serviceDe(employe) {
  const libelle = String(employe?.department || employe?.position || '').trim()
  return libelle || 'Sans service'
}

/**
 * LES PERSONNES QUI COMPTENT DANS LE COÛT.
 *
 * Règle : on ne garde que les personnes ACTIVES et dont la fiche de paie est
 * active. Le reste est rendu à part, pour être dit — jamais effacé en silence.
 *
 * ⚠️ On se fie à `is_active === false` et non à `!is_active` : les lignes
 * anciennes n'ont pas toutes la colonne renseignée, et une valeur absente ne
 * doit pas exclure quelqu'un du coût.
 *
 * @param {object[]} employes   les personnes affichées
 * @param {object[]} profils    les fiches de paie (toutes entreprises)
 * @returns {{actifs:object[], partis:object[], sansFiche:object[]}}
 */
export function repartirLePersonnel(employes = [], profils = []) {
  const parEmploye = new Map()
  ;(profils || []).forEach((profil) => {
    if (!profil?.employee_id) return
    if (profil.is_active === false) return
    //  Une seule fiche par personne : la plus récente lue par la base.
    if (!parEmploye.has(profil.employee_id)) parEmploye.set(profil.employee_id, profil)
  })

  const actifs = []
  const partis = []
  const sansFiche = []

  ;(employes || []).forEach((employe) => {
    const profil = parEmploye.get(employe?.id) || null
    if (employe?.is_active === false) {
      //  Une personne partie garde une fiche : elle coûte encore tant que la
      //  fiche n'est pas clôturée. On le dit, on ne le cache pas.
      if (profil) partis.push({ employe, profil })
      return
    }
    if (!profil) {
      sansFiche.push(employe)
      return
    }
    actifs.push({ employe, profil })
  })

  return { actifs, partis, sansFiche }
}

/**
 * Une fiche de paie est-elle CHIFFRÉE ?
 *
 * ⚠️ Emma chez EN-NOUS est payée à l'heure, avec un taux et 90 heures de
 * contrat — mais aucune heure pointée. Son coût calculé vaut 0, et pourtant
 * sa fiche est bel et bien renseignée. Confondre les deux ferait écrire
 * « pas de fiche de paie » à côté d'une fiche qui existe.
 */
export function ficheChiffree(profil) {
  if (!profil) return false
  return ['base_salary', 'hourly_rate', 'daily_rate', 'fixed_amount',
    'transport_allowance', 'housing_allowance', 'fixed_bonus']
    .some((champ) => nombre(profil[champ]) > 0)
}

/**
 * LE TOTAL ET SA RÉPARTITION PAR SERVICE.
 *
 * @param {object[]} lignes  ce que rend la base : `{ brut, charges, cout }` par personne
 * @param {object[]} actifs  les couples `{ employe, profil }` retenus
 * @returns {{
 *   total:number, brut:number, charges:number,
 *   lignes:object[], max:number,
 *   personnesPayees:number, sansMontant:number, partisPayes:number
 * }}
 */
export function coutDeLEquipe({ lignes = [], actifs = [] } = {}) {
  const parEmploye = new Map()
  ;(lignes || []).forEach((ligne) => {
    if (ligne?.employe_id) parEmploye.set(ligne.employe_id, ligne)
  })

  const parService = new Map()
  let total = 0
  let brut = 0
  let charges = 0
  let personnesPayees = 0
  let sansMontant = 0

  ;(actifs || []).forEach(({ employe, profil }) => {
    const ligne = parEmploye.get(employe?.id)
    const cout = nombre(ligne?.cout)
    if (cout <= 0) {
      //  Une fiche chiffrée dont le coût tombe à 0 (aucune heure pointée) :
      //  c'est un manque de données, pas une absence de coût. On le compte.
      if (ficheChiffree(profil)) sansMontant += 1
      return
    }
    personnesPayees += 1
    total += cout
    brut += nombre(ligne?.brut)
    charges += nombre(ligne?.charges)
    const service = serviceDe(employe)
    const compte = parService.get(service) || { service, montant: 0, personnes: 0 }
    compte.montant += cout
    compte.personnes += 1
    parService.set(service, compte)
  })

  const liste = [...parService.values()].sort((a, b) => b.montant - a.montant)

  return {
    total,
    brut,
    charges,
    lignes: liste,
    max: liste[0]?.montant || 0,
    personnesPayees,
    sansMontant,
    partisPayes: 0, // renseigné par l'appelant, qui seul connaît les partis
  }
}

/**
 * Le coût des personnes PARTIES dont la fiche est encore active.
 * ⚠️ Ce n'est pas une erreur de la page : c'est une fiche à clôturer.
 * On l'affiche à part, sous le total, pour que le patron la voie.
 */
export function coutDesPartis({ lignes = [], partis = [] } = {}) {
  const parEmploye = new Map()
  ;(lignes || []).forEach((ligne) => {
    if (ligne?.employe_id) parEmploye.set(ligne.employe_id, ligne)
  })
  return (partis || []).reduce((acc, { employe }) => {
    const ligne = parEmploye.get(employe?.id)
    const cout = nombre(ligne?.cout)
    if (cout <= 0) return acc
    acc.nombre += 1
    acc.total += cout
    return acc
  }, { nombre: 0, total: 0 })
}

/**
 * POURQUOI LE TOTAL NE COUVRE PAS TOUT LE MONDE — la phrase, en clair.
 * Sans ce constat, un patron prend le total pour la paie complète de son
 * équipe alors qu'il ne couvre qu'une partie des fiches.
 */
export function phraseEffectifCouvert({
  personnesPayees = 0,
  sansFiche = 0,
  sansMontant = 0,
} = {}) {
  const morceaux = []
  if (sansFiche > 0) {
    morceaux.push(`${sansFiche} personne${sansFiche > 1 ? 's' : ''} sans fiche de paie`)
  }
  if (sansMontant > 0) {
    morceaux.push(`${sansMontant} fiche${sansMontant > 1 ? 's' : ''} sans montant calculable`)
  }
  if (!morceaux.length) return ''
  const debut = personnesPayees > 0
    ? `Le total couvre ${personnesPayees} personne${personnesPayees > 1 ? 's' : ''}.`
    : 'Aucun montant ne peut être calculé.'
  return `${debut} ${morceaux.join(' et ')}.`
}
