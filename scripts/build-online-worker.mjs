import fs from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';
const root = process.cwd(); const dist = path.join(root, 'dist');
const mime = { '.html': 'text/html;charset=utf-8', '.js': 'text/javascript;charset=utf-8', '.css': 'text/css;charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml' };
const assets = {};
async function collect(directory, prefix = '') {
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    if (entry.name === 'server' || entry.name.startsWith('.')) continue;
    const file = path.join(directory, entry.name); const key = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) await collect(file, key);
    else { const type = mime[path.extname(file)]; if (type) assets[key] = { data: (await fs.readFile(file)).toString('base64'), type }; }
  }
}
await collect(dist);
if (!assets['/index.html']) throw new Error('先构建网页版，再打包联机服务');
await fs.mkdir(path.join(dist, 'server'), { recursive: true });
await build({
  entryPoints: [path.join(root, 'online/worker.mjs')], outfile: path.join(dist, 'server/index.js'), bundle: true, platform: 'browser', format: 'esm', target: 'es2022', minify: true,
  plugins: [{ name: 'embed-static-app', setup(build) {
    build.onResolve({ filter: /^\$embedded-assets$/ }, () => ({ path: 'static-app', namespace: 'embedded' }));
    build.onLoad({ filter: /.*/, namespace: 'embedded' }, () => ({ contents: `export default ${JSON.stringify(assets)};`, loader: 'js' }));
  } }]
});
const stat = await fs.stat(path.join(dist, 'server/index.js'));
console.log(`联机 Worker 已构建：${Object.keys(assets).length} 个内嵌静态文件，${(stat.size / 1024 / 1024).toFixed(2)} MB`);
