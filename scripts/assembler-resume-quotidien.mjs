// Artefact destiné au déploiement isolé ; ne contient aucune configuration ni secret.
import { build } from 'esbuild'
import { writeFile } from 'node:fs/promises'
const result = await build({ entryPoints: ['supabase/functions/resume-quotidien/index.ts'], bundle: true, format: 'esm', platform: 'neutral', external: ['npm:*'], minify: true, write: false })
let code = result.outputFiles[0].text
let count = 0
code = code.replace(/import\{createClient as (\w+)\}from"npm:@supabase\/supabase-js@2\.87\.3";/, (_, nom) => { count++; return `var ${nom}=globalThis.__encheck_createClient;` })
if (count !== 1 || !code.includes('Deno.serve(async ') || !code.endsWith(');\n')) throw new Error('Format de bundle inattendu')
code = code.replace('Deno.serve(async ', 'globalThis.__encheck_handler=async ').slice(0, -3) + ';\n'
await writeFile('supabase/functions/resume-quotidien/deploiement.js', code)
