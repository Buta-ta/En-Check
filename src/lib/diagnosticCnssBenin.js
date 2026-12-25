import { quantiteAutomatiqueCnss } from './quantiteAutomatiqueCnss'
import { ventilerBulletinCnss } from './ventilationCnss'
import { lireConfirmationRegroupementCnss, regrouperBulletinsPartielsCnss } from './regroupementBulletinsCnss'
import { choisirRectificationCnss, quantiteConfirmeeCnss, profilConfirmeCnss, gainsConfirmesCnss } from './validationCnssLecture'


// La paie stocke les heures en décimal et les sources en minutes. L'affichage
// arrondit à la minute la plus proche sans modifier les valeurs comparées.
export function afficherDureeCnss(minutes) {
  const arrondi = Math.round(minutes)
  const prefixe = Math.abs(minutes - arrondi) > 1e-6 ? '≈ ' : ''
  return `${prefixe}${String(Math.floor(arrondi / 60)).padStart(2, '0')} h ${String(arrondi % 60).padStart(2, '0')}`
}

// L'aperçu historique ne doit pas reprendre l'original si une rectification
// potentiellement applicable existe : son état de validation reste à établir.
export function bulletinsApercuBenin(bulletins) {
  const rectifies = new Set(bulletins.filter(b => b.is_rectification === true && b.is_deleted !== true).map(b => b.employee_id))
  return bulletins.filter(b => !rectifies.has(b.employee_id) && b.est_vivant !== false && b.is_deleted !== true && !b.is_rectification)
}

// Diagnostic de lecture, non autorisation de dépôt. Les fiches actuelles ne
// constituent pas un registre historique exhaustif et RLS peut masquer des lignes.
export function diagnostiquerCnssBenin({ enterpriseId, debut, fin, salaries, bulletins, validations = null, regroupements = null }) {
  const anomalies = []
  const lignes = []
  const anomaliesParSalarie = {}
  const origineAnomalies = {}
  let salarieCourant = null
  const signaler = (nom, message) => {
    if (salarieCourant) origineAnomalies[anomalies.length] = { employeeId: salarieCourant, message }
    anomalies.push(`${nom} : ${message}`)
    if (salarieCourant) (anomaliesParSalarie[salarieCourant] ||= []).push(message)
  }
  if (!Array.isArray(salaries) || !Array.isArray(bulletins)) return { lignes, anomalies: ['Lecture du périmètre indisponible.'], complet: false }
  const employes = new Map(salaries.map(s => [s.id, s]))
  const parEmploye = new Map()
  for (const b of bulletins) {
    if (b.enterprise_id !== enterpriseId) { anomalies.push('Bulletin hors entreprise : lecture incohérente.'); continue }
    if (!employes.has(b.employee_id)) { anomalies.push(`Bulletin ${b.id || 'sans identifiant'} : fiche salarié inaccessible.`); continue }
    const liste = parEmploye.get(b.employee_id) || []
    liste.push(b); parEmploye.set(b.employee_id, liste)
  }
  for (const s of salaries) {
    salarieCourant = s.id
    const nom = [s.first_name, s.last_name].filter(Boolean).join(' ') || s.id || 'Salarié sans identité'
    const bs = parEmploye.get(s.id) || []
    // Une date d'embauche ou de départ historique n'est pas forcément connue.
    // En cas de doute, le salarié reste dans le diagnostic, jamais exclu.
    if (!bs.length && ((s.hire_date && s.hire_date > fin) || (s.date_depart_effectif && s.date_depart_effectif < debut))) continue
    if (bs.length && ((s.hire_date && s.hire_date > fin) || (s.date_depart_effectif && s.date_depart_effectif < debut))) signaler(nom, 'bulletin sur la période mais dates d’emploi hors période : vérifier la fiche et la paie.')
    if (!s.hire_date) signaler(nom, 'date d’embauche absente ; présence sur la période inconnue.')
    if (!s.cnps_number) signaler(nom, 'numéro CNSS manquant.')
    if (!bs.length) { signaler(nom, 'aucun bulletin visible pour la période.'); continue }
    // La lecture inclut tous les bulletins qui chevauchent le mois. Ne pas
    // ignorer un second bulletin courant de période partielle : sa présence
    // rend le choix du bulletin mensuel ambigu, même si un mois complet existe.
    const periodesPartielles = bs.filter(b => b.est_vivant === true && b.is_deleted === false &&
      b.is_rectification !== true && (b.period_start !== debut || b.period_end !== fin))
    if (periodesPartielles.length) {
      const confirmation = lireConfirmationRegroupementCnss({ regroupements, bulletins: bs, enterpriseId, employeeId: s.id, debut, fin })
      if (confirmation) {
        try {
          const candidatsRegroupes = confirmation.bulletinIds.map(id => {
            const courant = bs.find(b => b.id === id)
            const contexte = { bulletin: courant, validations, enterpriseId, employeeId: s.id, debut: courant.period_start, fin: courant.period_end }
            const profil = profilConfirmeCnss(contexte)
            const type = profil.etat === 'confirme' ? profil.type : courant.details?.profile?.salary_type
            const historique = profil.etat === 'confirme' || (profil.etat === 'absent' && courant.details?.sources?.cnss_qualite?.origine_profil === 'profil_lu' && courant.details?.sources?.cnss_qualite?.profil_effectif_periode === 'verifie')
            if (!historique || (profil.etat === 'confirme' && courant.details?.profile?.salary_type && courant.details.profile.salary_type !== type)) throw new Error('type historique à vérifier')
            const nature = type === 'monthly' ? 'jours' : 'heures'
            const quantiteConfirmee = quantiteConfirmeeCnss({ ...contexte, nature }) || quantiteAutomatiqueCnss({ ...contexte, nature })
            const classement = gainsConfirmesCnss(contexte)
            if (classement.etat === 'invalide') throw new Error('classement des gains à vérifier')
            const ventilation = ventilerBulletinCnss(classement.etat === 'confirme' ? { ...courant, details: { ...courant.details, earnings: classement.gains } } : courant)
            if (!ventilation.ok) throw new Error('ventilation des gains à vérifier')
            return { ...courant, typeConfirme: type, sourceProfil: profil.etat === 'confirme' ? profil.source : 'Profil historique vérifié dans le bulletin', quantiteConfirmee, ventilation: ventilation.ventilation }
          })
          const r = regrouperBulletinsPartielsCnss({ enterpriseId, employeeId: s.id, debut, fin, bulletins: candidatsRegroupes, confirmation })
          lignes.push({ employeeId: s.id, nom, type: r.type, profilHistoriqueVerifie: true, sourceProfil: candidatsRegroupes.map(b => b.sourceProfil).join(' ; '),
            bulletinId: r.bulletinIds[0], bulletinIds: r.bulletinIds, totalPaie: r.totalPaie,
            quantiteConfirmee: { valeur: r.quantite, source: candidatsRegroupes.map(b => b.quantiteConfirmee.source).join(' ; ') }, ventilation: r.ventilation })
          signaler(nom, 'bulletins partiels regroupés sur confirmation employeur ; contrôler les montants et le périmètre.')
        } catch { signaler(nom, 'regroupement confirmé mais type, quantités ou gains des bulletins restent à vérifier.') }
      } else signaler(nom, 'bulletin courant de période différente chevauchant le mois : choix des bulletins à vérifier.')
      continue
    }
    const candidats = bs.filter(b => b.est_vivant === true && b.is_deleted === false && b.period_start === debut && b.period_end === fin && b.is_rectification !== true)
    const rectifications = bs.filter(b => b.is_rectification === true && b.is_deleted !== true)
    let b = null
    if (rectifications.length) {
      const choix = choisirRectificationCnss({ bulletins: bs, validations, enterpriseId, employeeId: s.id, debut, fin })
      if (!choix.bulletin) {
        signaler(nom, `rectification présente : validation et choix de la version à vérifier avant déclaration (${choix.raison}).`)
        if (candidats.length !== 1) signaler(nom, 'bulletin courant unique et période complète non établis.')
        if (rectifications.length > 1) signaler(nom, 'plusieurs rectifications visibles : ordre et version applicables à vérifier.')
        for (const r of rectifications) {
          if (!r.original_payslip_id || !bs.some(o => o.id === r.original_payslip_id && o.is_rectification !== true && o.is_deleted === false && o.period_start === r.period_start && o.period_end === r.period_end)) signaler(nom, 'bulletin d’origine de la rectification absent ou incohérent.')
          if (r.status !== 'sent' || !r.sent_at) signaler(nom, 'rectification non remise ou statut inconnu ; ne pas la déclarer automatiquement.')
        }
        continue
      }
      b = choix.bulletin
      signaler(nom, 'rectification confirmée pour contrôle indicatif ; exhaustivité et export restent à vérifier.')
    } else {
      if (candidats.length !== 1) { signaler(nom, 'bulletin courant unique et période complète non établis.'); continue }
      b = candidats[0]
    }
    if (!b.sent_at || b.status !== 'sent') signaler(nom, 'bulletin non remis ou statut inconnu.')
    const profil = profilConfirmeCnss({ bulletin: b, validations, enterpriseId, employeeId: s.id, debut, fin })
    const typeBulletin = b.details?.profile?.salary_type
    const type = profil.etat === 'confirme' ? profil.type : typeBulletin
    const profilHistoriqueVerifie = profil.etat === 'confirme' || (profil.etat === 'absent' && ['monthly', 'hourly', 'daily'].includes(type) && b.details?.sources?.cnss_qualite?.origine_profil === 'profil_lu' && b.details?.sources?.cnss_qualite?.profil_effectif_periode === 'verifie')
    if (!profilHistoriqueVerifie) signaler(nom, 'type de rémunération historique non établi.')
    if (profil.etat === 'confirme' && typeBulletin && typeBulletin !== profil.type) signaler(nom, 'type de paie confirmé différent du bulletin : vérifier la correction avant déclaration.')
    const qualite = b.details?.sources?.cnss_qualite
    const observations = qualite?.diagnostic_pointages
    if (observations?.disponible === false) signaler(nom, 'pointages illisibles au calcul de la paie.')
    // Comparaison indicative avec le résultat des pointages conservé au calcul
    // du bulletin. La lecture n'est pas nécessairement exhaustive et n'écrase
    // ni le bulletin ni une régularisation confirmée par l'employeur.
    if (b.details?.sources?.encheck) {
      const source = b.details.sources.encheck
      const nombre = v => (typeof v === 'number' || (typeof v === 'string' && v.trim())) && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : null
      const joursSource = nombre(source?.workedDays), joursBulletin = nombre(b.worked_days)
      const minutesSource = nombre(source?.totalWorkedMinutes), heuresBulletin = nombre(b.worked_hours)
      if (joursSource !== null && joursBulletin !== null && Math.abs(joursSource - joursBulletin) > 1e-7) signaler(nom, `jours du bulletin (${joursBulletin}) différents de la donnée de paie conservée (${joursSource}) : vérifier.`)
      if (minutesSource !== null && heuresBulletin !== null && Math.abs(minutesSource - heuresBulletin * 60) > 1e-6) signaler(nom, `heures du bulletin (${afficherDureeCnss(heuresBulletin * 60)}) différentes de la donnée de paie conservée (${afficherDureeCnss(minutesSource)}) : vérifier.`)
    }
    const temps = b.details?.sources?.cnss_rapprochement_temps
    if (temps?.disponible && Array.isArray(temps.anomalies)) {
      if (temps.anomalies.includes('absence_et_presence_a_verifier')) signaler(nom, 'présence et absence approuvée sur des dates communes : vérifier.')
      if (temps.anomalies.includes('minutes_brutes_et_paie_differentes')) signaler(nom, 'durée brute des sessions différente des minutes conservées en paie : vérifier les pauses et corrections.')
    }
    const motifsPointage = {
      aucun_pointage: 'aucun pointage lu pour cette paie.',
      seuil_non_etabli: 'seuil d’appariement des pointages non établi.',
      sortie_estimee: 'sortie estimée présente parmi les pointages.',
      estimation_non_validee: 'estimation non validée présente.',
      entree_sans_sortie: 'entrée sans sortie appariée.',
      sortie_sans_entree: 'sortie sans entrée appariée.',
      duree_hors_seuil: 'durée de pointage hors seuil d’appariement.',
      duree_invalide: 'durée de pointage invalide.',
      ordre_ambigu: 'ordre de pointages simultanés ambigu.',
      pointage_invalide: 'pointage invalide ou incomplet.',
    }
    for (const code of Array.isArray(observations?.anomalies) ? observations.anomalies : []) if (motifsPointage[code]) signaler(nom, motifsPointage[code])
    const classement = gainsConfirmesCnss({ bulletin: b, validations, enterpriseId, employeeId: s.id, debut, fin })
    if (classement.etat === 'invalide') signaler(nom, 'classement CNSS des gains périmé ou incohérent ; nouvelle vérification nécessaire.')
    const bulletinVentilation = classement.etat === 'confirme' ? { ...b, details: { ...b.details, earnings: classement.gains } } : b
    const ventilation = classement.etat === 'invalide' ? { ok: false, anomalies: [], ventilation: null } : ventilerBulletinCnss(bulletinVentilation)
    for (const erreur of ventilation.anomalies) signaler(nom, erreur)
    // Une quantité confirmée est celle qui sera proposée. Avant confirmation,
    // signaler explicitement les valeurs absentes ou les zéros ambigus.
    const natureQuantite = type === 'monthly' ? 'jours' : ['hourly', 'daily'].includes(type) ? 'heures' : null
    const contexteQuantite = { bulletin: b, validations, nature: natureQuantite, enterpriseId, employeeId: s.id, debut, fin }
    const quantiteConfirmee = natureQuantite ? quantiteConfirmeeCnss(contexteQuantite) || quantiteAutomatiqueCnss(contexteQuantite) : null
    if (natureQuantite && !quantiteConfirmee) {
      const valeur = natureQuantite === 'jours' ? b.worked_days : b.worked_hours
      const nombre = typeof valeur === 'number' ? valeur : typeof valeur === 'string' && valeur.trim() ? Number(valeur) : NaN
      if (!Number.isFinite(nombre) || nombre < 0) signaler(nom, `${natureQuantite} du bulletin absents ou invalides ; vérification nécessaire.`)
      else if (nombre === 0) signaler(nom, `${natureQuantite} du bulletin à zéro : valeur réelle ou donnée absente à vérifier.`)
      if (natureQuantite === 'jours') signaler(nom, 'jours déclarables non vérifiés : le zéro de paie peut représenter une donnée absente.')
      else signaler(nom, 'heures réelles non certifiées pour cette période.')
    }
    lignes.push({ employeeId: s.id, nom, type: type || null, profilHistoriqueVerifie, sourceProfil: profil.etat === 'confirme' ? profil.source : profilHistoriqueVerifie ? 'Profil historique vérifié dans le bulletin' : null, bulletinId: b.id, quantiteConfirmee, ventilation: ventilation.ok ? ventilation.ventilation : null })
  }
  anomalies.push('Exhaustivité des salariés et des bulletins non démontrée par une lecture navigateur ; vérifier les brouillons avant toute utilisation.')
  return { lignes, anomalies, anomaliesParSalarie, origineAnomalies, complet: false }
}
