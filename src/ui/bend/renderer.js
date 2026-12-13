// WebGL-Fläche für gebogene Bilder („Bending Images“). Eine Leinwand über
// dem ganzen Fenster, nur während einer Bewegung im Einsatz. Jedes Bild ist
// ein Gitter aus SEG × SEG Feldern; der Vertex-Shader legt es auf sein
// Rechteck, wölbt und kippt es und projiziert perspektivisch zur Fenstermitte.
// Ohne Biegung liegt das Bild pixelgenau auf seinem Rechteck, der Wechsel zum
// normalen <img> fällt deshalb nicht auf.
//
// Gibt null zurück, wenn es kein WebGL gibt. Bilder, die der Browser als
// fremd markiert (ohne CORS), liefern keine Textur; dann übernimmt der
// Aufrufer mit CSS.

const SEG = 24;
const FOCAL = 1400;

const VERT = `
attribute vec2 aUv;
uniform vec2 uViewport;
uniform vec4 uRect;
uniform vec4 uBend;
uniform float uFocal;
varying vec2 vUv;
void main() {
  vUv = aUv;
  vec2 p = uRect.xy + aUv * uRect.zw;
  float sx = aUv.x * 2.0 - 1.0;
  float sy = aUv.y * 2.0 - 1.0;
  float z = uBend.x * (1.0 - sy * sy) + uBend.y * (1.0 - sx * sx) + uBend.z * sx + uBend.w * sy;
  vec2 c = uViewport * 0.5;
  vec2 q = c + (p - c) * (uFocal / (uFocal - z));
  gl_Position = vec4(q.x / uViewport.x * 2.0 - 1.0, 1.0 - q.y / uViewport.y * 2.0, 0.0, 1.0);
}`;

const FRAG = `
precision mediump float;
uniform sampler2D uTex;
uniform vec2 uSize;
uniform float uRadius;
uniform float uAlpha;
uniform vec4 uCrop;
varying vec2 vUv;
float roundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
void main() {
  vec2 p = (vUv - 0.5) * uSize;
  float d = roundedBox(p, uSize * 0.5, uRadius);
  float edge = clamp(0.5 - d, 0.0, 1.0);
  vec4 c = texture2D(uTex, uCrop.xy + vUv * uCrop.zw);
  gl_FragColor = c * edge * uAlpha;
}`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader: ${log}`);
  }
  return shader;
}

function grid() {
  const uv = new Float32Array((SEG + 1) * (SEG + 1) * 2);
  let k = 0;
  for (let y = 0; y <= SEG; y++) for (let x = 0; x <= SEG; x++) { uv[k++] = x / SEG; uv[k++] = y / SEG; }
  const idx = new Uint16Array(SEG * SEG * 6);
  k = 0;
  for (let y = 0; y < SEG; y++) {
    for (let x = 0; x < SEG; x++) {
      const a = y * (SEG + 1) + x;
      const b = a + 1;
      const c = a + SEG + 1;
      const d = c + 1;
      idx[k++] = a; idx[k++] = c; idx[k++] = b;
      idx[k++] = b; idx[k++] = c; idx[k++] = d;
    }
  }
  return { uv, idx };
}

export function createBendRenderer(canvas) {
  let gl = null;
  try {
    gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: false });
  } catch {
    gl = null;
  }
  if (!gl) return null;

  let program;
  try {
    program = gl.createProgram();
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  } catch {
    return null;
  }
  gl.useProgram(program);

  const { uv, idx } = grid();
  const uvBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
  gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
  const aUv = gl.getAttribLocation(program, 'aUv');
  gl.enableVertexAttribArray(aUv);
  gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);
  const idxBuf = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);

  const u = Object.fromEntries(['uViewport', 'uRect', 'uBend', 'uFocal', 'uTex', 'uSize', 'uRadius', 'uAlpha', 'uCrop'].map((n) => [n, gl.getUniformLocation(program, n)]));
  gl.uniform1i(u.uTex, 0);
  gl.uniform1f(u.uFocal, FOCAL);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);

  const textures = new Map();
  let css = { w: 1, h: 1 };

  function resize(width, height) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    css = { w: width, h: height };
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  // Textur aus einem geladenen Bild; null, wenn der Browser es nicht
  // freigibt (fremde Herkunft ohne CORS) oder es noch nicht geladen ist.
  function texture(img) {
    if (!img || !img.complete || !img.naturalWidth) return null;
    if (textures.has(img)) return textures.get(img);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    } catch {
      gl.deleteTexture(tex);
      return null;
    }
    if (gl.getError() !== gl.NO_ERROR) {
      gl.deleteTexture(tex);
      return null;
    }
    textures.set(img, tex);
    return tex;
  }

  // planes: [{ tex, rect, bend: { bowH, bowV, tiltH, tiltV }, radius, alpha, crop }]
  function draw(planes) {
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(u.uViewport, css.w, css.h);
    for (const p of planes) {
      if (!p?.tex) continue;
      const b = p.bend ?? {};
      const crop = p.crop ?? { x: 0, y: 0, w: 1, h: 1 };
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, p.tex);
      gl.uniform4f(u.uRect, p.rect.x, p.rect.y, p.rect.w, p.rect.h);
      gl.uniform4f(u.uBend, b.bowH ?? 0, b.bowV ?? 0, b.tiltH ?? 0, b.tiltV ?? 0);
      gl.uniform2f(u.uSize, p.rect.w, p.rect.h);
      gl.uniform1f(u.uRadius, Math.max(0, Math.min(p.radius ?? 0, p.rect.w / 2, p.rect.h / 2)));
      gl.uniform1f(u.uAlpha, p.alpha ?? 1);
      gl.uniform4f(u.uCrop, crop.x, crop.y, crop.w, crop.h);
      gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
    }
  }

  function clear() {
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  function dispose() {
    for (const tex of textures.values()) gl.deleteTexture(tex);
    textures.clear();
    gl.deleteBuffer(uvBuf);
    gl.deleteBuffer(idxBuf);
    gl.deleteProgram(program);
  }

  return { resize, texture, draw, clear, dispose, isLost: () => gl.isContextLost() };
}
