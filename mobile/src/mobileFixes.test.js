// Cac loi tu danh sach test thu cong tren may that (Xiaomi) va loi GPS di "xa quang".
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import { Alert, Text } from 'react-native'
import * as Notifications from 'expo-notifications'
import * as ImagePicker from 'expo-image-picker'
import * as SecureStore from 'expo-secure-store'
import { router } from 'expo-router'
import { AuthContext } from './auth/AuthProvider'
import { BottomNav } from './components/ui'
import { NotificationCenter, useNotificationCenter } from './notifications/NotificationCenter'
import AssignmentsListScreen from './shipper/AssignmentsListScreen'
import ShipperAccountScreen from './shipper/ShipperAccountScreen'
import LocationScreen from './shipper/LocationScreen'
import { REFRESH_MS, ShipperProvider, useShipper } from './shipper/ShipperProvider'
import { MAX_ACCURACY_M, pushLocation, resetThrottleForTests } from './shipper/locationTracking'
import OrdersScreen from './buyer/OrdersScreen'
import CartScreen from './buyer/CartScreen'
import ImageSearchScreen, { imageSearchError } from './buyer/ImageSearchScreen'
import AssistantScreen from './buyer/AssistantScreen'
import DeliveryMap from './buyer/DeliveryMap'
import { collapseHistory } from './buyer/DeliveryScreen'
import { resetCatalogLookup } from './buyer/catalog'
import { getShift, listMyAssignments, sendLocations } from './api/deliveryApi'
import {
  getCart,
  getProduct,
  getShop,
  getUnreadCount,
  listMyAddresses,
  listMyOrders,
  listNotifications,
  searchByImage,
  sendChatMessage,
} from './api/shopApi'

jest.mock('./api/deliveryApi', () => ({
  ...jest.requireActual('./api/deliveryApi'),
  listMyAssignments: jest.fn(async () => []),
  getShift: jest.fn(),
  sendLocations: jest.fn(),
}))
jest.mock('./api/shopApi', () => ({
  ...jest.requireActual('./api/shopApi'),
  getCart: jest.fn(),
  getProduct: jest.fn(),
  getShop: jest.fn(async () => ({ name: 'Gốm Mộc' })),
  getUnreadCount: jest.fn(async () => 0),
  listMyAddresses: jest.fn(),
  listMyOrders: jest.fn(),
  listNotifications: jest.fn(async () => ({ items: [] })),
  searchByImage: jest.fn(),
  sendChatMessage: jest.fn(),
}))
jest.mock('react-native-webview', () => ({ WebView: () => null }))

const shipperTrip = (overrides = {}) => ({
  id: 'a1',
  orderId: '01JORDER0000000000000ABCD1',
  status: 'ASSIGNED',
  attempt: 1,
  maxAttempts: 3,
  version: 3,
  paymentMethod: 'COD',
  codAmount: 150000,
  recipient: { name: 'An', phone: '0905', address: '1 Bạch Đằng' },
  pickups: [{ shop_id: 'shop-1', name: 'Gian hàng A' }],
  failures: [],
  ...overrides,
})

beforeEach(() => {
  jest.clearAllMocks()
  SecureStore.__store.clear()
  resetThrottleForTests()
  resetCatalogLookup()
  getShift.mockResolvedValue({
    onShift: true,
    shiftChangedAt: '2026-12-02T01:00:00Z',
    unpickedTrips: 0,
    activeTrips: 0,
    name: 'Trần Giao',
    phone: '0905111222',
    zone: 'Hải Châu',
    summary: { delivered: 3, codCollected: 420000 },
  })
})

describe('bottom navigation (1b)', () => {
  it('keeps every label on one line and lets it shrink instead of clipping', async () => {
    const routes = ['Đơn giao', 'Vị trí', 'Lịch sử', 'Tài khoản'].map((title) => ({
      key: title,
      title,
    }))
    await render(
      <BottomNav
        state={{ index: 1, routes }}
        descriptors={Object.fromEntries(routes.map((r) => [r.key, { options: r }]))}
        navigateToTab={jest.fn()}
      />,
    )
    const label = screen.getByText('Vị trí')
    expect(label.props.numberOfLines).toBe(1)
    expect(label.props.adjustsFontSizeToFit).toBe(true)
    expect(screen.getByText('Tài khoản')).toBeTruthy()
  })
})

describe('shipper account tab (1 / 9)', () => {
  const auth = (logout) => ({
    status: 'signedIn',
    session: { email: 'shipper@example.test', username: 'shipper', roles: ['SHIPPER'] },
    logout,
  })

  it('shows the shipper info and zone, changes password and logs out with GPS stopped', async () => {
    const logout = jest.fn()
    SecureStore.__store.set('vmarket.trackingAssignments', '["a1"]')
    await render(
      <AuthContext.Provider value={auth(logout)}>
        <ShipperAccountScreen />
      </AuthContext.Provider>,
    )
    expect(await screen.findByText('Trần Giao')).toBeTruthy()
    expect(screen.getByText('Khu phụ trách: Hải Châu')).toBeTruthy()
    await fireEvent.press(screen.getByText('Đổi mật khẩu'))
    expect(router.push).toHaveBeenCalledWith('/password')
    await fireEvent.press(screen.getByText('Đăng xuất'))
    await waitFor(() => expect(logout).toHaveBeenCalled())
    expect(SecureStore.__store.has('vmarket.trackingAssignments')).toBe(false)
  })

  it('keeps only GPS on the location tab', async () => {
    await render(
      <AuthContext.Provider value={auth(jest.fn())}>
        <ShipperProvider>
          <LocationScreen />
        </ShipperProvider>
      </AuthContext.Provider>,
    )
    expect(await screen.findByText('Quyền vị trí GPS')).toBeTruthy()
    expect(screen.queryByText('Đăng xuất')).toBeNull()
  })
})

describe('shipper trip list (7 / 11 / 12 / 13)', () => {
  const renderList = () =>
    render(
      <ShipperProvider>
        <AssignmentsListScreen />
      </ShipperProvider>,
    )

  it('refreshes by itself so newly assigned trips show up without pulling', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] })
    try {
      listMyAssignments.mockResolvedValue([])
      await renderList()
      expect(await screen.findByText('Chưa có chuyến nào cần giao')).toBeTruthy()
      listMyAssignments.mockResolvedValue([shipperTrip()])
      await act(async () => {
        jest.advanceTimersByTime(REFRESH_MS + 100)
      })
      expect(await screen.findByText('Lấy hàng · Gian hàng A')).toBeTruthy()
    } finally {
      jest.useRealTimers()
    }
  })

  it('does not restart GPS when a periodic refresh finds nothing new', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] })
    const revisions = []
    function Probe() {
      revisions.push(useShipper().revision)
      return null
    }
    try {
      listMyAssignments.mockResolvedValue([shipperTrip({ status: 'IN_TRANSIT' })])
      await render(
        <ShipperProvider>
          <Probe />
        </ShipperProvider>,
      )
      await waitFor(() => expect(revisions[revisions.length - 1]).toBe(1))
      await act(async () => {
        jest.advanceTimersByTime(REFRESH_MS * 2 + 100)
      })
      expect(listMyAssignments.mock.calls.length).toBeGreaterThanOrEqual(3)
      expect(revisions[revisions.length - 1]).toBe(1)
    } finally {
      jest.useRealTimers()
    }
  })

  it('groups trips by step and shows failures and the retry time on the card', async () => {
    listMyAssignments.mockResolvedValue([
      shipperTrip(),
      shipperTrip({
        id: 'a2',
        orderId: '01JORDER0000000000000ABCD2',
        status: 'FAILED',
        attempt: 2,
        earliestRetryAt: '2026-12-02T08:00:00Z',
        failures: [{ attempt: 1, public_reason: 'Khách hẹn giao lại' }],
      }),
    ])
    await renderList()
    expect(await screen.findByText('Chờ giao lại (1)')).toBeTruthy()
    expect(screen.getByText(/Đã thất bại 1 lần · lần giao 2\/3 · giao lại từ/)).toBeTruthy()
    await fireEvent.press(screen.getByText('Chờ lấy hàng (1)'))
    expect(screen.queryByText(/Đã thất bại/)).toBeNull()
    expect(screen.getByText('Lấy hàng · Gian hàng A')).toBeTruthy()
  })

  it('summarises the shift: delivered orders and COD collected', async () => {
    listMyAssignments.mockResolvedValue([])
    await renderList()
    expect(await screen.findByText('Trong ca: đã giao 3 đơn · COD đã thu 420.000đ')).toBeTruthy()
    // Thong bao da len chuong tren header, khong con nut to giua man.
    expect(screen.queryByRole('button', { name: 'Thông báo' })).toBeNull()
  })
})

describe('system notifications (8 / 10)', () => {
  function Badge() {
    return <Text>{`chưa đọc ${useNotificationCenter().unread}`}</Text>
  }

  it('alerts only new unread items, counts unread and tells the shipper list to reload', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] })
    const arrived = jest.fn()
    try {
      listNotifications.mockResolvedValue({ items: [{ id: 'old', read: false, title: 'Cũ' }] })
      getUnreadCount.mockResolvedValue(1)
      await render(
        <NotificationCenter role="shipper" onArrived={arrived}>
          <Badge />
        </NotificationCenter>,
      )
      expect(await screen.findByText('chưa đọc 1')).toBeTruthy()
      expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled()
      listNotifications.mockResolvedValue({
        items: [
          {
            id: 'new',
            read: false,
            title: 'Đơn mới được phân công',
            message: 'Đơn #ABCD',
            link: '/shipper',
          },
          { id: 'old', read: false, title: 'Cũ' },
        ],
      })
      getUnreadCount.mockResolvedValue(2)
      await act(async () => {
        jest.advanceTimersByTime(31_000)
      })
      await waitFor(() =>
        expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(
          expect.objectContaining({
            content: expect.objectContaining({ title: 'Đơn mới được phân công' }),
            trigger: null,
          }),
        ),
      )
      expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1)
      expect(arrived).toHaveBeenCalledWith([expect.objectContaining({ id: 'new' })])
      expect(await screen.findByText('chưa đọc 2')).toBeTruthy()
    } finally {
      jest.useRealTimers()
    }
  })

  it('opens the order when the buyer taps a notification', async () => {
    await render(<NotificationCenter role="buyer" />)
    const onTap = Notifications.addNotificationResponseReceivedListener.mock.calls[0][0]
    onTap({ notification: { request: { content: { data: { link: '/orders/o1' } } } } })
    expect(router.push).toHaveBeenCalledWith('/orders/o1')
  })
})

describe('buyer orders (4 / 5)', () => {
  it('filters orders by status and shows the product image', async () => {
    getProduct.mockResolvedValue({
      product: { id: 'p1', name: 'Gạo', imageUrls: ['https://img.test/gao.jpg'], variants: [] },
    })
    listMyOrders.mockResolvedValue([
      {
        id: 'o1',
        status: 'SHIPPED',
        totalAmount: 100000,
        paymentMethod: 'COD',
        items: [{ productId: 'p1', quantity: 1 }],
      },
      {
        id: 'o2',
        status: 'DELIVERED',
        totalAmount: 50000,
        paymentMethod: 'COD',
        items: [{ productId: 'p1', quantity: 2 }],
      },
    ])
    await render(<OrdersScreen />)
    expect(await screen.findByText('Đang giao (1)')).toBeTruthy()
    await waitFor(() =>
      expect(screen.getByLabelText('Ảnh sản phẩm đơn #O1').props.source).toEqual({
        uri: 'https://img.test/gao.jpg',
      }),
    )
    await fireEvent.press(screen.getByText('Đã giao (1)'))
    expect(screen.queryByText(/100\.000đ/)).toBeNull()
    expect(screen.getByText(/50\.000đ/)).toBeTruthy()
  })
})

describe('cart', () => {
  it('says the address book failed to load instead of claiming there is no address', async () => {
    getCart.mockResolvedValue({
      groups: [
        {
          shopId: 's1',
          subtotal: 1000,
          items: [{ productId: 'p1', quantity: 1, unitPrice: 1000, lineTotal: 1000 }],
        },
      ],
      totalQuantity: 1,
    })
    getProduct.mockResolvedValue({ product: { id: 'p1', name: 'Gạo', variants: [] } })
    listMyAddresses.mockRejectedValue(new Error('timeout'))
    await render(<CartScreen />)
    expect(await screen.findByText('Chưa tải được sổ địa chỉ. Kéo xuống để tải lại.')).toBeTruthy()
    expect(screen.queryByText(/Chưa có địa chỉ nhận hàng/)).toBeNull()
  })
})

describe('image search (2)', () => {
  it('maps service errors to the Figma messages', () => {
    expect(imageSearchError({ status: 413 }).title).toBe('Ảnh vượt giới hạn')
    expect(imageSearchError({ code: 'INVALID_IMAGE', status: 400 }).title).toBe(
      'Chưa xử lý được ảnh',
    )
    expect(imageSearchError({ status: 0 }).title).toBe('Tìm bằng ảnh đang tạm ngưng')
  })

  it('searches with a chosen photo and opens a similar product', async () => {
    ImagePicker.launchImageLibraryAsync.mockResolvedValueOnce({
      canceled: false,
      assets: [
        { uri: 'file:///photo.jpg', mimeType: 'image/jpeg', fileName: 'photo.jpg', fileSize: 1000 },
      ],
    })
    searchByImage.mockResolvedValue([
      { id: 'p9', name: 'Ly gốm men mát', minPrice: 120000, maxPrice: 120000, similarity: 0.91 },
    ])
    await render(<ImageSearchScreen />)
    await fireEvent.press(screen.getByText('Chọn ảnh có sẵn'))
    await fireEvent.press(await screen.findByText('Tìm sản phẩm tương đồng'))
    expect(await screen.findByText('Giống 91%')).toBeTruthy()
    expect(searchByImage).toHaveBeenCalledWith(
      expect.objectContaining({ uri: 'file:///photo.jpg' }),
      expect.anything(),
    )
    await fireEvent.press(screen.getByLabelText('Xem Ly gốm men mát'))
    expect(router.push).toHaveBeenCalledWith({ pathname: '/product/[id]', params: { id: 'p9' } })
  })

  it('explains a denied camera permission', async () => {
    ImagePicker.requestCameraPermissionsAsync.mockResolvedValueOnce({ granted: false })
    await render(<ImageSearchScreen />)
    await fireEvent.press(screen.getByText('Chụp ảnh sản phẩm'))
    expect(await screen.findByText('Camera chưa được phép')).toBeTruthy()
  })
})

describe('assistant (3)', () => {
  it('shows the reply with sources and offers a hand-off to support', async () => {
    sendChatMessage
      .mockResolvedValueOnce({
        conversationId: 'c1',
        reply: 'Đơn COD được giao miễn phí trong Đà Nẵng.',
        sources: [{ id: 's1', source: 'catalog', docId: 'p1', title: 'Gạo ST25' }],
        handoff: { suggested: true },
      })
      .mockResolvedValueOnce({
        conversationId: 'c1',
        reply: 'Đã chuyển nhân viên.',
        handoff: { ticketId: 'T9' },
      })
    await render(<AssistantScreen />)
    await fireEvent.changeText(screen.getByLabelText('Nhập câu hỏi…'), 'Phí ship bao nhiêu?')
    await fireEvent.press(screen.getByText('Gửi'))
    expect(await screen.findByText('Đơn COD được giao miễn phí trong Đà Nẵng.')).toBeTruthy()
    expect(screen.getByText('Gạo ST25')).toBeTruthy()
    await fireEvent.press(screen.getByText('Liên hệ hỗ trợ'))
    expect(await screen.findByText('Đã gửi yêu cầu · mã phiếu #T9')).toBeTruthy()
    expect(sendChatMessage).toHaveBeenLastCalledWith({
      message: 'Tôi muốn gặp nhân viên hỗ trợ',
      conversationId: 'c1',
    })
  })
})

describe('tracking and GPS', () => {
  it('collapses repeated buyer labels in the journey', () => {
    const label = (s) => (['WAITING_ASSIGNMENT', 'ASSIGNED'].includes(s) ? 'Đang chuẩn bị hàng' : s)
    const history = [
      { status: 'WAITING_ASSIGNMENT' },
      { status: 'ASSIGNED' },
      { status: 'PICKED_UP' },
    ]
    expect(collapseHistory(history, label).map((h) => h.status)).toEqual([
      'WAITING_ASSIGNMENT',
      'PICKED_UP',
    ])
  })

  it('drops imprecise GPS points instead of sending them', async () => {
    SecureStore.__store.set('vmarket.trackingAssignments', '["a1"]')
    const result = await pushLocation({
      latitude: 16.06,
      longitude: 108.22,
      accuracy: MAX_ACCURACY_M + 30,
    })
    expect(result).toEqual({ sent: false, imprecise: true })
    expect(sendLocations).not.toHaveBeenCalled()
  })

  it('shows the road route time and distance from the shipper to the drop-off', async () => {
    const fetchMock = jest.fn(async () => ({
      ok: true,
      json: async () => ({
        code: 'Ok',
        routes: [
          {
            distance: 2100,
            duration: 420,
            geometry: {
              coordinates: [
                [108.22, 16.06],
                [108.23, 16.07],
              ],
            },
          },
        ],
      }),
    }))
    const original = global.fetch
    global.fetch = fetchMock
    try {
      await render(
        <DeliveryMap
          location={{ latitude: 16.06, longitude: 108.22 }}
          deliveryPoint={{ latitude: 16.07, longitude: 108.23 }}
        />,
      )
      expect(await screen.findByText('Còn khoảng 7 phút · 2.1 km theo đường đi')).toBeTruthy()
      expect(fetchMock.mock.calls[0][0]).toContain(
        '/route/v1/driving/108.220000,16.060000;108.230000,16.070000',
      )
    } finally {
      global.fetch = original
    }
  })
})

// Alert dung trong vai luong khac; tranh canh bao khong dung bien import.
void Alert
void getShop
