// ============================================================
// Hibou VS Zoulou — main.js
// Étape 8 : UI/UX complète — js/ui.js (HUD : PV, ennemis restants,
// vague, score, record, combo ; écrans menu titre, pause, game over).
// Machine à états : MENU → PLAYING ⇄ PAUSED → GAME_OVER → MENU/jeu.
// Étape 7 : vagues et difficulté — js/waves.js (table de vagues,
// croissance exponentielle, variantes), spawn en couronne en bord
// d'arène, bannière "VAGUE N", score + combo, game over + rejouer.
// (Étape 1 ✅ : scène savane, boucle, delta time.
//  Étape 2 ✅ : Hibou Norris + caméra 3e personne.
//  Étape 3 ✅ : inputs clavier/manette/tactile.
//  Étape 4 ✅ : déplacement, sprint, esquive.
//  Étape 5 ✅ : combat du joueur.
//  Étape 6 ✅ : ennemis et IA.
//  Étape 7 ✅ : vagues et difficulté.)
// ============================================================
import * as THREE from 'three';
import { createPlayer, updatePlayer, cachePlayerBase } from './player.js';
import { createFollowCamera } from './camera.js';
import { createInput } from './input.js';
import { createCombatEffects, createPlayerCombat } from './combat.js';
import { createAudio } from './audio.js';
import { createEnemyManager } from './enemy.js';
import { createUI } from './ui.js';
import { getWave, statsForType, ENEMY_TYPES, createScore, ENDLESS } from './waves.js';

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
// 8quater. Ennemis (étape 6) : manager + pooling + darts (étape 7)
// ------------------------------------------------------------
const enemies = createEnemyManager(scene, {
  /** Un ennemi (ou un dart) a porté un coup au joueur. */
  onPlayerHit(dmg, dir) {
    if (!player || gameState === 'gameover') return;
    player.hp = Math.max(0, player.hp - dmg);
    // Feedback : particules + shake + son
    const hitPos = player.model.position.clone();
    hitPos.y = 1.2;
    effects.burst(hitPos, 10, 0xd9342b, 3);
    followCam?.shake(0.2, 0.1);
    window.__game?.audio?.play('enemy-hit', 0.9);
    // Game over (étape 7) : le joueur est tombé
    if (player.hp <= 0) triggerGameOver();
  },
  /** Un ennemi est mort : score + combo (étape 7). */
  onKill(enemy) {
    const type = enemy?.enemyType || 'normal';
    const base = ENEMY_TYPES[type]?.score ?? 100;
    const pts = score.addKill(base);
    // Petit feedback texte au-dessus du point d'impact
    showFloatingText(`+${pts}`, enemy.group.position, enemy.isBoss ? 0xffd54a : 0xffffff);
  },
});

// ------------------------------------------------------------
// 8quinquies. Score + combo (étape 7)
// ------------------------------------------------------------
const score = createScore();

// ------------------------------------------------------------
// 8septies. UI (étape 8) : HUD + écrans menu/pause/game over
// ------------------------------------------------------------
const ui = createUI({
  onPlay: startGame,
  onResume: togglePause,
  onRestart: restartGame,
  onPauseToggle: togglePause,
});

// ------------------------------------------------------------
// 8sexies. Vagues (étape 7) : états, spawn en couronne, bannière
// ------------------------------------------------------------
let gameState = 'menu'; // 'menu' | 'playing' | 'interwave' | 'paused' | 'gameover'
let currentWave = 0;
let waveDef = null;
let spawnQueue = []; // ennemis à spawn (consommé progressivement)
let spawnTimer = 0;
let interTimer = 0; // compte à rebours avant la vague suivante

// Bannière DOM "VAGUE N" (le HUD complet est géré par js/ui.js)
const banner = document.createElement('div');
banner.id = 'wave-banner';
document.body.appendChild(banner);
let bannerTimer = 0;

function showBanner(text, duration = 2.2) {
  banner.textContent = text;
  banner.classList.add('show');
  bannerTimer = duration;
}

// Textes flottants "+points" au-dessus des kills (pool simple DOM)
const floatPool = [];
function showFloatingText(text, worldPos, color = 0xffffff) {
  let el = floatPool.find((f) => !f.busy);
  if (!el) {
    if (floatPool.length >= 8) return; // plafond anti-spam
    el = document.createElement('div');
    el.className = 'float-text';
    document.body.appendChild(el);
    floatPool.push(el);
  }
  el.textContent = text;
  el.style.color = `#${color.toString(16).padStart(6, '0')}`;
  // Projection écran une seule fois (le texte reste statique 0,8 s)
  const v = worldPos.clone();
  v.y = 2.2;
  v.project(camera);
  el.style.left = `${(v.x * 0.5 + 0.5) * window.innerWidth}px`;
  el.style.top = `${(-v.y * 0.5 + 0.5) * window.innerHeight}px`;
  el.classList.remove('show');
  void el.offsetWidth; // relance l'animation CSS
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 800);
}

/** Démarre la vague n : construit la file de spawn + bannière. */
function startWave(n) {
  currentWave = n;
  waveDef = getWave(n);
  spawnQueue = [];
  for (const s of waveDef.spawns) {
    for (let i = 0; i < s.count; i++) spawnQueue.push(s.type);
  }
  // Les boss en premier (entrée dramatique), le reste ensuite
  spawnQueue.sort((a, b) => (a === 'boss' ? -1 : 0) - (b === 'boss' ? -1 : 0));
  spawnTimer = 0.5; // premier spawn rapide
  showBanner(waveDef.boss ? `⚠️ VAGUE ${n} — BOSS !` : `VAGUE ${n}`);
  if (waveDef.boss) window.__game?.audio?.play('slam', 0.8, 0.8);
}

/** Spawn progressif en bord d'arène (couronne décalée à chaque vague). */
function updateSpawns(dt) {
  if (spawnQueue.length === 0) return;
  spawnTimer -= dt;
  if (spawnTimer > 0) return;
  spawnTimer = ENDLESS.spawnInterval;

  const type = spawnQueue.shift();
  // Angle de spawn : couronne avec décalage par vague (pas toujours le même côté)
  const baseAngle = currentWave * 0.7;
  const angle = baseAngle + Math.random() * Math.PI * 2;
  const r = ARENA_RADIUS - 1.5; // en bord d'arène
  const stats = statsForType(type, currentWave, waveDef?.statMul || 1);
  const e = enemies.spawn(
    Math.cos(angle) * r,
    Math.sin(angle) * r,
    stats,
    { ranged: type === 'thrower', boss: type === 'boss' }
  );
  e.enemyType = type; // pour le score (onKill)
}

/** La vague est-elle terminée ? (file vide + plus aucun vivant) */
function isWaveClear() {
  return spawnQueue.length === 0 && enemies.aliveCount === 0;
}

/** Passage en inter-vague : bonus + compte à rebours. */
function onWaveComplete() {
  gameState = 'interwave';
  interTimer = ENDLESS.interWaveDelay;
  score.resetCombo();
  if (waveDef?.bonus) score.addBonus(waveDef.bonus);
  showBanner(`VAGUE ${currentWave} TERMINÉE ✨`, 1.8);
  window.__game?.audio?.play('dodge', 0.7, 0.8); // petit jingle de réussite
}

/** Game over (étape 8) : sauvegarde du record + écran game over. */
function triggerGameOver() {
  if (gameState === 'gameover') return;
  gameState = 'gameover';
  const isRecord = score.saveBest();
  banner.classList.remove('show');
  bannerTimer = 0;
  ui.setGameOver({ score: score.score, best: score.best, isRecord, wave: currentWave });
  ui.showScreen('gameover');
}

/** Rejouer : remise à zéro complète (ennemis, darts, score, vagues). */
function restartGame() {
  // Retire tous les ennemis actifs (ils retournent au pool)
  for (const e of enemies.active) {
    e.state = 'dead';
    e.group.visible = false;
  }
  enemies.clearDarts();
  score.reset();
  if (player) {
    player.hp = player.maxHp;
    player.model.position.set(0, 0, 0);
  }
  banner.classList.remove('show');
  bannerTimer = 0;
  input.consumePause(); // purge une pause mise en file pendant le game over
  ui.showScreen(null);
  ui.setHudVisible(true);
  gameState = 'playing';
  startWave(1);
}

/** Démarre la partie depuis le menu titre (étape 8). */
function startGame() {
  input.consumePause(); // purge une pause mise en file pendant le menu
  ui.showScreen(null);
  ui.setHudVisible(true);
  gameState = 'playing';
  startWave(1);
}

/** Bascule pause/reprise (Échap/P/Start ou bouton ⏸ du HUD). */
let prePauseState = 'playing'; // état repris après dépause (playing ou interwave)
function togglePause() {
  if (gameState === 'playing' || gameState === 'interwave') {
    prePauseState = gameState;
    gameState = 'paused';
    ui.showScreen('pause');
  } else if (gameState === 'paused') {
    gameState = prePauseState;
    ui.showScreen(null);
  }
}

// Touche R = rejouer (game over) ; Entrée = jouer (menu titre)
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyR' && gameState === 'gameover') restartGame();
  if (e.code === 'Enter' && gameState === 'menu') startGame();
});

// Exposé pour le debug (tests Firefox MCP)
window.__game = { scene, camera, renderer, input, audio, effects, enemies, score, ui,
  get state() { return gameState; },
  get wave() { return currentWave; },
  get waveDef() { return waveDef; },
  get pendingSpawns() { return spawnQueue.length; },
  restart: restartGame };

// ------------------------------------------------------------
// 9. Joueur : chargement asynchrone du GLB Hibou Norris
// ------------------------------------------------------------
let player = null;
let followCam = null;

createPlayer(scene).then((p) => {
  cachePlayerBase(p);
  p.hp = 100; // PV (le HUD complet arrive à l'étape 8)
  p.maxHp = 100;
  p.radius = 0.4; // rayon du corps (séparation ennemis + hitbox)
  player = p;
  window.__game.player = player;
  followCam = createFollowCamera(camera, p.model);
  combat = createPlayerCombat(p, input, effects, followCam);
  window.__game.combat = combat; // debug (tests Firefox MCP)

  // Les ennemis deviennent les cibles du coup du joueur (étape 5)
  combat.setTargets(enemies.active);

  // --- Étape 8 : menu titre affiché, la partie démarre au clic JOUER ---
  ui.setMenuBest(score.best);
  ui.showScreen('menu');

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
    // Pause (Échap/P/Start ou bouton ⏸) : bascule pendant le jeu ou la pause
    if ((gameState === 'playing' || gameState === 'interwave' || gameState === 'paused')
        && input.consumePause()) {
      togglePause();
    }

    // Le jeu tourne pendant la vague ET pendant l'inter-vague
    // (sinon le compte à rebours interTimer ne serait jamais décrémenté
    //  → blocage définitif après la fin d'une vague)
    if (gameState === 'playing' || gameState === 'interwave') {
      // Déplacement, rotation, esquive (étape 4)
      updatePlayer(player, input, camera, dt, ARENA_RADIUS, { attacking: combat?.attacking });
      // Coup du joueur : hitbox, dégâts, feedback (étape 5)
      if (combat) combat.update(dt);
      // Ennemis : IA poursuite/attaque/recul, séparation, mort (étape 6)
      enemies.update(dt, player, ARENA_RADIUS);

      // --- Vagues (étape 7) ---
      score.update(dt);
      if (bannerTimer > 0) {
        bannerTimer -= dt;
        if (bannerTimer <= 0) banner.classList.remove('show');
      }
      if (gameState === 'playing') {
        updateSpawns(dt);
        if (isWaveClear()) onWaveComplete();
      } else if (gameState === 'interwave') {
        // Compte à rebours avant la vague suivante.
        // ⚠️ Garde explicite 'interwave' : si le joueur vient de mourir
        // (triggerGameOver → 'gameover' dans enemies.update), on ne doit
        // PAS retomber ici et remettre l'état à 'playing' (sinon le game
        // over est annulé et les vagues s'enchaînent à l'infini).
        interTimer -= dt;
        if (interTimer <= 0) {
          gameState = 'playing';
          startWave(currentWave + 1);
        }
      }
    }

    // --- HUD (étape 8) : PV, vague, ennemis restants, score/record/combo ---
    ui.setHP(player.hp, player.maxHp);
    ui.setWave(currentWave || 1);
    ui.setEnemies(enemies.aliveCount + spawnQueue.length);
    ui.setScore(score.score, score.best, score.combo);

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