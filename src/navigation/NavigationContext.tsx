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

export type ScreenName =
  | 'gallery'
  | 'viewer'
  | 'editor'
  | 'videoTrim'
  | 'settings'
  | 'aiSettings'
  | 'themeEditor'
  | 'language'
  | 'share';

export type ScreenParams = Readonly<Record<string, string>>;

interface StackEntry {
  name: ScreenName;
  params: ScreenParams;
}

interface NavigationValue {
  current: ScreenName;
  params: ScreenParams;
  canGoBack: boolean;
  push: (screen: ScreenName, params?: ScreenParams) => void;
  pop: () => void;
}

const NavigationContext = createContext<NavigationValue | null>(null);
const EMPTY: ScreenParams = {};

function sameEntry(a: StackEntry, b: StackEntry): boolean {
  return a.name === b.name && JSON.stringify(a.params) === JSON.stringify(b.params);
}

export function NavigationProvider({ children }: PropsWithChildren): ReactElement {
  const [stack, setStack] = useState<StackEntry[]>([{ name: 'gallery', params: EMPTY }]);

  const push = useCallback((screen: ScreenName, params: ScreenParams = EMPTY): void => {
    setStack((prev) => {
      const entry: StackEntry = { name: screen, params };
      const top = prev[prev.length - 1];
      return top !== undefined && sameEntry(top, entry) ? prev : [...prev, entry];
    });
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

  const value = useMemo<NavigationValue>(() => {
    const top = stack[stack.length - 1] ?? { name: 'gallery' as const, params: EMPTY };
    return { current: top.name, params: top.params, canGoBack, push, pop };
  }, [stack, canGoBack, push, pop]);

  return <NavigationContext.Provider value={value}>{children}</NavigationContext.Provider>;
}

export function useNavigation(): NavigationValue {
  const context = useContext(NavigationContext);
  if (context === null) {
    throw new Error('useNavigation must be used inside NavigationProvider');
  }
  return context;
}

