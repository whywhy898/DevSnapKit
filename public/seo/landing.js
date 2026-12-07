const comparison = document.querySelector('[data-comparison]');
const reveal = document.querySelector('#reveal');
if (comparison && reveal) {
  const updateReveal = () => {
    const position = Number(reveal.value);
    comparison.style.setProperty('--reveal', `${position}%`);
    reveal.setAttribute('aria-valuetext', `${100 - position}% of the styled export revealed`);
  };
  reveal.addEventListener('input', updateReveal);
  updateReveal();
}

const root = document.documentElement;
const themeToggle = document.querySelector('.theme-toggle');
const systemTheme = matchMedia('(prefers-color-scheme: dark)');
const isDark = () => root.dataset.theme ? root.dataset.theme === 'dark' : systemTheme.matches;
const syncThemeLabel = () => {
  if (!themeToggle) return;
  themeToggle.textContent = isDark() ? 'Light' : 'Dark';
  themeToggle.setAttribute('aria-label', `Switch to ${isDark() ? 'light' : 'dark'} theme`);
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
  const label = body.dataset.studioCtaLabel || 'Open the Studio';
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
    card.innerHTML = '<button class="studio-cta__close" type="button" aria-label="Dismiss the studio card"><span aria-hidden="true">×</span></button>'
      + '<div class="studio-cta__top"><div><p class="studio-cta__eyebrow"><span aria-hidden="true">✦</span> DEVSNAPKIT STUDIO</p>'
      + '<p class="studio-cta__title">Turn screenshots into polished mockups</p>'
      + '<p class="studio-cta__text">Add a frame, background and headline, then export, right in your browser.</p></div>'
      + '<img class="studio-cta__visual" src="/seo/examples/cta-thumb.webp" width="336" height="237" alt="" loading="lazy" decoding="async"></div>'
      + '<p class="studio-cta__mini"><strong>DevSnapKit Studio</strong>Free • No uploads</p>'
      + '<a class="studio-cta__button"><span></span><span aria-hidden="true">↗</span></a>'
      + '<p class="studio-cta__meta">Free • 100% in-browser • No uploads</p>';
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
    toggle.textContent = paused ? 'Play' : 'Pause';
    toggle.setAttribute('aria-label', paused ? 'Play demo video' : 'Pause demo video');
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
      showError('Enter your public website URL (e.g. honeywerank.com).');
      input?.focus();
      return;
    }
    const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(raw) ? raw : `https://${raw}`;
    let parsed;
    try {
      parsed = new URL(withScheme);
    } catch {
      showError('Enter a valid http:// or https:// website URL.');
      return;
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      showError('Only http:// and https:// websites are supported.');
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
      showError('Localhost and raw IP addresses are not allowed.');
      return;
    }
    location.assign(`/?editor=1#from_url=${encodeURIComponent(parsed.toString())}`);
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
      if (error) error.textContent = 'That image is over 15MB. Choose a smaller screenshot.';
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
