import React, { createContext, useCallback, useContext } from "react";
import { SharedValue, useSharedValue } from "react-native-reanimated";

interface TabBarVisibilityContextType {
  handleScroll: (event: any) => void;
  translateY: SharedValue<number>;
  tabBarHeight: number;
  showTabBar: () => void;
}

const TabBarVisibilityContext = createContext<
  TabBarVisibilityContextType | undefined
>(undefined);

const TAB_BAR_HEIGHT = 68;

export function TabBarVisibilityProvider({
  children,
  tabBarHeight = TAB_BAR_HEIGHT,
}: {
  children: React.ReactNode;
  tabBarHeight?: number;
}) {
  // Tab bar stays fixed and never hides on scroll.
  const translateY = useSharedValue(0);

  const showTabBar = useCallback(() => {
    translateY.value = 0;
  }, [translateY]);

  const handleScroll = useCallback(() => {
    // No-op: tab bar is static.
  }, []);

  return (
    <TabBarVisibilityContext.Provider
      value={{ handleScroll, translateY, tabBarHeight, showTabBar }}
    >
      {children}
    </TabBarVisibilityContext.Provider>
  );
}

export function useTabBarVisibility() {
  const context = useContext(TabBarVisibilityContext);
  if (!context) {
    throw new Error(
      "useTabBarVisibility must be used within TabBarVisibilityProvider",
    );
  }
  return context;
}
