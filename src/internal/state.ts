/**
 * Copyright (c) Facebook, Inc. and its affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 * @format
 */

import {NativeEventSubscription} from 'react-native';
import NativeInterface from './nativeInterface';
import InternetReachability from './internetReachability';
import * as Types from './types';
import * as PrivateTypes from './privateTypes';

export default class State {
  private _nativeEventSubscription: NativeEventSubscription | null = null;
  private _subscriptions = new Set<Types.NetInfoChangeHandler>();
  private _latestState: Types.NetInfoState | null = null;
  private _internetReachability: InternetReachability;
  private _lastEventTime: number = 0;
  private _debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private static DEBOUNCE_MS = 500;
  private static RESUME_GAP_MS = 5000;

  constructor(configuration: Types.NetInfoConfiguration) {
    // Add the listener to the internet connectivity events
    this._internetReachability = new InternetReachability(
      configuration,
      this._handleInternetReachabilityUpdate,
    );

    // Add the subscription to the native events
    this._nativeEventSubscription = NativeInterface.eventEmitter.addListener(
      PrivateTypes.DEVICE_CONNECTIVITY_EVENT,
      this._handleNativeStateUpdate,
    );

    // Fetch the current state from the native module
    this._fetchCurrentState();
  }

  private _handleNativeStateUpdate = (
    state: PrivateTypes.NetInfoNativeModuleState,
  ): void => {
    // Update the internet reachability module
    this._internetReachability.update(state);

    const now = Date.now();

    if (this._debounceTimer !== null) {
      // Already inside a debounce window (resume burst) — reset timer, suppress this event
      clearTimeout(this._debounceTimer);
      this._debounceTimer = setTimeout(this._handleResumeComplete, State.DEBOUNCE_MS);
      return;
    }

    if (this._latestState && (now - this._lastEventTime) > State.RESUME_GAP_MS) {
      // Long gap since last event — likely returning from background; debounce
      this._lastEventTime = now;
      this._debounceTimer = setTimeout(this._handleResumeComplete, State.DEBOUNCE_MS);
      return;
    }

    this._lastEventTime = now;

    // Convert the state from native to JS shape
    const convertedState = this._convertState(state);

    // Only update listeners if the state actually changed
    if (!this._isStateEqual(convertedState)) {
      this._latestState = convertedState;
      this._subscriptions.forEach((handler): void => handler(convertedState));
    }
  };

  private _handleInternetReachabilityUpdate = (
    isInternetReachable: boolean | null | undefined,
  ): void => {
    if (!this._latestState) {
      return;
    }

    // During a debounce window the fresh fetch will provide the definitive value;
    // suppress intermediate reachability updates to avoid stale flashes.
    if (this._debounceTimer !== null) {
      return;
    }

    const nextState = {
      ...this._latestState,
      isInternetReachable,
    } as Types.NetInfoState;
    this._latestState = nextState;
    this._subscriptions.forEach((handler): void => handler(nextState));
  };

  public _fetchCurrentState = async (
    requestedInterface?: string,
  ): Promise<Types.NetInfoState> => {
    const state = await NativeInterface.getCurrentState(requestedInterface);

    // Update the internet reachability module
    this._internetReachability.update(state);
    // Convert and store the new state
    const convertedState = this._convertState(state);
    if (!requestedInterface) {
      // Only notify if the freshly-fetched state actually differs from current
      if (this._isStateEqual(convertedState)) {
        return convertedState;
      }
      this._latestState = convertedState;
      this._subscriptions.forEach((handler): void => handler(convertedState));
    }

    return convertedState;
  };

  private _convertState = (
    input: PrivateTypes.NetInfoNativeModuleState,
  ): Types.NetInfoState => {
    if (typeof input.isInternetReachable === 'boolean') {
      return input as Types.NetInfoState;
    } else {
      return {
        ...input,
        isInternetReachable: this._internetReachability.currentState(),
      } as Types.NetInfoState;
    }
  };

  private _isStateEqual = (next: Types.NetInfoState): boolean => {
    const current = this._latestState;
    if (!current) {
      return false;
    }
    return (
      current.type === next.type &&
      current.isConnected === next.isConnected &&
      current.isInternetReachable === next.isInternetReachable &&
      JSON.stringify(current.details) === JSON.stringify(next.details)
    );
  };

  private _handleResumeComplete = (): void => {
    this._debounceTimer = null;
    this._lastEventTime = Date.now();
    this._fetchCurrentState();
  };

  public latest = (
    requestedInterface?: string,
  ): Promise<Types.NetInfoState> => {
    if (requestedInterface) {
      return this._fetchCurrentState(requestedInterface);
    } else if (this._latestState) {
      return Promise.resolve(this._latestState);
    } else {
      return this._fetchCurrentState();
    }
  };

  public add = (handler: Types.NetInfoChangeHandler): void => {
    // Add the subscription handler to our set
    this._subscriptions.add(handler);

    // Send it the latest data we have
    if (this._latestState) {
      handler(this._latestState);
    } else {
      this.latest().then(handler);
    }
  };

  public remove = (handler: Types.NetInfoChangeHandler): void => {
    this._subscriptions.delete(handler);
  };

  public tearDown = (): void => {
    if (this._internetReachability) {
      this._internetReachability.tearDown();
    }

    if (this._nativeEventSubscription) {
      this._nativeEventSubscription.remove();
    }

    this._subscriptions.clear();
  };
}
