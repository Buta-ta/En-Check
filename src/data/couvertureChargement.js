// Instantané du catalogue commercial actif, pas une garantie de conformité juridique.
// Source : SELECT country_code, country_name FROM public.countries_payroll_config
//          WHERE is_active = true ORDER BY country_code (lecture seule, 15/10/2026).
// Ne pas utiliser la liste des jours fériés ni PAYS_AVEC_TEXTE_LU à sa place :
// elles décrivent d'autres périmètres. Aucun chargement réseau ajouté à l'intro.
// Les positions sont des repères décoratifs à l'intérieur des pays, pas des clients.
export const PAYS_CATALOGUE_CHARGEMENT = [
  { code: 'BF', nom: 'Burkina Faso', position: [-1.6, 12.3] },
  { code: 'BJ', nom: 'Bénin', position: [2.3, 9.5] },
  { code: 'CD', nom: 'RD Congo', position: [23.7, -3] },
  { code: 'CF', nom: 'Centrafrique', position: [20.5, 6.6] },
  { code: 'CG', nom: 'Congo-Brazzaville', position: [15.8, -0.2] },
  { code: 'CI', nom: 'Côte d’Ivoire', position: [-5.5, 7.5] },
  { code: 'CM', nom: 'Cameroun', position: [12.5, 5.5] },
  { code: 'CV', nom: 'Cap-Vert', position: [-24, 16] },
  { code: 'FR', nom: 'France', position: [2.3, 46.6] },
  { code: 'GA', nom: 'Gabon', position: [11.6, -0.8] },
  { code: 'GH', nom: 'Ghana', position: [-1.2, 7.9] },
  { code: 'GM', nom: 'Gambie', position: [-15.4, 13.4] },
  { code: 'GN', nom: 'Guinée', position: [-11, 10.5] },
  { code: 'GQ', nom: 'Guinée équatoriale', position: [10.3, 1.6] },
  { code: 'GW', nom: 'Guinée-Bissau', position: [-15, 12] },
  { code: 'ML', nom: 'Mali', position: [-4, 17.5] },
  { code: 'NE', nom: 'Niger', position: [9, 17.5] },
  { code: 'NG', nom: 'Nigéria', position: [8.7, 9.1] },
  { code: 'SL', nom: 'Sierra Leone', position: [-11.8, 8.5] },
  { code: 'SN', nom: 'Sénégal', position: [-14.5, 14.5] },
  { code: 'TD', nom: 'Tchad', position: [18.7, 15.5] },
  { code: 'TG', nom: 'Togo', position: [1.1, 8.6] },
]
