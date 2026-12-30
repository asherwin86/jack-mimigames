import { defineConfig } from 'vite';
import { cpSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, normalize, relative, resolve, extname } from 'node:path';
import { CATALOG } from './src/games/catalog.js';

const SITE = (process.env.SITE_URL || 'https://mimi-games-hzi0.onrender.com').replace(/\/$/, '');
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * Unity games (unity-builds/<id>/: a Unity WebGL build plus its page). They are big, so they live on the website
 * only: copied to dist/unity/<id>/ for a website build, left out when MIMI_APP_BUILD=1 (the Windows and Android
 * app builds set it), never saved by the offline cache (see the skip list in precacheList below and public/sw.js).
 * The dev server serves them at /unity/<id>/ too.
 */
const UNITY_SRC = resolve('unity-builds');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.data': 'application/octet-stream', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };
function unityGames() {
  let outDir = resolve('dist');
  return {
    name: 'unity-games',
    configResolved(config) { outDir = resolve(config.root, config.build.outDir); },
    configureServer(server) {
      server.middlewares.use('/unity', (req, res, next) => {
        let rel = decodeURIComponent((req.url || '/').split('?')[0]);
        if (rel.endsWith('/')) rel += 'index.html';
        const file = normalize(join(UNITY_SRC, rel));
        if (!file.startsWith(UNITY_SRC) || !existsSync(file) || !statSync(file).isFile()) { next(); return; }
        res.setHeader('Content-Type', MIME[extname(file).toLowerCase()] || 'application/octet-stream');
        res.end(readFileSync(file));
      });
    },
    closeBundle() {
      if (process.env.MIMI_APP_BUILD === '1' || !existsSync(UNITY_SRC)) return;
      try { cpSync(UNITY_SRC, join(outDir, 'unity'), { recursive: true }); } catch (e) { console.error('Could not copy the Unity builds:', e.message); }
    },
  };
}

/** Search-engine extras: crawlable text and structured data built from the game catalogue, plus robots.txt and sitemap.xml. */
function seo() {
  return {
    name: 'seo',
    transformIndexHtml(html) {
      const ld = {
        '@context': 'https://schema.org',
        '@graph': [
          { '@type': 'WebSite', name: '100 Mimi Games', url: `${SITE}/`, inLanguage: 'en' },
          {
            '@type': 'WebApplication', name: '100 Mimi Games', url: `${SITE}/`, applicationCategory: 'GameApplication', operatingSystem: 'Any',
            description: `A free 3D arcade with ${CATALOG.length} mini-games, Blockcraft, Kart Circuit and more. Play in your browser, install it, or get the Windows and Android apps.`,
            image: `${SITE}/og-image.png`, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
          },
          {
            '@type': 'ItemList', name: 'Games in 100 Mimi Games',
            itemListElement: CATALOG.map((g, i) => ({ '@type': 'ListItem', position: i + 1, item: { '@type': 'VideoGame', name: g.name, description: g.blurb, genre: g.tags, url: `${SITE}/#/${g.id}`, gamePlatform: 'Web browser' } })),
          },
        ],
      };
      const list = CATALOG.map((g) => `<li><strong>${esc(g.name)}</strong> - ${esc(g.blurb)}</li>`).join('');
      const text = `<noscript><h1>100 Mimi Games</h1><p>A free 3D arcade with ${CATALOG.length} mini-games you can play right in your browser: puzzles, board and card games, action, racing, sport, and Blockcraft, a build-anything sandbox. It needs JavaScript to run.</p><ul>${list}</ul></noscript>`;
      return html
        .replace('</head>', `    <script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>\n  </head>`)
        .replace('<div id="app">', `${text}\n    <div id="app">`);
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n` });
      const today = new Date().toISOString().slice(0, 10);
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${SITE}/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>\n</urlset>\n` });
    },
  };
}

/** After the build, list every file in dist/ (bar videos and the service worker itself) in dist/precache.json, so
 *  public/sw.js can save the whole arcade for offline use the first time the site is opened. */
function precacheList() {
  return {
    name: 'precache-list',
    apply: 'build',
    closeBundle() {
      const root = 'dist';
      const files = [];
      const walk = (dir) => {
        for (const name of readdirSync(dir)) {
          const full = join(dir, name);
          if (statSync(full).isDirectory()) walk(full);
          else files.push(relative(root, full).split('\\').join('/'));
        }
      };
      try { walk(root); } catch { return; }
      const skip = /\.(mp4|webm|map)$|^sw\.js$|^precache\.json$|^unity\//i;
      writeFileSync(join(root, 'precache.json'), JSON.stringify(['./', ...files.filter((f) => !skip.test(f))]));
      // Stamp the service worker with this build, so every deploy installs a fresh one (and drops the old cache).
      try {
        const sw = readFileSync(join(root, 'sw.js'), 'utf8');
        writeFileSync(join(root, 'sw.js'), sw.replace("'mimi-arcade-v1'", `'mimi-arcade-${Date.now().toString(36)}'`));
      } catch { /* no service worker in this build */ }
    },
  };
}

/**
 * The dev server only: Corruption's sealed copy of the arcade has no address of its own (browsers call its origin "null"), and Vite
 * only hands its files to pages from this computer, so the copy stayed black. This lets the copy load them, but only while one of
 * our own pages has a copy open: the browser says which page asked for the copy, and another site cannot fake that.
 */
function sealedCopy() {
  const OPEN = 10 * 60 * 1000;
  let until = 0;
  return {
    name: 'sealed-copy',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const now = Date.now();
        if (/[?&]corruptcopy=1(&|$)/.test(req.url || '')) {
          try { if (new URL(req.headers.referer).host === req.headers.host) until = now + OPEN; } catch { /* nobody we know asked for it */ }
        }
        if (req.headers.origin === 'null' && now < until) { until = now + OPEN; res.setHeader('Access-Control-Allow-Origin', '*'); }
        next();
      });
    },
  };
}

export default defineConfig({
  base: './',
  define: { __BUILD__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ')) },
  plugins: [sealedCopy(), seo(), unityGames(), precacheList()],
  // host: true binds every interface, so the LAN URL works from a phone
  // or another machine, not just localhost.
  server: { open: true, host: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
