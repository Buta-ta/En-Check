// Explique une annonce à l'employeur : ce qui s'est passé, pourquoi elle est
// signalée, et quelles personnes ou quelles journées sont concernées.
// Pure : aucune lecture de base, aucun effet de bord.

const POURQUOI_PAR_GRAVITE = {
  critique: 'Le système a jugé ces anomalies de pointage critiques. Elles sont à examiner en priorité, car elles peuvent fausser la paie.',
  attention: 'Ces anomalies de pointage demandent un examen. Elles ne sont pas forcément une faute : une vérification suffit souvent.',
  info: 'Information liée aux pointages. Aucune action n’est obligatoire.',
}

/** Motif général d'une annonce, d'après sa clé et son type. */
export function pourquoiNotification(n = {}) {
  const cle = String(n.key || '')
  if (cle.startsWith('alertes_grp_')) {
    const gravite = cle.slice('alertes_grp_'.length).split('_')[0]
    return POURQUOI_PAR_GRAVITE[gravite] || POURQUOI_PAR_GRAVITE.attention
  }
  if (cle.startsWith('alerte_')) {
    return 'Le système a relevé un signal d’assiduité sur cette personne (retards ou absences répétés, par exemple). C’est un point à examiner, pas une sanction.'
  }
  if (cle.startsWith('conflits_grp_')) {
    return 'Un pointage a été enregistré pendant une absence déclarée. Il faut décider laquelle des deux informations est correcte.'
  }
  if (cle.startsWith('retards_')) {
    return 'Ces employés ont pointé après l’heure d’arrivée prévue, au-delà de la tolérance de leur planning.'
  }
  if (cle.startsWith('oublis_')) {
    return 'Ces journées ont une entrée sans sortie : la fin de journée n’a pas été enregistrée. Elles ne comptent pas dans la paie tant qu’elles ne sont pas validées.'
  }
  if (cle.startsWith('conges_pending_')) {
    return 'Des demandes de congé attendent votre réponse.'
  }
  if (cle.startsWith('schedule_requests_pending_')) {
    return 'Des employés demandent à modifier leur planning. Chaque demande doit être acceptée ou refusée.'
  }
  if (cle.startsWith('prospects_relance_')) {
    return 'Des prospects n’ont pas été recontactés depuis un moment.'
  }
  if (cle.startsWith('devis_stale_')) {
    return 'Des devis envoyés n’ont pas reçu de réponse depuis plus de 14 jours.'
  }
  if (cle.startsWith('radar_')) {
    if (/^Absence non déclarée/.test(n.title || '')) {
      return 'Cette alerte ne devrait apparaître qu’après l’heure de fin prévue au planning, un jour travaillé non férié, sans pointage ni absence déclarée. Si elle arrive avant, vérifiez le signal et le planning.'
    }
    return 'Le radar a repéré cet écart à partir des pointages et des plannings. Le détail indique ce qu’il faut vérifier.'
  }
  return 'Cette annonce signale un point à examiner dans la page indiquée.'
}

/** Liste des personnes ou journées concernées. Vide si la source ne les fournit pas. */
export function elementsNotification(n = {}) {
  if (Array.isArray(n.elements)) return n.elements
  // Radar « absence non déclarée » : le titre porte le nom du salarié après « : ».
  if (/^Absence non déclarée : /.test(n.title || '')) {
    return [{
      employe: n.title.replace(/^Absence non déclarée : /, ''),
      detail: 'Aucun pointage ni absence déclarée après la fin prévue',
      photoUrl: n.employePhotoUrl || '',
    }]
  }
  return []
}

/** Initiales d'un salarié, pour le repli quand la photo est absente. */
export function initialesEmploye(nom = '') {
  const mots = String(nom).trim().split(/\s+/).filter(Boolean)
  if (mots.length === 0) return '?'
  return mots.slice(0, 2).map((m) => m[0].toUpperCase()).join('')
}

/** Dates lisibles pour l'employeur : jour et heure exacts. */
export function quandLisible(horodatage) {
  if (!horodatage) return ''
  const date = new Date(horodatage)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })
}

/** Texte complet d'une annonce, prêt pour la fenêtre. */
export function explicationNotification(n = {}) {
  const elements = elementsNotification(n)
  return {
    titre: n.title || 'Annonce',
    quoi: n.subtitle || '',
    pourquoi: pourquoiNotification(n),
    elements: elements.map((e) => ({
      employe: e.employe || e.titre || '',
      detail: e.detail || '',
      quand: quandLisible(e.quand),
      photoUrl: e.photoUrl || '',
    })),
    // Une annonce sans liste le dit franchement, au lieu d'inventer des noms.
    listeDisponible: elements.length > 0,
    quandAnnonce: quandLisible(n.timestamp),
  }
}
