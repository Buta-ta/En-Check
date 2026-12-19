const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const ISO_TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const ETATS_PROTECTION = new Set(['libre', 'verrouillee', 'etablie', 'historique_a_verifier', 'confirmee'])

function datesInclusives(debut, fin) {
  if (!ISO_DATE.test(debut || '') || !ISO_DATE.test(fin || '') || fin < debut) return null
  const start = new Date(`${debut}T00:00:00Z`)
  const end = new Date(`${fin}T00:00:00Z`)
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) ||
      start.toISOString().slice(0, 10) !== debut || end.toISOString().slice(0, 10) !== fin) return null
  const n = Math.floor((end - start) / 86400000) + 1
  if (n < 1 || n > 366) return null
  return Array.from({ length: n }, (_, i) => new Date(start.getTime() + i * 86400000).toISOString().slice(0, 10))
}

function normaliserProtection(ligne, date) {
  if (!ligne || ligne.date !== date || !ETATS_PROTECTION.has(ligne.etat) || !Array.isArray(ligne.verrous_periode)) return null
  const verrousPeriode = ligne.verrous_periode.map(verrou => {
    if (!verrou || !ISO_DATE.test(verrou.du || '') || !ISO_DATE.test(verrou.au || '') || verrou.du > verrou.au) return null
    return { du: verrou.du, au: verrou.au }
  })
  if (verrousPeriode.some(verrou => !verrou)) return null
  const bloque = ligne.etat !== 'libre' && ligne.etat !== 'confirmee'
  const niveau = ligne.niveau || ({
    libre: 'bleu', confirmee: 'bleu', verrouillee: 'vert', etablie: 'rouge', historique_a_verifier: 'gris',
  })[ligne.etat]
  if (!['bleu', 'vert', 'rouge', 'gris'].includes(niveau)) return null
  if (typeof ligne.peut_verrouiller !== 'boolean' || typeof ligne.peut_deverrouiller !== 'boolean') return null
  let instantane = null
  if (ligne.instantane !== null && ligne.instantane !== undefined) {
    const s = ligne.instantane
    if (!s || typeof s !== 'object' || !['travail', 'repos', 'indefini'].includes(s.etat)) return null
    if (s.etat === 'travail') {
      if (!ISO_TIME.test(s.debut || '') || !ISO_TIME.test(s.fin || '') ||
          s.debut === s.fin || typeof s.pause !== 'boolean') return null
      if (s.pause && (!ISO_TIME.test(s.pause_debut || '') || !ISO_TIME.test(s.pause_fin || '') || s.pause_debut === s.pause_fin)) return null
      if (!s.pause && (s.pause_debut != null || s.pause_fin != null)) return null
    }
    if (s.titre != null && (typeof s.titre !== 'string' || s.titre.length > 60)) return null
    if (s.couleur != null && (typeof s.couleur !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(s.couleur))) return null
    instantane = s
  }
  return {
    date,
    etat: ligne.etat,
    niveau,
    bloque,
    peutVerrouiller: ligne.peut_verrouiller,
    peutDeverrouiller: ligne.peut_deverrouiller,
    instantane,
    verrousPeriode,
    libelle: typeof ligne.libelle === 'string' ? ligne.libelle : '',
    modifieLe: ligne.modifie_le || null,
  }
}

// Lecture en lecture seule partagée par Planning et Pointages. Une réponse
// absente ou partielle reste une indisponibilité ; elle n'est jamais interprétée
// comme une date libre.
export async function chargerProtectionsPlanningPaie(client, employes, debut, fin) {
  const dates = datesInclusives(debut, fin)
  if (!dates) throw new Error('Plage invalide pour la lecture des protections de paie')
  const personnes = (employes || []).filter(p => p?.id && p?.enterprise_id)
  const parEmploye = Object.fromEntries(personnes.map(p => [p.id, { statut: 'chargement', jours: {} }]))

  const resultats = await Promise.all(personnes.map(async employe => {
    try {
      const { data, error } = await client.rpc('encheck_planning_protections_lire', {
        p_enterprise: employe.enterprise_id,
        p_employee: employe.id,
        p_du: debut,
        p_au: fin,
      })
      if (error) throw error
      if (!data || data.complet !== true || data.verrous_periode_supportes !== true ||
          data.entreprise_id !== employe.enterprise_id || data.employee_id !== employe.id ||
          data.du !== debut || data.au !== fin || !Array.isArray(data.jours) || data.jours.length !== dates.length) {
        throw new Error('Réponse des protections incomplète')
      }
      const jours = {}
      for (let i = 0; i < dates.length; i += 1) {
        const statut = normaliserProtection(data.jours[i], dates[i])
        if (!statut) throw new Error('Statut de protection illisible')
        jours[dates[i]] = statut
      }
      return { employe, resultat: { statut: 'disponible', jours } }
    } catch (erreur) {
      return { employe, resultat: { statut: 'indisponible', jours: {}, erreur } }
    }
  }))
  for (const { employe, resultat } of resultats) parEmploye[employe.id] = resultat
  return { du: debut, au: fin, parEmploye }
}

export function presenterProtectionPlanning(protection) {
  if (!protection) return null
  const definitions = {
    libre: { libelle: '', niveau: 'bleu', infobulle: '' },
    confirmee: { libelle: 'Planning confirmé', niveau: 'bleu', infobulle: 'Planning confirmé. Cette date reste modifiable selon les règles Planning.' },
    verrouillee: { libelle: 'Verrouillée pour la paie', niveau: 'vert', infobulle: 'Verrouillée pour la paie — les modifications ordinaires sont bloquées.' },
    etablie: { libelle: 'Paie établie', niveau: 'rouge', infobulle: 'Paie établie pour cette période. Une correction nécessite un accès autorisé, un motif et une trace.' },
    historique_a_verifier: { libelle: 'Historique à vérifier', niveau: 'gris', infobulle: 'Une fiche ou une archive protège cette date ; son statut historique reste à vérifier.' },
    indisponible: { libelle: 'Protection indisponible', niveau: 'gris', infobulle: 'Le statut de protection n’a pas pu être vérifié. Les actions d’écriture restent bloquées.' },
  }
  return definitions[protection.etat] || null
}

export function estCaseProtegee(protection) {
  return !protection || protection.etat === 'indisponible' || protection.bloque === true
}

export function snapshotHoraireCase(horaireApplique, titre = '', couleur = null) {
  if (!horaireApplique) return null
  const teinte = typeof couleur === 'string' && /^#[0-9a-fA-F]{6}$/.test(couleur) ? couleur.toUpperCase() : null
  const titreNormalise = typeof titre === 'string' ? titre.trim().slice(0, 60) || null : null
  if (horaireApplique.isRest === true) return { etat: 'repos', titre: titreNormalise, couleur: teinte }
  const debut = String(horaireApplique.start_time || '').slice(0, 5)
  const fin = String(horaireApplique.end_time || '').slice(0, 5)
  if (!ISO_TIME.test(debut) || !ISO_TIME.test(fin) || debut === fin) return null
  const pause = horaireApplique.has_break === true
  const pauseDebut = pause ? String(horaireApplique.break_start || '').slice(0, 5) : null
  const pauseFin = pause ? String(horaireApplique.break_end || '').slice(0, 5) : null
  if (pause && (!ISO_TIME.test(pauseDebut || '') || !ISO_TIME.test(pauseFin || '') || pauseDebut === pauseFin)) return null
  return {
    etat: 'travail', debut, fin, pause,
    ...(pause ? { pause_debut: pauseDebut, pause_fin: pauseFin } : {}),
    titre: titreNormalise, couleur: teinte,
  }
}
