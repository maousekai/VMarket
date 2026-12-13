import { forwardRef } from 'react'
import { Text } from 'react-native'
import { render, screen } from '@testing-library/react-native'
import { BottomNav } from './ui'

// Icon lucide-react-native la forwardRef (typeof 'object'); BottomNav phai ve duoc loai nay.
const icon = (name) => forwardRef((props, ref) => <Text ref={ref}>{`icon-${name}`}</Text>)

describe('BottomNav', () => {
  it('renders the icon of every tab', async () => {
    const routes = [
      { key: 'home', name: 'index' },
      { key: 'orders', name: 'orders' },
    ]
    const descriptors = {
      home: { options: { title: 'Trang chủ', tabBarIcon: icon('home') } },
      orders: { options: { title: 'Đơn hàng', tabBarIcon: icon('orders') } },
    }
    await render(
      <BottomNav
        state={{ index: 0, routes }}
        descriptors={descriptors}
        navigateToTab={jest.fn()}
      />,
    )
    expect(screen.getByText('icon-home')).toBeTruthy()
    expect(screen.getByText('icon-orders')).toBeTruthy()
    expect(screen.getByText('Trang chủ')).toBeTruthy()
  })
})
