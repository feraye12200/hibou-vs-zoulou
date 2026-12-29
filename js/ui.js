// ============================================================
// Hibou VS Zoulou — ui.js
// Étape 8 : UI/UX complète.
// - HUD : barre de PV, ennemis restants, vague n°, score, record, combo
// - Écrans : menu titre, pause, game over (score + rejouer)
// Le markup vit dans index.html ; ce module ne fait que le piloter.
// ============================================================

export function createUI(handlers = {}) {
  const $ = (id) => document.getElementById(id);

  const hud = $('hud');
  const hpFill = $('hp-fill');
  const hpText = $('hp-text');
  const waveLabel = $('wave-label');
  const enemiesCount = $('enemies-count');
  const scoreValue = $('score-value');
  const bestValue = $('best-value');
  const comboLabel = $('combo-label');
  const pauseBtn = $('pause-btn');

  const screens = {
    menu: $('screen-menu'),
    pause: $('screen-pause'),
    gameover: $('screen-gameover'),
  };

  // On ne touche le DOM que quand une valeur change (perf mobile)
  const last = { hp: -1, wave: -1, enemies: -1, score: -1, best: -1, combo: -1 };

  // ------------------------------------------------------------
  // HUD
  // ------------------------------------------------------------

  /** Barre de PV du joueur (0..max). Passe en rouge sous 30 %. */
  function setHP(cur, max) {
    const pct = Math.max(0, Math.min(100, (cur / max) * 100));
    if (pct === last.hp) return;
    hpFill.style.width = `${pct}%`;
    hpFill.classList.toggle('low', pct <= 30);
    hpText.textContent = String(Math.ceil(cur));
    last.hp = pct;
  }

  function setWave(n) {
    if (n === last.wave) return;
    waveLabel.textContent = `VAGUE ${n}`;
    last.wave = n;
  }

  /** Ennemis restants dans la vague (vivants + à spawn). */
  function setEnemies(n) {
    if (n === last.enemies) return;
    enemiesCount.textContent = String(n);
    last.enemies = n;
  }

  /** Score + record + indicateur de combo (≥ 2 kills enchaînés). */
  function setScore(score, best, combo = 0) {
    if (score !== last.score) {
      scoreValue.textContent = String(score);
      last.score = score;
    }
    if (best !== last.best) {
      bestValue.textContent = `🏆 ${best}`;
      last.best = best;
    }
    if (combo !== last.combo) {
      comboLabel.classList.toggle('show', combo >= 2);
      if (combo >= 2) comboLabel.textContent = `🔥 COMBO ×${combo}`;
      last.combo = combo;
    }
  }

  // ------------------------------------------------------------
  // Écrans
  // ------------------------------------------------------------

  /** Affiche un écran ('menu' | 'pause' | 'gameover') ou null (aucun). */
  function showScreen(name) {
    for (const [key, el] of Object.entries(screens)) {
      el.classList.toggle('hidden', key !== name);
    }
    // Classe body : masque l'UI tactile sur les écrans (menu/pause/fin)
    document.body.classList.toggle('in-menu', name !== null);
  }

  /** Visibilité du HUD (masqué sur le menu titre uniquement). */
  function setHudVisible(visible) {
    hud.classList.toggle('hidden', !visible);
  }

  /** Remplit l'écran game over. */
  function setGameOver({ score, best, isRecord, wave }) {
    $('gameover-score').textContent = String(score);
    $('gameover-wave').textContent = String(wave);
    const rec = $('gameover-record');
    rec.textContent = isRecord ? '🏆 NOUVEAU RECORD !' : `Record : ${best}`;
    rec.classList.toggle('is-record', isRecord);
  }

  /** Meilleur score affiché sur le menu titre. */
  function setMenuBest(best) {
    $('menu-best').textContent = `🏆 Meilleur score : ${best}`;
  }

  // ------------------------------------------------------------
  // Boutons (clic + tap fonctionnent via 'click')
  // ------------------------------------------------------------
  $('btn-play').addEventListener('click', () => handlers.onPlay?.());
  $('btn-resume').addEventListener('click', () => handlers.onResume?.());
  $('btn-restart-pause').addEventListener('click', () => handlers.onRestart?.());
  $('btn-replay').addEventListener('click', () => handlers.onRestart?.());
  pauseBtn.addEventListener('click', () => handlers.onPauseToggle?.());

  return {
    setHP, setWave, setEnemies, setScore,
    showScreen, setHudVisible, setGameOver, setMenuBest,
  };
}