import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';

const AccessibilityContext = createContext();

export const AccessibilityProvider = ({ children }) => {
  const [textSize, setTextSize] = useState('m'); // 's', 'm', 'l'
  const [letterSpacing, setLetterSpacing] = useState('normal'); // 'tight', 'normal', 'wide', 'wider'

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('text-size-s', 'text-size-m', 'text-size-l');
    root.classList.add(`text-size-${textSize}`);
  }, [textSize]);

  useEffect(() => {
    const body = document.body;
    body.classList.remove('letter-spacing-tight', 'letter-spacing-normal', 'letter-spacing-wide', 'letter-spacing-wider');
    body.classList.add(`letter-spacing-${letterSpacing}`);
  }, [letterSpacing]);

  const cycleLetterSpacing = useCallback((direction) => {
    const levels = ['tight', 'normal', 'wide', 'wider'];
    setLetterSpacing((prev) => {
      const currentIndex = levels.indexOf(prev);
      if (direction === 'increase' && currentIndex < levels.length - 1) {
        return levels[currentIndex + 1];
      }
      if (direction === 'decrease' && currentIndex > 0) {
        return levels[currentIndex - 1];
      }
      return prev;
    });
  }, []);

  const value = useMemo(() => ({
    textSize,
    setTextSize,
    letterSpacing,
    cycleLetterSpacing
  }), [textSize, letterSpacing, cycleLetterSpacing]);

  return (
    <AccessibilityContext.Provider value={value}>
      {children}
    </AccessibilityContext.Provider>
  );
};

export const useAccessibility = () => useContext(AccessibilityContext);
