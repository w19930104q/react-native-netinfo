/**
 * Copyright (c) Facebook, Inc. and its affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 * @format
 */

import {Platform} from 'react-native';
import DEFAULT_CONFIGURATION from './defaultConfiguration';
import NativeInterface from './nativeInterface';
import State from './state';
import * as Types from './types';

export default class NetInfoManager {
  private _configuration: Types.NetInfoConfiguration;
  private _state: State | null = null;
  private _isRefreshInProgress = false;
  private _refreshQueue: ((state: Types.NetInfoState) => void)[] = [];

  constructor(configuration?: Partial<Types.NetInfoConfiguration>) {
    this._configuration = {
      ...DEFAULT_CONFIGURATION,
      ...configuration,
    };
  }

  private _createState(): State {
    return new State(this._configuration);
  }

  public configure(configuration: Partial<Types.NetInfoConfiguration>): void {
    this._configuration = {
      ...DEFAULT_CONFIGURATION,
      ...configuration,
    };

    if (Platform.OS === 'ios') {
      NativeInterface.configure(configuration);
    }

    if (this._state) {
      this._state.tearDown();
      this._state = this._createState();
    }
  }

  public fetch(requestedInterface?: string): Promise<Types.NetInfoState> {
    if (!this._state) {
      this._state = this._createState();
    }
    return this._state.latest(requestedInterface);
  }

  public refresh(): Promise<Types.NetInfoState> {
    if (!this._state) {
      this._state = this._createState();
    }

    if (this._isRefreshInProgress) {
      return new Promise((resolve) => {
        this._refreshQueue.push(resolve);
      });
    }

    this._isRefreshInProgress = true;

    return this._state
      ._fetchCurrentState()
      .then((result) => {
        this._refreshQueue.forEach((resolve) => resolve(result));
        this._refreshQueue = [];
        return result;
      })
      .finally(() => {
        this._isRefreshInProgress = false;
      });
  }

  public addEventListener(
    listener: Types.NetInfoChangeHandler,
  ): Types.NetInfoSubscription {
    if (!this._state) {
      this._state = this._createState();
    }

    this._state.add(listener);
    return (): void => {
      this._state && this._state.remove(listener);
    };
  }

  public tearDown(): void {
    if (this._state) {
      this._state.tearDown();
      this._state = null;
    }
    this._refreshQueue = [];
    this._isRefreshInProgress = false;
  }

  public get isRefreshInProgress(): boolean {
    return this._isRefreshInProgress;
  }
}
