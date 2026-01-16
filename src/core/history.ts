
// A generic, immutable history state manager.
import { deepEqual } from '../utils';

export interface History<T> {
  past: T[];
  present: T;
  future: T[];
}

export function getInitialHistory<T>(initialState: T): History<T> {
  return {
    past: [],
    present: initialState,
    future: [],
  };
}

export function pushHistory<T>(history: History<T>, newState: T): History<T> {
  // Use a robust deep equality check to prevent pushing identical states.
  if (deepEqual(history.present, newState)) {
    return history;
  }
  return {
    past: [...history.past, history.present],
    present: newState,
    future: [], // Clear the future when a new action is taken
  };
}

export function undoHistory<T>(history: History<T>): History<T> {
  if (history.past.length === 0) {
    return history;
  }
  const previous = history.past[history.past.length - 1];
  const newPast = history.past.slice(0, history.past.length - 1);
  return {
    past: newPast,
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function redoHistory<T>(history: History<T>): History<T> {
  if (history.future.length === 0) {
    return history;
  }
  const next = history.future[0];
  const newFuture = history.future.slice(1);
  return {
    past: [...history.past, history.present],
    present: next,
    future: newFuture,
  };
}
