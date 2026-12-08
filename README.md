# La pomme de terre et son industrie — le plot twist Zweifel

Présentation 3D interactive plein écran (Three.js), 18 étapes / 40 temps, 100 % hors ligne.

**En ligne : https://noeberdoz.github.io/pomme-de-terre/**

## Lancer

```sh
npm install        # une seule fois (réseau requis)
npm run build      # produit dist/
npx vite preview   # puis ouvrir http://localhost:4173 dans Chrome
```

Le soir même : Chrome, `F` pour le plein écran, `Espace` pour commencer. Le serveur `vite preview` doit rester ouvert ; aucun accès réseau n'est nécessaire.

**Accessoire : un seul paquet de Zweifel Paprika, fermé.** Montre-le au début, ouvre-le en direct à l'étape 13 (« Vérifions avec un vrai paquet Zweifel »), fais-le passer à la fin (étape 18). Pas de patate pour le public. Tes repères oraux sont dans la pastille `N` (une note par temps).

## Touches

| Touche | Action |
|---|---|
| `Espace` `→` `↓` `PageDown` `Entrée`, clic | temps suivant |
| `←` `↑` `PageUp` `Retour arrière`, clic droit | temps précédent (retour propre) |
| `F` | plein écran |
| `1`–`5` | chapitre (1 prologue · 2 Zweifel, étape 8 · 3 scandale, 12 · 4 science, 14 · 5 conclusion, 15) |
| `G` | menu des étapes (flèches + Entrée, Échap) |
| `R` | numéro de diapo en haut à droite (« 15.2 » = étape 15, 2ᵉ temps) |
| `N` | pastille aide-mémoire (notes orales) |
| `D` | compteur de performance |
| `Début` / `Fin` | écran noir d'avant-spectacle / dernière étape |

Répétitions : `?step=15`, `?step=15.2` ou `?beat=32` dans l'URL. L'URL suit le spectacle : un rechargement revient au même endroit. Ajouter `&tag` affiche le numéro dès le chargement.

## Structure

- `src/deck.ts` — les étapes, les temps et tout le texte à l'écran (français).
- `src/core/` — moteur : directeur, contrat des mondes, transitions, chargement.
- `src/worlds/<monde>/` — les six mondes 3D (diorama, wahlen, studio, forensic, lab, intimate).
- `public/models/` — modèles `.glb`.

## Avertissement

Projet personnel, sans lien avec Zweifel Chips & Snacks AG. Les marques, le logo et l'emballage Zweifel appartiennent à leur propriétaire ; ils sont cités à titre d'illustration (art. 25 LDA). Les sources des faits, des images et des données sont dans [SOURCES.md](SOURCES.md).
