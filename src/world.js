import * as THREE from 'three';

// Процедурная текстура травы: несколько оттенков и цветочки.
function grassTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = '#5aa846';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 1600; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 2 + Math.random() * 12;
    g.fillStyle = Math.random() < 0.5 ? 'rgba(160,226,96,0.20)' : 'rgba(34,104,40,0.20)';
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const flowers = ['#ffd6e7', '#fff3a3', '#ffffff', '#c9b6ff'];
  for (let i = 0; i < 260; i++) {
    g.fillStyle = flowers[i % flowers.length];
    g.beginPath();
    g.arc(Math.random() * size, Math.random() * size, 2 + Math.random() * 1.5, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(40, 40);
  tex.anisotropy = 8;
  return tex;
}

// Возвращает объект мира: свет, тени, декорации. update() двигает солнце за слизнем.
export function createWorld(scene) {
  const skyColor = 0xa7dcff;
  scene.background = new THREE.Color(skyColor);
  scene.fog = new THREE.Fog(skyColor, 70, 190);

  const hemi = new THREE.HemisphereLight(0xe6f6ff, 0x4a7a2e, 1.15);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 140 });
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);
  scene.add(sun.target);

  // Земля
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(160, 72),
    new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 0.95 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // Светящееся кольцо на арене — заметный ориентир, подсвечивается bloom'ом
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0x7af0ff,
    emissive: 0x7af0ff,
    emissiveIntensity: 1.4,
    roughness: 0.3,
  });
  const arena = new THREE.Mesh(new THREE.TorusGeometry(46, 0.35, 8, 120), ringMat);
  arena.rotation.x = Math.PI / 2;
  arena.position.y = 0.2;
  scene.add(arena);

  // Общие геометрии и материалы для декораций
  const trunkGeo = new THREE.CylinderGeometry(0.25, 0.38, 2.2, 7);
  trunkGeo.translate(0, 1.1, 0);
  const crownGeo = new THREE.IcosahedronGeometry(1.5, 1);
  crownGeo.translate(0, 2.7, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 0.9 });
  const crownMats = [0x2f9e4f, 0x3fb35c, 0x27843f, 0x58c46b].map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, flatShading: true })
  );

  const rockGeo = new THREE.DodecahedronGeometry(0.6, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8c9097, roughness: 0.9, flatShading: true });
  const bushGeo = new THREE.IcosahedronGeometry(0.7, 0);
  const bushMat = new THREE.MeshStandardMaterial({ color: 0x2b7d3c, roughness: 0.8, flatShading: true });

  const rand = (a, b) => a + Math.random() * (b - a);

  // Деревья по кольцу за пределами арены
  for (let i = 0; i < 140; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = rand(54, 120);
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.castShadow = true;
    tree.add(trunk);
    const crown = new THREE.Mesh(crownGeo, crownMats[Math.floor(Math.random() * crownMats.length)]);
    crown.castShadow = true;
    tree.add(crown);
    const s = rand(0.8, 1.5);
    tree.scale.setScalar(s);
    tree.rotation.y = Math.random() * Math.PI * 2;
    tree.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    scene.add(tree);
  }

  // Камни и кусты на самой арене
  for (let i = 0; i < 70; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = rand(10, 44);
    const rock = new THREE.Mesh(rockGeo, rockMat);
    rock.castShadow = true;
    rock.scale.set(rand(0.7, 1.4), rand(0.5, 0.9), rand(0.7, 1.4));
    rock.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    rock.position.set(Math.cos(a) * r, 0.2, Math.sin(a) * r);
    scene.add(rock);
  }
  for (let i = 0; i < 60; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = rand(8, 46);
    const bush = new THREE.Mesh(bushGeo, bushMat);
    bush.castShadow = true;
    bush.scale.setScalar(rand(0.8, 1.4));
    bush.position.set(Math.cos(a) * r, 0.45, Math.sin(a) * r);
    scene.add(bush);
  }

  // Облака над миром
  const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
  const cloudGeo = new THREE.SphereGeometry(1, 10, 8);
  for (let i = 0; i < 14; i++) {
    const cloud = new THREE.Group();
    const parts = 3 + Math.floor(Math.random() * 3);
    for (let p = 0; p < parts; p++) {
      const puff = new THREE.Mesh(cloudGeo, cloudMat);
      puff.position.set(rand(-3, 3), rand(-0.5, 0.8), rand(-1.5, 1.5));
      puff.scale.set(rand(2, 3.5), rand(1.2, 1.8), rand(2, 3));
      cloud.add(puff);
    }
    const a = Math.random() * Math.PI * 2;
    const r = rand(60, 150);
    cloud.position.set(Math.cos(a) * r, rand(38, 50), Math.sin(a) * r);
    scene.add(cloud);
  }

  return {
    update(target) {
      sun.position.set(target.x - 12, 26, target.z + 10);
      sun.target.position.set(target.x, 0, target.z);
      sun.target.updateMatrixWorld();
    },
  };
}
