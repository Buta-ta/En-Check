import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { chargerTitresCartesPlanning } from '../services/titresCartesPlanning';

const TITRES_VIDES = Object.freeze({});
const ERREURS_VIDES = Object.freeze([]);
const TAILLE_LOT = 500;

function signaturePerimetre(personnes) {
  const parEntreprise = new Map();
  for (const personne of personnes || []) {
    const enterpriseId = typeof personne?.enterprise_id === 'string'
      ? personne.enterprise_id.trim().toLowerCase()
      : '';
    const employeeId = typeof personne?.id === 'string' ? personne.id.trim().toLowerCase() : '';
    if (!enterpriseId || !employeeId || personne?.enterprises?.module_planning === false) continue;
    if (!parEntreprise.has(enterpriseId)) parEntreprise.set(enterpriseId, new Set());
    parEntreprise.get(enterpriseId).add(employeeId);
  }
  return JSON.stringify([...parEntreprise.entries()]
    .map(([enterpriseId, employeeIds]) => [enterpriseId, [...employeeIds].sort()])
    .sort(([a], [b]) => a.localeCompare(b)));
}

function cleCarte(enterpriseId, employeeId, date) {
  return `${enterpriseId}:${employeeId}:${date}`;
}

function cleAffichage(employeeId, date) {
  return `${employeeId}:${date}`;
}

function appliquerModificationsLocales(titres, groupes, debut, fin, modifications) {
  const resultat = { ...titres };
  const employesAutorises = new Set(groupes.flatMap(([enterpriseId, employeeIds]) =>
    employeeIds.map((employeeId) => `${enterpriseId}:${employeeId}`)));
  for (const [cle, titre] of modifications) {
    const [enterpriseId, employeeId, date] = cle.split(':');
    if (!employesAutorises.has(`${enterpriseId}:${employeeId}`) || date < debut || date > fin) continue;
    const cleLecture = cleAffichage(employeeId, date);
    if (titre) resultat[cleLecture] = titre;
    else delete resultat[cleLecture];
  }
  return resultat;
}

async function chargerTousLesTitres(groupes, debut, fin, modificationsLocales) {
  const requetes = [];
  for (const [enterpriseId, employeeIds] of groupes) {
    for (let index = 0; index < employeeIds.length; index += TAILLE_LOT) {
      const lot = employeeIds.slice(index, index + TAILLE_LOT);
      requetes.push({ enterpriseId, employeeIds: lot });
    }
  }
  const resultats = await Promise.all(requetes.map(async ({ enterpriseId, employeeIds }) => ({
    enterpriseId,
    employeeIds,
    resultat: await chargerTitresCartesPlanning({
      supabase,
      enterpriseId,
      employeeIds,
      fromDate: debut,
      toDate: fin,
    }),
  })));

  const titres = {};
  const erreursEmployes = new Set();
  const erreursEntreprises = new Set();
  for (const { enterpriseId, employeeIds, resultat } of resultats) {
    if (resultat.error) {
      erreursEntreprises.add(enterpriseId);
      employeeIds.forEach((employeeId) => erreursEmployes.add(employeeId));
      continue;
    }
    Object.assign(titres, resultat.titres);
  }
  return {
    titres: appliquerModificationsLocales(titres, groupes, debut, fin, modificationsLocales),
    erreursEmployes: [...erreursEmployes],
    erreursEntreprises: [...erreursEntreprises],
  };
}

export function useTitresCartesPlanning({ personnes = [], debut, fin, actif = true, revision = 0 }) {
  const perimetre = signaturePerimetre(personnes);
  const groupes = useMemo(() => JSON.parse(perimetre), [perimetre]);
  const cle = actif && debut && fin && groupes.length
    ? JSON.stringify([perimetre, debut, fin, revision])
    : '';
  const modificationsLocales = useRef(new Map());
  const [state, setState] = useState({
    key: '',
    titres: TITRES_VIDES,
    erreursEmployes: ERREURS_VIDES,
    erreursEntreprises: ERREURS_VIDES,
    loading: false,
  });

  useEffect(() => {
    if (!cle) return undefined;
    let vivant = true;
    chargerTousLesTitres(groupes, debut, fin, modificationsLocales.current)
      .then((resultat) => {
        if (vivant) setState({ key: cle, ...resultat, loading: false });
      })
      .catch(() => {
        if (vivant) setState({ key: cle, titres: TITRES_VIDES, erreursEmployes: groupes.flatMap(([, ids]) => ids), erreursEntreprises: groupes.map(([id]) => id), loading: false });
      });
    return () => { vivant = false; };
  }, [cle, debut, fin, groupes]);

  const refreshTitres = useCallback(async () => {
    if (!cle) return { titres: TITRES_VIDES, erreursEmployes: ERREURS_VIDES, erreursEntreprises: ERREURS_VIDES };
    setState((precedent) => ({
      key: cle,
      titres: precedent.key === cle ? precedent.titres : TITRES_VIDES,
      erreursEmployes: ERREURS_VIDES,
      erreursEntreprises: ERREURS_VIDES,
      loading: true,
    }));
    try {
      const resultat = await chargerTousLesTitres(groupes, debut, fin, modificationsLocales.current);
      setState({ key: cle, ...resultat, loading: false });
      return resultat;
    } catch (erreur) {
      const resultat = {
        titres: TITRES_VIDES,
        erreursEmployes: groupes.flatMap(([, ids]) => ids),
        erreursEntreprises: groupes.map(([id]) => id),
      };
      setState({ key: cle, ...resultat, loading: false });
      throw erreur;
    }
  }, [cle, debut, fin, groupes]);

  const mettreAJourTitre = useCallback(({ enterpriseId, employeeId, date, titre }) => {
    const entreprise = typeof enterpriseId === 'string' ? enterpriseId.trim().toLowerCase() : '';
    const employe = typeof employeeId === 'string' ? employeeId.trim().toLowerCase() : '';
    const jour = typeof date === 'string' ? date.trim() : '';
    if (!entreprise || !employe || !/^\d{4}-\d{2}-\d{2}$/.test(jour)) return;
    const valeur = typeof titre === 'string' ? titre.trim() : '';
    modificationsLocales.current.set(cleCarte(entreprise, employe, jour), valeur || null);
    if (!cle) return;
    setState((precedent) => {
      if (precedent.key !== cle) return precedent;
      const titres = { ...precedent.titres };
      const key = cleAffichage(employe, jour);
      if (valeur) titres[key] = valeur;
      else delete titres[key];
      return { ...precedent, titres };
    });
  }, [cle]);

  return {
    titres: state.key === cle ? state.titres : TITRES_VIDES,
    erreursEmployes: state.key === cle ? state.erreursEmployes : ERREURS_VIDES,
    erreursEntreprises: state.key === cle ? state.erreursEntreprises : ERREURS_VIDES,
    titresLoading: Boolean(cle) && (state.key !== cle || state.loading),
    refreshTitres,
    mettreAJourTitre,
  };
}
