import test from 'node:test';
import assert from 'node:assert/strict';
import { writeGlb, type GlbMaterial, type GlbOutPart } from '../src/core/geometry/glb.js';
import {
  buildPovScene,
  DEFAULT_POV_OPTIONS,
  resolvePovOptions,
  type PovExportOptions,
} from '../src/core/export/povray.js';

interface TriangleOptions {
  positions?: Float32Array;
  normals?: Float32Array;
  material?: GlbMaterial | null;
  partName?: string;
}

function triangleMaterial(overrides: Partial<GlbMaterial> = {}): GlbMaterial {
  return {
    name: 'triangle_mat',
    color: [0.5, 0.25, 0.125, 1],
    metallic: 0.2,
    roughness: 0.4,
    alphaMode: 'OPAQUE',
    doubleSided: false,
    ...overrides,
  };
}

function triangleGlb(options: TriangleOptions = {}): Uint8Array {
  const positions = options.positions ?? new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const normals = options.normals ?? new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const material = options.material === undefined ? triangleMaterial() : options.material;
  const part: GlbOutPart = {
    name: options.partName ?? 'tri',
    primitives: [{ positions, normals, indices: new Uint32Array([0, 1, 2]), material }],
  };
  return writeGlb([part]);
}

const CUBE_POSITIONS = new Float32Array([
  0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0,
  0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1,
]);

const CUBE_INDICES = new Uint32Array([
  0, 3, 2, 0, 2, 1,
  4, 5, 6, 4, 6, 7,
  0, 1, 5, 0, 5, 4,
  3, 7, 6, 3, 6, 2,
  0, 4, 7, 0, 7, 3,
  1, 2, 6, 1, 6, 5,
]);

function cubeNormals(): Float32Array {
  const normals = new Float32Array(CUBE_POSITIONS.length);
  for (let i = 0; i < CUBE_POSITIONS.length; i += 3) {
    const x = CUBE_POSITIONS[i] - 0.5;
    const y = CUBE_POSITIONS[i + 1] - 0.5;
    const z = CUBE_POSITIONS[i + 2] - 0.5;
    const len = Math.hypot(x, y, z) || 1;
    normals[i] = x / len;
    normals[i + 1] = y / len;
    normals[i + 2] = z / len;
  }
  return normals;
}

function cubeGlb(material: GlbMaterial): Uint8Array {
  return writeGlb([{
    name: 'closed_cube',
    primitives: [{
      positions: CUBE_POSITIONS,
      normals: cubeNormals(),
      indices: CUBE_INDICES,
      material,
    }],
  }]);
}

function decode(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

interface SplitGlb {
  json: Record<string, any>;
  bin: Uint8Array;
}

function splitGlb(bytes: Uint8Array): SplitGlb {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks: Record<number, Uint8Array> = {};
  let offset = 12;
  while (offset + 8 <= bytes.byteLength) {
    const length = view.getUint32(offset, true);
    const type = view.getUint32(offset + 4, true);
    const start = offset + 8;
    chunks[type] = bytes.subarray(start, start + length);
    offset = start + length;
  }
  const jsonText = new TextDecoder().decode(chunks[0x4e4f534a]).trim();
  return { json: JSON.parse(jsonText) as Record<string, any>, bin: chunks[0x004e4942] };
}

function packGlb(json: Record<string, any>, bin: Uint8Array): Uint8Array {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(json));
  const jsonPad = (4 - (jsonBytes.byteLength % 4)) % 4;
  const jsonChunk = new Uint8Array(jsonBytes.byteLength + jsonPad);
  jsonChunk.set(jsonBytes);
  jsonChunk.fill(0x20, jsonBytes.byteLength);
  const binPad = (4 - (bin.byteLength % 4)) % 4;
  const binChunk = new Uint8Array(bin.byteLength + binPad);
  binChunk.set(bin);
  const total = 12 + 8 + jsonChunk.byteLength + 8 + binChunk.byteLength;
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, total, true);
  view.setUint32(12, jsonChunk.byteLength, true);
  view.setUint32(16, 0x4e4f534a, true);
  out.set(jsonChunk, 20);
  const binHeader = 20 + jsonChunk.byteLength;
  view.setUint32(binHeader, binChunk.byteLength, true);
  view.setUint32(binHeader + 4, 0x004e4942, true);
  out.set(binChunk, binHeader + 8);
  return out;
}

function instancedTriangleGlb(source: Uint8Array): Uint8Array {
  const { json, bin } = splitGlb(source);
  const meshIndex = Number(json.nodes[0].mesh);
  json.nodes = [
    {
      name: 'inst-a',
      children: [2],
      matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 0, 0, 1],
    },
    {
      name: 'inst-b',
      children: [2],
      translation: [0, 20, 0],
      scale: [2, 2, 2],
    },
    {
      name: 'tri',
      mesh: meshIndex,
    },
  ];
  json.scenes = [{ name: 'instances', nodes: [0, 1] }];
  json.scene = 0;
  return packGlb(json, bin);
}

test('emits POV-Ray 3.8 mesh2 with safe, path-free provenance', () => {
  const glb = triangleGlb();
  const result = buildPovScene(glb, {}, { sourceLabel: 'Unit Test Vessel · rev 2' });
  const sdl = decode(result.bytes);

  assert.ok(result.bytes instanceof Uint8Array);
  assert.match(sdl, /^#version 3\.8;$/m);
  assert.match(sdl, /mesh2 \{/);
  assert.match(sdl, /vertex_vectors \{/);
  assert.match(sdl, /normal_vectors \{/);
  assert.match(sdl, /face_indices \{/);
  assert.match(sdl, /normal_indices \{/);
  assert.match(sdl, /material "triangle_mat"/);
  assert.match(sdl, /\/\/ Source: Unit Test Vessel · rev 2/);
  assert.match(sdl, /\/\/ Camera: fov 32°, azimuth 38°, elevation 22°/);

  assert.equal(result.stats.kind, 't3s2pov');
  assert.equal(result.stats.sourceLabel, 'Unit Test Vessel · rev 2');
  assert.equal(result.stats.sourceBytes, glb.byteLength);
  assert.equal(result.stats.export.parts, 1);
  assert.equal(result.stats.export.triangles, 1);
  assert.equal(result.stats.export.vertices, 3);
  assert.equal('source' in result.stats, false);
  assert.equal(sdl.includes(process.cwd()), false);
  assert.equal(JSON.stringify(result.stats).includes(process.cwd()), false);
});

test('honours floor, radiosity, colors, rig, extra lights and camera dimensions', () => {
  const tall = triangleGlb({
    positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 10, 0]),
  });
  const landscape = buildPovScene(tall, { width: 1600, height: 1000 });
  const portrait = buildPovScene(tall, { width: 500, height: 1000 });
  assert.notEqual(landscape.stats.camera.distance, portrait.stats.camera.distance);
  assert.equal(landscape.stats.options.width, 1600);
  assert.equal(portrait.stats.options.height, 1000);

  const result = buildPovScene(tall, {
    width: 800,
    height: 400,
    floor: false,
    radiosity: false,
    rigScale: 2,
    background: '#ff0000,#00ff00',
    floorColor: '#0000ff',
    extraLights: [{ x: -0.5, y: 1.2, z: 0.3, r: 0.9, g: 0.6, b: 0.3 }],
    fov: 40,
    azimuth: 20,
    elevation: 15,
    margin: 1.5,
    quality: 'final',
  });
  const sdl = decode(result.bytes);

  assert.doesNotMatch(sdl, /plane \{/);
  assert.doesNotMatch(sdl, /radiosity \{/);
  assert.match(sdl, /\[0\.00 rgb <0, 1, 0>\]/);
  assert.match(sdl, /\[0\.50 rgb <0\.5, 0\.5, 0>\]/);
  assert.match(sdl, /\[1\.00 rgb <1, 0, 0>\]/);
  assert.match(sdl, /color rgb <0\.78, 0\.741, 0\.6864>/);
  assert.match(sdl, /light_source \{\n  <-0\.5, 1\.2, 0\.3>\n  color rgb <0\.9, 0\.6, 0\.3>\n\}/);
  assert.match(sdl, /\/\/ Camera: fov 40°, azimuth 20°, elevation 15°/);
  assert.doesNotMatch(sdl, /\+W|\+H/);

  assert.equal(result.stats.floorY, null);
  assert.equal(result.stats.radiosity, false);
  assert.equal(result.stats.rigScale, 2);
  assert.equal(result.stats.quality, 'final');
  assert.deepEqual(result.stats.environment, {
    backgroundHex: ['#ff0000', '#00ff00'],
    floorColorHex: '#0000ff',
    floorReflection: 1,
    floorRoughness: 0.025,
  });
  assert.deepEqual(result.stats.extraLights, [{ x: -0.5, y: 1.2, z: 0.3, r: 0.9, g: 0.6, b: 0.3 }]);
  assert.deepEqual(result.stats.options, {
    width: 800,
    height: 400,
    fov: 40,
    azimuth: 20,
    elevation: 15,
    margin: 1.5,
    glassIor: 1.5,
  });
});

test('floor on, single-color background and floor color follow the bridge defaults', () => {
  const result = buildPovScene(triangleGlb(), {
    background: '#ff0000',
    floorColor: '#0000ff',
    floorReflection: 0.5,
    floorRoughness: 0.1,
  });
  const sdl = decode(result.bytes);

  assert.match(sdl, /plane \{/);
  assert.match(sdl, /\[0\.00 rgb <1, 0, 0>\]/);
  assert.match(sdl, /\[0\.50 rgb <1, 0, 0>\]/);
  assert.match(sdl, /\[1\.00 rgb <1, 0, 0>\]/);
  assert.match(sdl, /pigment \{ rgb <0, 0, 1> \}/);
  assert.match(sdl, /roughness 0\.1/);
  assert.match(sdl, /reflection \{ 0\.0, 0\.5 fresnel on \}/);
  assert.equal(result.stats.floorY !== null, true);
  assert.deepEqual(result.stats.environment.backgroundHex, ['#ff0000', '#ff0000']);
  assert.equal(result.stats.environment.floorColorHex, '#0000ff');
});

test('preview and final radiosity presets differ and radiosity can be disabled', () => {
  const glb = triangleGlb();
  const preview = decode(buildPovScene(glb).bytes);
  const final = decode(buildPovScene(glb, { quality: 'final' }).bytes);
  const off = decode(buildPovScene(glb, { radiosity: false }).bytes);

  assert.match(preview, /radiosity \{[\s\S]*count 70/);
  assert.match(preview, /maximum_reuse 0\.5/);
  assert.match(final, /radiosity \{[\s\S]*count 160/);
  assert.match(final, /maximum_reuse 0\.4/);
  assert.doesNotMatch(off, /radiosity \{/);
});

test('closed transparent materials get rgbt and a real interior; metallic surfaces stay metallic', () => {
  const glass = buildPovScene(cubeGlb(triangleMaterial({
    name: 'glass_cube',
    color: [0.5, 0.25, 0.125, 0.4],
    metallic: 0.2,
    roughness: 0.4,
    alphaMode: 'BLEND',
    doubleSided: true,
  })), { floor: false });
  const glassSdl = decode(glass.bytes);

  assert.match(glassSdl, /rgbt <0\.5, 0\.25, 0\.125, 0\.6>/);
  assert.match(glassSdl, /interior \{ ior 1\.5 \}/);
  assert.match(glassSdl, /double_illuminate/);
  assert.match(glassSdl, /material "glass_cube"/);
  assert.equal(glass.stats.export.meshes[0].closed, true);
  assert.equal(glass.stats.export.meshes[0].transparent, true);
  assert.equal(glass.stats.export.meshes[0].glass, true);

  const metal = buildPovScene(triangleGlb({
    material: triangleMaterial({ name: 'metal_mat', metallic: 0.8, roughness: 0.25 }),
  }), { floor: false });
  const metalSdl = decode(metal.bytes);
  assert.match(metalSdl, /reflection \{ 0\.64 metallic 0\.8 \}/);
  assert.match(metalSdl, /metallic 0\.8/);
  assert.equal(metal.stats.export.meshes[0].closed, false);
  assert.equal(metal.stats.export.meshes[0].glass, false);
});

test('mirrors glTF Z and reverses winding while preserving scientific notation', () => {
  const glb = triangleGlb({
    positions: new Float32Array([4.1810429e-20, 0, 2, 1, 0, 0, 0, 1, 0]),
  });
  const result = buildPovScene(glb, { floor: false });
  const sdl = decode(result.bytes);

  assert.match(sdl, /4\.1810429e-20,0,-2/);
  assert.doesNotMatch(sdl, /4\.1810429e-2(?!0)/);
  assert.match(sdl, /face_indices \{\n    1,\n    <0,2,1>/);
  assert.match(sdl, /\/\/ Coordinates: glTF \(x,y,z\) is written as POV-Ray \(x,y,-z\)/);
});

test('duplicates repeated scene-node instances and applies matrix and TRS transforms', () => {
  const glb = instancedTriangleGlb(triangleGlb());
  const result = buildPovScene(glb, { floor: false });
  const sdl = decode(result.bytes);

  assert.equal(result.stats.export.parts, 2);
  assert.equal(result.stats.export.triangles, 2);
  assert.equal(result.stats.export.vertices, 6);
  assert.match(sdl, /vertex_vectors \{[\s\S]*<10,0,0>, <11,0,0>, <10,1,0>/);
  assert.match(sdl, /vertex_vectors \{[\s\S]*<0,20,0>, <2,20,0>, <0,22,0>/);
  assert.match(sdl, /\/\/ part 1: tri \(inst-a\/tri\)/);
  assert.match(sdl, /\/\/ part 2: tri \(inst-b\/tri\)/);
  assert.equal(result.stats.export.meshes[0].path, 'inst-a/tri');
  assert.equal(result.stats.export.meshes[1].path, 'inst-b/tri');
  assert.ok(result.warnings.some((warning) => /referenced more than once; duplicating it/.test(warning)));
});

test('sanitizes control characters in every interpolated SDL comment', () => {
  const glb = triangleGlb({
    partName: 'evil\n#version 3.7;',
    material: triangleMaterial({ name: 'mat\n#declare injected = 1' }),
  });
  const result = buildPovScene(glb, { floor: false }, {
    sourceLabel: 'Safe\n// Source: local\rinjected',
  });
  const sdl = decode(result.bytes);

  assert.doesNotMatch(sdl, /^#version 3\.7;$/m);
  assert.doesNotMatch(sdl, /^#declare injected = 1$/m);
  assert.match(sdl, /^\/\/ Source: Safe \/\/ Source: local injected$/m);
  assert.match(sdl, /\/\/ part 1: evil #version 3\.7; \(evil #version 3\.7;\); 1 triangles; material "mat #declare injected = 1"/);
  assert.equal(result.stats.sourceLabel, 'Safe // Source: local injected');
  assert.equal(result.stats.export.meshes[0].mesh, 'evil #version 3.7;');
  assert.equal(result.stats.export.meshes[0].path, 'evil #version 3.7;');
});

test('validates options clearly and resolves bridge defaults', () => {
  const resolved = resolvePovOptions();
  assert.deepEqual(resolved, DEFAULT_POV_OPTIONS);
  assert.equal(DEFAULT_POV_OPTIONS.background, null);
  assert.equal(typeof DEFAULT_POV_OPTIONS.extraLights, 'object');
  assert.notEqual(resolved.extraLights, DEFAULT_POV_OPTIONS.extraLights);
  assert.equal(resolvePovOptions({ background: '#f00' }).background, '#f00,#f00');
  assert.equal(resolvePovOptions({ background: '#ff0000,' }).background, '#ff0000,#ff0000');
  assert.equal(resolvePovOptions({ background: ' #ff0000 , #00ff00 ' }).background, '#ff0000,#00ff00');

  const invalid: Array<[Partial<PovExportOptions>, RegExp]> = [
    [{ width: 15 }, /width/],
    [{ width: 100.5 }, /width/],
    [{ height: 15 }, /height/],
    [{ fov: 0 }, /fov/],
    [{ fov: 180 }, /fov/],
    [{ margin: 0 }, /margin/],
    [{ glassIor: -1 }, /glassIor/],
    [{ rigScale: 0 }, /rigScale/],
    [{ floorReflection: 1.1 }, /floorReflection/],
    [{ floorRoughness: 0 }, /floorRoughness/],
    [{ quality: 'draft' as any }, /quality/],
    [{ radiosity: 'yes' as any }, /radiosity/],
    [{ floor: 0 as any }, /floor/],
    [{ background: '#ff0000,#00ff00,#0000ff' }, /background/],
    [{ background: '' }, /background/],
    [{ background: 'not-a-color' }, /background/],
    [{ floorColor: 'not-a-color' }, /floorColor/],
    [{ inspection: 'checker' as any }, /inspection/],
    [{ inspectionMaterials: 'body_paint' as any }, /inspectionMaterials/],
    [{ inspectionMaterials: [''] }, /inspectionMaterials\[0\]/],
    [{ inspectionCount: 1 }, /inspectionCount/],
    [{ inspectionCount: 97 }, /inspectionCount/],
    [{ inspectionCount: 1.5 }, /inspectionCount/],
    [{ inspectionAxis: 'diagonal' as any }, /inspectionAxis/],
    [{ extraLights: [{ x: 0, y: 0, z: 0, r: 1, g: 1 }] as any }, /extraLights\[0\]\.b/],
    [{ extraLights: 'bad' as any }, /extraLights/],
    [{ extraLights: [{ x: 0, y: 0, z: 0, r: 1, g: 1, b: 1, extra: 2 }] as any }, /unknown field/],
    [{ bogus: true } as any, /Unknown POV option/],
  ];
  for (const [options, pattern] of invalid) {
    assert.throws(() => resolvePovOptions(options), pattern);
  }
  assert.throws(
    () => buildPovScene(triangleGlb(), { width: 4 }),
    /POV option "width"/,
  );
});

test('inspection mode adds reflected light stripes and mirrors only selected materials', () => {
  const opaque = writeGlb([{
    name: 'body',
    primitives: [{
      positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      indices: new Uint32Array([0, 1, 2]),
      material: triangleMaterial({ name: 'body_paint' }),
    }],
  }]);
  const withGlass = writeGlb([
    {
      name: 'body',
      primitives: [{
        positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
        normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
        indices: new Uint32Array([0, 1, 2]),
        material: triangleMaterial({ name: 'body_paint' }),
      }],
    },
    {
      name: 'window',
      primitives: [{
        positions: new Float32Array([0, 0, 0, 0, 0, 1, 0, 1, 0]),
        normals: new Float32Array([1, 0, 0, 1, 0, 0, 1, 0, 0]),
        indices: new Uint32Array([0, 1, 2]),
        material: triangleMaterial({ name: 'window_glass', color: [0.2, 0.3, 0.4, 0.25], alphaMode: 'BLEND' }),
      }],
    },
  ]);

  const baseline = decode(buildPovScene(opaque, { floor: false, background: '#000000' }).bytes);
  assert.equal(baseline.includes('SurfCraftInspection'), false);

  const zebra = buildPovScene(opaque, {
    floor: false,
    background: '#000000',
    inspection: 'zebra',
    inspectionMaterials: ['body_paint'],
    inspectionCount: 12,
  });
  const zebraText = decode(zebra.bytes);
  assert.match(zebraText, /#declare SurfCraftInspection = function \{ 0\.5 \+ 0\.5 \* sin\(3\.141593 \* 12 \* x \/ /);
  assert.match(zebraText, /\/\/ ---- surface inspection environment ----/);
  assert.match(zebraText, /no_image no_shadow no_radiosity/);
  assert.match(zebraText, /\[0\.499 rgb <0, 0, 0>\]/);
  assert.equal((zebraText.match(/pigment \{ rgb <1, 1, 1> \}/g) ?? []).length, 1);
  assert.equal(zebra.stats.inspection.mode, 'zebra');
  assert.deepEqual(zebra.stats.inspection.materials, ['body_paint']);
  assert.equal(zebra.stats.inspection.count, 12);
  assert.equal(zebra.stats.inspection.axis, 'x');

  const lines = decode(buildPovScene(opaque, {
    floor: false,
    background: '#000000',
    inspection: 'reflection-lines',
    inspectionMaterials: ['body_paint'],
  }).bytes);
  assert.match(lines, /\[0\.988 rgb <0, 0, 0>\]/);
  assert.match(lines, /\[0\.992 rgb <1, 1, 1>\]/);

  const allOpaque = decode(buildPovScene(withGlass, {
    floor: false,
    background: '#000000',
    inspection: 'zebra',
  }).bytes);
  assert.equal((allOpaque.match(/reflection \{ 1\.0 \}/g) ?? []).length, 1);
  assert.match(allOpaque, /rgbt </);
});
