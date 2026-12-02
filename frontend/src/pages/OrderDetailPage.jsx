import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import AccountLayout from '../components/AccountLayout'
import Modal from '../components/Modal'
import {
  OrderItemsList,
  OrderStatusBadge,
  OrderTimeline,
  ReturnStatusBadge,
} from '../components/OrderParts'
import ReturnRequestDialog from '../components/ReturnRequestDialog'
import ReviewDialog from '../components/ReviewDialog'
import { StarRow } from '../components/ReviewParts'
import { useProductLookup, useShopLookup } from '../hooks/useCatalogLookup'
import { listMyReviews, REVIEW_STATUS } from '../services/api/reviewApi'
import { getApiError } from '../services/api/apiClient'
import DeliveryTrackingPanel from '../components/DeliveryTrackingPanel'
import {
  cancelOrder,
  completeOrder,
  disputeReturn,
  getOrder,
  listOrderReturns,
} from '../services/api/orderApi'
import { getPaymentByOrder, listPaymentRefunds } from '../services/api/paymentApi'
import { useReloadOnNotification } from '../notifications/events'
import { formatDateTime } from '../utils/formatDate'
import { paymentCode, PAYMENT_STATUS_LABELS } from '../utils/payment'
import { formatMoney } from '../utils/formatMoney'
import {
  canCancelOrder,
  canCompleteOrder,
  canRequestReturn,
  canReviewItem,
  groupItemsByShop,
  orderAddress,
  PAYMENT_METHOD_LABELS,
  returnableItems,
  returnDeadline,
  shortOrderId,
} from '../utils/order'
import '../components/accountForms.css'
import '../components/orders.css'
import EvidenceGallery from '../components/EvidenceGallery'

const DISPUTE_MAX = 500

// PBL6-33: trang thai van chuyen + ban do vi tri shipper theo thoi gian thuc.
function DeliveryStatus({ orderId, status, onStatusChange }) {
  if (
    !['PROCESSING', 'SHIPPED', 'DELIVERED', 'DELIVERY_FAILED', 'RETURNED_TO_SELLER'].includes(
      status,
    )
  )
    return null
  return (
    <DeliveryTrackingPanel orderId={orderId} orderStatus={status} onStatusChange={onStatusChange} />
  )
}

/**
 * Don tra truoc bi hoan ve shop: hien "Da hoan tien" / "Dang hoan tien" theo yeu cau hoan tien cua
 * payment-service (review PR 68 lan 2, muc 4.7).
 */
function RefundStatus({ payment }) {
  const [refunds, setRefunds] = useState(null)
  useEffect(() => {
    if (!payment?.id) return undefined
    let current = true
    listPaymentRefunds(payment.id)
      .then((items) => current && setRefunds(items || []))
      .catch(() => current && setRefunds([]))
    return () => {
      current = false
    }
  }, [payment?.id])
  if (!refunds || !refunds.length) return null
  const done = refunds.some((refund) => refund.status === 'COMPLETED')
  return (
    <p className={`order-refund order-refund--${done ? 'done' : 'pending'}`} role="status">
      {done ? 'Đã hoàn tiền' : 'Đang hoàn tiền'} cho đơn hàng này.
    </p>
  )
}

function ReturnCard({ item, onDispute }) {
  return (
    <li className="order-return">
      <div className="order-return__head">
        <strong>Yêu cầu trả hàng · {formatDateTime(item.createdAt)}</strong>
        <ReturnStatusBadge status={item.status} />
      </div>
      <p>Lý do: {item.reason}</p>
      <EvidenceGallery urls={item.evidenceUrls} />
      {item.sellerNote && <p>Phản hồi của gian hàng: {item.sellerNote}</p>}
      {item.adminNote && <p>Kết luận của sàn: {item.adminNote}</p>}
      {item.refundAmount != null && item.status === 'RESOLVED' && (
        <p>Số tiền hoàn: {formatMoney(item.refundAmount)}</p>
      )}
      {item.status === 'REJECTED' && (
        <button type="button" className="account-button" onClick={() => onDispute(item)}>
          Khiếu nại lên sàn
        </button>
      )}
    </li>
  )
}

function DisputeDialog({ item, onClose, onDone }) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  async function submit(event) {
    event.preventDefault()
    if (!reason.trim()) return setError('Vui lòng mô tả lý do khiếu nại.')
    setSaving(true)
    try {
      onDone(await disputeReturn(item.id, reason.trim()))
    } catch (failure) {
      setError(getApiError(failure).message)
      setSaving(false)
    }
  }
  return (
    <Modal
      title="Khiếu nại lên VMarket"
      description="Sàn sẽ xem xét bằng chứng của cả hai bên và đưa ra quyết định cuối cùng."
      onClose={onClose}
    >
      <form className="return-form" noValidate onSubmit={submit}>
        <label>
          <span>Lý do khiếu nại *</span>
          <textarea
            data-autofocus
            rows={4}
            maxLength={DISPUTE_MAX}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
        {error && (
          <p className="form-message form-message--error" role="alert">
            {error}
          </p>
        )}
        <div className="account-actions">
          <button
            type="button"
            className="account-button account-button--secondary"
            onClick={onClose}
          >
            Huỷ
          </button>
          <button type="submit" className="account-button" disabled={saving}>
            {saving ? 'Đang gửi…' : 'Gửi khiếu nại'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export default function OrderDetailPage() {
  const { orderId } = useParams()
  const location = useLocation()
  const [state, setState] = useState({
    status: 'loading',
    order: null,
    returns: [],
    payment: null,
    error: '',
  })
  const [notice, setNotice] = useState(location.state?.message || '')
  const [actionError, setActionError] = useState('')
  const [busy, setBusy] = useState('')
  const [dialog, setDialog] = useState(null)

  const load = useCallback(async () => {
    const [order, returns, payment] = await Promise.all([
      getOrder(orderId),
      listOrderReturns(orderId).catch(() => []),
      getPaymentByOrder(orderId).catch(() => null),
    ])
    setState({ status: 'ready', order, returns, payment, error: '' })
  }, [orderId])
  const reload = useCallback(() => load().catch(() => {}), [load])

  // Co thong bao moi (vd shop xac nhan, da giao): tai lai trang thai don dang xem.
  useReloadOnNotification(reload)

  // Mo san hop thoai tra hang khi den tu trang chi tiet giao dich ("Yeu cau tra hang / hoan tien").
  const openedReturn = useRef(false)
  useEffect(() => {
    if (openedReturn.current || !location.state?.openReturn || state.status !== 'ready') return
    openedReturn.current = true
    if (canRequestReturn(state.order, state.returns)) {
      setDialog({ type: 'return', items: returnableItems(state.order, state.returns) })
    }
  }, [location.state, state])

  useEffect(() => {
    load().catch((failure) =>
      setState({
        status: 'error',
        order: null,
        returns: [],
        payment: null,
        error: getApiError(failure).message,
      }),
    )
  }, [load])

  const order = state.order
  const shops = useShopLookup(order?.items.map((item) => item.shopId) || [])
  const products = useProductLookup(order?.items.map((item) => item.productId) || [])
  // Da nhan hang: doc danh gia cua toi; con viet duoc hay khong con tuy san pham da tra hang chua.
  const received = ['DELIVERED', 'COMPLETED'].includes(order?.status)
  // productId -> danh gia cua toi trong don nay (moi san pham trong mot don chi danh gia mot lan).
  const [reviews, setReviews] = useState({ orderId: null, byProduct: {} })

  useEffect(() => {
    if (!received) return undefined
    let current = true
    listMyReviews({ orderId })
      .then((page) => {
        if (!current) return
        const byProduct = Object.fromEntries((page.items || []).map((r) => [r.productId, r]))
        setReviews({ orderId, byProduct })
      })
      .catch(() => current && setReviews({ orderId, byProduct: {} }))
    return () => {
      current = false
    }
  }, [orderId, received])

  const myReviews = reviews.orderId === orderId ? reviews.byProduct : null

  function renderReview(item) {
    if (!received || !myReviews) return null
    const review = myReviews[item.productId]
    if (!review && !canReviewItem(order, item, state.returns)) return null
    return (
      <span className="order-item__review">
        {review?.status === REVIEW_STATUS.returned ? (
          <span className="order-item__reviewed">
            Đánh giá không còn hiển thị vì sản phẩm đã trả hàng / hoàn tiền
          </span>
        ) : review ? (
          <span className="order-item__reviewed">
            Đã đánh giá <StarRow value={review.rating} size={12} />
          </span>
        ) : (
          <button
            type="button"
            className="account-button account-button--secondary"
            onClick={() => setDialog({ type: 'review', item })}
          >
            Đánh giá
          </button>
        )}
      </span>
    )
  }

  async function run(name, action, message) {
    if (busy) return
    setBusy(name)
    setActionError('')
    setNotice('')
    try {
      await action()
      if (message) setNotice(message)
      await load()
    } catch (failure) {
      setActionError(failure.response ? getApiError(failure).message : failure.message)
    } finally {
      setBusy('')
    }
  }

  let body
  if (state.status === 'loading') {
    body = (
      <p className="account-notice" role="status">
        Đang tải đơn hàng…
      </p>
    )
  } else if (state.status === 'error') {
    body = (
      <div className="account-card account-state">
        <p role="alert">{state.error}</p>
        <Link className="account-button" to="/profile/orders">
          Về danh sách đơn
        </Link>
      </div>
    )
  } else {
    const returnable = returnableItems(order, state.returns)
    const deadline = returnDeadline(order)
    body = (
      <>
        <div className="account-card order-detail__head">
          <div>
            <Link className="link-button" to="/profile/orders">
              ‹ Đơn mua
            </Link>
            <h1>Đơn {shortOrderId(order.id)}</h1>
            <small>Đặt lúc {formatDateTime(order.createdAt)}</small>
          </div>
          <OrderStatusBadge status={order.status} />
        </div>
        {notice && (
          <p className="account-notice account-notice--success" role="status">
            {notice}
          </p>
        )}
        {actionError && (
          <p className="account-notice account-notice--warning" role="alert">
            {actionError}
          </p>
        )}
        <section className="account-card order-detail__section" aria-label="Tiến trình">
          <OrderTimeline status={order.status} />
          <DeliveryStatus orderId={order.id} status={order.status} onStatusChange={reload} />
          {order.status === 'WAITING_PAYMENT' && order.paymentExpiresAt && (
            <p className="order-detail__hint">
              Thanh toán trước {formatDateTime(order.paymentExpiresAt)}, sau thời hạn này đơn sẽ tự
              huỷ.
            </p>
          )}
          {order.status === 'DELIVERED' && deadline && (
            <p className="order-detail__hint">
              Bạn có thể yêu cầu trả hàng đến {formatDateTime(deadline)}. Đơn tự hoàn tất sau thời
              hạn này.
            </p>
          )}
          {order.status === 'COMPLETED' && deadline && canRequestReturn(order, state.returns) && (
            <p className="order-detail__hint">
              Bạn vẫn có thể yêu cầu trả hàng / hoàn tiền đến {formatDateTime(deadline)}.
            </p>
          )}
          <div className="order-detail__actions">
            {order.status === 'WAITING_PAYMENT' && order.paymentMethod === 'VNPAY' && (
              <Link className="account-button" to={`/payment/${encodeURIComponent(order.id)}`}>
                Thanh toán ngay
              </Link>
            )}
            {canCompleteOrder(order) && (
              <button
                type="button"
                className="account-button"
                disabled={Boolean(busy)}
                onClick={() =>
                  run('complete', () => completeOrder(order.id), 'Cảm ơn bạn! Đơn đã hoàn thành.')
                }
              >
                Đã nhận được hàng
              </button>
            )}
            {canRequestReturn(order, state.returns) && (
              <button
                type="button"
                className="account-button account-button--secondary"
                onClick={() => setDialog({ type: 'return', items: returnable })}
              >
                Yêu cầu trả hàng / hoàn tiền
              </button>
            )}
            {canCancelOrder(order) && (
              <button
                type="button"
                className="account-button account-button--danger"
                disabled={Boolean(busy)}
                onClick={() => setDialog({ type: 'cancel' })}
              >
                Huỷ đơn hàng
              </button>
            )}
          </div>
        </section>

        <div className="order-detail__grid">
          <section className="account-card order-detail__section" aria-labelledby="order-address">
            <h2 id="order-address">Địa chỉ nhận hàng</h2>
            <p>
              <strong>{order.recipientName}</strong> · {order.phone}
            </p>
            <p>{orderAddress(order)}</p>
            {order.note && <p className="order-detail__hint">Ghi chú: {order.note}</p>}
          </section>
          <section className="account-card order-detail__section" aria-labelledby="order-payment">
            <h2 id="order-payment">Thanh toán</h2>
            <p>{PAYMENT_METHOD_LABELS[order.paymentMethod] || order.paymentMethod}</p>
            <p className="order-detail__hint">Phí vận chuyển: Miễn phí</p>
            <p className="order-detail__total">
              Tổng tiền hàng <strong>{formatMoney(order.totalAmount)}</strong>
            </p>
            {order.status === 'RETURNED_TO_SELLER' && state.payment && (
              <RefundStatus payment={state.payment} />
            )}
            {state.payment && (
              <p>
                Giao dịch {paymentCode(state.payment)}:{' '}
                {PAYMENT_STATUS_LABELS[state.payment.status] || state.payment.status} ·{' '}
                <Link to={`/profile/payments/${state.payment.id}`}>Xem giao dịch</Link>
              </p>
            )}
          </section>
        </div>

        {groupItemsByShop(order.items).map((group) => (
          <section
            key={group.shopId}
            className="account-card order-detail__section"
            aria-label={shops[group.shopId]?.value?.name || 'Gian hàng'}
          >
            <h2>
              <Link to={`/shops/${encodeURIComponent(group.shopId)}`}>
                {shops[group.shopId]?.value?.name || 'Gian hàng'}
              </Link>
            </h2>
            <OrderItemsList items={group.items} renderExtra={renderReview} />
          </section>
        ))}

        {state.returns.length > 0 && (
          <section className="account-card order-detail__section" aria-labelledby="order-returns">
            <h2 id="order-returns">Yêu cầu trả hàng</h2>
            <ul className="order-returns">
              {state.returns.map((item) => (
                <ReturnCard
                  key={item.id}
                  item={item}
                  onDispute={(target) => setDialog({ type: 'dispute', item: target })}
                />
              ))}
            </ul>
          </section>
        )}
      </>
    )
  }

  return (
    <AccountLayout title="Đơn mua" current="/profile/orders">
      <section className="order-detail" aria-label="Chi tiết đơn hàng">
        {body}
      </section>
      {dialog?.type === 'cancel' && (
        <Modal
          title="Huỷ đơn hàng?"
          description="Hàng được trả lại kho; đơn đã thanh toán qua VNPay sẽ được hoàn tiền."
          onClose={() => setDialog(null)}
        >
          <div className="account-actions">
            <button
              type="button"
              className="account-button account-button--secondary"
              data-autofocus
              onClick={() => setDialog(null)}
            >
              Giữ đơn
            </button>
            <button
              type="button"
              className="account-button account-button--danger"
              onClick={() => {
                setDialog(null)
                run('cancel', () => cancelOrder(order.id), 'Đã huỷ đơn hàng.')
              }}
            >
              Huỷ đơn
            </button>
          </div>
        </Modal>
      )}
      {dialog?.type === 'return' && (
        <ReturnRequestDialog
          order={order}
          items={dialog.items}
          onClose={() => setDialog(null)}
          onCreated={() => {
            setDialog(null)
            setNotice('Đã gửi yêu cầu trả hàng. Gian hàng sẽ phản hồi trong 48 giờ.')
            load()
          }}
        />
      )}
      {dialog?.type === 'review' && (
        <ReviewDialog
          key={dialog.item.id}
          orderId={order.id}
          item={dialog.item}
          product={products[dialog.item.productId]?.value}
          onClose={() => setDialog(null)}
          onCreated={(created, message) => {
            // Hop thoai nay co the da dong (Escape luc dang luu) va nguoi dung da mo hop thoai khac:
            // chi dong dung hop thoai da gui danh gia, khong dong ban nhap dang viet.
            const opened = dialog
            setDialog((current) => (current === opened ? null : current))
            if (created) {
              setReviews((current) => ({
                orderId,
                byProduct: { ...current.byProduct, [created.productId]: created },
              }))
              setNotice('Cảm ơn bạn đã đánh giá sản phẩm!')
            } else {
              setNotice(message || 'Bạn đã đánh giá sản phẩm này.')
              listMyReviews({ orderId })
                .then((page) =>
                  setReviews({
                    orderId,
                    byProduct: Object.fromEntries((page.items || []).map((r) => [r.productId, r])),
                  }),
                )
                .catch(() => {})
            }
          }}
        />
      )}
      {dialog?.type === 'dispute' && (
        <DisputeDialog
          item={dialog.item}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null)
            setNotice('Đã gửi khiếu nại. VMarket sẽ phân xử và thông báo kết quả.')
            load()
          }}
        />
      )}
    </AccountLayout>
  )
}
