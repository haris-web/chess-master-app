import { memo } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Redirect, router } from 'expo-router';

import { AppText } from '@/components/common/AppText';
import { BrandMark } from '@/components/common/BrandMark';
import { Icon } from '@/components/common/Icon';
import { Screen } from '@/components/common/Screen';
import { ResumeGameCard } from '@/components/game/ResumeGameCard';
import { homeFeatures, type HomeFeature } from '@/lib/constants/features';
import { useTheme } from '@/lib/theme/theme';
import { elevation, radii, spacing, touchTarget } from '@/lib/theme/tokens';
import { useSettingsStore } from '@/store/settingsStore';
import { gamesPlayed, useStatsStore, winRate } from '@/store/statsStore';

export default function HomeScreen() {
  const onboardingDone = useSettingsStore((s) => s.onboardingDone);
  const { width, height } = useWindowDimensions();
  const { colors } = useTheme();

  if (!onboardingDone) return <Redirect href="/onboarding" />;

  const wide = width > height && width >= 640;
  const [primary, ...rest] = homeFeatures;

  return (
    <Screen scroll testID="home-screen" contentStyle={wide ? styles.wideContent : undefined}>
      <View style={styles.topBar}>
        <View style={styles.brand}>
          <BrandMark size={36} background={colors.primary} foreground={colors.onPrimary} />
          <AppText variant="title" accessibilityRole="header">
            Chess Master
          </AppText>
        </View>
        <Pressable
          onPress={() => router.push('/settings')}
          accessibilityRole="button"
          accessibilityLabel="Settings"
          hitSlop={8}
          style={({ pressed }) => [
            styles.iconButton,
            pressed && { backgroundColor: colors.surfaceAlt },
          ]}
        >
          <Icon name="settings" color={colors.text} />
        </Pressable>
      </View>

      <View style={wide ? styles.columns : undefined}>
        <View style={wide ? styles.column : undefined}>
          <ProfileSummary />
          <ResumeGameCard />
          {primary ? <PrimaryAction feature={primary} /> : null}
        </View>
        <View style={[styles.list, wide && styles.column, { backgroundColor: colors.surface }]}>
          {rest.map((f, i) => (
            <FeatureRow key={f.id} feature={f} last={i === rest.length - 1} />
          ))}
        </View>
      </View>
    </Screen>
  );
}

function ProfileSummary() {
  const { colors } = useTheme();
  const rating = useStatsStore((s) => s.rating);
  const totals = useStatsStore((s) => s.totals);
  const played = gamesPlayed(totals);
  const rate = winRate(totals);

  return (
    <View
      style={styles.profile}
      accessible
      accessibilityLabel={`Local rating ${rating}. ${played} games played. ${totals.wins} wins, ${totals.draws} draws, ${totals.losses} losses.`}
    >
      <View>
        <AppText variant="overline" tone="muted">
          LOCAL RATING
        </AppText>
        <AppText variant="display">{rating}</AppText>
      </View>
      <View style={[styles.divider, { backgroundColor: colors.border }]} />
      <Stat label="Games" value={String(played)} />
      <Stat label="W / D / L" value={`${totals.wins} / ${totals.draws} / ${totals.losses}`} />
      <Stat label="Win rate" value={rate === null ? '—' : `${rate}%`} />
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <AppText variant="heading">{value}</AppText>
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
    </View>
  );
}

function PrimaryAction({ feature }: { feature: HomeFeature }) {
  const { colors } = useTheme();
  const enabled = feature.available;
  return (
    <Pressable
      testID={`home-${feature.id}`}
      onPress={() => router.push(feature.href)}
      disabled={!enabled}
      accessibilityRole="button"
      accessibilityLabel={feature.title}
      accessibilityHint={
        enabled
          ? feature.subtitle
          : `Not available yet. Arrives in phase ${feature.availableInPhase}.`
      }
      accessibilityState={{ disabled: !enabled }}
      style={({ pressed }) => [
        styles.primary,
        {
          backgroundColor: pressed ? colors.primaryPressed : colors.primary,
          opacity: enabled ? 1 : 0.55,
        },
        elevation(2, colors.shadow),
      ]}
    >
      <View style={[styles.primaryIcon, { backgroundColor: 'rgba(255,255,255,0.14)' }]}>
        <Icon name={feature.icon} size={28} color={colors.onPrimary} />
      </View>
      <View style={styles.flex}>
        <AppText variant="title" tone="onPrimary">
          {feature.title}
        </AppText>
        <AppText tone="onPrimary" style={styles.primarySub}>
          {enabled ? feature.subtitle : 'Not available yet'}
        </AppText>
      </View>
      <Icon name="chevron-right" color={colors.onPrimary} />
    </Pressable>
  );
}

const FeatureRow = memo(function FeatureRow({
  feature,
  last,
}: {
  feature: HomeFeature;
  last: boolean;
}) {
  const { colors } = useTheme();
  const enabled = feature.available;
  return (
    <Pressable
      testID={`home-${feature.id}`}
      onPress={() => router.push(feature.href)}
      disabled={!enabled}
      accessibilityRole="button"
      accessibilityLabel={feature.title}
      accessibilityHint={
        enabled
          ? feature.subtitle
          : `Not available yet. Arrives in phase ${feature.availableInPhase}.`
      }
      accessibilityState={{ disabled: !enabled }}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceAlt }]}
    >
      <View
        style={[
          styles.rowIcon,
          { backgroundColor: enabled ? colors.primarySoft : colors.surfaceAlt },
        ]}
      >
        <Icon name={feature.icon} size={22} color={enabled ? colors.primary : colors.textMuted} />
      </View>
      <View
        style={[
          styles.rowBody,
          !last && {
            borderBottomColor: colors.border,
            borderBottomWidth: StyleSheet.hairlineWidth,
          },
        ]}
      >
        <View style={styles.flex}>
          <AppText variant="heading" tone={enabled ? 'default' : 'muted'}>
            {feature.title}
          </AppText>
          <AppText variant="caption" tone="muted">
            {feature.subtitle}
          </AppText>
        </View>
        {enabled ? (
          <Icon name="chevron-right" size={20} color={colors.textMuted} />
        ) : (
          <View style={[styles.chip, { borderColor: colors.border }]}>
            <AppText variant="caption" tone="muted">
              Soon
            </AppText>
          </View>
        )}
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wideContent: { maxWidth: 1100 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  iconButton: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  columns: { flexDirection: 'row', gap: spacing.xl, alignItems: 'flex-start' },
  column: { flex: 1 },
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    paddingVertical: spacing.lg,
  },
  divider: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch' },
  stat: { flex: 1, minWidth: 56 },
  primary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    padding: spacing.lg,
    borderRadius: radii.xl,
    marginBottom: spacing.xl,
    minHeight: 88,
  },
  primaryIcon: {
    width: 52,
    height: 52,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primarySub: { opacity: 0.85 },
  list: { borderRadius: radii.xl, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: spacing.lg, minHeight: 64 },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingRight: spacing.lg,
    marginLeft: spacing.lg,
  },
  chip: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
  },
});
