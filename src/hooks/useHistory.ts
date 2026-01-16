
import { useState, useCallback } from 'react';
import { History, getInitialHistory, pushHistory, undoHistory, redoHistory } from '../core/history';

// FIX: Define a SetStateAction type to allow functional updates, which fixes a type error in App.tsx.
export type SetStateAction<T> = T | ((prevState: T) => T);

export type HistoryManager<T> = {
  state: T;
  // FIX: Update setState to accept the new SetStateAction type.
  setState: (newState: SetStateAction<T>, replace?: boolean) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
};

export function useHistory<T>(initialState: T): HistoryManager<T> {
  const [history, setHistory] = useState<History<T>>(() => getInitialHistory(initialState));

  // FIX: Update the implementation of setState to handle both direct state objects and functional updates.
  const setState = useCallback((newStateOrFn: SetStateAction<T>, replace = false) => {
    if (replace) {
      // The function form of setState doesn't apply when replacing the entire history.
      // We'll assume `replace` is only used with a direct state object.
      if (typeof newStateOrFn !== 'function') {
        setHistory(getInitialHistory(newStateOrFn as T));
      }
    } else {
      setHistory(currentHistory => {
        const newState =
          typeof newStateOrFn === 'function'
            ? (newStateOrFn as (prevState: T) => T)(currentHistory.present)
            : newStateOrFn;
        return pushHistory(currentHistory, newState);
      });
    }
  }, []);

  const undo = useCallback(() => {
    setHistory(undoHistory);
  }, []);

  const redo = useCallback(() => {
    setHistory(redoHistory);
  }, []);

  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;

  return {
    state: history.present,
    setState,
    undo,
    redo,
    canUndo,
    canRedo,
  };
}
