// Verhalten der geteilten Seite: kopieren mit Meldung, Info-Popup auf Touch
// per „Mehr“, Popup unter den Ordner setzen, wenn oben kein Platz ist.
(() => {
  const root = document.documentElement;
  root.classList.add('js');
  const toast = document.querySelector('.toast');
  let toastTimer = 0;

  const say = (text) => {
    toast.textContent = text;
    toast.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('on'), 2200);
  };

  // Ältere Browser und lokale Dateien haben keine Zwischenablage-API.
  const copyOld = (text) => {
    const field = document.createElement('textarea');
    field.value = text;
    field.readOnly = true;
    field.className = 'offscreen';
    document.body.append(field);
    field.select();
    field.setSelectionRange(0, text.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* ok bleibt false */ }
    field.remove();
    return ok;
  };
  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return copyOld(text);
    }
  };

  const close = (except) => {
    for (const stage of document.querySelectorAll('.stage.open')) {
      if (stage === except) continue;
      stage.classList.remove('open');
      stage.querySelector('.more').setAttribute('aria-expanded', 'false');
    }
  };
  const place = (stage) => {
    const tip = stage.querySelector('.tip');
    if (tip) stage.classList.toggle('below', stage.getBoundingClientRect().top + 40 < tip.offsetHeight + 8);
  };

  document.addEventListener('click', async (e) => {
    const more = e.target.closest('.more');
    if (more) {
      const stage = more.closest('.stage');
      place(stage);
      close(stage);
      more.setAttribute('aria-expanded', String(stage.classList.toggle('open')));
      return;
    }
    close();
    const button = e.target.closest('.copy');
    if (!button) return;
    const ok = await copy(button.dataset.copy);
    say(ok ? toast.dataset.ok : toast.dataset.fail);
    if (!ok) return;
    button.focus({ preventScroll: true });
    button.classList.add('done');
    setTimeout(() => button.classList.remove('done'), 1600);
  });

  // Esc blendet das Popup aus, bis Zeiger oder Fokus den Ordner verlassen.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    close();
    for (const stage of document.querySelectorAll('.stage')) if (stage.matches(':hover, :focus-within')) stage.classList.add('mute');
  });

  for (const stage of document.querySelectorAll('.stage')) {
    stage.addEventListener('pointerenter', () => place(stage));
    stage.addEventListener('focusin', () => place(stage));
    for (const type of ['pointerleave', 'focusout']) stage.addEventListener(type, () => stage.classList.remove('mute'));
  }

  // „Mehr“ nur dort, wo der Text unter dem Namen gekürzt ist.
  const measure = () => {
    for (const info of document.querySelectorAll('.info')) {
      info.closest('.stage').classList.toggle('long', info.scrollHeight > info.clientHeight + 1);
    }
  };
  measure();
  addEventListener('resize', measure);
  document.fonts?.ready.then(measure);
})();
