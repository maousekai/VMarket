import { Text, View } from 'react-native'
import { Check, Circle } from 'lucide-react-native'
import { makeStyles, spacing, type, useTheme } from '../theme'

/** Cung chinh sach voi backend (RegisterRequest / ChangePasswordRequest) va PasswordChecklist cua web. */
export const passwordRequirements = (password = '') => [
  { key: 'length', label: 'Từ 8 đến 32 ký tự', met: password.length >= 8 && password.length <= 32 },
  { key: 'uppercase', label: 'Có ít nhất 1 chữ hoa', met: /[A-Z]/.test(password) },
  { key: 'digit', label: 'Có ít nhất 1 chữ số', met: /\d/.test(password) },
  { key: 'special', label: 'Có ít nhất 1 ký tự đặc biệt', met: /[^A-Za-z0-9]/.test(password) },
]

export const isPasswordValid = (password) =>
  passwordRequirements(password).every((rule) => rule.met)

/** Danh sach dieu kien cap nhat khi go, dat ngay duoi o mat khau moi. */
export default function PasswordChecklist({ password }) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <View style={styles.list} accessibilityLabel="Yêu cầu mật khẩu">
      {passwordRequirements(password).map(({ key, label, met }) => {
        const Icon = met ? Check : Circle
        return (
          <View
            key={key}
            style={styles.row}
            accessible
            accessibilityLabel={`${label}, ${met ? 'đã đạt' : 'chưa đạt'}`}
          >
            <Icon size={14} color={met ? colors.success : colors.subtle} strokeWidth={2.5} />
            <Text style={[styles.text, met && styles.met]}>{label}</Text>
          </View>
        )
      })}
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  list: { gap: spacing(1), marginTop: -spacing(1) },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing(2) },
  text: { ...type.caption, color: colors.muted },
  met: { color: colors.success },
}))
