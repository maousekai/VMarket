// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthContext } from '../auth/useAuth'
import AdminSupportPage from './AdminSupportPage'
import SupportTicketsPage from './SupportTicketsPage'
import {
  closeTicket,
  getChatInsights,
  getTicket,
  listConversationMessages,
  listMyTickets,
  replyTicket,
} from '../services/api/chatbotApi'

vi.mock('../services/api/chatbotApi', async (importOriginal) => ({
  ...(await importOriginal()),
  closeTicket: vi.fn(),
  getChatInsights: vi.fn(),
  getTicket: vi.fn(),
  listConversationMessages: vi.fn(),
  listMyTickets: vi.fn(),
  replyTicket: vi.fn(),
}))

const auth = {
  session: {
    userId: 'u1',
    username: 'an',
    email: 'an@test.vn',
    status: 'ACTIVE',
    roles: ['BUYER'],
  },
  bootstrapState: 'ready',
  userProfile: { fullName: 'An' },
}
const ticket = (overrides) => ({
  id: 'ABC123DEF456',
  status: 'OPEN',
  question: 'Tôi muốn gặp nhân viên hỗ trợ',
  conversationId: 'c'.repeat(32),
  createdAt: '2026-12-01T03:00:00Z',
  updatedAt: '2026-12-01T03:00:00Z',
  closedAt: null,
  replies: [],
  ...overrides,
})

const renderAt = (path, element) =>
  render(
    <AuthContext.Provider value={auth}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/support-tickets" element={element} />
          <Route path="/support-tickets/:ticketId" element={element} />
          <Route path="/admin/support" element={element} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  )

beforeEach(() => vi.resetAllMocks())

describe('Support tickets (buyer)', () => {
  it('lists my tickets with their status', async () => {
    listMyTickets.mockResolvedValue([ticket({ status: 'ANSWERED' })])
    renderAt('/support-tickets', <SupportTicketsPage />)
    expect(await screen.findByRole('link', { name: /#ABC123DEF456/ })).toHaveAttribute(
      'href',
      '/support-tickets/ABC123DEF456',
    )
    expect(screen.getByText('Đã trả lời')).toBeInTheDocument()
  })

  it('shows the admin reply and closes the ticket', async () => {
    getTicket.mockResolvedValue(
      ticket({
        status: 'ANSWERED',
        replies: [
          { by: 'ADMIN', message: 'Shop sẽ gửi bù hàng.', at: '2026-12-01T04:00:00Z' },
          { by: 'BUYER', message: 'Vẫn chưa nhận được.', at: '2026-12-01T04:30:00Z' },
        ],
      }),
    )
    closeTicket.mockResolvedValue(ticket({ status: 'CLOSED', closedAt: '2026-12-01T05:00:00Z' }))
    renderAt('/support-tickets/ABC123DEF456', <SupportTicketsPage />)
    expect(await screen.findByText('Shop sẽ gửi bù hàng.')).toBeInTheDocument()
    const followUp = screen.getByText('Vẫn chưa nhận được.').closest('li')
    expect(followUp).toHaveTextContent(/^Bạn/)
    fireEvent.click(screen.getByRole('button', { name: /đóng phiếu/ }))
    expect(await screen.findByText(/Phiếu #ABC123DEF456 · Đã đóng/)).toBeInTheDocument()
    expect(closeTicket).toHaveBeenCalledWith('ABC123DEF456')
    expect(screen.queryByRole('button', { name: /đóng phiếu/ })).not.toBeInTheDocument()
  })
})

describe('Admin support page', () => {
  it('replies to an open ticket after reading the chat', async () => {
    listMyTickets.mockResolvedValue([ticket({ userId: 'u1' })])
    listConversationMessages.mockResolvedValue({
      messages: [{ id: 'm1', role: 'user', content: 'Hàng giao thiếu' }],
    })
    replyTicket.mockResolvedValue({ ...ticket({ status: 'ANSWERED' }), notification: 'SENT' })
    renderAt('/admin/support', <AdminSupportPage />)
    expect(listMyTickets).toHaveBeenCalledWith({ status: 'OPEN' })
    fireEvent.click(await screen.findByRole('button', { name: 'Trả lời' }))
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText('Hàng giao thiếu')).toBeInTheDocument()
    fireEvent.change(within(dialog).getByLabelText('Trả lời người mua'), {
      target: { value: 'Shop sẽ gửi bù hàng.' },
    })
    fireEvent.click(within(dialog).getByLabelText('Đóng phiếu sau khi trả lời'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Gửi trả lời' }))
    await waitFor(() =>
      expect(replyTicket).toHaveBeenCalledWith('ABC123DEF456', {
        message: 'Shop sẽ gửi bù hàng.',
        close: true,
      }),
    )
    expect(await screen.findByText(/Người mua đã được thông báo/)).toBeInTheDocument()
  })

  it('does not claim the buyer was notified when the notification is only queued', async () => {
    listMyTickets.mockResolvedValue([ticket({ userId: 'u1' })])
    listConversationMessages.mockResolvedValue({ messages: [] })
    replyTicket.mockResolvedValue({ ...ticket({ status: 'ANSWERED' }), notification: 'QUEUED' })
    renderAt('/admin/support', <AdminSupportPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Trả lời' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Trả lời người mua'), {
      target: { value: 'Đã báo shop.' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Gửi trả lời' }))
    expect(await screen.findByText(/hệ thống sẽ tự gửi lại/)).toBeInTheDocument()
    expect(screen.queryByText(/Người mua đã được thông báo/)).not.toBeInTheDocument()
  })

  it('shows unanswered questions and disliked answers', async () => {
    listMyTickets.mockResolvedValue([])
    getChatInsights.mockResolvedValue({
      feedback: { up: 4, down: 1 },
      unanswered: [
        { question: 'Có mã giảm giá không?', count: 3, lastAskedAt: '2026-12-01T03:00:00Z' },
      ],
      disliked: [
        {
          messageId: 'm2',
          question: 'Phí ship?',
          answer: 'Miễn phí',
          comment: 'Thiếu chi tiết',
          at: '2026-12-01T03:00:00Z',
        },
      ],
    })
    renderAt('/admin/support', <AdminSupportPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Chất lượng trợ lý' }))
    expect(await screen.findByText('Có mã giảm giá không?')).toBeInTheDocument()
    expect(screen.getByText(/· 3 lần/)).toBeInTheDocument()
    expect(screen.getByText('Thiếu chi tiết')).toBeInTheDocument()
    expect(screen.getByText(/👍 4 câu trả lời hữu ích/)).toBeInTheDocument()
  })
})
