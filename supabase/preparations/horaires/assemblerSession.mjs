import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Assemblage préparatoire, non déployé. Les sources restent la référence :
// cela permet de tester exactement leur ordre et leur transaction commune.
const fichiers = [
  '20261221100000_semaine_personnalisable.sql',
  '20261221110000_semaine_lectures.sql',
  '20261221120000_semaine_pause_pointage.sql',
  '20261221130000_semaine_garde_anciens_clients.sql',
  '20261221140000_semaine_conversion_ancien.sql',
  '20261221150000_semaine_reprise_atomique.sql',
  '20261221160000_semaine_coupure_lecture.sql',
  '20261221170000_semaine_transition_pause.sql',
  '20261221180000_semaine_pause_instant.sql',
  '20261221190000_semaine_pause_session.sql',
  '20261221220000_semaine_pause_garde_entreprise.sql',
]

function retirerTransaction(sql, nom) {
  const debuts = sql.match(/^begin;\s*$/gm) ?? []
  const fins = sql.match(/^commit;\s*$/gm) ?? []
  if (debuts.length !== 1 || fins.length !== 1) throw new Error(`Transaction inattendue : ${nom}`)
  return sql.replace(/^begin;\s*$/m, '').replace(/^commit;\s*$/m, '')
}

export function assemblerMigrationSession() {
  const parties = fichiers.map(nom => {
    const contenu = readFileSync(new URL(nom, import.meta.url), 'utf8')
    return `\n-- Source : ${nom}\n${retirerTransaction(contenu, nom)}\n`
  })
  // 190000 révoque les enveloppes existantes et 220000 les remplace avec la
  // garde. Le GRANT ne vient qu'après cette garde, dans la même transaction.
  return [
    '-- CANDIDAT LOCAL : ne pas déployer avant revue, fusion et recette coordonnée.\n',
    'begin;\n',
    ...parties,
    'grant execute on function public.encheck_semaine_pause_session_salarie(text), public.encheck_semaine_pause_session_borne(text,uuid) to anon,authenticated;\n',
    'commit;\n',
  ].join('')
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.stdout.write(assemblerMigrationSession())
}
