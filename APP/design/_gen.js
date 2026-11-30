const fs = require('fs');
const html = fs.readFileSync('APP/design/pot-card.html', 'utf8');
const specs = [['fig', 'tpl-fig', 'FigArt'], ['pothos', 'tpl-pothos', 'PothosArt'], ['snake', 'tpl-snake', 'SnakeArt']];
const attrMap = { 'stroke-width': 'strokeWidth', 'stroke-opacity': 'strokeOpacity', 'stroke-linecap': 'strokeLinecap', 'stroke-linejoin': 'strokeLinejoin', 'fill-opacity': 'fillOpacity', 'fill-rule': 'fillRule', 'stroke-dasharray': 'strokeDasharray' };
const tagMap = { path: 'Path', g: 'G', ellipse: 'Ellipse', rect: 'Rect', circle: 'Circle' };
function convTag(tok) {
  let t = tok.replace(/\s+/g, ' ').replace(/\s*\/>$/, ' />');
  t = t.replace(/^<(\/?)([a-z]+)/, (m, slash, tag) => '<' + slash + (tagMap[tag] || tag));
  t = t.replace(/([a-z]+(?:-[a-z]+)*)="([^"]*)"/g, (m, k, v) => ' ' + (attrMap[k] || k) + '="' + v + '"');
  return t.replace(/\s+/g, ' ').replace(/ \/>$/, ' />');
}
const parts = [];
let viewBox = null;
for (const [kind, tpl, fn] of specs) {
  const start = html.indexOf('id="' + tpl + '"');
  const open = html.indexOf('<svg', start);
  const oend = html.indexOf('>', open);
  const head = html.slice(open, oend + 1);
  const close = html.indexOf('</svg>', oend);
  const inner = html.slice(oend + 1, close);
  const vb = head.match(/viewBox="([^"]+)"/)[1];
  if (!viewBox) viewBox = vb;
  else if (viewBox !== vb) throw new Error('viewBox mismatch ' + kind);
  const tokens = inner.match(/<\/?[a-zA-Z]+[^>]*>/g);
  const lines = [];
  let depth = 0;
  for (const tok of tokens) {
    const isClose = /^<\//.test(tok);
    const isSelf = /\/>$/.test(tok);
    if (isClose) depth = Math.max(0, depth - 1);
    lines.push('        ' + '  '.repeat(depth) + convTag(tok));
    if (!isClose && !isSelf) depth += 1;
  }
  parts.push({ kind, fn, lines, tokens: tokens.length });
}
const head = [
  '// 花盆与植物的 2D 形象（源自设计稿 APP/design/pot-card.html，用 react-native-svg 重绘）',
  "import React, { ReactNode } from 'react';",
  "import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';",
  '',
  "export type PotArtKind = 'fig' | 'pothos' | 'snake';",
  '',
  'interface PotArtProps {',
  '  kind: PotArtKind;',
  '  width: number;',
  '}',
  '',
  "const VIEW_BOX = '" + viewBox + "';",
  "const [VB_W, VB_H] = VIEW_BOX.split(' ').slice(2).map(Number);",
  'const RATIO = VB_H / VB_W;',
  '',
  'interface FrameProps {',
  '  width: number;',
  '  children: ReactNode;',
  '}',
  '',
  'function Frame({ width, children }: FrameProps) {',
  '  return (',
  '    <Svg width={width} height={Math.round(width * RATIO)} viewBox={VIEW_BOX} fill="none">',
  '      {children}',
  '    </Svg>',
  '  );',
  '}',
  '',
].join('\n');
const comps = parts.map((p) => [
  'export function ' + p.fn + '({ width }: { width: number }) {',
  '  return (',
  '    <Frame width={width}>',
  p.lines.join('\n'),
  '    </Frame>',
  '  );',
  '}',
].join('\n')).join('\n\n');
const tail = [
  '',
  'export function PotArt({ kind, width }: PotArtProps) {',
  "  if (kind === 'pothos') return <PothosArt width={width} />;",
  "  if (kind === 'snake') return <SnakeArt width={width} />;",
  '  return <FigArt width={width} />;',
  '}',
  '',
].join('\n');
const out = head + '\n' + comps + '\n' + tail;
fs.writeFileSync('APP/src/components/PotArt.tsx', out);
console.log('bytes', out.length, parts.map((p) => p.kind + ':' + p.tokens).join(','));
