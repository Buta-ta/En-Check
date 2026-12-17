// Serveur de démonstration isolé, données fictives uniquement. Jamais Supabase.
// Deux sessions distinctes, vérifiées sur chaque requête ; la base PGlite est
// éphémère. Ce simulateur ne démontre pas les politiques RLS de production.
import http from 'node:http'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const ent='10000000-0000-0000-0000-000000000001', emp='20000000-0000-0000-0000-000000000001'
const comptes = {
  'premier@recette.test': { id:'30000000-0000-0000-0000-000000000001', email:'premier@recette.test' },
  'second@recette.test': { id:'30000000-0000-0000-0000-000000000002', email:'second@recette.test' },
}
const sessions = new Map(), db = new PGlite()
await db.exec(`create role anon; create role authenticated;
  create table enterprises(id uuid primary key,timezone text,module_planning boolean,is_active boolean);
  create table employees(id uuid primary key,enterprise_id uuid,is_active boolean);
  create function current_admin_id() returns uuid language sql stable as $$ select nullif(current_setting('recette.admin',true),'')::uuid $$;
  create function encheck_fiche_planning_autorise(uuid,text) returns boolean language sql stable as $$ select $1='${ent}'::uuid and nullif(current_setting('recette.admin',true),'') is not null $$;
  insert into enterprises values('${ent}','UTC',true,true); insert into employees values('${emp}','${ent}',true);`)
await db.exec(readFileSync('supabase/preparations/horaires/20261217235900_cases_planning_existant.sql','utf8'))
function jeton(user) {
  const enc = value => Buffer.from(JSON.stringify(value)).toString('base64url')
  return `${enc({alg:'HS256',typ:'JWT'})}.${enc({sub:user.id,aal:'aal1',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,nonce:randomBytes(12).toString('hex')})}.fixture`
}
function envoyer(res,status,data,extra={}) { res.writeHead(status, { 'Content-Type':'application/json','Cache-Control':'no-store', ...extra }); res.end(JSON.stringify(data)) }
const serveur=http.createServer(async (req,res) => {
  try {
    const u=new URL(req.url,'http://recette.test'), parties=[]
    for await (const c of req) parties.push(c)
    const corps=parties.length ? JSON.parse(Buffer.concat(parties).toString()) : {}
    if (u.pathname==='/auth/v1/token' && req.method==='POST') {
      const user=comptes[corps.email]
      if (!user || corps.password!=='Recette-locale-uniquement') return envoyer(res,400,{ error:'invalid_grant',error_description:'Compte fictif invalide' })
      const token=jeton(user); sessions.set(token,user)
      return envoyer(res,200,{ access_token:token,token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,refresh_token:randomBytes(16).toString('hex'),user:{ ...user,role:'authenticated',aud:'authenticated',app_metadata:{},user_metadata:{},created_at:'2026-01-01T00:00:00Z' } })
    }
    const token=(req.headers.authorization||'').replace(/^Bearer /i,''), user=sessions.get(token)
    if (!user) return envoyer(res,401,{ code:'401',message:'Session de recette requise' })
    if (u.pathname==='/auth/v1/user') return envoyer(res,200,{ ...user,role:'authenticated',aud:'authenticated',app_metadata:{},user_metadata:{},factors:[] })
    if (u.pathname.startsWith('/rest/v1/rpc/')) {
      const nom=u.pathname.split('/').at(-1)
      if (nom==='encheck_planning_cases_lire' || nom==='encheck_planning_cases_ecrire') {
        const result=await db.transaction(async tx => {
          await tx.query("select set_config('recette.admin',$1,true)",[user.id])
          return nom.endsWith('_lire')
            ? tx.query('select encheck_planning_cases_lire($1,$2,$3,$4) r',[corps.p_enterprise,corps.p_employees,corps.p_debut,corps.p_fin])
            : tx.query('select encheck_planning_cases_ecrire($1,$2,$3,$4) r',[corps.p_enterprise,corps.p_employee,corps.p_jours,corps.p_motif])
        })
        return envoyer(res,200,result.rows[0].r)
      }
      if (nom==='encheck_mfa_obligation_statut') return envoyer(res,200,{required:false,satisfied:true})
      if (nom==='encheck_account_password_status') return envoyer(res,200,false)
      return envoyer(res,200,[])
    }
    if (u.pathname.startsWith('/rest/v1/')) {
      const nom=u.pathname.split('/').at(-1)
      const data = nom==='admins' ? [{id:user.id,user_id:user.id,email:user.email,role:'admin',is_active:true,enterprise_id:ent}]
        : nom==='enterprises' ? [{id:ent,name:'Entreprise fictive',is_active:true,module_planning:true,timezone:'UTC'}]
        : nom==='employees' ? [{id:emp,enterprise_id:ent,first_name:'Ada',last_name:'Recette',matricule:'T001',is_active:true,enterprises:{name:'Entreprise fictive',module_planning:true}}] : []
      const unique=(req.headers.accept||'').includes('application/vnd.pgrst.object+json')
      return envoyer(res,200,unique ? data[0]||null : data,{'Content-Range':`0-${Math.max(0,data.length-1)}/${data.length}`})
    }
    return envoyer(res,404,{message:'Route de recette inconnue'})
  } catch (e) { return envoyer(res,400,{message:String(e.message),code:e.code||'fixture'}) }
})
serveur.listen(54399,'0.0.0.0',()=>console.log('Fixture Planning prête, données fictives'))
process.on('SIGTERM',()=>serveur.close(async()=>{ await db.close(); process.exit(0) }))
