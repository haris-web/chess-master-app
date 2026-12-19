import {
  buildGo,
  buildPosition,
  buildSetOption,
  clampToOption,
  parseLine,
} from '@/features/engine/uciProtocol';
import { START_FEN } from '@/lib/chess/types';

describe('uci command building', () => {
  it('builds position commands', () => {
    expect(buildPosition(START_FEN)).toBe('position startpos');
    expect(buildPosition(START_FEN, ['e2e4', 'e7e5'])).toBe('position startpos moves e2e4 e7e5');
    expect(buildPosition('8/8/8/8/8/8/8/K6k w - - 0 1')).toBe(
      'position fen 8/8/8/8/8/8/8/K6k w - - 0 1',
    );
    expect(() => buildPosition(START_FEN, ['e2e4; quit'])).toThrow();
  });

  it('builds go and setoption commands', () => {
    expect(buildGo({ depth: 4 })).toBe('go depth 4');
    expect(buildGo({ movetime: 250.4, depth: 2 })).toBe('go depth 2 movetime 250');
    expect(buildGo({ nodes: 1000 })).toBe('go nodes 1000');
    expect(() => buildGo({})).toThrow();
    expect(buildSetOption('Skill Level', 5)).toBe('setoption name Skill Level value 5');
    expect(buildSetOption('Clear Hash')).toBe('setoption name Clear Hash');
    expect(buildSetOption('X\nquit', 'a\nb')).toBe('setoption name X quit value a b');
  });
});

describe('uci output parsing', () => {
  it('parses handshake lines', () => {
    expect(parseLine('uciok')).toEqual({ type: 'uciok' });
    expect(parseLine('readyok')).toEqual({ type: 'readyok' });
    expect(parseLine('id name Stockfish 19 Lite WASM')).toEqual({
      type: 'id',
      key: 'name',
      value: 'Stockfish 19 Lite WASM',
    });
  });

  it('parses options with ranges, defaults and vars', () => {
    expect(parseLine('option name Skill Level type spin default 20 min 0 max 20')).toEqual({
      type: 'option',
      option: { name: 'Skill Level', type: 'spin', default: '20', min: 0, max: 20 },
    });
    expect(parseLine('option name UCI_LimitStrength type check default false')).toEqual({
      type: 'option',
      option: { name: 'UCI_LimitStrength', type: 'check', default: 'false' },
    });
    expect(parseLine('option name Clear Hash type button')).toEqual({
      type: 'option',
      option: { name: 'Clear Hash', type: 'button' },
    });
    const combo = parseLine(
      'option name Style type combo default Normal var Solid var Normal var Risky',
    );
    expect(combo).toEqual({
      type: 'option',
      option: {
        name: 'Style',
        type: 'combo',
        default: 'Normal',
        vars: ['Solid', 'Normal', 'Risky'],
      },
    });
    expect(parseLine('option name EvalFile type string default <empty>')).toMatchObject({
      option: { name: 'EvalFile', type: 'string', default: '<empty>' },
    });
  });

  it('parses info lines with cp, mate, negative mate, bounds and multipv', () => {
    expect(
      parseLine(
        'info depth 12 seldepth 18 multipv 2 score cp -35 nodes 9000 nps 120000 time 75 pv e7e5 g1f3',
      ),
    ).toEqual({
      type: 'info',
      info: {
        depth: 12,
        seldepth: 18,
        multipv: 2,
        score: { type: 'cp', value: -35 },
        nodes: 9000,
        nps: 120000,
        time: 75,
        pv: ['e7e5', 'g1f3'],
      },
    });
    expect(parseLine('info depth 5 score mate 3 pv a1a8')).toMatchObject({
      info: { score: { type: 'mate', value: 3 }, pv: ['a1a8'] },
    });
    expect(parseLine('info depth 5 score mate -2')).toMatchObject({
      info: { score: { type: 'mate', value: -2 } },
    });
    expect(parseLine('info depth 9 score cp 20 lowerbound nodes 5')).toMatchObject({
      info: { score: { type: 'cp', value: 20, bound: 'lower' }, nodes: 5 },
    });
    expect(parseLine('info depth 9 score cp 20 upperbound')).toMatchObject({
      info: { score: { bound: 'upper' } },
    });
    expect(parseLine('info string NNUE evaluation using nn.bin')).toEqual({
      type: 'info',
      info: {},
    });
  });

  it('parses bestmove with and without ponder, promotions and (none)', () => {
    expect(parseLine('bestmove e2e4 ponder e7e5')).toEqual({
      type: 'bestmove',
      move: 'e2e4',
      ponder: 'e7e5',
    });
    expect(parseLine('bestmove e7e8q')).toEqual({ type: 'bestmove', move: 'e7e8q' });
    expect(parseLine('bestmove (none)')).toEqual({ type: 'bestmove', move: null });
  });

  it('treats malformed lines as other', () => {
    expect(parseLine('bestmove zz99')).toEqual({ type: 'other', line: 'bestmove zz99' });
    expect(parseLine('garbage here')).toEqual({ type: 'other', line: 'garbage here' });
    expect(parseLine('option name broken')).toEqual({ type: 'other', line: 'option name broken' });
    expect(parseLine('info depth x score cp')).toEqual({ type: 'info', info: {} });
  });

  it('clamps to advertised option ranges', () => {
    expect(clampToOption(1000, { name: 'UCI_Elo', type: 'spin', min: 1320, max: 3190 })).toBe(1320);
    expect(clampToOption(4000, { name: 'UCI_Elo', type: 'spin', min: 1320, max: 3190 })).toBe(3190);
    expect(clampToOption(7, undefined)).toBe(7);
  });
});
