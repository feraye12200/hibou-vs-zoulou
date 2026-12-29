// ============================================================
// Hibou VS Zoulou — waves.js
// Étape 7 : vagues et difficulté.
// - Table de vagues explicites (v1 → v5, boss toutes les 5 vagues)
// - Croissance exponentielle douce au-delà (v6+)
// - Types débloqués progressivement : rapide, tank, lanceur (dart)
// - Spawn en couronne en bord d'arène, vague suivante après X s
// - Score : points par kill + bonus combo (fenêtre de 2,5 s)
// ============================================================

// ------------------------------------------------------------
// Types d'ennemis (variantes, PLAN.md §1 "idées d'amélioration")
// Les stats complètent ENEMY_BASE (js/enemy.js) par fusion.
// `unlock` = vague à partir de laquelle le type apparaît.
// ------------------------------------------------------------
export const ENEMY_TYPES = {
  normal: {
    unlock: 1,
    label: 'Zoulou',
    score: 100,
  },
  fast: {
    unlock: 2,
    label: 'Éclaireur',
    score: 120,
    // Rapide mais fragile
    health: 35,
    speed: 3.6,
    damage: 8,
    attackCooldown: 1.1,
    retreatTime: 0.35,
  },
  tank: {
    unlock: 3,
    label: 'Briseur',
    score: 180,
    // Lent mais solide et cogneur
    health: 110,
    speed: 2.0,
    damage: 16,
    radius: 0.55,
    attackRange: 2.0,
    attackCooldown: 1.8,
  },
  thrower: {
    unlock: 4,
    label: 'Lanceur de dart',
    score: 150,
    // Attaque à distance : reste en retrait et lance des darts
    health: 40,
    speed: 2.4,
    damage: 9,
    attackRange: 7.0, // déclenche l'attaque à distance
    attackCooldown: 2.2,
    retreatSpeed: 4.0,
  },
  boss: {
    unlock: 5,
    label: 'Zoulou Choc',
    score: 1000,
    // Boss : gros, solide, coups lourds (variantes AOE au-delà)
    health: 420,
    speed: 2.2,
    damage: 22,
    radius: 0.8,
    attackRange: 2.6,
    attackCooldown: 1.6,
    windup: 0.6,
    active: 0.15,
    lungeSpeed: 6.0,
    retreatTime: 0.6,
  },
};

// ------------------------------------------------------------
// Table de vagues explicites v1 → v5 (courbe du PLAN.md étape 7)
// Chaque vague : liste { type, count } + bonus de fin de vague.
// ------------------------------------------------------------
const SCRIPTED_WAVES = [
  { spawns: [{ type: 'normal', count: 3 }] },                    // v1 : 3 lents
  { spawns: [{ type: 'normal', count: 4 }, { type: 'fast', count: 2 }] }, // v2
  { spawns: [{ type: 'normal', count: 4 }, { type: 'fast', count: 2 }, { type: 'tank', count: 1 }] }, // v3
  { spawns: [{ type: 'normal', count: 4 }, { type: 'fast', count: 2 },
             { type: 'tank', count: 1 }, { type: 'thrower', count: 1 }] }, // v4
  { spawns: [{ type: 'normal', count: 4 }, { type: 'fast', count: 2 },
             { type: 'tank', count: 2 }, { type: 'thrower', count: 1 },
             { type: 'boss', count: 1 }] },                      // v5 : 8 variés + boss
];

// Courbe exponentielle douce au-delà de la table scriptée.
const ENDLESS = {
  baseCount: 8,      // ennemis à la vague 6 (avant boss)
  growth: 1.12,      // ×1.12 par vague au-delà (doux)
  maxCount: 16,      // plafond anti-empilement (perf mobile)
  statGrowth: 1.06,  // +6 % PV/vitesse/dégâts par vague (plafonné)
  statCap: 1.8,      // plafond du multiplicateur de stats
  bossEvery: 5,      // un boss toutes les 5 vagues (v5, v10, ...)
  spawnInterval: 0.55, // s entre deux spawns d'une même vague
  interWaveDelay: 4.0, // s de répit après "vague terminée"
};

/**
 * Construit la définition d'une vague.
 * @param {number} n numéro de vague (1-based)
 */
export function getWave(n) {
  if (n <= SCRIPTED_WAVES.length) {
    return {
      number: n,
      spawns: SCRIPTED_WAVES[n - 1].spawns.map((s) => ({ ...s })),
      boss: false,
      bonus: 0,
    };
  }

  // --- Vagues "infinies" : croissance exponentielle douce ---
  const k = n - SCRIPTED_WAVES.length; // 1 à partir de la vague 6
  const count = Math.min(
    ENDLESS.maxCount,
    Math.round(ENDLESS.baseCount * Math.pow(ENDLESS.growth, k - 1))
  );
  const statMul = Math.min(ENDLESS.statCap, Math.pow(ENDLESS.statGrowth, k));

  // Types disponibles (débloqués par la table) + mélange pondéré
  const pool = Object.entries(ENEMY_TYPES)
    .filter(([t]) => t !== 'boss' && ENEMY_TYPES[t].unlock <= n)
    .map(([t]) => t);
  // Pondération : les nouveaux types arrivent plus souvent au début
  const weights = { normal: 3, fast: 2, tank: 1.5, thrower: 1.2 };

  const spawns = [];
  let left = count;
  while (left > 0) {
    // Tirage pondéré
    const total = pool.reduce((s, t) => s + (weights[t] || 1), 0);
    let r = Math.random() * total;
    let type = pool[0];
    for (const t of pool) {
      r -= weights[t] || 1;
      if (r <= 0) { type = t; break; }
    }
    const take = Math.min(left, 1 + Math.floor(Math.random() * 3));
    spawns.push({ type, count: take });
    left -= take;
  }

  const isBossWave = n % ENDLESS.bossEvery === 0;
  if (isBossWave) spawns.push({ type: 'boss', count: 1 + Math.floor(k / ENDLESS.bossEvery / 2) });

  return {
    number: n,
    spawns,
    boss: isBossWave,
    bonus: 250 * n, // bonus de fin de vague croissant
    statMul, // multiplicateur de stats appliqué aux spawns
  };
}

/** Stats effectives d'un type pour une vague (fusion + multiplicateur). */
export function statsForType(type, waveNumber, statMul = 1) {
  const base = { ...(ENEMY_TYPES[type] || {}) };
  const stats = {};
  for (const key of ['health', 'speed', 'damage', 'attackRange', 'attackCooldown',
                     'radius', 'windup', 'active', 'recover', 'lungeSpeed',
                     'retreatTime', 'retreatSpeed']) {
    if (base[key] !== undefined) stats[key] = base[key];
  }
  if (statMul !== 1) {
    // Seule la "puissance" scalaire est multipliée (pas les distances/timings)
    stats.health = Math.round(stats.health * statMul);
    stats.speed = Math.min(4.5, stats.speed * Math.min(statMul, 1.35));
    stats.damage = Math.round(stats.damage * statMul);
  }
  return stats;
}

// ------------------------------------------------------------
// Score + combo
// ------------------------------------------------------------
const COMBO_WINDOW = 2.5; // s entre deux kills pour garder le combo
const COMBO_STEP = 0.25; // +25 % de points par niveau de combo
const COMBO_MAX = 4; // palier max (×2)

export function createScore() {
  let score = 0;
  let combo = 0; // nombre de kills enchaînés (0 = pas de combo)
  let comboTimer = 0;
  let best = 0;

  try {
    best = parseInt(localStorage.getItem('hvsz_best') || '0', 10) || 0;
  } catch { /* localStorage indisponible (mode privé) */ }

  /**
   * Enregistre un kill. Retourne les points gagnés.
   * @param {number} basePoints points de base du type d'ennemi
   */
  function addKill(basePoints) {
    combo = comboTimer > 0 ? combo + 1 : 1;
    comboTimer = COMBO_WINDOW;
    const mul = 1 + Math.min(COMBO_MAX, combo - 1) * COMBO_STEP;
    const pts = Math.round(basePoints * mul);
    score += pts;
    return pts;
  }

  /** Bonus de fin de vague. */
  function addBonus(points) {
    score += points;
  }

  /** Remet le combo à zéro (fin de vague, mort du joueur). */
  function resetCombo() {
    combo = 0;
    comboTimer = 0;
  }

  /** Met à jour le timer de combo. */
  function update(dt) {
    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) combo = 0;
    }
  }

  /** Sauvegarde le meilleur score si battu. Retourne true si nouveau record. */
  function saveBest() {
    if (score > best) {
      best = score;
      try { localStorage.setItem('hvsz_best', String(best)); } catch { /* ignore */ }
      return true;
    }
    return false;
  }

  return {
    addKill, addBonus, resetCombo, update, saveBest,
    get score() { return score; },
    get combo() { return combo; },
    get comboTimer() { return comboTimer; },
    get best() { return best; },
    reset() { score = 0; resetCombo(); },
  };
}

export { COMBO_WINDOW, ENDLESS };