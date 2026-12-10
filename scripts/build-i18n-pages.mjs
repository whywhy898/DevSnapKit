import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const { siteUrl, defaultLocale, locales, pairedPages, additionalSitemapPages, seoEntryLabels } = JSON.parse(read('shared/i18n/locales.json'));

const esc = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const url = pathname => new URL(pathname, siteUrl).href;
const readPage = (locale, id) => JSON.parse(read(`shared/i18n/pages/${locale}/${id}.json`));

function alternates(paths) {
  return [...Object.entries(paths), ['x-default', paths[defaultLocale]]];
}

function headAlternates(paths, locale) {
  return [
    ...alternates(paths).map(([code, pathname]) => `<link rel="alternate" hreflang="${esc(code)}" href="${esc(url(pathname))}">`),
    `<meta property="og:locale" content="${esc(locales[locale].ogLocale)}">`,
    ...Object.keys(paths).filter(code => code !== locale).map(code => `<meta property="og:locale:alternate" content="${esc(locales[code].ogLocale)}">`),
  ].join('\n');
}

function languageMenu(paths, locale, label) {
  const { shortLabel, nativeName } = locales[locale];
  const items = Object.entries(paths).map(([code, pathname]) =>
    `<li><a href="${esc(pathname)}" hreflang="${esc(code)}" lang="${esc(code)}"${code === locale ? ' aria-current="page"' : ''}>${esc(locales[code].nativeName)}</a></li>`,
  );
  return `<details class="lang-menu">
  <summary class="lang-toggle" aria-label="${esc(`${label}: ${nativeName}`)}"><span aria-hidden="true">🌐</span><span>${esc(shortLabel)}</span><span class="lang-caret" aria-hidden="true">▾</span></summary>
  <ul class="lang-menu-list" role="list">
    ${items.join('\n    ')}
  </ul>
</details>`;
}

function englishMarkup(html, page) {
  function replaceBlock(name, anchor, markup) {
    const start = `<!-- i18n:${name}:start -->`;
    const end = `<!-- i18n:${name}:end -->`;
    const block = [start, markup, end].join('\n');
    const index = html.indexOf(start);
    if (index !== -1) {
      const closing = html.indexOf(end, index);
      if (closing === -1) throw new Error(`Unclosed ${name} marker in ${page.id}`);
      html = html.slice(0, index) + block + html.slice(closing + end.length);
    } else {
      if (!html.includes(anchor)) throw new Error(`Missing ${name} insertion point in ${page.id}`);
      html = html.replace(anchor, () => `${block}\n${anchor}`);
    }
  }
  replaceBlock('head', '</head>', headAlternates(page.paths, defaultLocale));
  replaceBlock('menu', '<button class="theme-toggle"', languageMenu(page.paths, defaultLocale, 'Language'));
  return html;
}

function studioTarget(page, locale) {
  const query = new URLSearchParams({ editor: '1' });
  const options = {
    'og-image-generator': { aspect: 'og', scene: 'og' },
    'screenshot-beautifier': {},
    'product-hunt-image-maker': { mode: 'duo', scene: 'producthunt', slots: '2' },
    'add-text-to-image': { tool: 'text' },
  }[page.id];
  if (options) {
    for (const [key, value] of Object.entries(options)) query.set(key, value);
    query.set('from', page.id);
  }
  if (locale !== defaultLocale) query.set('lang', locale);
  return `/?${query}`;
}

function asset(source) {
  const allowed = /^\/(?:seo\/examples\/[\w.-]+|welcome\/[\w.-]+|seo\/(?:text-guide\.css|text-demo\.js|video\/add-text-flow(?:\.mp4|-poster\.webp|\.[a-z]+\.vtt)))$/;
  if (!allowed.test(source) || !fs.statSync(path.join(root, 'public', source), { throwIfNoEntry: false })?.isFile()) {
    throw new Error(`Unknown localized asset ${source}`);
  }
  return esc(source);
}

function imageMarkup(image, loading = 'loading="lazy" decoding="async"') {
  return `<img src="${asset(image.src)}" width="${esc(image.width)}" height="${esc(image.height)}" alt="${esc(image.alt)}" ${loading}>`;
}

function renderForm(form, target) {
  return `<form id="landing-url-kit-form" class="hero-url-kit" data-landing-url-kit data-studio-target="${esc(target)}" novalidate>
  <div class="hero-url-kit__kicker">${esc(form.eyebrow)}</div>
  <div class="hero-url-kit__shell">
    <div class="hero-url-kit__input-wrap"><input id="landing-url-kit-input" type="text" inputmode="url" autocomplete="url" placeholder="${esc(form.placeholder)}" aria-label="${esc(form.label)}"></div>
    <button type="submit" class="hero-url-kit__btn">${esc(form.submit)} <span aria-hidden="true">→</span></button>
  </div>
  <p class="hero-url-kit__error" data-landing-url-kit-error hidden role="alert"></p>
</form>
<p class="hero-alt-row">${esc(form.alternative)} <a class="hero-alt-link" href="${esc(target)}">${esc(form.upload)} <span aria-hidden="true">↗</span></a></p>`;
}

function renderUpload(upload) {
  return `<label class="hero-drop" data-seo-drop>
  <input data-seo-upload type="file" accept="image/*"${upload.multiple === true ? ' multiple' : ''} aria-label="${esc(upload.label)}">
  <span class="hero-drop-title">${esc(upload.title)}</span><span class="hero-drop-hint">${esc(upload.hint)}</span>
  <span class="hero-drop-error" data-seo-upload-error role="alert"></span>
</label>`;
}

function renderArt(content) {
  if (content.video) return `<div class="hero-art"><div class="hero-stage hero-stage--video"><div class="hero-demo-frame" data-hero-video-wrap>
    <video id="landing-hero-video" class="hero-demo-video" width="1280" height="720" autoplay muted loop playsinline preload="metadata" poster="/welcome/url-to-kit-hero-poster.webp" aria-label="${esc(content.video.label)}">
      <source src="/welcome/url-to-kit-hero.mp4" type="video/mp4">
    </video>
    <button type="button" class="hero-demo-toggle" data-hero-video-toggle aria-label="${esc(content.video.pauseLabel)}" aria-pressed="false">${esc(content.video.pause)}</button>
  </div></div></div>`;
  const image = imageMarkup(content.image, 'fetchpriority="high"');
  if (content.original) return `<div class="hero-art"><div class="hero-stage"><figure class="finished-shot">${image}</figure></div>
    <figure class="source-shot">${imageMarkup(content.original)}<figcaption>${esc(content.original.caption)}</figcaption></figure></div>`;
  return `<figure class="guide-figure">${image}<figcaption>${esc(content.image.caption)}</figcaption></figure>`;
}

function imageLink(source, label) {
  return `<a href="${asset(source)}" target="_blank" rel="noopener">${esc(label)}</a>`;
}

function renderComparison({ comparison, original, secondaryOriginal, image }) {
  const links = (comparison.links ?? []).map(link => imageLink(link.src, link.label));
  if (comparison.source) {
    const source = new URL(comparison.source.href);
    if (source.protocol !== 'https:') throw new Error(`Invalid comparison source ${source.href}`);
    links.unshift(`<a href="${esc(source.href)}" target="_blank" rel="noopener">${esc(comparison.source.label)}</a>`);
  }
  return `<section class="comparison-section wrap reveal" aria-labelledby="comparison-title">
  <div class="section-heading"><h2 id="comparison-title">${esc(comparison.title)}</h2><p>${esc(comparison.description)}</p></div>
  <div class="comparison" data-comparison>
    <div class="compare-stage"><div class="compare-before${secondaryOriginal ? ' compare-source-pair' : ''}">${imageMarkup(original)}${secondaryOriginal ? imageMarkup(secondaryOriginal) : ''}</div><div class="compare-after">${imageMarkup(image)}</div><div class="compare-divider" aria-hidden="true"><span>↔</span></div></div>
    <div class="compare-key"><span>${esc(comparison.original)}</span><span>${esc(comparison.styled)}</span></div>
    <div class="compare-control"><label for="reveal">${esc(comparison.label)}</label><input id="reveal" type="range" min="0" max="100" value="50" aria-label="${esc(comparison.rangeLabel)}" aria-valuetext="${esc(comparison.valueText)}"></div>
  </div>
  <p class="image-caption">${esc(comparison.caption)}${links.length ? ' ' + links.join(' / ') : ''}</p>
</section>`;
}

function renderUseSection({ useCases, scenarios }) {
  const section = useCases ?? scenarios;
  if (!section) return '';
  const cards = section.items.map(({ eyebrow, title, description, image, links = [], source }) => {
    const sourceUrl = source ? new URL(source.href) : null;
    if (sourceUrl && sourceUrl.protocol !== 'https:') throw new Error(`Invalid case source ${sourceUrl.href}`);
    const caseLinks = links.map(link => imageLink(link.src, link.label));
    if (sourceUrl) caseLinks.unshift(`<a href="${esc(sourceUrl.href)}" target="_blank" rel="noopener">${esc(source.label)}</a>`);
    const copy = `${eyebrow ? `<p class="eyebrow">${esc(eyebrow)}</p>` : ''}<h3>${esc(title)}</h3><p>${esc(description)}</p>${caseLinks.length ? `<p class="example-links">${caseLinks.join(' ')}</p>` : ''}`;
    return scenarios ? `<article data-scenario>${copy}</article>` : `<article><div class="use-image">${imageMarkup(image)}</div><div class="use-copy">${copy}</div></article>`;
  });
  return `<section class="use-section wrap reveal" aria-labelledby="uses-title">
    <div class="section-heading"><h2 id="uses-title">${esc(section.title)}</h2><p>${esc(section.intro)}</p></div>
    <div class="${scenarios ? 'scenario-grid' : 'use-grid'}">${cards.join('\n    ')}</div>
  </section>`;
}

function renderTextVideo(demo, locale) {
  const video = asset('/seo/video/add-text-flow.mp4');
  const poster = asset('/seo/video/add-text-flow-poster.webp');
  const captions = asset(`/seo/video/add-text-flow.${locale}.vtt`);
  const player = `<div class="hero-demo">
    <h2 class="sr-only" id="text-demo-title">${esc(demo.title)}</h2>
    <div class="demo-slot" data-demo-slot><div class="demo-media" data-demo-frame>
      <video data-demo-player controls muted playsinline preload="metadata" width="1280" height="720" poster="${poster}" aria-labelledby="text-demo-title" aria-describedby="text-demo-description">
        <source src="${video}" type="video/mp4">
        <track kind="captions" src="${captions}" srclang="${locale}" label="${esc(locales[locale].nativeName)}">
        <a href="${video}">${esc(demo.open)}</a>
      </video>
      <button class="demo-toggle" data-demo-play type="button" hidden aria-label="${esc(demo.play)}"><span data-demo-icon aria-hidden="true">▶</span></button>
      <button class="demo-expand" data-demo-expand type="button" hidden aria-label="${esc(demo.expand)}"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/></svg></button>
    </div></div>
    <p id="text-demo-description" class="sr-only">${esc(demo.description)}</p>
    <p class="demo-status" data-demo-status role="status" hidden></p>
  </div>`;
  const dialog = `<dialog class="demo-dialog" data-demo-dialog aria-labelledby="text-demo-title"><button class="demo-close" data-demo-close type="button" aria-label="${esc(demo.close)}">×</button><div data-demo-expanded-slot></div></dialog>`;
  return { player, dialog };
}

function renderTextGuide(guide, workflow, cta, locale) {
  const keys = names => names.map(name => `<kbd>${name}</kbd>`).join(' + ');
  const steps = guide.steps.map(({ title, description, image, caption, shortcuts }, index) => `<li>
    <div class="guide-copy"><p class="eyebrow">0${index + 1}</p><h3>${esc(title)}</h3><p>${esc(description)}</p>${shortcuts ? `<p>Windows: ${keys(['Win', 'Shift', 'S'])}. Mac: ${keys(['Shift', 'Command', '4'])}. ${esc(shortcuts)}</p>` : ''}</div>
    <figure>${imageMarkup(image)}<figcaption>${esc(caption)}</figcaption></figure>
  </li>`);
  const relatedLink = ({ page, path: pathname, label }) => {
    const href = page ? pairedPages.find(item => item.id === page)?.paths[locale] : pathname;
    if (!href || (!page && !additionalSitemapPages.some(item => item.path === href))) throw new Error(`Unknown related page ${page ?? pathname}`);
    return `<a class="text-link" href="${esc(href)}"${page ? '' : ' hreflang="en"'}>${esc(label)}</a>`;
  };
  const body = `<section class="workflow-section text-guide" id="how-it-works" aria-labelledby="workflow-title"><div class="wrap">
    <div class="section-heading guide-heading"><h2 id="workflow-title" tabindex="-1">${esc(workflow.title)}</h2><p>${esc(workflow.intro)}</p></div>
    <ol class="guide-steps">${steps.join('\n    ')}</ol>
    <aside class="guide-note"><h3>${esc(guide.note.title)}</h3><p>${esc(guide.note.text)} ${guide.note.links.map(relatedLink).join(' / ')}</p></aside>
    <div class="guide-action"><p>${esc(guide.action.text)}</p>${cta(guide.action.label, '', 'data-guide-editor')}</div>
  </div></section>`;
  const related = guide.related ? `<section class="related wrap" aria-labelledby="size-tip"><h2 id="size-tip">${esc(guide.related.title)}</h2><p class="hero-description">${guide.related.links.map(relatedLink).join(' / ')}</p></section>` : '';
  return { body, related };
}

function schemaFor(content, canonical, locale, englishHome) {
  if (content.application) {
    const scripts = [...englishHome.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    const schema = scripts.map(([, json]) => JSON.parse(json)).find(item => item['@type'] === 'WebApplication');
    if (!schema) throw new Error('Missing base WebApplication schema');
    const { description, free, pro, proDescription } = content.application;
    const [freeOffer, proOffer] = schema.offers;
    const { browserRequirements, ...base } = schema;
    return { ...base, description, url: canonical, inLanguage: locale, offers: [
      { ...freeOffer, name: free }, { ...proOffer, name: pro, description: proDescription, url: canonical },
    ] };
  }
  return {
    '@context': 'https://schema.org', '@type': 'FAQPage', inLanguage: locale,
    mainEntity: content.faq.map(([question, answer]) => ({
      '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer },
    })),
  };
}

function renderPage(page, locale, content, site, englishHome) {
  const { meta, hero, navigation, workflow, features, closing } = content;
  const home = pairedPages.find(item => item.id === 'home').paths[locale];
  const canonical = url(page.paths[locale]);
  const target = studioTarget(page, locale);
  const faq = content.faq.map(([q, a, link]) => {
    const href = link && pairedPages.find(item => item.id === link.page)?.paths[locale];
    if (link && !href) throw new Error(`Unknown FAQ link ${link.page} in ${page.id}`);
    return `<details><summary>${esc(q)}</summary><p>${esc(a)}${href ? ` <a class="text-link" href="${esc(href)}">${esc(link.label)}</a>` : ''}</p></details>`;
  });
  const brand = (width, withStudio = false) => `<a class="brand" href="${esc(home)}" aria-label="${esc(site.home)}"><img src="/favicon.svg" alt="" width="${width}" height="${width}">DevSnap<span>Kit</span>${withStudio ? '<small>STUDIO</small>' : ''}</a>`;
  const sectionLink = (section, label) => `<a href="#${section}">${esc(label)}</a>`;
  const cta = (label, id = '', marker = '') => `<a${id ? ` id="${id}"` : ''}${marker ? ` ${marker}` : ''} class="button" href="${esc(target)}">${esc(label)} <span aria-hidden="true">↗</span></a>`;
  const isGuide = page.id === 'url-to-launch-image';
  const textGuide = content.textGuide;
  const textVideo = textGuide && renderTextVideo(textGuide.demo, locale);
  const textWorkflow = textGuide && renderTextGuide(textGuide, workflow, cta, locale);
  const ratio = content.caseRatio ?? (content.original && `${content.image.width}/${content.image.height}`);
  if (ratio && !/^\d+\/\d+$/.test(ratio)) throw new Error(`Invalid case ratio in ${page.id}`);
  const bodyStyle = ratio ? ` style="--case-ratio:${ratio}"` : '';
  const bodyClass = `localized-landing${content.video ? ' localized-home' : ' task-page'}${isGuide ? ' guide-page' : ''}${textGuide ? ' text-task' : ''}`;
  const siteLinks = pairedPages.filter(item => item.paths[locale]).map(item =>
    `<a href="${esc(item.paths[locale])}"${item.id === page.id ? ' aria-current="page"' : ''}>${esc(site.pages[item.id])}</a>`,
  );
  const ld = JSON.stringify(schemaFor(content, canonical, locale, englishHome)).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="${esc(locale)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">
  <title>${esc(meta.title)}</title>
  <meta name="description" content="${esc(meta.description)}">
  <link rel="canonical" href="${esc(canonical)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="DevSnapKit">
  <meta property="og:title" content="${esc(meta.title)}">
  <meta property="og:description" content="${esc(meta.description)}">
  <meta property="og:url" content="${esc(canonical)}">
  <meta property="og:image" content="${esc(url(meta.image))}">
  ${meta.imageWidth ? `<meta property="og:image:width" content="${esc(meta.imageWidth)}">\n  ` : ''}${meta.imageHeight ? `<meta property="og:image:height" content="${esc(meta.imageHeight)}">\n  ` : ''}<meta property="og:image:alt" content="${esc(meta.imageAlt)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(meta.title)}">
  <meta name="twitter:description" content="${esc(meta.description)}">
  <meta name="twitter:image" content="${esc(url(meta.image))}">
  <meta name="twitter:image:alt" content="${esc(meta.imageAlt)}">
  ${headAlternates(page.paths, locale).replaceAll('\n', '\n  ')}
  <link rel="preload" href="/seo/manrope-latin.woff2" as="font" type="font/woff2" crossorigin>${content.video ? '\n  <link rel="preload" href="/welcome/url-to-kit-hero-poster.webp" as="image" fetchpriority="high">' : ''}
  <link rel="stylesheet" href="/seo/landing.css">${isGuide ? '\n  <link rel="stylesheet" href="/seo/guide.css">' : ''}
  ${textGuide ? `<link rel="stylesheet" href="${asset('/seo/text-guide.css')}">` : ''}
  <script>try{const t=localStorage.getItem('devsnapkit_landing_theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch{}</script>
  <script type="application/ld+json">${ld}</script>
  <script src="/seo/pending-image.js" defer></script>
  <script src="/seo/attribution.js" defer></script>
  <script src="/seo/landing.js" defer></script>
  ${textGuide ? `<script src="${asset('/seo/text-demo.js')}" defer></script>` : ''}
</head>
<body class="${bodyClass}"${bodyStyle} data-studio-cta="${esc(target)}" data-studio-cta-label="${esc(hero.cta)}"${content.form ? ' data-studio-cta-disabled="true"' : ''}>
  <a class="skip-link" href="#main">${esc(site.skip)}</a>
  <header class="site-header wrap">
    ${brand(30, true)}
    <nav aria-label="${esc(site.nav)}">
      ${sectionLink('features', navigation.features)}${sectionLink('how-it-works', navigation.workflow)}${sectionLink('questions', navigation.faq)}
      ${languageMenu(page.paths, locale, site.language)}
      <button class="theme-toggle" type="button" aria-label="${esc(site.themeAria)}">${esc(site.theme)}</button>
    </nav>
  </header>
  <main id="main">
    <section class="hero${isGuide ? ' guide-hero' : ''} wrap" aria-labelledby="hero-title">
      <div class="hero-copy">
        <p class="eyebrow">${esc(hero.eyebrow)}</p>
        <h1 id="hero-title">${esc(hero.title)}${hero.accent ? ` <span>${esc(hero.accent)}</span>` : ''}</h1>
        <p class="hero-description">${esc(hero.description)}</p>
        <div class="hero-actions">
          ${content.upload ? renderUpload(content.upload) : ''}
          ${cta(hero.cta, content.form ? 'landing-default-cta' : '')}
          ${content.form ? renderForm(content.form, target) : ''}
        </div>${hero.facts ? `\n        <p class="hero-meta">${esc(hero.facts)}</p>` : ''}
        ${hero.small ? `<p class="hero-small">${esc(hero.small)}</p>` : ''}
      </div>
      ${textVideo ? textVideo.player : renderArt(content)}
    </section>
    ${textVideo ? textVideo.dialog : ''}
    <div class="benefits wrap">${content.benefits.map(([title, text]) => `<p>${esc(title)}<span>${esc(text)}</span></p>`).join('')}</div>
    ${content.comparison ? renderComparison(content) : ''}
    ${textWorkflow ? textWorkflow.body : `<section class="workflow-section" id="how-it-works" aria-labelledby="workflow-title">
      <div class="wrap workflow-layout reveal"><div class="section-heading"><h2 id="workflow-title">${esc(workflow.title)}</h2><p>${esc(workflow.intro)}</p></div>
        <ol class="steps">${workflow.steps.map(([title, text], index) => `<li><span class="step-number" aria-hidden="true">${index + 1}</span><div><h3>${esc(title)}</h3><p>${esc(text)}</p></div></li>`).join('\n          ')}</ol>
      </div>
    </section>`}
    <section class="details-section wrap reveal" id="features" aria-labelledby="details-title">
      <div class="details-intro"><p class="eyebrow">${esc(features.eyebrow)}</p><h2 id="details-title">${esc(features.title)}</h2>${features.image ? `<div class="detail-image">${imageMarkup(features.image)}</div>` : ''}</div>
      <div class="detail-list">${features.items.map(([title, text]) => `<article><h3>${esc(title)}</h3><p>${esc(text)}</p></article>`).join('\n        ')}</div>
    </section>
    ${renderUseSection(content)}
    <section class="faq-section wrap reveal" id="questions" aria-labelledby="questions-title">
      <h2 id="questions-title">${esc(navigation.faq)}</h2>
      <div class="faq-list">${faq.join('\n        ')}</div>
    </section>
    <section class="closing wrap reveal"><div class="closing-panel"><div><h2>${esc(closing.title)}</h2><p>${esc(closing.description)}</p></div>${cta(closing.cta)}</div></section>
  </main>
  ${textWorkflow ? textWorkflow.related : ''}
  <nav class="tools-nav wrap" aria-label="${esc(site.tools)}">${siteLinks.join('')}</nav>
  <nav class="tools-nav guides-nav wrap" aria-label="${esc(site.guides)}"><span>${esc(site.guides)}</span>${site.englishGuides.map(link => `<a href="${esc(link.path)}" hreflang="${esc(defaultLocale)}">${esc(link.label)}</a>`).join('')}</nav>
  <footer class="site-footer wrap">${brand(24)}<p>${esc(site.footerText)}</p><div>
    <a href="${esc(target)}">${esc(site.footerStudio)}</a><a href="/terms/" hreflang="${esc(defaultLocale)}">${esc(site.terms)}</a><a href="/privacy/" hreflang="${esc(defaultLocale)}">${esc(site.privacy)}</a><a href="mailto:support@devsnapkit.com">${esc(site.contact)}</a>
  </div></footer>
</body>
</html>
`;
}

function renderSitemap() {
  const entries = Object.keys(locales).flatMap(locale => {
    const localized = pairedPages.flatMap(page => page.paths[locale] ? [{ path: page.paths[locale], lastmod: page.lastmod?.[locale], paths: page.paths }] : []);
    return locale === defaultLocale ? [...localized, ...additionalSitemapPages] : localized;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries.map(entry => `  <url>
    <loc>${esc(url(entry.path))}</loc>${entry.lastmod ? `\n    <lastmod>${esc(entry.lastmod)}</lastmod>` : ''}${entry.paths ? alternates(entry.paths).map(([code, pathname]) => `\n    <xhtml:link rel="alternate" hreflang="${esc(code)}" href="${esc(url(pathname))}"/>`).join('') : ''}
  </url>`).join('\n')}
</urlset>
`;
}

function renderAttribution() {
  const defaultPaths = Object.keys(seoEntryLabels).map(id =>
    pairedPages.find(page => page.id === id)?.paths[defaultLocale] ?? `/${id}/`,
  );
  const localizedPaths = Object.keys(locales).filter(locale => locale !== defaultLocale).flatMap(locale =>
    pairedPages.flatMap(page => page.paths[locale] ? [page.paths[locale]] : []),
  );
  const localePrefixes = Object.fromEntries(Object.entries(locales).map(([locale, { prefix }]) => [locale, prefix]));
  const source = read('public/seo/attribution.js').replace(/\r\n/g, '\n');
  const block = /  \/\* i18n:attribution:start \*\/[\s\S]*?  \/\* i18n:attribution:end \*\//;
  if (!block.test(source)) throw new Error('Missing locale registry marker in attribution.js');
  return source.replace(block, () => [
    '  /* i18n:attribution:start */',
    `  const defaultLocale = ${JSON.stringify(defaultLocale)};`,
    `  const localePrefixes = ${JSON.stringify(localePrefixes)};`,
    `  const paths = ${JSON.stringify([...defaultPaths, ...localizedPaths])};`,
    '  /* i18n:attribution:end */',
  ].join('\n'));
}

export function renderI18nPages() {
  const outputs = new Map();
  const englishHome = read('index.html');
  for (const page of pairedPages) {
    for (const [locale, pathname] of Object.entries(page.paths)) {
      const file = pathname === '/' ? 'index.html' : `public${pathname}index.html`;
      const html = locale === defaultLocale
        ? englishMarkup(read(file), page)
        : renderPage(page, locale, readPage(locale, page.id), readPage(locale, 'home').site, englishHome).replace(/^[ \t]+$/gm, '');
      outputs.set(file, html.replace(/\r\n/g, '\n'));
    }
  }
  outputs.set('public/sitemap.xml', renderSitemap());
  outputs.set('public/seo/attribution.js', renderAttribution());
  return outputs;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  let stale = 0;
  for (const [file, content] of renderI18nPages()) {
    const output = path.join(root, file);
    if (fs.existsSync(output) && fs.readFileSync(output, 'utf8') === content) continue;
    if (check) {
      console.error(`Out of date: ${file}`);
      stale++;
    } else {
      fs.mkdirSync(path.dirname(output), { recursive: true });
      fs.writeFileSync(output, content, 'utf8');
    }
  }
  if (stale) process.exitCode = 1;
}
