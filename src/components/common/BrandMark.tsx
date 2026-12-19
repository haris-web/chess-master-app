import Svg, { Circle, Path, Rect } from 'react-native-svg';

/**
 * Stylised king used for the logo. The same geometry (100×100 box) is used by
 * scripts/generate-icons.js to draw the launcher icon and splash image.
 */
export const KING_SHAPES = {
  crossV: { x: 46, y: 8, w: 8, h: 19, r: 2 },
  crossH: { x: 40, y: 13, w: 20, h: 7, r: 2 },
  head: { cx: 50, cy: 34, r: 9.5 },
  collar: { x: 35, y: 43, w: 30, h: 7, r: 3 },
  body: [
    [39, 50],
    [61, 50],
    [67, 77],
    [33, 77],
  ] as const,
  base: { x: 26, y: 78, w: 48, h: 11, r: 3.5 },
} as const;

interface BrandMarkProps {
  size: number;
  background: string;
  foreground: string;
}

export function BrandMark({ size, background, foreground }: BrandMarkProps) {
  const k = KING_SHAPES;
  const body = `M${k.body.map(([x, y]) => `${x} ${y}`).join(' L')} Z`;
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessible={false}>
      <Rect x={0} y={0} width={100} height={100} rx={24} fill={background} />
      <Rect
        x={k.crossV.x}
        y={k.crossV.y}
        width={k.crossV.w}
        height={k.crossV.h}
        rx={k.crossV.r}
        fill={foreground}
      />
      <Rect
        x={k.crossH.x}
        y={k.crossH.y}
        width={k.crossH.w}
        height={k.crossH.h}
        rx={k.crossH.r}
        fill={foreground}
      />
      <Circle cx={k.head.cx} cy={k.head.cy} r={k.head.r} fill={foreground} />
      <Rect
        x={k.collar.x}
        y={k.collar.y}
        width={k.collar.w}
        height={k.collar.h}
        rx={k.collar.r}
        fill={foreground}
      />
      <Path d={body} fill={foreground} />
      <Rect
        x={k.base.x}
        y={k.base.y}
        width={k.base.w}
        height={k.base.h}
        rx={k.base.r}
        fill={foreground}
      />
    </Svg>
  );
}
