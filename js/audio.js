// ============================================================
// Hibou VS Zoulou — audio.js
// Étape 5 : petits sons d'impact (WebAudio, débloqués au premier
// clic/touche — règle navigateurs). L'étape 9 ajoutera la musique.
//
// Les .ogg du pack CC0 SpritePilot sont chargés en buffers ;
// chaque son peut être rejoué avant la fin du précédent (voix
// multiples via AudioBufferSourceNode neufs).
// ============================================================

const SOUND_FILES = {
  swing: 'assets/audio/swing.ogg',
  hit: 'assets/audio/hit.ogg',
  'hit-heavy': 'assets/audio/hit-heavy.ogg',
  'enemy-hit': 'assets/audio/enemy-hit.ogg',
  dodge: 'assets/audio/dodge.ogg',
  slam: 'assets/audio/slam.ogg',
};

export function createAudio() {
  let ctx = null;
  let master = null;
  let muted = false;
  const buffers = {};
  let unlocked = false;

  function ensureContext() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.8;
    master.connect(ctx.destination);
    return true;
  }

  // Chargement des buffers (asynchrone, silencieux si échec)
  async function loadAll() {
    if (!ensureContext()) return;
    await Promise.all(
      Object.entries(SOUND_FILES).map(async ([name, url]) => {
        try {
          const res = await fetch(url);
          const arr = await res.arrayBuffer();
          buffers[name] = await ctx.decodeAudioData(arr);
        } catch (err) {
          console.warn(`Audio : impossible de charger ${name}`, err);
        }
      })
    );
  }

  // Débloquage au premier geste utilisateur (obligatoire sur mobile)
  function unlock() {
    if (unlocked) return;
    if (!ensureContext()) return;
    unlocked = true;
    if (ctx.state === 'suspended') ctx.resume();
    loadAll();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
    window.removeEventListener('touchstart', unlock);
  }
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
  window.addEventListener('touchstart', unlock);

  /**
   * Joue un son par nom ('swing', 'hit', ...).
   * @param {string} name
   * @param {number} [volume=1]
   * @param {number} [pitch=1] variation de hauteur (feel)
   */
  function play(name, volume = 1, pitch = 1) {
    if (!ctx || muted || !buffers[name]) return;
    if (ctx.state === 'suspended') ctx.resume();
    const src = ctx.createBufferSource();
    src.buffer = buffers[name];
    src.playbackRate.value = pitch;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    src.connect(gain).connect(master);
    src.start();
  }

  function setMuted(v) {
    muted = v;
    if (master) master.gain.value = v ? 0 : 0.8;
  }

  return { play, setMuted, unlock, get muted() { return muted; } };
}