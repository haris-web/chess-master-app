import { fireEvent, render, screen } from '@testing-library/react-native';

import { AnalysisProgress, formatEta } from '@/components/analysis/AnalysisProgress';
import { ClassificationBadge } from '@/components/analysis/ClassificationBadge';
import { EngineLines } from '@/components/analysis/EngineLines';
import { EvalBar, evalLabel, evalText } from '@/components/analysis/EvalBar';
import { explainMove } from '@/components/analysis/MoveExplanation';
import type { MoveAnalysis } from '@/features/analysis/analysisTypes';
import { START_FEN } from '@/lib/chess/types';

describe('analysis components', () => {
  it('EvalBar shows the number and an accessible label', async () => {
    await render(<EvalBar score={{ type: 'cp', value: 140 }} orientation="w" />);
    expect(screen.getByTestId('eval-bar-text')).toHaveTextContent('+1.4');
    expect(screen.getByLabelText('White better by 1.4 pawns')).toBeOnTheScreen();
    expect(evalText({ type: 'mate', value: -3 })).toBe('−M3');
    expect(evalLabel({ type: 'mate', value: 2 })).toBe('White mates in 2');
    expect(evalLabel({ type: 'cp', value: 2 })).toBe('Equal position');
  });

  it('EvalBar flips with the board', async () => {
    const { rerender } = await render(
      <EvalBar score={{ type: 'cp', value: -50 }} orientation="b" />,
    );
    expect(screen.getByTestId('eval-bar-text')).toHaveTextContent('−0.5');
    await rerender(<EvalBar score={{ type: 'cp', value: -50 }} orientation="w" />);
    expect(screen.getByLabelText('Black better by 0.5 pawns')).toBeOnTheScreen();
  });

  it('ClassificationBadge uses a symbol and text, not colour only', async () => {
    await render(<ClassificationBadge classification="blunder" testID="b" />);
    expect(screen.getByTestId('b')).toHaveTextContent('?? Blunder');
    expect(screen.getByLabelText('Blunder')).toBeOnTheScreen();
  });

  it('AnalysisProgress shows progress and cancels', async () => {
    const onCancel = jest.fn();
    await render(<AnalysisProgress done={24} total={62} etaMs={30_000} onCancel={onCancel} />);
    expect(screen.getByText('Analysing move 24 / 61')).toBeOnTheScreen();
    expect(screen.getByText('about 30 s left')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('analysis-cancel'));
    expect(onCancel).toHaveBeenCalled();
    expect(formatEta(null)).toBe('estimating…');
  });

  it('EngineLines shows SAN lines and plays the first move on tap', async () => {
    const onPlay = jest.fn();
    await render(
      <EngineLines
        fen={START_FEN}
        lines={[
          { multipv: 1, depth: 18, score: { type: 'cp', value: 32 }, pv: ['e2e4', 'e7e5', 'g1f3'] },
          { multipv: 2, depth: 18, score: { type: 'cp', value: 25 }, pv: ['d2d4', 'd7d5'] },
        ]}
        onPlay={onPlay}
      />,
    );
    expect(screen.getByTestId('engine-line-1')).toHaveTextContent('+0.3e4 e5 Nf3');
    await fireEvent.press(screen.getByTestId('engine-line-2'));
    expect(onPlay).toHaveBeenCalledWith('d2d4');
  });

  it('explains moves', () => {
    const m: MoveAnalysis = {
      ply: 3,
      uci: 'g1f3',
      san: 'Nf3',
      color: 'w',
      classification: 'mistake',
      label: null,
      loss: 12,
      winBefore: 60,
      winAfter: 48,
      accuracy: 60,
      bestUci: 'f1c4',
      bestSan: 'Bc4',
    };
    const pos = (v: number) => ({
      fen: START_FEN,
      score: { type: 'cp' as const, value: v },
      terminal: null,
      bestmove: null,
      pv: [],
      depth: 12,
    });
    expect(explainMove(m, pos(180), pos(-130))).toBe(
      'Nf3 is a Mistake (−1.3). Best was Bc4 (+1.8).',
    );
    const allows = {
      ...m,
      san: 'Qh5',
      classification: 'blunder' as const,
      label: 'Allows mate' as const,
    };
    expect(explainMove(allows, pos(0), { ...pos(0), score: { type: 'mate', value: -2 } })).toBe(
      'Qh5 allows mate in 2.',
    );
    expect(explainMove({ ...m, classification: 'inaccuracy' }, pos(0), pos(-40))).toBe(
      'Nf3 is an Inaccuracy (−0.4). Best was Bc4 (0.0).',
    );
  });
});
