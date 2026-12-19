import { getIpAddressAsync, getNetworkStateAsync, NetworkStateType } from 'expo-network';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { createZeroconfDiscovery, type Discovery } from './discovery';
import { APP_VERSION, getLanSession } from './lanRuntime';
import { PROTOCOL_VERSION, type LanPeer } from './lanTypes';

/** Private IPv4 ranges used by home Wi-Fi and phone hotspots. */
export function isLocalAddress(ip: string): boolean {
  return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
}

export interface NetworkInfo {
  onLocalNetwork: boolean;
  address: string | null;
}

export async function readNetworkInfo(): Promise<NetworkInfo> {
  try {
    const [state, ip] = await Promise.all([getNetworkStateAsync(), getIpAddressAsync()]);
    const address = ip && ip !== '0.0.0.0' ? ip : null;
    const wifi = state.type === NetworkStateType.WIFI || state.type === NetworkStateType.ETHERNET;
    // A phone sharing its hotspot reports cellular, but has a private hotspot address.
    return { onLocalNetwork: wifi || (address !== null && isLocalAddress(address)), address };
  } catch {
    return { onLocalNetwork: false, address: null };
  }
}

/**
 * Advertises this device and lists nearby players while `active` and the app
 * is in the foreground. Stops on blur and on background.
 */
export function useLanDiscovery(active: boolean, name: string) {
  const [peers, setPeers] = useState<LanPeer[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [network, setNetwork] = useState<NetworkInfo | null>(null);
  const [foreground, setForeground] = useState(AppState.currentState !== 'background');
  const discovery = useRef<Discovery | null>(null);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setForeground(s === 'active'));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!active || !foreground) return;
    let cancelled = false;
    const session = getLanSession();
    const d = createZeroconfDiscovery();
    discovery.current = d;
    readNetworkInfo().then((info) => {
      if (!cancelled) setNetwork(info);
    });
    session
      .start()
      .then((port) => {
        if (cancelled) return;
        d.start(
          {
            deviceId: session.deviceId,
            name,
            appVersion: APP_VERSION,
            protocolVersion: PROTOCOL_VERSION,
            status: session.status(),
            port,
          },
          (found) => {
            for (const p of found) session.notePeer(p);
            setPeers(found);
          },
          (message) => setError(message),
        );
      })
      .catch((e: unknown) =>
        setError(
          e instanceof Error
            ? `Could not open a connection: ${e.message}`
            : 'Could not open a connection',
        ),
      );
    const unsubscribe = session.subscribe(() => d.setStatus(session.status()));
    return () => {
      cancelled = true;
      unsubscribe();
      d.stop();
      discovery.current = null;
      setPeers([]);
    };
  }, [active, foreground, name]);

  const refresh = useCallback(() => {
    setError(null);
    readNetworkInfo().then(setNetwork);
    discovery.current?.refresh();
  }, []);

  return { peers, error, network, refresh };
}
