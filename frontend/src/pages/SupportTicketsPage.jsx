import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import AccountLayout from '../components/AccountLayout'
import { getApiError } from '../services/api/apiClient'
import {
  closeTicket,
  getTicket,
  listMyTickets,
  TICKET_STATUS_LABELS,
} from '../services/api/chatbotApi'
import { formatDateTime } from '../utils/formatDate'
import '../components/orders.css'
import '../components/payment.css'
import '../components/chatbot.css'

function TicketDetail({ ticketId }) {
  const [state, setState] = useState({ status: 'loading', ticket: null, error: '' })
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')

  useEffect(() => {
    let current = true
    setState({ status: 'loading', ticket: null, error: '' })
    getTicket(ticketId)
      .then((ticket) => current && setState({ status: 'ready', ticket, error: '' }))
      .catch(
        (failure) =>
          current &&
          setState({ status: 'error', ticket: null, error: getApiError(failure).message }),
      )
    return () => {
      current = false
    }
  }, [ticketId])

  async function close() {
    setBusy(true)
    setActionError('')
    try {
      const ticket = await closeTicket(ticketId)
      setState({ status: 'ready', ticket, error: '' })
    } catch (failure) {
      setActionError(getApiError(failure).message)
    } finally {
      setBusy(false)
    }
  }

  if (state.status === 'loading') return <p role="status">Đang tải phiếu hỗ trợ…</p>
  if (state.status === 'error') return <p role="alert">{state.error}</p>
  const { ticket } = state
  const open = ['OPEN', 'ANSWERED'].includes(ticket.status)
  return (
    <article className="support-ticket" aria-labelledby="ticket-title">
      <h2 id="ticket-title">
        Phiếu #{ticket.id} · {TICKET_STATUS_LABELS[ticket.status] || ticket.status}
      </h2>
      <p className="chat-muted">Gửi lúc {formatDateTime(ticket.createdAt)}</p>
      <p>
        <strong>Bạn:</strong> {ticket.question}
      </p>
      {ticket.replies.length === 0 ? (
        <p className="chat-muted">
          Quản trị viên VMarket chưa trả lời. Bạn sẽ nhận thông báo khi có trả lời.
        </p>
      ) : (
        <ul className="support-ticket__replies" aria-label="Trao đổi về phiếu">
          {ticket.replies.map((reply) => (
            <li key={reply.at} className="chat-ticket-reply">
              <strong>{reply.by === 'BUYER' ? 'Bạn' : 'Quản trị viên'}</strong> ·{' '}
              <small>{formatDateTime(reply.at)}</small>
              <p>{reply.message}</p>
            </li>
          ))}
        </ul>
      )}
      {actionError && <p role="alert">{actionError}</p>}
      <div className="account-actions">
        {open && (
          <button type="button" className="account-button" disabled={busy} onClick={close}>
            Đã được giải quyết, đóng phiếu
          </button>
        )}
        <Link className="account-button account-button--secondary" to="/support-tickets">
          Tất cả phiếu
        </Link>
      </div>
    </article>
  )
}

/** Phieu ho tro mo tu tro ly VMarket (muc H): trang thai, tra loi cua quan tri vien, dong phieu. */
export default function SupportTicketsPage() {
  const { ticketId } = useParams()
  const [state, setState] = useState({ status: 'loading', tickets: [], error: '' })

  useEffect(() => {
    if (ticketId) return undefined
    let current = true
    listMyTickets()
      .then((tickets) => current && setState({ status: 'ready', tickets, error: '' }))
      .catch(
        (failure) =>
          current &&
          setState({ status: 'error', tickets: [], error: getApiError(failure).message }),
      )
    return () => {
      current = false
    }
  }, [ticketId])

  return (
    <AccountLayout title="Phiếu hỗ trợ" current="/support-tickets">
      <div className="orders-page">
        <div className="orders-page__head">
          <div>
            <h1 id="tickets-title">Phiếu hỗ trợ</h1>
            <p className="account-subtitle">
              Yêu cầu bạn gửi tới quản trị viên qua Trợ lý VMarket.
            </p>
          </div>
        </div>
        <section className="account-card" aria-labelledby="tickets-title">
          {ticketId ? (
            <TicketDetail ticketId={ticketId} />
          ) : (
            <>
              {state.status === 'loading' && <p role="status">Đang tải phiếu hỗ trợ…</p>}
              {state.status === 'error' && <p role="alert">{state.error}</p>}
              {state.status === 'ready' && state.tickets.length === 0 && (
                <p>
                  Bạn chưa gửi phiếu hỗ trợ nào. Mở Trợ lý ở góc màn hình và chọn &quot;Liên hệ hỗ
                  trợ&quot; khi cần quản trị viên giúp.
                </p>
              )}
              {state.tickets.length > 0 && (
                <ul className="payment-list">
                  {state.tickets.map((ticket) => (
                    <li key={ticket.id}>
                      <Link
                        className="payment-row"
                        to={`/support-tickets/${encodeURIComponent(ticket.id)}`}
                      >
                        <span>
                          <strong>#{ticket.id}</strong>
                          <small>
                            {formatDateTime(ticket.updatedAt || ticket.createdAt)} ·{' '}
                            {ticket.question}
                          </small>
                        </span>
                        <span className={`support-status support-status--${ticket.status}`}>
                          {TICKET_STATUS_LABELS[ticket.status] || ticket.status}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      </div>
    </AccountLayout>
  )
}
