/**
 * Copyright (c) Facebook, Inc. and its affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 * @format
 */

import {useState, useEffect, useCallback} from 'react';
import NetInfoManager from './internal/netInfoManager';
import * as Types from './internal/types';

const _manager = new NetInfoManager();

/**
 * Creates a fully isolated NetInfoManager instance.
 * Each instance maintains its own network state, configuration, listeners,
 * and refresh queue — completely independent from the global singleton
 * and from any other instance.
 *
 * @param configuration - Optional initial configuration for this instance.
 * @returns A new NetInfoManager instance.
 */
export function createNetInfoManager(
  configuration?: Partial<Types.NetInfoConfiguration>,
): NetInfoManager {
  return new NetInfoManager(configuration);
}

/**
 * Configures the library with the given configuration. Note that calling this will stop all
 * previously added listeners from being called again. It is best to call this right when your
 * application is started to avoid issues. The configuration sets up the global singleton instance.
 *
 * @param configuration The new configuration to set.
 */
export function configure(
  configuration: Partial<Types.NetInfoConfiguration>,
): void {
  _manager.configure(configuration);
}

/**
 * Returns a `Promise` that resolves to a `NetInfoState` object.
 * This function operates on the global singleton instance.
 *
 * @param [requestedInterface] interface from which to obtain the information
 *
 * @returns A Promise which contains the current connection state.
 */
export function fetch(
  requestedInterface?: string,
): Promise<Types.NetInfoState> {
  return _manager.fetch(requestedInterface);
}

/**
 * Force-refreshes the internal state of the global singleton.
 *
 * @returns A Promise which contains the updated connection state.
 */
export function refresh(): Promise<Types.NetInfoState> {
  return _manager.refresh();
}

/**
 * Subscribe to the global singleton's connection information. The callback is called with a parameter of type
 * [`NetInfoState`](README.md#netinfostate) whenever the connection state changes. Your listener
 * will be called with the latest information soon after you subscribe and then with any
 * subsequent changes afterwards. You should not assume that the listener is called in the same
 * way across devices or platforms.
 *
 * @param listener The listener which is called when the network state changes.
 *
 * @returns A function which can be called to unsubscribe.
 */
export function addEventListener(
  listener: Types.NetInfoChangeHandler,
): Types.NetInfoSubscription {
  return _manager.addEventListener(listener);
}

/**
 * A React Hook into this library's global singleton which updates when the
 * connection state changes. Note: this hook configures the global singleton,
 * so using configuration in multiple components simultaneously is not
 * recommended. For isolated instances use `useNetInfoInstance`.
 *
 * @param configuration - Configure the global singleton.
 *
 * @returns The connection state.
 */
export function useNetInfo(
  configuration?: Partial<Types.NetInfoConfiguration>,
): Types.NetInfoState {
  const [netInfo, setNetInfo] = useState<Types.NetInfoState>({
    type: Types.NetInfoStateType.unknown,
    isConnected: null,
    isInternetReachable: null,
    details: null,
  });

  useEffect(() => {
    if (configuration) {
      _manager.configure(configuration);
    }
    const unsubscribe = _manager.addEventListener(setNetInfo);
    return unsubscribe;
  }, []);

  return netInfo;
}

/**
 * A React Hook which manages an isolated NetInfoManager instance.
 * This hook does not share state with the global singleton. Calling NetInfo.configure,
 * NetInfo.addEventListener, NetInfo.fetch, or NetInfo.refresh has no effect on this hook.
 *
 * Each call to useNetInfoInstance creates or reuses an isolated manager, so
 * multiple hook instances operate independently — changing one config or
 * tearing down one manager does not affect any other.
 *
 * @param isPaused - Pause the internal network checks.
 * @param configuration - Configure the isolated network checker managed by this hook.
 * @param manager - Optional pre-created NetInfoManager instance to use (for multi-hook sharing).
 *
 * @returns the netInfo state and a refresh function.
 */
export function useNetInfoInstance(
  isPaused = false,
  configuration?: Partial<Types.NetInfoConfiguration>,
  manager?: NetInfoManager,
) {
  const [netInfo, setNetInfo] = useState<Types.NetInfoState>({
    type: Types.NetInfoStateType.unknown,
    isConnected: null,
    isInternetReachable: null,
    details: null,
  });
  const [networkInfoManager, setNetworkInfoManager] = useState<NetInfoManager>();

  useEffect(() => {
    if (isPaused) {
      return;
    }
    const mgr = manager || new NetInfoManager(configuration);
    setNetworkInfoManager(mgr);
    mgr.addEventListener(setNetInfo);
    return () => {
      mgr.tearDown();
    };
  }, [isPaused, configuration, manager]);

  const refresh = useCallback(() => {
    if (networkInfoManager) {
      networkInfoManager.refresh();
    }
  }, [networkInfoManager]);

  return {
    netInfo,
    refresh,
  };
}

export * from './internal/types';

export default {
  configure,
  fetch,
  refresh,
  addEventListener,
  useNetInfo,
  useNetInfoInstance,
  createNetInfoManager,
};
