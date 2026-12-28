import { useState, useEffect, useCallback } from 'react';

function readStorage<T>(key: string, initialValue: T | (() => T)): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw != null && raw !== 'undefined') {
      return JSON.parse(raw) as T;
    }
  } catch (err) {
    console.error('Error parsing JSON from localStorage for key:', key, err);
  }
  return initialValue instanceof Function ? initialValue() : initialValue;
}

export function useLocalStorage<T>(
  key: string | null,
  initialValue: T | (() => T)
): [T, React.Dispatch<React.SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => {
    if (!key) {
      return initialValue instanceof Function ? initialValue() : initialValue;
    }
    return readStorage(key, initialValue);
  });

  useEffect(() => {
    if (!key) {
      setValue(initialValue instanceof Function ? initialValue() : initialValue);
      return;
    }
    setValue(readStorage(key, initialValue));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const setStoredValue: React.Dispatch<React.SetStateAction<T>> = useCallback(
    (action) => {
      setValue((prev) => {
        const nextValue = action instanceof Function ? action(prev) : action;
        if (key) {
          try {
            if (nextValue === undefined) {
              localStorage.removeItem(key);
            } else {
              localStorage.setItem(key, JSON.stringify(nextValue));
            }
          } catch (err) {
            console.error('Failed to save to localStorage for key:', key, err);
          }
        }
        return nextValue;
      });
    },
    [key]
  );

  return [value, setStoredValue];
}
