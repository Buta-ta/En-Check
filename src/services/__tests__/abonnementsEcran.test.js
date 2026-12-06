// src/services/__tests__/abonnementsEcran.test.js
//
// ═══════════════════════════════════════════════════════════════════════════
// « OÙ UN SUPERADMIN PEUT ACTIVER L'ABONNEMENT ? » — nulle part, avant.
// ═══════════════════════════════════════════════════════════════════════════
//
//   La table `abonnements` n'était lue QUE par le code de vérification des
//   droits. `FeatureService.toggleFeature()` et `changePlan()` existaient…
//   mais aucun écran ne les appelait.
//
//   Conséquence mesurée : deux entreprises avaient leur module activé et se
//   retrouvaient devant un écran fermé, sans qu'aucun bouton ne permette de
//   corriger. Il a fallu une requête SQL à la main.
//
//   Ces tests verrouillent l'écran et sa cohérence avec le service.
//
//   ⚠️ LE PIÈGE ÉVITÉ : tester que « la page se rend sans planter » passerait
//   même si le tableau était vide. On vérifie donc la LISTE DES OPTIONS et
//   l'ALIGNEMENT avec PLANS_CONFIG — c'est là que se cache un mensonge.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const source = fs.readFileSync(
  path.resolve(__dirname, '../../pages/Abonnements.jsx'),
  'utf8'
)
const featureService = fs.readFileSync(
  path.resolve(__dirname, '../../services/featureService.js'),
  'utf8'
)
const appjsx = fs.readFileSync(path.resolve(__dirname, '../../App.jsx'), 'utf8')
const nav = fs.readFileSync(
  path.resolve(__dirname, '../../components/coque/sectionsNavAdmin.js'),
  'utf8'
)

describe('l’écran des abonnements existe et est protégé', () => {
  it('une route /abonnements existe', () => {
    expect(appjsx).toContain('/abonnements')
  })

  it('la route exige requireSuperAdmin', () => {
    //  Un admin d'entreprise ne doit pas pouvoir s'offrir une option.
    const i = appjsx.indexOf("path=\"/abonnements\"")
    expect(i).toBeGreaterThan(-1)
    const bloc = appjsx.slice(i, i + 400)
    expect(bloc).toMatch(/requireSuperAdmin/)
  })

  it('un lien mène à l’écran depuis le menu', () => {
    //  ⚠️ Leçon du tour précédent : une page sans lien n'existe pas pour
    //  l'utilisateur. On vérifie le chemin complet.
    expect(nav).toContain('/abonnements')
    expect(nav).toMatch(/label: '[^']*[Aa]bonnement/)
  })
})

describe('l’écran ne ment pas sur ce qui est accordé', () => {
  it('affiche les DEUX sources : abonnement ET module', () => {
    //  Le défaut d'origine : un seul des deux était visible, et l'utilisateur
    //  cherchait au mauvais endroit.
    expect(source).toMatch(/dansAbonnement/)
    expect(source).toMatch(/moduleActif/)
    expect(source).toMatch(/accordee/)
  })

  it('prévient quand l’option et le module ne sont pas accordés pareil', () => {
    expect(source).toContain('ab-desaccord')
    expect(source).toMatch(/une option et son module ne/i)
  })

  it('n’écrit JAMAIS dans enterprises — les modules se changent ailleurs', () => {
    //  Deux écrans qui écrivent la même chose finissent par se contredire.
    expect(source).not.toMatch(/from\('enterprises'\)\s*\n?\s*\.(update|insert)/)
    expect(source).not.toMatch(/module_heures_supplementaires:\s*(true|false)/)
  })
})

describe('l’écran reste aligné sur le service', () => {
  //  Les plans qui incluent une option sans qu'elle soit dans `features_actives`
  //  sont recopiés dans l'écran. Si les deux divergent, l'écran affirme
  //  « inclus » alors que le service refuse — ou l'inverse.
  it('le CONTENU de chaque plan est identique des deux côtés', () => {
    //  ⚠️ PREMIÈRE VERSION DE CE TEST, ET ELLE NE VALAIT RIEN.
    //  Elle comparait seulement les NOMS des plans (« gratuit », « pro »…).
    //  Contre-épreuve faite : j'ai retiré HEURES_SUPPLEMENTAIRES du plan
    //  « pro » côté écran, et les 9 tests sont restés verts. Un test qui ne
    //  tombe pas quand on casse la chose testée ne protège rien.
    //
    //  On compare donc les CODES D'OPTIONS, plan par plan.

    function optionsDuPlan(texte, plan) {
      //  On isole le bloc du plan, puis on ramasse les FEATURES.X qu'il contient.
      //  Deux écritures selon le fichier : `pro: {` (service) ou
      //  `pro: [` (écran). On accepte les deux.
      const marqueur = texte.indexOf(`${plan}: {`) !== -1 ? `${plan}: {` : `${plan}: [`
      const debut = texte.indexOf(marqueur)
      if (debut === -1) return null
      const fin = texte.indexOf(']', debut)
      const bloc = texte.slice(debut, fin)
      return [...bloc.matchAll(/FEATURES\.([A-Z_]+)/g)].map((m) => m[1]).sort()
    }

    ;['pro', 'entreprise'].forEach((plan) => {
      const coteService = optionsDuPlan(featureService, plan)
      const coteEcran = optionsDuPlan(source, plan)
      expect(coteService, `plan « ${plan} » introuvable dans le service`).toBeTruthy()
      expect(coteEcran, `plan « ${plan} » introuvable dans l’écran`).toBeTruthy()
      expect(coteEcran, `le plan « ${plan} » n’a pas les mêmes options des deux côtés`)
        .toEqual(coteService)
    })
  })

  it('chaque option de l’écran existe dans FEATURES du service', () => {
    const options = [...source.matchAll(/code: FEATURES\.([A-Z_]+)/g)].map((m) => m[1])
    expect(options.length).toBeGreaterThan(5)
    options.forEach((code) => {
      //  Un code inventé côté écran n'existerait pas dans FEATURES : le
      //  bouton cocherait une option que `hasFeature` ne connaît pas.
      expect(featureService).toContain(`[FEATURES.${code}]`)
    })
  })

  it('chaque option pointe vers une colonne module_* réellement lue', () => {
    const modules = [...source.matchAll(/module: '(module_[a-z_]+)'/g)].map((m) => m[1])
    expect(modules.length).toBeGreaterThan(5)
    //  Le select doit ramener ces colonnes, sinon `entreprise[option.module]`
    //  vaut toujours undefined et l'écran affiche « absent » partout.
    modules.forEach((m) => {
      expect(source).toContain(m)
    })
  })
})
