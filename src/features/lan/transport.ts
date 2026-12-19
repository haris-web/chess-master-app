import TcpSocket from 'react-native-tcp-socket';

/** One open connection to another device. Data is UTF-8 text. */
export interface LanConnection {
  readonly remoteAddress: string;
  send(data: string): void;
  close(): void;
  onData(listener: (chunk: string) => void): void;
  onClose(listener: () => void): void;
}

/** Listening server plus outgoing connections. */
export interface LanTransport {
  /** Starts accepting connections; resolves with the bound port. */
  listen(port: number, onConnection: (connection: LanConnection) => void): Promise<number>;
  /** Stops accepting connections (open ones stay open). */
  stopListening(): void;
  connect(host: string, port: number): Promise<LanConnection>;
}

export const CONNECT_TIMEOUT_MS = 5_000;

type RawSocket = ReturnType<typeof TcpSocket.createConnection>;

function wrap(socket: RawSocket, remoteAddress: string): LanConnection {
  const dataListeners: ((chunk: string) => void)[] = [];
  const closeListeners: (() => void)[] = [];
  let closed = false;
  const fireClose = () => {
    if (closed) return;
    closed = true;
    for (const l of closeListeners) l();
  };
  socket.setEncoding('utf8');
  socket.on('data', (data: string | Uint8Array) => {
    const text = typeof data === 'string' ? data : new TextDecoder().decode(data);
    for (const l of dataListeners) l(text);
  });
  socket.on('error', () => fireClose());
  socket.on('close', () => fireClose());
  return {
    remoteAddress,
    send: (data) => {
      if (!closed) socket.write(data, 'utf8');
    },
    close: () => {
      socket.destroy();
      fireClose();
    },
    onData: (l) => dataListeners.push(l),
    onClose: (l) => closeListeners.push(l),
  };
}

/** Plain TCP on the local network (react-native-tcp-socket). */
export function createTcpTransport(): LanTransport {
  let server: ReturnType<typeof TcpSocket.createServer> | null = null;
  return {
    listen: (port, onConnection) =>
      new Promise((resolve, reject) => {
        if (server) server.close();
        const s = TcpSocket.createServer((socket) => {
          const addr = socket.address();
          const remote =
            (socket as unknown as { remoteAddress?: string }).remoteAddress ??
            ('address' in addr ? String(addr.address) : 'unknown');
          onConnection(wrap(socket as unknown as RawSocket, remote));
        });
        server = s;
        s.on('error', (e: Error) => reject(e));
        s.listen({ port, host: '0.0.0.0', reuseAddress: true }, () => {
          const a = s.address();
          resolve(a && 'port' in a ? Number(a.port) : port);
        });
      }),
    stopListening: () => {
      server?.close();
      server = null;
    },
    connect: (host, port) =>
      new Promise((resolve, reject) => {
        let settled = false;
        const socket = TcpSocket.createConnection({ host, port }, () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(wrap(socket, host));
        });
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          socket.destroy();
          reject(new Error('Connection timed out'));
        }, CONNECT_TIMEOUT_MS);
        socket.on('error', (e: Error) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(e);
        });
      }),
  };
}
