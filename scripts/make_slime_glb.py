"""Генерирует риг-модель слизня public/models/slime.glb без Blender.

Состав:
- тело (эллипсоид) и лужица-юбка, привязаны к кости body;
- две руки (трубка от плеча к кисти) на двух костях каждая: shR/elR (меч),
  shL/elL (лук); кисть — отдельная сфера на локти;
- глаза: один меш с морф-таргетом blink и текстурой аниме-глаза;
- анимации: idle (дыхание, покачивание рук, моргание), draw (натяжение лука
  правой рукой), swing (взмах мечом).

Запуск:  python3 scripts/make_slime_glb.py
Выход:   public/models/slime.glb
Зависимости: numpy, Pillow, pygltflib (pip install numpy pillow pygltflib).
"""
import io
import math
import os

import numpy as np
from PIL import Image, ImageDraw
from pygltflib import (
    GLTF2, Accessor, Animation, AnimationChannel, AnimationChannelTarget,
    AnimationSampler, Asset, Attributes, Buffer, BufferView, Image as GImage,
    Material, Mesh, Node, PbrMetallicRoughness, Primitive, Scene, Skin,
    Texture, TextureInfo,
)

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT = os.path.join(ROOT, 'public', 'models', 'slime.glb')

FLOAT, U16, U32 = 5126, 5123, 5125
ARRAY_BUFFER, ELEMENT_BUFFER = 34962, 34963

# ---------- буфер ----------
blob = bytearray()
views = []
accessors = []


def _pad():
    while len(blob) % 4:
        blob.append(0)


def add_view(data, target=None):
    _pad()
    off = len(blob)
    blob.extend(data)
    bv = BufferView(buffer=0, byteOffset=off, byteLength=len(data))
    if target:
        bv.target = target
    views.append(bv)
    return len(views) - 1


def add_acc(arr, ctype, atype, target=None, minmax=False):
    arr = np.ascontiguousarray(arr)
    if ctype == FLOAT:
        arr = arr.astype(np.float32)
    elif ctype == U16:
        arr = arr.astype(np.uint16)
    elif ctype == U32:
        arr = arr.astype(np.uint32)
    vi = add_view(arr.tobytes(), target)
    acc = Accessor(bufferView=vi, byteOffset=0, componentType=ctype,
                   count=len(arr), type=atype)
    if minmax:
        a2 = np.atleast_2d(arr.reshape(len(arr), -1)).astype(float)
        acc.min = a2.min(axis=0).tolist()
        acc.max = a2.max(axis=0).tolist()
    accessors.append(acc)
    return len(accessors) - 1


# ---------- геометрия ----------
class Geo:
    def __init__(self):
        self.pos, self.nrm, self.uv, self.idx = [], [], [], []
        self.j0, self.j1, self.w0 = [], [], []
        self.n = 0

    def add(self, pos, nrm, uv, tris, pair, w0):
        """pair=(j0,j1) — два сустава; w0 — вес j0 (вес j1 = 1-w0)."""
        pos = np.asarray(pos, float)
        k = len(pos)
        self.pos.append(pos)
        self.nrm.append(np.asarray(nrm, float))
        self.uv.append(np.asarray(uv, float))
        self.idx.append(np.asarray(tris, np.uint32).reshape(-1) + self.n)
        self.j0.append(np.full(k, pair[0], np.uint16))
        self.j1.append(np.full(k, pair[1], np.uint16))
        self.w0.append(np.broadcast_to(np.asarray(w0, float), (k,)).copy())
        self.n += k
        return self.n - k, k


def norm(v):
    v = np.asarray(v, float)
    n = np.linalg.norm(v, axis=-1, keepdims=True)
    return v / np.maximum(n, 1e-9)


def ellipsoid(c, r, nlat=18, nlon=26):
    c = np.asarray(c, float)
    r = np.asarray(r, float)
    pos, nrm, uv, tris = [], [], [], []
    for i in range(nlat + 1):
        th = math.pi * i / nlat
        for j in range(nlon + 1):
            ph = 2 * math.pi * j / nlon
            u = np.array([math.sin(th) * math.cos(ph), math.cos(th), math.sin(th) * math.sin(ph)])
            pos.append(c + r * u)
            nrm.append(norm(u / r))
            uv.append([j / nlon, i / nlat])
    for i in range(nlat):
        for j in range(nlon):
            a = i * (nlon + 1) + j
            b = a + nlon + 1
            tris += [a, b, a + 1, a + 1, b, b + 1]
    return pos, nrm, uv, tris


def tube(points, radii, nseg=14):
    pts = np.asarray(points, float)
    rad = np.asarray(radii, float)
    m = len(pts)
    pos, nrm, uv, tris = [], [], [], []
    ref = np.array([0.0, 1.0, 0.0])
    for k in range(m):
        a = pts[max(k - 1, 0)]
        b = pts[min(k + 1, m - 1)]
        t = norm(b - a)
        n0 = norm(np.cross(t, ref))
        if np.linalg.norm(n0) < 1e-6:
            n0 = np.array([1.0, 0, 0])
        bn = norm(np.cross(t, n0))
        for s in range(nseg + 1):
            ang = 2 * math.pi * s / nseg
            d = math.cos(ang) * n0 + math.sin(ang) * bn
            pos.append(pts[k] + rad[k] * d)
            nrm.append(d)
            uv.append([s / nseg, k / (m - 1)])
    for k in range(m - 1):
        for s in range(nseg):
            a = k * (nseg + 1) + s
            b = a + nseg + 1
            tris += [a, b, a + 1, a + 1, b, b + 1]
    return pos, nrm, uv, tris


def bez(p0, c, p1, n):
    out = []
    for t in np.linspace(0, 1, n):
        out.append((1 - t) ** 2 * p0 + 2 * (1 - t) * t * c + t * t * p1)
    return out


def arc_len(pts):
    d = [0.0]
    for a, b in zip(pts[:-1], pts[1:]):
        d.append(d[-1] + float(np.linalg.norm(b - a)))
    return np.array(d)


# ---------- скелет ----------
# узлы: 0 Slime(сцена) -> 1 root -> 2 body; 2 -> 3 shR -> 4 elR; 2 -> 5 shL -> 6 elL
# 7 — скиннутый меш (child сцены), 8 — глаза (child body)
BODY_C = np.array([0.0, 0.42, 0.0])
BODY_R = np.array([0.5, 0.42, 0.48])
HEAD = {
    'body': np.array([0.0, 0.0, 0.0]),
    'shR': np.array([0.34, 0.5, 0.0]),
    'elR': np.array([0.66, 0.44, 0.10]),
    'shL': np.array([-0.34, 0.5, 0.0]),
    'elL': np.array([-0.66, 0.44, 0.14]),
}
TIP_R = np.array([0.92, 0.36, 0.22])   # кисть с мечом
TIP_L = np.array([-0.92, 0.38, 0.34])  # кисть с луком
JOINT_ORDER = ['body', 'shR', 'elR', 'shL', 'elL']
JIDX = {k: i for i, k in enumerate(JOINT_ORDER)}
JNODE = {'body': 2, 'shR': 3, 'elR': 4, 'shL': 5, 'elL': 6}


def build_geo():
    g = Geo()
    # тело
    p, n, uv, t = ellipsoid(BODY_C, BODY_R, 22, 32)
    g.add(p, n, uv, t, (JIDX['body'],) * 2, 1.0)

    # юбка-лужица: кольцо от центра (внутри тела) к волнистому краю
    nth, nrho = 72, 6
    p, n, uv, t = [], [], [], []
    for i in range(nth + 1):
        th = 2 * math.pi * i / nth
        wob = 1 + 0.07 * math.sin(5 * th) + 0.04 * math.sin(3 * th + 1.0)
        for j in range(nrho + 1):
            rho = j / nrho
            rr = (0.30 + 0.36 * rho) * wob
            rr = rr * (1.0 if rho < 1 else 1.0)
            y = 0.012 + 0.10 * (1 - rho) ** 2
            # юбка лежит под телом и выходит за его контур
            x = rr * math.cos(th) * (1.0 + 0.10 * rho)
            z = rr * math.sin(th) * (0.96 + 0.1 * rho)
            p.append([x, y, z])
            nn = norm([0.0, 1.0, 0.0] if rho < 0.99 else [math.cos(th), 0.25, math.sin(th)])
            n.append(nn)
            uv.append([i / nth, rho])
    for i in range(nth):
        for j in range(nrho):
            a = i * (nrho + 1) + j
            b = a + nrho + 1
            t += [a, b, a + 1, a + 1, b, b + 1]
    g.add(p, n, uv, t, (JIDX['body'],) * 2, 1.0)

    # руки: трубка от плеча (внутри тела) до кисти; вес переходит на локоть
    def arm(sh, el, tip, side):
        s, e, tp = HEAD[sh], HEAD[el], tip
        mid_dn = np.array([0, -0.06, 0.0])
        seg1 = bez(s, (s + e) / 2 + mid_dn, e, 14)
        seg2 = bez(e, (e + tp) / 2 + np.array([0.0, -0.02, 0.0]), tp, 14)
        pts = seg1 + seg2[1:]
        L = arc_len(pts)
        L1 = L[len(seg1) - 1]  # длина до локтя
        # радиус: у плеча толще (уходит в тело), у кисти тоньше
        rad = []
        for k, sv in enumerate(L):
            f = sv / L[-1]
            rad.append(0.13 * (1 - f) + 0.052 * f if f < 0.4 else 0.058 * (1 - (f - 0.4) / 0.6) + 0.05 * (f - 0.4) / 0.6)
        rad = np.array(rad)
        pos, nrm, uv, tris = tube(pts, rad, 14)
        # вес: до локтя — плечо, после — локоть (с плавным переходом)
        jsh, jel = JIDX[sh], JIDX[el]
        w0 = []
        for sv in L:
            tl = np.clip((sv - (L1 - 0.10)) / 0.20, 0, 1)
            w0.append(1 - tl)  # вес плеча
        w0 = np.repeat(np.array(w0), 15)
        g.add(pos, nrm, uv, tris, (jsh, jel), w0)
        # кисть: сфера у конца, полностью на локоть
        p, n, uv, t = ellipsoid(tp, (0.075, 0.068, 0.075), 12, 16)
        g.add(p, n, uv, t, (jel, jel), 1.0)

    arm('shR', 'elR', TIP_R, 'R')
    arm('shL', 'elL', TIP_L, 'L')
    return g


def eye_texture():
    S = 256
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse((4, 4, S - 4, S - 4), fill=(255, 255, 255, 255), outline=(18, 12, 8, 255), width=10)
    base = (73, 196, 122)
    deep = (27, 74, 44)
    glow = (216, 255, 228)
    for r in range(96, 14, -4):
        t = (96 - r) / 82
        c = tuple(int(deep[i] + (base[i] - deep[i]) * min(1, t * 1.6)) for i in range(3))
        d.ellipse((128 - r, 128 - r, 128 + r, 128 + r), fill=c + (255,))
    d.ellipse((128 - 96, 128 - 98, 128 + 96, 128 + 98), outline=(18, 12, 8, 255), width=6)
    d.ellipse((128 - 30, 128 - 46, 128 + 30, 128 + 46), fill=(11, 13, 16, 255))
    d.ellipse((128 - 36, 128 - 14, 128 - 10, 128 + 14), fill=glow + (255,))
    d.ellipse((100 - 22, 104 - 26, 100 + 22, 104 + 26), fill=(255, 255, 255, 255))
    d.ellipse((152 - 10, 160 - 11, 152 + 10, 160 + 11), fill=(255, 255, 255, 255))
    # верхнее веко: жирная дуга по верхнему краю
    d.arc((4, 4, S - 4, S - 4), 200, 340, fill=(18, 12, 8, 255), width=14)
    buf = io.BytesIO()
    img.save(buf, format='PNG')
    return buf.getvalue()


def eyes_geo():
    """Два глаза одним мешем; морф blink закрывает вертикально к центру."""
    pos, nrm, uv, tris, blink = [], [], [], [], []
    for cx in (-0.20, 0.20):
        cy, cz = 0.50, 0.44
        sx, sy = 0.115, 0.135
        base = len(pos)
        pos.append([cx, cy, cz]); nrm.append([0, 0, 1]); uv.append([0.5, 0.5]); blink.append([0, 0, 0])
        nseg = 32
        for i in range(nseg):
            a = 2 * math.pi * i / nseg
            x = cx + sx * math.cos(a)
            y = cy + sy * math.sin(a)
            pos.append([x, y, cz])
            nrm.append([0, 0, 1])
            uv.append([0.5 + 0.5 * math.cos(a), 0.5 - 0.5 * math.sin(a)])
            blink.append([0, cy - y, 0])
        for i in range(nseg):
            tris += [base, base + 1 + i, base + 1 + (i + 1) % nseg]
    return pos, nrm, uv, tris, blink


# ---------- сборка glTF ----------
def main():
    g = build_geo()
    pos = np.concatenate(g.pos)
    nrm = np.concatenate(g.nrm)
    uvs = np.concatenate(g.uv)
    idx = np.concatenate(g.idx)
    j0 = np.concatenate(g.j0)
    j1 = np.concatenate(g.j1)
    w0 = np.concatenate(g.w0)

    # Для каждой вершины нужен один набор вершин: собираем по-сегментно
    # (разные меши уже в g.* — общий буфер с одним набором атрибутов).
    joints = np.stack([j0, j1, np.zeros_like(j0), np.zeros_like(j1)], axis=1).astype(np.uint16)
    weights = np.stack([w0, 1 - w0, np.zeros_like(w0), np.zeros_like(w0)], axis=1).astype(np.float32)

    a_pos = add_acc(pos, FLOAT, 'VEC3', ARRAY_BUFFER, minmax=True)
    a_nrm = add_acc(nrm, FLOAT, 'VEC3', ARRAY_BUFFER)
    a_uv = add_acc(uvs, FLOAT, 'VEC2', ARRAY_BUFFER)
    a_jnt = add_acc(joints, U16, 'VEC4', ARRAY_BUFFER)
    a_wgt = add_acc(weights, FLOAT, 'VEC4', ARRAY_BUFFER)
    a_idx = add_acc(idx, U32, 'SCALAR', ELEMENT_BUFFER)

    # обратные матрицы привязки: IBM = translate(-head)
    ibm = []
    for k in JOINT_ORDER:
        m = np.eye(4, dtype=np.float32)
        m[:3, 3] = -HEAD[k]
        ibm.append(m.T.copy())  # glTF column-major
    a_ibm = add_acc(np.stack(ibm), FLOAT, 'MAT4')

    body_mat = Material(name='SlimeBody', doubleSided=True,
                        pbrMetallicRoughness=PbrMetallicRoughness(
                            baseColorFactor=[0.31, 0.68, 0.42, 1.0],
                            metallicFactor=0.0, roughnessFactor=0.35))
    skirt_mat = Material(name='SlimeSkirt', doubleSided=True,
                         pbrMetallicRoughness=PbrMetallicRoughness(
                             baseColorFactor=[0.47, 0.84, 0.55, 1.0],
                             metallicFactor=0.0, roughnessFactor=0.25))
    arm_mat = Material(name='SlimeArm', doubleSided=True,
                       pbrMetallicRoughness=PbrMetallicRoughness(
                           baseColorFactor=[0.27, 0.6, 0.37, 1.0],
                           metallicFactor=0.0, roughnessFactor=0.35))
    eye_mat = Material(name='SlimeEyes', doubleSided=True,
                       pbrMetallicRoughness=PbrMetallicRoughness(
                           baseColorTexture=TextureInfo(index=0),
                           baseColorFactor=[1, 1, 1, 1],
                           metallicFactor=0.0, roughnessFactor=0.2))

    # примитивы скиннутого меша: тело, юбка, руки (порядок как в g.add)
    # g.add сохраняет порядок; прим. делим по диапазонам вершин и индексов
    prims = []
    cursor_idx = 0
    seg_meta = []
    # пересчитываем диапазоны индексов на основе того, как add() их клал
    tri_counts = [len(x) for x in g.idx]
    mats = [body_mat, skirt_mat, arm_mat, arm_mat, arm_mat, arm_mat]
    # порядок в build_geo: тело, юбка, (рука R: трубка, кисть), (рука L: трубка, кисть)
    for i, tc in enumerate(tri_counts):
        seg_meta.append((cursor_idx, tc))
        cursor_idx += tc
    for (start, cnt), mat in zip(seg_meta, mats):
        ia = add_acc(idx[start:start + cnt], U32, 'SCALAR', ELEMENT_BUFFER)
        prims.append(Primitive(attributes=Attributes(POSITION=a_pos, NORMAL=a_nrm,
                                                    TEXCOORD_0=a_uv, JOINTS_0=a_jnt,
                                                    WEIGHTS_0=a_wgt),
                               indices=ia, material=None, mode=4))
    # материалы назначаем позже (список materials ниже), здесь — индекс
    # пересоздаём prims с материалом
    # (материалы: 0 body, 1 skirt, 2 arm)
    mat_idx = [0, 1, 2, 2, 2, 2]
    for p, mi in zip(prims, mat_idx):
        p.material = mi

    materials = [body_mat, skirt_mat, arm_mat, eye_mat]
    # глаза
    ep, en, eu, et, eb = eyes_geo()
    e_pos = add_acc(np.array(ep), FLOAT, 'VEC3', ARRAY_BUFFER, minmax=True)
    e_nrm = add_acc(np.array(en), FLOAT, 'VEC3', ARRAY_BUFFER)
    e_uv = add_acc(np.array(eu), FLOAT, 'VEC2', ARRAY_BUFFER)
    e_idx = add_acc(np.array(et, np.uint32), U32, 'SCALAR', ELEMENT_BUFFER)
    e_blink = add_acc(np.array(eb), FLOAT, 'VEC3', ARRAY_BUFFER, minmax=True)
    eye_prim = Primitive(attributes=Attributes(POSITION=e_pos, NORMAL=e_nrm, TEXCOORD_0=e_uv),
                         indices=e_idx, material=3, mode=4, targets=[{'POSITION': e_blink}])

    # текстура глаза
    png = eye_texture()
    _pad()
    tex_view = add_view(png)
    images = [GImage(bufferView=tex_view, mimeType='image/png')]
    textures = [Texture(source=0)]

    meshes = [
        Mesh(name='SlimeBodyMesh', primitives=prims),
        Mesh(name='SlimeEyes', primitives=[eye_prim], weights=[0.0]),
    ]

    # узлы
    def jt(name, parent_name):
        if parent_name is None:
            return HEAD[name]
        return HEAD[name] - HEAD[parent_name]

    nodes = [
        Node(name='Slime', children=[1, 7]),
        Node(name='root', children=[2]),
        Node(name='body', children=[3, 5, 8], translation=[0, 0, 0]),
        Node(name='shoulderR', children=[4], translation=list(jt('shR', 'body'))),
        Node(name='elbowR', translation=list(jt('elR', 'shR'))),
        Node(name='shoulderL', children=[6], translation=list(jt('shL', 'body'))),
        Node(name='elbowL', translation=list(jt('elL', 'shL'))),
        Node(name='SlimeSkin', mesh=0, skin=0),
        Node(name='Eyes', mesh=1),
    ]

    skin = Skin(name='SlimeRig', joints=[2, 3, 4, 5, 6],
                inverseBindMatrices=a_ibm, skeleton=2)

    # анимации
    def f32(a):
        return np.asarray(a, np.float32)

    def axis_quat(ax, ang):
        ax = np.asarray(ax, float)
        ax = ax / np.linalg.norm(ax)
        s = math.sin(ang / 2)
        return [ax[0] * s, ax[1] * s, ax[2] * s, math.cos(ang / 2)]

    anims = []

    def build_anim(name, duration, n, channels):
        times = np.linspace(0, duration, n + 1, dtype=np.float32)
        t_acc = add_acc(times, FLOAT, 'SCALAR', minmax=True)
        chans, samps = [], []
        for node, path, fn, ncomp in channels:
            vals = []
            for tv in times:
                vals.append(fn(float(tv)))
            vals = np.asarray(vals, np.float32).reshape(len(times), ncomp)
            out = add_acc(vals, FLOAT, {1: 'SCALAR', 3: 'VEC3', 4: 'VEC4'}[ncomp])
            samps.append(AnimationSampler(input=t_acc, output=out, interpolation='LINEAR'))
            chans.append(AnimationChannel(sampler=len(samps) - 1,
                                          target=AnimationChannelTarget(node=node, path=path)))
        anims.append(Animation(name=name, channels=chans, samplers=samps))

    T_IDLE = 2.0

    def sinf(t, ph=0.0):
        return math.sin(2 * math.pi * t / T_IDLE + ph)

    def blink(t):
        return max(0.0, 1 - abs(t - 1.55) / 0.09)

    build_anim('idle', T_IDLE, 32, [
        (2, 'translation', lambda t: [0, 0.012 * sinf(t), 0], 3),
        (2, 'scale', lambda t: [1 - 0.025 * sinf(t), 1 + 0.035 * sinf(t), 1 - 0.025 * sinf(t)], 3),
        (3, 'rotation', lambda t: axis_quat([0, 0, 1], 0.07 * sinf(t, 0.6)), 4),
        (5, 'rotation', lambda t: axis_quat([0, 0, 1], -0.07 * sinf(t, 0.6)), 4),
        (8, 'weights', lambda t: [blink(t)], 1),
    ])

    T_DRAW = 1.0
    def draw_t(t):
        return min(1.0, t / 0.5)  # 0..1 за полсекунды, потом держим

    build_anim('draw', T_DRAW, 16, [
        (3, 'rotation', lambda t: axis_quat([0, 1, 0], 0.55 * draw_t(t)), 4),
        (4, 'rotation', lambda t: axis_quat([0, 1, 0], -0.45 * draw_t(t)), 4),
        (5, 'rotation', lambda t: axis_quat([0, 1, 0], -0.05 * draw_t(t)), 4),
    ])

    T_SW = 0.6
    def swing_f(t):
        return math.sin(math.pi * min(1.0, t / T_SW))

    build_anim('swing', T_SW, 12, [
        (3, 'rotation', lambda t: axis_quat([0, 0, 1], -1.0 * swing_f(t)), 4),
        (4, 'rotation', lambda t: axis_quat([0, 0, 1], -0.5 * swing_f(t)), 4),
    ])

    gltf = GLTF2(
        asset=Asset(version='2.0', generator='scripts/make_slime_glb.py'),
        scene=0,
        scenes=[Scene(nodes=[0])],
        nodes=nodes,
        meshes=meshes,
        skins=[skin],
        materials=materials,
        textures=textures,
        images=images,
        accessors=accessors,
        bufferViews=views,
        buffers=[Buffer(byteLength=len(blob) + ((-len(blob)) % 4))],
        animations=anims,
    )
    gltf.set_binary_blob(bytes(blob))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    gltf.save_binary(OUT)
    print('wrote', OUT, len(blob), 'bytes')


if __name__ == '__main__':
    main()
