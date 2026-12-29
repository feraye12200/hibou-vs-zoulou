// ============================================================
// Hibou VS Zoulou — camera.js
// Étape 2 : caméra 3e personne qui suit le joueur (lerp doux).
// (Étape 12 : shake caméra sur les coups forts — à venir.)
// ============================================================
import * as THREE from 'three';

/**
 * Suit une cible (objet 3D) avec un décalage fixe derrière/au-dessus.
 * Le lerp rend le suivi fluide et indépendant du framerate.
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

  return {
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
    },
  };
}