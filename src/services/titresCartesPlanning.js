import { causeRejetBase } from './ecritureHorairesEmploye.js';

const RPC_LIRE = 'encheck_planning_titres_cartes_lire';
const RPC_ENREGISTRER = 'encheck_planning_titre_carte_enregistrer';
const TITRE_MAX = 60;

function normaliserTitre(titre) {
  return typeof titre === 'string' ? titre.trim() : '';
}

function normaliserUUID(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function normaliserDate(value) {
  if (typeof value !== 'string') return null;
  const texte = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texte)) return null;
  const date = new Date(`${texte}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === texte ? texte : null;
}

function estUUID(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function validerPerimetre({ enterpriseId, employeeIds, fromDate, toDate }) {
  const entreprise = normaliserUUID(enterpriseId);
  const employes = Array.isArray(employeeIds) ? employeeIds.map(normaliserUUID) : [];
  const debut = normaliserDate(fromDate);
  const fin = normaliserDate(toDate);
  const plage = debut && fin
    ? Date.parse(`${fin}T00:00:00.000Z`) - Date.parse(`${debut}T00:00:00.000Z`)
    : -1;

  if (!estUUID(entreprise) || !employes.length || employes.length > 500
    || employes.some((id) => !estUUID(id)) || new Set(employes).size !== employes.length
    || !debut || !fin || plage < 0 || plage > 365 * 24 * 60 * 60 * 1000) {
    return { error: 'Périmètre de lecture des titres invalide.' };
  }
  return { entreprise, employes, debut, fin };
}

export function validerTitreCartePlanning(titre) {
  if (titre === null || typeof titre === 'string' && !titre.trim()) return { titre: null };
  if (typeof titre !== 'string') return { error: 'Le titre doit être un texte.' };
  const valeur = titre.trim();
  if (Array.from(valeur).length > TITRE_MAX) {
    return { error: `Le titre ne peut pas dépasser ${TITRE_MAX} caractères.` };
  }
  return { titre: valeur || null };
}

function extraireTitres(data, { entreprise, employes, debut, fin }) {
  if (!data || typeof data !== 'object' || data.complet !== true
    || normaliserUUID(data.entreprise_id) !== entreprise
    || !Array.isArray(data.employees) || !Array.isArray(data.titres)) return null;
  const attendus = [...employes].sort();
  const retour = data.employees.map(normaliserUUID).sort();
  if (retour.length !== attendus.length
    || retour.some((id, index) => id !== attendus[index])
    || normaliserDate(data.du) !== debut || normaliserDate(data.au) !== fin) return null;

  const titres = {};
  for (const entree of data.titres) {
    if (!entree || typeof entree !== 'object') return null;
    const employeeId = normaliserUUID(entree.employee_id);
    const date = normaliserDate(entree.date);
    const valide = validerTitreCartePlanning(entree.titre);
    const cle = `${employeeId}:${date}`;
    if (!employes.includes(employeeId) || !date || date < debut || date > fin
      || valide.error || !valide.titre || Object.hasOwn(titres, cle)) return null;
    titres[cle] = valide.titre;
  }
  return titres;
}

export async function chargerTitresCartesPlanning({ supabase, enterpriseId, employeeIds, fromDate, toDate }) {
  const scope = validerPerimetre({ enterpriseId, employeeIds, fromDate, toDate });
  if (!supabase || typeof supabase.rpc !== 'function' || scope.error) {
    return { titres: {}, error: scope.error || 'Lecture des titres indisponible.' };
  }
  try {
    const { data, error } = await supabase.rpc(RPC_LIRE, {
      p_enterprise: scope.entreprise,
      p_employees: scope.employes,
      p_du: scope.debut,
      p_au: scope.fin,
    });
    if (error) return { titres: {}, error: causeRejetBase(error) };
    const titres = extraireTitres(data, scope);
    return titres ? { titres, error: null } : { titres: {}, error: 'Réponse de lecture des titres invalide.' };
  } catch (error) {
    return { titres: {}, error: causeRejetBase(error) };
  }
}

export async function enregistrerTitreCartePlanning({ supabase, enterpriseId, employeeId, date, titre }) {
  const entreprise = normaliserUUID(enterpriseId);
  const employe = normaliserUUID(employeeId);
  const jour = normaliserDate(date);
  const valide = validerTitreCartePlanning(titre);
  if (!supabase || typeof supabase.rpc !== 'function' || !estUUID(entreprise)
    || !estUUID(employe) || !jour || valide.error) {
    return { success: false, error: valide.error || 'Informations du titre invalides.' };
  }
  try {
    const { data, error } = await supabase.rpc(RPC_ENREGISTRER, {
      p_enterprise: entreprise,
      p_employee: employe,
      p_jour: jour,
      p_titre: valide.titre,
    });
    if (error) return { success: false, error: causeRejetBase(error) };
    if (!data || data.enregistre !== true
      || normaliserUUID(data.entreprise_id) !== entreprise
      || normaliserUUID(data.employee_id) !== employe
      || normaliserDate(data.jour) !== jour
      || (normaliserTitre(data.titre) || null) !== valide.titre) {
      return { success: false, error: 'La réponse de sauvegarde du titre est invalide.' };
    }
    return { success: true, titre: valide.titre };
  } catch (error) {
    return { success: false, error: causeRejetBase(error) };
  }
}
