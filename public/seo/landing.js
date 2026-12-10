const root = document.documentElement;
const STRINGS = {
  en: {
    themeLight: "Light",
    themeDark: "Dark",
    themeLightAria: "Switch to light theme",
    themeDarkAria: "Switch to dark theme",
    reveal: "{percent}% of the styled export revealed",
    videoPlay: "Play",
    videoPause: "Pause",
    videoPlayAria: "Play demo video",
    videoPauseAria: "Pause demo video",
    ctaLabel: "Open the Studio",
    ctaEyebrow: "DEVSNAPKIT STUDIO",
    ctaTitle: "Turn screenshots into polished mockups",
    ctaText: "Add a frame, background and headline, then export, right in your browser.",
    ctaMini: "Free • No uploads",
    ctaMeta: "Free • 100% in-browser • No uploads",
    ctaCloseAria: "Dismiss the studio card",
    urlEmpty: "Enter your public website URL (e.g. honeywerank.com).",
    urlInvalid: "Enter a valid http:// or https:// website URL.",
    urlProtocol: "Only http:// and https:// websites are supported.",
    urlPrivate: "Localhost and raw IP addresses are not allowed.",
    uploadTooLarge: "That image is over 15MB. Choose a smaller screenshot."
  },
  es: {
    themeLight: "Claro",
    themeDark: "Oscuro",
    themeLightAria: "Cambiar al tema claro",
    themeDarkAria: "Cambiar al tema oscuro",
    reveal: "{percent}% del resultado con estilo visible",
    videoPlay: "Reproducir",
    videoPause: "Pausar",
    videoPlayAria: "Reproducir el video de demostración",
    videoPauseAria: "Pausar el video de demostración",
    ctaLabel: "Abrir Studio",
    ctaEyebrow: "DEVSNAPKIT STUDIO",
    ctaTitle: "Convierte tus capturas en mockups",
    ctaText: "Añade un marco, un fondo y un titular, y exporta la imagen desde tu navegador.",
    ctaMini: "Gratis • Sin subir archivos",
    ctaMeta: "Gratis • En tu navegador • Sin subir archivos",
    ctaCloseAria: "Cerrar la tarjeta de Studio",
    urlEmpty: "Introduce la URL pública de tu sitio web (p. ej., tuproducto.com).",
    urlInvalid: "Introduce una URL válida con http:// o https://.",
    urlProtocol: "Solo se admiten sitios web con http:// o https://.",
    urlPrivate: "No se admiten localhost ni direcciones IP directas.",
    uploadTooLarge: "Esa imagen supera los 15 MB. Elige una captura más ligera."
  },
  fr: {
    themeLight: "Clair",
    themeDark: "Sombre",
    themeLightAria: "Passer au thème clair",
    themeDarkAria: "Passer au thème sombre",
    reveal: "{percent} % du rendu visible",
    videoPlay: "Lire",
    videoPause: "Pause",
    videoPlayAria: "Lire la vidéo de démonstration",
    videoPauseAria: "Mettre la démonstration en pause",
    ctaLabel: "Ouvrir le Studio",
    ctaEyebrow: "DEVSNAPKIT STUDIO",
    ctaTitle: "Soignez la présentation de vos captures",
    ctaText: "Ajoutez un cadre, un fond et un titre, puis exportez depuis votre navigateur.",
    ctaMini: "Gratuit • Sans envoi",
    ctaMeta: "Gratuit • Dans le navigateur • Sans envoi",
    ctaCloseAria: "Fermer la carte du Studio",
    urlEmpty: "Saisissez l’URL publique de votre site (ex. monproduit.fr).",
    urlInvalid: "Saisissez une URL valide en http:// ou https://.",
    urlProtocol: "Seuls les sites en http:// ou https:// sont pris en charge.",
    urlPrivate: "Les adresses locales et les adresses IP directes sont interdites.",
    uploadTooLarge: "Cette image dépasse 15 Mo. Choisissez une capture plus légère."
  },
  de: {
    themeLight: "Hell",
    themeDark: "Dunkel",
    themeLightAria: "Zum hellen Design wechseln",
    themeDarkAria: "Zum dunklen Design wechseln",
    reveal: "{percent} % des gestalteten Bilds sichtbar",
    videoPlay: "Abspielen",
    videoPause: "Pause",
    videoPlayAria: "Demovideo abspielen",
    videoPauseAria: "Demovideo pausieren",
    ctaLabel: "Studio öffnen",
    ctaEyebrow: "DEVSNAPKIT STUDIO",
    ctaTitle: "Gestalte professionelle Screenshots",
    ctaText: "Füge Rahmen, Hintergrund und Titel hinzu und exportiere direkt im Browser.",
    ctaMini: "Gratis • Ohne Upload",
    ctaMeta: "Gratis • Im Browser • Ohne Upload",
    ctaCloseAria: "Studio-Hinweis schließen",
    urlEmpty: "Gib die öffentliche URL deiner Website ein (z. B. meinprodukt.de).",
    urlInvalid: "Gib eine gültige URL mit http:// oder https:// ein.",
    urlProtocol: "Nur Websites mit http:// oder https:// werden unterstützt.",
    urlPrivate: "Lokale Adressen und direkte IP-Adressen sind nicht zulässig.",
    uploadTooLarge: "Dieses Bild ist größer als 15 MB. Wähle einen kleineren Screenshot."
  }
};
const strings = STRINGS[root.lang?.toLowerCase().split('-')[0]] ?? STRINGS.en;

for (const menu of document.querySelectorAll('.lang-menu')) {
  document.addEventListener('click', event => {
    if (menu.open && !menu.contains(event.target)) menu.open = false;
  });
  menu.addEventListener('keydown', event => {
    if (menu.open && event.key === 'Escape') {
      event.preventDefault();
      menu.open = false;
      menu.querySelector('summary')?.focus();
    }
  });
}

const comparison = document.querySelector('[data-comparison]');
const reveal = document.querySelector('#reveal');
if (comparison && reveal) {
  const updateReveal = () => {
    const position = Number(reveal.value);
    comparison.style.setProperty('--reveal', `${position}%`);
    reveal.setAttribute('aria-valuetext', strings.reveal.replace('{percent}', String(100 - position)));
  };
  reveal.addEventListener('input', updateReveal);
  updateReveal();
}

const themeToggle = document.querySelector('.theme-toggle');
const systemTheme = matchMedia('(prefers-color-scheme: dark)');
const isDark = () => root.dataset.theme ? root.dataset.theme === 'dark' : systemTheme.matches;
const syncThemeLabel = () => {
  if (!themeToggle) return;
  themeToggle.textContent = isDark() ? strings.themeLight : strings.themeDark;
  themeToggle.setAttribute('aria-label', isDark() ? strings.themeLightAria : strings.themeDarkAria);
};
themeToggle?.addEventListener('click', () => {
  root.dataset.theme = isDark() ? 'light' : 'dark';
  try { localStorage.setItem('devsnapkit_landing_theme', root.dataset.theme); } catch {}
  syncThemeLabel();
});
systemTheme.addEventListener('change', syncThemeLabel);
syncThemeLabel();

// Reveal related content when it enters view; static content remains available without JS.
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
if (!reducedMotion.matches && 'IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.06 });
  document.querySelectorAll('.reveal').forEach(section => observer.observe(section));
  root.classList.add('js-motion');
  const revealAll = () => {
    if (!reducedMotion.matches) return;
    root.classList.remove('js-motion');
    observer.disconnect();
  };
  reducedMotion.addEventListener('change', revealAll);
  addEventListener('pagehide', () => observer.disconnect(), { once: true });
}

// Floating "open the studio" card (replaces the header pill). Static pages only: the editor never
// loads this file (index.html skips landing.js in app mode). Per-page target/label come from
// <body data-studio-cta data-studio-cta-label>. Dismissal is remembered for 7 days.
// Pages with data-studio-cta-disabled="true" or an inline URL hero form skip this popup entirely.
// Otherwise the card stays hidden while the left hero button is on screen, and returns when that button scrolls back in.
(() => {
  const KEY = 'dsk_studio_cta_dismissed_until';
  const DISMISS_MS = 7 * 24 * 60 * 60 * 1000;
  if (
    root.classList.contains('dsk-app') ||
    document.querySelector('.studio-cta') ||
    document.body.dataset.studioCtaDisabled === 'true' ||
    document.querySelector('#landing-url-kit-form')
  ) return;
  try { if (Number(localStorage.getItem(KEY)) > Date.now()) return; } catch {}
  const body = document.body;
  const href = body.dataset.studioCta || '/?editor=1';
  const label = body.dataset.studioCtaLabel || strings.ctaLabel;
  const primary = document.querySelector('.hero-copy a.button');
  if (!primary) return;
  let started = false;
  let card;
  let dismissed = false;
  let observer;
  // The hero button has left through the top of the screen. A button still below the fold does not count.
  const primaryScrolledAway = () => {
    const box = primary.getBoundingClientRect();
    return box.bottom <= 0;
  };
  function syncVisibility() {
    if (!card || dismissed) return;
    const visible = primaryScrolledAway();
    card.hidden = !visible;
    body.classList.toggle('has-studio-cta', visible);
    if (!visible) card.classList.remove('is-shown');
    else requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!card.hidden && !dismissed && primaryScrolledAway()) card.classList.add('is-shown');
    }));
  }
  const onScroll = () => {
    if (dismissed) return;
    if (primaryScrolledAway()) start();
    syncVisibility();
  };
  function start() {
    if (started || dismissed) return;
    started = true;
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = '/seo/studio-cta.css';
    css.onload = mount;
    document.head.appendChild(css);
  }
  function mount() {
    card = document.createElement('aside');
    card.className = 'studio-cta';
    card.setAttribute('aria-label', 'DevSnapKit Studio');
    card.innerHTML = '<button class="studio-cta__close" type="button" aria-label="' + strings.ctaCloseAria + '"><span aria-hidden="true">×</span></button>'
      + '<div class="studio-cta__top"><div><p class="studio-cta__eyebrow"><span aria-hidden="true">✦</span> ' + strings.ctaEyebrow + '</p>'
      + '<p class="studio-cta__title">' + strings.ctaTitle + '</p>'
      + '<p class="studio-cta__text">' + strings.ctaText + '</p></div>'
      + '<img class="studio-cta__visual" src="/seo/examples/cta-thumb.webp" width="336" height="237" alt="" loading="lazy" decoding="async"></div>'
      + '<p class="studio-cta__mini"><strong>DevSnapKit Studio</strong>' + strings.ctaMini + '</p>'
      + '<a class="studio-cta__button"><span></span><span aria-hidden="true">↗</span></a>'
      + '<p class="studio-cta__meta">' + strings.ctaMeta + '</p>';
    const link = card.querySelector('.studio-cta__button');
    link.setAttribute('href', href);
    link.firstChild.textContent = label;
    card.querySelector('.studio-cta__close').addEventListener('click', () => {
      dismissed = true;
      try { localStorage.setItem(KEY, String(Date.now() + DISMISS_MS)); } catch {}
      observer?.disconnect();
      card.remove();
      body.classList.remove('has-studio-cta');
      removeEventListener('scroll', onScroll);
      removeEventListener('resize', onScroll);
    });
    body.appendChild(card);
    syncVisibility();
  }
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);
  if ('IntersectionObserver' in window) {
    observer = new IntersectionObserver(onScroll);
    observer.observe(primary);
  }
  onScroll();
})();

// Hero demo video controls and reduced-motion respect.
(() => {
  const video = document.querySelector('#landing-hero-video');
  const toggle = document.querySelector('[data-hero-video-toggle]');
  if (!video || !toggle) return;
  const sync = () => {
    const paused = video.paused;
    toggle.textContent = paused ? strings.videoPlay : strings.videoPause;
    toggle.setAttribute('aria-label', paused ? strings.videoPlayAria : strings.videoPauseAria);
    toggle.setAttribute('aria-pressed', String(paused));
  };
  if (reducedMotion.matches) {
    video.removeAttribute('autoplay');
    video.pause();
  }
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches) video.pause();
    sync();
  });
  toggle.addEventListener('click', () => {
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  });
  video.addEventListener('play', sync);
  video.addEventListener('pause', sync);
  sync();
})();

// Progressive landing-page URL-to-Poster entry: visible by default (zero CLS) and hides only when /api/url-to-kit/config explicitly disables it.
(() => {
  const form = document.querySelector('#landing-url-kit-form');
  if (!form || root.classList.contains('dsk-app') || typeof fetch !== 'function') return;
  const input = document.querySelector('#landing-url-kit-input');
  const errorEl = form.querySelector('[data-landing-url-kit-error]');

  fetch('/api/url-to-kit/config', { method: 'GET', cache: 'no-store' })
    .then(res => (res.ok ? res.json() : null))
    .then(cfg => {
      if (cfg && cfg.enabled === true) {
        form.hidden = false;
        root.classList.remove('no-url-kit');
      } else {
        form.hidden = true;
        root.classList.add('no-url-kit');
      }
    })
    .catch(() => {});

  const showError = msg => {
    if (!errorEl) return;
    errorEl.textContent = msg;
    errorEl.hidden = !msg;
  };

  form.addEventListener('submit', e => {
    e.preventDefault();
    showError('');
    const raw = (input?.value || '').trim();
    if (!raw) {
      showError(strings.urlEmpty);
      input?.focus();
      return;
    }
    const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(raw) ? raw : `https://${raw}`;
    let parsed;
    try {
      parsed = new URL(withScheme);
    } catch {
      showError(strings.urlInvalid);
      return;
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      showError(strings.urlProtocol);
      return;
    }
    const host = parsed.hostname.toLowerCase().replace(/\.+$/, '');
    if (
      !host ||
      !host.includes('.') ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
      host.includes(':')
    ) {
      showError(strings.urlPrivate);
      return;
    }
    const target = form.dataset.studioTarget || '/?editor=1';
    window.DevSnapKitAnalytics?.track('seo_editor_open', { method: 'landing_url_form' });
    location.assign(`${target}#from_url=${encodeURIComponent(parsed.toString())}`);
  });
})();

// SEO landings can hand the chosen screenshot to the studio. The file never leaves the browser.
(() => {
  const inputs = document.querySelectorAll('[data-seo-upload]');
  if (!inputs.length) return;
  const href = document.body?.dataset?.studioCta || '/?editor=1';
  const go = async (files, zone) => {
    const images = [...files].filter(file => file.type.startsWith('image/'));
    const main = images[0];
    if (!main) return;
    if (main.size > 15 * 1024 * 1024 || images[1]?.size > 15 * 1024 * 1024) {
      const error = zone?.querySelector('[data-seo-upload-error]');
      if (error) error.textContent = strings.uploadTooLarge;
      return;
    }
    const api = window.DevSnapKitPendingImage;
    if (!api?.save) return;
    await api.save({ main, secondary: images[1] || null });
    window.DevSnapKitAnalytics?.track('seo_editor_open', { method: 'landing_file' });
    location.assign(href);
  };
  inputs.forEach(input => {
    const zone = input.closest('[data-seo-drop]') || input.parentElement;
    input.addEventListener('change', () => { void go(input.files || [], zone); });
    if (!zone) return;
    zone.addEventListener('dragover', event => { event.preventDefault(); zone.classList.add('is-dragging'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('is-dragging'));
    zone.addEventListener('drop', event => {
      event.preventDefault();
      zone.classList.remove('is-dragging');
      void go(event.dataTransfer?.files || [], zone);
    });
  });
})();
