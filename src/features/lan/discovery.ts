import Zeroconf, { type Service } from 'react-native-zeroconf';

import { LAN_SERVICE_PROTOCOL, LAN_SERVICE_TYPE, type LanPeer, type PeerStatus } from './lanTypes';

export interface Advert {
  deviceId: string;
  name: string;
  appVersion: string;
  protocolVersion: number;
  status: PeerStatus;
  port: number;
}

/** Advertise this device and browse for others on the local network. */
export interface Discovery {
  start(
    advert: Advert,
    onPeers: (peers: LanPeer[]) => void,
    onError: (message: string) => void,
  ): void;
  /** Updates the advertised status (available / busy). */
  setStatus(status: PeerStatus): void;
  /** Restarts browsing (pull to refresh). */
  refresh(): void;
  stop(): void;
}

/** Converts a resolved service to a peer; null if its TXT record is not ours. */
export function peerFromService(service: Service): LanPeer | null {
  const txt = service.txt ?? {};
  const deviceId = txt.deviceId;
  const name = txt.name;
  const host = service.ipv4?.[0] ?? service.addresses?.[0];
  if (!deviceId || !name || !host) return null;
  const protocolVersion = Number(txt.protocolVersion);
  return {
    deviceId: String(deviceId).slice(0, 64),
    name: String(name).slice(0, 20),
    host,
    port: service.port,
    appVersion: String(txt.appVersion ?? '').slice(0, 20),
    protocolVersion: Number.isFinite(protocolVersion) ? protocolVersion : -1,
    status: txt.status === 'busy' ? 'busy' : 'available',
  };
}

/** mDNS / Android NSD via react-native-zeroconf, service `_chessmaster._tcp`. */
export function createZeroconfDiscovery(): Discovery {
  let zc: Zeroconf | null = null;
  let advert: Advert | null = null;
  let serviceName = '';
  const peers = new Map<string, LanPeer>();
  let emit: (peers: LanPeer[]) => void = () => undefined;

  const txtOf = (a: Advert) => ({
    deviceId: a.deviceId,
    name: a.name,
    appVersion: a.appVersion,
    protocolVersion: String(a.protocolVersion),
    status: a.status,
  });
  const publish = () => {
    if (!zc || !advert) return;
    zc.publishService({
      type: LAN_SERVICE_TYPE,
      protocol: LAN_SERVICE_PROTOCOL,
      name: serviceName,
      port: advert.port,
      txt: txtOf(advert),
    }).catch(() => undefined);
  };
  const scan = () => {
    if (!zc) return;
    peers.clear();
    emit([]);
    zc.scan({ type: LAN_SERVICE_TYPE, protocol: LAN_SERVICE_PROTOCOL });
  };

  return {
    start: (a, onPeers, onError) => {
      advert = a;
      emit = onPeers;
      serviceName = `${a.name.replace(/[^\w -]/g, '').slice(0, 20) || 'Player'}-${a.deviceId.slice(0, 6)}`;
      try {
        zc = new Zeroconf();
      } catch (e) {
        zc = null;
        onError(e instanceof Error ? e.message : 'Discovery is not available on this device');
        return;
      }
      zc.on('resolved', (service) => {
        const peer = peerFromService(service);
        if (!peer || peer.deviceId === a.deviceId) return;
        peers.set(service.name, peer);
        emit([...peers.values()]);
      });
      zc.on('remove', (name) => {
        if (peers.delete(name)) emit([...peers.values()]);
      });
      zc.on('error', (e) => onError(e?.message ?? 'Discovery error'));
      publish();
      scan();
    },
    setStatus: (status) => {
      if (!zc || !advert || advert.status === status) return;
      advert = { ...advert, status };
      zc.updateService(serviceName, { txt: txtOf(advert) }).catch(() => publish());
    },
    refresh: () => {
      if (!zc) return;
      zc.stop();
      scan();
    },
    stop: () => {
      if (!zc) return;
      const z = zc;
      zc = null;
      z.stop();
      z.unpublishService(serviceName).catch(() => undefined);
      z.removeDeviceListeners();
      z.removeAllListeners();
      peers.clear();
    },
  };
}
