const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const E = require('../miniprogram/utils/game-engine');
const root = path.resolve(__dirname, '..');
test('原生项目配置、十款游戏图和 1–12 格转盘素材完整', () => {
  const project = JSON.parse(fs.readFileSync(path.join(root, 'project.config.json')));
  assert.equal(project.projectname, '男人帮');
  const nativeRoot = path.join(root, project.miniprogramRoot);
  const app = JSON.parse(fs.readFileSync(path.join(nativeRoot, 'app.json')));
  assert.equal(app.window.navigationBarTitleText, '男人帮');
  for (const page of app.pages) for (const ext of ['js', 'json', 'wxml', 'wxss']) assert.ok(fs.existsSync(path.join(nativeRoot, `${page}.${ext}`)));
  for (const game of E.games) assert.ok(fs.existsSync(path.join(nativeRoot, 'assets', `${game.art}.png`)), game.id);
  for (const asset of ['dice-cup.png', 'crew-beach.jpg', 'crew-night.jpg']) assert.ok(fs.existsSync(path.join(nativeRoot, 'assets', asset)));
  for (let n = 1; n <= 12; n++) assert.ok(fs.existsSync(path.join(nativeRoot, 'assets', `wheel-${n}.png`)));
  const template = fs.readFileSync(path.join(nativeRoot, 'pages/index/index.wxml'), 'utf8');
  assert.ok(template.includes('男人帮')); assert.ok(!template.includes('微醺俱乐部'));
});
