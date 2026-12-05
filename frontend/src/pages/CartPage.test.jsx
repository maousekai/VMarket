// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthContext } from '../auth/useAuth'
import { CartProvider } from '../cart/CartProvider'
import { withQuantity } from '../cart/cartMath'
import CartPage from './CartPage'
import AddToCartActions from '../components/AddToCartActions'
import { resetCatalogLookup } from '../hooks/useCatalogLookup'
import {
  addCartItem,
  getCart,
  removeCartItem,
  updateCartItemQuantity,
  validateCart,
} from '../services/api/cartApi'
import { getProduct } from '../services/api/productApi'
import { getPublicShop } from '../services/api/shopApi'

vi.mock('../services/api/cartApi', async (importOriginal) => ({
  ...(await importOriginal()),
  addCartItem: vi.fn(),
  getCart: vi.fn(),
  removeCartItem: vi.fn(),
  updateCartItemQuantity: vi.fn(),
  validateCart: vi.fn(),
}))
vi.mock('../services/api/productApi', () => ({ getProduct: vi.fn() }))
vi.mock('../services/api/shopApi', () => ({ getPublicShop: vi.fn() }))

const line = (productId, variantId, shopId, quantity, unitPrice) => ({
  productId,
  variantId,
  shopId,
  quantity,
  unitPrice,
  lineTotal: quantity * unitPrice,
})

const cartOf = (...items) => {
  const byShop = new Map()
  items.forEach((item) => byShop.set(item.shopId, [...(byShop.get(item.shopId) || []), item]))
  return withQuantity(
    {
      userId: 'u1',
      groups: [...byShop].map(([shopId, groupItems]) => ({
        shopId,
        items: groupItems,
        subtotal: 0,
      })),
    },
    'none',
    0,
  )
}

const polo = line('p1', 'v1', 's1', 2, 249000)
const mug = line('p2', 'v2', 's2', 1, 120000)

const session = { userId: 'u1', status: 'ACTIVE', roles: ['BUYER'], email: 'a@b.c' }
const auth = (value = session) => ({ session: value, bootstrapState: 'ready' })

function renderWithCart(ui, { path = '/cart', user = session } = {}) {
  return render(
    <AuthContext.Provider value={auth(user)}>
      <MemoryRouter initialEntries={[path]}>
        <CartProvider>
          <Routes>
            <Route path="/cart" element={ui} />
            <Route path="/checkout" element={<p>Trang thanh toán</p>} />
            <Route path="/login" element={<p>Trang đăng nhập</p>} />
            <Route path="/products/:id" element={ui} />
            <Route path="/admin" element={ui} />
          </Routes>
        </CartProvider>
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  resetCatalogLookup()
  getCart.mockResolvedValue(cartOf(polo, mug))
  getProduct.mockImplementation(async (id) => ({
    product: {
      id,
      name: id === 'p1' ? 'Áo polo' : 'Ly gốm',
      imageUrls: [],
      variants: [{ id: id === 'p1' ? 'v1' : 'v2', attributes: { Size: 'L' }, availableStock: 5 }],
    },
  }))
  getPublicShop.mockImplementation(async (id) => ({
    id,
    name: id === 's1' ? 'Danang Apparel' : 'Gốm Mộc',
  }))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('withQuantity', () => {
  it('recomputes line, group and cart totals and drops empty lines', () => {
    const cart = cartOf(polo, mug)
    expect(cart.totalAmount).toBe(618000)
    const next = withQuantity(cart, 'p1::v1', 3)
    expect(next.groups[0].subtotal).toBe(747000)
    expect(next.totalQuantity).toBe(4)
    const removed = withQuantity(cart, 'p2::v2', 0)
    expect(removed.groups).toHaveLength(1)
  })
})

describe('CartPage', () => {
  it('loads the cart for a buyer who also holds the admin role', async () => {
    renderWithCart(<CartPage />, { user: { ...session, roles: ['BUYER', 'ADMIN'] } })
    expect(await screen.findByRole('region', { name: 'Danang Apparel' })).toBeInTheDocument()
    expect(getCart).toHaveBeenCalled()
  })

  it('skips the cart call while a buyer-admin is inside the admin area', async () => {
    renderWithCart(<p>Quản trị</p>, {
      path: '/admin',
      user: { ...session, roles: ['BUYER', 'ADMIN'] },
    })
    expect(await screen.findByText('Quản trị')).toBeInTheDocument()
    expect(getCart).not.toHaveBeenCalled()
  })

  it('groups items by shop with product details and totals', async () => {
    renderWithCart(<CartPage />)
    const apparel = await screen.findByRole('region', { name: 'Danang Apparel' })
    expect(within(apparel).getByRole('link', { name: 'Áo polo' })).toBeInTheDocument()
    expect(within(apparel).getByText('Size: L')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Gốm Mộc' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Giỏ hàng/ })).toHaveTextContent('3 sản phẩm')
  })

  it('updates quantity optimistically and rolls back when the server refuses', async () => {
    updateCartItemQuantity.mockRejectedValue({
      response: { status: 400, data: { error: { code: 'X', message: 'Không đổi được số lượng' } } },
    })
    renderWithCart(<CartPage />)
    const apparel = await screen.findByRole('region', { name: 'Danang Apparel' })
    vi.useFakeTimers()
    fireEvent.click(within(apparel).getByRole('button', { name: 'Tăng' }))
    fireEvent.click(within(apparel).getByRole('button', { name: 'Tăng' }))
    expect(within(apparel).getByRole('textbox', { name: 'Số lượng' })).toHaveValue('4')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500)
    })
    vi.useRealTimers()
    expect(updateCartItemQuantity).toHaveBeenCalledTimes(1)
    expect(updateCartItemQuantity).toHaveBeenCalledWith('p1', 'v1', 4)
    expect(await within(apparel).findByText('Không đổi được số lượng')).toBeInTheDocument()
    expect(within(apparel).getByRole('textbox', { name: 'Số lượng' })).toHaveValue('2')
  })

  it('totals only the selected lines and starts at zero', async () => {
    renderWithCart(<CartPage />)
    const summary = await screen.findByRole('complementary', { name: 'Tóm tắt đơn hàng' })
    expect(within(summary).getByText(/0\s*₫/, { selector: 'strong' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Chọn sản phẩm để đặt hàng' })).toBeDisabled()
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Chọn Ly gốm' }))
    expect(within(summary).getByText(/120\.000/, { selector: 'strong' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tiến hành đặt hàng (1)' })).toBeEnabled()
  })

  it('goes to checkout with the selected lines, ignoring issues of other lines', async () => {
    validateCart.mockResolvedValue({
      ok: false,
      issues: [{ productId: 'p1', variantId: 'v1', type: 'OUT_OF_STOCK', availableStock: 0 }],
    })
    renderWithCart(<CartPage />)
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Chọn Ly gốm' }))
    fireEvent.click(screen.getByRole('button', { name: 'Tiến hành đặt hàng (1)' }))
    expect(await screen.findByText('Trang thanh toán')).toBeInTheDocument()
    expect(JSON.parse(sessionStorage.getItem('vmarket.checkoutLines'))).toEqual(['p2::v2'])
  })

  it('shows price and stock warnings and fixes a changed price', async () => {
    validateCart.mockResolvedValue({
      ok: false,
      issues: [
        {
          productId: 'p1',
          variantId: 'v1',
          type: 'PRICE_CHANGED',
          cartPrice: 249000,
          currentPrice: 259000,
        },
        { productId: 'p2', variantId: 'v2', type: 'OUT_OF_STOCK', availableStock: 0 },
      ],
    })
    removeCartItem.mockResolvedValue(cartOf(mug))
    addCartItem.mockResolvedValue(cartOf({ ...polo, unitPrice: 259000, lineTotal: 518000 }, mug))
    renderWithCart(<CartPage />)
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Chọn tất cả' }))
    fireEvent.click(screen.getByRole('button', { name: 'Tiến hành đặt hàng (2)' }))
    const apparel = screen.getByRole('region', { name: 'Danang Apparel' })
    expect(await within(apparel).findByText(/Giá đã đổi từ/)).toBeInTheDocument()
    expect(
      within(screen.getByRole('region', { name: 'Gốm Mộc' })).getByText('Sản phẩm đã hết hàng.'),
    ).toBeInTheDocument()
    // /validate ghi gia moi vao gio nen trang tai lai gio sau khi validate bi chan
    await waitFor(() => expect(getCart.mock.calls.length).toBeGreaterThanOrEqual(2))
    fireEvent.click(within(apparel).getByRole('button', { name: 'Cập nhật giá mới' }))
    await waitFor(() =>
      expect(addCartItem).toHaveBeenCalledWith(
        expect.objectContaining({
          productId: 'p1',
          variantId: 'v1',
          quantity: 2,
          unitPrice: 259000,
        }),
      ),
    )
    expect(within(apparel).queryByText(/Giá đã đổi từ/)).not.toBeInTheDocument()
  })

  it('shows the price change carried back from checkout without validating again', async () => {
    const validation = {
      ok: false,
      issues: [
        {
          productId: 'p1',
          variantId: 'v1',
          type: 'PRICE_CHANGED',
          cartPrice: 249000,
          currentPrice: 259000,
        },
      ],
    }
    renderWithCart(<CartPage />, {
      path: { pathname: '/cart', state: { validation, message: 'Giá sản phẩm vừa thay đổi.' } },
    })
    const apparel = await screen.findByRole('region', { name: 'Danang Apparel' })
    expect(await within(apparel).findByText(/Giá đã đổi từ/)).toBeInTheDocument()
    expect(validateCart).not.toHaveBeenCalled()
  })

  it('removes the selected items after confirmation', async () => {
    removeCartItem.mockResolvedValue(cartOf(mug))
    renderWithCart(<CartPage />)
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Chọn Áo polo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Xoá đã chọn (1)' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xoá' }))
    await waitFor(() => expect(removeCartItem).toHaveBeenCalledWith('p1', 'v1'))
    await waitFor(() => expect(screen.queryByText('Áo polo')).not.toBeInTheDocument())
  })

  it('waits for a slow quantity update before validating the cart', async () => {
    let finish
    updateCartItemQuantity.mockImplementation(
      () =>
        new Promise((resolve) => (finish = () => resolve(cartOf({ ...polo, quantity: 3 }, mug)))),
    )
    validateCart.mockResolvedValue({ ok: true, issues: [] })
    renderWithCart(<CartPage />)
    const apparel = await screen.findByRole('region', { name: 'Danang Apparel' })
    fireEvent.click(within(apparel).getByRole('checkbox', { name: 'Chọn Áo polo' }))
    fireEvent.click(within(apparel).getByRole('button', { name: 'Tăng' }))
    fireEvent.click(screen.getByRole('button', { name: 'Tiến hành đặt hàng (1)' }))
    // flush() gui ngay PATCH dang hen gio va cho no, khong bo qua sau mot thoi gian.
    await waitFor(() => expect(updateCartItemQuantity).toHaveBeenCalledWith('p1', 'v1', 3))
    // Truoc day flush() chi cho toi da 4 giay roi van kiem tra gio voi so luong cu.
    vi.useFakeTimers({ shouldAdvanceTime: true })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    vi.useRealTimers()
    expect(validateCart).not.toHaveBeenCalled()
    await act(async () => finish())
    expect(await screen.findByText('Trang thanh toán')).toBeInTheDocument()
    expect(validateCart).toHaveBeenCalledTimes(1)
  })

  it('blocks checkout when the pending quantity update fails', async () => {
    updateCartItemQuantity.mockRejectedValue({
      response: { status: 400, data: { error: { code: 'X', message: 'Không đổi được số lượng' } } },
    })
    renderWithCart(<CartPage />)
    const apparel = await screen.findByRole('region', { name: 'Danang Apparel' })
    fireEvent.click(within(apparel).getByRole('checkbox', { name: 'Chọn Áo polo' }))
    fireEvent.click(within(apparel).getByRole('button', { name: 'Tăng' }))
    fireEvent.click(screen.getByRole('button', { name: 'Tiến hành đặt hàng (1)' }))
    expect((await screen.findAllByText('Không đổi được số lượng')).length).toBeGreaterThan(0)
    expect(validateCart).not.toHaveBeenCalled()
    expect(screen.queryByText('Trang thanh toán')).not.toBeInTheDocument()
  })

  it('removes several lines one after another and ignores stale snapshots', async () => {
    const calls = []
    removeCartItem.mockImplementation(async (productId) => {
      calls.push(productId)
      // Response cua DELETE dau van con dong thu hai; response cuoi la gio rong.
      return productId === 'p1' ? cartOf(mug) : cartOf()
    })
    renderWithCart(<CartPage />)
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Chọn tất cả' }))
    fireEvent.click(screen.getByRole('button', { name: 'Xoá đã chọn (2)' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xoá' }))
    await waitFor(() => expect(removeCartItem).toHaveBeenCalledTimes(2))
    expect(calls).toEqual(['p1', 'p2'])
    await waitFor(() => expect(screen.queryByText('Ly gốm')).not.toBeInTheDocument())
    expect(screen.queryByText('Áo polo')).not.toBeInTheDocument()
  })

  it('shows the empty state', async () => {
    getCart.mockResolvedValue({ groups: [], totalQuantity: 0, totalAmount: 0 })
    renderWithCart(<CartPage />)
    expect(await screen.findByRole('heading', { name: 'Giỏ hàng đang trống' })).toBeInTheDocument()
  })
})

describe('AddToCartActions', () => {
  const product = { id: 'p1', shopId: 's1' }
  const variant = { id: 'v1', price: 249000 }

  it('adds the selected variant without sending a price', async () => {
    addCartItem.mockResolvedValue(cartOf(polo))
    renderWithCart(<AddToCartActions product={product} variant={variant} quantity={2} />, {
      path: '/products/p1',
    })
    fireEvent.click(screen.getByRole('button', { name: 'Thêm vào giỏ hàng' }))
    expect(await screen.findByText(/Đã thêm 2 sản phẩm vào giỏ/)).toBeInTheDocument()
    expect(addCartItem).toHaveBeenCalledWith({
      productId: 'p1',
      variantId: 'v1',
      shopId: 's1',
      quantity: 2,
    })
  })

  it('sends guests to login', async () => {
    renderWithCart(<AddToCartActions product={product} variant={variant} quantity={1} />, {
      path: '/products/p1',
      user: null,
    })
    fireEvent.click(screen.getByRole('button', { name: 'Mua ngay' }))
    expect(await screen.findByText('Trang đăng nhập')).toBeInTheDocument()
    expect(addCartItem).not.toHaveBeenCalled()
  })

  it('is disabled for a sold-out variant', () => {
    renderWithCart(<AddToCartActions product={product} variant={variant} quantity={1} soldOut />, {
      path: '/products/p1',
    })
    expect(screen.getByRole('button', { name: 'Thêm vào giỏ hàng' })).toBeDisabled()
  })
})
