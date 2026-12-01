import * as THREE from 'three';
import { createSlime, updateSlime, setWeapon, slimePoke, slimeAttackAnim, slimeSquash, slimeGrab, slimeDragTo, slimeRelease } from './slime.js';

// Подиум выбора облика: каменный постамент с рунами, на нём слизень, которого можно крутить и тыкать.
const CLASS_COLOR = { guard: 'blue', hunter: 'amber', mage: 'violet' };
const ZERO = new THREE.Vector3();

// Круг рун: кольцо насечек и ромбов без шрифтов (одинаково на любом устройстве)
function makeRuneTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.translate(256, 256);
  g.strokeStyle = 'rgba(255, 220, 150, 0.95)';
  g.fillStyle = 'rgba(255, 220, 150, 0.95)';
  g.lineWidth = 6;
  g.beginPath();
  g.arc(0, 0, 236, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.arc(0, 0, 176, 0, Math.PI * 2);
  g.stroke();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    g.save();
    g.rotate(a);
    g.beginPath();
    g.moveTo(0, -206);
    g.lineTo(-14, -226);
    g.lineTo(14, -226);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(-40, -196);
    g.lineTo(0, -156);
    g.lineTo(40, -196);
    g.stroke();
    g.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPodium(canvas, renderer, options = {}) {
  const bodyKind = options.body || 'model';
  const scene = new THREE.Scene();
  const BG = 0x171d26;
  scene.background = new THREE.Color(BG);
  scene.fog = new THREE.Fog(BG, 14, 34);

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  camera.position.set(0, 4.4, 9.4);
  camera.lookAt(0, 1.7, 0);

  scene.add(new THREE.HemisphereLight(0xcfd9e6, 0x2a2118, 0.9));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(3, 9, 6);
  scene.add(key);
  const rim = new THREE.PointLight(0x7fd6ff, 8, 16);
  rim.position.set(-4, 3.5, -3);
  scene.add(rim);
  const warm = new THREE.PointLight(0xffffff, 1.5, 12);
  warm.position.set(3, 2, 3);
  scene.add(warm);

  // постамент: каменный цилиндр с золотым ободом и рунным кругом
  const stone = new THREE.MeshStandardMaterial({ color: 0x5b5246, roughness: 0.92, metalness: 0.05 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xc9a045, roughness: 0.35, metalness: 0.8 });
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 3.0, 1.0, 56), stone);
  plinth.position.y = 0.5;
  plinth.receiveShadow = true;
  scene.add(plinth);
  const band = new THREE.Mesh(new THREE.TorusGeometry(2.72, 0.08, 10, 72), gold);
  band.rotation.x = Math.PI / 2;
  band.position.y = 1.0;
  scene.add(band);
  const top = new THREE.Mesh(
    new THREE.CircleGeometry(2.62, 56),
    new THREE.MeshStandardMaterial({ color: 0x3c352c, roughness: 0.95 })
  );
  top.rotation.x = -Math.PI / 2;
  top.position.y = 1.01;
  scene.add(top);
  const runes = new THREE.Mesh(
    new THREE.CircleGeometry(2.5, 96),
    new THREE.MeshBasicMaterial({ map: makeRuneTexture(), transparent: true, depthWrite: false, opacity: 0.85 })
  );
  runes.rotation.x = -Math.PI / 2;
  runes.position.y = 1.02;
  scene.add(runes);
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(40, 48),
    new THREE.MeshStandardMaterial({ color: 0x1f2a22, roughness: 1 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.01;
  scene.add(floor);

  const podium = {
    active: false,
    sl: null,
    look: { cls: 'guard', weapon: 'sword', eyes: 'forest' },
    yawVel: 0,
    drag: null,
    lastPointer: null,
    t: 0,
    tap: 0,
  };
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  function build() {
    if (podium.sl) {
      scene.remove(podium.sl.root);
      if (podium.sl.dispose) podium.sl.dispose(); // модель держит свои геометрию и материалы
    }
    const yaw = podium.sl ? podium.sl.pivot.rotation.y : 0;
    // на подиуме без прозрачного преломления: иначе тёмный фон окрашивает слизня в коричневый
    podium.sl = createSlime({
      highQuality: false,
      color: CLASS_COLOR[podium.look.cls] || 'blue',
      eyeStyle: podium.look.eyes,
      body: bodyKind,
    });
    setWeapon(podium.sl, podium.look.weapon);
    podium.sl.pivot.rotation.y = yaw;
    scene.add(podium.sl.root);
    // ставим слизня на поверхность подиума: нижняя точка тела строго на уровне верха
    // (раньше фиксированная высота давала провал тела под поверхность)
    const PODIUM_TOP = 1.04;
    podium.sl.root.position.y = 0;
    podium.sl.root.updateMatrixWorld(true);
    const body = new THREE.Box3().setFromObject(podium.sl.body);
    podium.sl.root.position.y = PODIUM_TOP - body.min.y;
    podium.builtCls = podium.look.cls;
    podium.builtWeapon = podium.look.weapon;
    podium.builtEyes = podium.look.eyes;
  }
  build();

  // пересобрать тело (например, когда модель догрузилась после старта)
  podium.rebuild = () => build();

  // выбор облика и оружия из интерфейса
  podium.setLook = (cls, weapon, eyes = 'forest') => {
    podium.look = { cls, weapon, eyes };
    if (cls !== podium.builtCls || eyes !== podium.builtEyes) build();
    else if (weapon !== podium.builtWeapon) {
      setWeapon(podium.sl, weapon);
      podium.builtWeapon = weapon;
    }
  };

  const GRAB_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.2);
  function hitSlime(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    // тело-модель — это группа мешей, поэтому обход рекурсивный
    const hits = ray.intersectObject(podium.sl.body, true);
    return hits[0] || null;
  }

  // ----- ввод: крутить (тащить), тыкать (касание), сверлить (удержание) -----
  canvas.addEventListener('pointerdown', (e) => {
    if (!podium.active) return;
    canvas.setPointerCapture(e.pointerId);
    const hit = hitSlime(e.clientX, e.clientY);
    podium.drag = { x: e.clientX, y: e.clientY, moved: 0, held: 0, drilling: 0 };
    podium.lastPointer = { x: e.clientX, y: e.clientY };
    if (hit) {
      slimePoke(podium.sl, hit.point, 1);
      slimeSquash(podium.sl, 0.7);
      // захват части тела: палец тянет ближайший участок (как в jelly-ghost)
      podium.drag.grab = slimeGrab(podium.sl, hit.point);
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!podium.active || !podium.drag) return;
    const dx = e.clientX - podium.drag.x;
    podium.drag.x = e.clientX;
    podium.drag.y = e.clientY;
    podium.drag.moved += Math.abs(dx) + Math.abs(e.clientY - podium.lastPointer.y);
    podium.lastPointer = { x: e.clientX, y: e.clientY };
    if (podium.drag.grab) {
      // тянем захваченный участок за пальцем на уровне середины тела
      const rect = canvas.getBoundingClientRect();
      ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const gp = new THREE.Vector3();
      if (ray.ray.intersectPlane(GRAB_PLANE, gp)) slimeDragTo(podium.sl, gp);
      return;
    }
    if (podium.drag.moved > 8) {
      // тащим по горизонтали — слизень поворачивается вслед за пальцем
      podium.sl.pivot.rotation.y += dx * 0.012;
      podium.yawVel = dx * 0.012 * 60;
    }
  });
  const endDrag = (e) => {
    if (!podium.active || !podium.drag) return;
    if (podium.drag.grab) slimeRelease(podium.sl);
    const d = podium.drag;
    // короткое касание без движения — взмах оружием в ответ
    if (d.moved < 8 && d.held < 0.35) {
      podium.tap += 1;
      slimeAttackAnim(podium.sl, 0, 'melee');
    }
    podium.drag = null;
    void e;
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  podium.resize = (w, h) => {
    camera.aspect = w / h;
    // на узком экране постамент смещаем выше, чтобы карточка выбора не перекрывала его
    const portrait = h > w;
    camera.fov = portrait ? 40 : 34;
    camera.updateProjectionMatrix();
    camera.setViewOffset(w, h, 0, portrait ? h * 0.1 : 0, w, h);
  };

  podium.update = (dt) => {
    podium.t += dt;
    const sl = podium.sl;
    const d = podium.drag;
    if (d) {
      d.held += dt;
      // удержание без движения — «сверление»: тыкаем в точку под пальцем каждые 0.12 с
      if (d.moved < 8 && d.held > 0.35) {
        d.drilling -= dt;
        if (d.drilling <= 0) {
          d.drilling = 0.12;
          const hit = hitSlime(podium.lastPointer.x, podium.lastPointer.y);
          if (hit) slimePoke(sl, hit.point, 0.8);
        }
      }
    } else {
      // инерция после вращения, затем медленное авто-вращение
      podium.sl.pivot.rotation.y += podium.yawVel * dt;
      podium.yawVel *= Math.exp(-dt * 3);
      if (Math.abs(podium.yawVel) < 0.05 && podium.spin) podium.sl.pivot.rotation.y += dt * 0.35;
    }
    runes.rotation.z += dt * 0.18;
    updateSlime(sl, dt, podium.t, ZERO);
    // тело деформируется каждый кадр: нижняя точка тела, руки и оружия не уходит ниже поверхности подиума
    // высота только по телу и юбке, абсолютно (раньше += копил ошибку и слизень зависал над подиумом)
    sl.root.position.y = 0;
    sl.root.updateMatrixWorld(true);
    const low = podium._low || (podium._low = new THREE.Box3());
    low.setFromObject(sl.body);
    if (sl.skirt) low.expandByObject(sl.skirt);
    sl.root.position.y = 1.04 - low.min.y;
  };

  podium.render = () => renderer.render(scene, camera);

  // авто-вращение: play/pause (по умолчанию включено)
  podium.spin = true;
  podium.setSpin = (on) => { podium.spin = on; };

  podium.setActive = (on) => {
    podium.active = on;
  };

  return podium;
}
