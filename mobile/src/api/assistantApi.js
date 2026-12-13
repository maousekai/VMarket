import client from './client'

// Tro ly VMarket (chatbot-service qua gateway). Danh tinh lay tu access token; RAG + LLM cham hon
// API thuong nen timeout dai hon.
const chatUrl = '/api/ai/chat'
const CHAT_TIMEOUT_MS = 30_000
const enc = encodeURIComponent

export const CHAT_MESSAGE_MAX = 1000

/** {conversationId, messageId, reply, intent, sources, actions, products, suggestions, handoff} */
export const sendChatMessage = async ({ message, conversationId }) =>
  (
    await client.post(
      `${chatUrl}/messages`,
      { message: message.trim(), conversationId: conversationId || null },
      { timeout: CHAT_TIMEOUT_MS },
    )
  ).data

/** Hoi thoai cua toi, moi nhat truoc. */
export const listConversations = async () =>
  (await client.get(`${chatUrl}/conversations`)).data.conversations || []

/** {messages: [...]} cu -> moi. */
export const listConversationMessages = async (conversationId) =>
  (await client.get(`${chatUrl}/conversations/${enc(conversationId)}/messages`)).data

/** rating: 'up' | 'down'. */
export const rateAnswer = async (messageId, rating) =>
  (await client.post(`${chatUrl}/messages/${enc(messageId)}/feedback`, { rating })).data
