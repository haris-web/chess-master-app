import { MAX_MESSAGE_BYTES, PROTOCOL_VERSION, type LanMessage } from '@/features/lan/lanTypes';
import { decodeLine, encodeMessage, FrameDecoder, utf8Length } from '@/features/lan/protocol';

const move: LanMessage<'MOVE'> = {
  v: PROTOCOL_VERSION,
  type: 'MOVE',
  gameId: 'g1',
  token: 't1',
  seq: 7,
  payload: {
    uci: 'e2e4',
    ply: 1,
    fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    remainingMs: 180000,
  },
};

describe('protocol', () => {
  it('encodes one line and decodes it back', () => {
    const line = encodeMessage(move);
    expect(line.endsWith('\n')).toBe(true);
    expect(line.slice(0, -1)).not.toContain('\n');
    expect(decodeLine(line.trim())).toEqual({ ok: true, message: move });
  });

  it.each([
    ['malformed JSON', '{"v":1,', 'Malformed JSON'],
    ['not an object', '[1,2]', 'Not an object'],
    ['wrong version', JSON.stringify({ ...move, v: 99 }), 'Wrong protocol version'],
    ['unknown type', JSON.stringify({ ...move, type: 'EVAL' }), 'Unknown message type'],
    ['extra field', JSON.stringify({ ...move, code: 'x' }), 'Unexpected field'],
    ['bad seq', JSON.stringify({ ...move, seq: -1 }), 'Bad sequence number'],
    ['bad token', JSON.stringify({ ...move, token: '' }), 'Bad token'],
    [
      'bad uci',
      JSON.stringify({ ...move, payload: { ...move.payload, uci: 'e2-e4' } }),
      'Invalid MOVE payload',
    ],
    [
      'extra payload field',
      JSON.stringify({ ...move, payload: { ...move.payload, x: 1 } }),
      'Invalid MOVE payload',
    ],
    [
      'bad fen',
      JSON.stringify({ ...move, payload: { ...move.payload, fen: 'hello' } }),
      'Invalid MOVE payload',
    ],
    [
      'oversized name',
      JSON.stringify({
        v: 1,
        type: 'HELLO',
        seq: 1,
        payload: {
          deviceId: 'd',
          name: 'x'.repeat(21),
          appVersion: '1',
          protocolVersion: 1,
          status: 'available',
        },
      }),
      'Invalid HELLO payload',
    ],
  ])('rejects %s', (_name, line, error) => {
    expect(decodeLine(line)).toEqual({ ok: false, error });
  });

  it('rejects messages over 16 KB, both when sending and receiving', () => {
    const big = { ...move, payload: { ...move.payload, fen: 'x'.repeat(MAX_MESSAGE_BYTES) } };
    expect(() => encodeMessage(big)).toThrow('Message too large');
    expect(decodeLine('x'.repeat(MAX_MESSAGE_BYTES + 1))).toEqual({
      ok: false,
      error: 'Message too large',
    });
    const d = new FrameDecoder();
    const res = d.push('{"v":1,' + 'x'.repeat(MAX_MESSAGE_BYTES));
    expect(res).toEqual([{ ok: false, error: 'Message too large' }]);
    // The rest of the oversized line is skipped; the next line decodes.
    expect(d.push('yyyy\n' + encodeMessage(move))).toEqual([{ ok: true, message: move }]);
  });

  it('reassembles split and merged TCP frames', () => {
    const line = encodeMessage(move);
    const d = new FrameDecoder();
    const parts = [line.slice(0, 5), line.slice(5, 40), line.slice(40)];
    expect(d.push(parts[0]!)).toEqual([]);
    expect(d.push(parts[1]!)).toEqual([]);
    expect(d.push(parts[2]!)).toEqual([{ ok: true, message: move }]);
    const merged = d.push(line + line.replace('"seq":7', '"seq":8') + line.slice(0, 10));
    expect(merged.map((r) => r.ok && r.message.seq)).toEqual([7, 8]);
    expect(d.push(line.slice(10))).toHaveLength(1);
    expect(d.push('\r\n\n')).toEqual([]);
  });

  it('counts UTF-8 bytes', () => {
    expect(utf8Length('aé€😀')).toBe(1 + 2 + 3 + 4);
  });
});
