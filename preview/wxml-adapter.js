// The browser preview renders the actual native WXML, WXSS and Page logic.
// Only the platform bindings below are adapted; game rules have one implementation.
function decode(value) { return value.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"'); }
function escape(value) { return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;'); }
function expression(value) { return decode(value).replace(/^\{\{([\s\S]*)\}\}$/, '$1'); }
function attributeValue(value) {
  const parts = decode(value).split(/(\{\{[\s\S]*?\}\})/g).filter(Boolean);
  return parts.map(part => part.startsWith('{{') ? `(${expression(part)})` : JSON.stringify(part)).join(' + ');
}
export function wxmlToVue(source) {
  const tags = { view: 'div', text: 'span', image: 'img', block: 'template' };
  return source.replace(/<([a-z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g, (_, tag, rest) => {
    const attrs = [...rest.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)].map(m => [m[1], m[2]]);
    const get = key => attrs.find(a => a[0] === key)?.[1];
    const item = get('wx:for-item') || 'item';
    const index = get('wx:for-index') || 'index';
    const converted = [];
    for (const [key, value] of attrs) {
      if (key === 'wx:for-item' || key === 'wx:for-index' || key === 'mode') continue;
      if (key === 'wx:for') converted.push(`v-for="${escape(`(${item}, ${index}) in (${expression(value)})`)}"`);
      else if (key === 'wx:key') converted.push(`:key="${escape(value === '*this' ? item : value === 'index' ? index : `${item}.${value}`)}"`);
      else if (key === 'wx:if' || key === 'wx:elif') converted.push(`${key === 'wx:if' ? 'v-if' : 'v-else-if'}="${escape(expression(value))}"`);
      else if (key === 'wx:else') converted.push('v-else');
      else if (key === 'bindtap' || key === 'catchtap') converted.push(`@click${key === 'catchtap' ? '.stop' : ''}="${value}"`);
      else if (key === 'bindinput') converted.push(`@input="${value}({ currentTarget: $event.currentTarget, detail: { value: $event.target.value } })"`);
      else if (/^(bind|catch)touch(start|move|end|cancel)$/.test(key)) {
        const event = { start: 'pointerdown', move: 'pointermove', end: 'pointerup', cancel: 'pointercancel' }[key.match(/touch(.*)$/)[1]];
        converted.push(`@${event}${key.startsWith('catch') ? '.prevent' : ''}="pointerSurface($event, '${value}')"`);
      }
      else if (value && value.includes('{{')) converted.push(`:${key}="${escape(attributeValue(value))}"`);
      else converted.push(value === undefined ? key : `${key}="${escape(value)}"`);
    }
    return `<${tags[tag] || tag} ${converted.join(' ')}>`;
  }).replace(/<\/([\w-]+)>/g, (_, tag) => ['image', 'input'].includes(tag) ? '' : `</${tags[tag] || tag}>`);
}
export function wxssToCss(source) {
  const tags = { page: 'body', view: 'div', text: 'span', image: 'img' };
  return source.replace(/(^|[{}])([^{}]+)\{/g, (_, prefix, selector) => {
    for (const [native, web] of Object.entries(tags)) selector = selector.replace(new RegExp(`(?<![\\w-])${native}(?![\\w-])`, 'g'), web);
    return `${prefix}${selector}{`;
  }).replace(/(-?\d*\.?\d+)rpx/g, 'calc(var(--rpx) * $1)');
}
export function loadModule(source, modules = {}) {
  const module = { exports: {} };
  new Function('module', 'exports', 'require', source)(module, module.exports, id => {
    if (!(id in modules)) throw new Error(`Unmapped preview module: ${id}`);
    return modules[id];
  });
  return module.exports;
}
export function withAssetBase(source, base = '/') {
  const prefix = base.endsWith('/') ? base : `${base}/`;
  return source.replace(/\/assets\//g, `${prefix}assets/`);
}
