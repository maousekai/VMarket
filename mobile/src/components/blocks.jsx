import { Fragment, useEffect, useId } from 'react'
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'
import { ChevronRight, ImageOff, Minus, Plus, Star } from 'lucide-react-native'
import { makeStyles, radius, spacing, type, useTheme } from '../theme'

// Khoi giao dien dung chung (muc 4.6 cua phuong an): chip, tab trang thai, bo dem so luong, thanh
// hanh dong dinh day, pill trang thai, "Tuyen giao", bottom sheet, snackbar, skeleton, hang danh sach.
// File nay khong import ui.jsx (ui.jsx re-export no) de tranh vong import.

/** Nen gradient thuong hieu (chi khoi dau Trang chu va man chao), ve bang SVG. */
export function GradientFill({ style }) {
  const { colors } = useTheme()
  const id = `g${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  return (
    <Svg style={[StyleSheet.absoluteFill, style]} preserveAspectRatio="none" pointerEvents="none">
      <Defs>
        <LinearGradient id={id} x1="0.15" y1="0" x2="0.85" y2="1">
          <Stop offset="0" stopColor={colors.gradient[0]} />
          <Stop offset="1" stopColor={colors.gradient[1]} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  )
}

/** Chip 36dp (vung cham 48): bien the, danh muc, bo loc nhanh. */
export function Chip({
  label,
  selected,
  onPress,
  icon: IconComponent,
  disabled,
  accessibilityLabel,
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      accessibilityState={{ selected: Boolean(selected), disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={{ top: 6, bottom: 6 }}
      style={[styles.chip, selected && styles.chipOn, disabled && styles.dim]}
    >
      {IconComponent ? (
        <IconComponent
          size={16}
          color={selected ? colors.onPrimaryContainer : colors.muted}
          strokeWidth={2}
        />
      ) : null}
      <Text style={[styles.chipText, selected && styles.chipTextOn]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  )
}

/** Hang chip cuon ngang, tran le man. */
export function ChipRow({ children, style }) {
  const styles = useStyles()
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={[styles.bleed, style]}
      contentContainerStyle={styles.chipRow}
    >
      {children}
    </ScrollView>
  )
}

/** Tab trang thai cuon ngang co so dem (loc don / chuyen). */
export function SegmentedTabs({ items, value, onChange }) {
  const styles = useStyles()
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.tabs}
      contentContainerStyle={styles.tabsRow}
      accessibilityRole="tablist"
    >
      {items.map((item) => {
        const active = item.key === value
        const label = item.count != null ? `${item.label} ${item.count}` : item.label
        return (
          <Pressable
            key={item.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={label}
            onPress={() => onChange(item.key)}
            style={styles.tab}
          >
            <Text style={[styles.tabText, active && styles.tabTextOn]} numberOfLines={1}>
              {item.label}
              {item.count != null ? <Text style={styles.tabCount}>{` ${item.count}`}</Text> : null}
            </Text>
            <View style={[styles.tabBar, active && styles.tabBarOn]} />
          </Pressable>
        )
      })}
    </ScrollView>
  )
}

/** Bo dem `[−] 2 [+]`: nut 36dp trong vung cham 44, so o giua. */
export function QuantityStepper({ value, min = 1, max = 999, onChange, disabled, label = '' }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const name = label ? ` ${label}` : ''
  const button = (icon, next, a11y, off) => {
    const StepIcon = icon
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${a11y}${name}`}
        accessibilityState={{ disabled: Boolean(disabled || off) }}
        disabled={disabled || off}
        onPress={() => onChange(next)}
        hitSlop={4}
        style={[styles.stepButton, (disabled || off) && styles.dim]}
      >
        <StepIcon size={18} color={colors.text} strokeWidth={2} />
      </Pressable>
    )
  }
  return (
    <View style={styles.stepper}>
      {button(Minus, value - 1, 'Giảm số lượng', value <= min)}
      <Text style={styles.stepValue} accessibilityLabel={`Số lượng${name} ${value}`}>
        {value}
      </Text>
      {button(Plus, value + 1, 'Tăng số lượng', value >= max)}
    </View>
  )
}

/** Thanh hanh dong dinh day (tong tien trai + nut chinh phai), ton trong inset day. */
export function ActionBar({ children, label, value, note }) {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  return (
    <View style={[styles.actionBar, { paddingBottom: spacing(3) + insets.bottom }]}>
      {label || value ? (
        <View style={styles.actionTotal}>
          {label ? <Text style={styles.actionLabel}>{label}</Text> : null}
          {value ? (
            <Text style={styles.actionValue} numberOfLines={1}>
              {value}
            </Text>
          ) : null}
          {note ? <Text style={styles.actionLabel}>{note}</Text> : null}
        </View>
      ) : null}
      <View style={[styles.actionButtons, !(label || value) && styles.actionFull]}>{children}</View>
    </View>
  )
}

const PILL_TONES = ['info', 'success', 'warning', 'danger', 'neutral']

/** Pill trang thai: cham mau + chu (khong chi dua vao mau). */
export function StatusPill({ label, tone = 'info' }) {
  const styles = useStyles()
  const key = PILL_TONES.includes(tone) ? tone : 'info'
  return (
    <View style={[styles.pill, styles[`pill_${key}`]]}>
      <View style={[styles.pillDot, styles[`pillDot_${key}`]]} />
      <Text style={[styles.pillText, styles[`pillText_${key}`]]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  )
}

/** Giu ten cu: Badge = StatusPill. */
export const Badge = StatusPill

/**
 * "Tuyen giao" (dau an rieng, muc 4.1): duong doc noi cac moc. state: done (cham dac), current
 * (cham co vong), todo (cham vien); doan da qua net lien, doan chua toi net dut.
 */
export function RouteTimeline({ steps }) {
  const styles = useStyles()
  return (
    <View>
      {steps.map((step, index) => {
        const last = index === steps.length - 1
        const nextDone = steps[index + 1] && steps[index + 1].state !== 'todo'
        return (
          <View key={step.key || index} style={styles.routeRow}>
            <View style={styles.routeRail}>
              <View
                style={[
                  styles.routeDot,
                  step.state === 'done' && styles.routeDotDone,
                  step.state === 'current' && styles.routeDotCurrent,
                ]}
              />
              {!last ? (
                <View
                  style={[styles.routeLine, nextDone ? styles.routeLineDone : styles.routeLineTodo]}
                />
              ) : null}
            </View>
            <View style={[styles.routeBody, !last && styles.routeBodyGap]}>
              <View style={styles.routeHead}>
                <Text
                  style={[styles.routeTitle, step.state === 'todo' && styles.routeTitleTodo]}
                  numberOfLines={2}
                >
                  {step.title}
                </Text>
                {step.meta ? <Text style={styles.routeMeta}>{step.meta}</Text> : null}
              </View>
              {step.subtitle ? <Text style={styles.routeSubtitle}>{step.subtitle}</Text> : null}
              {step.children || null}
            </View>
          </View>
        )
      })}
    </View>
  )
}

/** Tien trinh ngang 4 moc (Da dat -> Shop xac nhan -> Dang giao -> Da nhan). `current` -1 = huy. */
export function ProgressSteps({ labels, current }) {
  const styles = useStyles()
  return (
    <View
      style={styles.progress}
      accessibilityLabel={`Bước ${current + 1}/${labels.length}: ${labels[current] || ''}`}
    >
      {labels.map((label, index) => (
        <Fragment key={label}>
          <View style={styles.progressStep}>
            <View
              style={[
                styles.progressDot,
                index <= current && styles.progressDotDone,
                index === current && styles.routeDotCurrent,
              ]}
            />
            <Text
              style={[styles.progressLabel, index <= current && styles.progressLabelDone]}
              numberOfLines={2}
            >
              {label}
            </Text>
          </View>
          {index < labels.length - 1 ? (
            <View style={[styles.progressLine, index < current && styles.routeLineDone]} />
          ) : null}
        </Fragment>
      ))}
    </View>
  )
}

/** Avatar chu cai dau (shop, shipper, nguoi dung). */
export function Avatar({ name, size = 40, tone = 'primary', uri }) {
  const styles = useStyles()
  if (/^https?:\/\//i.test(uri || ''))
    return (
      <Image
        source={{ uri }}
        style={{ width: size, height: size, borderRadius: size / 2 }}
        accessibilityIgnoresInvertColors
      />
    )
  const letters =
    String(name || '?')
      .trim()
      .split(/\s+/)
      .slice(-2)
      .map((word) => word[0])
      .join('')
      .toUpperCase() || '?'
  return (
    <View
      style={[
        styles.avatar,
        tone === 'accent' && styles.avatarAccent,
        { width: size, height: size, borderRadius: size / 2 },
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Text
        style={[
          styles.avatarText,
          tone === 'accent' && styles.avatarTextAccent,
          { fontSize: size * 0.38 },
        ]}
      >
        {letters.slice(0, 2)}
      </Text>
    </View>
  )
}

/** Anh san pham vuong / chu nhat, nen surfaceVariant khi chua co anh. */
export function Thumb({ uri, size, style, label }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const box = size ? { width: size, height: size } : null
  return uri ? (
    <Image
      source={{ uri }}
      style={[styles.thumb, box, style]}
      accessibilityIgnoresInvertColors
      accessibilityLabel={label}
    />
  ) : (
    <View style={[styles.thumb, styles.thumbEmpty, box, style]}>
      <ImageOff size={size && size < 72 ? 18 : 28} color={colors.subtle} strokeWidth={1.5} />
    </View>
  )
}

/** Diem danh gia "★ 4,8 (126)". */
export function Rating({ value, count }) {
  const styles = useStyles()
  const { colors } = useTheme()
  if (!count) return <Text style={styles.meta}>Chưa có đánh giá</Text>
  return (
    <View style={styles.rating}>
      <Star size={14} color={colors.star} fill={colors.star} strokeWidth={0} />
      <Text style={styles.meta}>
        {`${Number(value || 0)
          .toFixed(1)
          .replace('.', ',')} (${count})`}
      </Text>
    </View>
  )
}

/** Hang danh sach: icon trai · tieu de / phu de · gia tri / chevron phai. */
export function ListRow({
  icon: IconComponent,
  title,
  subtitle,
  value,
  onPress,
  chevron = Boolean(onPress),
  danger,
  right,
  accessibilityLabel,
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  const Body = onPress ? Pressable : View
  return (
    <Body
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel || title}
      onPress={onPress}
      style={onPress ? ({ pressed }) => [styles.row, pressed && styles.rowPressed] : styles.row}
    >
      {IconComponent ? (
        <View style={[styles.rowIcon, danger && styles.rowIconDanger]}>
          <IconComponent
            size={20}
            color={danger ? colors.danger : colors.primary}
            strokeWidth={2}
          />
        </View>
      ) : null}
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, danger && styles.rowDanger]} numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.rowSubtitle} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value ? <Text style={styles.rowValue}>{value}</Text> : null}
      {right || null}
      {chevron ? <ChevronRight size={20} color={colors.subtle} strokeWidth={2} /> : null}
    </Body>
  )
}

/** Nhom ListRow trong mot the, co duong chia giua cac hang. */
export function ListGroup({ children, style }) {
  const styles = useStyles()
  const rows = (Array.isArray(children) ? children.flat() : [children]).filter(Boolean)
  return (
    <View style={[styles.group, style]}>
      {rows.map((child, index) => (
        <Fragment key={child.key ?? index}>
          {index ? <View style={styles.divider} /> : null}
          {child}
        </Fragment>
      ))}
    </View>
  )
}

export function Divider({ inset }) {
  const styles = useStyles()
  return <View style={[styles.divider, inset === false && styles.dividerFull]} />
}

/** Bottom sheet dung chung: loc, chon dia chi, xac nhan COD, ly do that bai. */
export function BottomSheet({ visible = true, onClose, title, children, footer }) {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  return (
    <Modal transparent animationType="slide" visible={visible} onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Đóng"
        />
        <View style={styles.sheet} accessibilityViewIsModal>
          <View style={styles.sheetHandle} />
          {title ? (
            <Text style={styles.sheetTitle} accessibilityRole="header">
              {title}
            </Text>
          ) : null}
          {/* handled: bam nut khi ban phim dang mo thi nut nhan luon, khong chi dong ban phim. */}
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetBody}>
            {children}
          </ScrollView>
          {footer ? (
            <View style={[styles.sheetFooter, { paddingBottom: spacing(3) + insets.bottom }]}>
              {footer}
            </View>
          ) : (
            <View style={{ height: insets.bottom }} />
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

/** Snackbar o day man (tren ActionBar), co mot hanh dong; tu an sau 4 giay. */
export function Snackbar({ message, action, onAction, onDismiss, bottom = spacing(4) }) {
  const styles = useStyles()
  useEffect(() => {
    if (!message || !onDismiss) return undefined
    const timer = setTimeout(onDismiss, 4000)
    return () => clearTimeout(timer)
  }, [message, onDismiss])
  if (!message) return null
  return (
    <View style={[styles.snackbar, { bottom }]} accessibilityLiveRegion="polite">
      <Text style={styles.snackbarText}>{message}</Text>
      {action ? (
        <Pressable accessibilityRole="button" onPress={onAction} hitSlop={12}>
          <Text style={styles.snackbarAction}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  )
}

/** Khoi xam giu cho khi dang tai (thay spinner giua trang). */
export function Skeleton({ width = '100%', height = 16, rounded, style }) {
  const styles = useStyles()
  return (
    <View
      style={[styles.skeleton, { width, height }, rounded && { borderRadius: radius.full }, style]}
      accessibilityElementsHidden
    />
  )
}

const useStyles = makeStyles((colors) => ({
  dim: { opacity: 0.4 },
  bleed: { marginHorizontal: -spacing(4), flexGrow: 0 },
  chipRow: { paddingHorizontal: spacing(4), gap: spacing(2) },
  chip: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(1.5),
    paddingHorizontal: spacing(3.5),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.outline,
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: colors.primaryContainer, borderColor: colors.primaryContainer },
  chipText: { ...type.labelMedium, color: colors.muted },
  chipTextOn: { color: colors.onPrimaryContainer },
  tabs: {
    flexGrow: 0,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.outlineVariant,
  },
  tabsRow: { paddingHorizontal: spacing(2) },
  tab: { minHeight: 48, paddingHorizontal: spacing(3), justifyContent: 'flex-end' },
  tabText: { ...type.label, color: colors.muted, paddingBottom: spacing(2.5) },
  tabTextOn: { color: colors.primaryText },
  tabCount: { ...type.labelSmall },
  tabBar: { height: 3, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  tabBarOn: { backgroundColor: colors.primary },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceVariant,
    borderRadius: radius.full,
    padding: 2,
  },
  stepButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepValue: {
    ...type.label,
    minWidth: 32,
    textAlign: 'center',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  actionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    paddingTop: spacing(3),
    paddingHorizontal: spacing(4),
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.outlineVariant,
  },
  actionTotal: { flex: 1, minWidth: 0 },
  actionLabel: { ...type.caption, color: colors.muted },
  actionValue: { ...type.priceLarge, color: colors.price },
  actionButtons: { flexDirection: 'row', gap: spacing(2), flexShrink: 0 },
  actionFull: { flex: 1 },
  pill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(1.5),
    borderRadius: radius.full,
    paddingHorizontal: spacing(2.5),
    paddingVertical: spacing(1),
  },
  pill_info: { backgroundColor: colors.primaryContainer },
  pill_success: { backgroundColor: colors.successSoft },
  pill_warning: { backgroundColor: colors.warningSoft },
  pill_danger: { backgroundColor: colors.dangerSoft },
  pill_neutral: { backgroundColor: colors.surfaceVariant },
  pillDot: { width: 6, height: 6, borderRadius: 3 },
  pillDot_info: { backgroundColor: colors.primary },
  pillDot_success: { backgroundColor: colors.success },
  pillDot_warning: { backgroundColor: colors.warning },
  pillDot_danger: { backgroundColor: colors.danger },
  pillDot_neutral: { backgroundColor: colors.subtle },
  pillText: { ...type.labelSmall },
  pillText_info: { color: colors.primaryDark },
  pillText_success: { color: colors.success },
  pillText_warning: { color: colors.warning },
  pillText_danger: { color: colors.danger },
  pillText_neutral: { color: colors.muted },
  routeRow: { flexDirection: 'row', gap: spacing(3) },
  routeRail: { width: 16, alignItems: 'center' },
  routeDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginTop: 4,
    borderWidth: 2,
    borderColor: colors.outline,
    backgroundColor: colors.surface,
  },
  routeDotDone: { backgroundColor: colors.primary, borderColor: colors.primary },
  routeDotCurrent: {
    backgroundColor: colors.primary,
    borderColor: colors.primaryContainer,
    borderWidth: 4,
    width: 16,
    height: 16,
    borderRadius: 8,
    marginTop: 2,
  },
  routeLine: { flex: 1, width: 0, marginVertical: 2 },
  routeLineDone: { borderLeftWidth: 2, borderColor: colors.primary },
  routeLineTodo: { borderLeftWidth: 2, borderColor: colors.outline, borderStyle: 'dashed' },
  routeBody: { flex: 1, gap: spacing(1) },
  routeBodyGap: { paddingBottom: spacing(5) },
  routeHead: { flexDirection: 'row', gap: spacing(2), alignItems: 'baseline' },
  routeTitle: { ...type.label, color: colors.text, flex: 1 },
  routeTitleTodo: { color: colors.muted, fontWeight: '500' },
  routeMeta: { ...type.caption, color: colors.muted },
  routeSubtitle: { ...type.body, color: colors.muted },
  progress: { flexDirection: 'row', alignItems: 'flex-start' },
  progressStep: { width: 64, alignItems: 'center', gap: spacing(1.5) },
  progressDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginTop: 2,
    borderWidth: 2,
    borderColor: colors.outline,
    backgroundColor: colors.surface,
  },
  progressDotDone: { backgroundColor: colors.primary, borderColor: colors.primary },
  progressLabel: { ...type.caption, color: colors.muted, textAlign: 'center' },
  progressLabelDone: { color: colors.text, fontWeight: '600' },
  progressLine: {
    flex: 1,
    height: 0,
    marginTop: 9,
    marginHorizontal: -spacing(4),
    borderTopWidth: 2,
    borderColor: colors.outline,
  },
  avatar: {
    backgroundColor: colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarAccent: { backgroundColor: colors.warningSoft },
  avatarText: {
    fontFamily: type.label.fontFamily,
    fontWeight: '700',
    color: colors.onPrimaryContainer,
  },
  avatarTextAccent: { color: colors.warning },
  thumb: { borderRadius: radius.sm, backgroundColor: colors.surfaceVariant },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  rating: { flexDirection: 'row', alignItems: 'center', gap: spacing(1) },
  meta: { ...type.caption, color: colors.muted },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    paddingHorizontal: spacing(4),
    paddingVertical: spacing(3),
  },
  rowPressed: { backgroundColor: colors.surfaceVariant },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowIconDanger: { backgroundColor: colors.dangerSoft },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { ...type.bodyLarge, fontSize: 15, color: colors.text },
  rowDanger: { color: colors.danger, fontWeight: '600' },
  rowSubtitle: { ...type.caption, color: colors.muted },
  rowValue: { ...type.label, color: colors.muted },
  group: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    overflow: 'hidden',
  },
  divider: { height: 1, backgroundColor: colors.outlineVariant, marginLeft: spacing(4) },
  dividerFull: { marginLeft: 0 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    maxHeight: '92%',
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 32,
    height: 4,
    borderRadius: 2,
    marginTop: spacing(3),
    backgroundColor: colors.outline,
  },
  sheetTitle: {
    ...type.titleMedium,
    color: colors.text,
    paddingHorizontal: spacing(5),
    paddingTop: spacing(4),
  },
  sheetBody: { gap: spacing(3), padding: spacing(5), paddingTop: spacing(3) },
  sheetFooter: {
    gap: spacing(2),
    paddingHorizontal: spacing(5),
    paddingTop: spacing(3),
    borderTopWidth: 1,
    borderTopColor: colors.outlineVariant,
  },
  snackbar: {
    position: 'absolute',
    left: spacing(4),
    right: spacing(4),
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    paddingHorizontal: spacing(4),
    paddingVertical: spacing(3),
    borderRadius: radius.sm,
    backgroundColor: colors.scheme === 'dark' ? '#E5E7EB' : '#1F2937',
  },
  snackbarText: {
    ...type.body,
    flex: 1,
    color: colors.scheme === 'dark' ? '#111827' : '#F9FAFB',
  },
  snackbarAction: {
    ...type.label,
    color: colors.scheme === 'dark' ? '#0559A8' : '#93C5FD',
  },
  skeleton: { borderRadius: radius.sm, backgroundColor: colors.surfaceVariant },
}))
