// Fonctions pures : aucun accès réseau, aucune donnée personnelle dans les sorties.
// Le planificateur doit assurer l'unicité durable (entreprise, jour et destinataire).
export function echeanceResumeQuotidien(instant, fuseau) {
  const date = new Date(instant)
  if (!Number.isFinite(date.getTime()) || typeof fuseau !== 'string' || !fuseau.trim()) return null
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: fuseau, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', hourCycle: 'h23',
    }).formatToParts(date)
    const part = (name) => parts.find((p) => p.type === name)?.value
    if (part('hour') !== '18') return null
    return `${part('year')}-${part('month')}-${part('day')}`
  } catch {
    // Un fuseau absent ou invalide ne doit pas déclencher un envoi à une heure supposée.
    return null
  }
}

// Chaque appel traite une entreprise et, pour un employé, une seule identité.
// Les lignes dont l'entreprise ou l'identité ne correspondent pas sont exclues.
export function compterActiviteResume({ entrepriseId, employeId = null, pointages = [], demandes = [] }) {
  if (!entrepriseId || (employeId !== null && !employeId)) throw new Error('Périmètre obligatoire')
  const appartient = (ligne) => ligne && ligne.enterprise_id === entrepriseId &&
    (employeId === null || ligne.employee_id === employeId)
  const points = pointages.filter(appartient)
  const conges = demandes.filter(appartient)
  return {
    pointages: points.length,
    demandes: conges.length,
    demandesEnAttente: conges.filter((d) => d.status === 'pending').length,
  }
}

// Destinataires individuels uniquement : pas de copie groupée exposant d'autres adresses.
// Les rôles personnalisés sont exclus tant que leurs droits ne sont pas évalués
// explicitement pour chaque rubrique du résumé.
export function selectionnerDestinatairesResume({ entrepriseId, admins = [], liens = [], employes = [], comptes = [], rolesPersonnalises = [], adressesVerifiees = [] }) {
  if (!entrepriseId) throw new Error('Entreprise obligatoire')
  const comptesParId = new Map(comptes.map((compte) => [compte.id, compte]))
  const adresseUtilisable = (email) => typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
    !/@[^@]*\.local$/i.test(email) && !/@espace\.encheck\./i.test(email)
  const adresses = (userId) => {
    const compte = comptesParId.get(userId)
    const email = typeof compte?.email === 'string' ? compte.email.trim() : ''
    return compte?.email_confirmed_at && adresseUtilisable(email) ? email : null
  }
  const exclus = new Set(rolesPersonnalises.map((role) => role.admin_id))
  const rattaches = new Set(liens.filter((l) => l.enterprise_id === entrepriseId && l.is_active === true).map((l) => l.admin_id))
  const resultat = []
  for (const admin of admins) {
    if (!admin?.id || !rattaches.has(admin.id) || admin.is_active !== true || admin.alertes_email !== true || exclus.has(admin.id) || !['admin', 'manager', 'super_admin'].includes(admin.role)) continue
    const email = adresses(admin.user_id)
    // Certaines RPC vérifient l'adresse de la fiche contre celle du compte Auth.
    if (email && typeof admin.email === 'string' && admin.email.toLowerCase() === email.toLowerCase()) resultat.push({ type: 'admin', id: admin.id, email })
  }
  for (const employe of employes) {
    if (!employe?.id || employe.enterprise_id !== entrepriseId || employe.is_active !== true) continue
    // La liste doit provenir exclusivement d'un stockage serveur vérifié, jamais du client.
    // Le rattachement aux trois identités empêche la réutilisation après transfert de compte.
    const verification = adressesVerifiees.find((v) => employe.user_id && v.employee_id === employe.id &&
      v.user_id === employe.user_id && v.enterprise_id === entrepriseId)
    const adresseConfirmee = typeof verification?.email === 'string' ? verification.email.trim() : ''
    const email = verification
      ? (verification.confirmed_at && adresseUtilisable(adresseConfirmee) ? adresseConfirmee : null)
      : adresses(employe.user_id)
    if (email) resultat.push({ type: 'employe', id: employe.id, email })
  }
  return resultat
}

// Consentement explicite par entreprise : toute valeur absente ou ambiguë refuse.
export function resumeQuotidienAutorise(entreprise, parametres) {
  return Boolean(entreprise?.id && entreprise.is_active === true &&
    parametres?.enterprise_id === entreprise.id && parametres.resume_quotidien_actif === true)
}

// Garde conservatrice : ne pas utiliser les cent derniers crédits pour le
// résumé. Une réponse inconnue ne prouve pas la capacité et interdit l'envoi.
export function capaciteResumeDepuisCompte(compte) {
  const plans = Array.isArray(compte?.plan) ? compte.plan : []
  const limites = plans.filter((plan) => plan?.type === 'free' && plan.creditsType === 'sendLimit')
  if (limites.length !== 1 || !Number.isSafeInteger(limites[0].credits) || limites[0].credits < 0) return 0
  return Math.max(0, Math.min(10, limites[0].credits - 100))
}
