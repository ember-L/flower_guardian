// 花盆与植物的 2D 形象（源自设计稿 APP/design/pot-card.html，用 react-native-svg 重绘）
import React, { ReactNode } from 'react';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

export type PotArtKind = 'fig' | 'pothos' | 'snake' | 'empty';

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
  if (kind === 'pothos') return <PothosArt width={width} />;
  if (kind === 'snake') return <SnakeArt width={width} />;
  if (kind === 'empty') return <EmptyArt width={width} />;
  return <FigArt width={width} />;
}
