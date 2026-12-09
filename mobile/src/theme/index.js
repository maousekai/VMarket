import { createContext, createElement, useContext, useMemo } from 'react'
import { Platform, StyleSheet, useColorScheme } from 'react-native'

// Token mau theo phuong an re-design (docs/mobile-redesign, muc 4.2): giu bang mau Figma "VMarket",
// tach mau gia (price) khoi mau hanh dong (primary), nen man hoi xanh-xam de the trang noi len.
// Cac key cu (primarySoft, surfaceMuted, border, header...) giu lai lam ten goi khac.
export const lightColors = Object.freeze({
  scheme: 'light',
  primary: '#0670CE',
  primaryDark: '#04427F',
  primaryText: '#0559A8', // link, chu tren nen primaryContainer
  primarySoft: '#E9F5FF', // = primaryContainer
  primaryContainer: '#E9F5FF',
  onPrimaryContainer: '#04427F',
  gradient: ['#04427F', '#1073CA'],
  header: '#0670CE',
  onHeader: '#FFFFFF',
  accent: '#F97316',
  price: '#C2410C',
  text: '#111827',
  muted: '#4B5563',
  subtle: '#6B7280',
  border: '#E5E7EB', // = outlineVariant
  outline: '#CBD5E1',
  outlineVariant: '#E5E7EB',
  surface: '#FFFFFF',
  background: '#F4F6F9',
  surfaceMuted: '#EEF2F7', // = surfaceVariant
  surfaceVariant: '#EEF2F7',
  danger: '#B91C1C',
  dangerSoft: '#FEE2E2',
  success: '#15803D',
  successSoft: '#DCFCE7',
  warning: '#B45309',
  warningSoft: '#FEF3C7',
  onPrimary: '#FFFFFF',
  scrim: 'rgba(15,23,42,0.45)',
  star: '#EAB308',
})

/**
 * Theme toi that (review PR 68 lan 4, muc 1.3): moi mau chu / nen deu co cap tuong phan du doc,
 * thay vi de ROM (Flyme, MIUI...) tu ep toi lam badge va tieu de mat chu.
 */
export const darkColors = Object.freeze({
  scheme: 'dark',
  primary: '#3B8FE0',
  primaryDark: '#BFDBFE',
  primaryText: '#7CB8F2',
  primarySoft: '#0F2A47',
  primaryContainer: '#0F2A47',
  onPrimaryContainer: '#BFDBFE',
  gradient: ['#0A2E57', '#0A4F92'],
  header: '#0A4F92',
  onHeader: '#FFFFFF',
  accent: '#F97316',
  price: '#FB923C',
  text: '#F3F4F6',
  muted: '#C7CDD6',
  subtle: '#9CA3AF',
  border: '#334155',
  outline: '#475569',
  outlineVariant: '#334155',
  surface: '#131C2B',
  background: '#0B1220',
  surfaceMuted: '#1C2738',
  surfaceVariant: '#1C2738',
  danger: '#FCA5A5',
  dangerSoft: '#3F1518',
  success: '#86EFAC',
  successSoft: '#0F2F1C',
  warning: '#FCD34D',
  warningSoft: '#3A2A08',
  onPrimary: '#FFFFFF',
  scrim: 'rgba(0,0,0,0.6)',
  star: '#FACC15',
})

/** Mau sang mac dinh (dung cho code ngoai React, vd. thong bao he thong). */
export const colors = lightColors

export const radius = { sm: 8, md: 12, lg: 16, xl: 24, full: 999 }
export const spacing = (n) => n * 4

/**
 * Plus Jakarta Sans nhung luc build qua plugin expo-font (app.json). Android: mot ho "PlusJakartaSans"
 * voi cac file theo do dam nen fontWeight chon dung file; iOS doc ten ho trong file font.
 */
export const fontFamily = Platform.select({
  ios: 'Plus Jakarta Sans',
  android: 'PlusJakartaSans',
  default: undefined,
})

const font = (fontSize, lineHeight, fontWeight) => ({
  fontFamily,
  fontSize,
  lineHeight,
  fontWeight,
})

/** Thang chu theo vai tro Material (muc 4.3). Khong khoa co chu: van theo font scale he thong. */
export const type = {
  headline: font(24, 32, '700'),
  titleLarge: font(20, 28, '700'),
  titleMedium: font(16, 24, '600'),
  bodyLarge: font(16, 24, '400'),
  body: font(14, 20, '400'),
  label: font(14, 20, '600'),
  labelMedium: font(13, 18, '600'),
  caption: font(12, 16, '500'),
  labelSmall: font(12, 16, '600'),
  button: font(15, 20, '600'),
  price: { ...font(16, 24, '700'), fontVariant: ['tabular-nums'] },
  priceLarge: { ...font(22, 30, '700'), fontVariant: ['tabular-nums'] },
  // Ten cu, giu cho cac man chua doi.
  h2: font(24, 32, '700'),
  h3: font(20, 28, '700'),
}

const ThemeContext = createContext(null)

export function ThemeProvider({ children, scheme }) {
  const system = useColorScheme()
  const value = useMemo(() => {
    const dark = (scheme || system) === 'dark'
    return { dark, colors: dark ? darkColors : lightColors }
  }, [scheme, system])
  return createElement(ThemeContext.Provider, { value }, children)
}

/** {dark, colors}; ngoai ThemeProvider (vd. test don le) dung theme sang. */
export function useTheme() {
  return useContext(ThemeContext) || { dark: false, colors: lightColors }
}

/** makeStyles((colors) => ({...})) -> hook tao StyleSheet theo theme hien tai. */
export function makeStyles(factory) {
  return function useStyles() {
    const { colors: palette } = useTheme()
    return useMemo(() => StyleSheet.create(factory(palette)), [palette])
  }
}
