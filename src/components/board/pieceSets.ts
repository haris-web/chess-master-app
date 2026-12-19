import type { ReactElement } from 'react';

import { CBURNETT_PALETTE, makeCburnett } from '../../../assets/pieces/cburnett';
import { minimalPieces } from '../../../assets/pieces/minimal';
import type { PieceCode } from '@/lib/chess/types';
import type { PieceSetId } from '@/store/settingsStore';

export interface PieceSet {
  id: PieceSetId;
  name: string;
  credit: string;
  pieces: Record<PieceCode, () => ReactElement>;
}

export const PIECE_SETS: PieceSet[] = [
  {
    id: 'cburnett',
    name: 'Classic',
    credit: 'cburnett by Colin M.L. Burnett (GPLv2+)',
    pieces: makeCburnett(CBURNETT_PALETTE),
  },
  {
    id: 'ivory',
    name: 'Ivory',
    credit: 'cburnett, recoloured (GPLv2+)',
    pieces: makeCburnett({ light: '#F4EAD5', dark: '#3A2618', detail: '#EADCC0' }),
  },
  {
    id: 'minimal',
    name: 'Minimal',
    credit: 'Original Chess Master artwork',
    pieces: minimalPieces,
  },
];

export function pieceSet(id: PieceSetId): PieceSet {
  return PIECE_SETS.find((s) => s.id === id) ?? PIECE_SETS[0]!;
}
