// Mesh2Motion's clips come packed with meshopt, which Blender's Python cannot open and Three.js
// can. This writes each one out again unpacked, next to itself, for mannequin.py to read.
//
//   node tools/art/unpack.mjs assets-src/mesh2motion/*.glb
import { readFileSync, writeFileSync } from "node:fs";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

const PACKED = "EXT_meshopt_compression";
await MeshoptDecoder.ready;
for (const path of process.argv.slice(2)) {
  if (path.endsWith(".plain.glb")) continue;
  const data = readFileSync(path);
  const size = data.readUInt32LE(12);
  const doc = JSON.parse(data.subarray(20, 20 + size).toString("utf8"));
  if (!doc.extensionsUsed?.includes(PACKED)) continue;
  const blob = data.subarray(28 + size);
  const parts = [];
  let at = 0;
  for (const view of doc.bufferViews) {
    const packed = view.extensions?.[PACKED];
    let bytes;
    if (packed) {
      bytes = new Uint8Array(packed.count * packed.byteStride);
      const from = blob.subarray(packed.byteOffset ?? 0, (packed.byteOffset ?? 0) + packed.byteLength);
      MeshoptDecoder.decodeGltfBuffer(bytes, packed.count, packed.byteStride, from, packed.mode, packed.filter);
      delete view.extensions;
    } else bytes = blob.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    view.buffer = 0;
    view.byteOffset = at;
    view.byteLength = bytes.length;
    // No clip has numbers woven together: each view holds one kind.
    delete view.byteStride;
    parts.push(Buffer.from(bytes), Buffer.alloc(-bytes.length & 3));
    at += bytes.length + (-bytes.length & 3);
  }
  doc.buffers = [{ byteLength: at }];
  doc.extensionsUsed = doc.extensionsUsed.filter((name) => name !== PACKED);
  doc.extensionsRequired = (doc.extensionsRequired ?? []).filter((name) => name !== PACKED);
  let text = Buffer.from(JSON.stringify(doc), "utf8");
  text = Buffer.concat([text, Buffer.alloc(-text.length & 3, 0x20)]);
  const head = Buffer.alloc(20);
  head.write("glTF", 0, "latin1");
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + text.length + at, 8);
  head.writeUInt32LE(text.length, 12);
  head.write("JSON", 16, "latin1");
  const mid = Buffer.alloc(8);
  mid.writeUInt32LE(at, 0);
  mid.write("BIN\0", 4, "latin1");
  const out = path.replace(/\.glb$/, ".plain.glb");
  writeFileSync(out, Buffer.concat([head, text, mid, ...parts]));
  console.log("wrote", out);
}
