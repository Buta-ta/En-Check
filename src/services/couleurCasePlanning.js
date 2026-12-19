import { carteDeTeintes, causeRejetBase, normaliserTeinte } from './ecritureHorairesEmploye'

const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/

/**
 * Persiste une teinte propre à une date sans toucher aux colonnes de l'horaire
 * récurrent. Quand aucune affectation active n'existe, l'appelant garde le
 * choix dans le brouillon local du Planning plutôt que d'en créer une.
 */
export async function enregistrerCouleurCaseDatee(client, { employeeId, date, color, ligne }) {
  const dateObj = DATE_ISO.test(date || '') ? new Date(`${date}T00:00:00Z`) : null
  if (!employeeId || !dateObj || !Number.isFinite(dateObj.valueOf()) || dateObj.toISOString().slice(0, 10) !== date) {
    return { ok: false, message: 'La personne ou la date de cette case est indisponible ; aucune couleur n’a été enregistrée.' }
  }
  const normalisee = color === null ? { teinte: null } : normaliserTeinte(color)
  if (color !== null && !normalisee.teinte) {
    return { ok: false, message: 'Choisissez une couleur valide dans le nuancier ; aucune donnée horaire n’a été modifiée.' }
  }
  if (!ligne) return { ok: true, partagee: false, carte: null }
  if (!client?.from) {
    return { ok: false, message: 'La couleur de cette case n’a pas pu être enregistrée ; aucune modification horaire n’a été envoyée.' }
  }

  try {
    const { data: ligneLue, error: erreurLecture } = await client
      .from('employee_schedules')
      .select('employee_id, custom_day_colors')
      .eq('employee_id', employeeId)
      .eq('is_active', true)
      .maybeSingle()
    if (erreurLecture) throw erreurLecture
    if (!ligneLue || ligneLue.employee_id !== employeeId) {
      return { ok: false, message: 'L’affectation individuelle n’est plus disponible ; aucune couleur ni horaire n’a été modifié.' }
    }

    const brut = ligneLue.custom_day_colors
    const carteExistante = carteDeTeintes(ligneLue)
    if (carteExistante.retirees > 0 || (brut !== null && brut !== undefined && (typeof brut !== 'object' || Array.isArray(brut)))) {
      return { ok: false, message: 'Une autre case porte une couleur illisible. Rien n’a été changé : corrigez d’abord cette carte pour préserver toutes les autres dates.' }
    }

    const carte = { ...carteExistante.carte }
    if (normalisee.teinte) carte[date] = normalisee.teinte
    else delete carte[date]

    const { data: ecriture, error: erreurEcriture } = await client
      .from('employee_schedules')
      .update({ custom_day_colors: carte, updated_at: new Date().toISOString() })
      .eq('employee_id', employeeId)
      .eq('is_active', true)
      .select('employee_id')
      .maybeSingle()
    if (erreurEcriture) throw erreurEcriture
    if (ecriture?.employee_id !== employeeId) {
      return { ok: false, message: 'La ligne de planning a changé pendant l’enregistrement ; aucune couleur n’a été confirmée.' }
    }
    return { ok: true, partagee: true, carte }
  } catch (error) {
    console.error('Échec de sauvegarde de la couleur d’une case du Planning', error)
    return { ok: false, message: `Couleur non enregistrée : ${causeRejetBase(error)}` }
  }
}
