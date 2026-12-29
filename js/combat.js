// ============================================================
// Hibou VS Zoulou — combat.js
// Étape 5 : coup du joueur — animation procédurale, hitbox
// en avant du hibou, dégâts, recul, flash rouge, particules
// d'impact et shake caméra.
// Amélioration (post-étape 8) : le coup est devenu une ÉNORME
// GIFLE — les vrais bras du rig Mixamo balayent un grand cross
// (armé → clash → retour) par-dessus la torsion du buste.
//
// Principe : les ennemis (étape 6) seront des cibles "duck-typées"
//   { model, position, health, takeHit(damage, dir), isDead, ... }
// Le combat ne dépend donc pas de la classe Enemy.
// ============================================================
import * as THREE from 'three';
import { boneAimQuat } from './player.js';

// --- Réglages du coup : la gifle (étape 5, améliorée post-étape 8) ---
export const ATTACK = {
  DAMAGE: 25, // PV infligés par un coup (ennemi de base ~50 PV → 3 coups, étape 6/7)
  RANGE: 2.0, // m — distance max du point d'impact au centre de l'ennemi
  HALF_ANGLE: Math.PI / 3, // ±60° devant le hibou = cône de frappe
  WINDUP: 0.18, // s — armé : le bras se retire EN ARRIÈRE (anticipation lisible)
  ACTIVE: 0.12, // s — fenêtre où la hitbox est active (le balayage claque)
  RECOVER: 0.30, // s — retour à la position de repos (bras qui retombent)
  COOLDOWN: 0.65, // s entre deux gifles (>= durée totale)
  KNOCKBACK: 3.5, // m/s — recul appliqué à l'ennemi touché
  LUNGE: 2.6, // m/s — pas en avant du hibou pendant la gifle
  HITSTOP: 0.08, // s — micro-suspension à l'impact (feel « la gifle claque »)
};

const TOTAL = ATTACK.WINDUP + ATTACK.ACTIVE + ATTACK.RECOVER;

// ------------------------------------------------------------
// Particules d'impact (pool fixe, un seul Points = 1 draw call)
// ------------------------------------------------------------
const PARTICLE_COUNT = 60;

function makeParticleTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.8)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

export function createCombatEffects(scene) {
  // Pool de particules : positions + vitesses en tableaux JS
  const positions = new Float32Array(PARTICLE_COUNT * 3);
  const colors = new Float32Array(PARTICLE_COUNT * 3);
  const velocities = new Float32Array(PARTICLE_COUNT * 3);
  const life = new Float32Array(PARTICLE_COUNT); // 0 = morte
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.24,
    map: makeParticleTexture(),
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);

  // Toutes les particules commencent mortes, hors champ
  for (let i = 0; i < PARTICLE_COUNT; i++) positions[i * 3 + 1] = -100;

  let cursor = 0;
  const tmpColor = new THREE.Color();

  /**
   * Émet une gerbe de particules en `origin`.
   * @param {THREE.Vector3} origin point d'impact
   * @param {number} count nombre de particules
   * @param {number} colorHex couleur principale (rouge sang / orange impact)
   * @param {number} speed vitesse initiale (m/s)
   */
  function burst(origin, count = 14, colorHex = 0xd9342b, speed = 3.5) {
    tmpColor.setHex(colorHex);
    for (let n = 0; n < count; n++) {
      const i = cursor;
      cursor = (cursor + 1) % PARTICLE_COUNT;
      const i3 = i * 3;
      positions[i3] = origin.x;
      positions[i3 + 1] = origin.y;
      positions[i3 + 2] = origin.z;
      // Direction hémisphérique aléatoire, orientée vers le haut
      const a = Math.random() * Math.PI * 2;
      const up = 0.5 + Math.random() * 1.5;
      const r = speed * (0.4 + Math.random() * 0.6);
      velocities[i3] = Math.cos(a) * r;
      velocities[i3 + 1] = up * r * 0.8;
      velocities[i3 + 2] = Math.sin(a) * r;
      // Variété de teinte (sang + étincelles claires)
      const tint = Math.random();
      colors[i3] = tmpColor.r * (0.7 + tint * 0.6);
      colors[i3 + 1] = tmpColor.g * (0.7 + tint * 0.6);
      colors[i3 + 2] = tmpColor.b * (0.7 + tint * 0.6);
      life[i] = 0.35 + Math.random() * 0.25;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  }

  /** Met à jour la physique des particules (gravité + disparition). */
  function update(dt) {
    let any = false;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      if (life[i] <= 0) continue;
      any = true;
      life[i] -= dt;
      const i3 = i * 3;
      velocities[i3 + 1] -= 9.8 * dt; // gravité
      positions[i3] += velocities[i3] * dt;
      positions[i3 + 1] += velocities[i3 + 1] * dt;
      positions[i3 + 2] += velocities[i3 + 2] * dt;
      // Rebond au sol : amortit puis repose
      if (positions[i3 + 1] < 0.02) {
        positions[i3 + 1] = 0.02;
        velocities[i3 + 1] *= -0.3;
        velocities[i3] *= 0.6;
        velocities[i3 + 2] *= 0.6;
      }
      if (life[i] <= 0) positions[i3 + 1] = -100; // masque
    }
    if (any) geo.attributes.position.needsUpdate = true;
  }

  return { burst, update };
}

// ------------------------------------------------------------
// Animation de la gifle
// 1) Buste : torsion ample (oscillation du modèle, comme avant)
// 2) Bras : les vrais os Mixamo balayent un grand cross-body —
//    armé (bras retiré derrière la tête) → clash (balayage avant
//    vers la gauche, paume ouverte) → retour. Les cibles de pose
//    sont calculées une fois au déclenchement (modèle au repos),
//    puis interpolées (slerp) à chaque frame.
// ------------------------------------------------------------

/**
 * Directions (espace modèle : avant = +Z, droite du hibou = -X,
 * gauche = +X). Converties en monde au déclenchement du coup.
 */
const SLAP_DIRS = {
  // Bras droit (côté -X modèle) : le bras de la gifle
  mixamorigRightArm: {
    windup: new THREE.Vector3(-0.70, -0.20, -0.65), // retiré derrière, à droite
    strike: new THREE.Vector3(0.50, -0.40, 0.75),  // balayage avant vers la gauche
  },
  mixamorigRightForeArm: {
    windup: new THREE.Vector3(-0.30, 0.60, -0.75), // avant-bras plié, main prête derrière la tête
    strike: new THREE.Vector3(0.70, -0.30, 0.65),  // tendu, paume ouverte qui traverse
  },
  // Bras gauche : contrepoids (léger débattement)
  mixamorigLeftArm: {
    windup: new THREE.Vector3(0.25, -0.90, 0.30),
    strike: new THREE.Vector3(0.30, -0.90, -0.35),
  },
  mixamorigLeftForeArm: {
    windup: new THREE.Vector3(0.15, -0.95, 0.25),
    strike: new THREE.Vector3(0.20, -0.95, -0.30),
  },
};

/** Courbe d'armé → frappe → retour (0..1 sur la durée totale). */
function swingCurve(t) {
  if (t < ATTACK.WINDUP) {
    // Armé : recule lentement (ease-in)
    const k = t / ATTACK.WINDUP;
    return -0.25 * k * k;
  }
  if (t < ATTACK.WINDUP + ATTACK.ACTIVE) {
    // Frappe : avant fulgurant (ease-out) de -0.25 à 1
    const k = (t - ATTACK.WINDUP) / ATTACK.ACTIVE;
    return -0.25 + 1.25 * (1 - (1 - k) * (1 - k));
  }
  // Retour : redresse progressivement
  const k = (t - ATTACK.WINDUP - ATTACK.ACTIVE) / ATTACK.RECOVER;
  return 1 - k;
}

/**
 * Applique la pose du buste de la gifle au modèle : torsion ample
 * (épaule droite en arrière à l'armé, rotation violente en avant au
 * clash — effet fouet), lean avant et léger tilt. Appelé chaque
 * frame pendant l'attaque. La torsion se fait autour de la facing
 * courante (updatePlayer ne touche pas rotation.y pendant une
 * attaque, pas de conflit).
 */
function applySwingPose(model, t, baseY, baseScale, facing) {
  const s = swingCurve(t); // -0.25 (armé) → 1 (clash) → 0 (repos)
  model.position.y = baseY + Math.max(0, s) * 0.08; // léger soulèvement
  model.scale.y = baseScale; // pas de respiration pendant le coup
  model.rotation.x = -0.28 * Math.max(0, s); // lean avant prononcé
  // Torsion amplifiée : on s'enroule en arrière (-), on claque en avant (+)
  model.rotation.y = facing + s * 0.75;
  model.rotation.z = 0.10 * s; // léger tilt dans le sens du balayage
}

// ------------------------------------------------------------
// Système d'attaque du joueur
// ------------------------------------------------------------

/**
 * Crée le système d'attaque lié au joueur.
 * @param {object} player objet joueur (player.js)
 * @param {object} input couche input (consumeAttack)
 * @param {object} effects résultat de createCombatEffects
 * @param {object} cameraShake caméra (doit exposer shake(intensity))
 */
export function createPlayerCombat(player, input, effects, cameraShake) {
  let state = 'idle'; // 'idle' | 'attack'
  let timer = 0;
  let cooldown = 0;
  let hitStop = 0;
  let hasHit = false; // un seul coup par attaque
  let swingPlayed = false; // son de swing émis une fois par attaque
  let targets = []; // cibles à vérifier (ennemis, étape 6)
  let slapPose = null; // cibles de pose des bras (calculées au déclenchement)

  /**
   * Calcule les quaternions cibles de la gifle (repos → armé → clash)
   * pour chaque os animé. À appeler au déclenchement du coup, modèle
   * au repos : les directions modèle sont converties en monde via le
   * quaternion courant du modèle, puis figées en espace modèle (les
   * bras suivent la torsion du buste pendant le coup).
   */
  function buildSlapPose() {
    const model = player.model;
    model.updateWorldMatrix(true, true);
    const modelQ = model.getWorldQuaternion(new THREE.Quaternion());
    const toWorld = (v) => v.clone().applyQuaternion(modelQ);
    const pose = {};
    for (const [name, dirs] of Object.entries(SLAP_DIRS)) {
      const bone = player.bones?.[name];
      if (!bone) continue;
      pose[name] = {
        bone,
        rest: bone.userData.restQ,
        windup: boneAimQuat(bone, toWorld(dirs.windup)),
        strike: boneAimQuat(bone, toWorld(dirs.strike)),
      };
    }
    return pose;
  }

  /** Interpole les os : repos → armé (ease-in) → clash (ease-out) → repos. */
  function applySlapPose(t) {
    if (!slapPose) return;
    for (const p of Object.values(slapPose)) {
      if (t < ATTACK.WINDUP) {
        // Armé : le bras s'enroule vers l'arrière (accélération progressive)
        const k = t / ATTACK.WINDUP;
        p.bone.quaternion.copy(p.rest).slerp(p.windup, k * k);
      } else if (t < ATTACK.WINDUP + ATTACK.ACTIVE) {
        // Clash : balayage fulgurant vers l'avant (freinage en fin de course)
        const k = (t - ATTACK.WINDUP) / ATTACK.ACTIVE;
        const e = 1 - Math.pow(1 - k, 3);
        p.bone.quaternion.copy(p.windup).slerp(p.strike, e);
      } else {
        // Retour : les bras retombent en douceur (ease-in-out)
        const k = (t - ATTACK.WINDUP - ATTACK.ACTIVE) / ATTACK.RECOVER;
        const e = k * k * (3 - 2 * k);
        p.bone.quaternion.copy(p.strike).slerp(p.rest, e);
      }
    }
  }

  /** Remet les os animés dans leur pose de repos (fin de coup). */
  function resetSlapPose() {
    if (!slapPose) return;
    for (const p of Object.values(slapPose)) p.bone.quaternion.copy(p.rest);
    slapPose = null;
  }

  /** Enregistre les cibles (ennemis) à frapper. */
  function setTargets(list) {
    targets = list;
  }

  /** Direction avant du hibou (plan XZ, à partir de facing). */
  function forward(out) {
    return out.set(Math.sin(player.facing), 0, Math.cos(player.facing));
  }

  /** Vérifie la hitbox en cône et applique dégâts + recul + feedback. */
  function resolveHit() {
    hasHit = true;
    const fwd = forward(new THREE.Vector3());
    const origin = player.model.position;
    let hitAny = false;

    for (const enemy of targets) {
      if (!enemy || enemy.isDead) continue;
      const to = new THREE.Vector3().subVectors(enemy.position, origin);
      to.y = 0;
      const dist = to.length();
      if (dist > ATTACK.RANGE + (enemy.radius || 0.5)) continue;
      to.normalize();
      // Angle entre la direction du hibou et la cible
      const dot = fwd.dot(to);
      if (dot < Math.cos(ATTACK.HALF_ANGLE)) continue;

      // --- Touché ! Dégâts + recul ---
      enemy.takeHit(ATTACK.DAMAGE, to, ATTACK.KNOCKBACK);
      hitAny = true;

      // Feedback visuel : gerbe de particules au point d'impact
      const impact = new THREE.Vector3()
        .copy(origin)
        .addScaledVector(to, Math.min(dist, ATTACK.RANGE));
      impact.y = 1.4; // hauteur "visage" — la gifle arrive de haut
      effects.burst(impact, 22, 0xd9342b, 4.5);
    }

    if (hitAny) {
      // Shake caméra franc + micro hitstop (la gifle "claque")
      cameraShake.shake(0.35, 0.18);
      hitStop = ATTACK.HITSTOP;
      // Son d'impact (no-op si l'audio n'est pas encore débloqué) :
      // hit + couche slam aiguë = claquement de la paume
      if (window.__game?.audio) {
        window.__game.audio.play('hit');
        window.__game.audio.play('slam', 0.4, 1.25);
      }
    }
  }

  /**
   * Met à jour le système d'attaque (appelé depuis la boucle).
   * @param {number} dt delta time (s)
   */
  function update(dt) {
    if (hitStop > 0) {
      // Hitstop : on gèle le temps un tout petit instant (feel d'impact)
      hitStop -= dt;
      return;
    }
    if (cooldown > 0) cooldown -= dt;

    if (state === 'idle') {
      if (input.consumeAttack() && cooldown <= 0 && !player.isDodging) {
        state = 'attack';
        timer = 0;
        hasHit = false;
        swingPlayed = false;
        slapPose = buildSlapPose(); // cibles de pose figées (modèle au repos)
      }
      return;
    }

    // --- State 'attack' ---
    timer += dt;

    // Petit pas en avant pendant l'armé + la frappe
    if (timer < ATTACK.WINDUP + ATTACK.ACTIVE) {
      const fwd = forward(new THREE.Vector3());
      player.model.position.x += fwd.x * ATTACK.LUNGE * dt;
      player.model.position.z += fwd.z * ATTACK.LUNGE * dt;
    }

    // Pose du coup : buste (torsion) + bras (balayage de la gifle)
    applySwingPose(
      player.model, timer,
      player.model.userData.baseY, player.model.userData.baseScale,
      player.facing
    );
    applySlapPose(timer);

    // Fenêtre active : hitbox une seule fois
    if (timer >= ATTACK.WINDUP && timer < ATTACK.WINDUP + ATTACK.ACTIVE) {
      if (!hasHit) resolveHit();
      // Son du coup au tout début de la fenêtre active (une seule fois)
      if (!swingPlayed && window.__game?.audio) {
        window.__game.audio.play('swing');
        swingPlayed = true;
      }
    }

    if (timer >= TOTAL) {
      state = 'idle';
      cooldown = ATTACK.COOLDOWN;
      // Remet la pose neutre (l'idle/run reprendra au prochain frame)
      player.model.rotation.x = 0;
      player.model.rotation.z = 0;
      resetSlapPose(); // bras exactement au repos (plus de résidu de slerp)
    }
  }

  return { update, setTargets, get attacking() { return state === 'attack'; },
    // Debug (tests Firefox MCP) : état interne
    get _state() { return state; }, get _cooldown() { return cooldown; },
    get _timer() { return timer; } };
}