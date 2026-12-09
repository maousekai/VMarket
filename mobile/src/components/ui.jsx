import { forwardRef, useState } from 'react'
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native'
import { router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  ArrowLeft,
  CircleAlert,
  CircleCheck,
  Eye,
  EyeOff,
  Info,
  TriangleAlert,
} from 'lucide-react-native'
import { makeStyles, radius, spacing, type, useTheme } from '../theme'
import bag from '../../assets/vmarket-bag.png'

export * from './blocks'

// Bo component theo phuong an re-design (docs/mobile-redesign, muc 4.6): AppBar trang 56dp thay
// header xanh 120px, NavBar co icon, nut / o nhap / the theo token moi. Mau lay tu theme hien tai.

/** Quay lai man truoc; mo thang tu deep link (khong co lich su) thi ve `fallback`. */
export function goBack(fallback = '/') {
  if (router.canGoBack()) router.back()
  else router.replace(fallback)
}

/** Nut chi co icon, vung cham 48x48, `badge` so hien goc tren phai (99+). */
export function IconButton({
  icon: IconComponent,
  label,
  onPress,
  badge,
  color,
  size = 24,
  disabled,
  style,
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  const count = Number(badge) || 0
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count ? `${label}, ${count}` : label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.iconButton, pressed && styles.iconButtonPressed, style]}
    >
      <IconComponent size={size} color={color || colors.text} strokeWidth={2} />
      {count ? (
        <View style={styles.badgeDot}>
          <Text style={styles.badgeDotText}>{count > 99 ? '99+' : count}</Text>
        </View>
      ) : null}
    </Pressable>
  )
}

/** Logo tui hang tren nen accent (khoi gradient Trang chu, man chao). */
export function BrandMark({ size = 32 }) {
  const styles = useStyles()
  return (
    <View
      style={[styles.logo, { width: size, height: size, borderRadius: size / 4 }]}
      accessibilityIgnoresInvertColors
    >
      <Image source={bag} style={{ width: size * 0.68, height: size * 0.68 }} />
    </View>
  )
}

/**
 * Top app bar 56dp nen surface: Back (khi `back`) · tieu de · toi da 2 icon hanh dong. `large` cho
 * man goc cua tab (titleLarge, khong Back). `back` la chuoi thi dung lam duong ve khi khong co lich su.
 */
export function AppBar({ title, subtitle, back, onBack, actions, large }) {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  return (
    <View style={[styles.appBar, { paddingTop: insets.top }]}>
      <View style={styles.appBarRow}>
        {back ? (
          <IconButton
            icon={ArrowLeft}
            label="Quay lại"
            onPress={onBack || (() => goBack(typeof back === 'string' ? back : '/'))}
          />
        ) : (
          <View style={styles.appBarInset} />
        )}
        <View style={styles.appBarTitle}>
          <Text
            style={large ? styles.appBarTextLarge : styles.appBarText}
            accessibilityRole="header"
            numberOfLines={1}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text style={styles.appBarSubtitle} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {actions ? <View style={styles.appBarActions}>{actions}</View> : null}
      </View>
    </View>
  )
}

/**
 * Khung man hinh: app bar (hoac `header` tu dung, vd. khoi gradient Trang chu) + vung cuon nen
 * background, le 16, khoang cach 12. `scroll` false khi man tu quan ly danh sach (FlatList);
 * `footer` la thanh hanh dong dinh day (ActionBar).
 */
export const Screen = forwardRef(function Screen(
  {
    title,
    subtitle,
    back,
    onBack,
    actions,
    large,
    header,
    children,
    scroll = true,
    refreshing,
    onRefresh,
    footer,
    overlay,
    contentStyle,
  },
  ref,
) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <View style={styles.screen}>
      {header === undefined ? (
        <AppBar
          title={title}
          subtitle={subtitle}
          back={back}
          onBack={onBack}
          actions={actions}
          large={large}
        />
      ) : (
        header
      )}
      {scroll ? (
        <ScrollView
          ref={ref}
          style={styles.viewport}
          contentContainerStyle={[styles.content, contentStyle]}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={Boolean(refreshing)}
                onRefresh={onRefresh}
                tintColor={colors.primary}
                colors={[colors.primary]}
              />
            ) : undefined
          }
        >
          {children}
        </ScrollView>
      ) : (
        <View style={styles.viewport}>{children}</View>
      )}
      {overlay}
      {footer}
    </View>
  )
})

/**
 * Nut: primary (dac), secondary (vien), tonal (nen primaryContainer), danger, text. `icon` la
 * component icon dat truoc chu; `size` lg (52dp, trong ActionBar) / md (48) / sm (40, trong the).
 */
export function Button({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  icon: IconComponent,
  disabled,
  loading,
  style,
  accessibilityLabel,
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  const inactive = disabled || loading
  const tint = {
    primary: colors.onPrimary,
    danger: colors.scheme === 'dark' ? colors.background : colors.onPrimary,
    secondary: colors.primaryText,
    tonal: colors.onPrimaryContainer,
    text: colors.primaryText,
    dangerText: colors.danger,
  }[variant]
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || title}
      accessibilityState={{ disabled: Boolean(inactive), busy: Boolean(loading) }}
      disabled={Boolean(inactive)}
      onPress={inactive ? undefined : onPress}
      style={({ pressed }) => [
        styles.button,
        styles[`button_${size}`],
        styles[`button_${variant}`],
        inactive && styles.buttonDisabled,
        pressed && !inactive && styles.buttonPressed,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={tint} accessibilityLabel={title} />
      ) : (
        <>
          {IconComponent ? <IconComponent size={18} color={tint} strokeWidth={2} /> : null}
          <Text
            style={[styles.buttonText, size === 'sm' && styles.buttonTextSmall, { color: tint }]}
            numberOfLines={1}
          >
            {title}
          </Text>
        </>
      )}
    </Pressable>
  )
}

/** O nhap: nhan + o 48dp; `icon` ben trai; `secure` them nut hien / an mat khau. */
export function Field({ label, error, hint, style, secure, icon: IconComponent, ...props }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const [visible, setVisible] = useState(false)
  const [focused, setFocused] = useState(false)
  return (
    <View style={[styles.field, style]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View style={styles.inputRow}>
        {IconComponent ? (
          <View style={styles.inputIcon} pointerEvents="none">
            <IconComponent size={20} color={colors.subtle} strokeWidth={2} />
          </View>
        ) : null}
        <TextInput
          accessibilityLabel={label || props.placeholder}
          placeholderTextColor={colors.subtle}
          secureTextEntry={secure ? !visible : props.secureTextEntry}
          onFocus={(event) => {
            setFocused(true)
            props.onFocus?.(event)
          }}
          onBlur={(event) => {
            setFocused(false)
            props.onBlur?.(event)
          }}
          style={[
            styles.input,
            focused && styles.inputFocused,
            error && styles.inputError,
            props.multiline && styles.multiline,
            IconComponent && styles.inputWithIcon,
            secure && styles.inputWithToggle,
          ]}
          {...props}
        />
        {secure ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            onPress={() => setVisible((value) => !value)}
            style={styles.toggle}
            hitSlop={8}
          >
            {visible ? (
              <EyeOff size={20} color={colors.muted} strokeWidth={2} />
            ) : (
              <Eye size={20} color={colors.muted} strokeWidth={2} />
            )}
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text style={styles.error}>{error}</Text>
      ) : hint ? (
        <Text style={styles.hint}>{hint}</Text>
      ) : null}
    </View>
  )
}

/**
 * Dong lua chon (phuong thuc thanh toan, dia chi, phuong / xa): co `selected` thi hien nut radio.
 * `description` la dong phu nho ben duoi.
 */
export function Choice({
  label,
  value,
  description,
  onPress,
  selected,
  disabled,
  accessibilityLabel,
}) {
  const styles = useStyles()
  const radio = selected !== undefined
  return (
    <Pressable
      accessibilityRole={onPress ? (radio ? 'radio' : 'button') : undefined}
      accessibilityState={radio ? { selected, checked: selected, disabled } : undefined}
      accessibilityLabel={accessibilityLabel || value}
      onPress={disabled ? undefined : onPress}
      style={[styles.choice, selected && styles.choiceSelected, disabled && styles.buttonDisabled]}
    >
      {radio ? (
        <View style={[styles.radio, selected && styles.radioOn]}>
          {selected ? <View style={styles.radioDot} /> : null}
        </View>
      ) : null}
      <View style={styles.choiceText}>
        {label ? <Text style={styles.choiceLabel}>{label}</Text> : null}
        <Text style={[styles.choiceValue, selected && styles.choiceValueSelected]}>{value}</Text>
        {description ? <Text style={styles.hint}>{description}</Text> : null}
      </View>
    </Pressable>
  )
}

/** The trang bo 12, vien outlineVariant 1px (khong bong); `title` la nhan dau the. */
export function Card({ title, children, style, onPress, accessibilityLabel, flush }) {
  const styles = useStyles()
  const Body = onPress ? Pressable : View
  return (
    <Body
      style={[styles.card, flush && styles.cardFlush, style]}
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel}
    >
      {title ? <Text style={styles.cardTitle}>{title}</Text> : null}
      {children}
    </Body>
  )
}

/** Tieu de nhom dung ngoai the (titleMedium) + hanh dong chu ben phai ("Xem tất cả"). */
export function Section({ title, action, onAction, meta, children, style }) {
  const styles = useStyles()
  return (
    <View style={[styles.section, style]}>
      {title ? (
        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle} accessibilityRole="header">
            {title}
          </Text>
          {action ? (
            <Pressable accessibilityRole="button" onPress={onAction} hitSlop={12}>
              <Text style={styles.sectionAction}>{action}</Text>
            </Pressable>
          ) : null}
          {meta ? <Text style={styles.caption}>{meta}</Text> : null}
        </View>
      ) : null}
      {children}
    </View>
  )
}

/** Cac dong Body trong the. */
export function Lines({ lines, style }) {
  const styles = useStyles()
  const rows = lines.filter((line) => line !== null && line !== undefined && line !== false)
  if (!rows.length) return null
  return (
    <View style={styles.lines}>
      {rows.map((line, index) => (
        <Text key={index} style={[styles.body, style]}>
          {line}
        </Text>
      ))}
    </View>
  )
}

/** Hang "nhan ........ gia tri" (tam tinh, phi giao, tong). */
export function KeyValue({ label, value, strong, tone }) {
  const styles = useStyles()
  return (
    <View style={styles.keyValue}>
      <Text style={[styles.body, styles.muted, strong && styles.keyStrong]}>{label}</Text>
      <Text
        style={[
          styles.body,
          strong && styles.keyStrong,
          tone === 'success' && styles.success,
          tone === 'price' && styles.price,
        ]}
      >
        {value}
      </Text>
    </View>
  )
}

export function Heading({ children, level = 2, style }) {
  const styles = useStyles()
  return (
    <Text style={[level === 2 ? styles.h2 : styles.h3, style]} accessibilityRole="header">
      {children}
    </Text>
  )
}

export function Label({ children, style }) {
  const styles = useStyles()
  return <Text style={[styles.label, style]}>{children}</Text>
}

export function Body({ children, muted, style, numberOfLines }) {
  const styles = useStyles()
  return (
    <Text style={[styles.body, muted && styles.muted, style]} numberOfLines={numberOfLines}>
      {children}
    </Text>
  )
}

export function Caption({ children, style }) {
  const styles = useStyles()
  return <Text style={[styles.caption, style]}>{children}</Text>
}

/** Gia: mau `price` (tach khoi mau hanh dong), so canh deu. */
export function Price({ children, large, style }) {
  const styles = useStyles()
  return <Text style={[large ? styles.priceLarge : styles.priceText, style]}>{children}</Text>
}

const NOTICE_ICONS = {
  info: Info,
  danger: CircleAlert,
  success: CircleCheck,
  warning: TriangleAlert,
}

/** Thong diep trong man (loi, canh bao, thanh cong) co icon, khong chi dua vao mau. */
export function Notice({ children, tone = 'info', action }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const NoticeIcon = NOTICE_ICONS[tone] || Info
  const tint = { info: colors.primaryDark, danger: colors.danger, success: colors.success }[tone]
  return (
    <View
      accessibilityRole={tone === 'danger' ? 'alert' : undefined}
      style={[styles.notice, styles[`notice_${tone}`]]}
    >
      <NoticeIcon size={18} color={tint || colors.warning} strokeWidth={2} />
      <View style={styles.noticeBody}>
        <Text style={[styles.noticeText, styles[`noticeText_${tone}`]]}>{children}</Text>
        {action || null}
      </View>
    </View>
  )
}

export function Loading({ label = 'Đang tải…' }) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={colors.primary} />
      <Text style={styles.hint}>{label}</Text>
    </View>
  )
}

/** Trang thai rong / loi: icon lon trong vong tron + 1 cau + 1 nut. */
export function EmptyState({ icon: IconComponent, title, message, action, tone = 'info' }) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <View style={styles.empty}>
      {IconComponent ? (
        <View style={[styles.emptyIcon, tone === 'danger' && styles.emptyIconDanger]}>
          <IconComponent
            size={32}
            color={tone === 'danger' ? colors.danger : colors.primary}
            strokeWidth={1.75}
          />
        </View>
      ) : null}
      {title ? <Text style={styles.emptyTitle}>{title}</Text> : null}
      {message ? <Text style={styles.emptyMessage}>{message}</Text> : null}
      {action || null}
    </View>
  )
}

/**
 * Navigation bar Material: icon 24 + nhan 12, "pill" sau icon dang chon, badge so. Dung lam `tabBar`
 * cua Tabs (expo-router/js-tabs); icon lay tu `options.tabBarIcon` (component icon).
 */
export function BottomNav({ state, descriptors, navigateToTab, insets }) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <View
      style={[styles.nav, { paddingBottom: spacing(3) + (insets?.bottom || 0) }]}
      accessibilityRole="tablist"
    >
      {state.routes.map((route, index) => {
        const options = descriptors[route.key]?.options || {}
        if (options.href === null) return null
        const active = state.index === index
        const label = options.title || route.name
        const TabIcon = options.tabBarIcon
        const badge = Number(options.tabBarBadge) || 0
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={label}
            onPress={() => navigateToTab(route.key)}
            style={styles.navItem}
          >
            <View style={[styles.navPill, active && styles.navPillActive]}>
              {/* Icon lucide la forwardRef (typeof 'object'), khong phai function. */}
              {TabIcon ? (
                <TabIcon
                  size={24}
                  color={active ? colors.onPrimaryContainer : colors.muted}
                  strokeWidth={active ? 2.25 : 2}
                />
              ) : null}
              {badge ? (
                <View style={[styles.badgeDot, styles.navBadge]}>
                  <Text style={styles.badgeDotText}>{badge > 99 ? '99+' : badge}</Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.navText, active && styles.navTextActive]} numberOfLines={1}>
              {label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  appBar: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.outlineVariant,
  },
  appBarRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing(1),
  },
  appBarInset: { width: spacing(3) },
  appBarTitle: { flex: 1, paddingHorizontal: spacing(1) },
  appBarText: { ...type.titleMedium, color: colors.text },
  appBarTextLarge: { ...type.titleLarge, color: colors.text },
  appBarSubtitle: { ...type.caption, color: colors.muted },
  appBarActions: { flexDirection: 'row', alignItems: 'center' },
  iconButton: {
    width: 48,
    height: 48,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconButtonPressed: { backgroundColor: colors.surfaceVariant },
  badgeDot: {
    position: 'absolute',
    top: 6,
    right: 4,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: colors.danger,
    borderWidth: 2,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeDotText: {
    ...type.labelSmall,
    fontSize: 10,
    lineHeight: 12,
    color: colors.scheme === 'dark' ? colors.background : colors.onPrimary,
  },
  logo: {
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewport: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing(4), gap: spacing(3), paddingBottom: spacing(8) },
  button: {
    flexDirection: 'row',
    gap: spacing(2),
    paddingHorizontal: spacing(5),
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  button_lg: { minHeight: 52 },
  button_md: { minHeight: 48 },
  button_sm: { minHeight: 40, paddingHorizontal: spacing(4) },
  button_primary: { backgroundColor: colors.primary },
  button_secondary: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.outline,
  },
  button_tonal: { backgroundColor: colors.primaryContainer },
  button_danger: { backgroundColor: colors.danger },
  button_text: { paddingHorizontal: spacing(3) },
  button_dangerText: { paddingHorizontal: spacing(3) },
  buttonDisabled: { opacity: 0.45 },
  buttonPressed: { opacity: 0.85 },
  buttonText: { ...type.button, textAlign: 'center', flexShrink: 1 },
  buttonTextSmall: { ...type.label },
  field: { gap: spacing(1.5) },
  label: { ...type.label, color: colors.text },
  inputRow: { justifyContent: 'center' },
  inputIcon: { position: 'absolute', left: spacing(3.5), zIndex: 1 },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.outline,
    borderRadius: radius.md,
    paddingHorizontal: spacing(4),
    ...type.bodyLarge,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  inputFocused: { borderColor: colors.primary, borderWidth: 2, paddingHorizontal: spacing(4) - 1 },
  inputWithIcon: { paddingLeft: spacing(11) },
  inputWithToggle: { paddingRight: 52 },
  toggle: { position: 'absolute', right: spacing(3), padding: spacing(1.5) },
  multiline: { minHeight: 96, paddingTop: spacing(3), textAlignVertical: 'top' },
  inputError: { borderColor: colors.danger },
  error: { color: colors.danger, ...type.caption },
  hint: { color: colors.muted, ...type.caption },
  choice: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: radius.md,
    paddingHorizontal: spacing(4),
    paddingVertical: spacing(3),
    backgroundColor: colors.surface,
  },
  choiceSelected: { borderColor: colors.primary, backgroundColor: colors.primaryContainer },
  choiceText: { flex: 1, gap: 2 },
  choiceLabel: { ...type.caption, color: colors.muted },
  choiceValue: { ...type.body, color: colors.text },
  choiceValueSelected: { fontWeight: '600' },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.outline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { borderColor: colors.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: spacing(4),
    gap: spacing(3),
  },
  cardFlush: { padding: 0, gap: 0, overflow: 'hidden' },
  cardTitle: { ...type.titleMedium, color: colors.text },
  section: { gap: spacing(3), marginTop: spacing(2) },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { ...type.titleMedium, color: colors.text, flex: 1 },
  sectionAction: { ...type.label, color: colors.primaryText },
  lines: { gap: spacing(1) },
  keyValue: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing(3) },
  keyStrong: { ...type.label, color: colors.text },
  success: { color: colors.success, fontWeight: '600' },
  price: { color: colors.price, fontWeight: '700' },
  h2: { ...type.headline, color: colors.text },
  h3: { ...type.titleLarge, color: colors.text },
  body: { ...type.body, color: colors.text },
  muted: { color: colors.muted },
  caption: { ...type.caption, color: colors.muted },
  priceText: { ...type.price, color: colors.price },
  priceLarge: { ...type.priceLarge, color: colors.price },
  notice: {
    flexDirection: 'row',
    gap: spacing(2.5),
    borderRadius: radius.md,
    padding: spacing(3),
    alignItems: 'flex-start',
  },
  noticeBody: { flex: 1, gap: spacing(2) },
  notice_info: { backgroundColor: colors.primaryContainer },
  notice_danger: { backgroundColor: colors.dangerSoft },
  notice_success: { backgroundColor: colors.successSoft },
  notice_warning: { backgroundColor: colors.warningSoft },
  noticeText: { ...type.body },
  noticeText_info: { color: colors.primaryDark },
  noticeText_danger: { color: colors.danger },
  noticeText_success: { color: colors.success },
  noticeText_warning: { color: colors.warning },
  loading: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing(2),
    padding: spacing(6),
  },
  empty: {
    alignItems: 'center',
    gap: spacing(2),
    paddingVertical: spacing(10),
    paddingHorizontal: spacing(6),
  },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing(2),
  },
  emptyIconDanger: { backgroundColor: colors.dangerSoft },
  emptyTitle: { ...type.titleMedium, color: colors.text, textAlign: 'center' },
  emptyMessage: {
    ...type.body,
    color: colors.muted,
    textAlign: 'center',
    marginBottom: spacing(2),
  },
  nav: {
    flexDirection: 'row',
    paddingTop: spacing(3),
    paddingHorizontal: spacing(2),
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderColor: colors.outlineVariant,
  },
  navItem: { flex: 1, minHeight: 56, alignItems: 'center', gap: spacing(1) },
  navPill: {
    width: 64,
    height: 32,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navPillActive: { backgroundColor: colors.primaryContainer },
  navBadge: { top: -2, right: 10 },
  navText: { ...type.labelSmall, color: colors.muted },
  navTextActive: { color: colors.text },
}))
