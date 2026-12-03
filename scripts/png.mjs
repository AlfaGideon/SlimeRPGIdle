// Минимальный декодер PNG для проверок кита: без интерлейса, палитра и 8-битные каналы.
// Никаких зависимостей — только zlib из node. Возвращает { width, height, rgba }.
import zlib from 'node:zlib';

const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

export function decodePng(buf) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i += 1) {
    if (buf[i] !== sig[i]) throw new Error('не PNG');
  }
  let off = 8;
  let width = 0;
  let height = 0;
  let depth = 0;
  let colorType = 0;
  let interlace = 0;
  let palette = null;
  let trns = null;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      depth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'PLTE') {
      palette = data;
    } else if (type === 'tRNS') {
      trns = data;
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    off += 12 + len;
  }
  if (interlace) throw new Error('интерлейс не поддерживается');
  const ch = CHANNELS[colorType];
  if (!ch) throw new Error(`тип цвета ${colorType} не поддерживается`);
  if (colorType !== 3 && depth !== 8) throw new Error(`глубина ${depth} не поддерживается`);

  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bitsPerPixel = ch * depth;
  const stride = Math.ceil((width * bitsPerPixel) / 8);
  const bpp = Math.max(1, bitsPerPixel >> 3); // для фильтров: байт на пиксель

  const out = Buffer.alloc(width * height * 4);
  let prev = new Uint8Array(stride);
  let p = 0;
  const line = new Uint8Array(stride + 1);
  for (let y = 0; y < height; y += 1) {
    for (let i = 0; i <= stride; i += 1) line[i] = raw[p + i];
    p += stride + 1;
    const filter = line[0];
    const cur = line.subarray(1);
    for (let i = 0; i < stride; i += 1) {
      const a = i >= bpp ? cur[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let v = cur[i];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const pp = a + b - c;
        const pa = Math.abs(pp - a);
        const pb = Math.abs(pp - b);
        const pc = Math.abs(pp - c);
        v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
      }
      cur[i] = v & 0xff;
    }
    for (let x = 0; x < width; x += 1) {
      const o = (y * width + x) * 4;
      if (colorType === 3) {
        const bit = x * depth;
        const byte = cur[bit >> 3];
        const shift = 8 - depth - (bit & 7);
        const idx = (byte >> shift) & ((1 << depth) - 1);
        out[o] = palette[idx * 3];
        out[o + 1] = palette[idx * 3 + 1];
        out[o + 2] = palette[idx * 3 + 2];
        out[o + 3] = trns && idx < trns.length ? trns[idx] : 255; // tRNS: альфа по индексу палитры
        continue;
      }
      const s = x * ch;
      if (ch === 4) {
        out[o] = cur[s];
        out[o + 1] = cur[s + 1];
        out[o + 2] = cur[s + 2];
        out[o + 3] = cur[s + 3];
      } else if (ch === 3) {
        out[o] = cur[s];
        out[o + 1] = cur[s + 1];
        out[o + 2] = cur[s + 2];
        out[o + 3] = 255;
      } else if (ch === 1) {
        out[o] = out[o + 1] = out[o + 2] = cur[s];
        out[o + 3] = 255;
      } else {
        out[o] = out[o + 1] = out[o + 2] = cur[s];
        out[o + 3] = cur[s + 1];
      }
    }
    prev = Uint8Array.from(cur); // копия: `line` переиспользуется под следующую строку
  }
  return { width, height, rgba: out };
}

// Альфа в точке (доля 0..1 по сторонам).
export function alphaAt(img, fx, fy) {
  const x = Math.min(img.width - 1, Math.max(0, Math.round(fx * (img.width - 1))));
  const y = Math.min(img.height - 1, Math.max(0, Math.round(fy * (img.height - 1))));
  return img.rgba[(y * img.width + x) * 4 + 3] / 255;
}
