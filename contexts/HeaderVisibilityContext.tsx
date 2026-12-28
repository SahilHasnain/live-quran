import React, { createContext, useCallback, useContext } from "react";
import { SharedValue, useSharedValue } from "react-native-reanimated";

interface HeaderVisibilityContextType {
  handleScroll: (event: any) => void;
  translateY: SharedValue<number>;
  headerHeight: number;
  showHeader: () => void;
}

const HeaderVisibilityContext = createContext<
  HeaderVisibilityContextType | undefined
>(undefined);

const HEADER_HEIGHT = 120;

export function HeaderVisibilityProvider({
  children,
  headerHeight = HEADER_HEIGHT,
}: {
  children: React.ReactNode;
  headerHeight?: number;
}) {
  // Header stays fixed and never hides on scroll.
  const translateY = useSharedValue(0);

  const showHeader = useCallback(() => {
    translateY.value = 0;
  }, [translateY]);

  const handleScroll = useCallback(() => {
    // No-op: header is static.
  }, []);

  return (
    <HeaderVisibilityContext.Provider
      value={{ handleScroll, translateY, headerHeight, showHeader }}
    >
      {children}
    </HeaderVisibilityContext.Provider>
  );
}

export function useHeaderVisibility() {
  const context = useContext(HeaderVisibilityContext);
  if (!context) {
    throw new Error(
      "useHeaderVisibility must be used within HeaderVisibilityProvider",
    );
  }
  return context;
}
