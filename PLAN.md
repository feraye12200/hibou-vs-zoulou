# 🦉 Hibou VS Zoulou — Plan d'action du projet

> Jeu de bagarre 3D en navigateur (web). Le joueur incarne **Hibou Norris** et affronte
> des vagues croissantes de PNJ africains. Jouable sur **PC (clavier + manette)** et
> **mobile/tablette (tactile)**, avec installation PWA à la fin.
> Ce document est la référence du projet : on y revient à chaque étape.

---

## 1. Vision et fonctionnalités

### Concept
- Arène 3D fermée (style village africain / sablier / cases de combat).
- Le joueur combat des vagues d'ennemis qui Approchent, attaquent, reculent.
- La difficulté monte : plus d'ennemis, plus rapides, plus résistants, nouvelles variantes.

### Fonctionnalités cœurs (MVP)
1. Personnage joueur 3D (modèle `hibou-norris.glb`) : déplacement, attaque, esquive/sprint.
2. Ennemis PNJ : IA simple (poursuite → attaque), dégâts, mort.
3. Système de vagues avec difficulté progressive.
4. HUD : PV du joueur, PV restants dans la vague, score, vague n°.
5. Contrôles : clavier/souris (PC), **Gamepad API** (manette PC), **joystick virtuel + boutons** (mobile).
6. Écrans : menu de démarrage, pause, game over, vague terminée.

### Idées d'amélioration (à ajouter si le temps le permet, par ordre de valeur)
- ⚡ **Attaque spéciale** (jauge de combo) : coup de zone qui balaie les ennemis autour du hibou.
- 🥊 **Système de combos** : enchaîner 3 coups = coup finisher avec recul.
- 💚 **Power-ups** dropés par les ennemis : cocotier (soin), café (vitesse), plume d'or (dégâts x2 pendant 10 s).
- 👹 **Boss** toutes les 5 vagues : un grand "Zoulou Choc" avec plus de PV et une attaque au sol (AOE).
- 🌪️ Variantes d'ennemis : rapide/faible, tank/lent, lanceur de projectiles (dart).
- 🎥 Caméra dynamique : léger zoom-out quand trop d'ennemis, shake sur les coups forts.
- 🏆 **Meilleur score** sauvegardé en `localStorage` + affiché au game over.
- 🎨 Ambiance : particules de poussière à l'atterrissage/des coups, ciel coucher de soleil savane.
- 🔊 Sons : coups, cris africains (voix libres de droits), musique rythmée type balafon/tambours.

---

## 2. Choix techniques

| Sujet | Choix | Justification |
|---|---|---|
| Moteur 3D | **Three.js** (via CDN + importmap, pas de build au début) | Léger, gratuit, excellent sur mobile, parfait pour un mini-jeu. |
| Langage | **JavaScript ES modules** | Simple, pas de compilation, testable directement. |
| Serveur dev | `python -m http.server` ou serveur statique local | Les modules GLB/JS ne marchent pas en `file://`. |
| Modèle joueur | `assets/hibou-norris.glb` (fourni) | — |
| Modèles ennemis | **Mixamo** (animations humanoides gratuites) + modèles low-poly gratuits (Sketchfab CC0 / Kenney / Quaternius) | Quaternius propose des packs "Ultimate" gratuits (fantasmes, animaux, tribal). Sinon fallback : ennemis stylisés construits avec des primitives Three.js + animations procédurales (pas d'asset externe requis). |
| Animations | Animations embarquées dans les GLB, ou Mixamo retargeté | Si `hibou-norris.glb` n'a pas d'animations : ajouter des animations Mixamo (idle, run, punch, hit, death) et les fusionner. |
| Sons | Freesound.org (CC0) / sons générés en WebAudio | Pas de dépendance lourde. |
| Contrôles manette | **Gamepad API** native | Standard, zéro dépendance. |
| Contrôles mobile | Joystick virtuel + 2 boutons (attaque, esquive) faits main en HTML/CSS/canvas | Léger et fiable. |
| Installation mobile | **PWA** : `manifest.json` + service worker + bouton "Installer" | Marche sur Android (Chrome) et iOS (Safari → Partager → Sur l'écran d'accueil). |
| Tests visuels | **Firefox MCP** (navigation, console, capture, réseau) | Exigé par le cahier des charges. |

### Contraintes de performance (valables sur mobile)
- Cible : **60 fps** PC, **≥30 fps** mobile milieu de gamme.
- Modèles low-poly (< 5 000 triangles par personnage), textures ≤ 512×512 ou compressées.
- **Object pooling** : réutiliser les meshes d'ennemis au lieu d'en créer/détruire à chaque vague.
- `renderer.setPixelRatio(Math.min(devicePixelRatio, 2))` (jamais plus).
- Une seule lumière dynamique (directionnelle) + hemisphere light ; pas d'ombres dynamiques sur mobile (ou ombres basses optionnelles désactivables).
- `InstancedMesh` pour les décorations répétées (herbe, rochers).
- Logique avec **delta time** partout ; rendu séparé de la logique.
- Degrade automatique : si fps moyen < 40 sur mobile → réduire pixelRatio et désactiver les particules.

---

## 3. Architecture du projet

```
hibou VS zoulou/
  PLAN.md                  ← ce fichier
  index.html               ← page du jeu + UI (HUD, menus, boutons tactiles)
  css/
    style.css              ← UI, joystick virtuel, responsive
  js/
    main.js                ← bootstrap : scène, boucle, états du jeu
    player.js              ← Hibou Norris : modèle, animations, contrôles, dégâts
    input.js               ← clavier + Gamepad API + tactile (couche unique d'inputs)
    enemy.js               ← classe ennemi : stats, IA (poursuite/attaque/mort)
    waves.js               ← définition des vagues + courbe de difficulté
    combat.js              ← hitboxes, dégâts, recul, effets
    camera.js              ← caméra suivi + shake
    ui.js                  ← HUD, menus, score, écran d'installation PWA
    audio.js               ← sons/musique (debloqué au premier clic)
    pwa.js                 ← enregistrement du service worker + bouton install
  assets/
    hibou-norris.glb       ← fourni
    models/                ← ennemis gratuits (à télécharger)
    audio/                 ← sons CC0 (à télécharger)
    icons/                 ← icônes PWA (192, 512)
  sw.js                    ← service worker (cache offline)
  manifest.json            ← manifest PWA
```

### États du jeu (machine à états simple)
`MENU → PLAYING ⇄ PAUSED → WAVE_COMPLETE → PLAYING … → GAME_OVER → MENU`

---

## 4. Étapes de réalisation (procéder dans l'ordre, tester après chaque étape)

### Étape 0 — Cadrage des assets ✅
- [x] Inspecter `hibou-norris.glb` : taille, animations présentes, échelle, ossature.
- [x] Modèles d'ennemis : décision = primitives Three.js + animations procédurales (repli prévu §6, voir `assets/NOTES.md`).
- [x] Sons : pack CC0 "SpritePilot" déjà dans `assets/audio/` (coups, esquive, mort, slam). Cris/musique = option étape 9.
- **Livrable** : ✅ `assets/NOTES.md` (inventaire + notes du GLB).

> ⚠️ À retenir pour la suite : le GLB du hibou **n'a aucune animation** (rig Mixamo 65 joints, textures 2048², ~32k tris).

> 📦 **Dépôt Git** : [github.com/feraye12200/hibou-vs-zoulou](https://github.com/feraye12200/hibou-vs-zoulou) (public, branche `main`). Commit initial = étapes 0→4. Penser à commiter/pousser à la fin de chaque étape.
>
> ▶️ **Reprendre à l'étape 9 — Audio.** Serveur local : `python -m http.server 8321` dans la racine du projet ; test via Firefox MCP (`firefox --marionette --remote-debugging-port=9222`).

### Étape 1 — Squelette technique ✅
- [x] `index.html` + Three.js via importmap CDN (three@0.170.0, jsdelivr).
- [x] Scène de base : ciel coucher de soleil, sol sable texturé procéduralement, hemisphere + lumière directionnelle, brouillard léger, décor (rochers/acacias en InstancedMesh).
- [x] Boucle `requestAnimationFrame` avec delta time (clamp 0.1 s) + `preventDefault` sur les touches du jeu.
- [x] Servi en HTTP local (`python -m http.server 8321`) et rendu vérifié.
- **Test Firefox MCP** : ✅ capture OK (savane rendue), 0 erreur JS, canvas WebGL actif, boucle vivante.

### Étape 2 — Hibou Norris dans la scène ✅
- [x] Charger `hibou-norris.glb` (GLTFLoader), échelle ~1,7 m, pieds au sol, ajouté à la scène (`js/player.js`).
- [x] Aucune animation dans le GLB → idle procédural (bob + respiration + balancement) ; T-pose corrigé en orientant les os en **espace monde** (`aimBoneWorld`, bras baissés, coudes pliés). Mixer prêt pour de futures anims Mixamo.
- [x] Orientation : le rig regarde +Z → rotation 180° pour faire face à l'axe de jeu (-Z).
- [x] Caméra 3e personne avec lerp doux (`js/camera.js`).
- **Test Firefox MCP** : ✅ pose debout naturelle, dos à la caméra, bonne échelle ; 0 erreur JS ; 5 draw calls / ~34k tris.
- ℹ️ Rappel : « Hibou » est le **nom du personnage humain** (pas un hibou animal).

### Étape 3 — Contrôles (PC puis mobile) ✅
- [x] Clavier : ZQSD/WASD/flèches (via `e.code` = position physique → AZERTY et QWERTY couverts), J/clic = attaque, K/espace = esquive, Échap/P = pause.
- [x] Gamepad API : stick gauche = déplacement (deadzone 0.2), A = attaque, B = esquive, **L1 = sprint**, Start = pause ; événements `gamepadconnected`/`disconnected`.
- [x] Tactile : joystick virtuel (moitié gauche, apparaît sous le doigt) + boutons ATTAQUE/ESQUIVE (droite), visibilité auto selon l'écran (`?touch=1` force l'affichage pour les tests).
- [x] Couche `input.js` unique → actions (move, attack, dodge, pause) ; les sources sont combinées par amplitude max (tactile > manette > clavier).
- **Test Firefox MCP** : ✅ clavier (vecteurs move + fronts montants consommés une seule fois), tactile synthétique (joystick diagonal clampé, reset au relâchement, boutons), capture 844×390, 0 erreur JS. Manette non testée (pas de hardware) — chemin de code standard Gamepad API.

### Étape 4 — Déplacement et feel ✅
- [x] Déplacement relatif à la caméra : direction projetée du regard caméra sur le plan XZ, avant/arrière/gauche/droite relatifs (`player.js` `updatePlayer`).
- [x] Animation run procédurale : bob vertical prononcé + lean avant (8°) + oscillation latérale (balancement épaules) ; idle conservé à l'arrêt. Rotation fluide vers la direction (lerp angulaire, plus courte route, 12 rad/s).
- [x] Limites de l'arène : clamp radial `ARENA_RADIUS = 18 m` (projection sur le cercle, pas de blocage dur).
- [x] Sprint : Shift maintenu (PC) ou **L1** (manette, bouton index 4) → 6,5 m/s vs 4 m/s marche. Pas de bouton tactile dédié.
- ℹ️ Bug corrigé en cours de route : inversion avant/arrière (signe de `move.y` dans `updatePlayer`) et sprint manette mort (`gamepadSprint` déclaré en variable locale dans `gamepadVector` au lieu de la closure).
- [x] Esquive : K/espace/B → dash 12 m/s dans la direction du mouvement (ou vers l'avant si immobile), durée 0,25 s, cooldown 0,6 s.
- [x] Ralentissement progressif sans input (amortissement exponentiel).
- **Test Firefox MCP** : ✅ marche 4 m/s, sprint 6,5 m/s (clavier Shift + manette L1 mocké), esquive 12 m/s + cooldown, clamp arène à 18 m, rotation fluide vers la direction, avant/arrière corrects, 0 erreur JS, 5 draw calls / ~34k tris.

### Étape 5 — Combat du joueur ✅
- [x] Attaque : cycle armé (0,12 s) → frappe (0,10 s) → retour (0,22 s), cooldown 0,45 s ; pose procédurale (torsion du buste ±0,5 rad + lean avant + petit pas en avant 2,2 m/s) ; facing figée pendant le coup.
- [x] Hitbox en **cône** devant le hibou (portée 2,0 m + rayon cible, ±60°), dégâts 25, recul 3,5 m/s appliqué via `takeHit(dmg, dir, kb)` (contrat duck-typé pour la classe `Enemy` de l'étape 6).
- [x] Feedback visuel : gerbe de 16 particules rouges au point d'impact (pool de 60, 1 draw call, gravité + rebond sol), shake caméra léger (0,25 m / 0,12 s, attenuation), micro hitstop 0,05 s à l'impact.
- [x] Sons : `audio.js` WebAudio, buffers ogg CC0 débloqués au premier clic/touche/pointerdown ; swing émis au début de la fenêtre active, hit à l'impact (no-op tant que non débloqué).
- ℹ️ Bug corrigé en cours de route : `input` jamais passé à `createPlayerCombat` → `ReferenceError` chaque frame (coup inoffensif). Signature corrigée : `createPlayerCombat(player, input, effects, cameraShake)`.
- **Test Firefox MCP** : ✅ coup déclenché (clavier J, clic, bouton tactile ATTAQUE), cible factice touchée 25 dégâts + recul directionnel, cibles derrière/à 5 m/sur le côté NON touchées (cône validé), re-appui pendant le coup ignoré, 2e attaque après cooldown OK, particules (16 vivantes → 0 en ~0,6 s), jitter caméra 0,46 m pendant l'impact, 6 ogg chargés, 0 erreur JS, régression marche 4 m/s + esquive OK, capture d'impact validée.
- 🖐️ **Amélioration post-étape 8 — ÉNORME GIFLE** : l'attaque anime les vrais bras du rig Mixamo (os exposés via `player.bones` + quaternions de repos `userData.restQ`) : armé 0,18 s (bras droit retiré derrière la tête) → clash 0,12 s (balayage cross-body avant vers la gauche, ease-out) → retour 0,30 s ; torsion du buste amplifiée (±0,75 rad) + tilt ; cooldown 0,65 s, lunge 2,6 m/s ; impact renforcé (hitstop 0,08 s, shake 0,35 m, 22 particules à hauteur visage, son `hit` + couche `slam` aiguë). Hitbox/dégâts inchangés.

### Étape 6 — Ennemis et IA ✅
- [x] Classe `Enemy` (`js/enemy.js`) : stats (50 PV, 2,6 m/s, 10 dégâts, portée 1,8 m, cooldown 1,4 s), modèle low-poly en primitives (torse, tête, bandeau, bras/jambes sur pivots, lance) + animation procédurale (marche, poses armé/frappe, chute de mort).
- [x] IA simple : POURSUIT → ATTAQUE (armé 0,4 s télégraphié → frappe 0,12 s avec bond → retour 0,3 s) → RECULE 0,5 s → cooldown. Facing figé pendant l'armé (engagement lisible).
- [x] Éviter l'empilement : séparation par paires ennemis-ennemis + poussée contre le joueur, clamp radial arène.
- [x] Mort : chute sur le dos + scale down sur 0,7 s, puis **pooling** (le manager réutilise les meshes, `active`/`pool`).
- [x] Intégration : 3 ennemis spawnés en couronne, `combat.setTargets(enemies.active)` (contrat duck-typé de l'étape 5 respecté), PV joueur minimaux (`hp=100`, pas de game over avant l'étape 7), **invulnérabilité pendant l'esquive**, flash rouge + son `enemy-hit` à l'impact joueur.
- ℹ️ Bug de test (pas de code) : régression marche initialement « ratée » car le test envoyait `KeyZ` alors que `input.js` mappe `e.code` physique (`KeyW` = Z sur AZERTY) — rebasculé sur `KeyW`, marche OK.
- **Test Firefox MCP** : ✅ poursuite mesurée 2,6 m/s, ennemis qui attaquent le joueur (30 dégâts = 3 coups × 10), coup du joueur sur vrai ennemi = 25 dégâts + recul (z : 0,3 → -1,2), mort → `dying` → recyclé (actifs 3→2, pool 1), séparation OK (dist min 2,15 m > 1,1 m), marche 4 m/s toujours OK, 8 assets en 200, 6 draw calls / ~34k tris, 0 erreur JS. Captures pixel-perfect (hook `toDataURL` post-render) validées : flash rouge + particules à l'impact, chute + scale down à la mort.

### Étape 7 — Vagues et difficulté ✅
- [x] `waves.js` : table scriptée v1→v5 + vagues "infinies" (croissance exponentielle douce ×1,12/vague, plafond 16 ennemis, stats ×1,06 plafonné ×1,8, boss toutes les 5 vagues).
- [x] Courbe : v1 : 3 lents → v2 : rapides → v3 : tanks → v4 : lanceurs de darts → v5 : 8 variés + **boss Zoulou Choc** (420 PV, scale 1,6, coups 22 dégâts).
- [x] Spawn progressif (0,55 s) en couronne en bord d'arène (angle décalé par vague), bannière "VAGUE N" (+ "— BOSS !"), inter-vague 4 s avec bannière "TERMINÉE ✨" + bonus de fin de vague.
- [x] Score : +points par kill selon le type (100/120/150/180, boss 1000), **combo** ×1,25/niveau (fenêtre 2,5 s, max ×2), bonus de vague, meilleur score en `localStorage` + affiché au game over, texte flottant "+points" projeté au-dessus du kill.
- [x] Game over : PV joueur → 0 = écran GAME OVER (score + record + touche **R** pour rejouer, remise à zéro complète : ennemis, darts, score, position).
- [x] Variante **Lanceur** (v4+) : IA à distance (garde ~5 m, recule si trop proche), darts en pooling (24 meshes) qui blessent le joueur (esquive = invulnérable), arc visible.
- ℹ️ Le HUD complet (barre de PV, compteur) reste à l'étape 8 — la bannière et le game over sont en DOM minimal pour l'instant.
- **Test Firefox MCP** : ✅ vague 1 (3 lents) → inter-vague → vague 2 (4+2 rapides) → … → vague 5 avec boss (scale 1,6, 420 PV, bannière BOSS), combo mesuré 100→125→150, score 6430 en session test, lanceur qui tire (dart inflige 9 dégâts), game over réel + record `localStorage` (375) + touche R rejoue (vague 1, PV restaurés), régression marche 4,0 m/s + attaque OK, 20 assets en 200, 0 erreur JS, 25 draw calls / ~34,6k tris.

### Étape 8 — UI/UX complète ✅
- [x] HUD (`js/ui.js` + markup dans `index.html`) : barre de PV (verte → rouge ≤ 30 %), compteur d'ennemis restants (vivants + à spawn), vague n°, score, meilleur score (localStorage), indicateur combo 🔥 ; écriture DOM uniquement au changement de valeur (perf mobile).
- [x] Écrans : menu titre (🦉 + nom du jeu + record + hints contrôles, bouton JOUER ou Entrée), pause (REPRENDRE / RECOMMENCER, bascule Échap/P/Start/bouton ⏸ du HUD, pause aussi possible en inter-vague), game over (score + vague atteinte + record animé si battu, REJOUER ou R).
- [x] Machine à états mise à jour : `menu → playing ⇄ paused → gameover → jeu` ; UI tactile masquée sur les écrans hors-jeu (`body.in-menu`).
- [x] Responsive : `clamp()` partout + media queries portrait mobile étroit et paysage très bas ; HUD compact sans chevauchement.
- ℹ️ Bug corrigé en cours de route : une touche pause pressée pendant le menu/game over restait **en file** dans `input.js` et se déclenchait juste après le redémarrage (partie en pause immédiate) → purge `input.consumePause()` dans `startGame`/`restartGame` + restauration de l'état pré-pause (`prePauseState`).
- ℹ️ **Bug critique corrigé (post-étape 8) : jeu figé en fin de vague + game over annulé** (`main.js`, boucle) — deux bugs en chaîne :
  1. *Figé après la vague 1* : le compte à rebours inter-vague (`interTimer -= dt`) était imbriqué dans le bloc `if (gameState === 'playing')`. Dès que `onWaveComplete()` passait l'état à `interwave`, la condition externe échouait → le compte à rebours ne tournait jamais → **blocage définitif** (rendu vivant, jeu figé). Correctif : la logique de jeu tourne pendant `playing` **ou** `interwave` (bonus : le joueur peut bouger pendant le répit de 4 s).
  2. *Game over annulé + vagues enchaînées à l'infini* (introduit par le 1er correctif, puis corrigé) : la branche inter-vague était devenue un `else` nu → quand le joueur mourait en cours de frame (`triggerGameOver` → `gameover` dans `enemies.update`), le `else` capturait `gameover`, remettait l'état à `playing` + `startWave(n+1)` → game over annulé chaque frame, vagues qui s'enchaînaient sans fin (observé vague 148, PV bloqués à 0). Correctif : garde explicite `else if (gameState === 'interwave')` restaurée.
- **Test Firefox MCP** : ✅ captures 1280×720 (menu, HUD en jeu, pause, game over), 820×1180 portrait tablette, 390×844 mobile avec `?touch=1` (HUD compact + boutons tactiles visibles) ; flux complet validé (JOUER → vague 1 → pause/reprise → mort → game over → R rejoue), combo mesuré ×1,25 au score (100+125=225) + label 🔥 COMBO ×2, record `localStorage` affiché au menu et au game over, bouton ⏸ et REPRENDRE fonctionnels, 21 assets en 200, 0 erreur JS.
- **Re-test Firefox MCP (correctifs ci-dessus)** : ✅ vague 1 vidée → bannière « TERMINÉE ✨ » → inter-vague 4 s → vague 2 démarre (6 ennemis = 4 normaux + 2 rapides) ; mort du joueur → écran GAME OVER affiché **une seule fois**, état `gameover` stable, plus aucune vague fantôme ; touche R → nouvelle partie propre (vague 1, PV 100, score 0, 3 ennemis) ; 0 erreur JS sur l'ensemble des scénarios.

### Étape 9 — Audio
- [ ] `audio.js` : sons d'impact, cris, mort, musique de fond en boucle.
- [ ] Débloquer l'AudioContext au premier interaction (règle navigateurs).
- [ ] Bouton mute dans le HUD.

### Étape 10 — Optimisation performances
- [ ] Audit : nombre de draw calls, taille des GLB, textures.
- [ ] Compression des modèles si besoin (gltf-transform / draco).
- [ ] Object pooling ennemis + décorations en InstancedMesh.
- [ ] Réglage automatique de la qualité (détection mobile → pixelRatio 1.5, pas d'ombres).
- [ ] Mesurer avec le moniteur FPS intégré + Firefox devtools (Firefox MCP).
- **Objectif** : 60 fps PC / ≥30 fps mobile simulé.

### Étape 11 — PWA "Installer"
- [ ] `manifest.json` (nom, icônes, display: fullscreen, orientation landscape).
- [ ] `sw.js` : cache des assets (jeu jouable hors-ligne après 1re visite).
- [ ] Bouton **"📱 Installer"** : capter l'événement `beforeinstallprompt` (Android/desktop) ; afficher des instructions iOS si non supporté.
- [ ] Lancer le jeu en plein écran sur mobile.
- **Test** : Lighthouse PWA + installation réelle sur téléphone si possible.

### Étape 12 — Polish final
- [ ] Équilibrage difficulté (playtest, ajuster la table des vagues).
- [ ] Idées bonus si temps : power-ups, boss, attaques spéciales (voir section 1).
- [ ] Petit écran de crédits (assets gratuits utilisés).
- [ ] Relecture du code, nettoyage, commentaires.

---

## 5. Protocole de test (Firefox MCP)

À chaque étape, après lancement du serveur local :
1. Ouvrir `http://localhost:PORT` via Firefox MCP.
2. **Capture visuelle** : vérifier rendu 3D, UI, lisibilité.
3. **Console** : zéro erreur JS.
4. **Réseau** : tous les assets (GLB, sons) chargés en 200.
5. Émulation mobile : redimensionner la fenêtre / user agent tactile pour valider les contrôles tactiles et le responsive.

---

## 6. Risques et points d'attention

| Risque | Parade |
|---|---|
| `hibou-norris.glb` sans animations | Ajouter des animations Mixamo humanoides et les fusionner dans le mixer. |
| Modèles ennemis gratuits incompatibles (ossature) | Utiliser des modèles sans squelette + animations procédurales (bob, tilt, saut) — suffisant pour un style arcade. |
| Performances mobile insuffisantes | Dégradation automatique qualité + pooling + low-poly dès le départ. |
| Audio bloqué par le navigateur | Débloquer au premier geste utilisateur (obligatoire). |
| PWA iOS limité | Bouton install + instructions manuelles "Ajouter à l'écran d'accueil". |
| Navigateur qui vole les touches | `preventDefault` sur toutes les touches du jeu (déjà prévu étape 1). |

---

## 7. Définition de "terminé"

- ✅ Une session complète : menu → vagues → game over → rejouer, sans plantage.
- ✅ Jouable clavier, manette et tactile.
- ✅ 60 fps PC, ≥30 fps mobile.
- ✅ Bouton "Installer" fonctionnel (PWA).
- ✅ Tests visuels validés via Firefox MCP.