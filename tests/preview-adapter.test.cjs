const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { compile } = require('@vue/compiler-dom');
const adapterPromise = import(`data:text/javascript;base64,${fs.readFileSync(require.resolve('../preview/wxml-adapter.js')).toString('base64')}`);
test('联机房间的十款游戏界面能编译，画板组件模板完整', () => {
  for (const file of ['../preview/online-app.js', '../preview/online-canvas.js']) {
    const source = fs.readFileSync(require.resolve(file), 'utf8');
    const template = source.match(/template:\s*`([\s\S]*)`\s*\n?\s*};/)[1];
    assert.doesNotThrow(() => compile(template));
  }
});
test('完整原生模板可转换为浏览器模板并编译，比较运算不截断标签', async () => {
  const { wxmlToVue } = await adapterPromise;
  const source = fs.readFileSync(require.resolve('../miniprogram/pages/index/index.wxml'), 'utf8');
  const template = wxmlToVue(source);
  assert.doesNotThrow(() => compile(template));
  assert.ok(template.includes(':disabled="(editingPlayers.length >= 12)"'));
  assert.ok(!template.includes('wx:'));
});
test('嵌套骰子循环保留不同变量，input 事件对齐微信 detail.value', async () => {
  const { wxmlToVue } = await adapterPromise;
  const template = wxmlToVue('<view wx:for="{{dice}}" wx:key="index"><view wx:for="{{item.pips}}" wx:for-item="pip" wx:key="*this">{{pip}}</view></view><input bindinput="editPlayer"></input>');
  assert.ok(template.includes('(pip, index) in (item.pips)'));
  assert.ok(template.includes('detail: { value: $event.target.value }'));
  assert.doesNotThrow(() => compile(template));
});
test('原生标签选择器转为 HTML，CSS 属性名和类名保持完整', async () => {
  const { wxssToCss } = await adapterPromise;
  assert.equal(wxssToCss('page { color: red; }.brand view>text { text-align: center; width: 10rpx; }'), 'body { color: red; }.brand div>span { text-align: center; width: calc(var(--rpx) * 10); }');
});
test('原生触摸事件适配为指针事件，支持画板和多指轮盘', async () => {
  const { wxmlToVue } = await adapterPromise;
  const template = wxmlToVue('<canvas bindtouchstart="startDrawing" catchtouchmove="moveDrawing" bindtouchend="endDrawing"></canvas>');
  assert.ok(template.includes("@pointerdown=\"pointerSurface($event, 'startDrawing')\""));
  assert.ok(template.includes("@pointermove.prevent=\"pointerSurface($event, 'moveDrawing')\""));
  assert.doesNotThrow(() => compile(template));
});
test('子目录发布时照片与动态游戏素材使用同一个访问前缀', async () => {
  const { withAssetBase, wxmlToVue } = await adapterPromise;
  const base = '/chen-yijie-website/nanrenbang/';
  const template = withAssetBase('<image src="/assets/{{selected.art}}.png"></image>', base);
  assert.ok(template.includes(`${base}assets/{{selected.art}}.png`));
  assert.doesNotThrow(() => compile(wxmlToVue(template)));
  const photos = withAssetBase("const photo = '/assets/crew-beach.jpg';", base);
  assert.ok(photos.includes(`${base}assets/crew-beach.jpg`));
  assert.equal(withAssetBase('/assets/dice.png', '/'), '/assets/dice.png');
});
