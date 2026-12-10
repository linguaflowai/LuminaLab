import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
  type ReactElement,
} from 'react';
import { BackHandler } from 'react-native';

export type ScreenName = 'home' | 'settings' | 'themeEditor' | 'language';

interface NavigationValue {
  current: ScreenName;
  canGoBack: boolean;
  push: (screen: ScreenName) => void;
  pop: () => void;
}

const NavigationContext = createContext<NavigationValue | null>(null);

export function NavigationProvider({ children }: PropsWithChildren): ReactElement {
  const [stack, setStack] = useState<ScreenName[]>(['home']);

  const push = useCallback((screen: ScreenName): void => {
    setStack((prev) => (prev[prev.length - 1] === screen ? prev : [...prev, screen]));
  }, []);

  const pop = useCallback((): void => {
    setStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  }, []);

  const canGoBack = stack.length > 1;

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (canGoBack) {
        pop();
        return true;
      }
      return false;
    });
    return () => subscription.remove();
  }, [canGoBack, pop]);

  const value = useMemo<NavigationValue>(
    () => ({ current: stack[stack.length - 1] ?? 'home', canGoBack, push, pop }),
    [stack, canGoBack, push, pop],
  );

  return <NavigationContext.Provider value={value}>{children}</NavigationContext.Provider>;
}

export function useNavigation(): NavigationValue {
  const context = useContext(NavigationContext);
  if (context === null) {
    throw new Error('useNavigation must be used inside NavigationProvider');
  }
  return context;
}
