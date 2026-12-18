// Scénario d'intégration en deux véritables contextes Chromium séparés.
// Uniquement contre le serveur fictif scripts/recette-planning-serveur.mjs.
// ENCHECK_BROWSER_MODULES pointe vers un dossier externe contenant playwright-core
// et @sparticuz/chromium ; aucun test sur un service distant n'est autorisé.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { mkdir } from 'node:fs/promises'
const modules=process.env.ENCHECK_BROWSER_MODULES
if (!modules?.startsWith('/tmp/')) throw new Error('Dépendances de navigateur isolées sous /tmp requises')
const require=createRequire(resolve(modules,'fixture.cjs'))
const chromium=require('@sparticuz/chromium').default, { chromium:playwright }=require('playwright-core')
const origine='http://planning.test:5173'
const browser=await playwright.launch({ executablePath:await chromium.executablePath(), args:[...chromium.args,'--no-proxy-server','--host-resolver-rules=MAP planning.test 127.0.0.1'] })
try {
  const ctxA=await browser.newContext({viewport:{width:1440,height:1000}}), ctxB=await browser.newContext({viewport:{width:1440,height:1000}})
  const a=await ctxA.newPage(), b=await ctxB.newPage()
  async function connexion(page,email) {
    await page.goto(`${origine}/login`,{waitUntil:'domcontentloaded'})
    const resultat=await page.evaluate(async email => {
      const {supabase}=await import('/src/lib/supabase.js')
      const {data,error}=await supabase.auth.signInWithPassword({email,password:'Recette-locale-uniquement'})
      if (error) throw new Error(error.message)
      localStorage.setItem('admin',JSON.stringify({id:data.user.id,email:data.user.email,role:'admin',enterprise_id:'10000000-0000-0000-0000-000000000001',expiresAt:Date.now()+3600000}))
      return {id:data.user.id,token:data.session.access_token}
    },email)
    await page.goto(`${origine}/planning?recetteCases=1`,{waitUntil:'domcontentloaded'})
    await page.locator('.sk-td-emp').waitFor({timeout:30000})
    await page.getByRole('button',{name:'Période suivante'}).click()
    await page.locator('.sk-td-emp').waitFor()
    await page.waitForTimeout(1000)
    return resultat
  }
  const [authA,authB]=await Promise.all([connexion(a,'premier@recette.test'),connexion(b,'second@recette.test')])
  assert.notEqual(authA.id,authB.id); assert.notEqual(authA.token,authB.token)
  const dates=await a.evaluate(() => { const n=new Date(); const d=new Date(n.getFullYear(),n.getMonth(),n.getDate()); d.setDate(d.getDate()+7-((d.getDay()+6)%7)); return [0,1,2,3].map(i=>{const x=new Date(d);x.setDate(d.getDate()+i);return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`}) })
  await a.locator('.sk-td-emp .sk-emp-name').click()
  await a.getByRole('dialog',{name:'Planifier plusieurs jours'}).waitFor({timeout:15000})
  for (const [jour,debut,fin] of [[dates[0],'08:00','16:00'],[dates[1],'09:30','18:00']]) {
    await a.getByLabel(`Action ${jour}`).selectOption('travaille')
    await a.getByLabel(`Début ${jour}`).fill(debut); await a.getByLabel(`Fin ${jour}`).fill(fin); await a.getByLabel(`Pause ${jour}`).selectOption('false')
  }
  await a.getByRole('button',{name:'Appliquer les jours choisis'}).click()
  await a.getByRole('dialog',{name:'Planifier plusieurs jours'}).waitFor({state:'hidden'})
  await a.locator('.sk-shift-card').filter({hasText:'08:00'}).first().click()
  const editeur=a.getByRole('dialog',{name:'Ajuster le planning du collaborateur'})
  await editeur.locator('input[type=time]').first().fill('07:30')
  await editeur.getByRole('button',{name:'Enregistrer',exact:true}).click()
  await editeur.waitFor({state:'hidden'})
  await a.locator('.sk-empty-cell').first().click()
  await a.getByRole('button',{name:/Nuit 20:00-06:00/}).last().click()
  await a.locator('.sk-shift-card').filter({hasText:'20:00'}).first().waitFor({timeout:15000})
  await b.reload({waitUntil:'domcontentloaded'}); await b.locator('.sk-td-emp').waitFor({timeout:30000})
  await b.getByRole('button',{name:'Période suivante'}).click()
  await b.locator('.sk-shift-card').filter({hasText:'07:30'}).first().waitFor({timeout:15000})
  await b.locator('.sk-shift-card').filter({hasText:'09:30'}).first().waitFor({timeout:15000})
  await b.locator('.sk-shift-card').filter({hasText:'20:00'}).first().waitFor({timeout:15000})
  assert.ok((await b.locator('body').innerText()).includes('18:00'))
  await mkdir('captures',{recursive:true})
  await b.screenshot({path:'captures/planning-deux-contextes.png',fullPage:true})
  console.log(`Deux sessions fictives distinctes : ${authA.id}, ${authB.id}`)
  console.log(`Semaine ${dates[0]} : groupé 08:00–16:00 / 09:30–18:00, puis première case modifiée à 07:30 et modèle de nuit posé sur une case vide ; valeurs relues par le second contexte.`)
  console.log('Capture : captures/planning-deux-contextes.png')
} finally { await browser.close() }
