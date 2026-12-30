import {useSyncExternalStore} from 'react';
import type {Store} from '../lib/store.ts';

export const useStore = <T,>({subscribe, get}: Store<T>): T => useSyncExternalStore(subscribe, get);
