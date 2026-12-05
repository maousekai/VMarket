// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import AdminOverviewPage from './AdminOverviewPage'
import { getAdminPlatformStats, listAdminOrders, listAdminReturns } from '../services/api/orderApi'
import { getAdminShop, getShopCounts, searchAdminShops } from '../services/api/shopApi'

vi.mock('../services/api/orderApi', () => ({
  getAdminPlatformStats: vi.fn(),
  listAdminOrders: vi.fn(),
  listAdminReturns: vi.fn(),
}))
vi.mock('../services/api/shopApi', () => ({
  getAdminShop: vi.fn(),
  getShopCounts: vi.fn(),
  searchAdminShops: vi.fn(),
}))

const daily = Array.from({ length: 30 }, (_, index) => ({
  date: `2026-11-${String(index + 1).padStart(2, '0')}`,
  gmv: index === 29 ? 300000 : 0,
  completedOrders: index === 29 ? 1 : 0,
}))

const stats = (overrides = {}) => ({
  range: '7d',
  from: '2026-11-23T17:00:00Z',
  to: '2026-11-30T05:00:00Z',
  current: { gmv: 700000, orders: 4, completedOrders: 1 },
  previous: { gmv: 350000, orders: 4, completedOrders: 1 },
  byStatus: [
    { status: 'DELIVERED', count: 1 },
    { status: 'PROCESSING', count: 2 },
    { status: 'CANCELLED', count: 1 },
  ],
  daily,
  topShops: [
    { shopId: 's1', gmv: 600000, orders: 2, completedOrders: 1, share: 0.8571 },
    { shopId: 's2', gmv: 100000, orders: 1, completedOrders: 0, share: 0.1429 },
  ],
  disputes: { open: 2, overdue: 1, handled: 1, resolutionRate: 1 / 3 },
  ...overrides,
})

const view = () =>
  render(
    <MemoryRouter>
      <AdminOverviewPage />
    </MemoryRouter>,
  )

beforeEach(() => {
  vi.clearAllMocks()
  getAdminPlatformStats.mockResolvedValue(stats())
  getShopCounts.mockResolvedValue({
    pending: 5,
    active: 217,
    rejected: 0,
    suspended: 0,
    total: 222,
  })
  getAdminShop.mockImplementation(async (id) => {
    if (id === 's2') throw new Error('not found')
    return { id, name: 'Hải Sản Tươi Sống', district: 'Sơn Trà', logoUrl: null }
  })
  searchAdminShops.mockResolvedValue({
    items: [{ id: 'p1', name: 'Bánh Tráng Đại Lộc', updatedAt: new Date().toISOString() }],
  })
  listAdminReturns.mockResolvedValue({
    content: [
      {
        id: 'r1',
        orderId: '01JBQ9ORDER0000000000088390',
        reason: 'Hàng vỡ do đóng gói',
        updatedAt: new Date(Date.now() - 72 * 3600 * 1000).toISOString(),
      },
    ],
  })
  listAdminOrders.mockResolvedValue({ content: [] })
})

describe('AdminOverviewPage', () => {
  it('shows platform KPIs with the change against the previous period', async () => {
    view()
    expect(await screen.findByText(/700\.000/)).toBeInTheDocument()
    const card = (label) => screen.getByText(label).closest('article')
    expect(card('Tổng doanh thu GMV')).toHaveTextContent('↗ +100% so với tuần trước')
    expect(card('Đơn hàng toàn sàn')).toHaveTextContent('4 đơn')
    expect(card('Đơn hàng toàn sàn')).toHaveTextContent('0% so với tuần trước')
    expect(await screen.findByText('217')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '5 chờ duyệt →' })).toHaveAttribute(
      'href',
      '/admin/shops',
    )
    expect(card('Khiếu nại đang mở')).toHaveTextContent('2 vụ')
    expect(screen.queryByText('02')).not.toBeInTheDocument()
    expect(screen.getByText('Tỉ lệ xử lý 33,3%')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '1 quá hạn 48h' })).toHaveAttribute(
      'href',
      '/admin/disputes',
    )
  })

  it('reloads the numbers for the chosen period without passing old ones off as new', async () => {
    let resolve30d
    getAdminPlatformStats.mockImplementation((range) =>
      range === '30d'
        ? new Promise((resolve) => {
            resolve30d = resolve
          })
        : Promise.resolve(stats()),
    )
    view()
    await screen.findByText(/700\.000/)
    fireEvent.click(screen.getByRole('button', { name: '30 ngày' }))
    expect(getAdminPlatformStats).toHaveBeenLastCalledWith('30d')
    expect(screen.getByRole('button', { name: '30 ngày' })).toHaveAttribute('aria-pressed', 'true')

    // Đang tải: số 7 ngày vẫn mang nhãn của 7 ngày, bị đánh dấu đang tải, không xuất được.
    expect(screen.getByRole('status')).toHaveTextContent('Đang tải số liệu')
    const gmv = screen.getByText('Tổng doanh thu GMV').closest('article')
    expect(gmv).toHaveTextContent('so với tuần trước')
    expect(gmv.closest('[aria-busy]')).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByRole('button', { name: /Xuất báo cáo/ })).toBeDisabled()

    resolve30d(stats({ range: '30d', current: { gmv: 2100000, orders: 9, completedOrders: 3 } }))
    expect(await screen.findByText(/2\.100\.000/)).toBeInTheDocument()
    expect(screen.getByText('Tổng doanh thu GMV').closest('article')).toHaveTextContent(
      'so với 30 ngày trước',
    )
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getByRole('button', { name: /Xuất báo cáo/ })).toBeEnabled()
  })

  it('drops the old numbers when the new period fails to load', async () => {
    view()
    await screen.findByText(/700\.000/)
    getAdminPlatformStats.mockRejectedValueOnce(new Error('Network Error'))
    fireEvent.click(screen.getByRole('button', { name: 'Hôm nay' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByText(/700\.000/)).toBeNull()
    expect(screen.getByRole('button', { name: /Xuất báo cáo/ })).toBeDisabled()
  })

  it('lists order statuses and the top shops by name, falling back to the id', async () => {
    view()
    const top = (
      await screen.findByRole('heading', { name: 'Top 5 gian hàng theo doanh thu' })
    ).closest('article')
    expect(await within(top).findByText('Hải Sản Tươi Sống')).toBeInTheDocument()
    expect(within(top).getByText('Sơn Trà • 1 đơn hoàn tất')).toBeInTheDocument()
    expect(within(top).getByText('85,7% tỷ trọng')).toBeInTheDocument()
    expect(await within(top).findByText('s2')).toBeInTheDocument()

    const status = screen.getByRole('heading', { name: 'Trạng thái đơn hàng' }).closest('article')
    expect(within(status).getByText('Đang chuẩn bị')).toBeInTheDocument()
    expect(within(status).getByText('(50%)')).toBeInTheDocument()
  })

  it('merges recent shop submissions and disputes into the activity feed', async () => {
    view()
    const feed = (await screen.findByRole('heading', { name: 'Hoạt động gần đây' })).closest(
      'article',
    )
    expect(await within(feed).findByText('Gian hàng mới nộp hồ sơ')).toBeInTheDocument()
    expect(within(feed).getByText(/Bánh Tráng Đại Lộc/)).toBeInTheDocument()
    expect(within(feed).getByText('Khiếu nại mới')).toBeInTheDocument()
    expect(within(feed).getByText('Quá hạn 48h')).toBeInTheDocument()
    const items = within(feed).getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('Gian hàng mới nộp hồ sơ')
  })

  it('shows an error with a retry when the stats cannot be loaded', async () => {
    getAdminPlatformStats.mockRejectedValueOnce(new Error('Network Error'))
    view()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    expect(await screen.findByText(/700\.000/)).toBeInTheDocument()
  })
})
