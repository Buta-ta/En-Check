// Indicateur de préparation, non preuve de conformité ou de calcul fiscal.
const identite = ['first_name', 'last_name', 'date_of_birth', 'nationality', 'hire_date', 'contract_type', 'cnps_number']
export function controlesPaie(emp) {
  const champs = { monthly: 'salaire_base', hourly: 'hourly_rate', daily: 'daily_rate' }
  const champSalaire = champs[emp?.salary_type]
  const taux = champSalaire ? emp?.[champSalaire] : null
  const remuneration = taux != null && taux !== '' && Number.isFinite(Number(taux)) && Number(taux) > 0
  const profil = emp?.profilPaie || null
  const renseigne = v => v != null && String(v).trim() !== ''
  const paiement = profil?.payment_method === 'especes' || profil?.payment_method === 'cheque' ||
    (profil?.payment_method === 'virement_bancaire' && (renseigne(profil.iban) || renseigne(profil.bank_account))) ||
    (profil?.payment_method === 'mobile_money' && (renseigne(profil.mobile_money_provider) && renseigne(profil.mobile_money_number)))
  return { remuneration, profil: Boolean(profil), paiement: Boolean(paiement) }
}

export function verifierCompletudePaie(emp) {
  const { remuneration, profil, paiement } = controlesPaie(emp)
  const controles = [
    ...identite.map(c => Boolean(emp?.[c] && String(emp[c]).trim())),
    remuneration, profil, paiement,
  ]
  return Math.round(controles.filter(Boolean).length / controles.length * 100)
}

/** Contrôles de préparation de la fiche, pas validation légale ni validation du bulletin. */
export function detailCompletudeFiche(emp, codePays, profil) {
  const present = (v) => v != null && String(v).trim() !== ''
  const controles = [
    ['Prénom', 'identite', present(emp?.first_name)],
    ['Nom', 'identite', present(emp?.last_name)],
    ['Date de naissance', 'civil_cnps', present(emp?.date_of_birth)],
    ['Nationalité', 'civil_cnps', present(emp?.nationality)],
    ["Date d’embauche", 'contrat', present(emp?.hire_date)],
    ['Type de contrat ou convention', 'contrat', present(emp?.contract_type)],
  ]
  if (codePays === 'BJ') controles.push(['Numéro CNSS', 'legal_paye', present(emp?.cnps_number)])
  const { remuneration, paiement } = controlesPaie({ ...emp, profilPaie: profil })
  controles.push(
    ['Mode et montant de rémunération', 'paie_paiement', remuneration],
    ['Éligibilité aux heures supplémentaires', 'paie_paiement', typeof profil?.overtime_eligible === 'boolean'],
    ['Mode et coordonnées de paiement', 'paie_paiement', paiement],
    ['Fréquence de paiement', 'paie_paiement', ['monthly', 'weekly'].includes(profil?.payment_frequency)],
  )
  const champs = controles.map(([label, onglet, rempli]) => ({ label, onglet, rempli }))
  return { champs, pourcentage: Math.round(champs.filter(c => c.rempli).length / champs.length * 100) }
}
