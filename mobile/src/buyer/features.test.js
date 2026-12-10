import { Alert } from 'react-native'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import { sendChatMessage } from '../api/assistantApi'
import {
  completeOrder,
  createReturn,
  createReview,
  getOrder,
  getPaymentByOrder,
  getProduct,
  listMyReviews,
  listOrderReturns,
} from '../api/shopApi'
import AssistantScreen, { actionRoute } from './AssistantScreen'
import { canRequestReturn, returnDeadline } from './catalog'
import OrderDetailScreen from './OrderDetailScreen'
import ReturnRequestScreen from './ReturnRequestScreen'
import WriteReviewScreen from './WriteReviewScreen'

jest.mock('../api/shopApi', () => ({
  ...jest.requireActual('../api/shopApi'),
  completeOrder: jest.fn(),
  createReturn: jest.fn(),
  createReview: jest.fn(),
  getOrder: jest.fn(),
  getPaymentByOrder: jest.fn(),
  getProduct: jest.fn(),
  getShop: jest.fn(() => Promise.resolve({ name: 'Mắm Nam Ô' })),
  listMyReviews: jest.fn(),
  listOrderReturns: jest.fn(),
}))
jest.mock('../api/assistantApi', () => ({
  ...jest.requireActual('../api/assistantApi'),
  sendChatMessage: jest.fn(),
}))

const DAY = 86_400_000
const now = Date.now()
const delivered = {
  id: 'order-12345678',
  status: 'DELIVERED',
  paymentMethod: 'COD',
  totalAmount: 190000,
  deliveredAt: new Date(now - DAY).toISOString(),
  recipientName: 'Lan',
  phone: '0900000000',
  items: [
    { id: 'i1', productId: 'p1', shopId: 's1', quantity: 2, unitPrice: 50000 },
    { id: 'i2', productId: 'p2', shopId: 's1', quantity: 1, unitPrice: 90000 },
  ],
}

beforeEach(() => {
  jest.clearAllMocks()
  getProduct.mockImplementation((id) =>
    Promise.resolve({ product: { id, name: id === 'p1' ? 'Nước mắm' : 'Mực khô' } }),
  )
  getPaymentByOrder.mockResolvedValue(null)
  listOrderReturns.mockResolvedValue([])
})

describe('return window', () => {
  it('opens for 7 days after delivery', () => {
    expect(canRequestReturn(delivered, now)).toBe(true)
    expect(canRequestReturn({ ...delivered, status: 'SHIPPED' }, now)).toBe(false)
    expect(canRequestReturn(delivered, now + 7 * DAY)).toBe(false)
    expect(returnDeadline(delivered).getTime()).toBe(Date.parse(delivered.deliveredAt) + 7 * DAY)
  })
})

describe('order detail after delivery', () => {
  it('offers review per unreviewed product, return and receipt confirmation', async () => {
    getOrder.mockResolvedValue(delivered)
    listMyReviews.mockResolvedValue({ items: [{ productId: 'p2' }] })
    completeOrder.mockResolvedValue({ ...delivered, status: 'COMPLETED' })
    jest.spyOn(Alert, 'alert').mockImplementation((title, message, buttons) => buttons[1].onPress())

    await render(<OrderDetailScreen orderId={delivered.id} />)
    expect(await screen.findAllByRole('button', { name: 'Đánh giá' })).toHaveLength(1)
    expect(screen.getByText('Đã đánh giá')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Yêu cầu trả hàng' })).toBeTruthy()

    await fireEvent.press(screen.getByRole('button', { name: 'Đã nhận hàng' }))
    await waitFor(() => expect(completeOrder).toHaveBeenCalledWith(delivered.id))
  })

  it('shows a rejected return with a dispute button instead of a new return', async () => {
    getOrder.mockResolvedValue(delivered)
    listMyReviews.mockResolvedValue({ items: [] })
    listOrderReturns.mockResolvedValue([
      {
        id: 'r1',
        status: 'REJECTED',
        reason: 'Hàng lỗi',
        refundAmount: 190000,
        sellerNote: 'Hết hạn',
      },
    ])
    await render(<OrderDetailScreen orderId={delivered.id} />)
    expect(await screen.findByText('Gian hàng từ chối')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Khiếu nại lên Admin' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Yêu cầu trả hàng' })).toBeNull()
  })
})

describe('write review', () => {
  it('needs a star rating before sending', async () => {
    createReview.mockResolvedValue({})
    await render(<WriteReviewScreen orderId="o1" productId="p1" />)
    const send = screen.getByRole('button', { name: 'Gửi đánh giá' })
    expect(send).toBeDisabled()
    await fireEvent.press(screen.getByLabelText('4 sao, Hài lòng'))
    await fireEvent.changeText(screen.getByLabelText('Nhận xét'), 'Thơm, giao nhanh')
    await fireEvent.press(send)
    await waitFor(() =>
      expect(createReview).toHaveBeenCalledWith({
        orderId: 'o1',
        productId: 'p1',
        rating: 4,
        comment: 'Thơm, giao nhanh',
        imageUrls: [],
      }),
    )
  })
})

describe('return request', () => {
  it('returns the whole order with every line at its bought quantity', async () => {
    getOrder.mockResolvedValue(delivered)
    createReturn.mockResolvedValue({})
    await render(<ReturnRequestScreen orderId={delivered.id} />)
    await screen.findByText('Hoàn dự kiến')
    expect(screen.queryByLabelText(/^Giảm số lượng/)).toBeNull()
    expect(screen.getByText('190.000đ')).toBeTruthy()
    await fireEvent.press(screen.getByRole('radio', { name: 'Thiếu hàng / thiếu phụ kiện' }))
    await fireEvent.press(screen.getByRole('button', { name: 'Gửi yêu cầu' }))
    await waitFor(() =>
      expect(createReturn).toHaveBeenCalledWith(delivered.id, {
        reason: 'Thiếu hàng / thiếu phụ kiện',
        evidenceUrls: [],
        items: [
          { orderItemId: 'i1', productId: 'p1', variantId: null, quantity: 2 },
          { orderItemId: 'i2', productId: 'p2', variantId: null, quantity: 1 },
        ],
      }),
    )
  })
})

describe('assistant', () => {
  it('maps actions to app routes and drops support tickets', () => {
    expect(actionRoute({ type: 'open_order', orderId: 'o1' })).toEqual({
      pathname: '/orders/[id]',
      params: { id: 'o1' },
    })
    expect(actionRoute({ type: 'open_tickets' })).toBeNull()
  })

  it('drops a late reply once the user has started a new conversation', async () => {
    let answer
    sendChatMessage.mockImplementation(() => new Promise((resolve) => (answer = resolve)))
    await render(<AssistantScreen />)
    await fireEvent.changeText(screen.getByLabelText('Tin nhắn cho trợ lý'), 'Đơn của tôi đâu?')
    // Khong await: lan bam Gui con cho tra loi trong luc nguoi dung mo hoi thoai moi.
    const sending = fireEvent.press(screen.getByRole('button', { name: 'Gửi' }))
    await waitFor(() => expect(sendChatMessage).toHaveBeenCalled())
    await fireEvent.press(screen.getByLabelText('Hội thoại mới'))
    await act(async () => {
      answer({ conversationId: 'c-old', messageId: 'm1', reply: 'Trả lời muộn', actions: [] })
      await sending
    })
    expect(screen.queryByText('Trả lời muộn')).toBeNull()
    sendChatMessage.mockResolvedValue({ conversationId: 'c-new', reply: 'Xin chào', actions: [] })
    await fireEvent.changeText(screen.getByLabelText('Tin nhắn cho trợ lý'), 'Chào')
    await fireEvent.press(screen.getByRole('button', { name: 'Gửi' }))
    expect(await screen.findByText('Xin chào')).toBeTruthy()
    expect(sendChatMessage).toHaveBeenLastCalledWith(
      expect.objectContaining({ message: 'Chào', conversationId: null }),
    )
  })

  it('shows the reply with its action buttons', async () => {
    sendChatMessage.mockResolvedValue({
      conversationId: 'c1',
      messageId: 'm1',
      reply: 'Đơn #12345678 đang giao.',
      actions: [
        { type: 'track_delivery', orderId: 'o1', label: 'Theo dõi giao hàng' },
        { type: 'open_tickets', label: 'Phiếu hỗ trợ' },
      ],
      suggestions: ['Phí ship bao nhiêu?'],
    })
    await render(<AssistantScreen />)
    await fireEvent.changeText(screen.getByLabelText('Tin nhắn cho trợ lý'), 'Đơn của tôi đâu?')
    await fireEvent.press(screen.getByRole('button', { name: 'Gửi' }))
    expect(await screen.findByText('Đơn #12345678 đang giao.')).toBeTruthy()
    expect(sendChatMessage).toHaveBeenCalledWith({
      message: 'Đơn của tôi đâu?',
      conversationId: null,
    })
    expect(screen.getByRole('button', { name: 'Theo dõi giao hàng' })).toBeTruthy()
    expect(screen.queryByText('Phiếu hỗ trợ')).toBeNull()
    expect(screen.getByLabelText('Câu trả lời hữu ích')).toBeTruthy()
  })
})
