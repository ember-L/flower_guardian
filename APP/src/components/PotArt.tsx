import React, { useId, type ReactNode } from 'react';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';
import type { PlantStyle } from '../utils/potStyle';
import { palette } from '../theme/palette';
import { glazeByKind } from '../theme/domain';

export type PotArtKind = PlantStyle | 'empty';

type ArtProps = { width: number };

const GLAZE = glazeByKind;

function Planter({ kind, width, children, trailing, cropTop = 0 }: ArtProps & {
  kind: PotArtKind;
  children?: ReactNode;
  trailing?: ReactNode;
  /** 裁掉 viewBox 顶部的透明留白（空盆插画上方空了一大片） */
  cropTop?: number;
}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [light, middle, dark] = GLAZE[kind];
  const glaze = `url(#pot-glaze-${id})`;

  return (
    <Svg
      width={width}
      height={Math.round((width * (268 - cropTop)) / 196)}
      viewBox={`0 ${cropTop} 196 ${268 - cropTop}`}
      fill="none"
    >
      <Defs>
        <LinearGradient id={`pot-glaze-${id}`} x1="0%" y1="30%" x2="100%" y2="60%">
          <Stop offset="0" stopColor={middle} />
          <Stop offset="0.23" stopColor={light} />
          <Stop offset="0.54" stopColor={middle} />
          <Stop offset="0.9" stopColor={dark} />
          <Stop offset="1" stopColor={middle} />
        </LinearGradient>
        <RadialGradient id={`pot-shadow-${id}`}>
          <Stop offset="0" stopColor={palette.artShadow} stopOpacity=".36" />
          <Stop offset="0.57" stopColor={palette.artShadow} stopOpacity=".17" />
          <Stop offset="1" stopColor={palette.artShadow} stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Ellipse cx="105" cy="257" rx="58" ry="10" fill={`url(#pot-shadow-${id})`} />
      <Path d="M77 244h54l-2 10q-25 7-50 0Z" fill={dark} />
      <Path d="M56 183h96c-1 27-6 48-13 61-6 13-64 13-70 0-7-13-12-34-13-61Z" fill={glaze} stroke={dark} strokeOpacity=".36" />
      <Path d="M63 207c16 9 66 9 82 0m-80 8c17 9 61 9 78 0m-76 8c16 8 58 8 74 0m-71 8c16 7 52 7 68 0m-64 8c15 6 45 6 60 0" stroke={dark} strokeOpacity=".36" strokeWidth="1.1" strokeLinecap="round" />
      <Path d="M63 206c16 9 66 9 82 0m-80 8c17 9 61 9 78 0m-76 8c16 8 58 8 74 0m-71 8c16 7 52 7 68 0m-64 8c15 6 45 6 60 0" stroke={palette.artSheen} strokeOpacity=".39" strokeLinecap="round" />
      <Path d="M76 203c-1 11 1 24 5 33" stroke={palette.artSheenSoft} strokeOpacity=".33" strokeWidth="2.8" strokeLinecap="round" />
      <Ellipse cx="104" cy="181" rx="50" ry="13" fill={light} stroke={dark} strokeOpacity=".52" />
      <Ellipse cx="104" cy="182" rx="43" ry="9.5" fill={palette.artSoil} />
      <Path d="M65 185c9-9 69-10 78-1-8 7-68 10-78 1Z" fill={palette.artSoilRim} />
      <Path d="m75 183 2-.6m9 3 1.5-.5m30 .5 2-1m9-2 1.5.4m6 2 1-.5" stroke={palette.artSoilGrain} strokeOpacity=".7" strokeWidth="1.6" strokeLinecap="round" />
      {children}
      <Path d="M54 181c0 6 22 11 50 11s50-5 50-11l-1.5 12c-1 7-23 11-48.5 11S56.5 200 55.5 193Z" fill={glaze} stroke={dark} strokeOpacity=".45" />
      <Path d="M56 183c6 6 27 9 48 9s42-3 48-9" stroke={light} strokeWidth="1.7" strokeLinecap="round" />
      {trailing}
    </Svg>
  );
}

function FigLeaf({ transform, fill }: { transform: string; fill: string }) {
  return (
    <G transform={transform}>
      <Path d="M0 0C-13-4-24-16-20-29c3-9-4-10-8-19-8-18 3-35 24-41 20 3 34 17 31 32-2 12-13 15-12 24C20-16 11-6 0 0Z" fill={fill} />
      <Path d="M0 0c-11-8-23-16-18-29 3-9-6-14-9-23-5-17 5-31 23-37C-12-66 5-45 0 0Z" fill={palette.figLeafShade} opacity=".19" />
      <Path d="M0 0C3-25-7-55-4-84m4 67-13-10M1-30l11-12M-1-45l-19-13m17 4 18-15" stroke={palette.figLeafVein} strokeOpacity=".54" strokeWidth="1.6" strokeLinecap="round" />
    </G>
  );
}

export function FigArt({ width }: ArtProps) {
  return (
    <Planter kind="fig" width={width}>
      <Path d="M105 188c0-37-5-70-1-119m-1 83-26-30m26 17 22-29m-22 1-13-27" stroke={palette.figStem} strokeWidth="4" strokeLinecap="round" />
      <Path d="M105 185c-.8-46-5-65-1-107" stroke={palette.figStemLight} strokeWidth="1.3" strokeLinecap="round" />
      <FigLeaf transform="translate(101 99) rotate(-41) scale(.78)" fill={palette.figLeaf1} />
      <FigLeaf transform="translate(103 81) rotate(10) scale(.66)" fill={palette.figLeaf2} />
      <FigLeaf transform="translate(111 122) rotate(52) scale(.77)" fill={palette.figLeaf3} />
      <FigLeaf transform="translate(91 133) rotate(-62) scale(.74)" fill={palette.figLeaf4} />
      <FigLeaf transform="translate(102 117) rotate(-7) scale(.65)" fill={palette.figLeaf5} />
      <FigLeaf transform="translate(105 155) rotate(66) scale(.63)" fill={palette.figLeaf6} />
    </Planter>
  );
}

function PothosLeaf({ transform, fill }: { transform: string; fill: string }) {
  return (
    <G transform={transform}>
      <Path d="M0 3C-8-8-23-2-24 11-26 29-9 36 8 47c1-13 16-24 14-38C20-3 6-7 0 3Z" fill={fill} />
      <Path d="M0 3c-8-11-23-5-23 8 0 8 6 14 12 19-4-10 6-10 3-17C-9 9-5 6 0 3Zm6 29c4-9 14-12 14-21 4 12-7 22-12 36Z" fill={palette.pothosLeafGlow} opacity=".55" />
      <Path d="M0 1c-1 16 3 29 8 43" stroke={palette.pothosLeafVein} strokeOpacity=".74" strokeWidth="1.6" strokeLinecap="round" />
    </G>
  );
}

export function PothosArt({ width }: ArtProps) {
  return (
    <Planter kind="pothos" width={width} trailing={
      <G>
        <Path d="M94 172c-28-5-45 12-39 31 7 22 0 31-7 42m64-75c28 0 46 18 47 39" stroke={palette.pothosVine} strokeWidth="2.4" strokeLinecap="round" />
        <PothosLeaf transform="translate(58 181) rotate(40) scale(.56)" fill={palette.pothosLeaf1} />
        <PothosLeaf transform="translate(56 206) rotate(-24) scale(.49)" fill={palette.pothosLeaf2} />
        <PothosLeaf transform="translate(51 233) rotate(34) scale(.38)" fill={palette.pothosLeaf3} />
        <PothosLeaf transform="translate(149 185) rotate(-37) scale(.6)" fill={palette.pothosLeaf4} />
        <PothosLeaf transform="translate(159 209) rotate(16) scale(.4)" fill={palette.pothosLeaf5} />
      </G>
    }>
      <Path d="M105 188c-19-37-31-67-51-61m49 51c-9-33-7-53 6-70s29-17 36-11m-42 72c5-17 22-28 38-30" stroke={palette.pothosStem} strokeWidth="2.8" strokeLinecap="round" />
      <PothosLeaf transform="translate(144 98) rotate(-43) scale(.58)" fill={palette.pothosLeaf6} />
      <PothosLeaf transform="translate(111 107) rotate(107) scale(.73)" fill={palette.pothosLeaf7} />
      <PothosLeaf transform="translate(56 127) rotate(33) scale(.76)" fill={palette.pothosLeaf8} />
      <PothosLeaf transform="translate(137 138) rotate(-45) scale(.72)" fill={palette.pothosLeaf9} />
      <PothosLeaf transform="translate(89 145) rotate(48) scale(.58)" fill={palette.pothosLeaf10} />
      <PothosLeaf transform="translate(111 160) rotate(-21) scale(.65)" fill={palette.pothosLeaf11} />
    </Planter>
  );
}

function Blade({ transform, fill }: { transform: string; fill: string }) {
  return (
    <G transform={transform}>
      <Path d="M0 0C-14-25-20-86 1-141 4-117 19-66 7-16L4 0Z" fill={fill} stroke={palette.snakeBladeEdge} strokeWidth="2.7" strokeLinejoin="round" />
      <Path d="M1-139C-20-86-14-25 0 0c-6-46-4-93 1-139Z" fill={palette.snakeBladeShade} opacity=".35" />
      <Path d="M-8-96q6 5 15 4m-17 10q8 6 20 4m-21 11q11 6 22 3M-11-53q10 7 23 4M-9-39q9 6 20 3m-17 9q6 5 15 3" stroke={palette.snakeBladeVein} strokeOpacity=".46" strokeWidth="2.3" strokeLinecap="round" />
    </G>
  );
}

export function SnakeArt({ width }: ArtProps) {
  return (
    <Planter kind="snake" width={width}>
      <Blade transform="translate(95 187) rotate(-24) scale(.71 .89)" fill={palette.snakeBlade1} />
      <Blade transform="translate(119 186) rotate(22) scale(.88 .93)" fill={palette.snakeBlade2} />
      <Blade transform="translate(104 185) rotate(-3) scale(.94 1.04)" fill={palette.snakeBlade3} />
      <Blade transform="translate(89 186) rotate(-36) scale(.68 .65)" fill={palette.snakeBlade4} />
      <Blade transform="translate(122 187) rotate(35) scale(.7 .62)" fill={palette.snakeBlade5} />
      <Blade transform="translate(105 189) rotate(10) scale(.8 .73)" fill={palette.snakeBlade6} />
    </Planter>
  );
}

function SucculentLeaf({ transform, fill }: { transform: string; fill: string }) {
  return (
    <G transform={transform}>
      <Path d="M0 0c-16-8-25-28-22-43 3-15 11-25 22-25 12 0 20 9 23 23C27-27 16-9 0 0Z" fill={fill} stroke={palette.succulentLeafEdge} strokeOpacity=".48" strokeWidth="1.4" />
      <Path d="M0 0c-16-8-25-28-22-43 3-15 11-25 22-25C-9-47-6-19 0 0Z" fill={palette.succulentLeafShine} opacity=".28" />
      <Path d="M-18-55c4-8 10-13 18-13 9 0 15 5 19 13-12-6-26-5-37 0Z" fill={palette.succulentLeafTip} opacity=".84" />
      <Path d="M-13-46c-3 8-1 16 2 21" stroke={palette.succulentLeafVein} strokeOpacity=".62" strokeWidth="2.2" strokeLinecap="round" />
    </G>
  );
}

export function SucculentArt({ width }: ArtProps) {
  return (
    <Planter kind="succulent" width={width}>
      <SucculentLeaf transform="translate(105 176) rotate(-52) scale(.86 .98)" fill={palette.succulentLeaf1} />
      <SucculentLeaf transform="translate(103 172) rotate(39) scale(.86 1.02)" fill={palette.succulentLeaf2} />
      <SucculentLeaf transform="translate(102 174) rotate(-13) scale(.75 1.12)" fill={palette.succulentLeaf3} />
      <SucculentLeaf transform="translate(101 180) rotate(-75) scale(.7 .89)" fill={palette.succulentLeaf4} />
      <SucculentLeaf transform="translate(107 180) rotate(78) scale(.68 .88)" fill={palette.succulentLeaf5} />
      <SucculentLeaf transform="translate(105 180) rotate(12) scale(.66 .87)" fill={palette.succulentLeaf6} />
      <SucculentLeaf transform="translate(106 184) rotate(-38) scale(.62 .72)" fill={palette.succulentLeaf7} />
      <SucculentLeaf transform="translate(103 184) rotate(42) scale(.62 .68)" fill={palette.succulentLeaf8} />
      <SucculentLeaf transform="translate(104 188) rotate(-6) scale(.49 .49)" fill={palette.succulentLeaf9} />
    </Planter>
  );
}

function Rose({ transform }: { transform: string }) {
  return (
    <G transform={transform}>
      <Path d="M-24 4c-5-8-1-18 7-22 4-7 14-9 20-5 10-4 21 2 22 11 7 5 8 14 3 20-2 11-13 18-24 15-10 6-24-1-24-10-3-2-4-5-4-9Z" fill={palette.rosePetal1} />
      <Path d="M-24-1c0-8 5-16 13-17 6-6 15-6 21-2 10-2 16 5 16 12-8-4-15-2-22 3-9-7-19-6-28 4Z" fill={palette.rosePetal2} />
      <Path d="M-24 0c8-6 17-7 24 0 11-6 22-7 29-2 1 9-5 16-15 18C5 24-7 21-13 15c-8-2-12-8-11-15Z" fill={palette.rosePetal3} />
      <Path d="M-19 5c4 6 12 8 18 6s12-3 24-5c-4 9-11 12-20 11-9 5-21-1-22-12Z" fill={palette.rosePetal4} />
      <Path d="M-16-4c3-9 10-13 19-11 8-1 15 3 15 9-7 10-22 12-31 6Z" fill={palette.rosePetal5} />
      <Path d="M-13-7c8-9 23-8 29 0-4 5-11 8-18 6-4-1-7-3-11-6Z" fill={palette.rosePetal6} />
      <Path d="M-5-7c3-3 10-3 14 0-4 4-10 5-14 0Z" fill={palette.rosePetal7} />
    </G>
  );
}

function RoseLeaf({ transform }: { transform: string }) {
  return (
    <G transform={transform}>
      <Path d="M0 0c-18-5-25-27-12-37l3 1 3-7 5 1 5-8c-1 9 7 11 10 19 5 13-4 27-14 31Z" fill={palette.roseLeaf} />
      <Path d="M0-2c-2-12-3-25 2-43m-3 29-8-8m8 3 9-11" stroke={palette.roseLeafVein} strokeOpacity=".67" strokeWidth="1.5" strokeLinecap="round" />
    </G>
  );
}

export function FlowerArt({ width }: ArtProps) {
  return (
    <Planter kind="flower" width={width}>
      <Path d="M104 189c-1-48 5-77 5-109m-5 77c-8-23-21-32-32-48m35 35c9-19 22-30 36-39" stroke={palette.flowerStem} strokeWidth="3" strokeLinecap="round" />
      <RoseLeaf transform="translate(104 173) rotate(-64) scale(.95)" />
      <RoseLeaf transform="translate(107 160) rotate(58) scale(1.04)" />
      <RoseLeaf transform="translate(113 135) rotate(40) scale(.67)" />
      <RoseLeaf transform="translate(97 144) rotate(-40) scale(.78)" />
      <Path d="M138 105c-8-18 6-26 15-19 7 9-1 17-11 21Z" fill={palette.flowerBud} />
      <Path d="M139 105c3-3 1-11-2-14 4 3 7 7 8 10l9-3c-3 6-9 10-15 7Z" fill={palette.flowerBudLeaf} />
      <Rose transform="translate(70 109) rotate(-21) scale(.64)" />
      <Rose transform="translate(108 73) rotate(9) scale(1.06)" />
    </Planter>
  );
}

const PINNAE = [
  [-5, -36, .8], [-9, -49, 1], [-14, -62, 1], [-20, -75, .88],
  [-28, -87, .75], [-36, -97, .61], [-44, -105, .46],
];

function Frond({ transform, fill }: { transform: string; fill: string }) {
  return (
    <G transform={transform}>
      <Path d="M0 0c-5-26-4-52-22-78-10-16-23-28-34-33" stroke={palette.fernStem} strokeWidth="2" strokeLinecap="round" />
      {PINNAE.map(([x, y, size]) => (
        <G key={y} transform={`translate(${x} ${y}) scale(${size})`}>
          <Path d="M1 1C-9-1-20-2-22-10c-2-7 5-10 10-7C-7-14-1-5 1 1Zm-2-2C1-12 9-22 15-18c8 6-2 16-16 17Z" fill={fill} />
          <Path d="M-1-2c-6-3-10-7-15-9m17 9c6-4 9-8 11-11" stroke={palette.fernVein} strokeOpacity=".49" strokeWidth="1.3" strokeLinecap="round" />
        </G>
      ))}
      <Path d="M-49-106c-2-10-8-12-13-10 0 6 6 10 13 10Z" fill={fill} />
    </G>
  );
}

export function FernArt({ width }: ArtProps) {
  return (
    <Planter kind="fern" width={width}>
      <Frond transform="translate(101 189) rotate(24) scale(1.03)" fill={palette.fernFrond1} />
      <Frond transform="translate(106 189) rotate(-15) scale(-.94 .94)" fill={palette.fernFrond2} />
      <Frond transform="translate(102 189) rotate(-13) scale(.91)" fill={palette.fernFrond3} />
      <Frond transform="translate(107 189) rotate(17) scale(-.86 .86)" fill={palette.fernFrond4} />
      <Frond transform="translate(106 190) rotate(26) scale(-.65 .65)" fill={palette.fernFrond5} />
      <Frond transform="translate(103 190) rotate(-28) scale(.61)" fill={palette.fernFrond6} />
    </Planter>
  );
}

export function EmptyArt({ width }: ArtProps) {
  return (
    <Planter kind="empty" width={width} cropTop={100}>
      <Circle cx="104" cy="129" r="22" stroke={palette.emptyRing} strokeOpacity=".71" strokeWidth="1.8" strokeDasharray="2 5" strokeLinecap="round" />
      <Path d="M94 129h20m-10-10v20" stroke={palette.emptyPlus} strokeWidth="2" strokeLinecap="round" />
    </Planter>
  );
}

export function PotArt({ kind, width }: ArtProps & { kind: PotArtKind }) {
  switch (kind) {
    case 'fig': return <FigArt width={width} />;
    case 'pothos': return <PothosArt width={width} />;
    case 'snake': return <SnakeArt width={width} />;
    case 'succulent': return <SucculentArt width={width} />;
    case 'flower': return <FlowerArt width={width} />;
    case 'fern': return <FernArt width={width} />;
    case 'empty': return <EmptyArt width={width} />;
    default: {
      const exhaustive: never = kind;
      void exhaustive;
      return <EmptyArt width={width} />;
    }
  }
}