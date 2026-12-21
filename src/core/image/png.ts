/**
 * Small dependency-light PNG helpers for review sheets.
 *
 * The core preview renderer already produces PNG bytes; composing those
 * images into a multi-view sheet should not require a browser, a native image
 * library or a second renderer. This module decodes 8-bit photographic PNGs
 * (the subset emitted by Sculta), composites them, and writes a valid PNG.
 */

import { unzlibSync, zlibSync } from 'fflate';
import { Tim3dError } from '../errors.js';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}

export interface PngImage {
  width: number;
  height: number;
  /** Straight RGBA, one byte per channel. */
  rgba: Uint8Array;
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function readU32(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset]! << 24) | (bytes[offset + 1]! << 16) | (bytes[offset + 2]! << 8) | bytes[offset + 3]!) >>> 0
  );
}

function writeU32(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = (value >>> 24) & 0xff;
  bytes[offset + 1] = (value >>> 16) & 0xff;
  bytes[offset + 2] = (value >>> 8) & 0xff;
  bytes[offset + 3] = value & 0xff;
}

function concatBytes(chunks: readonly Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

interface PngChunkRange {
  type: string;
  start: number;
  dataStart: number;
  dataEnd: number;
  end: number;
}

function pngChunkRanges(bytes: Uint8Array): PngChunkRange[] {
  if (bytes.length < 8 || PNG_SIGNATURE.some((value, index) => bytes[index] !== value)) {
    throw new Tim3dError('Invalid PNG: missing signature');
  }
  const chunks: PngChunkRange[] = [];
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = readU32(bytes, offset);
    if (offset + 12 + length > bytes.length) throw new Tim3dError('Invalid PNG: truncated chunk');
    const type = String.fromCharCode(
      bytes[offset + 4]!,
      bytes[offset + 5]!,
      bytes[offset + 6]!,
      bytes[offset + 7]!,
    );
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    chunks.push({ type, start: offset, dataStart, dataEnd, end: dataEnd + 4 });
    offset = dataEnd + 4;
    if (type === 'IEND') break;
  }
  return chunks;
}

function latin1FromBytes(bytes: Uint8Array, start: number, end: number): string {
  let value = '';
  for (let index = start; index < end; index++) value += String.fromCharCode(bytes[index]!);
  return value;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  writeU32(chunk, 0, data.length);
  for (let i = 0; i < 4; i++) chunk[4 + i] = type.charCodeAt(i);
  chunk.set(data, 8);
  writeU32(chunk, 8 + data.length, crc32(chunk.subarray(4, 8 + data.length)));
  return chunk;
}

/** Read a PNG `tEXt` chunk by keyword. */
export function readPngTextChunk(bytes: Uint8Array, keyword: string): string | undefined {
  for (const chunk of pngChunkRanges(bytes)) {
    if (chunk.type !== 'tEXt') continue;
    let separator = -1;
    for (let index = chunk.dataStart; index < chunk.dataEnd; index++) {
      if (bytes[index] === 0) {
        separator = index;
        break;
      }
    }
    if (separator < 0) continue;
    if (latin1FromBytes(bytes, chunk.dataStart, separator) === keyword) {
      return latin1FromBytes(bytes, separator + 1, chunk.dataEnd);
    }
  }
  return undefined;
}

/** Insert or replace a PNG `tEXt` chunk, keeping the image chunks untouched. */
export function addPngTextChunk(bytes: Uint8Array, keyword: string, text: string): Uint8Array {
  if (keyword.length < 1 || keyword.length > 79) throw new Tim3dError('PNG text keyword must be 1-79 characters');
  for (let index = 0; index < keyword.length; index++) {
    const code = keyword.charCodeAt(index);
    if (code < 32 || code > 126) throw new Tim3dError('PNG text keyword must be ASCII');
  }
  for (let index = 0; index < text.length; index++) {
    if (text.charCodeAt(index) > 255) throw new Tim3dError('PNG tEXt values must be Latin-1');
  }
  const data = new Uint8Array(keyword.length + 1 + text.length);
  for (let index = 0; index < keyword.length; index++) data[index] = keyword.charCodeAt(index);
  data[keyword.length] = 0;
  for (let index = 0; index < text.length; index++) data[keyword.length + 1 + index] = text.charCodeAt(index);
  const replacement = makePngChunk('tEXt', data);
  const chunks = pngChunkRanges(bytes);
  const parts: Uint8Array[] = [Uint8Array.from(PNG_SIGNATURE)];
  let inserted = false;
  for (const chunk of chunks) {
    if (chunk.type === 'tEXt') {
      let separator = -1;
      for (let index = chunk.dataStart; index < chunk.dataEnd; index++) {
        if (bytes[index] === 0) {
          separator = index;
          break;
        }
      }
      if (separator >= 0 && latin1FromBytes(bytes, chunk.dataStart, separator) === keyword) continue;
    }
    if (!inserted && chunk.type === 'IDAT') {
      parts.push(replacement);
      inserted = true;
    }
    parts.push(bytes.subarray(chunk.start, chunk.end));
  }
  if (!inserted) parts.push(replacement);
  return concatBytes(parts);
}

function paeth(left: number, up: number, upLeft: number): number {
  const p = left + up - upLeft;
  const pa = Math.abs(p - left);
  const pb = Math.abs(p - up);
  const pc = Math.abs(p - upLeft);
  return pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
}

function channelCount(colorType: number): number {
  switch (colorType) {
    case 0:
    case 4:
      return 1;
    case 2:
      return 3;
    case 6:
      return 4;
    default:
      throw new Tim3dError(`Unsupported PNG color type ${colorType}; expected 8-bit grayscale, RGB or RGBA`);
  }
}

/** Decode the 8-bit, non-interlaced PNG subset used by the preview renderer. */
export function decodePng(bytes: Uint8Array): PngImage {
  if (bytes.length < 8 || PNG_SIGNATURE.some((value, index) => bytes[index] !== value)) {
    throw new Tim3dError('Invalid PNG: missing signature');
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let colorType = -1;
  let bitDepth = 0;
  let interlace = 0;
  const idat: Uint8Array[] = [];
  while (offset + 12 <= bytes.length) {
    const length = readU32(bytes, offset);
    if (offset + 12 + length > bytes.length) throw new Tim3dError('Invalid PNG: truncated chunk');
    const type = String.fromCharCode(
      bytes[offset + 4]!,
      bytes[offset + 5]!,
      bytes[offset + 6]!,
      bytes[offset + 7]!,
    );
    const dataStart = offset + 8;
    if (type === 'IHDR') {
      if (length < 13) throw new Tim3dError('Invalid PNG: truncated IHDR');
      width = readU32(bytes, dataStart);
      height = readU32(bytes, dataStart + 4);
      bitDepth = bytes[dataStart + 8]!;
      colorType = bytes[dataStart + 9]!;
      if (bytes[dataStart + 10] !== 0 || bytes[dataStart + 11] !== 0 || bytes[dataStart + 12] !== 0) {
        throw new Tim3dError('Unsupported PNG: compression, filter and interlace must all be standard values');
      }
      interlace = bytes[dataStart + 12]!;
    } else if (type === 'IDAT') {
      idat.push(bytes.subarray(dataStart, dataStart + length));
    } else if (type === 'IEND') {
      break;
    }
    offset = dataStart + length + 4;
  }
  if (!width || !height) throw new Tim3dError('Invalid PNG: missing IHDR dimensions');
  if (bitDepth !== 8) throw new Tim3dError(`Unsupported PNG bit depth ${bitDepth}; only 8-bit images are supported`);
  if (interlace !== 0) throw new Tim3dError('Unsupported PNG: interlaced images are not supported');
  const channels = channelCount(colorType);
  if (idat.length === 0) throw new Tim3dError('Invalid PNG: missing IDAT');
  let raw: Uint8Array;
  try {
    raw = unzlibSync(concatBytes(idat));
  } catch (error) {
    throw new Tim3dError(`Invalid PNG: cannot decompress pixels (${error instanceof Error ? error.message : String(error)})`);
  }
  const rowBytes = width * channels;
  const expected = (rowBytes + 1) * height;
  if (raw.length < expected) {
    throw new Tim3dError(`Invalid PNG: decompressed pixel data is ${raw.length} bytes, expected ${expected}`);
  }
  const pixels = new Uint8Array(rowBytes * height);
  for (let y = 0; y < height; y++) {
    const source = y * (rowBytes + 1);
    const filter = raw[source]!;
    if (filter > 4) throw new Tim3dError(`Invalid PNG: unknown row filter ${filter}`);
    const row = y * rowBytes;
    for (let x = 0; x < rowBytes; x++) {
      const left = x >= channels ? pixels[row + x - channels]! : 0;
      const up = y > 0 ? pixels[row - rowBytes + x]! : 0;
      const upLeft = y > 0 && x >= channels ? pixels[row - rowBytes + x - channels]! : 0;
      let value = raw[source + 1 + x]!;
      if (filter === 1) value += left;
      else if (filter === 2) value += up;
      else if (filter === 3) value += (left + up) >> 1;
      else if (filter === 4) value += paeth(left, up, upLeft);
      pixels[row + x] = value & 0xff;
    }
  }
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0, pixel = 0; pixel < width * height; pixel++) {
    const offsetRgb = pixel * channels;
    if (colorType === 0 || colorType === 4) {
      const gray = pixels[offsetRgb]!;
      rgba[i++] = gray;
      rgba[i++] = gray;
      rgba[i++] = gray;
      rgba[i++] = colorType === 4 ? pixels[offsetRgb + 1]! : 255;
    } else if (colorType === 2) {
      rgba[i++] = pixels[offsetRgb]!;
      rgba[i++] = pixels[offsetRgb + 1]!;
      rgba[i++] = pixels[offsetRgb + 2]!;
      rgba[i++] = 255;
    } else {
      rgba[i++] = pixels[offsetRgb]!;
      rgba[i++] = pixels[offsetRgb + 1]!;
      rgba[i++] = pixels[offsetRgb + 2]!;
      rgba[i++] = pixels[offsetRgb + 3]!;
    }
  }
  return { width, height, rgba };
}

/** Encode straight RGBA pixels as an 8-bit PNG. Set `alpha` false for opaque RGB. */
export function encodePng(image: PngImage, options: { alpha?: boolean } = {}): Uint8Array {
  const { width, height, rgba } = image;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Tim3dError('PNG width and height must be positive integers');
  }
  if (rgba.length !== width * height * 4) {
    throw new Tim3dError(`PNG pixel buffer has ${rgba.length} bytes, expected ${width * height * 4}`);
  }
  const alpha = options.alpha === true;
  const channels = alpha ? 4 : 3;
  const colorType = alpha ? 6 : 2;
  const rowBytes = width * channels;
  const raw = new Uint8Array((rowBytes + 1) * height);
  for (let y = 0; y < height; y++) {
    const source = y * width * 4;
    const target = y * (rowBytes + 1);
    raw[target] = 1;
    for (let x = 0; x < width; x++) {
      for (let channel = 0; channel < channels; channel++) {
        const left = x > 0 ? rgba[source + (x - 1) * 4 + channel]! : 0;
        raw[target + 1 + x * channels + channel] = (rgba[source + x * 4 + channel]! - left) & 0xff;
      }
    }
  }
  let compressed: Uint8Array;
  try {
    compressed = zlibSync(raw);
  } catch (error) {
    throw new Tim3dError(`PNG compression failed (${error instanceof Error ? error.message : String(error)})`);
  }
  const chunks: Uint8Array[] = [];
  const pushChunk = (type: string, data: Uint8Array): void => {
    const chunk = new Uint8Array(12 + data.length);
    writeU32(chunk, 0, data.length);
    for (let i = 0; i < 4; i++) chunk[4 + i] = type.charCodeAt(i);
    chunk.set(data, 8);
    writeU32(chunk, 8 + data.length, crc32(chunk.subarray(4, 8 + data.length)));
    chunks.push(chunk);
  };
  const ihdr = new Uint8Array(13);
  writeU32(ihdr, 0, width);
  writeU32(ihdr, 4, height);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  pushChunk('IHDR', ihdr);
  pushChunk('IDAT', compressed);
  pushChunk('IEND', new Uint8Array(0));
  return concatBytes([Uint8Array.from(PNG_SIGNATURE), ...chunks]);
}

/** Compose equal-sized PNG panels into a row-major grid. */
export function composePngGrid(
  panels: readonly Uint8Array[],
  columns: number,
  options: { alpha?: boolean } = {},
): Uint8Array {
  if (!Number.isInteger(columns) || columns <= 0) throw new Tim3dError('PNG grid needs a positive column count');
  if (panels.length === 0 || panels.length % columns !== 0) {
    throw new Tim3dError('PNG grid needs a non-empty rectangular set of panels');
  }
  const images = panels.map(decodePng);
  const width = images[0]!.width;
  const height = images[0]!.height;
  for (const image of images) {
    if (image.width !== width || image.height !== height) {
      throw new Tim3dError('PNG grid panels must have identical dimensions');
    }
  }
  const rows = images.length / columns;
  const outWidth = width * columns;
  const outHeight = height * rows;
  const rgba = new Uint8Array(outWidth * outHeight * 4);
  for (let index = 0; index < images.length; index++) {
    const image = images[index]!;
    const column = index % columns;
    const row = Math.floor(index / columns);
    for (let y = 0; y < height; y++) {
      rgba.set(
        image.rgba.subarray(y * width * 4, (y + 1) * width * 4),
        ((row * height + y) * outWidth + column * width) * 4,
      );
    }
  }
  return encodePng({ width: outWidth, height: outHeight, rgba }, { alpha: options.alpha === true });
}
