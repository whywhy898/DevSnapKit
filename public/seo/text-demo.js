(() => {
  const strings = {
    en: {
      play: 'Play walkthrough', pause: 'Pause walkthrough', replay: 'Replay walkthrough', retry: 'Retry walkthrough',
      expand: 'Expand walkthrough', collapse: 'Collapse walkthrough',
      error: 'The video could not load. Retry or follow the written steps below.',
    },
    es: {
      play: 'Reproducir el tutorial', pause: 'Pausar el tutorial', replay: 'Volver a ver el tutorial', retry: 'Reintentar la reproducción',
      expand: 'Ampliar el tutorial', collapse: 'Reducir el tutorial',
      error: 'No se pudo cargar el video. Inténtalo de nuevo o sigue los pasos escritos más abajo.',
    },
    fr: {
      play: 'Lire le tutoriel', pause: 'Mettre le tutoriel en pause', replay: 'Revoir le tutoriel', retry: 'Relancer la lecture',
      expand: 'Agrandir le tutoriel', collapse: 'Réduire le tutoriel',
      error: 'La vidéo n’a pas pu se charger. Réessayez ou suivez les étapes écrites ci-dessous.',
    },
    de: {
      play: 'Anleitung abspielen', pause: 'Anleitung pausieren', replay: 'Anleitung erneut abspielen', retry: 'Wiedergabe erneut versuchen',
      expand: 'Anleitung vergrößern', collapse: 'Anleitung verkleinern',
      error: 'Das Video konnte nicht geladen werden. Versuche es erneut oder folge den Schritten weiter unten.',
    },
  };
  const copy = strings[document.documentElement.lang.toLowerCase().split('-')[0]] ?? strings.en;
  const video = document.querySelector('[data-demo-player]');
  const toggle = document.querySelector('[data-demo-play]');
  const expand = document.querySelector('[data-demo-expand]');
  const frame = document.querySelector('[data-demo-frame]');
  const slot = document.querySelector('[data-demo-slot]');
  const dialog = document.querySelector('[data-demo-dialog]');
  const close = document.querySelector('[data-demo-close]');
  const status = document.querySelector('[data-demo-status]');
  if (!video || !toggle || !expand || !frame || !slot || !dialog || !status) return;
  const icon = toggle.querySelector('[data-demo-icon]');
  let desiredPlaying = false;
  let failed = false;
  let hiddenWasPlaying = false;
  let moving = false;
  function label() {
    const state = failed ? 'retry' : video.ended ? 'replay' : desiredPlaying ? 'pause' : 'play';
    toggle.dataset.state = state;
    toggle.setAttribute('aria-label', copy[state]);
    icon.textContent = state === 'pause' ? 'Ⅱ' : state === 'retry' || state === 'replay' ? '↻' : '▶';
  }
  function failure() {
    failed = true;
    desiredPlaying = false;
    video.pause();
    status.textContent = copy.error;
    status.hidden = false;
    label();
  }
  async function play() {
    desiredPlaying = true;
    status.hidden = true;
    if (failed || video.error || video.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) {
      failed = false;
      video.load();
    }
    if (video.ended) video.currentTime = 0;
    label();
    try {
      await video.play();
      if (!desiredPlaying) video.pause();
    } catch (error) {
      if (error.name === 'AbortError' || !desiredPlaying) return;
      if (error.name === 'NotAllowedError') {
        desiredPlaying = false;
        label();
      } else failure();
    }
  }
  toggle.hidden = false;
  video.controls = false;
  video.muted = true;
  video.addEventListener('error', failure);
  video.querySelectorAll('source').forEach(source => source.addEventListener('error', failure));
  video.addEventListener('ended', () => { desiredPlaying = false; label(); });
  video.addEventListener('play', () => { if (!desiredPlaying && !moving) video.pause(); label(); });
  toggle.addEventListener('click', () => {
    if (desiredPlaying && !failed) { desiredPlaying = false; hiddenWasPlaying = false; video.pause(); label(); }
    else play();
  });
  function relocate(target) {
    const resume = desiredPlaying && !video.ended;
    const time = video.currentTime;
    moving = true;
    target.append(frame);
    // Reparenting a media element can pause it in some browsers.
    if (Math.abs(video.currentTime - time) > .1) video.currentTime = time;
    moving = false;
    if (resume) play();
  }
  if (typeof dialog.showModal === 'function') {
    expand.setAttribute('aria-label', copy.expand);
    expand.hidden = false;
    expand.addEventListener('click', () => {
      if (dialog.open) { dialog.close(); return; }
      dialog.showModal();
      document.documentElement.classList.add('demo-expanded');
      relocate(dialog.querySelector('[data-demo-expanded-slot]'));
      expand.setAttribute('aria-label', copy.collapse);
      close.focus();
    });
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => {
      relocate(slot);
      document.documentElement.classList.remove('demo-expanded');
      expand.setAttribute('aria-label', copy.expand);
      expand.focus({ preventScroll: true });
    });
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      hiddenWasPlaying = desiredPlaying;
      video.pause();
    } else if (hiddenWasPlaying && desiredPlaying) {
      hiddenWasPlaying = false;
      play();
    }
  });
  label();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reducedMotion && !navigator.connection?.saveData) play();
})();
