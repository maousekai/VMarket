import { router } from 'expo-router'
import { LogIn } from 'lucide-react-native'
import { useAuth } from '../auth/AuthProvider'
import { Button, EmptyState, Screen } from '../components/ui'

/** true khi da dang nhap; khach thi mo man dang nhap va tra false (goi truoc thao tac can tai khoan). */
export function useRequireSignIn() {
  const { status } = useAuth()
  return () => {
    if (status === 'signedIn') return true
    router.push('/login')
    return false
  }
}

/** Tab can tai khoan (Don hang, Tai khoan) khi dang xem voi tu cach khach. */
export function GuestPrompt({ title, message }) {
  return (
    <Screen title={title} large>
      <EmptyState
        icon={LogIn}
        title="Đăng nhập để tiếp tục"
        message={message}
        action={
          <>
            <Button title="Đăng nhập" onPress={() => router.push('/login')} />
            <Button
              title="Tạo tài khoản"
              variant="secondary"
              onPress={() => router.push('/register')}
            />
          </>
        }
      />
    </Screen>
  )
}

/** Tra ve man cua nguoi da dang nhap, khach thi hien GuestPrompt. */
export function signedInOnly(Component, title, message) {
  return function SignedInOnly(props) {
    const { status } = useAuth()
    return status === 'signedIn' ? (
      <Component {...props} />
    ) : (
      <GuestPrompt title={title} message={message} />
    )
  }
}
