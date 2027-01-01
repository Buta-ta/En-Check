import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { preparerIdentitesAccidentCnss } from '../lib/preparationAccidentCnss'
import BrouillonAccidentCnss from './BrouillonAccidentCnss'

const RUBRIQUES = [
  ['employeur', 'nom', 'Employeur'],
  ['employeur', 'adressePostale', 'Adresse postale employeur'],
  ['employeur', 'telephone', 'Téléphone employeur'],
  ['employeur', 'numeroCnss', 'Numéro CNSS employeur'],
  ['victime', 'nom', 'Nom de la victime'],
  ['victime', 'prenoms', 'Prénoms de la victime'],
  ['victime', 'naissance', 'Date de naissance'],
  ['victime', 'embauche', 'Date d’embauche'],
  ['victime', 'profession', 'Poste (profession à confirmer)'],
  ['victime', 'adressePostale', 'Adresse postale du salarié'],
]

// Cette aide ne sauvegarde ni ne remplit le PDF. Les droits RH sont contrôlés
// côté serveur avant toute lecture complémentaire. Les données sont liées aux
// deux identifiants pour qu'une ancienne réponse ne suive pas un changement.
export default function PreparationIdentiteAccidentCnss({ entrepriseId, employeeId, accident }) {
  const [resultat, setResultat] = useState(null)
  const cle = JSON.stringify([entrepriseId, employeeId])

  useEffect(() => {
    let actif = true
    if (!entrepriseId || !employeeId) return () => { actif = false }
    const cleLecture = JSON.stringify([entrepriseId, employeeId])
    async function charger() {
      try {
        const droit = await supabase.rpc('encheck_hr_profile_read', {
          // Sans salarié, la RPC retourne les droits sans charger le profil RH privé.
          p_enterprise: entrepriseId, p_employee: null,
        })
        if (!actif) return
        if (droit.error || !droit.data) {
          setResultat({ cle: cleLecture, statut: 'erreur' })
          return
        }
        if (droit.data.can_read !== true) {
          setResultat({ cle: cleLecture, statut: 'refuse' })
          return
        }
        const [ent, emp] = await Promise.all([
          supabase.from('enterprises')
            .select('id, name, adresse_postale, telephone, cnps_employeur, cnss_employer_number')
            .eq('id', entrepriseId).maybeSingle(),
          supabase.from('employees')
            .select('id, enterprise_id, last_name, first_name, date_of_birth, hire_date, position, adresse_postale')
            .eq('enterprise_id', entrepriseId).eq('id', employeeId).maybeSingle(),
        ])
        if (!actif) return
        const champs = preparerIdentitesAccidentCnss({
          entrepriseId, employeeId,
          entreprise: ent.data, employee: emp.data,
          lectureEntreprise: !ent.error && ent.data ? 'ok' : 'erreur',
          lectureEmployee: !emp.error && emp.data ? 'ok' : 'erreur',
        })
        setResultat({ cle: cleLecture, statut: 'ok', champs })
      } catch {
        if (actif) setResultat({ cle: cleLecture, statut: 'erreur' })
      }
    }
    charger()
    return () => { actif = false }
  }, [entrepriseId, employeeId])

  if (!employeeId) return <p>Choisissez un salarié pour consulter les informations de fiche accessibles.</p>
  if (!resultat || resultat.cle !== cle) return <p role="status">Lecture des fiches…</p>
  if (resultat.statut === 'refuse') return <p role="status">Informations de fiche indisponibles avec vos droits. Complétez le formulaire CNSS séparément.</p>
  if (resultat.statut === 'erreur') return <p role="status">Lecture des fiches impossible. Réessayez en rouvrant la saisie ; une erreur n’est pas une information manquante.</p>

  return <div>
    <p>Informations issues des fiches actuelles, à vérifier pour la date de l’accident. Elles ne modifient pas le formulaire CNSS.</p>
    <dl className="acc-cnss-identites">
      {RUBRIQUES.map(([groupe, cleChamp, libelle]) => {
        const champ = resultat.champs[groupe][cleChamp]
        const valeur = champ.statut === 'a_confirmer' ? champ.valeur
          : champ.statut === 'conflit' ? 'Numéros différents : à vérifier'
            : champ.statut === 'non_renseigne' ? 'Non renseigné dans la fiche'
              : 'Lecture indisponible'
        return <div key={`${groupe}-${cleChamp}`}><dt>{libelle}</dt><dd>{valeur}{champ.statut === 'a_confirmer' && <small> · {champ.source} · à confirmer</small>}</dd></div>
      })}
    </dl>
    <BrouillonAccidentCnss key={cle} identites={resultat.champs} accident={accident} />
  </div>
}
