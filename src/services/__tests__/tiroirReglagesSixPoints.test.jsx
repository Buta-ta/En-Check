// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════════════════════
//  ⚖️ LE TIROIR DES RÈGLES — SIX DEMANDES DU 13/12/2026
// ═══════════════════════════════════════════════════════════════════════════
//  « ARRÊTE DE FAIRE SEMBLANT ET DE RÉPONDRE PAR COMPLAISANCE. »
//  Les six points, chacun avec sa preuve dans le DOM ou dans la feuille :
//
//   1. la frappe est LIBRE (c'est moi qui l'avais bloquée) ;
//   2. une alerte ROUGE nomme le plancher, sous le champ concerné ;
//   3. chaque refus est NOMMÉ, et l'avis s'efface au clic ;
//   4. les deux bandeaux sont en bogolan ;
//   5. l'en-tête est une RANGÉE (croix à droite, jamais sous le titre) ;
//   6. le pays non lu n'est pas décrit comme « ce pays ne fixe pas de taux ».
// ═══════════════════════════════════════════════════════════════════════════

import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import { planchersDuPays } from '../../lib/conformiteMajorations'

const CSS = readFileSync('src/pages/HeuresSupplementaires.css', 'utf8')
const PAGE = readFileSync('src/pages/HeuresSupplementaires.jsx', 'utf8')
const BANDES = readFileSync('src/components/PageCulturalBand.css', 'utf8')

/*  ⚠️ Un garde-fou de feuille se lit SANS les commentaires : celui qui raconte
    un défaut cite le défaut. On juge le code, pas la prose. */
const CSS_NU = CSS.replace(/\/\*[\s\S]*?\*\//g, '')
const PAGE_NU = PAGE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')

describe('1. la frappe est libre', () => {
  it('aucune fonction ne réécrit la valeur pendant qu’on tape', () => {
    /*  ⚠️ LE DÉFAUT QUE J'AI INTRODUIT : `saisirDansLePlancher` remplaçait la
        saisie par le plancher à chaque frappe. Taper « 1 » puis « 0 » donnait
        120 % — le clavier devenait inutilisable et il fallait les flèches.
        ⚠️ La borne du champ (`min`) reste : elle est du navigateur, elle ne
        retire rien au clavier. C'est la RÉÉCRITURE en JS qui part. */
    expect(PAGE_NU).not.toContain('saisirDansLePlancher')
  })

  it('le champ garde sa borne native, mais elle ne piège plus la saisie', () => {
    expect(PAGE_NU).toContain("min={plancherDuChamp('rate_normal')")
  })
})

describe('2. l’alerte rouge dit le plancher, sous le champ', () => {
  it('le Bénin a un plancher établi — l’alerte peut nommer 12 %', () => {
    const bj = planchersDuPays({ pays: 'BJ' })
    expect(bj.disponible).toBe(true)
    expect(bj.planchers.palier1).toBe(12)
  })

  it('l’alerte prend l’encre d’erreur de la charte, et le mot avec', () => {
    /*  ⚠️ « bien rouge » : c'est la demande, deux fois répétée. La charte
        réserve le rouge à la destruction (C7) ; ceci est un arbitrage du
        fondateur, assumé. ⚠️ La couleur ne porte JAMAIS seule : le texte dit
        « inférieur au minimum légal ». */
    expect(CSS_NU).toMatch(/\.ot-plancher-\w*alerte[^{]*\{[^}]*color:\s*var\(--charte-erreur\)/s)
    expect(PAGE_NU).toContain('ot-plancher-alerte')
  })
})

describe('3. chaque refus est nommé, et s’efface au clic', () => {
  it('le refus de plancher nomme le champ ET le chiffre', () => {
    /*  ⚠️ « Rien n'a été enregistré » était CONSTANT : plafond vide, alerte
        sans seuil, refus de plancher, panne réseau — même titre. Un message
        qui ne change pas ne distingue rien.
        ⚠️ Le titre nomme donc le champ fautif : « Taux jours fériés refusé ». */
    /*  ⚠️ Le refus doit citer le libellé du manquement renvoyé par le module,
        et pointer SON champ — plus de focus systématique sur `rate_normal`. */
    expect(PAGE_NU).toContain('manquements.map(messageNonConformite).join')
    expect(PAGE_NU).toContain('CHAMP_PAR_CLE[premier.cle]')
    expect(PAGE_NU).toContain('${premier.libelle}')
  })

  it('l’avis est effacé au moment du clic, pas à la frappe suivante', () => {
    /*  ⚠️ L'effacement doit être la PREMIÈRE ligne du gestionnaire : c'est ce
        qui garantit que le message lu vient du clic qu'on vient de faire, et
        pas du précédent. */
    const debut = PAGE_NU.slice(PAGE_NU.indexOf('const handleSaveSettings = async () => {'))
    const tete = debut.slice(0, debut.indexOf('const enterpriseId ='))
    expect(tete).toContain('setAvisReglages(null)')
  })
})

describe('4. les deux bandeaux sont en bogolan', () => {
  it('le motif du tiroir sert l’image fournie, et le pied aussi', () => {
    expect(BANDES).toContain("motif='tiroir-bogolan'")
    expect(BANDES).toContain('/images/tiroir-regles-bogolan.webp')
    expect(CSS_NU).toMatch(/\.ot-drawer > \.ec-cultural-bottom \{[^}]*height:\s*12px/s)
  })

  it('les deux bandes montrent la même image à la même échelle, sans raccord', () => {
    /*  ⚠️ LA PREUVE QUE J'AI APPRISE À FAIRE, ET QUE JE N'AVAIS PAS FAITE.
        Affirmer « j'ai posé le bogolan » ne prouve rien : la première fois,
        l'image était posée et le raccord se voyait quand même (tuile de 757 px
        pour un tiroir de 760), et le pied répétait le motif 2,3 fois à une
        autre échelle. On lit donc les DEUX blocs et on compare.
        ⚠️ Si un jour le tiroir change de largeur, ce test ne casse pas : il
        n'exige pas 760 px, il exige que les deux bandes partagent la MÊME
        échelle et qu'aucune ne se répète. */
    const bloc = (sel) => {
      const i = CSS_NU.indexOf(sel + ' {')
      expect(i, sel + ' est introuvable').toBeGreaterThan(-1)
      return CSS_NU.slice(i, CSS_NU.indexOf('}', i))
    }
    const haut = bloc('.ot-drawer > .ec-cultural-top')
    const bas = bloc('.ot-drawer > .ec-cultural-bottom')
    expect(haut).toContain('background-size: 100% 28px')
    expect(bas, 'le pied partage l’échelle du haut').toContain('background-size: 100% 28px')
    expect(haut).toContain('background-repeat: no-repeat')
    expect(bas).toContain('background-repeat: no-repeat')
  })

  it('aucune règle ne laisse l’aso-oke sur le pied du tiroir', () => {
    /*  ⚠️ C'était LE défaut du second passage : la règle générique
        `.ec-cultural-bottom` de 32 px reprenait la main, et la page heures sup
        porte l'aso-oke. Un tiroir à deux maisons. */
    expect(BANDES).not.toMatch(/\.ot-drawer[^{]*aso-oke/)
  })
})

describe('5. l’en-tête est une rangée, la croix à droite', () => {
  it('la règle de l’en-tête n’est pas suspendue à une virgule', () => {
    /*  ⚠️ LE DÉFAUT DE LA CAPTURE : `.ot-rules-header,` suivi d'un commentaire
        de sept lignes, puis `.ot-releve { … }`. Le sélecteur n'a jamais reçu
        son corps ; `display: flex` manquait, donc `space-between` ne faisait
        rien, et la croix tombait sous le titre.
        ⚠️ Ce test est écrit pour ne plus jamais pouvoir être vert avec une
        virgule en fin de sélecteur : on lit la feuille SANS commentaires. */
    const bloc = CSS_NU.slice(CSS_NU.indexOf('.ot-rules-header {'))
    const corps = bloc.slice(0, bloc.indexOf('}'))
    expect(corps).toContain('display: flex')
    expect(corps).toContain('justify-content: space-between')
    /*  Et aucune liste de sélecteurs qui traînerait juste avant. */
    expect(CSS_NU).not.toMatch(/\.ot-rules-header\s*,\s*\{/)
    expect(CSS_NU).not.toMatch(/\.ot-rules-header\s*,\s*\./)
  })

  it('un seul bloc porte ce sélecteur, sans doublon plus bas', () => {
    /*  ⚠️ On ne compte que le bloc de PREMIER NIVEAU : la version mobile
        (`.ot-rules-header { padding: … }` dans un `@media`) est légitime, elle
        ne redéclare pas la rangée. Ce qui est interdit, c'est un second bloc
        qui croirait reposer `display` sans le faire. */
    const occurrences = CSS_NU.match(/\n\.ot-rules-header \{/g) || []
    expect(occurrences).toHaveLength(1)
  })

  it('la croix est poussée à droite même si la rangée casse', () => {
    expect(CSS_NU).toMatch(/\.ot-rules-header > :last-child \{[^}]*margin-left:\s*auto/s)
  })
})

describe('6. un pays non lu n’est pas décrit comme un pays sans taux', () => {
  it('le Congo n’a pas de plancher établi, et la fiche le dit', () => {
    const cg = planchersDuPays({ pays: 'CG' })
    expect(cg.disponible).toBe(false)
    expect(cg.motif).toBeTruthy()
  })

  it('la phrase ne prétend plus que le pays « ne fixe pas de taux »', () => {
    /*  ⚠️ « ce pays ne fixe pas de taux » est une opinion sur la loi
        congolaise. La vérité est « nous n'avons lu aucun texte pour ce pays ».
        Les deux phrases n'engagent pas la même chose. */
    expect(PAGE_NU).not.toContain('ce pays ne fixe pas de taux')
    expect(PAGE_NU).toContain('non établies')
  })
})
