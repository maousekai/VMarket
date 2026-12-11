import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import {
  changeMyPassword,
  getNotificationPreferences,
  updateNotificationPreferences,
} from '../api/shopApi'
import { isPasswordValid } from '../auth/PasswordChecklist'
import { PasswordScreen } from './AccountScreens'
import NotificationSettingsScreen from './NotificationSettingsScreen'

jest.mock('../api/shopApi', () => ({
  ...jest.requireActual('../api/shopApi'),
  changeMyPassword: jest.fn(),
  getNotificationPreferences: jest.fn(),
  updateNotificationPreferences: jest.fn(),
}))

beforeEach(() => jest.clearAllMocks())

describe('password checklist', () => {
  it('matches the backend policy', () => {
    expect(isPasswordValid('Abcd123!')).toBe(true)
    expect(isPasswordValid('abcd123!')).toBe(false)
    expect(isPasswordValid('Abcdefg!')).toBe(false)
    expect(isPasswordValid('Abcd1234')).toBe(false)
    expect(isPasswordValid('Ab1!')).toBe(false)
    expect(isPasswordValid(`Ab1!${'x'.repeat(29)}`)).toBe(false)
  })

  it('keeps change password disabled until every rule is met', async () => {
    changeMyPassword.mockResolvedValue({})
    await render(<PasswordScreen />)
    await fireEvent.changeText(screen.getByLabelText('Mật khẩu hiện tại'), 'Old123!x')
    await fireEvent.changeText(screen.getByLabelText('Mật khẩu mới'), 'newpass12')
    await fireEvent.changeText(screen.getByLabelText('Nhập lại mật khẩu mới'), 'newpass12')
    expect(screen.getByLabelText('Có ít nhất 1 chữ hoa, chưa đạt')).toBeTruthy()
    expect(screen.getByLabelText('Từ 8 đến 32 ký tự, đã đạt')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Đổi mật khẩu' })).toBeDisabled()

    await fireEvent.changeText(screen.getByLabelText('Mật khẩu mới'), 'Newpass12!')
    await fireEvent.changeText(screen.getByLabelText('Nhập lại mật khẩu mới'), 'Newpass12!')
    await fireEvent.press(screen.getByRole('button', { name: 'Đổi mật khẩu' }))
    await waitFor(() =>
      expect(changeMyPassword).toHaveBeenCalledWith({
        currentPassword: 'Old123!x',
        newPassword: 'Newpass12!',
      }),
    )
  })
})

describe('notification settings', () => {
  const categories = [
    { key: 'ORDER', label: 'Đơn hàng & giao hàng', email: true, push: true },
    { key: 'PAYMENT', label: 'Thanh toán & hoàn tiền', email: true, push: false },
    { key: 'SHOP', label: 'Gian hàng & sản phẩm', email: true, push: true },
    { key: 'SUPPORT', label: 'Hỗ trợ khách hàng', email: true, push: true },
  ]

  it('shows only buyer groups and saves the email switch, keeping push', async () => {
    getNotificationPreferences.mockResolvedValue({ categories })
    updateNotificationPreferences.mockResolvedValue({ categories })
    await render(<NotificationSettingsScreen />)
    const payment = await screen.findByLabelText('Email Thanh toán & hoàn tiền')
    expect(screen.getByLabelText('Email Đơn hàng & giao hàng')).toBeTruthy()
    expect(screen.queryByText('Gian hàng & sản phẩm')).toBeNull()
    expect(screen.queryByText('Hỗ trợ khách hàng')).toBeNull()
    expect(screen.queryByText(/Khuyến mãi/)).toBeNull()

    await fireEvent(payment, 'valueChange', false)
    await waitFor(() =>
      expect(updateNotificationPreferences).toHaveBeenCalledWith([
        { key: 'PAYMENT', email: false, push: false },
      ]),
    )
  })

  it('reverts the switch when saving fails', async () => {
    getNotificationPreferences.mockResolvedValue({ categories })
    updateNotificationPreferences.mockRejectedValue(new Error('down'))
    await render(<NotificationSettingsScreen />)
    const order = await screen.findByLabelText('Email Đơn hàng & giao hàng')
    await fireEvent(order, 'valueChange', false)
    expect(await screen.findByText(/Chưa lưu được/)).toBeTruthy()
    expect(screen.getByLabelText('Email Đơn hàng & giao hàng').props.value).toBe(true)
  })
})
