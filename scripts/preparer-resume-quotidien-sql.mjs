// Génère sur stdout un SQL reproductible pour installer l'artefact assemblé.
// Exécuter d'abord scripts/assembler-resume-quotidien.mjs ; aucune clé requise.
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
const code = await readFile('supabase/functions/resume-quotidien/deploiement.js', 'utf8')
const chargeur = await readFile('supabase/functions/resume-quotidien/bootstrap-temporaire.ts', 'utf8')
const hash = createHash('sha256').update(code).digest('hex')
if (!chargeur.includes(hash)) throw new Error('Empreinte du chargeur différente : coordonner le déploiement')
const texte = code.replaceAll("'", "''")
process.stdout.write(`begin;\ninsert into public.encheck_resume_quotidien_artefact (sha256, code) values ('${hash}', '${texte}') on conflict (sha256) do update set code = excluded.code;\ncommit;\n`)
