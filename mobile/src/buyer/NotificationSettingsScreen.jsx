import { useCallback, useState } from 'react'
import { Switch } from 'react-native'
import { useFocusEffect } from 'expo-router'
import { getApiError } from '../api/client'
import { getNotificationPreferences, updateNotificationPreferences } from '../api/shopApi'
import { Button, ListGroup, ListRow, Loading, Notice, Screen } from '../components/ui'
import { useTheme } from '../theme'

// Nguoi mua chi nhan nhom don hang va thanh toan; SHOP la cua nguoi ban, SUPPORT gan voi phieu ho tro
// ma mobile khong lam.
const BUYER_CATEGORIES = {
  ORDER: 'Email khi đặt, huỷ, giao và trả hàng',
  PAYMENT: 'Email khi thanh toán và hoàn tiền',
}

/** Cai dat thong bao (mockup 41): bat/tat email theo nhom, GET/PUT /api/notifications/preferences. */
export default function NotificationSettingsScreen() {
  const { colors } = useTheme()
  const [categories, setCategories] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState('')

  const load = useCallback(() => {
    setError('')
    return getNotificationPreferences()
      .then((data) =>
        setCategories((data?.categories || []).filter((item) => item.key in BUYER_CATEGORIES)),
      )
      .catch((failure) => setError(getApiError(failure).message))
  }, [])

  useFocusEffect(
    useCallback(() => {
      load()
    }, [load]),
  )

  async function toggle(item, email) {
    setSaving(item.key)
    setError('')
    const apply = (value) =>
      setCategories((list) =>
        list.map((entry) => (entry.key === item.key ? { ...entry, email: value } : entry)),
      )
    apply(email)
    try {
      await updateNotificationPreferences([{ key: item.key, email, push: item.push }])
    } catch (failure) {
      apply(item.email)
      setError(`Chưa lưu được. ${getApiError(failure).message}`)
    } finally {
      setSaving('')
    }
  }

  return (
    <Screen title="Cài đặt thông báo" back="/account">
      <Notice>
        Thông báo trong ứng dụng luôn được lưu. Công tắc dưới đây bật hoặc tắt email gửi kèm.
      </Notice>
      {error ? (
        <Notice
          tone="danger"
          action={
            categories ? null : (
              <Button title="Thử lại" size="sm" variant="secondary" onPress={load} />
            )
          }
        >
          {error}
        </Notice>
      ) : null}
      {!categories && !error ? <Loading /> : null}
      {categories?.length ? (
        <ListGroup>
          {categories.map((item) => (
            <ListRow
              key={item.key}
              title={item.label}
              subtitle={BUYER_CATEGORIES[item.key]}
              right={
                <Switch
                  accessibilityLabel={`Email ${item.label}`}
                  value={item.email}
                  disabled={saving === item.key}
                  onValueChange={(value) => toggle(item, value)}
                  trackColor={{ true: colors.primary }}
                />
              }
            />
          ))}
        </ListGroup>
      ) : null}
    </Screen>
  )
}
