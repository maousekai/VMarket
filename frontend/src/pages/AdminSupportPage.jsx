import { useEffect, useState } from 'react'
import Modal from '../components/Modal'
import { getApiError } from '../services/api/apiClient'
import {
  closeTicket,
  getChatInsights,
  listConversationMessages,
  listMyTickets,
  replyTicket,
  TICKET_STATUS_LABELS,
} from '../services/api/chatbotApi'
import { formatDateTime } from '../utils/formatDate'
import '../components/account.css'
import '../components/accountForms.css'
import '../components/adminUsers.css'
import '../components/adminCatalog.css'
import '../components/orders.css'
import '../components/chatbot.css'

const TABS = [
  ['OPEN', 'Chờ xử lý'],
  ['ANSWERED', 'Đã trả lời'],
  ['CLOSED', 'Đã đóng'],
  ['', 'Tất cả'],
  ['insights', 'Chất lượng trợ lý'],
]
const REPLY_MAX = 1000

/** Tra loi phieu: doc lai doan chat da tao phieu (chi doc), gui tra loi, co the dong luon. */
/**
 * Trang thai thong bao nguoi mua do chatbot-service tra ve. Luu phieu thanh cong khong co nghia la
 * nguoi mua da duoc bao: QUEUED = broker chua xac nhan, service se tu gui lai.
 */
function notificationText(notification) {
  if (notification === 'SENT') return ' Người mua đã được thông báo.'
  if (notification === 'QUEUED')
    return ' Chưa gửi được thông báo cho người mua, hệ thống sẽ tự gửi lại.'
  if (notification === 'DISABLED')
    return ' Thông báo đang tắt: người mua chỉ thấy trả lời trong mục Phiếu hỗ trợ.'
  return ''
}

function ReplyDialog({ ticket, onClose, onDone }) {
  const [message, setMessage] = useState('')
  const [close, setClose] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [chat, setChat] = useState({ status: 'loading', messages: [] })

  useEffect(() => {
    if (!ticket.conversationId) return undefined
    let current = true
    listConversationMessages(ticket.conversationId, { limit: 20 })
      .then((page) => current && setChat({ status: 'ready', messages: page.messages || [] }))
      .catch(() => current && setChat({ status: 'error', messages: [] }))
    return () => {
      current = false
    }
  }, [ticket.conversationId])

  async function submit(event) {
    event.preventDefault()
    if (!message.trim()) return setError('Vui lòng nhập nội dung trả lời.')
    setSaving(true)
    setError('')
    try {
      onDone(
        await replyTicket(ticket.id, { message, close }),
        close ? 'đã trả lời và đóng' : 'đã trả lời',
      )
    } catch (failure) {
      setError(getApiError(failure).message)
      setSaving(false)
    }
  }

  return (
    <Modal title={`Phiếu #${ticket.id}`} description={ticket.question} onClose={onClose}>
      {ticket.conversationId && (
        <section className="admin-support__chat" aria-label="Đoạn chat với trợ lý">
          {chat.status === 'loading' && <p role="status">Đang tải đoạn chat…</p>}
          {chat.status === 'error' && <p className="chat-muted">Không tải được đoạn chat.</p>}
          {chat.messages.map((item) => (
            <p key={item.id} className={`chat-message chat-message--${item.role}`}>
              <strong>{item.role === 'user' ? 'Người mua' : 'Trợ lý'}:</strong> {item.content}
            </p>
          ))}
        </section>
      )}
      {ticket.replies?.map((reply) => (
        <p key={reply.at} className="chat-ticket-reply">
          <strong>{reply.by === 'BUYER' ? 'Người mua hỏi thêm' : 'Đã trả lời'}</strong> ·{' '}
          {formatDateTime(reply.at)}: {reply.message}
        </p>
      ))}
      <form className="admin-catalog__form" noValidate onSubmit={submit}>
        <label className="account-field">
          Trả lời người mua
          <textarea
            rows={4}
            maxLength={REPLY_MAX}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
          />
        </label>
        <label className="admin-catalog__checkbox">
          <input
            type="checkbox"
            checked={close}
            onChange={(event) => setClose(event.target.checked)}
          />
          Đóng phiếu sau khi trả lời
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
            Hủy
          </button>
          <button type="submit" className="account-button" disabled={saving}>
            Gửi trả lời
          </button>
        </div>
      </form>
    </Modal>
  )
}

/** Muc I: tong danh gia, cau hoi tro ly chua tra loi duoc, cau tra loi bi cham 👎. */
function Insights() {
  const [state, setState] = useState({ status: 'loading', data: null, error: '' })
  useEffect(() => {
    let current = true
    getChatInsights()
      .then((data) => current && setState({ status: 'ready', data, error: '' }))
      .catch(
        (failure) =>
          current && setState({ status: 'error', data: null, error: getApiError(failure).message }),
      )
    return () => {
      current = false
    }
  }, [])
  if (state.status === 'loading') return <p role="status">Đang tải thống kê…</p>
  if (state.status === 'error') return <p role="alert">{state.error}</p>
  const { feedback, unanswered, disliked } = state.data
  return (
    <div className="admin-support__insights">
      <p className="account-card">
        👍 {feedback.up} câu trả lời hữu ích · 👎 {feedback.down} câu trả lời chưa tốt
      </p>
      <section className="account-card" aria-labelledby="unanswered-title">
        <h2 id="unanswered-title">Câu hỏi trợ lý chưa trả lời được</h2>
        <p className="account-subtitle">
          Bổ sung nội dung vào kho tri thức (services/chatbot-service/knowledge) cho các câu hỏi
          thường gặp.
        </p>
        {unanswered.length === 0 ? (
          <p className="chat-muted">Chưa có câu hỏi nào.</p>
        ) : (
          <ol>
            {unanswered.map((item) => (
              <li key={item.question}>
                {item.question} <small className="chat-muted">· {item.count} lần</small>
              </li>
            ))}
          </ol>
        )}
      </section>
      <section className="account-card" aria-labelledby="disliked-title">
        <h2 id="disliked-title">Câu trả lời bị đánh giá chưa tốt</h2>
        {disliked.length === 0 ? (
          <p className="chat-muted">Chưa có đánh giá 👎 nào.</p>
        ) : (
          <ul className="support-ticket__replies">
            {disliked.map((item) => (
              <li key={item.messageId} className="chat-ticket-reply">
                <strong>Hỏi:</strong> {item.question || '—'}
                <p>
                  <strong>Trợ lý:</strong> {item.answer}
                </p>
                {item.comment && (
                  <p>
                    <strong>Góp ý:</strong> {item.comment}
                  </p>
                )}
                <small className="chat-muted">{formatDateTime(item.at)}</small>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

/** Admin: phieu ho tro tu Tro ly VMarket (muc H) va chat luong tro ly (muc I). */
export default function AdminSupportPage() {
  const [tab, setTab] = useState('OPEN')
  const [state, setState] = useState({ status: 'loading', tickets: [], error: '' })
  const [reload, setReload] = useState(0)
  const [replying, setReplying] = useState(null)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (tab === 'insights') return undefined
    let current = true
    setState((value) => ({ ...value, status: 'loading', error: '' }))
    listMyTickets({ status: tab })
      .then((tickets) => current && setState({ status: 'ready', tickets, error: '' }))
      .catch(
        (failure) =>
          current &&
          setState({ status: 'error', tickets: [], error: getApiError(failure).message }),
      )
    return () => {
      current = false
    }
  }, [tab, reload])

  async function close(ticket) {
    setNotice('')
    try {
      const closed = await closeTicket(ticket.id)
      setNotice(`Đã đóng phiếu #${ticket.id}.${notificationText(closed?.notification)}`)
      setReload((value) => value + 1)
    } catch (failure) {
      setNotice(getApiError(failure).message)
    }
  }

  return (
    <section className="admin-catalog" aria-labelledby="admin-support-heading">
      <div className="admin-users__header">
        <div>
          <span className="account-eyebrow">Chăm sóc khách hàng</span>
          <h1 id="admin-support-heading">Hỗ trợ &amp; Trợ lý AI</h1>
          <p className="account-subtitle">
            Trả lời phiếu hỗ trợ người mua gửi qua Trợ lý VMarket; người mua nhận thông báo ngay.
          </p>
        </div>
      </div>
      <div className="admin-users__toolbar">
        <div className="admin-users__tabs" role="group" aria-label="Lọc theo trạng thái">
          {TABS.map(([value, label]) => (
            <button
              key={label}
              type="button"
              className="admin-users__tab"
              aria-pressed={tab === value}
              onClick={() => setTab(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {notice && (
        <p className="account-notice account-notice--success" role="status">
          {notice}
        </p>
      )}
      {tab === 'insights' ? (
        <Insights />
      ) : (
        <>
          {state.status === 'loading' && <p className="account-notice">Đang tải…</p>}
          {state.status === 'error' && (
            <p className="account-card" role="alert">
              {state.error}
            </p>
          )}
          {state.status === 'ready' && state.tickets.length === 0 && (
            <p className="admin-users__empty">Không có phiếu nào ở trạng thái này.</p>
          )}
          <div className="order-list">
            {state.tickets.map((ticket) => (
              <article
                key={ticket.id}
                className="account-card order-card"
                aria-labelledby={`ticket-${ticket.id}`}
              >
                <header className="order-card__head">
                  <strong id={`ticket-${ticket.id}`}>#{ticket.id}</strong>
                  <span className={`support-status support-status--${ticket.status}`}>
                    {TICKET_STATUS_LABELS[ticket.status] || ticket.status}
                  </span>
                </header>
                <p>{ticket.question}</p>
                <small className="chat-muted">
                  Người mua {ticket.userId} · {formatDateTime(ticket.createdAt)}
                  {ticket.replies?.length > 0 && ` · ${ticket.replies.length} trả lời`}
                </small>
                {['OPEN', 'ANSWERED'].includes(ticket.status) && (
                  <footer className="order-card__foot">
                    <button
                      type="button"
                      className="account-button account-button--secondary"
                      onClick={() => close(ticket)}
                    >
                      Đóng phiếu
                    </button>
                    <button
                      type="button"
                      className="account-button"
                      onClick={() => setReplying(ticket)}
                    >
                      Trả lời
                    </button>
                  </footer>
                )}
              </article>
            ))}
          </div>
        </>
      )}
      {replying && (
        <ReplyDialog
          ticket={replying}
          onClose={() => setReplying(null)}
          onDone={(ticket, what) => {
            setReplying(null)
            setNotice(`Phiếu #${ticket.id} ${what}.${notificationText(ticket.notification)}`)
            setReload((value) => value + 1)
          }}
        />
      )}
    </section>
  )
}
