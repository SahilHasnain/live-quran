import { colors } from "@/constants/theme";
import { useTabBarVisibility } from "@/contexts/TabBarVisibilityContext";
import { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import React from "react";
import { Platform, Text, TouchableOpacity, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export function AnimatedTabBar({
  state,
  descriptors,
  navigation,
}: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { translateY } = useTabBarVisibility();
  const TAB_BAR_HEIGHT = 56;
  const lastVisibleRouteKeyRef = React.useRef<string | null>(null);
  const currentRoute = state.routes[state.index];
  const isOnPlayerScreen = currentRoute?.name === "player";

  if (!isOnPlayerScreen && currentRoute) {
    lastVisibleRouteKeyRef.current = currentRoute.key;
  }

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          flexDirection: "row",
          backgroundColor: colors.background.primary,
          borderTopColor: "rgba(38, 29, 14, 0.09)",
          borderTopWidth: 1,
          height: TAB_BAR_HEIGHT + insets.bottom,
          paddingBottom: insets.bottom + 4,
          ...Platform.select({
            ios: {
              shadowColor: "#17130b",
              shadowOffset: { width: 0, height: -1 },
              shadowOpacity: 0.08,
              shadowRadius: 2,
            },
            android: {
              elevation: 8,
            },
          }),
        },
        animatedStyle,
      ]}
    >
      {state.routes
        .map((route, routeIndex) => ({ route, routeIndex }))
        .filter(({ route }) => {
          const { options } = descriptors[route.key];
          return Boolean(options.tabBarIcon);
        })
        .map(({ route, routeIndex }) => {
          const { options } = descriptors[route.key];
          const label =
            options.tabBarLabel !== undefined
              ? options.tabBarLabel
              : options.title !== undefined
                ? options.title
                : route.name;

          const isCurrentRoute = state.index === routeIndex;
          const isFocused = isOnPlayerScreen
            ? route.key === lastVisibleRouteKeyRef.current
            : isCurrentRoute;

          const onPress = () => {
            const event = navigation.emit({
              type: "tabPress",
              target: route.key,
              canPreventDefault: true,
            });

            if (!isCurrentRoute && !event.defaultPrevented) {
              navigation.navigate(route.name, route.params);
            }
          };

          const icon = options.tabBarIcon
            ? options.tabBarIcon({
                focused: isFocused,
                color: isFocused ? colors.primary.DEFAULT : colors.text.muted,
                size: 24,
              })
            : null;

          return (
            <TouchableOpacity
              key={route.key}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={options.tabBarAccessibilityLabel}
              onPress={onPress}
              style={{
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
                paddingTop: 8,
              }}
            >
              <View style={{ alignItems: "center" }}>
                {icon}
                <Text
                  style={{
                    color: isFocused
                      ? colors.primary.DEFAULT
                      : colors.text.muted,
                    fontSize: 11,
                    fontWeight: "600",
                    marginTop: 4,
                  }}
                >
                  {typeof label === "string" ? label : ""}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
    </Animated.View>
  );
}
