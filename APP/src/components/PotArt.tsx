// 花盆与植物的 2D 形象（源自设计稿 APP/design/pot-card.html，用 react-native-svg 重绘）
import React, { ReactNode } from 'react';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import type { PlantStyle } from '../utils/potStyle';

export type PotArtKind = PlantStyle | 'empty';

interface PotArtProps {
  kind: PotArtKind;
  width: number;
}

const VIEW_BOX = '0 0 196 268';
const [VB_W, VB_H] = VIEW_BOX.split(' ').slice(2).map(Number);
const RATIO = VB_H / VB_W;

interface FrameProps {
  width: number;
  children: ReactNode;
}

function Frame({ width, children }: FrameProps) {
  return (
    <Svg width={width} height={Math.round(width * RATIO)} viewBox={VIEW_BOX} fill="none">
      {children}
    </Svg>
  );
}

export function FigArt({ width }: { width: number }) {
  return (
    <Frame width={width}>
        <Ellipse cx="104" cy="262" rx="47" ry="5.5" fill="#6b4a33" opacity=".14" />
        <Path d="M64 196h80l-6.5 55a11 11 0 0 1-11 9H81.5a11 11 0 0 1-11-9z" fill="#C57A55" />
        <Path d="M68 196h25l-6 64h-5.5a11 11 0 0 1-11-9z" fill="#D28A66" opacity=".7" />
        <Rect x="60" y="178" width="88" height="20" rx="7" fill="#C57A55" />
        <Rect x="60" y="193" width="88" height="5" rx="2.5" fill="#A85F3F" opacity=".45" />
        <Ellipse cx="104" cy="179" rx="40" ry="7.6" fill="#B96B47" />
        <Ellipse cx="104" cy="180" rx="33" ry="5.8" fill="#4A3B30" />
        <Path d="M104 184c-4-20-3-38 1-56" stroke="#8D6A4C" strokeWidth="5" strokeLinecap="round" />
        <G transform="translate(100 168) rotate(-60) scale(0.7)">
          <Path d="M0 0C-22-26-28-58-13-78c8-11 18-11 26 0C28-58 22-26 0 0Z" fill="#3F6B45" stroke="#35603C" strokeOpacity=".3" strokeWidth="1.7" strokeLinejoin="round" />
          <Path d="M0-6C-2-30-2-56 0-74" stroke="#2F5A35" strokeOpacity=".24" strokeWidth="1.6" strokeLinecap="round" />
        </G>
        <G transform="translate(103 152) rotate(-30) scale(0.86)">
          <Path d="M0 0C-22-26-28-58-13-78c8-11 18-11 26 0C28-58 22-26 0 0Z" fill="#4F7D52" stroke="#35603C" strokeOpacity=".3" strokeWidth="1.7" strokeLinejoin="round" />
          <Path d="M0-6C-2-30-2-56 0-74" stroke="#2F5A35" strokeOpacity=".24" strokeWidth="1.6" strokeLinecap="round" />
        </G>
        <G transform="translate(106 136) rotate(2) scale(0.97)">
          <Path d="M0 0C-22-26-28-58-13-78c8-11 18-11 26 0C28-58 22-26 0 0Z" fill="#5D8B5B" stroke="#35603C" strokeOpacity=".3" strokeWidth="1.7" strokeLinejoin="round" />
          <Path d="M0-6C-2-30-2-56 0-74" stroke="#2F5A35" strokeOpacity=".24" strokeWidth="1.6" strokeLinecap="round" />
        </G>
        <G transform="translate(104 119) rotate(33) scale(0.85)">
          <Path d="M0 0C-22-26-28-58-13-78c8-11 18-11 26 0C28-58 22-26 0 0Z" fill="#467246" stroke="#35603C" strokeOpacity=".3" strokeWidth="1.7" strokeLinejoin="round" />
          <Path d="M0-6C-2-30-2-56 0-74" stroke="#2F5A35" strokeOpacity=".24" strokeWidth="1.6" strokeLinecap="round" />
        </G>
        <G transform="translate(102 104) rotate(-12) scale(0.78)">
          <Path d="M0 0C-22-26-28-58-13-78c8-11 18-11 26 0C28-58 22-26 0 0Z" fill="#58875A" stroke="#35603C" strokeOpacity=".3" strokeWidth="1.7" strokeLinejoin="round" />
          <Path d="M0-6C-2-30-2-56 0-74" stroke="#2F5A35" strokeOpacity=".24" strokeWidth="1.6" strokeLinecap="round" />
        </G>
        <G transform="translate(108 150) rotate(58) scale(0.68)">
          <Path d="M0 0C-22-26-28-58-13-78c8-11 18-11 26 0C28-58 22-26 0 0Z" fill="#3F6B45" stroke="#35603C" strokeOpacity=".3" strokeWidth="1.7" strokeLinejoin="round" />
          <Path d="M0-6C-2-30-2-56 0-74" stroke="#2F5A35" strokeOpacity=".24" strokeWidth="1.6" strokeLinecap="round" />
        </G>
    </Frame>
  );
}

export function PothosArt({ width }: { width: number }) {
  return (
    <Frame width={width}>
        <Ellipse cx="104" cy="262" rx="46" ry="5.5" fill="#6b4a33" opacity=".12" />
        <Path d="M74 178h60l-5 66a11 11 0 0 1-11 10H90a11 11 0 0 1-11-10z" fill="#FBFAF7" />
        <Path d="M78 178h20l-5 76h-3a11 11 0 0 1-11-10z" fill="#EFEDE7" />
        <Rect x="66" y="162" width="76" height="20" rx="8" fill="#FDFCFA" />
        <Rect x="66" y="177" width="76" height="5" rx="2.5" fill="#E7E3D9" opacity=".85" />
        <Ellipse cx="104" cy="163" rx="35" ry="7" fill="#F4F2EC" />
        <Ellipse cx="104" cy="164" rx="29" ry="5.4" fill="#4A3B30" />
        <Path d="M104 166c6-26 14-52 26-78" stroke="#4F7D52" strokeWidth="2.8" strokeLinecap="round" />
        <Path d="M105 152c-5-11-10-21-16-30" stroke="#4F7D52" strokeWidth="2.2" strokeLinecap="round" />
        <G transform="translate(90 118) rotate(-56) scale(0.76)">
          <Path d="M0 0C-25-7-33-33-21-47c8-9 19-6 21 3 2-9 13-12 21-3 12 14 4 40-21 47Z" fill="#5D8B5B" stroke="#456B4A" strokeOpacity=".26" strokeWidth="1.6" strokeLinejoin="round" />
          <Path d="M0-5c-2-14-2-28 0-38" stroke="#33582F" strokeOpacity=".2" strokeWidth="1.4" strokeLinecap="round" />
        </G>
        <G transform="translate(114 112) rotate(-26) scale(0.82)">
          <Path d="M0 0C-25-7-33-33-21-47c8-9 19-6 21 3 2-9 13-12 21-3 12 14 4 40-21 47Z" fill="#6A9A63" stroke="#456B4A" strokeOpacity=".26" strokeWidth="1.6" strokeLinejoin="round" />
          <Path d="M0-5c-2-14-2-28 0-38" stroke="#33582F" strokeOpacity=".2" strokeWidth="1.4" strokeLinecap="round" />
        </G>
        <G transform="translate(130 88) rotate(22) scale(0.88)">
          <Path d="M0 0C-25-7-33-33-21-47c8-9 19-6 21 3 2-9 13-12 21-3 12 14 4 40-21 47Z" fill="#5D8B5B" stroke="#456B4A" strokeOpacity=".26" strokeWidth="1.6" strokeLinejoin="round" />
          <Path d="M0-5c-2-14-2-28 0-38" stroke="#33582F" strokeOpacity=".2" strokeWidth="1.4" strokeLinecap="round" />
        </G>
        <Path d="M104 168c-2-16 0-30 4-44" stroke="#4F7D52" strokeWidth="2.6" strokeLinecap="round" />
        <Path d="M92 172c-9 12-13 26-13 42" stroke="#4F7D52" strokeWidth="2.4" strokeLinecap="round" />
        <Path d="M118 172c7 10 12 22 14 36" stroke="#4F7D52" strokeWidth="2.4" strokeLinecap="round" />
        <Path d="M77 198c-6 14-8 28-4 42" stroke="#4F7D52" strokeWidth="2" strokeLinecap="round" strokeOpacity=".7" />
        <Path d="M131 200c6 12 8 26 5 40" stroke="#4F7D52" strokeWidth="2" strokeLinecap="round" strokeOpacity=".7" />
        <G transform="translate(94 168) rotate(-16) scale(0.95)">
          <Path d="M0 0C-25-7-33-33-21-47c8-9 19-6 21 3 2-9 13-12 21-3 12 14 4 40-21 47Z" fill="#4F7D52" stroke="#456B4A" strokeOpacity=".26" strokeWidth="1.6" strokeLinejoin="round" />
          <Path d="M0-5c-2-14-2-28 0-38" stroke="#33582F" strokeOpacity=".2" strokeWidth="1.4" strokeLinecap="round" />
        </G>
        <G transform="translate(114 166) rotate(14) scale(1)">
          <Path d="M0 0C-25-7-33-33-21-47c8-9 19-6 21 3 2-9 13-12 21-3 12 14 4 40-21 47Z" fill="#6A9A63" stroke="#456B4A" strokeOpacity=".26" strokeWidth="1.6" strokeLinejoin="round" />
          <Path d="M0-5c-2-14-2-28 0-38" stroke="#33582F" strokeOpacity=".2" strokeWidth="1.4" strokeLinecap="round" />
        </G>
        <G transform="translate(104 152) rotate(0) scale(1.05)">
          <Path d="M0 0C-25-7-33-33-21-47c8-9 19-6 21 3 2-9 13-12 21-3 12 14 4 40-21 47Z" fill="#5D8B5B" stroke="#456B4A" strokeOpacity=".26" strokeWidth="1.6" strokeLinejoin="round" />
          <Path d="M0-5c-2-14-2-28 0-38" stroke="#33582F" strokeOpacity=".2" strokeWidth="1.4" strokeLinecap="round" />
        </G>
        <G transform="translate(88 182) rotate(-36) scale(0.84)">
          <Path d="M0 0C-25-7-33-33-21-47c8-9 19-6 21 3 2-9 13-12 21-3 12 14 4 40-21 47Z" fill="#6A9A63" stroke="#456B4A" strokeOpacity=".26" strokeWidth="1.6" strokeLinejoin="round" />
          <Path d="M0-5c-2-14-2-28 0-38" stroke="#33582F" strokeOpacity=".2" strokeWidth="1.4" strokeLinecap="round" />
        </G>
        <G transform="translate(121 184) rotate(30) scale(0.8)">
          <Path d="M0 0C-25-7-33-33-21-47c8-9 19-6 21 3 2-9 13-12 21-3 12 14 4 40-21 47Z" fill="#4F7D52" stroke="#456B4A" strokeOpacity=".26" strokeWidth="1.6" strokeLinejoin="round" />
          <Path d="M0-5c-2-14-2-28 0-38" stroke="#33582F" strokeOpacity=".2" strokeWidth="1.4" strokeLinecap="round" />
        </G>
        <G transform="translate(80 202) rotate(-22) scale(0.8)">
          <Path d="M0 0C-25-7-33-33-21-47c8-9 19-6 21 3 2-9 13-12 21-3 12 14 4 40-21 47Z" fill="#5D8B5B" stroke="#456B4A" strokeOpacity=".26" strokeWidth="1.6" strokeLinejoin="round" />
          <Path d="M0-5c-2-14-2-28 0-38" stroke="#33582F" strokeOpacity=".2" strokeWidth="1.4" strokeLinecap="round" />
        </G>
        <G transform="translate(74 220) rotate(-8) scale(0.84)">
          <Path d="M0 0C-25-7-33-33-21-47c8-9 19-6 21 3 2-9 13-12 21-3 12 14 4 40-21 47Z" fill="#4F7D52" stroke="#456B4A" strokeOpacity=".26" strokeWidth="1.6" strokeLinejoin="round" />
          <Path d="M0-5c-2-14-2-28 0-38" stroke="#33582F" strokeOpacity=".2" strokeWidth="1.4" strokeLinecap="round" />
        </G>
        <G transform="translate(71 238) rotate(4) scale(0.76)">
          <Path d="M0 0C-25-7-33-33-21-47c8-9 19-6 21 3 2-9 13-12 21-3 12 14 4 40-21 47Z" fill="#6A9A63" stroke="#456B4A" strokeOpacity=".26" strokeWidth="1.6" strokeLinejoin="round" />
          <Path d="M0-5c-2-14-2-28 0-38" stroke="#33582F" strokeOpacity=".2" strokeWidth="1.4" strokeLinecap="round" />
        </G>
        <G transform="translate(128 208) rotate(24) scale(0.8)">
          <Path d="M0 0C-25-7-33-33-21-47c8-9 19-6 21 3 2-9 13-12 21-3 12 14 4 40-21 47Z" fill="#4F7D52" stroke="#456B4A" strokeOpacity=".26" strokeWidth="1.6" strokeLinejoin="round" />
          <Path d="M0-5c-2-14-2-28 0-38" stroke="#33582F" strokeOpacity=".2" strokeWidth="1.4" strokeLinecap="round" />
        </G>
        <G transform="translate(134 226) rotate(10) scale(0.82)">
          <Path d="M0 0C-25-7-33-33-21-47c8-9 19-6 21 3 2-9 13-12 21-3 12 14 4 40-21 47Z" fill="#5D8B5B" stroke="#456B4A" strokeOpacity=".26" strokeWidth="1.6" strokeLinejoin="round" />
          <Path d="M0-5c-2-14-2-28 0-38" stroke="#33582F" strokeOpacity=".2" strokeWidth="1.4" strokeLinecap="round" />
        </G>
        <G transform="translate(137 242) rotate(-6) scale(0.72)">
          <Path d="M0 0C-25-7-33-33-21-47c8-9 19-6 21 3 2-9 13-12 21-3 12 14 4 40-21 47Z" fill="#4F7D52" stroke="#456B4A" strokeOpacity=".26" strokeWidth="1.6" strokeLinejoin="round" />
          <Path d="M0-5c-2-14-2-28 0-38" stroke="#33582F" strokeOpacity=".2" strokeWidth="1.4" strokeLinecap="round" />
        </G>
    </Frame>
  );
}

export function SnakeArt({ width }: { width: number }) {
  return (
    <Frame width={width}>
        <Ellipse cx="104" cy="262" rx="46" ry="5.5" fill="#5c5348" opacity=".13" />
        <Path d="M70 190h68l-6 58a11 11 0 0 1-11 9H87a11 11 0 0 1-11-9z" fill="#9AA894" />
        <Path d="M74 190h20l-5 67h-4a11 11 0 0 1-11-9z" fill="#A9B6A2" opacity=".8" />
        <Rect x="63" y="174" width="82" height="19" rx="6" fill="#A3B09B" />
        <Rect x="63" y="188" width="82" height="5" rx="2.5" fill="#7E8C77" opacity=".45" />
        <Ellipse cx="104" cy="175" rx="37" ry="7.4" fill="#96A48E" />
        <Ellipse cx="104" cy="176" rx="31" ry="5.6" fill="#4A3B30" />
        <G transform="translate(86 180) rotate(-20) scale(0.92)">
          <Path d="M0 0C-11-44-12-94-4-136c2-10 8-10 10 0 8 42 6 92-6 136Z" fill="#3E6B48" stroke="#DCE7CF" strokeOpacity=".4" strokeWidth="1.8" strokeLinejoin="round" />
          <Path d="M-5-42c4 3 9 3 13 0M-5-72c4 3 9 3 13 0M-4-102c4 3 8 3 12 0" stroke="#DCE7CF" strokeOpacity=".55" strokeWidth="3.6" strokeLinecap="round" />
        </G>
        <G transform="translate(98 181) rotate(2) scale(1.06)">
          <Path d="M0 0C-11-44-12-94-4-136c2-10 8-10 10 0 8 42 6 92-6 136Z" fill="#446F4B" stroke="#DCE7CF" strokeOpacity=".4" strokeWidth="1.8" strokeLinejoin="round" />
          <Path d="M-5-42c4 3 9 3 13 0M-5-72c4 3 9 3 13 0M-4-102c4 3 8 3 12 0" stroke="#DCE7CF" strokeOpacity=".55" strokeWidth="3.6" strokeLinecap="round" />
        </G>
        <G transform="translate(112 180) rotate(16) scale(0.98)">
          <Path d="M0 0C-11-44-12-94-4-136c2-10 8-10 10 0 8 42 6 92-6 136Z" fill="#4F7D52" stroke="#DCE7CF" strokeOpacity=".4" strokeWidth="1.8" strokeLinejoin="round" />
          <Path d="M-5-42c4 3 9 3 13 0M-5-72c4 3 9 3 13 0M-4-102c4 3 8 3 12 0" stroke="#DCE7CF" strokeOpacity=".55" strokeWidth="3.6" strokeLinecap="round" />
        </G>
        <G transform="translate(124 181) rotate(34) scale(0.74)">
          <Path d="M0 0C-11-44-12-94-4-136c2-10 8-10 10 0 8 42 6 92-6 136Z" fill="#5D8B5B" stroke="#DCE7CF" strokeOpacity=".4" strokeWidth="1.8" strokeLinejoin="round" />
          <Path d="M-5-42c4 3 9 3 13 0M-5-72c4 3 9 3 13 0M-4-102c4 3 8 3 12 0" stroke="#DCE7CF" strokeOpacity=".55" strokeWidth="3.6" strokeLinecap="round" />
        </G>
        <G transform="translate(76 182) rotate(-36) scale(0.72)">
          <Path d="M0 0C-11-44-12-94-4-136c2-10 8-10 10 0 8 42 6 92-6 136Z" fill="#5D8B5B" stroke="#DCE7CF" strokeOpacity=".4" strokeWidth="1.8" strokeLinejoin="round" />
          <Path d="M-5-42c4 3 9 3 13 0M-5-72c4 3 9 3 13 0M-4-102c4 3 8 3 12 0" stroke="#DCE7CF" strokeOpacity=".55" strokeWidth="3.6" strokeLinecap="round" />
        </G>
    </Frame>
  );
}

// 多肉：低矮莲座，圆厚叶从中心向外摊开，暖灰绿
const SUCCULENT_LEAF =
  'M0 0C-11-3-18-13-17-25c1-10 8-17 17-17s16 7 17 17c1 12-6 22-17 25Z';
const SUCCULENT_ANGLES = [-74, -45, -16, 16, 45, 74];
const SUCCULENT_FILLS = ['#B7C4A8', '#A8B79A', '#9DAD90', '#B7C4A8', '#A8B79A', '#9DAD90'];

export function SucculentArt({ width }: { width: number }) {
  return (
    <Frame width={width}>
        <Ellipse cx="104" cy="262" rx="47" ry="5.5" fill="#5f5245" opacity=".13" />
        <Path d="M62 202h84l-7 49a11 11 0 0 1-11 9H80a11 11 0 0 1-11-9z" fill="#C2A98C" />
        <Path d="M66 202h24l-6 58h-4a11 11 0 0 1-11-9z" fill="#D0B79A" opacity=".75" />
        <Rect x="58" y="186" width="92" height="19" rx="7" fill="#CBB295" />
        <Rect x="58" y="200" width="92" height="5" rx="2.5" fill="#A98F72" opacity=".45" />
        <Ellipse cx="104" cy="187" rx="40" ry="7.6" fill="#B49A7C" />
        <Ellipse cx="104" cy="188" rx="33" ry="5.8" fill="#4A3B30" />
        <Ellipse cx="104" cy="190" rx="30" ry="6" fill="#5C4A3D" opacity=".14" />
        <G transform="translate(104 181)">
          {SUCCULENT_ANGLES.map((deg, i) => (
            <G key={deg} transform={`rotate(${deg})`}>
              <Path d={SUCCULENT_LEAF} fill={SUCCULENT_FILLS[i]} stroke="#7E9370" strokeOpacity=".28" strokeWidth="1.6" strokeLinejoin="round" />
              <Path d="M0-6C-1-16-1-26 0-36" stroke="#77906C" strokeOpacity=".22" strokeWidth="1.4" strokeLinecap="round" />
            </G>
          ))}
        </G>
        <G transform="translate(104 184)">
          {[-32, 0, 32].map((deg) => (
            <G key={deg} transform={`rotate(${deg}) scale(.56)`}>
              <Path d={SUCCULENT_LEAF} fill="#C3CFB4" stroke="#8AA07C" strokeOpacity=".25" strokeWidth="1.6" strokeLinejoin="round" />
            </G>
          ))}
        </G>
        <Circle cx="104" cy="183" r="6.5" fill="#B0BFA0" />
    </Frame>
  );
}

// 开花：细茎与五瓣花，珊瑚粉/杏色，花盆沿用暖陶色
const FLOWER_LEAF =
  'M0 0C-25-7-33-33-21-47c8-9 19-6 21 3 2-9 13-12 21-3 12 14 4 40-21 47Z';

function FlowerHead({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <G transform={`translate(${x} ${y}) scale(${scale})`}>
      {[0, 72, 144, 216, 288].map((deg) => (
        <Ellipse
          key={deg}
          cx="0"
          cy="-13"
          rx="8"
          ry="13"
          fill="#F0A38C"
          stroke="#DE8B73"
          strokeOpacity=".35"
          strokeWidth="1.3"
          transform={`rotate(${deg})`}
        />
      ))}
      <Circle cx="0" cy="0" r="6.5" fill="#F6CE86" />
      <Circle cx="0" cy="0" r="3" fill="#E9B766" />
    </G>
  );
}

export function FlowerArt({ width }: { width: number }) {
  return (
    <Frame width={width}>
        <Ellipse cx="104" cy="262" rx="47" ry="5.5" fill="#6b4a33" opacity=".13" />
        <Path d="M64 196h80l-6.5 55a11 11 0 0 1-11 9H81.5a11 11 0 0 1-11-9z" fill="#CE8A62" />
        <Path d="M68 196h25l-6 64h-5.5a11 11 0 0 1-11-9z" fill="#DA9A74" opacity=".7" />
        <Rect x="60" y="178" width="88" height="20" rx="7" fill="#CE8A62" />
        <Rect x="60" y="193" width="88" height="5" rx="2.5" fill="#A8674A" opacity=".45" />
        <Ellipse cx="104" cy="179" rx="40" ry="7.6" fill="#C17850" />
        <Ellipse cx="104" cy="180" rx="33" ry="5.8" fill="#4A3B30" />
        <Path d="M104 182c-2-34 0-62 5-92" stroke="#4F7D52" strokeWidth="2.8" strokeLinecap="round" />
        <Path d="M105 146c-8-10-14-18-21-26" stroke="#4F7D52" strokeWidth="2.2" strokeLinecap="round" />
        <Path d="M107 122c8-8 15-13 22-18" stroke="#4F7D52" strokeWidth="2.2" strokeLinecap="round" />
        <G transform="translate(94 152) rotate(-54) scale(0.46)">
          <Path d={FLOWER_LEAF} fill="#4F7D52" stroke="#3B5E40" strokeOpacity=".26" strokeWidth="1.6" strokeLinejoin="round" />
          <Path d="M0-5c-2-14-2-28 0-38" stroke="#33582F" strokeOpacity=".2" strokeWidth="1.4" strokeLinecap="round" />
        </G>
        <G transform="translate(110 126) rotate(58) scale(0.42)">
          <Path d={FLOWER_LEAF} fill="#5D8B5B" stroke="#456B4A" strokeOpacity=".26" strokeWidth="1.6" strokeLinejoin="round" />
          <Path d="M0-5c-2-14-2-28 0-38" stroke="#33582F" strokeOpacity=".2" strokeWidth="1.4" strokeLinecap="round" />
        </G>
        <G transform="translate(136 112) rotate(40) scale(0.48)">
          <Path d={FLOWER_LEAF} fill="#6A9A63" stroke="#456B4A" strokeOpacity=".26" strokeWidth="1.6" strokeLinejoin="round" />
          <Path d="M0-5c-2-14-2-28 0-38" stroke="#33582F" strokeOpacity=".2" strokeWidth="1.4" strokeLinecap="round" />
        </G>
        <FlowerHead x={109} y={86} scale={1} />
        <FlowerHead x={84} y={118} scale={0.72} />
    </Frame>
  );
}

// 蕨类：5-7 条从盆沿向外弯的细羽叶，深绿
const FERN_LEAFLETS = [
  { x: -1, y: -8, s: 1 },
  { x: -4, y: -21, s: 0.95 },
  { x: -8, y: -34, s: 0.88 },
  { x: -11, y: -47, s: 0.78 },
  { x: -14, y: -59, s: 0.66 },
  { x: -17, y: -70, s: 0.52 },
];

interface FernFrondProps {
  x: number;
  y: number;
  rotate: number;
  scale: number;
  flip?: boolean;
}

function FernFrond({ x, y, rotate, scale, flip }: FernFrondProps) {
  return (
    <G transform={`translate(${x} ${y}) rotate(${rotate}) scale(${flip ? -scale : scale} ${scale})`}>
      <Path d="M0 0C-4-26-10-52-18-78" stroke="#2F5A35" strokeWidth="2" strokeLinecap="round" />
      {FERN_LEAFLETS.map((p, i) => (
        <G key={i}>
          <Ellipse
            cx={p.x - 6.5}
            cy={p.y}
            rx={8 * p.s}
            ry={3 * p.s}
            fill={i % 2 === 0 ? '#4A7950' : '#3E6B48'}
            transform={`rotate(-30 ${p.x - 6.5} ${p.y})`}
          />
          <Ellipse
            cx={p.x + 5.5}
            cy={p.y - 2}
            rx={7.5 * p.s}
            ry={2.8 * p.s}
            fill={i % 2 === 0 ? '#35603C' : '#446F4B'}
            transform={`rotate(28 ${p.x + 5.5} ${p.y - 2})`}
          />
        </G>
      ))}
    </G>
  );
}

const FERN_FRONDS = [
  { x: 86, y: 182, rotate: -40, scale: 0.88, flip: false },
  { x: 94, y: 183, rotate: -22, scale: 0.96, flip: false },
  { x: 102, y: 183, rotate: -5, scale: 1.02, flip: false },
  { x: 108, y: 183, rotate: 5, scale: 1.02, flip: true },
  { x: 116, y: 182, rotate: 22, scale: 0.96, flip: true },
  { x: 124, y: 181, rotate: 40, scale: 0.88, flip: true },
];

export function FernArt({ width }: { width: number }) {
  return (
    <Frame width={width}>
        <Ellipse cx="104" cy="262" rx="46" ry="5.5" fill="#5c5348" opacity=".13" />
        <Path d="M70 190h68l-6 58a11 11 0 0 1-11 9H87a11 11 0 0 1-11-9z" fill="#8FA08A" />
        <Path d="M74 190h20l-5 67h-4a11 11 0 0 1-11-9z" fill="#9DAE96" opacity=".8" />
        <Rect x="63" y="174" width="82" height="19" rx="6" fill="#98A993" />
        <Rect x="63" y="188" width="82" height="5" rx="2.5" fill="#728468" opacity=".45" />
        <Ellipse cx="104" cy="175" rx="37" ry="7.4" fill="#8C9D87" />
        <Ellipse cx="104" cy="176" rx="31" ry="5.6" fill="#4A3B30" />
        {FERN_FRONDS.map((frond, i) => (
          <FernFrond key={i} {...frond} />
        ))}
    </Frame>
  );
}

// 空盆：还没有设备时的形象，盆和土都在，只是没有植物
export function EmptyArt({ width }: { width: number }) {
  return (
    <Frame width={width}>
        <Ellipse cx="104" cy="262" rx="47" ry="5.5" fill="#6b4a33" opacity=".12" />
        <Circle cx="104" cy="138" r="27" stroke="#A98566" strokeOpacity=".42" strokeWidth="2" strokeDasharray="4 9" />
        <Path d="M64 196h80l-6.5 55a11 11 0 0 1-11 9H81.5a11 11 0 0 1-11-9z" fill="#C57A55" />
        <Path d="M68 196h25l-6 64h-5.5a11 11 0 0 1-11-9z" fill="#D28A66" opacity=".7" />
        <Rect x="60" y="178" width="88" height="20" rx="7" fill="#C57A55" />
        <Rect x="60" y="193" width="88" height="5" rx="2.5" fill="#A85F3F" opacity=".45" />
        <Ellipse cx="104" cy="179" rx="40" ry="7.6" fill="#B96B47" />
        <Ellipse cx="104" cy="180" rx="33" ry="5.8" fill="#4A3B30" />
        <Ellipse cx="93" cy="181.5" rx="3" ry="1.6" fill="#6B5A4C" opacity=".75" />
        <Ellipse cx="114" cy="178.5" rx="2.2" ry="1.2" fill="#6B5A4C" opacity=".6" />
    </Frame>
  );
}

export function PotArt({ kind, width }: PotArtProps) {
  switch (kind) {
    case 'fig':
      return <FigArt width={width} />;
    case 'pothos':
      return <PothosArt width={width} />;
    case 'snake':
      return <SnakeArt width={width} />;
    case 'succulent':
      return <SucculentArt width={width} />;
    case 'flower':
      return <FlowerArt width={width} />;
    case 'fern':
      return <FernArt width={width} />;
    case 'empty':
      return <EmptyArt width={width} />;
    default: {
      // 类型上穷尽；运行时遇到未知 kind 也绝不静默画成 fig
      const exhaustive: never = kind;
      void exhaustive;
      return <EmptyArt width={width} />;
    }
  }
}
