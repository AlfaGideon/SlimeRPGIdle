import * as THREE from 'three';

// Мягкая тень под слизнем: радиальный градиент на плоскости.
export function makeBlobTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(10,20,10,0.6)');
  grad.addColorStop(0.6, 'rgba(10,20,10,0.25)');
  grad.addColorStop(1, 'rgba(10,20,10,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeBlobShadow(width = 3.2) {
  const blob = new THREE.Mesh(
    new THREE.PlaneGeometry(width, width),
    new THREE.MeshBasicMaterial({ map: makeBlobTexture(), transparent: true, depthWrite: false })
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.03;
  return blob;
}
