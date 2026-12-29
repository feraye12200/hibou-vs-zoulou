// ============================================================
// Hibou VS Zoulou — camera.js
// Étape 2 : caméra 3e personne qui suit le joueur (lerp doux).
// Étape 5 : shake caméra (secousse brève sur les impacts).
// ============================================================
import * as THREE from 'three';

/**
 * Suit une cible (objet 3D) avec un décalage fixe derrière/au-dessus.
 * Le lerp rend le suivi fluide et indépendant du framerate.
 * Expose shake(intensity, duration) pour le feedback des impacts.
 */
export function createFollowCamera(camera, target, options = {}) {
  const {
    offset = new THREE.Vector3(0, 4.5, 7), // derrière (+z) et au-dessus
    lookAhead = 1.2, // le regard vise un peu au-dessus des pieds
    smoothing = 5, // plus grand = suivi plus serré
  } = options;

  const desired = new THREE.Vector3();
  const lookAt = new THREE.Vector3();
  let initialized = false;

  // --- Shake (étape 5) ---
  let shakeIntensity = 0;
  let shakeTime = 0;
  let shakeDuration = 0;
  const shakeOffset = new THREE.Vector3();

  /**
   * Secousse brève de la caméra.
   * @param {number} intensity amplitude en mètres (~0.1 = léger, 0.5 = fort)
   * @param {number} duration durée en secondes
   */
  function shake(intensity = 0.25, duration = 0.15) {
    // On garde le plus fort des deux (pas d'empilement infini)
    if (intensity >= shakeIntensity || shakeTime <= 0) {
      shakeIntensity = intensity;
      shakeDuration = duration;
      shakeTime = duration;
    }
  }

  return {
    shake,

    update(dt) {
      if (!target) return;

      // Position voulue = position du joueur + décalage
      desired.copy(target.position).add(offset);

      if (!initialized) {
        camera.position.copy(desired);
        initialized = true;
      } else {
        // Lerp exponentiel : indépendant du framerate
        const t = 1 - Math.exp(-smoothing * dt);
        camera.position.lerp(desired, t);
      }

      // Le regard vise la tête du joueur
      lookAt.copy(target.position);
      lookAt.y += lookAhead;
      camera.lookAt(lookAt);

      // --- Shake : décalage aléatoire atténué dans le temps ---
      if (shakeTime > 0) {
        shakeTime -= dt;
        const k = Math.max(0, shakeTime / shakeDuration); // 1 → 0
        const amp = shakeIntensity * k;
        shakeOffset.set(
          (Math.random() - 0.5) * 2 * amp,
          (Math.random() - 0.5) * 2 * amp,
          (Math.random() - 0.5) * amp // moins de secousse en profondeur
        );
        camera.position.add(shakeOffset);
        if (shakeTime <= 0) {
          shakeIntensity = 0;
          camera.position.sub(shakeOffset); // retire le dernier décalage
        }
      }
    },
  };
}