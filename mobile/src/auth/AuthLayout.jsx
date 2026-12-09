import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { StatusBar } from 'expo-status-bar'
import { ArrowLeft } from 'lucide-react-native'
import { BrandMark, GradientFill, IconButton } from '../components/ui'
import { makeStyles, radius, spacing, type, useTheme } from '../theme'

/**
 * Man chao rieng cho dang nhap / dang ky / quen mat khau (muc 5.11): khoi gradient tren co logo +
 * khau hieu, form trang bo 24 troi len de mep gradient. Khong dung chung app bar trong app.
 */
export default function AuthLayout({ title, subtitle, onBack, children }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <StatusBar style="light" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
        <View style={[styles.hero, { paddingTop: insets.top + spacing(onBack ? 1 : 10) }]}>
          <GradientFill />
          {onBack ? (
            <IconButton
              icon={ArrowLeft}
              label="Quay lại"
              color={colors.onHeader}
              onPress={onBack}
            />
          ) : null}
          <View style={styles.brand}>
            <BrandMark size={44} />
            <Text style={styles.brandName}>VMarket</Text>
          </View>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing(8) }]}>
          {children}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.surface },
  scroll: { flexGrow: 1, backgroundColor: colors.surface },
  hero: {
    paddingHorizontal: spacing(5),
    paddingBottom: spacing(12),
    gap: spacing(2),
    overflow: 'hidden',
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: spacing(3), marginBottom: spacing(4) },
  brandName: { ...type.titleLarge, color: colors.onHeader },
  title: { ...type.headline, fontSize: 28, lineHeight: 36, color: colors.onHeader },
  subtitle: { ...type.bodyLarge, color: colors.onHeader, opacity: 0.88 },
  sheet: {
    flexGrow: 1,
    marginTop: -spacing(6),
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing(5),
    paddingTop: spacing(7),
    gap: spacing(4),
  },
}))
