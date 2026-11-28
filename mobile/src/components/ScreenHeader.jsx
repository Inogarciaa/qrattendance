import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors, fonts, radius, spacing } from "../theme/tokens";

export function ScreenHeader({
  title,
  subtitle,
  canGoBack = false,
  onBack,
  right,
  tone = "surface",
  children,
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const isDark = tone === "navy";

  const handleBack = () => {
    if (onBack) return onBack();
    if (router.canGoBack()) router.back();
  };

  return (
    <View
      style={[
        styles.wrap,
        isDark ? styles.wrapNavy : styles.wrapSurface,
        { paddingTop: insets.top + spacing.sm },
      ]}
    >
      <View style={styles.topRow}>
        {canGoBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={handleBack}
            hitSlop={10}
            style={({ pressed }) => [
              styles.back,
              isDark ? styles.backNavy : styles.backSurface,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons
              name="chevron-back"
              size={18}
              color={isDark ? colors.white : colors.text}
            />
          </Pressable>
        ) : null}

        <View style={styles.titleArea}>
          <Text
            style={[styles.title, isDark ? styles.titleNavy : styles.titleSurface]}
            numberOfLines={1}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text
              style={[
                styles.subtitle,
                isDark ? styles.subtitleNavy : styles.subtitleSurface,
              ]}
              numberOfLines={1}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>

        {right ? <View style={styles.right}>{right}</View> : <View style={styles.spacer} />}
      </View>

      {children ? <View style={styles.children}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  wrapNavy: {
    backgroundColor: colors.headerBlue,
  },
  wrapSurface: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: 40,
  },
  back: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  backNavy: {
    backgroundColor: "rgba(255, 255, 255, 0.15)",
  },
  backSurface: {
    backgroundColor: colors.surfaceSubtle,
  },
  pressed: {
    opacity: 0.7,
  },
  titleArea: {
    flex: 1,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 20,
    letterSpacing: -0.4,
  },
  titleNavy: {
    color: colors.white,
  },
  titleSurface: {
    color: colors.text,
  },
  subtitle: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 2,
  },
  subtitleNavy: {
    color: "rgba(255, 255, 255, 0.75)",
  },
  subtitleSurface: {
    color: colors.muted,
  },
  right: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  spacer: {
    width: 4,
  },
  children: {
    marginTop: spacing.sm,
  },
});
