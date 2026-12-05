import * as THREE from 'three';

export type CameraDir = 'left' | 'right' | 'up' | 'down' | 'rollL' | 'rollR' | 'home';

/**
 * Computes the next camera offset vector (in MuJoCo Z-up world coordinates)
 * for ViewCube navigation buttons:
 * - left/right/up/down: 30° incremental orbit
 * - rollL: rotate view 90° counter-clockwise (camera azimuth -90° around +Z)
 * - rollR: rotate view 90° clockwise (camera azimuth +90° around +Z)
 */
export function rotateCameraOffset(offset: THREE.Vector3, dir: Exclude<CameraDir, 'home'>): THREE.Vector3 {
  const sph = new THREE.Spherical().setFromVector3(new THREE.Vector3(offset.x, offset.z, offset.y));
  const step = Math.PI / 6;
  const quarterTurn = Math.PI / 2;

  if (dir === 'left') sph.theta -= step;
  if (dir === 'right') sph.theta += step;
  if (dir === 'rollL') sph.theta += quarterTurn;
  if (dir === 'rollR') sph.theta -= quarterTurn;
  if (dir === 'up') sph.phi = Math.max(0.15, sph.phi - step);
  if (dir === 'down') sph.phi = Math.min(Math.PI - 0.15, sph.phi + step);

  const next = new THREE.Vector3().setFromSpherical(sph);
  return new THREE.Vector3(next.x, next.z, next.y);
}
