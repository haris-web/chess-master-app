/**
 * "Minimal" chess pieces: original artwork made for Chess Master from simple
 * geometric shapes (45×45 viewBox, same as cburnett). Licence: same as the app.
 */
import type { ReactElement } from 'react';
import { Circle, G, Path, Rect } from 'react-native-svg';

import type { PieceCode, PieceType } from '@/lib/chess/types';

interface Ink {
  fill: string;
  stroke: string;
  detail: string;
}

const WHITE: Ink = { fill: '#FAFAF7', stroke: '#26282B', detail: '#26282B' };
const BLACK: Ink = { fill: '#2A2C30', stroke: '#111214', detail: '#E9E9E4' };

const base = (ink: Ink, x = 10, w = 25) => (
  <Rect x={x} y={32} width={w} height={6} rx={2} fill={ink.fill} stroke={ink.stroke} strokeWidth={1.5} />
);

const shapes: Record<PieceType, (ink: Ink) => ReactElement> = {
  p: (ink) => (
    <G>
      <Path d="M17 32 L20.5 19.5 L24.5 19.5 L28 32 Z" fill={ink.fill} stroke={ink.stroke} strokeWidth={1.5} strokeLinejoin="round" />
      <Circle cx={22.5} cy={14.5} r={5.5} fill={ink.fill} stroke={ink.stroke} strokeWidth={1.5} />
      {base(ink, 13, 19)}
    </G>
  ),
  r: (ink) => (
    <G>
      <Rect x={15} y={15} width={15} height={17} fill={ink.fill} stroke={ink.stroke} strokeWidth={1.5} />
      <Path
        d="M12 8 H17 V11 H20 V8 H25 V11 H28 V8 H33 V16 H12 Z"
        fill={ink.fill}
        stroke={ink.stroke}
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
      <Path d="M15 20 H30" stroke={ink.detail} strokeWidth={1.2} />
      {base(ink)}
    </G>
  ),
  n: (ink) => (
    <G>
      <Path
        d="M13 32 C13 26.5 16.5 24 19.5 21 L13.5 22.5 C11 21 11.5 17.5 14.5 15.5 L21.5 9.5 L22.5 5.5 L25.5 9 C31.5 10.5 35 18.5 33 32 Z"
        fill={ink.fill}
        stroke={ink.stroke}
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
      <Circle cx={22} cy={13.5} r={1.4} fill={ink.detail} />
      <Path d="M26 14 C28.5 18 29 24 28 30" stroke={ink.detail} strokeWidth={1.1} fill="none" strokeLinecap="round" />
      {base(ink)}
    </G>
  ),
  b: (ink) => (
    <G>
      <Path
        d="M22.5 8 C28.5 12.5 30.5 19.5 28.5 26.5 L16.5 26.5 C14.5 19.5 16.5 12.5 22.5 8 Z"
        fill={ink.fill}
        stroke={ink.stroke}
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
      <Circle cx={22.5} cy={6.5} r={2.2} fill={ink.fill} stroke={ink.stroke} strokeWidth={1.3} />
      <Path d="M25.5 13.5 L20.5 19.5" stroke={ink.detail} strokeWidth={1.4} strokeLinecap="round" />
      <Rect x={15.5} y={26.5} width={14} height={5.5} rx={1.5} fill={ink.fill} stroke={ink.stroke} strokeWidth={1.5} />
      {base(ink)}
    </G>
  ),
  q: (ink) => (
    <G>
      <Path
        d="M10.5 31 L12 14 L17.5 24 L22.5 10.5 L27.5 24 L33 14 L34.5 31 Z"
        fill={ink.fill}
        stroke={ink.stroke}
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
      {[12, 22.5, 33].map((x, i) => (
        <Circle key={x} cx={x} cy={i === 1 ? 9 : 12.5} r={2.2} fill={ink.fill} stroke={ink.stroke} strokeWidth={1.3} />
      ))}
      <Path d="M13 27.5 H32" stroke={ink.detail} strokeWidth={1.2} />
      {base(ink)}
    </G>
  ),
  k: (ink) => (
    <G>
      <Path
        d="M12.5 31 C11.5 22.5 16 17.5 22.5 17.5 C29 17.5 33.5 22.5 32.5 31 Z"
        fill={ink.fill}
        stroke={ink.stroke}
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
      <Rect x={21.25} y={4.5} width={2.5} height={12} rx={0.8} fill={ink.fill} stroke={ink.stroke} strokeWidth={1.2} />
      <Rect x={18} y={7.75} width={9} height={2.5} rx={0.8} fill={ink.fill} stroke={ink.stroke} strokeWidth={1.2} />
      <Path d="M14 26.5 H31" stroke={ink.detail} strokeWidth={1.2} />
      {base(ink)}
    </G>
  ),
};

function pieceFor(code: PieceCode): () => ReactElement {
  const ink = code[0] === 'w' ? WHITE : BLACK;
  const type = code[1]!.toLowerCase() as PieceType;
  return () => shapes[type](ink);
}

export const minimalPieces = Object.fromEntries(
  (['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'] as PieceCode[]).map((c) => [c, pieceFor(c)]),
) as Record<PieceCode, () => ReactElement>;
