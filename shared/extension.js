// Die Maßarchiv-Browser-Erweiterung (Ordner extension/). Ihre ID steht fest,
// weil extension/manifest.json einen öffentlichen Schlüssel trägt. Der Server
// lässt genau diese Herkunft schreiben, und nur auf /api/ext/.

export const EXTENSION_ID = 'gdfpfeildpenkbkjholcfjfeahlagcjl';
export const EXTENSION_ORIGIN = `chrome-extension://${EXTENSION_ID}`;

// Grenzen für eine übernommene Seite (Bilder als Base64 im JSON).
export const EXT_LIMITS = { images: 30, imageBytes: 4 * 1024 * 1024, thumbBytes: 512 * 1024, title: 300, text: 20_000, url: 2000 };
