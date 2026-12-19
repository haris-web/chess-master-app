import type { LanConnection, LanTransport } from './transport';

/**
 * In-memory network for tests: several transports by host name, delivering
 * data asynchronously (one microtask later) like a socket would. Tests can
 * split or merge chunks, drop data, and cut a host off the network.
 */
export interface MemoryNetwork {
  transport(host: string): LanTransport;
  /** Closes every connection of `host` and refuses new ones while offline. */
  setOffline(host: string, offline: boolean): void;
  /** Return false to drop a chunk sent from `from`, or a string to replace it. */
  filter: ((from: string, data: string) => boolean | string) | null;
  /** Deliver each chunk split into pieces of this many characters. */
  splitEvery: number | null;
}

interface Endpoint {
  host: string;
  data: ((chunk: string) => void)[];
  close: (() => void)[];
  closed: boolean;
  peer: Endpoint | null;
}

export function createMemoryNetwork(): MemoryNetwork {
  const servers = new Map<string, { port: number; onConnection: (c: LanConnection) => void }>();
  const offline = new Set<string>();
  const endpoints = new Set<Endpoint>();

  const closeEndpoint = (e: Endpoint) => {
    if (e.closed) return;
    e.closed = true;
    endpoints.delete(e);
    for (const l of e.close) queueMicrotask(l);
    if (e.peer) closeEndpoint(e.peer);
  };

  const connection = (self: Endpoint): LanConnection => ({
    remoteAddress: self.peer?.host ?? 'unknown',
    send: (data) => {
      const peer = self.peer;
      if (self.closed || !peer || peer.closed) return;
      let out = data;
      if (network.filter) {
        const verdict = network.filter(self.host, data);
        if (verdict === false) return;
        if (typeof verdict === 'string') out = verdict;
      }
      const payload = out;
      const size = network.splitEvery;
      const pieces: string[] = [];
      if (size && size > 0)
        for (let i = 0; i < payload.length; i += size) pieces.push(payload.slice(i, i + size));
      else pieces.push(payload);
      for (const piece of pieces) {
        queueMicrotask(() => {
          if (!peer.closed) for (const l of peer.data) l(piece);
        });
      }
    },
    close: () => closeEndpoint(self),
    onData: (l) => self.data.push(l),
    onClose: (l) => self.close.push(l),
  });

  const network: MemoryNetwork = {
    filter: null,
    splitEvery: null,
    setOffline: (host, isOffline) => {
      if (isOffline) {
        offline.add(host);
        for (const e of [...endpoints])
          if (e.host === host || e.peer?.host === host) closeEndpoint(e);
      } else offline.delete(host);
    },
    transport: (host) => ({
      listen: async (port, onConnection) => {
        servers.set(host, { port, onConnection });
        return port;
      },
      stopListening: () => {
        servers.delete(host);
      },
      connect: async (target, port) => {
        const server = servers.get(target);
        if (offline.has(host) || offline.has(target) || !server || server.port !== port) {
          throw new Error('Connection refused');
        }
        const a: Endpoint = { host, data: [], close: [], closed: false, peer: null };
        const b: Endpoint = { host: target, data: [], close: [], closed: false, peer: null };
        a.peer = b;
        b.peer = a;
        endpoints.add(a);
        endpoints.add(b);
        server.onConnection(connection(b));
        return connection(a);
      },
    }),
  };
  return network;
}
