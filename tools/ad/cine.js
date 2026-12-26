// A film camera for the real game. It is loaded into the page of the local server in debug mode, never by the game.
//
// Every picture is the average of many: the match goes on a little between them, the lens moves a little and the picture shifts by less
// than a pixel. So what moves is blurred as a film camera blurs it, what is out of focus is soft, and no edge has steps. The players,
// the ball and the courts are the game's own, and what happens is a real match worked out by the game's own rules.

const halton = (i, b) => { let f = 1, r = 0; for (let n = i + 1; n > 0; n = Math.floor(n / b)) { f /= b; r += f * (n % b); } return r; };
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const ease = {
  out: (t, n = 3) => 1 - Math.pow(1 - clamp(t), n),
  in: (t, n = 3) => Math.pow(clamp(t), n),
  both: (t, n = 3) => (clamp(t) < 0.5 ? Math.pow(2 * clamp(t), n) / 2 : 1 - Math.pow(2 - 2 * clamp(t), n) / 2),
  back: (t, s = 1.9) => { const x = clamp(t) - 1; return 1 + (s + 1) * x * x * x + s * x * x; },
};

/** Goes through keys [time, a, b, c, …] with a speed that never jumps. */
export function keys(list, t) {
  const n = list.length, w = list[0].length - 1;
  if (t <= list[0][0]) return list[0].slice(1);
  if (t >= list[n - 1][0]) return list[n - 1].slice(1);
  let i = 0; while (t > list[i + 1][0]) i++;
  const a = list[i], b = list[i + 1], p = list[Math.max(0, i - 1)], q = list[Math.min(n - 1, i + 2)], h = b[0] - a[0], s = (t - a[0]) / h, out = [];
  for (let k = 1; k <= w; k++) {
    const ma = i > 0 ? (b[k] - p[k]) / (b[0] - p[0]) : (b[k] - a[k]) / h, mb = i < n - 2 ? (q[k] - a[k]) / (q[0] - a[0]) : (b[k] - a[k]) / h;
    out.push((2 * s ** 3 - 3 * s * s + 1) * a[k] + (s ** 3 - 2 * s * s + s) * h * ma + (-2 * s ** 3 + 3 * s * s) * b[k] + (s ** 3 - s * s) * h * mb);
  }
  return out;
}

/** The small unrest of a camera that somebody holds: three slow waves that never repeat, as metres or degrees. */
export const held = (t, size, seed = 0) => size * (Math.sin(t * 1.9 + seed) * 0.5 + Math.sin(t * 3.1 + seed * 2.3) * 0.32 + Math.sin(t * 5.3 + seed * 4.1) * 0.18);

export async function cine(W = 1080, H = 1920) {
  const url = performance.getEntriesByType("resource").map((e) => e.name).find((n) => /\/deps\/three\.js/.test(n));
  if (!url) throw new Error("the page has not loaded three.js as a file of its own");
  const THREE = await import(url);
  const view = window.blockcourtView, r = view.renderer, gl = r.getContext(), real = r.render.bind(r);
  // The quality keeper works out the size again whenever it likes: the picture stays as big as the film wants it.
  const size = () => { r.setPixelRatio(1); r.setSize(W, H, false); };
  view.setPixelRatio = () => {}; view.resize = () => {};
  size();
  view.rig.resize?.(W / H);
  const grab = new THREE.FramebufferTexture(W, H); grab.colorSpace = THREE.NoColorSpace;
  const sum = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  if (!gl.getExtension("EXT_float_blend") || !gl.getExtension("EXT_color_buffer_float")) throw new Error("this graphics chip cannot add up pictures in full precision");
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), board = new THREE.Scene(); board.add(quad); quad.frustumCulled = false;
  const vert = "varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
  const add = new THREE.ShaderMaterial({ vertexShader: vert, uniforms: { t: { value: grab }, k: { value: 1 } }, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, toneMapped: false,
    fragmentShader: "varying vec2 at; uniform sampler2D t; uniform float k; void main() { vec4 c = texture2D(t, at); gl_FragColor = vec4(pow(c.rgb, vec3(2.2)) * k, c.a * k); }" });
  const show = new THREE.ShaderMaterial({ vertexShader: vert, uniforms: { t: { value: sum.texture }, lift: { value: 1 } }, depthTest: false, depthWrite: false, toneMapped: false,
    fragmentShader: "varying vec2 at; uniform sampler2D t; uniform float lift; void main() { vec4 c = texture2D(t, at); gl_FragColor = vec4(pow(max(c.rgb * lift, 0.0), vec3(1.0 / 2.2)), 1.0); }" });
  const me = { THREE, view, W, H, S: 12, shutter: 0.5, fps: 30, now: null, every: 1, near: {}, port: 0, extra: new THREE.Group() };
  view.scene.add(me.extra); me.extra.renderOrder = 1;

  const cam = view.camera, was = { p: new THREE.Vector3(), q: new THREE.Quaternion() }, right = new THREE.Vector3(), up = new THREE.Vector3(), to = new THREE.Vector3();
  let weight = 1, tap = 0, on = false, skip = false;
  /** Puts the game's own camera where the film wants it, for one drawing: [x, y, z, tx, ty, tz, fov, roll in degrees]. */
  const pose = (c, s, S) => {
    const [x, y, z, tx, ty, tz, fov = 40, roll = 0] = c.at, a = c.open ?? 0;
    cam.aspect = W / H; cam.near = c.near ?? 0.05; cam.far = 260; cam.fov = fov;
    cam.position.set(x, y, z); cam.up.set(0, 1, 0); cam.lookAt(tx, ty, tz);
    if (a > 0) {
      // The lens is a disc: each part of the picture looks through another point of it, at the same spot in the distance that is sharp.
      const q = Math.sqrt((s + 0.5) / S), w = s * 2.399963, e = cam.matrixWorld; cam.updateMatrixWorld(); right.setFromMatrixColumn(e, 0); up.setFromMatrixColumn(e, 1);
      const f = c.focus ?? to.set(tx - x, ty - y, tz - z).length(), dx = Math.cos(w) * q * a, dy = Math.sin(w) * q * a;
      to.set(0, 0, -1).applyQuaternion(cam.quaternion).multiplyScalar(f).add(cam.position);
      cam.position.addScaledVector(right, dx).addScaledVector(up, dy); cam.lookAt(to);
    }
    if (roll) cam.rotateZ((roll * Math.PI) / 180);
    cam.setViewOffset(W, H, halton(s, 2) - 0.5, halton(s, 3) - 0.5, W, H); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  };
  r.render = (scene, camera) => {
    if (!on || scene !== view.scene) return real(scene, camera);
    if (skip) return;
    was.p.copy(cam.position); was.q.copy(cam.quaternion); const { fov, near, far, aspect } = cam, off = cam.view ? { ...cam.view } : null;
    pose(me.now, me.now.s, me.now.S);
    me.now.dress?.();
    // Who comes how near to the lens, for a quick look: a leg before it spoils a shot.
    if (me.every > 1) blockcourt.players.forEach((p, i) => { const q = view.players.athlete(i).root; if (!q.visible) return; const d = Math.hypot(q.position.x - me.now.at[0], q.position.z - me.now.at[2]); if (d < (me.near[i]?.[0] ?? 1.3)) me.near[i] = [+d.toFixed(2), me.now.k]; });
    real(scene, cam);
    r.copyFramebufferToTexture(grab);
    const c = r.autoClear; r.autoClear = false; r.setRenderTarget(sum); quad.material = add; add.uniforms.k.value = weight; real(board, flat); r.setRenderTarget(null); r.autoClear = c; tap++;
    cam.position.copy(was.p); cam.quaternion.copy(was.q); Object.assign(cam, { fov, near, far, aspect }); if (off) cam.view = off; else cam.clearViewOffset(); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  };
  const wipe = () => { r.setRenderTarget(sum); const c = r.getClearColor(new THREE.Color()), a = r.getClearAlpha(); r.setClearColor(0x000000, 0); r.clear(true, false, false); r.setClearColor(c, a); r.setRenderTarget(null); };
  const keep = async (name, lift = 1, type = "image/jpeg") => {
    show.uniforms.lift.value = lift; quad.material = show; real(board, flat);
    const b = await new Promise((ok) => r.domElement.toBlob(ok, type, 0.96));
    await fetch(`http://127.0.0.1:${me.port}/keep/${name}`, { method: "POST", body: b, headers: { "content-type": "text/plain" } });
  };
  /**
   * Films one shot. `shot(u, k)` gives { at: [x, y, z, tx, ty, tz, fov, roll], open, focus, speed } for the time u in seconds, and may move
   * whatever else is in the picture. `speed` is how fast the match goes: 1 as it is played, 0.2 in slow motion, 0 stands still.
   */
  me.film = async (name, frames, shot, o = {}) => {
    const S = me.every > 1 ? 4 : o.S ?? me.S, sh = o.shutter ?? me.shutter, fps = o.fps ?? me.fps; on = true; me.near = {};
    for (let k = o.from ?? 0; k < frames; k++) {
      // A quick look films every third picture only, and the match goes on through the others unseen.
      if (k % me.every) { skip = true; me.now = { ...shot(k / fps, k), k }; blockcourtAdvance(1, (1000 / fps) * (me.now.speed ?? 1)); skip = false; continue; }
      wipe(); weight = 1 / S; tap = 0;
      let sp = 1;
      for (let s = 0; s < S; s++) {
        const u = (k + (s / S) * sh) / fps, c = shot(u, k); sp = c.speed ?? 1;
        me.now = { ...c, s, S, k };
        blockcourtAdvance(1, (1000 / fps) * sp * (sh / S));
      }
      if (tap !== S) throw new Error(`${name} ${k}: drawn ${tap} times, not ${S}`);
      await keep(`${name}/${String(k).padStart(4, "0")}.jpg`, o.lift);
      // While time stands still, the one it is about is filmed alone as well, before black and before white: that tells what of the picture
      // is that player and what is behind, to the last hair.
      const who = me.now.alone;
      if (who !== undefined && sp === 0 && me.every === 1) for (const [side, colour] of [["dark", 0x000000], ["light", 0xffffff]]) {
        const back = lonely(who, colour); wipe();
        for (let s = 0; s < S; s++) { me.now = { ...shot((k + (s / S) * sh) / fps, k), s, S }; blockcourtAdvance(1, 0); }
        back(); await keep(`${name}-${side}/${String(k).padStart(4, "0")}.jpg`, o.lift);
      }
      skip = true; blockcourtAdvance(1, (1000 / fps) * sp * (1 - sh)); skip = false;
    }
    on = false;
    return `${name}: ${frames} pictures, tick ${blockcourt.tick}${me.every > 1 ? ", near the lens " + JSON.stringify(me.near) : ""}`;
  };
  /** Hides everything but some players (and the ball when it is named), before one colour. Gives back what puts it all in its place again. */
  const lonely = (who, colour) => {
    const list = [].concat(who), keepers = new Set(), hidden = [];
    for (const i of list) (i === "ball" ? view.ball : view.players.athlete(i).root).traverse((o) => keepers.add(o));
    for (const o of [...keepers]) for (let p = o.parent; p; p = p.parent) keepers.add(p);
    view.scene.traverse((o) => { if ((o.isMesh || o.isSprite || o.isPoints || o.isLine) && !keepers.has(o) && o.layers.mask) { hidden.push([o, o.layers.mask]); o.layers.mask = 0; } });
    const bg = view.scene.background, fog = view.scene.fog, c = r.getClearColor(new THREE.Color()).clone(), a = r.getClearAlpha();
    view.scene.background = new THREE.Color(colour); view.scene.fog = null; r.setClearColor(colour, 1);
    return () => { for (const [o, m] of hidden) o.layers.mask = m; view.scene.background = bg; view.scene.fog = fog; r.setClearColor(c, a); };
  };
  /** Goes on with the match without drawing it: n pictures of `ms`. */
  me.skip = (n, ms = 1000 / 60) => { on = true; skip = true; blockcourtAdvance(n, ms); skip = false; on = false; return blockcourt.tick; };
  /** One still picture, for finding a place for the camera. */
  me.look = async (name, c, S = 8) => { on = true; wipe(); weight = 1 / S; for (let s = 0; s < S; s++) { me.now = { ...c, s, S }; blockcourtAdvance(1, 0); } on = false; await keep(`${name}.jpg`); return name; };
  /** Sharper shadows and cloth than a phone gets. */
  me.fine = (map = 4096) => {
    let n = 0; const most = r.capabilities.getMaxAnisotropy();
    view.scene.traverse((o) => {
      if (o.isLight && o.castShadow) { o.shadow.mapSize.set(map, map); o.shadow.map?.dispose(); o.shadow.map = null; }
      // Told to the chip itself: the pictures were let go once they had been handed to it, so they cannot be handed over again.
      for (const m of [].concat(o.material ?? [])) for (const t of [m.map, m.normalMap, m.lightMap]) {
        const own = t && r.properties.get(t).__webglTexture;
        if (!own || t.anisotropy >= most) continue;
        gl.bindTexture(gl.TEXTURE_2D, own); gl.texParameterf(gl.TEXTURE_2D, gl.getExtension("EXT_texture_filter_anisotropic").TEXTURE_MAX_ANISOTROPY_EXT, most); t.anisotropy = most; n++;
      }
    });
    r.state.reset?.();
    return `shadow ${map}, ${n} pictures sharper at a slant`;
  };
  /** Nothing of the game's own help in the picture: no ring under a player, no landing spot, no meter. */
  me.clean = () => { const g = view.markers.group; me.gone ??= []; me.hide = () => { for (const i of me.gone) view.players.athlete(i).root.visible = false; g.visible = false; if (view.meter.group) view.meter.group.visible = false; if (view.meter.mesh) view.meter.mesh.visible = false; }; return "clean"; };
  me.man = (i) => view.players.athlete(i).root.position;
  me.ball = view.ball.position;
  return me;
}
