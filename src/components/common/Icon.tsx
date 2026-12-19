import { memo } from 'react';
import Svg, { Circle, Line, Path, Polyline, Rect } from 'react-native-svg';

/**
 * Small stroke icon set drawn for this app (24×24 grid, 1.8 stroke).
 * Decorative by default: the pressable that wraps an icon carries the label.
 */
export type IconName =
  | 'computer'
  | 'friends'
  | 'puzzle'
  | 'analysis'
  | 'saved'
  | 'stats'
  | 'settings'
  | 'chevron-right'
  | 'back'
  | 'check'
  | 'sun'
  | 'moon'
  | 'system'
  | 'trash'
  | 'close'
  | 'trophy'
  | 'flip'
  | 'first'
  | 'prev'
  | 'next'
  | 'last'
  | 'plus'
  | 'wifi'
  | 'bulb'
  | 'undo'
  | 'flag'
  | 'handshake'
  | 'clock'
  | 'share'
  | 'download'
  | 'save'
  | 'redo'
  | 'pause';

interface IconProps {
  name: IconName;
  size?: number;
  color: string;
  strokeWidth?: number;
}

function IconComponent({ name, size = 24, color, strokeWidth = 1.8 }: IconProps) {
  const common = {
    stroke: color,
    strokeWidth,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      {renderGlyph(name, common, color)}
    </Svg>
  );
}

type Common = {
  stroke: string;
  strokeWidth: number;
  strokeLinecap: 'round';
  strokeLinejoin: 'round';
  fill: string;
};

function renderGlyph(name: IconName, c: Common, color: string) {
  switch (name) {
    case 'computer':
      return (
        <>
          <Rect x={5} y={5} width={14} height={14} rx={2.5} {...c} />
          <Rect x={9} y={9} width={6} height={6} rx={1} {...c} />
          <Line x1={9} y1={2.5} x2={9} y2={5} {...c} />
          <Line x1={15} y1={2.5} x2={15} y2={5} {...c} />
          <Line x1={9} y1={19} x2={9} y2={21.5} {...c} />
          <Line x1={15} y1={19} x2={15} y2={21.5} {...c} />
          <Line x1={2.5} y1={9} x2={5} y2={9} {...c} />
          <Line x1={2.5} y1={15} x2={5} y2={15} {...c} />
          <Line x1={19} y1={9} x2={21.5} y2={9} {...c} />
          <Line x1={19} y1={15} x2={21.5} y2={15} {...c} />
        </>
      );
    case 'friends':
      return (
        <>
          <Circle cx={9} cy={8} r={3.5} {...c} />
          <Path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" {...c} />
          <Circle cx={17} cy={9} r={2.6} {...c} />
          <Path d="M16.5 14.2c2.9.2 5 2.3 5 5.3" {...c} />
        </>
      );
    case 'puzzle':
      return (
        <Path
          d="M10 3.5a2 2 0 0 1 4 0V5h4a1 1 0 0 1 1 1v4h-1.5a2 2 0 0 0 0 4H19v4a1 1 0 0 1-1 1h-4v-1.5a2 2 0 0 0-4 0V19H6a1 1 0 0 1-1-1v-4h1.5a2 2 0 0 0 0-4H5V6a1 1 0 0 1 1-1h4z"
          {...c}
        />
      );
    case 'analysis':
      return (
        <>
          <Polyline points="3,17 9,11 13,15 21,7" {...c} />
          <Polyline points="15,7 21,7 21,13" {...c} />
        </>
      );
    case 'saved':
      return (
        <>
          <Path d="M6 3.5h12a1 1 0 0 1 1 1v16l-7-4.5-7 4.5v-16a1 1 0 0 1 1-1z" {...c} />
        </>
      );
    case 'stats':
      return (
        <>
          <Line x1={6} y1={20} x2={6} y2={12} {...c} />
          <Line x1={12} y1={20} x2={12} y2={5} {...c} />
          <Line x1={18} y1={20} x2={18} y2={9} {...c} />
          <Line x1={3} y1={20.5} x2={21} y2={20.5} {...c} />
        </>
      );
    case 'settings':
      return (
        <>
          <Circle cx={12} cy={12} r={3} {...c} />
          <Path
            d="M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.6-2-3.4-2.4.9a7.5 7.5 0 0 0-2.6-1.5L14 2.5h-4l-.4 2.4A7.5 7.5 0 0 0 7 6.4l-2.4-.9-2 3.4 2 1.6a7.6 7.6 0 0 0 0 3l-2 1.6 2 3.4 2.4-.9a7.5 7.5 0 0 0 2.6 1.5l.4 2.4h4l.4-2.4a7.5 7.5 0 0 0 2.6-1.5l2.4.9 2-3.4z"
            {...c}
          />
        </>
      );
    case 'chevron-right':
      return <Polyline points="9,5 16,12 9,19" {...c} />;
    case 'back':
      return (
        <>
          <Line x1={20} y1={12} x2={4.5} y2={12} {...c} />
          <Polyline points="11,5 4,12 11,19" {...c} />
        </>
      );
    case 'check':
      return <Polyline points="4.5,12.5 9.5,17.5 19.5,6.5" {...c} />;
    case 'sun':
      return (
        <>
          <Circle cx={12} cy={12} r={4} {...c} />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
            const r = (deg * Math.PI) / 180;
            return (
              <Line
                key={deg}
                x1={12 + Math.cos(r) * 7}
                y1={12 + Math.sin(r) * 7}
                x2={12 + Math.cos(r) * 9.5}
                y2={12 + Math.sin(r) * 9.5}
                {...c}
              />
            );
          })}
        </>
      );
    case 'moon':
      return <Path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" {...c} />;
    case 'system':
      return (
        <>
          <Circle cx={12} cy={12} r={8.5} {...c} />
          <Path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill={color} stroke="none" />
        </>
      );
    case 'trash':
      return (
        <>
          <Line x1={4} y1={6.5} x2={20} y2={6.5} {...c} />
          <Path d="M9 6.5V4h6v2.5" {...c} />
          <Path d="M6.5 6.5l1 13.5h9l1-13.5" {...c} />
        </>
      );
    case 'close':
      return (
        <>
          <Line x1={6} y1={6} x2={18} y2={18} {...c} />
          <Line x1={18} y1={6} x2={6} y2={18} {...c} />
        </>
      );
    case 'trophy':
      return (
        <>
          <Path d="M7 4h10v5a5 5 0 0 1-10 0z" {...c} />
          <Path d="M7 6H4v1.5A3.5 3.5 0 0 0 7.5 11M17 6h3v1.5a3.5 3.5 0 0 1-3.5 3.5" {...c} />
          <Line x1={12} y1={14} x2={12} y2={18} {...c} />
          <Line x1={8} y1={20} x2={16} y2={20} {...c} />
        </>
      );
    case 'flip':
      return (
        <>
          <Path d="M7 4v14" {...c} />
          <Polyline points="3.5,7.5 7,4 10.5,7.5" {...c} />
          <Path d="M17 20V6" {...c} />
          <Polyline points="13.5,16.5 17,20 20.5,16.5" {...c} />
        </>
      );
    case 'first':
      return (
        <>
          <Line x1={6} y1={5} x2={6} y2={19} {...c} />
          <Polyline points="17,5 10,12 17,19" {...c} />
        </>
      );
    case 'prev':
      return <Polyline points="15,5 8,12 15,19" {...c} />;
    case 'next':
      return <Polyline points="9,5 16,12 9,19" {...c} />;
    case 'last':
      return (
        <>
          <Line x1={18} y1={5} x2={18} y2={19} {...c} />
          <Polyline points="7,5 14,12 7,19" {...c} />
        </>
      );
    case 'plus':
      return (
        <>
          <Line x1={12} y1={5} x2={12} y2={19} {...c} />
          <Line x1={5} y1={12} x2={19} y2={12} {...c} />
        </>
      );
    case 'wifi':
      return (
        <>
          <Path d="M2.5 9a14 14 0 0 1 19 0" {...c} />
          <Path d="M5.5 12.5a9.5 9.5 0 0 1 13 0" {...c} />
          <Path d="M8.6 16a5 5 0 0 1 6.8 0" {...c} />
          <Circle cx={12} cy={19.3} r={1} fill={color} stroke="none" />
        </>
      );
    case 'bulb':
      return (
        <>
          <Path d="M9 17.5h6M10 20.5h4" {...c} />
          <Path d="M8.5 14.5a6 6 0 1 1 7 0c-.8.6-1 1.3-1 2h-5c0-.7-.2-1.4-1-2z" {...c} />
        </>
      );
    case 'undo':
      return (
        <>
          <Polyline points="8.5,5 4,9.5 8.5,14" {...c} />
          <Path d="M4 9.5h10a6 6 0 0 1 0 12h-3" {...c} />
        </>
      );
    case 'flag':
      return (
        <>
          <Line x1={5.5} y1={21} x2={5.5} y2={3.5} {...c} />
          <Path d="M5.5 4h11l-2.5 4 2.5 4h-11" {...c} />
        </>
      );
    case 'handshake':
      return (
        <>
          <Path d="M2.5 11.5l4-4 3 1.5 3-2.5 3 1 4 4" {...c} />
          <Path
            d="M6.5 13.5l3.5 3.5a1.5 1.5 0 0 0 2-2M10 12.5l3.5 3.5a1.5 1.5 0 0 0 2-2l-3-3"
            {...c}
          />
          <Path d="M2.5 11.5l4 2M21.5 11.5l-3 3" {...c} />
        </>
      );
    case 'clock':
      return (
        <>
          <Circle cx={12} cy={13} r={8} {...c} />
          <Polyline points="12,8.5 12,13 15,15" {...c} />
          <Line x1={9.5} y1={2.5} x2={14.5} y2={2.5} {...c} />
        </>
      );
    case 'share':
      return (
        <>
          <Path d="M12 3.5v12" {...c} />
          <Polyline points="7.5,8 12,3.5 16.5,8" {...c} />
          <Path d="M5 12.5v6.5a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5v-6.5" {...c} />
        </>
      );
    case 'download':
      return (
        <>
          <Path d="M12 3.5v12" {...c} />
          <Polyline points="7.5,11 12,15.5 16.5,11" {...c} />
          <Path d="M5 19.5h14" {...c} />
        </>
      );
    case 'redo':
      return (
        <>
          <Polyline points="15.5,5 20,9.5 15.5,14" {...c} />
          <Path d="M20 9.5H10a6 6 0 0 0 0 12h3" {...c} />
        </>
      );
    case 'pause':
      return (
        <>
          <Line x1={9} y1={5} x2={9} y2={19} {...c} />
          <Line x1={15} y1={5} x2={15} y2={19} {...c} />
        </>
      );
    case 'save':
      return (
        <>
          <Path d="M5 3.5h11l3 3v12.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19z" {...c} />
          <Path d="M8 3.5v5h7v-5M8 20.5v-6h8v6" {...c} />
        </>
      );
  }
}

export const Icon = memo(IconComponent);
