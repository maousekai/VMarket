import { useEffect, useState } from 'react'
import { router } from 'expo-router'
import { getApiError } from '../api/client'
import { useAuth } from '../auth/AuthProvider'
import { Lock, Mail } from 'lucide-react-native'
import AuthLayout from '../auth/AuthLayout'
import { Button, Field, Notice } from '../components/ui'

/**
 * Dang nhap (muc 5.11, man chao rieng). Dang nhap Google duoc luoc bo (review PR 68 lan 4) nen khong
 * hien nut.
 */
export default function LoginScreen() {
  const { login, guest, browseAsGuest } = useAuth()
  const [browsing, setBrowsing] = useState(false)

  // Doi AuthProvider bat che do khach (mo nhom nguoi mua) roi moi ve Trang chu.
  useEffect(() => {
    if (browsing && guest) {
      if (router.canGoBack()) router.back()
      else router.replace('/')
    }
  }, [browsing, guest])
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function submit() {
    setBusy(true)
    setError(null)
    try {
      await login({ email, password })
      // AuthProvider nhan token moi -> RootNavigator tu chuyen sang giao dien theo vai tro.
    } catch (failure) {
      setError(getApiError(failure))
      setBusy(false)
    }
  }

  const ready = email.trim().length > 3 && password.length > 0
  return (
    <AuthLayout
      title="Mua gần, chọn đúng."
      subtitle="Khám phá hàng hóa từ các gian hàng tại Đà Nẵng."
    >
      <Field
        label="Email"
        icon={Mail}
        placeholder="ban@example.com"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        error={error?.fieldErrors?.email}
      />
      <Field
        label="Mật khẩu"
        icon={Lock}
        value={password}
        onChangeText={setPassword}
        secure
        autoComplete="password"
        textContentType="password"
        error={error?.fieldErrors?.password}
        onSubmitEditing={ready ? submit : undefined}
      />
      {error && !Object.keys(error.fieldErrors || {}).length && (
        <Notice tone="danger">{error.message}</Notice>
      )}
      <Button
        title="Quên mật khẩu?"
        variant="text"
        size="sm"
        style={{ alignSelf: 'flex-end', marginTop: -8 }}
        onPress={() => router.push('/forgot-password')}
      />
      <Button title="Đăng nhập" size="lg" onPress={submit} loading={busy} disabled={!ready} />
      <Button
        title="Tạo tài khoản"
        variant="secondary"
        size="lg"
        onPress={() => router.push('/register')}
      />
      <Button
        title="Xem hàng trước"
        variant="text"
        onPress={() => {
          browseAsGuest()
          setBrowsing(true)
        }}
      />
    </AuthLayout>
  )
}
