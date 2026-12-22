import { preparerListesCnss } from './preparationCnssBenin'

// Rapprochement visible dans l'écran, mais jamais une déclaration déposable :
// ni RLS ni plusieurs lectures navigateur ne prouvent le périmètre historique.
export function controlePreparationCnss({ diagnostic, salaries, bulletins, numeroEmployeur, annee, mois }) {
  const vide = message => ({ groupes: { mois: [], heure: [] }, anomalies: [message], complet: false, deposable: false })
  if (!diagnostic || !Array.isArray(diagnostic.lignes) || !Array.isArray(salaries) || !Array.isArray(bulletins)) return vide('Données de contrôle indisponibles.')
  const employes = new Map(salaries.map(s => [s.id, s]))
  const paies = new Map(bulletins.map(b => [b.id, b]))
  if (employes.size !== salaries.length || paies.size !== bulletins.length) return vide('Identifiants de salariés ou de bulletins en double.')
  const anomalies = []
  const sources = new Map()
  const retenus = []
  for (const ligne of diagnostic.lignes) {
    const salarie = employes.get(ligne.employeeId), b = paies.get(ligne.bulletinId)
    if (!salarie || !b || b.employee_id !== salarie.id || b.status !== 'sent' || !b.sent_at) {
      anomalies.push(`${ligne.nom} : bulletin ou fiche inaccessible, ou bulletin non remis.`); continue
    }
    if (ligne.profilHistoriqueVerifie && b.details?.profile?.salary_type && b.details.profile.salary_type !== ligne.type) {
      anomalies.push(`${ligne.nom} : type confirmé différent du bulletin ; correction à vérifier.`); continue
    }
    if (!ligne.profilHistoriqueVerifie) {
      anomalies.push(`${ligne.nom} : type de rémunération historique à vérifier.`); continue
    }
    if (!ligne.quantiteConfirmee) {
      anomalies.push(`${ligne.nom} : quantité du bulletin à confirmer avec sa source.`); continue
    }
    const q = ligne.quantiteConfirmee.valeur
    sources.set(salarie.id, { bulletinId: b.id, bulletinIds: ligne.bulletinIds || [b.id], source: ligne.quantiteConfirmee.source, sourceProfil: ligne.sourceProfil })
    retenus.push({ id: salarie.id, type: ligne.type, numeroCnss: salarie.cnps_number,
      nom: salarie.last_name, prenoms: salarie.first_name, embauche: salarie.hire_date, depart: salarie.date_depart_effectif,
      jours: ligne.type === 'monthly' ? q : null, heures: ligne.type !== 'monthly' ? q : null,
      // Ce marqueur ne vit que dans ce contrôle non exportable : la source est
      // une confirmation humaine, pas une preuve automatique des pointages.
      heuresFiables: ligne.type !== 'monthly', joursFiables: ligne.type === 'monthly', totalPaie: ligne.totalPaie ?? (b.gross_salary == null ? null : Number(b.gross_salary)), ventilation: ligne.ventilation })
  }
  const preparation = preparerListesCnss({ numeroEmployeur, annee, mois, salaries: retenus })
  const groupes = Object.fromEntries(Object.entries(preparation.groupes).map(([type, lignes]) => [type,
    lignes.map(l => ({ ...l, ...sources.get(l.id) }))]))
  return { groupes, anomalies: [...anomalies, ...preparation.anomalies], complet: false, deposable: false }
}

/**
 * Proposition non fiable destinée à un contrôle serveur transactionnel. Elle
 * ne stocke rien et ne certifie pas le périmètre. Elle peut uniquement servir
 * à générer un brouillon local explicitement identifié comme non certifié.
 */
export function proposerPhotographieCnss({ controle, diagnostic, salaries, bulletins, validations, enterpriseId, numeroEmployeur, annee, mois }) {
  if (!controle || !diagnostic || !Array.isArray(salaries) || !Array.isArray(bulletins) || !Array.isArray(validations) ||
      !enterpriseId || !numeroEmployeur || !Number.isInteger(annee) || annee < 2000 || annee > 2100 || !Number.isInteger(mois) || mois < 1 || mois > 12 ||
      !Array.isArray(controle.anomalies) || controle.anomalies.length || !Array.isArray(controle.groupes?.mois) || !Array.isArray(controle.groupes?.heure)) {
    throw new Error('Contrôle incomplet : aucune proposition de photographie.')
  }
  const debut = `${annee}-${String(mois).padStart(2, '0')}-01`
  const fin = `${annee}-${String(mois).padStart(2, '0')}-${String(new Date(Date.UTC(annee, mois, 0)).getUTCDate()).padStart(2, '0')}`
  const lignes = [...controle.groupes.mois, ...controle.groupes.heure]
  const ids = new Set(lignes.map(l => l.id))
  if (!lignes.length || ids.size !== lignes.length || new Set(salaries.map(s => s.id)).size !== salaries.length ||
      new Set(bulletins.map(b => b.id)).size !== bulletins.length || !Array.isArray(diagnostic.lignes)) {
    throw new Error('Périmètre vide ou ambigu : aucune proposition de photographie.')
  }
  for (const s of salaries) {
    const horsPeriode = (s.hire_date && s.hire_date > fin) || (s.date_depart_effectif && s.date_depart_effectif < debut)
    if (!horsPeriode && !ids.has(s.id)) throw new Error('Salarié potentiellement concerné sans ligne : aucune proposition.')
  }
  // Même si la fiche situe la sortie avant le mois, un bulletin visible sur
  // cette période signale une contradiction qui interdit l'omission silencieuse.
  for (const b of bulletins) {
    const concerne = b.enterprise_id === enterpriseId && b.is_deleted !== true &&
      (b.est_vivant !== false || b.is_rectification === true) &&
      b.period_start && b.period_end && b.period_start <= fin && b.period_end >= debut
    if (concerne && !ids.has(b.employee_id)) throw new Error('Bulletin potentiellement concerné sans salarié dans la proposition.')
  }
  const ref = new Map(bulletins.map(b => [b.id, b]))
  const references = lignes.flatMap(l => {
    const idsBulletins = l.bulletinIds || [l.bulletinId]
    if (!Array.isArray(idsBulletins) || !idsBulletins.length || new Set(idsBulletins).size !== idsBulletins.length) throw new Error('Références de bulletins ambiguës.')
    return idsBulletins.map(id => {
      const b = ref.get(id)
      const ligneDiagnostic = diagnostic.lignes.find(d => d.employeeId === l.id)
      if (!l.sourceProfil || !l.source || !b || b.employee_id !== l.id || b.enterprise_id !== enterpriseId || b.is_deleted !== false ||
          b.status !== 'sent' || !b.sent_at || !Number.isInteger(b.version) || b.version < 1 ||
          !b.period_start || !b.period_end || b.period_start < debut || b.period_end > fin || b.period_start > b.period_end ||
          !ligneDiagnostic || !(ligneDiagnostic.bulletinIds || [ligneDiagnostic.bulletinId]).includes(b.id) ||
          (idsBulletins.length === 1 && (b.period_start !== debut || b.period_end !== fin))) {
        throw new Error('Bulletin, validation ou période non établis : aucune proposition.')
      }
      return { id: b.id, employeeId: b.employee_id, version: b.version, periodStart: b.period_start, periodEnd: b.period_end, sentAt: b.sent_at }
    })
  })
  const champs = ['id', 'numeroCnss', 'nom', 'prenoms', 'embauche', 'depart', 'quantite', 'brut', 'rappel', 'periodeRappel', 'retraite', 'licenciement', 'autres']
  const propre = lignesGroupe => lignesGroupe.map(l => Object.fromEntries(champs.map(k => [k, l[k]])))
  return { schemaVersion: 1, nature: 'liste_cnss_benin', enterpriseId, numeroEmployeur,
    periode: { annee, mois, debut, fin }, groupes: { mois: propre(controle.groupes.mois), heure: propre(controle.groupes.heure) }, bulletins: references }
}
