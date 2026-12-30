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

export default defineConfig({
  plugins: [lab()],
  build: { chunkSizeWarningLimit: 900, rollupOptions: { input: { index: 'index.html', resume: 'resume.html' } } },
});
