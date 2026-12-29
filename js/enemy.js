// ============================================================
// Hibou VS Zoulou — enemy.js
// Étape 6 : ennemis "Zoulou" — classe Enemy + manager avec
// pooling. IA simple : POURSUIT → ATTAQUE (armé/frappe/recul)
// → RECULE brièvement. Séparation légère entre ennemis (anti-
// empilement). Mort : chute + scale down, puis retour au pool.
//
// Modèle : primitives Three.js + animation procédurale (décision
// étape 0, voir assets/NOTES.md — pas d'asset externe requis).
//
// Contrat duck-typé respecté pour combat.js (étape 5) :
//   { position, radius, health, isDead, takeHit(dmg, dir, kb) }
// ============================================================
import * as THREE from 'three';

// --- Stats de base d'un ennemi (étape 7 : table de vagues) ---
export const ENEMY_BASE = {
  health: 50, // PV (coup du joueur = 25 → 3 coups)
  speed: 2.6, // m/s en poursuite (joueur marche à 4, sprinte à 6,5)
  damage: 10, // dégâts par coup porté au joueur
  attackRange: 1.8, // m — distance de déclenchement de l'attaque
  attackCooldown: 1.4, // s entre deux attaques
  radius: 0.45, // rayon du corps (séparation + hitbox joueur)
  // Séquence d'attaque (s)
  windup: 0.4, // armé : bras levés, engagement visible
  active: 0.12, // frappe : petit bond en avant, hitbox unique
  recover: 0.3, // retour : bras redescendent
  lungeSpeed: 5.0, // m/s pendant la frappe
  retreatTime: 0.5, // s de recul après la frappe
  retreatSpeed: 3.2, // m/s pendant le recul
};

// --- Réglages divers ---
const KNOCKBACK_DECAY = 8; // amortissement du recul (exponentiel)
const ROTATION_SPEED = 8; // rad/s — rotation fluide vers la cible
const DEATH_DURATION = 0.7; // s — animation de mort
const FLASH_DURATION = 0.15; // s — flash rouge à l'impact

// ------------------------------------------------------------
// Darts (étape 7) : projectiles simples des "Lanceurs".
// Pool fixe de meshes, logique dans le manager (1 seul update).
// ------------------------------------------------------------
const DART_POOL_SIZE = 24;
const DART_SPEED = 9; // m/s
const DART_LIFETIME = 2.0; // s

function createDartPool(scene) {
  const geo = new THREE.CylinderGeometry(0.03, 0.01, 0.5, 4);
  geo.rotateX(Math.PI / 2); // pointe vers +Z (orientation = facing)
  const mat = new THREE.MeshLambertMaterial({ color: 0x3a3a3a });
  const pool = [];
  for (let i = 0; i < DART_POOL_SIZE; i++) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    scene.add(mesh);
    pool.push({ mesh, active: false, dir: new THREE.Vector3(), life: 0, damage: 0 });
  }
  return pool;
}

// ------------------------------------------------------------
// Construction du modèle : humanoïde low-poly en primitives
// (torse, tête, bandeau, bras/jambes sur pivots d'épaule/hanche)
// ------------------------------------------------------------
function buildEnemyModel() {
  // Group externe = facing (rotation.y). Group interne = penchages
  // (chute mortaise, lean) pour éviter les conflits d'ordre d'Euler.
  const group = new THREE.Group();
  const inner = new THREE.Group();
  group.add(inner);

  const skin = () => new THREE.MeshLambertMaterial({ color: 0x7a4a26 });
  const cloth = () => new THREE.MeshLambertMaterial({ color: 0xc23b2e });

  // Torse (pagne ocre)
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.7, 0.3), cloth());
  torso.position.y = 1.05;
  inner.add(torso);

  // Tête + bandeau
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), skin());
  head.position.y = 1.62;
  inner.add(head);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.08, 10), cloth());
  band.position.y = 1.7;
  inner.add(band);

  // Bras : pivots d'épaule (y=1.35), bras pend vers le bas
  const arms = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.36, 1.35, 0);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.6, 0.16), skin());
    arm.position.y = -0.3;
    pivot.add(arm);
    inner.add(pivot);
    arms.push(pivot);
  }

  // Jambes : pivots de hanche (y=0.7)
  const legs = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.16, 0.7, 0);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.7, 0.18), skin());
    leg.position.y = -0.35;
    pivot.add(leg);
    inner.add(pivot);
    legs.push(pivot);
  }

  // Lance dans la main droite (décor : cylindre + pointe)
  const spear = new THREE.Group();
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.03, 1.6, 5),
    new THREE.MeshLambertMaterial({ color: 0x5a3a1e })
  );
  const tip = new THREE.Mesh(
    new THREE.ConeGeometry(0.06, 0.2, 5),
    new THREE.MeshLambertMaterial({ color: 0xb8b8b8 })
  );
  tip.position.y = 0.9;
  spear.add(shaft, tip);
  spear.position.set(0, -0.55, 0.1); // tient dans la main droite (pivot[1])
  arms[1].add(spear);

  // Dard de jet (variante "Lanceur", étape 7) : arc dans la main gauche.
  // Masqué par défaut, activé par spawn() selon le type.
  const dartBow = new THREE.Group();
  const bow = new THREE.Mesh(
    new THREE.TorusGeometry(0.28, 0.03, 5, 10, Math.PI),
    new THREE.MeshLambertMaterial({ color: 0x4a2f16 })
  );
  bow.rotation.z = Math.PI; // arc orienté vers l'avant
  dartBow.add(bow);
  dartBow.position.set(0, -0.55, 0.15);
  dartBow.visible = false;
  arms[0].add(dartBow);

  // Tous les matériaux sont uniques par ennemi → flash d'impact OK
  const materials = [];
  inner.traverse((o) => {
    if (o.isMesh) materials.push(o.material);
  });

  return { group, inner, arms, legs, materials, dartBow };
}

// ------------------------------------------------------------
// Classe Enemy
// ------------------------------------------------------------
class Enemy {
  constructor() {
    const rig = buildEnemyModel();
    this.group = rig.group;
    this.inner = rig.inner;
    this.arms = rig.arms;
    this.legs = rig.legs;
    this.materials = rig.materials;
    this.dartBow = rig.dartBow;

    // Contrat duck-typé (combat.js)
    this.position = this.group.position;
    this.radius = ENEMY_BASE.radius;
    this.health = ENEMY_BASE.health;
    this.isDead = false;

    // État interne
    this.state = 'idle'; // chase | windup | active | recover | retreat | dying | dead
    this.stats = { ...ENEMY_BASE };
    this.facing = 0;
    this.walkPhase = 0;
    this.attackTimer = 0;
    this.attackCooldown = 0;
    this.hasStruck = false; // hitbox unique par attaque
    this.knock = new THREE.Vector3(); // vélocité de recul
    this.flashTime = 0;
    this.dieTimer = 0;
    this.moveAmount = 0; // 0..1 — amplitude de l'anim de marche
  }

  /**
   * (Ré)initialise l'ennemi pour le spawn (pooling).
   * @param {number} x
   * @param {number} z
   * @param {object} statsOverride stats spécifiques au type (étape 7)
   * @param {function} onKill
   * @param {object} [opts] { ranged: bool, boss: bool }
   */
  spawn(x, z, statsOverride, onKill, opts = {}) {
    this.stats = { ...ENEMY_BASE, ...(statsOverride || {}) };
    this.radius = this.stats.radius;
    this.health = this.stats.health;
    this.isDead = false;
    this.state = 'chase';
    this.onKill = onKill;
    this.ranged = !!opts.ranged; // Lanceur : tire des darts au lieu de foncer
    this.isBoss = !!opts.boss; // Boss : scale visuelle + son d'entrée
    // Variante visuelle : le lanceur garde son arc, les autres leur lance
    this.dartBow.visible = this.ranged;
    // Boss : modèle plus gros (scale > 1)
    this.group.scale.setScalar(this.isBoss ? 1.6 : 1);
    this.group.position.set(x, 0, z);
    this.group.rotation.set(0, 0, 0);
    if (!this.isBoss) this.group.scale.setScalar(1); // le boss garde son scale
    this.facing = 0; // sera réorienté vers le joueur au 1er update
    this.inner.rotation.set(0, 0, 0);
    this.group.visible = true;
    this.knock.set(0, 0, 0);
    this.flashTime = 0;
    this.dieTimer = 0;
    this.attackCooldown = 0.5 + Math.random() * 0.5; // pas toutes en phase
    this.hasStruck = false;
    this.moveAmount = 0;
  }

  /**
   * Dégâts reçus (contrat combat.js). `dir` = direction normalisée
   * du joueur vers l'ennemi (plan XZ), `kb` = vitesse de recul.
   */
  takeHit(damage, dir, kb) {
    if (this.isDead) return;
    this.health -= damage;
    this.knock.addScaledVector(dir, kb);
    this.flashTime = FLASH_DURATION;

    if (this.health <= 0) {
      this.isDead = true;
      this.state = 'dying';
      this.dieTimer = DEATH_DURATION;
      // Son de mort (no-op si audio non débloqué)
      window.__game?.audio?.play('slam', 0.6, 1.2);
      if (this.onKill) this.onKill(this); // type/enemy passé pour le score
    } else {
      window.__game?.audio?.play('enemy-hit', 0.8, 0.9 + Math.random() * 0.2);
    }
  }

  /** Rotation fluide vers un angle cible (plus courte route). */
  _turnTo(target, dt) {
    let delta = target - this.facing;
    while (delta > Math.PI) delta -= 2 * Math.PI;
    while (delta < -Math.PI) delta += 2 * Math.PI;
    this.facing += delta * Math.min(1, ROTATION_SPEED * dt);
    this.group.rotation.y = this.facing;
  }

  /**
   * Met à jour l'ennemi (IA + animation).
   * @param {number} dt delta time (s)
   * @param {object} player objet joueur { position, isDodging }
   */
  update(dt, player) {
    const p = this.group.position;

    // --- Flash rouge décroissant ---
    if (this.flashTime > 0) {
      this.flashTime -= dt;
      const k = Math.max(0, this.flashTime / FLASH_DURATION);
      for (const m of this.materials) m.emissive.setRGB(k, 0, 0);
    }

    // --- Mort : chute + scale down, puis le manager recycle ---
    if (this.state === 'dying') {
      this.dieTimer -= dt;
      const k = 1 - Math.max(0, this.dieTimer) / DEATH_DURATION; // 0 → 1
      const ease = 1 - (1 - k) * (1 - k);
      this.inner.rotation.x = -1.5 * ease; // chute sur le dos
      this.group.scale.setScalar(1 - 0.6 * ease);
      // Le recul continue de glisser le corps
      p.x += this.knock.x * dt;
      p.z += this.knock.z * dt;
      this.knock.multiplyScalar(Math.max(0, 1 - KNOCKBACK_DECAY * dt));
      if (this.dieTimer <= 0) {
        this.state = 'dead';
        this.group.visible = false;
      }
      return;
    }
    if (this.state === 'dead') return;

    // --- Vecteur vers le joueur ---
    const toPlayer = new THREE.Vector3().subVectors(player.position, p);
    toPlayer.y = 0;
    const dist = toPlayer.length();
    if (dist > 0.001) toPlayer.normalize();

    let moveDir = null; // direction de déplacement volontaire
    let speed = 0;

    if (this.attackCooldown > 0) this.attackCooldown -= dt;

    // --- Lanceur (variante étape 7) : garde ses distances et tire ---
    if (this.ranged) {
      const r = this._updateRanged(dt, player, toPlayer, dist);
      moveDir = r.moveDir;
      speed = r.speed;
      // Déplacement + recul + anim (partagés avec le corps de base)
      if (moveDir) {
        p.x += moveDir.x * speed * dt;
        p.z += moveDir.z * speed * dt;
        this.moveAmount = Math.min(1, this.moveAmount + dt * 6);
      } else {
        this.moveAmount = Math.max(0, this.moveAmount - dt * 6);
      }
      p.x += this.knock.x * dt;
      p.z += this.knock.z * dt;
      this.knock.multiplyScalar(Math.max(0, 1 - KNOCKBACK_DECAY * dt));
      this._animate(dt);
      return;
    }

    switch (this.state) {
      case 'chase': {
        this._turnTo(Math.atan2(toPlayer.x, toPlayer.z), dt);
        // S'arrête un peu avant pour ne pas traverser le joueur
        if (dist > this.stats.attackRange * 0.85) {
          moveDir = toPlayer;
          speed = this.stats.speed;
        }
        if (dist <= this.stats.attackRange && this.attackCooldown <= 0) {
          this.state = 'windup';
          this.attackTimer = 0;
          this.hasStruck = false;
          // Engagement : facing figé vers le joueur
          this._turnTo(Math.atan2(toPlayer.x, toPlayer.z), 1);
        }
        break;
      }
      case 'windup': {
        // Armé : immobile, bras levés (télégraphe visible)
        this.attackTimer += dt;
        if (this.attackTimer >= this.stats.windup) {
          this.state = 'active';
          this.attackTimer = 0;
        }
        break;
      }
      case 'active': {
        // Frappe : bond en avant, hit testée une seule fois
        this.attackTimer += dt;
        moveDir = toPlayer;
        speed = this.stats.lungeSpeed;
        if (!this.hasStruck) {
          this.hasStruck = true;
          const reach = this.stats.attackRange + (player.radius || 0.4);
          if (dist <= reach + 0.3) {
            // Le joueur esquivé = invulnérable (feel équitable)
            if (!player.isDodging && this.onPlayerHit) {
              this.onPlayerHit(this.stats.damage, toPlayer);
            }
          }
        }
        if (this.attackTimer >= this.stats.active) {
          this.state = 'recover';
          this.attackTimer = 0;
        }
        break;
      }
      case 'recover': {
        this.attackTimer += dt;
        if (this.attackTimer >= this.stats.recover) {
          this.state = 'retreat';
          this.attackTimer = 0;
        }
        break;
      }
      case 'retreat': {
        // Recul bref : se replace pour la prochaine attaque
        this.attackTimer += dt;
        this._turnTo(Math.atan2(toPlayer.x, toPlayer.z), dt);
        moveDir = toPlayer.clone().negate();
        speed = this.stats.retreatSpeed;
        if (this.attackTimer >= this.stats.retreatTime) {
          this.state = 'chase';
          this.attackCooldown = this.stats.attackCooldown;
        }
        break;
      }
    }

    // --- Déplacement : volonté + recul (décroissant) ---
    if (moveDir) {
      p.x += moveDir.x * speed * dt;
      p.z += moveDir.z * speed * dt;
      this.moveAmount = Math.min(1, this.moveAmount + dt * 6);
    } else {
      this.moveAmount = Math.max(0, this.moveAmount - dt * 6);
    }
    p.x += this.knock.x * dt;
    p.z += this.knock.z * dt;
    this.knock.multiplyScalar(Math.max(0, 1 - KNOCKBACK_DECAY * dt));

    this._animate(dt);
  }

  /**
   * IA du Lanceur : reste à ~5 m du joueur, se replace s'il est trop
   * proche, et tire un dart en fin d'armé (via le callback du manager).
   */
  _updateRanged(dt, player, toPlayer, dist) {
    const KEEP_DIST = 5.0; // distance de confort
    const MAX_DIST = this.stats.attackRange; // déclenche le tir
    let moveDir = null;
    let speed = 0;

    if (this.state === 'chase') {
      this._turnTo(Math.atan2(toPlayer.x, toPlayer.z), dt);
      if (dist > MAX_DIST) {
        // Rapproche pour engager
        moveDir = toPlayer;
        speed = this.stats.speed;
      } else if (dist < KEEP_DIST * 0.7) {
        // Trop proche : recule pour garder son espace
        moveDir = toPlayer.clone().negate();
        speed = this.stats.retreatSpeed || 3.0;
      }
      if (dist <= MAX_DIST && this.attackCooldown <= 0) {
        this.state = 'windup';
        this.attackTimer = 0;
        this.hasStruck = false;
        // Engagement : facing figé vers le joueur
        this._turnTo(Math.atan2(toPlayer.x, toPlayer.z), 1);
      }
    } else if (this.state === 'windup') {
      this.attackTimer += dt;
      // Face au joueur pendant l'armé (le dart part droit)
      this._turnTo(Math.atan2(toPlayer.x, toPlayer.z), dt);
      if (this.attackTimer >= this.stats.windup) {
        this.state = 'active';
        this.attackTimer = 0;
      }
    } else if (this.state === 'active') {
      // Le dart est tiré une seule fois, puis retour
      if (!this.hasStruck) {
        this.hasStruck = true;
        if (this.onShoot) this.onShoot(this);
      }
      this.attackTimer += dt;
      if (this.attackTimer >= 0.15) {
        this.state = 'recover';
        this.attackTimer = 0;
      }
    } else if (this.state === 'recover') {
      this.attackTimer += dt;
      if (this.attackTimer >= this.stats.recover) {
        this.state = 'chase';
        this.attackCooldown = this.stats.attackCooldown;
      }
    }
    return { moveDir, speed };
  }

  /** Animation procédurale : marche (jambes/bras) + pose d'attaque. */
  _animate(dt) {
    const moving = this.moveAmount;
    this.walkPhase += dt * (6 + this.stats.speed) * (moving > 0.05 ? 1 : 0);
    const swing = Math.sin(this.walkPhase) * 0.55 * moving;

    // Jambes en opposition, bras en opposition inverse
    this.legs[0].rotation.x = swing;
    this.legs[1].rotation.x = -swing;
    this.arms[0].rotation.x = -swing * 0.8;
    this.arms[1].rotation.x = swing * 0.8;

    // Bob vertical de marche
    this.group.position.y = Math.abs(Math.sin(this.walkPhase)) * 0.05 * moving;

    // Pose d'attaque par état
    if (this.state === 'windup') {
      // Bras droits levés (télégraphe)
      const k = Math.min(1, this.attackTimer / this.stats.windup);
      this.arms[0].rotation.x = -2.2 * k;
      this.arms[1].rotation.x = -2.2 * k;
      this.inner.rotation.x = -0.15 * k; // léger lean arrière
    } else if (this.state === 'active' && this.ranged) {
      // Tir : bras avant tendu vers l'avant
      this.arms[0].rotation.x = -1.4;
      this.arms[1].rotation.x = 0.9;
      this.inner.rotation.x = 0.1;
    } else if (this.state === 'active') {
      // Frappe : bras qui redescendent d'un coup + lean avant
      this.arms[0].rotation.x = 0.9;
      this.arms[1].rotation.x = 0.9;
      this.inner.rotation.x = 0.25;
    } else if (this.state === 'recover') {
      this.inner.rotation.x = 0.25 * (1 - this.attackTimer / this.stats.recover);
    } else {
      this.inner.rotation.x = 0;
    }
  }
}

// ------------------------------------------------------------
// Manager : spawn, pooling, séparation, clamp arène
// ------------------------------------------------------------

/**
 * Crée le manager d'ennemis.
 * @param {THREE.Scene} scene
 * @param {object} opts { onPlayerHit(dmg, dir), onKill(enemy), onShoot(enemy) }
 */
export function createEnemyManager(scene, opts = {}) {
  const { onPlayerHit = null, onKill = null, onShoot = null } = opts;

  // Liste "vivante" passée à combat.setTargets (mutée en place)
  const active = [];
  const pool = [];

  // Darts des Lanceurs (étape 7) : pool fixe
  const darts = createDartPool(scene);

  /** Récupère un ennemi libre (pool) ou en crée un nouveau. */
  function obtain() {
    let e = pool.pop();
    if (!e) {
      e = new Enemy();
      e.onPlayerHit = onPlayerHit;
      e.onShoot = (shooter) => fireDart(shooter);
      scene.add(e.group);
    }
    return e;
  }

  /**
   * Fait spawn un ennemi à (x, z).
   * @param {object} [opts] { ranged, boss } (étape 7 : variantes)
   * @returns {Enemy}
   */
  function spawn(x, z, statsOverride, spawnOpts) {
    const e = obtain();
    e.spawn(x, z, statsOverride, onKill, spawnOpts);
    active.push(e);
    return e;
  }

  // ------------------------------------------------------------
  // Darts (étape 7) : tir du Lanceur + déplacement/collision joueur
  // ------------------------------------------------------------

  /** Tire un dart depuis un Lanceur vers le joueur. */
  function fireDart(shooter) {
    const d = darts.find((dd) => !dd.active);
    if (!d) return;
    const origin = shooter.group.position;
    const dir = new THREE.Vector3().subVectors(
      window.__game?.player?.position || origin, origin
    );
    dir.y = 0;
    if (dir.lengthSq() < 1e-6) return;
    dir.normalize();
    d.active = true;
    d.life = DART_LIFETIME;
    d.damage = shooter.stats.damage;
    d.dir.copy(dir);
    d.mesh.visible = true;
    d.mesh.position.set(origin.x + dir.x * 0.6, 1.3, origin.z + dir.z * 0.6);
    d.mesh.rotation.y = Math.atan2(dir.x, dir.z);
    window.__game?.audio?.play('swing', 0.5, 1.4); // sifflement du tir
  }

  /** Déplace les darts + collision avec le joueur (esquive = invulnérable). */
  function updateDarts(dt, player) {
    for (const d of darts) {
      if (!d.active) continue;
      d.life -= dt;
      d.mesh.position.x += d.dir.x * DART_SPEED * dt;
      d.mesh.position.z += d.dir.z * DART_SPEED * dt;

      // Collision avec le joueur (cylindre vertical, rayon corps + dart)
      const pp = player.position;
      const dx = d.mesh.position.x - pp.x;
      const dz = d.mesh.position.z - pp.z;
      const hitR = (player.radius || 0.4) + 0.25;
      if (dx * dx + dz * dz < hitR * hitR && !player.isDodging) {
        if (onPlayerHit) onPlayerHit(d.damage, d.dir);
        d.active = false;
        d.mesh.visible = false;
        continue;
      }

      if (d.life <= 0) {
        d.active = false;
        d.mesh.visible = false;
      }
    }
  }

  /** Remet tous les darts au repos (recommencer une partie). */
  function clearDarts() {
    for (const d of darts) {
      d.active = false;
      d.mesh.visible = false;
    }
  }

  /** Recycle les ennemis morts (fin d'animation terminée). */
  function recycle() {
    for (let i = active.length - 1; i >= 0; i--) {
      if (active[i].state === 'dead') {
        const [e] = active.splice(i, 1);
        pool.push(e);
      }
    }
  }

  /**
   * Séparation légère (boids simplifié) : pousse les ennemis qui
   * se chevauchent + écarte le joueur pour l'entourer sans le
   * traverser. O(n²) acceptable (quelques dizaines d'ennemis max).
   */
  function separate(player, arenaRadius) {
    const PLAYER_R = (player.radius || 0.4) + 0.15;
    for (let i = 0; i < active.length; i++) {
      const a = active[i];
      if (a.state === 'dying' || a.state === 'dead') continue;
      const pa = a.group.position;

      // Contre les autres ennemis
      for (let j = i + 1; j < active.length; j++) {
        const b = active[j];
        if (b.state === 'dying' || b.state === 'dead') continue;
        const pb = b.group.position;
        const dx = pb.x - pa.x;
        const dz = pb.z - pa.z;
        const minD = a.radius + b.radius + 0.2;
        const d2 = dx * dx + dz * dz;
        if (d2 < minD * minD && d2 > 1e-6) {
          const d = Math.sqrt(d2);
          const push = (minD - d) / 2;
          const nx = dx / d;
          const nz = dz / d;
          pa.x -= nx * push;
          pa.z -= nz * push;
          pb.x += nx * push;
          pb.z += nz * push;
        }
      }

      // Contre le joueur (pousse seulement l'ennemi)
      const dx = pa.x - player.position.x;
      const dz = pa.z - player.position.z;
      const d = Math.hypot(dx, dz);
      const minD = a.radius + PLAYER_R;
      if (d < minD && d > 1e-6) {
        pa.x += (dx / d) * (minD - d);
        pa.z += (dz / d) * (minD - d);
      }

      // Clamp dans l'arène
      const dist = Math.hypot(pa.x, pa.z);
      if (dist > arenaRadius) {
        const s = arenaRadius / dist;
        pa.x *= s;
        pa.z *= s;
      }
    }
  }

  /**
   * Met à jour tous les ennemis actifs.
   * @param {number} dt delta time (s)
   * @param {object} player objet joueur { position, isDodging, radius }
   * @param {number} arenaRadius rayon de l'arène
   */
  function update(dt, player, arenaRadius) {
    for (const e of active) e.update(dt, player);
    separate(player, arenaRadius);
    updateDarts(dt, player);
    recycle();
  }

  return {
    active, // liste vivante (référence stable pour combat.setTargets)
    pool,
    spawn,
    update,
    clearDarts,
    get aliveCount() {
      return active.filter((e) => !e.isDead).length;
    },
  };
}