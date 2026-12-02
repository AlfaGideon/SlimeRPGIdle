import sys, numpy as np
from PIL import Image, ImageFilter
from collections import deque

def key(path, out, size=512):
    im = Image.open(path).convert('RGB')
    a = np.asarray(im).astype(np.int16)
    R, G, B = a[:,:,0], a[:,:,1], a[:,:,2]
    # «розовость» пикселя: красный и синий высокие, зелёный низкий
    pinkish = (R > 130) & (B > 130) & (G < 135) & ((R + B) - 2 * G > 110)
    # заливка от краёв: убираем только связанный с краем фон
    h, w = pinkish.shape
    bg = np.zeros((h, w), bool)
    dq = deque()
    for x in range(w):
        for y in (0, h-1):
            if pinkish[y, x] and not bg[y, x]:
                bg[y, x] = True; dq.append((y, x))
    for y in range(h):
        for x in (0, w-1):
            if pinkish[y, x] and not bg[y, x]:
                bg[y, x] = True; dq.append((y, x))
    while dq:
        y, x = dq.popleft()
        for dy, dx in ((1,0),(-1,0),(0,1),(0,-1)):
            yy, xx = y+dy, x+dx
            if 0 <= yy < h and 0 <= xx < w and pinkish[yy, xx] and not bg[yy, xx]:
                bg[yy, xx] = True; dq.append((yy, xx))
    # дырки внутри предмета: любой «ядрёный» розовый — тоже фон
    strong = (R > 190) & (B > 190) & (G < 130)
    bg = bg | strong
    alpha = np.where(bg, 0, 255).astype(np.uint8)
    # мягкий край
    am = Image.fromarray(alpha).filter(ImageFilter.GaussianBlur(1.0))
    rgba = np.dstack([a.astype(np.uint8), np.asarray(am)])
    # despill: на краях убираем малиновый ореол
    loose = (R > 110) & (B > 110) & (G < 160) & (~bg) & (np.asarray(am) < 252)
    for c in (0, 2):
        ch = rgba[:,:,c].astype(np.int16)
        ch[loose] = np.minimum(ch[loose], G[loose] + 18)
        rgba[:,:,c] = np.clip(ch, 0, 255).astype(np.uint8)
    im2 = Image.fromarray(rgba, 'RGBA')
    bbox = im2.split()[3].getbbox()
    if bbox:
        im2 = im2.crop(bbox)
    W, H = im2.size
    s = max(W, H)
    canvas = Image.new('RGBA', (s, s), (0,0,0,0))
    canvas.paste(im2, ((s - W)//2, (s - H)//2))
    canvas = canvas.resize((size, size), Image.LANCZOS)
    canvas.save(out)
    return canvas

import os
os.makedirs('public/items', exist_ok=True)
jobs = [
    ('.tmp/items/raw/cap-neon.png', 'public/items/cap-neon.png'),
    ('.tmp/items/raw/eyes-neon.png', 'public/items/eyes-neon.png'),
    ('.tmp/items/raw/hand-neon.png', 'public/items/hand-neon.png'),
    ('.tmp/items/raw/skirt-neon.png', 'public/items/skirt-neon.png'),
]
for src, dst in jobs:
    if not os.path.exists(src):
        print('нет', src); continue
    key(src, dst)
    key(src, dst.replace('.png', '-skin.png'))
    print('ok', dst)
