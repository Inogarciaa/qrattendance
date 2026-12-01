import { Ionicons } from "@expo/vector-icons";
import * as Brightness from "expo-brightness";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  buildStudentQrPayload,
  cancelOrganizerRequest,
  getEvents,
  getOrganizingEvents,
  issueStudentToken,
  requestOrganizerAccess,
} from "../../api/client";
import { Avatar } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { CountdownRing } from "../../components/CountdownRing";
import { StatusBadge } from "../../components/StatusBadge";
import { useApp } from "../../context/AppContext";
import { useQrToken } from "../../hooks/useQrToken";
import { formatClock, formatDateTime, formatEventDate } from "../../lib/format";
import { colors, fonts, radius, shadow, spacing } from "../../theme/tokens";

// Polling interval for live events (30 seconds)
const LIVE_EVENTS_POLL_INTERVAL = 30000;

export default function StudentQrScreen() {
  const { user } = useApp();
  const insets = useSafeAreaInsets();
  const [liveEvents, setLiveEvents] = useState([]);
  const [upcomingEvents, setUpcomingEvents] = useState([]);
  const [grants, setGrants] = useState([]);
  const [eventsError, setEventsError] = useState("");
  const [requestBusyId, setRequestBusyId] = useState("");
  const [requestError, setRequestError] = useState("");

  const { token, secondsLeft, expired, windowSeconds, progress, loading, error, generate } =
    useQrToken({ issue: issueStudentToken, auto: false });
  const previousBrightness = useRef(null);
  const startedRef = useRef(false);
  const hasCode = Boolean(token);
  const pollTimerRef = useRef(null);

  const fetchAndSetEvents = useCallback(async () => {
    try {
      const [events, grantsList] = await Promise.all([getEvents(), getOrganizingEvents()]);
      setLiveEvents(events.filter((event) => event.status === "live"));
      setUpcomingEvents(events.filter((event) => event.status === "upcoming"));
      setGrants(grantsList);
      setEventsError("");
    } catch (err) {
      setEventsError(err?.message || "Could not load events.");
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!startedRef.current) {
        startedRef.current = true;
        generate();
      }

      let active = true;
      fetchAndSetEvents().then(() => {
        if (!active) return;
        // Start polling for live events updates
        pollTimerRef.current = setInterval(() => {
          if (active) fetchAndSetEvents();
        }, LIVE_EVENTS_POLL_INTERVAL);
      });

      return () => {
        active = false;
        if (pollTimerRef.current) {
          clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
      };
    }, [fetchAndSetEvents, generate])
  );

  useFocusEffect(
    useCallback(() => {
      if (!hasCode) return undefined;
      let mounted = true;

      const boost = async () => {
        if (Platform.OS === "web") return;
        try {
          const current = await Brightness.getBrightnessAsync();
          if (mounted) previousBrightness.current = current;
          await Brightness.setBrightnessAsync(1);
        } catch {
          // Ignore unsupported devices
        }
      };

      boost();

      return () => {
        mounted = false;
        if (Platform.OS === "web") return;
        const restore = async () => {
          try {
            if (Platform.OS === "android") {
              await Brightness.restoreSystemBrightnessAsync();
            } else if (previousBrightness.current != null) {
              await Brightness.setBrightnessAsync(previousBrightness.current);
            }
          } catch {
            // Ignore failures
          }
        };
        restore();
      };
    }, [hasCode])
  );

  const refreshLiveEvents = async () => {
    const events = await getEvents();
    setLiveEvents(events.filter((event) => event.live));
  };

  const toggleRequest = async (event) => {
    if (requestBusyId) return;

    setRequestBusyId(event.id);
    setRequestError("");
    try {
      if (event.myRequest?.status === "pending") {
        await cancelOrganizerRequest(event.id);
      } else {
        await requestOrganizerAccess(event.id);
      }
      await refreshLiveEvents();
    } catch (err) {
      setRequestError(err?.message || "Could not update the request.");
    } finally {
      setRequestBusyId("");
    }
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 90 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Figma Hero Rounded Card */}
        <View style={styles.heroBanner}>
          <View style={styles.heroText}>
            <Text style={styles.heroGreeting}>Welcome Back</Text>
            <Text style={styles.heroName} numberOfLines={1}>
              {user?.name || "Student"}
            </Text>
            <Text style={styles.heroMeta} numberOfLines={1}>
              {user?.schoolId}
              {user?.programCode ? ` · ${user.programCode}` : ""}
            </Text>
          </View>
          <View style={styles.heroAvatarWrap}>
            <Avatar name={user?.name} uri={user?.photoUrl} size={46} tone="dark" />
          </View>
        </View>

        {/* QR Code Presentation Card */}
        <Card style={styles.qrCard}>
          {hasCode ? (
            <>
              <View style={styles.qrWrap}>
                <QRCode
                  value={buildStudentQrPayload(token)}
                  size={200}
                  color={colors.text}
                  backgroundColor={colors.white}
                  quietZone={4}
                />
              </View>

              {/* Linear Progress Bar */}
              <View style={styles.timerWrap}>
                <CountdownRing progress={progress} seconds={secondsLeft} />
                <View style={styles.timerTextRow}>
                  <Text style={styles.timerTitle}>
                    {secondsLeft <= 5
                      ? `Expiring in ${secondsLeft}s`
                      : `Expires in ${secondsLeft}s`}
                  </Text>
                  <Pressable
                    onPress={generate}
                    hitSlop={10}
                    disabled={loading}
                    accessibilityLabel="Refresh QR Code"
                    style={({ pressed }) => [styles.refresh, pressed && { opacity: 0.6 }]}
                  >
                    <Ionicons name="refresh" size={16} color={colors.brand} />
                  </Pressable>
                </View>
              </View>

              <Text style={styles.hint}>
                Point this code toward the scanner to record your attendance.
              </Text>
            </>
          ) : (
            <View style={styles.generator}>
              <View style={styles.generatorFrame}>
                <Ionicons name="qr-code-outline" size={56} color={colors.brand} />
              </View>
              <Text style={styles.generatorText}>
                {error
                  ? error
                  : expired
                    ? "Your code expired."
                    : `Codes rotate every ${windowSeconds} seconds for security.`}
              </Text>
              <Button
                label={loading ? "Generating…" : expired ? "Generate again" : "Generate QR"}
                onPress={generate}
                loading={loading}
                style={styles.generatorButton}
              />
            </View>
          )}
        </Card>

        {/* Gatekeeper Access */}
        {grants.length > 0 && (
          <>
            <View style={styles.sectionRow}>
              <Text style={styles.sectionTitle}>Gatekeeper access</Text>
              <Text style={styles.sectionCount}>{grants.length}</Text>
            </View>

            {grants.map((grant) => (
              <Card key={grant.id} style={styles.grantCard}>
                <View style={styles.grantHead}>
                  <View style={styles.grantIcon}>
                    <Ionicons name="shield-checkmark" size={18} color={colors.brand} />
                  </View>
                  <View style={styles.grantBody}>
                    <Text style={styles.grantTitle} numberOfLines={1}>
                      {grant.title}
                    </Text>
                    <Text style={styles.grantMeta} numberOfLines={1}>
                      {grant.venue} · until {formatDateTime(grant.grantExpiresAt)}
                    </Text>
                  </View>
                </View>
                <Button
                  label="Open scanner"
                  variant="soft"
                  size="md"
                  onPress={() => router.push(`/gatekeeper/${grant.id}`)}
                  style={styles.grantButton}
                />
              </Card>
            ))}
          </>
        )}

        {/* Live Events Section */}
        <View style={styles.sectionRow}>
          <Text style={styles.sectionTitle}>Live Events</Text>
          <Text style={styles.sectionCount}>{liveEvents.length}</Text>
        </View>

        {requestError ? (
          <Text style={styles.requestError} accessibilityRole="alert">
            {requestError}
          </Text>
        ) : null}

        {liveEvents.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Ionicons name="calendar-outline" size={20} color={colors.muted} />
            <Text style={styles.emptyText}>
              {eventsError || "No events are open for check-in right now."}
            </Text>
          </Card>
        ) : (
          liveEvents.map((event) => {
            const grant = grants.find((item) => item.id === event.id);
            const pending = event.myRequest?.status === "pending";
            const busy = requestBusyId === event.id;

            return (
              <Card key={event.id} style={styles.liveEvent} padded={false}>
                <View style={styles.liveAccent} />
                <View style={styles.liveBody}>
                  <Text style={styles.liveTitle} numberOfLines={1}>
                    {event.title}
                  </Text>
                  <Text style={styles.liveMeta} numberOfLines={1}>
                    {event.venue} · until {formatClock(event.endTime)}
                  </Text>

                  {grant ? (
                    <Text style={styles.liveNote}>
                      You have gatekeeper access for this event.
                    </Text>
                  ) : (
                    <Pressable
                      onPress={() => toggleRequest(event)}
                      hitSlop={6}
                      disabled={busy}
                      style={({ pressed }) => pressed && { opacity: 0.6 }}
                    >
                      <Text style={styles.liveAction}>
                        {busy
                          ? "Working…"
                          : pending
                            ? "Request sent · tap to cancel"
                            : "Request to organize"}
                      </Text>
                    </Pressable>
                  )}
                </View>
              </Card>
            );
          })
        )}

        {/* Upcoming Events Section */}
        <View style={styles.sectionRow}>
          <Text style={styles.sectionTitle}>Upcoming Events</Text>
          <Text style={styles.sectionCount}>{upcomingEvents.length}</Text>
        </View>

        {upcomingEvents.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Ionicons name="calendar-outline" size={20} color={colors.muted} />
            <Text style={styles.emptyText}>
              {eventsError || "No upcoming events at the moment."}
            </Text>
          </Card>
        ) : (
          upcomingEvents.map((event) => {
            const pending = event.myRequest?.status === "pending";
            const busy = requestBusyId === event.id;

            return (
              <Card key={event.id} style={styles.upcomingEvent} padded={false}>
                <View style={styles.upcomingAccent} />
                <View style={styles.upcomingBody}>
                  <View style={styles.upcomingTopRow}>
                    <Text style={styles.upcomingTitle} numberOfLines={1}>
                      {event.title}
                    </Text>
                    <StatusBadge status="upcoming" />
                  </View>
                  <Text style={styles.upcomingMeta} numberOfLines={1}>
                    {event.venue} · {formatEventDate(event.dateISO)} at {formatClock(event.startTime)}
                  </Text>

                  <Pressable
                    onPress={() => toggleRequest(event)}
                    hitSlop={6}
                    disabled={busy}
                    style={({ pressed }) => pressed && { opacity: 0.6 }}
                  >
                    <Text style={styles.upcomingAction}>
                      {busy
                        ? "Working…"
                        : pending
                          ? "Request sent · tap to cancel"
                          : "Request to organize"}
                    </Text>
                  </Pressable>
                </View>
              </Card>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    paddingHorizontal: spacing.lg,
  },
  heroBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.headerBlue,
    borderRadius: radius.xl,
    paddingVertical: 18,
    paddingHorizontal: 20,
    marginBottom: 16,
    ...shadow.card,
  },
  heroText: {
    flex: 1,
  },
  heroGreeting: {
    fontFamily: fonts.medium,
    fontSize: 11.5,
    color: "rgba(255, 255, 255, 0.75)",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  heroName: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.white,
    marginTop: 2,
  },
  heroMeta: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: "rgba(255, 255, 255, 0.7)",
    marginTop: 2,
  },
  heroAvatarWrap: {
    padding: 3,
    backgroundColor: "rgba(255, 255, 255, 0.2)",
    borderRadius: radius.pill,
  },
  qrCard: {
    padding: 24,
    alignItems: "center",
    borderRadius: radius.xxl,
  },
  qrWrap: {
    padding: 12,
    borderRadius: radius.lg,
    backgroundColor: colors.white,
  },
  timerWrap: {
    width: "100%",
    marginTop: 18,
  },
  timerTextRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 8,
  },
  timerTitle: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.muted,
  },
  refresh: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    backgroundColor: colors.brandSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  hint: {
    alignSelf: "stretch",
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
    textAlign: "center",
    marginTop: 14,
    paddingHorizontal: 8,
  },
  generator: {
    alignItems: "center",
    alignSelf: "stretch",
    paddingVertical: 12,
  },
  generatorFrame: {
    width: 190,
    height: 190,
    borderRadius: radius.xl,
    backgroundColor: colors.surfaceSubtle,
    alignItems: "center",
    justifyContent: "center",
  },
  generatorText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
    textAlign: "center",
    marginTop: 16,
    paddingHorizontal: 12,
  },
  generatorButton: {
    alignSelf: "stretch",
    marginTop: 18,
  },
  sectionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 22,
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 14.5,
    color: colors.text,
  },
  sectionCount: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.muted,
  },
  emptyCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 16,
  },
  emptyText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 12.5,
    lineHeight: 18,
    color: colors.muted,
  },
  liveEvent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    paddingRight: 14,
    paddingLeft: 0,
    marginBottom: 10,
    overflow: "hidden",
  },
  liveAccent: {
    width: 4,
    alignSelf: "stretch",
    backgroundColor: colors.brand,
    borderTopRightRadius: 4,
    borderBottomRightRadius: 4,
  },
  liveBody: {
    flex: 1,
  },
  liveTitle: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.text,
  },
  liveMeta: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  liveNote: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.brand,
    marginTop: 4,
  },
  liveAction: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: colors.brand,
    marginTop: 4,
  },
  requestError: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.red,
    marginBottom: 8,
  },
  grantCard: {
    marginBottom: 10,
  },
  grantHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  grantIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.brandSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  grantBody: {
    flex: 1,
  },
  grantTitle: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.text,
  },
  grantMeta: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  grantButton: {
    marginTop: 12,
  },
  upcomingEvent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    paddingRight: 14,
    paddingLeft: 0,
    marginBottom: 10,
    overflow: "hidden",
  },
  upcomingAccent: {
    width: 4,
    alignSelf: "stretch",
    backgroundColor: colors.amber,
    borderTopRightRadius: 4,
    borderBottomRightRadius: 4,
  },
  upcomingBody: {
    flex: 1,
  },
  upcomingTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  upcomingTitle: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.text,
  },
  upcomingMeta: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  upcomingAction: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: colors.brand,
    marginTop: 4,
  },
});
