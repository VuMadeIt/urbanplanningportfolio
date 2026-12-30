import { defineConfig } from 'vite';
import { readFileSync, writeFileSync } from 'node:fs';

// lab.html is not written by hand: it is the real page, marked `data-lab`, so the test site can never drift from the site.
const lab = () => {
  const mark = (html) => html.replace('<html lang="en">', '<html lang="en" data-lab>').replace('</title>', ', test site</title>\n  <meta name="robots" content="noindex">');
  return {
    name: 'lab',
    configureServer(server) {
      server.middlewares.use('/lab.html', async (req, res) => {
        res.setHeader('Content-Type', 'text/html');
        res.end(await server.transformIndexHtml('/index.html', mark(readFileSync('index.html', 'utf8'))));
      });
    },
    writeBundle({ dir }) { writeFileSync(`${dir}/lab.html`, mark(readFileSync(`${dir}/index.html`, 'utf8'))); },
  };
};

// The page is built with the latest saved counts in it, so nobody ever sees old numbers, even without JavaScript.
const counts = () => JSON.parse(readFileSync('public/stats.json', 'utf8'));
const bake = () => ({
  name: 'bake-counts',
  transformIndexHtml(html) {
    const now = counts();
    return html.replace(/(<span[^>]*data-stat="([^"]+)"[^>]*>)[\d,]+(?=<\/span>)/g, (all, tag, path) => {
      const v = path.split('.').reduce((o, k) => o?.[k], now);
      return Number.isFinite(v) ? tag.replace(/data-count="\d+"/, `data-count="${v}"`) + v.toLocaleString('en-CA') : all;
    });
  },
});

// The 3D station's code is asked for with the page, not after the page's own script has run.
const early = () => ({
  name: 'early-station',
  transformIndexHtml: {
    order: 'post',
    handler(html, { bundle, path }) {
      if (!path.endsWith('index.html')) return html;
      const chunk = Object.values(bundle || {}).find((c) => c.isDynamicEntry && c.facadeModuleId?.endsWith('src/world/index.js'));
      return chunk ? [{ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: `/${chunk.fileName}` }, injectTo: 'head' }] : html;
    },
  },
});

export default defineConfig({
  define: { __STATS__: JSON.stringify(counts()) },
  plugins: [bake(), early(), lab()],
  build: { chunkSizeWarningLimit: 900, rollupOptions: { input: { index: 'index.html', resume: 'resume.html' } } },
});
