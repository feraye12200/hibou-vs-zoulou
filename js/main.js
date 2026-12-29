// ============================================================
// Hibou VS Zoulou — main.js
// Étape 6 : ennemis et IA — 3 Zoulou qui traquent et attaquent
// le joueur (js/enemy.js), dégâts au joueur (PV minimaux, le HUD
// et le game over arrivent aux étapes 7-8).
// (Étape 1 ✅ : scène savane, boucle, delta time.
//  Étape 2 ✅ : Hibou Norris + caméra 3e personne.
//  Étape 3 ✅ : inputs clavier/manette/tactile.
//  Étape 4 ✅ : déplacement, sprint, esquive.
//  Étape 5 ✅ : combat du joueur.)
// ============================================================
import * as THREE from 'three';
import { createPlayer, updatePlayer, cachePlayerBase } from './player.js';
import { createFollowCamera } from './camera.js';
import { createInput } from './input.js';
import { createCombatEffects, createPlayerCombat } from './combat.js';
import { createAudio } from './audio.js';
import { createEnemyManager } from './enemy.js';

// ------------------------------------------------------------
// 1. Bloquer les raccourcis navigateur sur les touches du jeu
//    (recherche rapide Firefox avec / et ', scroll Espace/flèches)
// ------------------------------------------------------------
const GAME_KEYS = new Set([
  ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  '/', "'", 'Tab',
  'z', 'Z', 'q', 'Q', 'w', 'W', 'a', 'A',
  'j', 'J', 'k', 'K', 'Escape',
  'Shift',
]);
window.addEventListener('keydown', (e) => {
  if (GAME_KEYS.has(e.key)) e.preventDefault();
});

// ------------------------------------------------------------
// 2. Rendu
// ------------------------------------------------------------
const container = document.getElementById('game-container');

const renderer = new THREE.WebGLRenderer({ antialias: true });
// Jamais plus de 2x (contrainte mobile, PLAN.md §2)
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = false; // pas d'ombres dynamiques (contrainte mobile)
container.appendChild(renderer.domElement);

// ------------------------------------------------------------
// 3. Scène, ciel coucher de soleil savane, brouillard léger
// ------------------------------------------------------------
const scene = new THREE.Scene();
const SKY_COLOR = 0xf4b16a; // orange coucher de soleil
scene.background = new THREE.Color(SKY_COLOR);
scene.fog = new THREE.Fog(SKY_COLOR, 40, 90);

// ------------------------------------------------------------
// 4. Lumières : 1 directionnelle (soleil) + hemisphere (ciel/sol)
// ------------------------------------------------------------
const hemiLight = new THREE.HemisphereLight(0xffe0b0, 0x8a5a2b, 0.9);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xffd9a0, 1.6);
sunLight.position.set(-20, 25, -10); // soleil bas, couchant
scene.add(sunLight);

// ------------------------------------------------------------
// 5. Sol : plane "sable" avec texture procédurale (bruit canvas)
// ------------------------------------------------------------
function makeSandTexture(size = 512) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Fond sable
  ctx.fillStyle = '#d9a55e';
  ctx.fillRect(0, 0, size, size);

  // Grain : milliers de petits points plus clairs/sombres
  for (let i = 0; i < size * 12; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const shade = Math.random();
    ctx.fillStyle = shade > 0.5
      ? `rgba(255, 225, 170, ${0.05 + Math.random() * 0.1})`
      : `rgba(140, 90, 40, ${0.05 + Math.random() * 0.1})`;
    ctx.fillRect(x, y, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }

  // Quelques grandes taches irrégulières (sable venté)
  for (let i = 0; i < 30; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 20 + Math.random() * 60;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const light = Math.random() > 0.5;
    g.addColorStop(0, light ? 'rgba(255,230,180,0.10)' : 'rgba(150,95,45,0.10)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(12, 12);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const GROUND_SIZE = 200;
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE),
  new THREE.MeshLambertMaterial({ map: makeSandTexture() })
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

// ------------------------------------------------------------
// 6. Décorations d'ambiance (low-poly, InstancedMesh = 1 draw call)
//    - rochers éparpillés hors de l'arène
//    - quelques "arbres" acacia stylisés au loin
// ------------------------------------------------------------
const ARENA_RADIUS = 18; // rayon de l'arène de combat (étape 4 : clamp)

// Rochers : dodécaèdres aplaties, instances aléatoires
const ROCK_COUNT = 40;
const rockGeo = new THREE.DodecahedronGeometry(1, 0);
const rockMat = new THREE.MeshLambertMaterial({ color: 0x9b7653 });
const rocks = new THREE.InstancedMesh(rockGeo, rockMat, ROCK_COUNT);
{
  const m = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scl = new THREE.Vector3();
  for (let i = 0; i < ROCK_COUNT; i++) {
    // Position en couronne entre l'arène et la lisière
    const angle = Math.random() * Math.PI * 2;
    const dist = ARENA_RADIUS + 6 + Math.random() * 55;
    pos.set(Math.cos(angle) * dist, 0, Math.sin(angle) * dist);
    quat.setFromEuler(new THREE.Euler(0, Math.random() * Math.PI, 0));
    const s = 0.3 + Math.random() * 1.4;
    scl.set(s, s * (0.5 + Math.random() * 0.5), s);
    m.compose(pos, quat, scl);
    rocks.setMatrixAt(i, m);
  }
}
scene.add(rocks);

// Arbres : tronc (cylindre) + couronne (cône aplati), groupés puis instanciés
const TREE_COUNT = 12;
const trunkGeo = new THREE.CylinderGeometry(0.25, 0.4, 4, 6);
const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b4a2b });
const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, TREE_COUNT);
const crownGeo = new THREE.CylinderGeometry(3.2, 1.6, 1.2, 7); // forme d'acacia
const crownMat = new THREE.MeshLambertMaterial({ color: 0x5e7a3a });
const crowns = new THREE.InstancedMesh(crownGeo, crownMat, TREE_COUNT);
{
  const m = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < TREE_COUNT; i++) {
    const angle = (i / TREE_COUNT) * Math.PI * 2 + Math.random() * 0.5;
    const dist = ARENA_RADIUS + 12 + Math.random() * 40;
    pos.set(Math.cos(angle) * dist, 0, Math.sin(angle) * dist);
    quat.setFromEuler(new THREE.Euler(0, Math.random() * Math.PI, 0));

    m.compose(new THREE.Vector3(pos.x, 2, pos.z), quat, one);
    trunks.setMatrixAt(i, m);
    m.compose(new THREE.Vector3(pos.x, 4.4, pos.z), quat, one);
    crowns.setMatrixAt(i, m);
  }
}
scene.add(trunks, crowns);

// ------------------------------------------------------------
// 7. Caméra 3e personne : suit le joueur (lerp doux)
// ------------------------------------------------------------
const camera = new THREE.PerspectiveCamera(
  60, window.innerWidth / window.innerHeight, 0.1, 200
);
camera.position.set(0, 4.5, 7);
camera.lookAt(0, 1, 0);

// ------------------------------------------------------------
// 8. Inputs unifiés (étape 3) : clavier + manette + tactile
// ------------------------------------------------------------
const input = createInput();

// ------------------------------------------------------------
// 8bis. Audio (étape 5) : débloqué au premier clic/touche
// ------------------------------------------------------------
const audio = createAudio();

// ------------------------------------------------------------
// 8ter. Effets de combat (étape 5) : particules + système de coup
// ------------------------------------------------------------
let combat = null; // initialisé dès que le joueur est chargé
const effects = createCombatEffects(scene);

// ------------------------------------------------------------
// 8quater. Ennemis (étape 6) : manager + pooling
// ------------------------------------------------------------
const enemies = createEnemyManager(scene, {
  /** Un ennemi a porté un coup au joueur. */
  onPlayerHit(dmg, dir) {
    if (!player) return;
    player.hp = Math.max(0, player.hp - dmg);
    // Feedback : particules + shake + son (pas de game over avant l'étape 7)
    const hitPos = player.model.position.clone();
    hitPos.y = 1.2;
    effects.burst(hitPos, 10, 0xd9342b, 3);
    followCam?.shake(0.2, 0.1);
    window.__game?.audio?.play('enemy-hit', 0.9);
  },
  /** Un ennemi est mort (score + vague : étape 7). */
  onKill() { /* hook pour l'étape 7 (score) */ },
});

// Exposé pour le debug (tests Firefox MCP)
window.__game = { scene, camera, renderer, input, audio, effects, enemies };

// ------------------------------------------------------------
// 9. Joueur : chargement asynchrone du GLB Hibou Norris
// ------------------------------------------------------------
let player = null;
let followCam = null;

createPlayer(scene).then((p) => {
  cachePlayerBase(p);
  p.hp = 100; // PV minimaux (HUD + game over : étapes 7-8)
  p.maxHp = 100;
  p.radius = 0.4; // rayon du corps (séparation ennemis + hitbox)
  player = p;
  window.__game.player = player;
  followCam = createFollowCamera(camera, p.model);
  combat = createPlayerCombat(p, input, effects, followCam);
  window.__game.combat = combat; // debug (tests Firefox MCP)

  // --- Test étape 6 : 3 ennemis en couronne dans l'arène ---
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2 + Math.PI / 6;
    const r = ARENA_RADIUS - 3;
    enemies.spawn(Math.cos(angle) * r, Math.sin(angle) * r);
  }
  // Les ennemis deviennent les cibles du coup du joueur (étape 5)
  combat.setTargets(enemies.active);

  console.log('Hibou Norris chargé !',
    `${p.clips.length} animation(s) dans le GLB`);
}).catch((err) => {
  console.error('Échec du chargement du modèle :', err);
});

// ------------------------------------------------------------
// 10. Boucle de jeu avec delta time (logique indépendante du fps)
// ------------------------------------------------------------
const clock = new THREE.Clock();
const MAX_DT = 0.1; // évite les sauts après un onglet inactif

function animate() {
  requestAnimationFrame(animate);

  const dt = Math.min(clock.getDelta(), MAX_DT);

  // --- Logique ---
  input.update();

  if (player) {
    // Déplacement, rotation, esquive (étape 4)
    updatePlayer(player, input, camera, dt, ARENA_RADIUS, { attacking: combat?.attacking });
    // Coup du joueur : hitbox, dégâts, feedback (étape 5)
    if (combat) combat.update(dt);
    // Ennemis : IA poursuite/attaque/recul, séparation, mort (étape 6)
    enemies.update(dt, player, ARENA_RADIUS);
    effects.update(dt);
    if (player.mixer) player.mixer.update(dt);
    if (followCam) followCam.update(dt);
  }

  // --- Rendu ---
  renderer.render(scene, camera);
}
animate();

// ------------------------------------------------------------
// 11. Redimensionnement fenêtre
// ------------------------------------------------------------
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});