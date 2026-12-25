import * as THREE from 'three';
import type { Stage } from '../../scene3d/engine/stage';

/**
 * A companion in the city, while they are pictures: her sprite (which ends
 * at the waist) hovers over a ring of light and fades out at its foot, so it
 * reads as meant and not as someone sunk into the ground. It turns to the
 * camera and flips like a card when she changes direction.
 */

const HEIGHT = 1.3;
const HOVER = 0.48;

export class Cutout {
  readonly root = new THREE.Group();
  private readonly card: THREE.Mesh;
  private readonly ring: THREE.Mesh;
  private width = 0.8;
  private facing = 1;
  private flip = 1;

  constructor(stage: Stage, sprite: string, accent: string) {
    const material = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.03, side: THREE.DoubleSide, color: '#f3eee8' });
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n#ifdef USE_MAP\ndiffuseColor.a *= smoothstep(0.0, 0.2, vMapUv.y);\n#endif');
    };
    material.customProgramCacheKey = () => 'city-cutout';
    this.card = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), material);
    this.card.visible = false;
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(accent).multiplyScalar(1.5), transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.4, 36).rotateX(-Math.PI / 2), glow);
    this.ring.position.y = 0.05;
    this.root.add(this.card, this.ring);
    stage
      .loadTexture(sprite)
      .then((texture) => {
        const image = texture.image as { width: number; height: number };
        this.width = HEIGHT * (image.width / Math.max(1, image.height));
        material.map = texture;
        material.needsUpdate = true;
        this.card.visible = true;
      })
      .catch(() => {
        // No picture of her: the ring still marks where she is.
      });
  }

  /** `sideways`: how fast she moves across the view. */
  update(t: number, dt: number, camera: THREE.Camera, sideways = 0): void {
    if (Math.abs(sideways) > 0.8) this.facing = Math.sign(sideways);
    this.flip += (this.facing - this.flip) * Math.min(1, dt * 9);
    const { x, z } = this.root.position;
    this.card.rotation.y = Math.atan2(camera.position.x - x, camera.position.z - z);
    this.card.position.y = HOVER + Math.sin(t * 2 + x) * 0.035;
    this.card.scale.set(this.width * (Math.abs(this.flip) < 0.04 ? 0.04 : this.flip), HEIGHT, 1);
    this.ring.scale.setScalar(1 + Math.sin(t * 2.6) * 0.07);
  }
}
