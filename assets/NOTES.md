# 📦 Inventaire des assets — Étape 0

> Mis à jour le 2026-12-29. Référence : `PLAN.md` (§4, Étape 0).

## Fichiers présents

```
assets/
  hibou-norris.glb          ← modèle du joueur (fourni)
  audio/
    swing.ogg, hit.ogg, hit-heavy.ogg, enemy-hit.ogg,
    block.ogg, dodge.ogg, death.ogg, slam.ogg
    LICENSE-combat.txt      ← pack "SpritePilot Sound Effects", CC0 1.0 ✅
  icons/
    favicon.png, icon-192.png, icon-512.png   ← prêts pour la PWA (étape 11)
```

Il manque encore : `assets/models/` (ennemis) et sons de musique/cris (optionnels, étape 9).

## 🔍 Analyse de `hibou-norris.glb`

| Critère | Valeur | Verdict |
|---|---|---|
| Taille fichier | 3,7 Mo | Correct pour un seul personnage |
| Triangles | ~31 900 | ⚠️ Au-dessus de la cible (< 5 000). OK pour PC ; à alléger (decimate) si mobile rame |
| Materials / Textures | 1 matériau, 3 textures JPEG **2048×2048** (~2,3 Mo) | ⚠️ Le plan vise ≤ 512×512. Redimensionner à 1024 (ou 512) via `gltf-transform` si besoin de poids |
| Ossature | 1 skin, **65 joints**, rig `mixamorig:` (standard **Mixamo**) | ✅ Parfait : retargeting Mixamo direct possible |
| Racine | Nœud `Armature`, Hips à y≈0,51 | ✅ Origine au sol, axes conformes (Y up) |
| Hauteur | ~1 unité en espace bind → échelonner à ~1,7 m en scène | À faire dans `player.js` |
| **Animations** | **0 animation** ⚠️ | Risque prévu au plan : ajouter des animations Mixamo (idle, run, punch, hit, death) et les fusionner dans le `AnimationMixer` — ou repli : animations procédurales (bob/tilt/levers de bras) |

### Décisions prises
1. **Ennemis** : pas de téléchargement externe → construction en primitives Three.js low-poly
   + animations procédurales (bob, tilt, saut), comme prévu en repli au plan (§6).
   Avantage : zéro problème d'ossature, pooling trivial, poids nul.
2. **Animations du hibou** : à l'étape 2, tester d'abord un GLB Mixamo fusionné ; sinon procédural.
3. **Sons de combat** : déjà disponibles et CC0 → étape 9 simplifiée.
   Manquent éventuellement : cris africains + musique balafon/tambours (optionnel).
4. **Textures 2048²** : acceptées pour le dev ; compression en 1024/512 prévue à l'étape 10
   (optimisation) si le poids pose problème sur mobile.