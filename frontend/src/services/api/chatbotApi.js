import apiClient from './apiClient'

// AI Chatbot Service (PBL6-18). POST /messages cong khai o gateway: khach hoi dap chung, nguoi da
// dang nhap duoc tra cuu don cua chinh minh va luu lich su. Danh tinh chi lay tu access token
// (apiClient tu gan khi co phien); service khong doc userId tu body.
const chatUrl = '/api/ai/chat'
// RAG + LLM co the cham hon API thuong; van du ngan de bao loi khi bot khong phan hoi.
const CHAT_TIMEOUT = 30_000

export const CHAT_LIMITS = Object.freeze({ message: 1000 })

/**
 * {conversationId, messageId, reply, intent, sources[], handoff:{suggested, ticketId}, loginRequired}.
 * Khach: conversationId luon null (khong luu lich su).
 */
export const sendChatMessage = async ({ message, conversationId = null }) =>
  (
    await apiClient.post(
      `${chatUrl}/messages`,
      { message: message.trim(), conversationId: conversationId || null },
      { timeout: CHAT_TIMEOUT },
    )
  ).data

/** Hoi thoai cua toi, cap nhat gan nhat truoc (toi da 50). */
export const listConversations = async () =>
  (await apiClient.get(`${chatUrl}/conversations`)).data.conversations || []

/** Trang moi nhat truoc, trong trang cu -> moi; `before` = nextCursor de doc tiep ve truoc. */
export const listConversationMessages = async (conversationId, { before, limit = 100 } = {}) =>
  (
    await apiClient.get(`${chatUrl}/conversations/${encodeURIComponent(conversationId)}/messages`, {
      params: before ? { before, limit } : { limit },
    })
  ).data

/**
 * Phieu ho tro do chatbot chuyen tiep: nguoi mua chi thay phieu cua minh, ADMIN thay moi phieu.
 * `status`: OPEN | ANSWERED | CLOSED | DUPLICATE (bo trong = tat ca).
 */
export const listMyTickets = async ({ status } = {}) =>
  (await apiClient.get(`${chatUrl}/tickets`, { params: status ? { status } : {} })).data.tickets ||
  []

/** Mot phieu kem cac cau tra loi cua quan tri vien. */
export const getTicket = async (ticketId) =>
  (await apiClient.get(`${chatUrl}/tickets/${encodeURIComponent(ticketId)}`)).data

/** Nguoi mua dong phieu cua minh (da duoc giai quyet); ADMIN dong bat ky phieu nao. */
export const closeTicket = async (ticketId) =>
  (await apiClient.post(`${chatUrl}/tickets/${encodeURIComponent(ticketId)}/close`)).data

/** ADMIN tra loi phieu, `close` = dong luon. Nguoi mua nhan thong bao. */
export const replyTicket = async (ticketId, { message, close = false }) =>
  (
    await apiClient.post(`${chatUrl}/tickets/${encodeURIComponent(ticketId)}/replies`, {
      message: message.trim(),
      close,
    })
  ).data

/** 👍 / 👎 cho mot cau tra loi (chi chu hoi thoai). */
export const rateAnswer = async (messageId, rating, comment) =>
  (
    await apiClient.post(`${chatUrl}/messages/${encodeURIComponent(messageId)}/feedback`, {
      rating,
      ...(comment ? { comment } : {}),
    })
  ).data

/** ADMIN: tong danh gia, cau hoi bi tu choi nhieu nhat, cau tra loi bi cham 👎. */
export const getChatInsights = async (limit = 20) =>
  (await apiClient.get(`${chatUrl}/admin/insights`, { params: { limit } })).data

export const TICKET_STATUS_LABELS = Object.freeze({
  OPEN: 'Đang chờ xử lý',
  ANSWERED: 'Đã trả lời',
  CLOSED: 'Đã đóng',
  DUPLICATE: 'Trùng lặp',
})

// Cau kich hoat y dinh "gap nguoi ho tro" cua chatbot (chat.py HANDOFF): tao phieu cho nguoi da
// dang nhap, voi khach thi huong dan lien he.
export const HANDOFF_MESSAGE = 'Tôi muốn gặp nhân viên hỗ trợ'
