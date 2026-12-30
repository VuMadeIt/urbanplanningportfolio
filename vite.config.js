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

export default defineConfig({
  define: { __STATS__: JSON.stringify(counts()) },
  plugins: [bake(), lab()],
  build: { chunkSizeWarningLimit: 900, rollupOptions: { input: { index: 'index.html', resume: 'resume.html' } } },
});
