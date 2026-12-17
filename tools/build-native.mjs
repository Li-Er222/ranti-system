/**
 * 构建 Capacitor 原生容器用的静态站点目录 www/。
 * 只复制运行所需资源（不含 tests / tools / node_modules / 文档），
 * 并把 Capacitor 插件打成 IIFE 注入 index.html，避免原生 WebView 里 404。
 *
 * 用法：node tools/build-native.mjs
 */
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const WWW = path.join(ROOT, 'www');

const COPY_FILES = ['index.html', 'manifest.webmanifest'];
const COPY_DIRS = ['css', 'icons', 'js'];

async function main() {
  await rm(WWW, { recursive: true, force: true });
  await mkdir(path.join(WWW, 'js', 'vendor'), { recursive: true });

  for (const file of COPY_FILES) {
    await cp(path.join(ROOT, file), path.join(WWW, file));
  }
  for (const dir of COPY_DIRS) {
    await cp(path.join(ROOT, dir), path.join(WWW, dir), { recursive: true });
  }

  // 1) 打包 Capacitor 运行时 + 5 个原生插件
  const outfile = path.join(WWW, 'js', 'vendor', 'capacitor-plugins.js');
  await build({
    entryPoints: [path.join(ROOT, 'src', 'native-plugins.js')],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['es2018'],
    minify: true,
    legalComments: 'none',
    outfile,
  });

  // 2) 注入原生插件脚本（defer 保证在 module 版 app.js 之前执行）
  const indexPath = path.join(WWW, 'index.html');
  let html = await readFile(indexPath, 'utf8');
  const appTag = '<script type="module" src="./js/app.js"></script>';
  if (!html.includes(appTag)) throw new Error('www/index.html 中未找到 app.js 入口脚本');
  html = html.replace(
    appTag,
    '<script defer src="./js/vendor/capacitor-plugins.js"></script>\n  ' + appTag,
  );
  await writeFile(indexPath, html, 'utf8');

  console.log('[build-native] 已生成 www/ 并注入 Capacitor 插件：js/vendor/capacitor-plugins.js');
}

main().catch((err) => {
  console.error('[build-native] 构建失败：', err);
  process.exit(1);
});
