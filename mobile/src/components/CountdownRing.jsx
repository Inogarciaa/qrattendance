import { StyleSheet, View } from "react-native";

import { colors, radius } from "../theme/tokens";

export function CountdownRing({ progress = 1, seconds }) {
  // Figma design uses a horizontal linear progress bar / indicator
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));

  return (
    <View style={styles.container}>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${clamped * 100}%` }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    height: 6,
    width: "100%",
    justifyContent: "center",
  },
  track: {
    height: 6,
    width: "100%",
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.pill,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    backgroundColor: colors.brand,
    borderRadius: radius.pill,
  },
});
