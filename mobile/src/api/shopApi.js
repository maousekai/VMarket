import client from './client'

// API mua hang cho nguoi mua (cung endpoint web dang dung): san pham, gio hang, dat don, thanh
// toan VNPay / COD, dia chi va ho so. Tat ca di qua API Gateway.

/** Khoa chong gui trung: cung mot thao tac gui lai thi dung lai khoa, thao tac moi tao khoa moi. */
export function newIdempotencyKey() {
  const random = () =>
    Math.floor(Math.random() * 0x100000000)
      .toString(16)
      .padStart(8, '0')
  return `${Date.now().toString(16)}${random()}${random()}`.slice(0, 32)
}

const keyed = (key) => ({ headers: { 'Idempotency-Key': key || newIdempotencyKey() } })
const enc = encodeURIComponent

// ---------------------------------------------------------------- san pham

export const PRODUCT_SORT = Object.freeze({
  relevant: 'NEWEST',
  bestSelling: 'BEST_SELLING',
  priceAsc: 'PRICE_ASC',
  priceDesc: 'PRICE_DESC',
})

/** {content, page, size, totalElements, totalPages} */
export async function browseProducts({
  keyword,
  categoryId,
  shopId,
  minPrice,
  maxPrice,
  sort = PRODUCT_SORT.relevant,
  page = 0,
  size = 20,
  signal,
} = {}) {
  const params = { sort, page, size }
  if (keyword?.trim()) params.q = keyword.trim()
  if (categoryId) params.categoryId = categoryId
  if (shopId) params.shopId = shopId
  if (Number.isFinite(minPrice)) params.minPrice = minPrice
  if (Number.isFinite(maxPrice)) params.maxPrice = maxPrice
  return (await client.get('/api/products', { params, signal })).data
}

export const listCategories = async () => (await client.get('/api/products/categories')).data

/** {product, similarProducts}; 404 khi san pham an hoac bi go. */
export const getProduct = async (productId, signal) =>
  (await client.get(`/api/products/${enc(productId)}`, { signal })).data

export const getShop = async (shopId) => (await client.get(`/api/shops/${enc(shopId)}`)).data

// ---------------------------------------------------------------- gio hang

/** {groups:[{shopId, items:[{productId, variantId, shopId, quantity, unitPrice, lineTotal}], subtotal}], totalQuantity, totalAmount} */
export const getCart = async () => (await client.get('/api/cart')).data

export const addCartItem = async ({ productId, variantId, shopId, quantity }) =>
  (
    await client.post('/api/cart/items', {
      productId,
      variantId: variantId || null,
      shopId,
      quantity,
    })
  ).data

const itemConfig = (variantId) => (variantId ? { params: { variantId } } : undefined)

export const updateCartItem = async (productId, variantId, quantity) =>
  (await client.patch(`/api/cart/items/${enc(productId)}`, { quantity }, itemConfig(variantId)))
    .data

export const removeCartItem = async (productId, variantId) =>
  (await client.delete(`/api/cart/items/${enc(productId)}`, itemConfig(variantId))).data

/** {ok, issues:[{productId, variantId, type, message, cartPrice, currentPrice, availableStock}]} */
export const validateCart = async () => (await client.post('/api/cart/validate')).data

// ---------------------------------------------------------------- don hang

export const PAYMENT_METHOD = Object.freeze({ cod: 'COD', vnpay: 'VNPAY' })

/** Moi gian hang mot don; tra danh sach don vua tao. */
export const checkoutOrders = async ({ addressId, note, paymentMethod, items }, key) =>
  (
    await client.post(
      '/api/orders/checkout',
      { addressId, note: note?.trim() || null, paymentMethod, items },
      keyed(key),
    )
  ).data

export const listMyOrders = async (signal) => (await client.get('/api/orders', { signal })).data

export const getOrder = async (orderId, signal) =>
  (await client.get(`/api/orders/${enc(orderId)}`, { signal })).data

export const cancelOrder = async (orderId) =>
  (await client.put(`/api/orders/${enc(orderId)}/cancel`)).data

/** Nguoi mua xac nhan da nhan hang (DELIVERED -> COMPLETED). */
export const completeOrder = async (orderId) =>
  (await client.post(`/api/orders/${enc(orderId)}/complete`)).data

// ---------------------------------------------------------------- tra hang

/** Tra ca don hoac mot phan; trong 7 ngay ke tu khi giao (409 RETURN_WINDOW_EXPIRED). */
export const createReturn = async (orderId, { reason, evidenceUrls, items }) =>
  (await client.post(`/api/orders/${enc(orderId)}/returns`, { reason, evidenceUrls, items })).data

export const listOrderReturns = async (orderId) =>
  (await client.get(`/api/orders/${enc(orderId)}/returns`)).data

/** Khieu nai khi gian hang tu choi (REJECTED -> DISPUTED, Admin phan xu). */
export const disputeReturn = async (returnId, reason) =>
  (await client.post(`/api/orders/returns/${enc(returnId)}/dispute`, { reason })).data

export const uploadReturnEvidence = (asset) => uploadImage('/api/orders/returns/evidence', asset)

// ---------------------------------------------------------------- thanh toan (VNPay / COD)

export const isVnpayEnabled = async () =>
  (await client.get('/api/payments/methods')).data?.vnpayEnabled === true

/** Tao hoac lay lai giao dich cua don; VNPay tra checkoutUrl. */
export const createPayment = async (orderId) =>
  (await client.post('/api/payments', { orderId })).data

export const getPaymentByOrder = async (orderId) =>
  (await client.get(`/api/payments/orders/${enc(orderId)}`)).data

/** Gui nguyen query vnp_* (bat tu WebView) de payment-service xac thuc chu ky. */
export const confirmVnpayReturn = async (search) =>
  (await client.get(`/api/payments/vnpay/return${search}`)).data

// ---------------------------------------------------------------- ho so va dia chi

export const getMyProfile = async () => (await client.get('/api/users/me')).data

export const updateMyProfile = async (changes, key) =>
  (await client.put('/api/users/me', changes, keyed(key))).data

export const changeMyPassword = async ({ currentPassword, newPassword }) =>
  (await client.put('/api/users/me/password', { currentPassword, newPassword })).data

const addressesUrl = '/api/users/me/addresses'

export const listMyAddresses = async () => (await client.get(addressesUrl)).data

export const createAddress = async (address, key) =>
  (await client.post(addressesUrl, address, keyed(key))).data

export const updateAddress = async (addressId, address, key) =>
  (await client.put(`${addressesUrl}/${enc(addressId)}`, address, keyed(key))).data

export const deleteAddress = async (addressId) => {
  await client.delete(`${addressesUrl}/${enc(addressId)}`, keyed())
}

export const setDefaultAddress = async (addressId) =>
  (await client.put(`${addressesUrl}/${enc(addressId)}/default`, null, keyed())).data

// ---------------------------------------------------------------- thong bao

export const listNotifications = async ({ page = 0, size = 20 } = {}, signal) =>
  (await client.get('/api/notifications', { params: { page, size }, signal })).data

export const markNotificationRead = async (id) =>
  (await client.patch(`/api/notifications/${enc(id)}/read`)).data

export const markAllNotificationsRead = async () =>
  (await client.patch('/api/notifications/read-all')).data

/** {count}: so thong bao chua doc (badge chuong tren app bar). */
export const getUnreadNotificationCount = async () =>
  (await client.get('/api/notifications/unread-count')).data

/** {categories: [{key, label, email, push}]}: nhom thong bao va kenh email/push dang bat. */
export const getNotificationPreferences = async () =>
  (await client.get('/api/notifications/preferences')).data

/** Chi gui nhom can doi; backend giu nguyen cac nhom khong co trong body. */
export const updateNotificationPreferences = async (categories) =>
  (await client.put('/api/notifications/preferences', { categories })).data

// ---------------------------------------------------------------- tai anh len

const UPLOAD_TIMEOUT_MS = 45_000

const MULTIPART = { 'Content-Type': 'multipart/form-data' }

/** Asset cua expo-image-picker -> multipart `file`. */
function fileBody(asset) {
  const body = new FormData()
  body.append('file', {
    uri: asset.uri,
    name: asset.fileName || 'photo.jpg',
    type: asset.mimeType || 'image/jpeg',
  })
  return body
}

/** Tai mot anh len; server tra {url} de gui kem form sau. */
export async function uploadImage(url, asset) {
  return (
    await client.post(url, fileBody(asset), {
      headers: MULTIPART,
      timeout: UPLOAD_TIMEOUT_MS,
    })
  ).data
}

export const uploadAvatar = (asset) => uploadImage('/api/users/me/avatar', asset)

// ---------------------------------------------------------------- danh gia (cong khai + nguoi mua)

const reviewPage = ({ rating, page = 0, size = 10 } = {}) => ({
  params: rating ? { rating, page, size } : { page, size },
})

/** {items, page, size, totalElements, totalPages} */
export const getProductReviews = async (productId, query) =>
  (await client.get(`/api/reviews/products/${enc(productId)}`, reviewPage(query))).data

/** {average, count, distribution: {"1": n, ..., "5": n}} */
export const getProductRatingSummary = async (productId) =>
  (await client.get(`/api/reviews/products/${enc(productId)}/summary`)).data

export const getShopReviews = async (shopId, query) =>
  (await client.get(`/api/reviews/shops/${enc(shopId)}`, reviewPage(query))).data

export const getShopRatingSummary = async (shopId) =>
  (await client.get(`/api/reviews/shops/${enc(shopId)}/summary`)).data

/** Danh gia cua toi trong mot don: biet san pham nao da danh gia. */
export const listMyReviews = async (orderId) =>
  (await client.get('/api/reviews/me', { params: { orderId, page: 0, size: 50 } })).data

/** 409 REVIEW_ALREADY_EXISTS khi san pham trong don da duoc danh gia. */
export const createReview = async ({ orderId, productId, rating, comment, imageUrls }) =>
  (
    await client.post('/api/reviews', {
      orderId,
      productId,
      rating,
      comment: comment?.trim() || null,
      imageUrls,
    })
  ).data

export const uploadReviewImage = (asset) => uploadImage('/api/reviews/media', asset)

// ---------------------------------------------------------------- goi y va tim kiem AI

const items = (data) => (Array.isArray(data?.items) ? data.items : [])

/** "Danh cho ban": ca nhan hoa theo token, chua co lich su thi la san pham pho bien. */
export const getForYou = async ({ limit = 8 } = {}) =>
  items((await client.get('/api/ai/recommendations/for-you', { params: { limit } })).data)

/** Ghi nhan luot xem (bo qua loi: khong anh huong trang san pham). */
export const trackProductView = (productId) =>
  client.post('/api/ai/recommendations/events', { productId, action: 'view' }).catch(() => null)

/** Ten san pham goi y khi go (>= 2 ky tu): [{id, name}]. */
export async function suggestProducts(keyword, signal) {
  const value = keyword.trim().slice(0, 200)
  if (value.length < 2) return []
  const { data } = await client.get('/api/ai/search/suggestions', {
    params: { keyword: value, limit: 8 },
    signal,
  })
  return Array.isArray(data?.results) ? data.results : []
}

/** San pham giong anh (<= 10 MB), da sap theo `similarity`. */
export async function searchByImage(asset) {
  const { data } = await client.post('/api/ai/search/image', fileBody(asset), {
    params: { limit: 20 },
    headers: MULTIPART,
    timeout: UPLOAD_TIMEOUT_MS,
  })
  return Array.isArray(data?.results) ? data.results : []
}
