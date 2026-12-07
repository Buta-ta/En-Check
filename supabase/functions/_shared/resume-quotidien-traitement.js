import { echeanceResumeQuotidien, resumeQuotidienAutorise } from './resume-quotidien.js'

// Le travailleur dépend d'un adaptateur serveur injecté ; aucun privilège ou
// appel fournisseur n'est accessible depuis le navigateur.
export async function traiterResumes(adapter, maintenant = new Date()) {
  const entreprises = await adapter.entreprisesActives()
  const bilan = { entreprises: 0, prepares: 0, acceptes: 0, echoues: 0, incertains: 0, annules: 0 }
  for (const entreprise of entreprises) {
    const jour = echeanceResumeQuotidien(maintenant, entreprise.timezone)
    if (!jour) continue
    const config = await adapter.configuration(entreprise.id)
    if (!resumeQuotidienAutorise(entreprise, config)) continue
    bilan.entreprises += 1
    const destinataires = await adapter.destinataires(entreprise.id)
    for (const destinataire of destinataires) {
      // Contrainte unique en base : deux lancements concurrents ne créent pas
      // deux tâches pour la même personne et la même journée locale.
      if (await adapter.preparer(entreprise.id, jour, destinataire)) bilan.prepares += 1
    }
  }
  // Refus par défaut si le solde fournisseur ne peut pas être vérifié.
  let capacite = 0
  try { capacite = await adapter.capaciteFournisseur() } catch { /* aucun envoi */ }
  if (!Number.isInteger(capacite) || capacite < 1 || capacite > 10) {
    bilan.quotaBloque = true
    return bilan
  }
  // Dix tâches au plus en parallèle : chaque réservation reste durable en cas d’arrêt.
  const taches = await adapter.reclamer(capacite)
  await Promise.all(taches.map(async (tache) => {
    let tentativeFournisseur = false
    try {
      const entreprise = await adapter.entreprise(tache.enterprise_id)
      const config = await adapter.configuration(tache.enterprise_id)
      if (!resumeQuotidienAutorise(entreprise, config)) {
        await adapter.terminer(tache.id, 'annule'); bilan.annules += 1; return
      }
      // Recalcule les droits et adresses à l'instant de l'envoi, pas au moment
      // de la mise en file : un opt-out ou une révocation n'est pas ignoré.
      const personne = (await adapter.destinataires(entreprise.id)).find((d) => d.type === tache.destinataire_type && d.id === tache.destinataire_id)
      if (!personne) { await adapter.terminer(tache.id, 'annule'); bilan.annules += 1; return }
      const fenetre = await adapter.fenetre(tache.jour_local, entreprise.timezone)
      const resume = await adapter.resume(entreprise.id, personne, fenetre)
      // Une exception ou un timeout lors de l'appel fournisseur est incertain :
      // ne jamais relancer aveuglément un courrier déjà peut-être accepté.
      let resultat
      tentativeFournisseur = true
      try { resultat = await adapter.envoyer(entreprise, personne, tache.jour_local, resume) }
      catch { await adapter.terminer(tache.id, 'incertain'); bilan.incertains += 1; return }
      if (resultat === 'accepte') { await adapter.terminer(tache.id, 'accepte'); bilan.acceptes += 1 }
      else { await adapter.terminer(tache.id, 'echec'); bilan.echoues += 1 }
    } catch {
      // Aucun appel fournisseur n'a eu lieu si la préparation échoue.
      // Une erreur d'écriture après l'appel laisse la ligne en cours, sans retry.
      if (!tentativeFournisseur) {
        try { await adapter.terminerAvantEnvoi(tache.id) } catch { /* conserver la trace en cours */ }
        bilan.echoues += 1
      } else {
        bilan.incertains += 1
      }
    }
  }))
  return bilan
}
