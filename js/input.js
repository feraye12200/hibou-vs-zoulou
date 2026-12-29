// ============================================================
// Hibou VS Zoulou — input.js
// Étape 3 : couche d'inputs unifiée.
// Les autres modules ne connaissent que des "actions" :
//   move (vecteur -1..1), attack, dodge, pause (fronts montants).
// Sources gérées ici : clavier, Gamepad API, tactile (joystick
// virtuel + boutons). Priorité : la source active avec le plus
// grand amplitude gagne (tactile / manette / clavier).
// ============================================================

const DEADZONE = 0.2; // mort-morte du stick manette
const STICK_RADIUS = 50; // rayon du joystick virtuel en px

export function createInput() {
  // Écran tactile détecté ? (?touch=1 force l'affichage pour les tests)
  const isTouch =
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    new URLSearchParams(location.search).has('touch');

  // ------------------------------------------------------------
  // État public
  // ------------------------------------------------------------
  const move = { x: 0, y: 0 };
  let pendingAttack = false;
  let pendingDodge = false;
  let pendingPause = false;
  let sprintHeld = false; // held = true while Shift is down (PC only)
  let gamepadSprint = false; // sprint depuis la manette (épaules)

  // ------------------------------------------------------------
  // Clavier — on utilise e.code (position physique) : compatible
  // AZERTY (ZQSD) et QWERTY (WASD) sans double mapping.
  // ------------------------------------------------------------
  const keys = new Set();
  const KEYMAP = {
    KeyW: 'up', ArrowUp: 'up',
    KeyS: 'down', ArrowDown: 'down',
    KeyA: 'left', ArrowLeft: 'left',
    KeyD: 'right', ArrowRight: 'right',
  };

  window.addEventListener('keydown', (e) => {
    if (KEYMAP[e.code]) keys.add(KEYMAP[e.code]);
    if (e.code === 'KeyJ' && !e.repeat) pendingAttack = true;
    if ((e.code === 'KeyK' || e.code === 'Space') && !e.repeat) pendingDodge = true;
    if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) pendingPause = true;
    // Sprint : maintenir Shift (PC uniquement, pas de bouton tactile dédié)
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') sprintHeld = true;
  });
  window.addEventListener('keyup', (e) => {
    if (KEYMAP[e.code]) keys.delete(KEYMAP[e.code]);
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') sprintHeld = false;
  });
  // Clic gauche souris = attaque (PC)
  window.addEventListener('mousedown', (e) => {
    if (e.button === 0) pendingAttack = true;
  });

  function keyboardVector() {
    return {
      x: (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0),
      y: (keys.has('up') ? 1 : 0) - (keys.has('down') ? 1 : 0),
    };
  }

  // ------------------------------------------------------------
  // Gamepad API (manette PC) : stick gauche = déplacement,
  // A = attaque, B = esquive, Start = pause.
  // ------------------------------------------------------------
  let prevButtons = [];

  window.addEventListener('gamepadconnected', (e) => {
    console.log('🎮 Manette connectée :', e.gamepad.id);
  });
  window.addEventListener('gamepaddisconnected', () => {
    console.log('🎮 Manette déconnectée');
    prevButtons = [];
  });

  function gamepadVector() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp || !gp.connected) continue;

      const ax = gp.axes[0] || 0;
      const ay = gp.axes[1] || 0;
      const x = Math.abs(ax) > DEADZONE ? ax : 0;
      const y = Math.abs(ay) > DEADZONE ? -ay : 0; // stick haut = avancer

      // Fronts montants sur les boutons (0 = A, 1 = B, 9 = Start)
      // Sprint : L1 (bouton 4, standard Gamepad API)
      const now = gp.buttons.map((b) => b.pressed);
      if (now[0] && !prevButtons[0]) pendingAttack = true;
      if (now[1] && !prevButtons[1]) pendingDodge = true;
      if (now[9] && !prevButtons[9]) pendingPause = true;
      gamepadSprint = now[4] || false; // L1 = bouton index 4
      prevButtons = now;

      return { x, y };
    }
    prevButtons = [];
    gamepadSprint = false; // pas de manette → pas de sprint
    return { x: 0, y: 0 };
  }

  // ------------------------------------------------------------
  // Tactile : joystick virtuel (moitié gauche) + 2 boutons (droite)
  // Le DOM est construit ici ; le CSS vit dans css/style.css.
  // ------------------------------------------------------------
  let touchVec = { x: 0, y: 0 };
  let stickTouchId = null;
  let stickOrigin = { x: 0, y: 0 };
  let stickBase = null;
  let stickThumb = null;

  function buildTouchUI() {
    const ui = document.createElement('div');
    ui.id = 'touch-ui';
    ui.innerHTML = `
      <div id="stick-zone">
        <div id="stick-base"><div id="stick-thumb"></div></div>
      </div>
      <div id="touch-buttons">
        <button id="btn-dodge" class="touch-btn" type="button">ESQUIVE</button>
        <button id="btn-attack" class="touch-btn" type="button">ATTAQUE</button>
      </div>`;
    document.body.appendChild(ui);

    stickBase = ui.querySelector('#stick-base');
    stickThumb = ui.querySelector('#stick-thumb');
    const zone = ui.querySelector('#stick-zone');

    const findTouch = (list, id) => {
      for (let i = 0; i < list.length; i++) {
        if (list[i].identifier === id) return list[i];
      }
      return null;
    };

    zone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (stickTouchId !== null) return;
      const t = e.changedTouches[0];
      stickTouchId = t.identifier;
      stickOrigin = { x: t.clientX, y: t.clientY };
      // Le joystick apparaît sous le doigt.
      // left/top sont relatifs à #stick-zone → on soustrait son rect.
      const rect = zone.getBoundingClientRect();
      stickBase.style.display = 'block';
      stickBase.style.left = `${t.clientX - rect.left}px`;
      stickBase.style.top = `${t.clientY - rect.top}px`;
      stickThumb.style.transform = 'translate(-50%, -50%)';
    }, { passive: false });

    zone.addEventListener('touchmove', (e) => {
      e.preventDefault();
      const t = findTouch(e.touches, stickTouchId);
      if (!t) return;
      let dx = t.clientX - stickOrigin.x;
      let dy = t.clientY - stickOrigin.y;
      const len = Math.hypot(dx, dy);
      if (len > STICK_RADIUS) {
        dx = (dx / len) * STICK_RADIUS;
        dy = (dy / len) * STICK_RADIUS;
      }
      stickThumb.style.transform =
        `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      touchVec = { x: dx / STICK_RADIUS, y: -dy / STICK_RADIUS };
    }, { passive: false });

    const endStick = (e) => {
      const t = findTouch(e.changedTouches, stickTouchId);
      if (!t) return;
      stickTouchId = null;
      touchVec = { x: 0, y: 0 };
      stickBase.style.display = 'none';
    };
    zone.addEventListener('touchend', endStick);
    zone.addEventListener('touchcancel', endStick);

    // Boutons : front montant sur touchstart (pas de touchend)
    ui.querySelector('#btn-attack').addEventListener('touchstart', (e) => {
      e.preventDefault();
      pendingAttack = true;
    }, { passive: false });
    ui.querySelector('#btn-dodge').addEventListener('touchstart', (e) => {
      e.preventDefault();
      pendingDodge = true;
    }, { passive: false });

    // Pas de menu contextuel au long appui
    ui.addEventListener('contextmenu', (e) => e.preventDefault());

    if (!isTouch) ui.style.display = 'none';
  }

  buildTouchUI();

  // ------------------------------------------------------------
  // API publique
  // ------------------------------------------------------------
  return {
    move,
    isTouch,

    /** À appeler une fois par frame : polled manette + combine les sources. */
    update() {
      const kb = keyboardVector();
      const gp = gamepadVector();
      const candidates = [kb, gp, touchVec];
      let best = { x: 0, y: 0 };
      let bestLen = 0;
      for (const c of candidates) {
        const len = Math.hypot(c.x, c.y);
        if (len > bestLen) {
          bestLen = len;
          best = c;
        }
      }
      // Clamp à 1 (diagonales non accélérées)
      if (bestLen > 1) {
        move.x = best.x / bestLen;
        move.y = best.y / bestLen;
      } else {
        move.x = best.x;
        move.y = best.y;
      }
    },

    consumeAttack() {
      const v = pendingAttack;
      pendingAttack = false;
      return v;
    },
    consumeDodge() {
      const v = pendingDodge;
      pendingDodge = false;
      return v;
    },
    consumePause() {
      const v = pendingPause;
      pendingPause = false;
      return v;
    },

    /** Sprint maintenu (Shift PC / épaules manette). */
    isSprinting() {
      return sprintHeld || gamepadSprint;
    },
  };
}