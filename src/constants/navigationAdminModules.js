// Source de vérité des modules utilisés par la navigation admin.
// Les pages qui construisent la sidebar doivent charger ces colonnes depuis
// `enterprises` : une colonne non sélectionnée serait interprétée comme
// désactivée et ferait disparaître l'entrée correspondante.
export const MODULE_NAVIGATION_ADMIN = Object.freeze({
  planning: 'module_planning',
  conges: 'module_conges',
  retards: 'module_retards',
  heuresSupplementaires: 'module_heures_supplementaires',
  remunerations: 'module_remunerations',
  fichesPaie: 'module_fiches_paie',
  configurationFiscale: 'module_config_fiscale',
  predictions: 'module_predictions',
  pointeuses: 'module_pointeuses',
  postePointage: 'module_poste_pointage',
  carteTempsReel: 'module_carte_temps_reel',
  geolocalisation: 'module_geolocalisation',
  reconnaissanceFaciale: 'module_reconnaissance_faciale',
})

export const CHAMPS_MODULES_NAVIGATION_ADMIN = Object.freeze(
  [...new Set(Object.values(MODULE_NAVIGATION_ADMIN))],
)
