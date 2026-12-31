// Text in die Zwischenablage, mit Rückfall für Browser ohne Freigabe.
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const field = document.createElement('textarea');
    field.value = text;
    field.style.cssText = 'position:fixed;left:-9999px';
    document.body.append(field);
    field.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* ok bleibt false */ }
    field.remove();
    return ok;
  }
}
