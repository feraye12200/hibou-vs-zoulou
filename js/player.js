// ============================================================
// Hibou VS Zoulou — player.js
// Étape 4 : déplacement caméra-relatif, run/idle procédural,
// rotation fluide, limites d'arène, sprint et esquive.
// (Étape 2 ✅ : chargement GLB, échelle, pose, orientation.)
// ============================================================
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const PLAYER_HEIGHT = 1.7; // hauteur cible en mètres

// --- Constantes de mouvement (étape 4) ---
const WALK_SPEED = 4.0; // m/s
const SPRINT_SPEED = 6.5; // m/s (Shift maintenu)
const ROTATION_SPEED = 12; // rad/s — rotation fluide vers la direction
const DODGE_SPEED = 12.0; // m/s pendant l'esquive
const DODGE_DURATION = 0.25; // s
const DODGE_COOLDOWN = 0.6; // s entre deux esquives

/**
 * Charge le GLB du hibou, le met à l'échelle, le pose au sol
 * et l'ajoute à la scène. Retourne un objet joueur minimal.
 */
export async function createPlayer(scene) {
  const gltf = await new GLTFLoader().loadAsync('assets/hibou-norris.glb');
  const model = gltf.scene;
  model.name = 'hibou-norris';

  // 1. Échelle : le modèle fait ~1 unité → on vise PLAYER_HEIGHT m
  const box = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  box.getSize(size);
  const scale = PLAYER_HEIGHT / Math.max(size.y, 0.001);
  model.scale.setScalar(scale);

  // 2. Poser au sol : recenter pour que les pieds soient à y = 0
  const boxAfter = new THREE.Box3().setFromObject(model);
  model.position.y -= boxAfter.min.y;

  // 3. Orientation : le rig Mixamo regarde vers +Z (vérifié au test
  //    Firefox MCP). La caméra suit derrière (+Z) → on tourne Hibou
  //    de 180° pour qu'il regarde dans l'axe de jeu (-Z).
  model.rotation.y = Math.PI;

  // 4. Poser les bras : le GLB est en T-pose, on les descend
  //    en pivotant les joints Mixamo (pas d'animation dispo).
  poseArmsDown(model);

  // 5. Mémoriser la pose de repos de chaque os (quaternion local) :
  //    les animations procédurales (gifle, combat.js) interpolent
  //    depuis/vers ces repos.
  const bones = {};
  model.traverse((o) => {
    if (o.isBone && o.name) {
      o.userData.restQ = o.quaternion.clone();
      bones[o.name] = o;
    }
  });

  scene.add(model);

  // Mixer prêt pour de futures animations Mixamo fusionnées
  const mixer = new THREE.AnimationMixer(model);

  return {
    model,
    mixer,
    bones, // os Mixamo nommés + pose de repos dans userData.restQ
    clips: gltf.animations, // vide actuellement (voir NOTES.md)
    position: model.position,
    // État de mouvement (étape 4)
    velocity: new THREE.Vector3(),
    facing: Math.PI, // angle Y courant (commence à -Z)
    isDodging: false,
    dodgeTimer: 0,
    dodgeCooldown: 0,
    dodgeDir: new THREE.Vector3(),
    runPhase: 0, // phase pour l'animation run procédurale
  };
}

/**
 * Met à jour le déplacement du joueur : caméra-relatif, rotation
 * fluide, limites d'arène, sprint, esquive.
 *
 * @param {object} player - objet joueur retourné par createPlayer
 * @param {object} input - instance de createInput()
 * @param {THREE.Camera} camera - caméra pour calculer la direction
 * @param {number} dt - delta time (s)
 * @param {number} arenaRadius - rayon de l'arène (clamp position)
 * @param {object} [opts] - { attacking: bool } : pendant un coup, on
 *   garde la facing figée et on saute l'animation run/idle (étape 5)
 */
export function updatePlayer(player, input, camera, dt, arenaRadius, opts = {}) {
  const m = player.model;

  // --- 1. Direction de déplacement relative à la caméra ---
  // input.move.y > 0 = stick vers le haut = avancer (éloigner de la caméra)
  const moveVec = new THREE.Vector3(input.move.x, 0, input.move.y);
  const hasInput = moveVec.lengthSq() > 0.01;

  // Projeter la direction de la caméra sur le plan XZ (ignorant le tilt)
  const camDir = new THREE.Vector3();
  camera.getWorldDirection(camDir);
  camDir.y = 0;
  camDir.normalize();

  // Direction relative : avant caméra = camDir, droite = perpendiculaire
  const right = new THREE.Vector3().crossVectors(camDir, new THREE.Vector3(0, 1, 0)).normalize();
  const moveDir = new THREE.Vector3()
    .addScaledVector(camDir, moveVec.z)
    .addScaledVector(right, moveVec.x)
    .normalize();

  // --- 2. Esquive (dodge) ---
  if (player.dodgeCooldown > 0) player.dodgeCooldown -= dt;

  if (input.consumeDodge() && !player.isDodging && player.dodgeCooldown <= 0) {
    player.isDodging = true;
    player.dodgeTimer = DODGE_DURATION;
    player.dodgeCooldown = DODGE_COOLDOWN;
    // Esquive dans la direction du mouvement, ou vers l'avant si immobile
    player.dodgeDir.copy(hasInput ? moveDir : new THREE.Vector3(0, 0, -1));
  }

  if (player.isDodging) {
    player.dodgeTimer -= dt;
    if (player.dodgeTimer <= 0) player.isDodging = false;
    // Appliquer la vitesse d'esquive
    player.velocity.copy(player.dodgeDir).multiplyScalar(DODGE_SPEED);
  } else if (hasInput) {
    // --- 3. Déplacement normal (marche ou sprint) ---
    const sprinting = input.isSprinting();
    const speed = sprinting ? SPRINT_SPEED : WALK_SPEED;
    player.velocity.copy(moveDir).multiplyScalar(speed);
  } else {
    // Pas d'input → ralentir progressivement
    player.velocity.multiplyScalar(Math.max(0, 1 - 10 * dt));
  }

  // --- 4. Appliquer la vélocité + clamp arène ---
  m.position.x += player.velocity.x * dt;
  m.position.z += player.velocity.z * dt;

  const dist = Math.hypot(m.position.x, m.position.z);
  if (dist > arenaRadius) {
    const scale = arenaRadius / dist;
    m.position.x *= scale;
    m.position.z *= scale;
  }

  // --- 5. Rotation fluide vers la direction du mouvement ---
  // (figée pendant une attaque : le coup part dans la direction visée)
  if ((hasInput || player.isDodging) && !opts.attacking) {
    const targetFacing = Math.atan2(player.velocity.x, player.velocity.z);
    // Interpolation angulaire (plus courte route)
    let delta = targetFacing - player.facing;
    while (delta > Math.PI) delta -= 2 * Math.PI;
    while (delta < -Math.PI) delta += 2 * Math.PI;
    player.facing += delta * Math.min(1, ROTATION_SPEED * dt);
    m.rotation.y = player.facing;
  }

  // --- 6. Animation procédurale : run ou idle ---
  // (sautée pendant un coup : combat.js applique la pose du swing)
  if (opts.attacking) return;
  const speed2D = Math.hypot(player.velocity.x, player.velocity.z);
  if (speed2D > 0.5) {
    animateRun(player, dt);
  } else {
    animateIdle(player, performance.now() / 1000);
  }
}

/**
 * Idle procédural : léger bob vertical + respiration + balancement.
 */
export function animateIdle(player, elapsed) {
  const m = player.model;
  // Bob vertical subtil (~2 cm)
  m.position.y = m.userData.baseY + Math.sin(elapsed * 2.2) * 0.02;
  // Respiration : léger étirement vertical
  const breathe = 1 + Math.sin(elapsed * 2.2) * 0.008;
  m.scale.y = m.userData.baseScale * breathe;
  // Micro-balancement du buste
  m.rotation.z = Math.sin(elapsed * 1.1) * 0.015;
}

/**
 * Run procédural : balancement des bras/jambes simulé par une
 * oscillation du modèle (bob + lean + rotation latérale).
 * Suffisant en attendant des animations Mixamo.
 */
function animateRun(player, dt) {
  const m = player.model;
  player.runPhase += dt * 8; // fréquence de foulée

  // Bob vertical plus prononcé qu'en idle
  const bob = Math.abs(Math.sin(player.runPhase)) * 0.08;
  m.position.y = m.userData.baseY + bob;

  // Lean avant selon la vitesse
  const lean = 0.15; // radians (~8°)
  m.rotation.x = -lean;

  // Oscillation latérale (balancement des épaules)
  const sway = Math.sin(player.runPhase) * 0.05;
  m.rotation.z = sway;
}

/**
 * Calcule (sans l'appliquer) le quaternion local que doit prendre
 * `joint` pour que sa direction (vers son premier enfant os) pointe
 * vers `worldDir`, exprimé dans l'espace monde. Méthode robuste :
 * les axes locaux des joints Mixamo ne sont pas alignés avec le
 * monde (rotation bakee dans les hanches), donc on raisonne en
 * quaternions monde. Fonction pure : le joint n'est pas modifié.
 */
export function boneAimQuat(joint, worldDir) {
  joint.updateWorldMatrix(true, true);
  const child = joint.children.find((c) => c.isBone);
  if (!child) return joint.quaternion.clone();

  const from = joint.getWorldPosition(new THREE.Vector3());
  const to = child.getWorldPosition(new THREE.Vector3());
  const dir = to.sub(from).normalize();
  const target = worldDir.clone().normalize();

  // Rotation minimale dir → target, appliquée en espace monde
  const delta = new THREE.Quaternion().setFromUnitVectors(dir, target);
  const worldQ = joint.getWorldQuaternion(new THREE.Quaternion());
  const newWorldQ = delta.multiply(worldQ);

  const parentQ = joint.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
  return parentQ.multiply(newWorldQ);
}

/** Oriente un os (et sa sous-arborescence) dans l'espace monde. */
function aimBoneWorld(joint, targetDir) {
  joint.quaternion.copy(boneAimQuat(joint, targetDir));
  joint.updateWorldMatrix(true, true);
}

/**
 * Descend les bras du T-pose (le GLB n'a aucune animation).
 * Bras vers le bas légèrement écartés, coudes pliés vers l'avant.
 * Hibou fait face à -Z en monde (rotation.y = PI posée avant).
 */
function poseArmsDown(model) {
  const joints = {};
  model.traverse((o) => {
    if (o.name) joints[o.name] = o;
  });

  // Bras gauche côté monde -X, droit côté +X (après rotation 180°)
  const leftArm = joints['mixamorigLeftArm'];
  const rightArm = joints['mixamorigRightArm'];
  const leftFore = joints['mixamorigLeftForeArm'];
  const rightFore = joints['mixamorigRightForeArm'];

  if (leftArm) aimBoneWorld(leftArm, new THREE.Vector3(-0.28, -1, 0.05));
  if (rightArm) aimBoneWorld(rightArm, new THREE.Vector3(0.28, -1, 0.05));
  // Léger pliage des coudes vers l'avant (-Z = direction de regard)
  if (leftFore) aimBoneWorld(leftFore, new THREE.Vector3(-0.1, -1, -0.35));
  if (rightFore) aimBoneWorld(rightFore, new THREE.Vector3(0.1, -1, -0.35));
}

/** Mémorise la position/échelle de base pour l'animation procédurale. */
export function cachePlayerBase(player) {
  player.model.userData.baseY = player.model.position.y;
  player.model.userData.baseScale = player.model.scale.y;
}