// Fingerabdruck eines Fotos (dHash, 64 Bit): Das Bild schrumpft auf 9 × 8
// Graustufen, jedes Bit sagt, ob ein Pixel heller ist als sein rechter
// Nachbar. Fast gleiche Fotos (andere Größe, neu gespeichert) unterscheiden
// sich dann nur in wenigen Bits. Der Pool erkennt so doppelte Promi-Fotos.

export function dhashFromGray(gray) {
  if (!gray || gray.length !== 72) return null;
  let hex = '';
  for (let row = 0; row < 8; row++) {
    let byte = 0;
    for (let col = 0; col < 8; col++) byte = (byte << 1) | (gray[row * 9 + col] > gray[row * 9 + col + 1] ? 1 : 0);
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex;
}

// Im Browser: Fingerabdruck eines Bildes (Blob oder ImageBitmap).
export async function dhashOf(source) {
  const bitmap = source instanceof Blob ? await createImageBitmap(source) : source;
  const canvas = document.createElement('canvas');
  canvas.width = 9;
  canvas.height = 8;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, 9, 8);
  const { data } = ctx.getImageData(0, 0, 9, 8);
  const gray = [];
  for (let i = 0; i < data.length; i += 4) gray.push(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
  if (source instanceof Blob) bitmap.close?.();
  return dhashFromGray(gray);
}
