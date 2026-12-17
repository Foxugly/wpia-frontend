# WPIA installable sur téléphone (PWA) — design court

**Intention.** Poser une question sur le règlement depuis le bord du bassin : WPIA doit
s'installer sur l'écran d'accueil d'un téléphone et s'ouvrir comme une app. Même modèle que
Fleet (Fleet_frontend#72), design approuvé par Renaud.

**Approche.** PWA du wpia-frontend existant : même login, même API, mise à jour à chaque
déploiement. Pas d'app native.

**Ce qui est fait.**
- `public/manifest.webmanifest` : nom « WPIA », `lang: fr`, `start_url` et `scope` « / »,
  `display: standalone`, fond `#f8fafc` (`--surface-2`), `theme_color` `#0f172a`
  (`--chrome-bg`, la barre du haut : sombre dans les deux thèmes, donc une seule couleur).
- Icônes : le renard Foxugly en emerald (`--accent`) sur le dégradé sombre de la barre
  (`--chrome-bg-2` → `--chrome-bg`) : 192 et 512 `any`, 512 `maskable` (logo dans la zone
  sûre), 180 `apple-touch-icon`. Noms versionnés (`-v1.png`) : nginx sert les PNG en
  `immutable`, changer une icône = nouveau nom.
- `index.html` : `<link rel="manifest">`, `theme-color`, `apple-touch-icon`,
  `apple-mobile-web-app-*`, `viewport-fit=cover` (on garde `interactive-widget=resizes-content`
  pour le champ de question au-dessus du clavier). Le shell garde ses marges hors de
  l'encoche et de la barre d'accueil (`env(safe-area-inset-*)`).
- **Pas de service worker** : Chrome et Safari installent sans ; pas de bundle périmé en
  cache, CSP inchangée (`default-src 'self'` couvre le manifeste). Hors ligne = page
  d'erreur normale.
- nginx : `location = /manifest.webmanifest` (type `application/manifest+json`, `no-cache`,
  404 plutôt que le repli SPA), comme Fleet_frontend#73.
- Écrans à 360–430 px : aucun ne défilait de côté ; les tableaux d'admin défilent déjà dans
  leur conteneur (colonne d'actions collante). Cibles tactiles portées à 44 px sous 640 px :
  boutons de la barre du haut (thème, langue, compte, menu) et boutons icône seule (envoyer,
  chercher, modifier / supprimer d'une ligne).

**Vérifié par.** `src/pwa-files.spec.ts` (manifeste valide, icônes présentes à leur vraie
taille et nommées `-vN`, balises présentes, pas de service worker), le test nginx de
`deploy-files.spec.ts`, le build prod, et un contrôle Playwright local (build prod, API
simulée de `e2e/mock-api.ts`) à 390 et 360 px, clair et sombre : login, inscription, mot de
passe oublié, invitation, réinitialisation, TOTP, questions (vide, réponse, citation ouverte,
menu ouvert), règlement, article, profil, les huit onglets d'admin et le dialogue d'import ;
`scrollWidth <= innerWidth` partout + captures relues. Contrôle local, pas en CI.

**Non-objectifs.** Notifications, hors-ligne, store.

**Restes connus.** Les pastilles de citation dans le texte (32 px) et les cases / interrupteurs
(cliquables par leur libellé) restent sous 44 px : cibles en ligne dans du texte.
