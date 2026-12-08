import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useCart } from '../cart/useCart'
import { getApiError } from '../services/api/apiClient'
import { rateAnswer } from '../services/api/chatbotApi'
import { cancelOrder } from '../services/api/orderApi'
import { actionTarget } from '../utils/chatActions'
import { formatMoney } from '../utils/formatMoney'

const shortId = (id) => `#${String(id).slice(-8).toUpperCase()}`

function price(item) {
  if (item.price == null) return 'Chưa có giá'
  if (!item.maxPrice || item.maxPrice === item.price) return formatMoney(item.price)
  return `${formatMoney(item.price)} – ${formatMoney(item.maxPrice)}`
}

/** The san pham tim duoc (muc E): anh, ten, gia, ton kho; them vao gio khi chi co mot phan loai. */
export function ChatProducts({ products, signedIn, returnTo }) {
  const cart = useCart()
  const navigate = useNavigate()
  const [state, setState] = useState({})
  if (!products?.length) return null

  async function add(item) {
    if (!signedIn) {
      navigate('/login', { state: { returnTo } })
      return
    }
    setState((current) => ({ ...current, [item.id]: 'busy' }))
    try {
      await cart.addItem({
        productId: item.id,
        variantId: item.variantId,
        shopId: item.shopId,
        quantity: 1,
      })
      setState((current) => ({ ...current, [item.id]: 'added' }))
    } catch (failure) {
      setState((current) => ({ ...current, [item.id]: getApiError(failure).message }))
    }
  }

  return (
    <ul className="chat-products" aria-label="Sản phẩm gợi ý">
      {products.map((item) => {
        const status = state[item.id]
        return (
          <li key={item.id} className="chat-product">
            <Link to={`/products/${encodeURIComponent(item.id)}`} className="chat-product__link">
              {item.image ? (
                <img src={item.image} alt="" loading="lazy" />
              ) : (
                <span className="chat-product__placeholder" aria-hidden="true" />
              )}
              <span>
                <strong>{item.name}</strong>
                <small>
                  {price(item)} · {item.inStock ? 'Còn hàng' : 'Tạm hết hàng'}
                  {item.ratingCount > 0 && ` · ${Number(item.rating).toFixed(1)}★`}
                </small>
              </span>
            </Link>
            {item.variantId && item.inStock && (
              <button
                type="button"
                className="chat-chip"
                disabled={status === 'busy' || status === 'added'}
                onClick={() => add(item)}
              >
                {status === 'added' ? 'Đã thêm vào giỏ' : 'Thêm vào giỏ'}
              </button>
            )}
            {status && !['busy', 'added'].includes(status) && (
              <small role="alert" className="chat-product__error">
                {status}
              </small>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * Nut hanh dong (muc C). "Huy don" (muc G) can bam xac nhan lan hai; viec huy goi order-service bang
 * token cua chinh nguoi dung, tro ly khong tu huy.
 */
export function ChatActions({ actions, returnTo, onNote }) {
  const navigate = useNavigate()
  const [confirming, setConfirming] = useState(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState({})
  // Nut san pham da co tren the san pham.
  const shown = (actions || []).filter((a) => !['view_product', 'add_to_cart'].includes(a.type))
  if (!shown.length) return null

  async function cancel(action) {
    setBusy(true)
    try {
      await cancelOrder(action.orderId)
      setDone((current) => ({ ...current, [action.orderId]: true }))
      onNote?.(`Đã hủy đơn ${shortId(action.orderId)}.`)
    } catch (failure) {
      onNote?.(`Chưa hủy được đơn ${shortId(action.orderId)}: ${getApiError(failure).message}`)
    } finally {
      setBusy(false)
      setConfirming(null)
    }
  }

  return (
    <div className="chat-actions" role="group" aria-label="Thao tác nhanh">
      {shown.map((action) => {
        const key = `${action.type}-${action.orderId || action.productId || ''}`
        if (action.type === 'cancel_order') {
          if (done[action.orderId]) {
            return (
              <span key={key} className="chat-muted">
                Đã hủy {shortId(action.orderId)}
              </span>
            )
          }
          if (confirming === key) {
            return (
              <span key={key} className="chat-confirm">
                Hủy đơn {shortId(action.orderId)}?
                <button
                  type="button"
                  className="chat-chip chat-chip--danger"
                  disabled={busy}
                  onClick={() => cancel(action)}
                >
                  Xác nhận hủy
                </button>
                <button
                  type="button"
                  className="chat-chip"
                  disabled={busy}
                  onClick={() => setConfirming(null)}
                >
                  Không
                </button>
              </span>
            )
          }
          return (
            <button
              key={key}
              type="button"
              className="chat-chip chat-chip--danger"
              onClick={() => setConfirming(key)}
            >
              {action.label}
            </button>
          )
        }
        const target = actionTarget(action)
        if (!target) return null
        return (
          <button
            key={key}
            type="button"
            className="chat-chip"
            onClick={() =>
              navigate(target, action.type === 'login' ? { state: { returnTo } } : undefined)
            }
          >
            {action.label}
          </button>
        )
      })}
    </div>
  )
}

/** 👍 / 👎 (muc I): chi cau tra loi da luu (nguoi da dang nhap, co messageId that). */
export function ChatFeedback({ messageId, value, onRated }) {
  const [rating, setRating] = useState(value || null)
  const [error, setError] = useState('')
  async function rate(next) {
    const previous = rating
    setRating(next)
    setError('')
    try {
      await rateAnswer(messageId, next)
      onRated?.(next)
    } catch (failure) {
      setRating(previous)
      setError(getApiError(failure).message)
    }
  }
  return (
    <div className="chat-feedback" role="group" aria-label="Đánh giá câu trả lời">
      <button
        type="button"
        aria-pressed={rating === 'up'}
        aria-label="Câu trả lời hữu ích"
        onClick={() => rate('up')}
      >
        👍
      </button>
      <button
        type="button"
        aria-pressed={rating === 'down'}
        aria-label="Câu trả lời chưa tốt"
        onClick={() => rate('down')}
      >
        👎
      </button>
      {rating && <small className="chat-muted">Cảm ơn bạn đã đánh giá</small>}
      {error && <small role="alert">{error}</small>}
    </div>
  )
}
