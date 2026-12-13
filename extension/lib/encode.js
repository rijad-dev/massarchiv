// Ein Bild im Browser laden und als JPEG verkleinern (Hintergrund weiß, falls
// es transparent ist). Die Erweiterung darf dafür die Bild-Hosts abrufen.

async function toBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function scaled(bitmap, max, quality) {
  const f = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * f));
  const h = Math.max(1, Math.round(bitmap.height * f));
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  return toBase64(await canvas.convertToBlob({ type: 'image/jpeg', quality }));
}

export async function encodeImage(url, { max = 1400, thumb = 320 } = {}) {
  const res = await fetch(url, { credentials: 'omit', cache: 'force-cache' });
  if (!res.ok) throw new Error(`Bild nicht ladbar (${res.status})`);
  const bitmap = await createImageBitmap(await res.blob());
  try {
    if (bitmap.width < 50 || bitmap.height < 50) throw new Error('Bild zu klein');
    return { data: await scaled(bitmap, max, 0.86), thumb: await scaled(bitmap, thumb, 0.8) };
  } finally {
    bitmap.close();
  }
}
