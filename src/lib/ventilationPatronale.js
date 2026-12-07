/**
 * VENTILATION DE LA PART PATRONALE — module partagé
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * POURQUOI CE FICHIER EXISTE
 * --------------------------
 * La ventilation vivait dans `simulateurPaie.js`, c'est-à-dire dans le
 * SIMULATEUR SEULEMENT. Conséquence mesurée le 24 octobre 2026 :
 *
 *   - la paie réelle n'affichait qu'une ligne agrégée « cotisations
 *     patronales » ;
 *   - elle ne lisait nulle part `payroll_settings.taux_risques_professionnels`
 *     (`grep -rn taux_risques src/services/*.js` hors simulateur → 0 résultat) ;
 *   - donc le trou était INVISIBLE sur le bulletin remis au salarié.
 *
 * Le simulateur montrait le trou, la paie le cachait. Un écart entre ce que
 * l'outil de contrôle affiche et ce que le document officiel produit est pire
 * que pas d'outil de contrôle : il donne la certitude d'être en règle.
 *
 * CE FICHIER NE CALCULE RIEN DE NOUVEAU
 * -------------------------------------
 * Le corps de `ventilerPatronal` est repris SANS MODIFICATION depuis
 * `simulateurPaie.js`. Seul son emplacement change, pour que le calcul d'un
 * vrai bulletin et le simulateur partagent physiquement un seul code. Deux
 * implémentations d'une même règle de paie finissent toujours par diverger.
 *
 * Auteur : Arena — 24 octobre 2026.
 */

/**
 * Ventile la part patronale en postes lisibles.
 *
 * ⚠️ C'est la pièce qui rend un trou VISIBLE. Une seule ligne agrégée cache
 *    l'absence du taux de risques — et c'est exactement le défaut corrigé ici.
 *
 * @param {Array}  employerContribs  Cotisations patronales déjà calculées
 * @param {number|null} tauxRisques  Taux de risques professionnels CNSS, en %
 * @param {number} gross             Brut servant d'assiette à l'estimation
 * @returns {{retraite:number, prestationsFamiliales:number, risques:number,
 *            vps:number, amo:number, autres:number,
 *            risquesNonRenseigne:boolean, risquesSansCotisation:number,
 *            risquesDansCotisations:number}}
 */
export function ventilerPatronal(employerContribs = [], tauxRisques = null, gross = 0) {
  const postes = { retraite: 0, prestationsFamiliales: 0, risques: 0, vps: 0, amo: 0, autres: 0 }
  let risquesTrouve = false
  // Ce que le moteur a DÉJÀ compté dans `totalEmployer`, pour ne pas compter
  // deux fois quand on ajoute l'estimation.
  let risquesDansCotisations = 0

  for (const c of employerContribs || []) {
    const code = String(c.code || c.contribution_code || '').toUpperCase()
    const nom = String(c.name || c.contribution_name || '').toUpperCase()
    const montant = Number(c.amount) || 0

    if (code.includes('VPS') || nom.includes('VPS')) postes.vps += montant
    else if (code.includes('AMO') || nom.includes('AMO')) postes.amo += montant
    else if (code.includes('RISQUE') || nom.includes('RISQUE')) {
      postes.risques += montant
      risquesDansCotisations += montant
      risquesTrouve = true
    }
    else if (code.includes('FAMILLE') || nom.includes('FAMILLE')) postes.prestationsFamiliales += montant
    else if (code.includes('RETRAITE') || nom.includes('RETRAITE') || nom.includes('PENSION')) postes.retraite += montant
    else postes.autres += montant
  }

  // ── Le taux de risques n'est pas une cotisation présente dans la base.
  //    On l'estime ici pour l'AFFICHAGE seulement, à partir du brut.
  let risquesNonRenseigne = false
  let risquesSansCotisation = 0
  if (!risquesTrouve) {
    if (tauxRisques === null || tauxRisques === undefined) {
      risquesNonRenseigne = true
    } else {
      risquesSansCotisation = Math.round((Number(gross) * Number(tauxRisques)) / 100)
      postes.risques = risquesSansCotisation
    }
  }
  if (risquesNonRenseigne) postes.risques = 0

  // `risquesSansCotisation` = la part ABSENTE du moteur, à ajouter au coût.
  // `risquesDansCotisations` = déjà comprise dans `totalEmployer`.
  return { ...postes, risquesNonRenseigne, risquesSansCotisation, risquesDansCotisations }
}

export default ventilerPatronal
