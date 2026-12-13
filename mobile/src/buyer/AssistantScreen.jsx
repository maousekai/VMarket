import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native'
import { router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { History, SendHorizontal, SquarePen, ThumbsDown, ThumbsUp } from 'lucide-react-native'
import { getApiError } from '../api/client'
import {
  CHAT_MESSAGE_MAX,
  listConversationMessages,
  listConversations,
  rateAnswer,
  sendChatMessage,
} from '../api/assistantApi'
import { addCartItem, cancelOrder } from '../api/shopApi'
import {
  BottomSheet,
  Button,
  Chip,
  ChipRow,
  IconButton,
  ListGroup,
  ListRow,
  Loading,
  Screen,
  Thumb,
} from '../components/ui'
import { displayDate } from '../deliveryStatus'
import { makeStyles, radius, spacing, type, useTheme } from '../theme'
import useBuyerBadges from './badges'
import { formatPrice, shortOrderId } from './catalog'

const SUGGESTIONS = [
  'Đơn hàng của tôi đang ở đâu?',
  'Phí ship bao nhiêu?',
  'Chính sách đổi trả như thế nào?',
  'Tìm áo thun dưới 200k',
]
const WELCOME =
  'Xin chào! Mình là trợ lý VMarket: tìm sản phẩm, giải đáp đổi trả – giao hàng, tra cứu và huỷ đơn của bạn.'

// Hoi thoai dang mo, giu trong phien app: mo lai man Tro ly van tiep tuc dung hoi thoai do.
let openConversationId = null

const fromServer = (message) => ({
  id: message.id,
  role: message.role,
  content: message.content,
  actions: message.actions || [],
  products: message.products || [],
  suggestions: message.suggestions || [],
  feedback: message.feedback || null,
  saved: true,
})

/** Duong dan cua nut hanh dong tro ly tra ve; null = mobile khong hien (vd. phieu ho tro). */
export function actionRoute(action) {
  switch (action.type) {
    case 'open_order':
      return { pathname: '/orders/[id]', params: { id: action.orderId } }
    case 'track_delivery':
      return { pathname: '/delivery/[orderId]', params: { orderId: action.orderId } }
    case 'pay_order':
      return {
        pathname: '/payment/[orderId]',
        params: { orderId: action.orderId, queue: action.orderId },
      }
    case 'open_orders':
      return '/orders'
    default:
      return null
  }
}

function priceText(item) {
  if (item.price == null) return 'Chưa có giá'
  if (!item.maxPrice || item.maxPrice === item.price) return formatPrice(item.price)
  return `${formatPrice(item.price)} – ${formatPrice(item.maxPrice)}`
}

/** The san pham tro ly tim duoc; "Them vao gio" khi chi co mot phan loai va con hang. */
function ProductCard({ item }) {
  const styles = useStyles()
  const badges = useBuyerBadges()
  const [status, setStatus] = useState('')
  async function add() {
    setStatus('busy')
    try {
      await addCartItem({
        productId: item.id,
        variantId: item.variantId,
        shopId: item.shopId,
        quantity: 1,
      })
      badges.refresh()
      setStatus('added')
    } catch (failure) {
      setStatus(getApiError(failure).message)
    }
  }
  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${item.name}, ${priceText(item)}`}
        onPress={() => router.push({ pathname: '/product/[id]', params: { id: item.id } })}
      >
        <Thumb uri={item.image} style={styles.cardImage} />
        <View style={styles.cardBody}>
          <Text style={styles.cardName} numberOfLines={2}>
            {item.name}
          </Text>
          <Text style={styles.cardPrice}>{priceText(item)}</Text>
          <Text style={styles.meta}>{item.inStock ? 'Còn hàng' : 'Tạm hết hàng'}</Text>
        </View>
      </Pressable>
      {item.variantId && item.inStock ? (
        <View style={styles.cardAction}>
          <Button
            title={status === 'added' ? 'Đã thêm' : 'Thêm vào giỏ'}
            variant="tonal"
            size="sm"
            loading={status === 'busy'}
            disabled={status === 'busy' || status === 'added'}
            onPress={add}
          />
          {status && !['busy', 'added'].includes(status) ? (
            <Text style={styles.error}>{status}</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  )
}

/** Nut hanh dong; "Huy don" hoi xac nhan va goi order-service bang token cua nguoi dung. */
function Actions({ actions, onNote }) {
  const styles = useStyles()
  const [cancelled, setCancelled] = useState({})
  function askCancel(action) {
    Alert.alert(`Huỷ đơn ${shortOrderId(action.orderId)}?`, 'Thao tác này không hoàn tác được.', [
      { text: 'Giữ đơn', style: 'cancel' },
      {
        text: 'Huỷ đơn',
        style: 'destructive',
        onPress: async () => {
          try {
            await cancelOrder(action.orderId)
            setCancelled((current) => ({ ...current, [action.orderId]: true }))
            onNote(`Đã huỷ đơn ${shortOrderId(action.orderId)}.`)
          } catch (failure) {
            onNote(
              `Chưa huỷ được đơn ${shortOrderId(action.orderId)}: ${getApiError(failure).message}`,
            )
          }
        },
      },
    ])
  }
  const shown = actions.filter((action) =>
    action.type === 'cancel_order' ? !cancelled[action.orderId] : actionRoute(action),
  )
  if (!shown.length) return null
  return (
    <View style={styles.actions}>
      {shown.map((action) => (
        <Button
          key={`${action.type}-${action.orderId || ''}`}
          title={action.label}
          size="sm"
          variant={action.type === 'cancel_order' ? 'danger' : 'tonal'}
          onPress={() =>
            action.type === 'cancel_order' ? askCancel(action) : router.push(actionRoute(action))
          }
        />
      ))}
    </View>
  )
}

function Feedback({ message }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const [rating, setRating] = useState(message.feedback)
  async function rate(next) {
    const previous = rating
    setRating(next)
    try {
      await rateAnswer(message.id, next)
    } catch {
      setRating(previous)
    }
  }
  const icon = (Icon, value, label) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: rating === value }}
      onPress={() => rate(value)}
      style={styles.rate}
    >
      <Icon size={16} color={rating === value ? colors.primary : colors.subtle} strokeWidth={2} />
    </Pressable>
  )
  return (
    <View style={styles.feedback}>
      {icon(ThumbsUp, 'up', 'Câu trả lời hữu ích')}
      {icon(ThumbsDown, 'down', 'Câu trả lời chưa hữu ích')}
    </View>
  )
}

function Message({ message, onNote }) {
  const styles = useStyles()
  const mine = message.role === 'user'
  return (
    <View style={styles.message}>
      <View style={[styles.bubble, mine ? styles.mine : styles.bot]}>
        <Text style={mine ? styles.mineText : styles.botText}>{message.content}</Text>
        {!mine && message.actions?.length ? (
          <Actions actions={message.actions} onNote={onNote} />
        ) : null}
      </View>
      {!mine && message.products?.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.products}>
            {message.products.map((item) => (
              <ProductCard key={item.id} item={item} />
            ))}
          </View>
        </ScrollView>
      ) : null}
      {!mine && message.saved && message.id ? <Feedback message={message} /> : null}
    </View>
  )
}

/**
 * Tro ly VMarket (chatbot-service): hoi dap, the san pham, nut hanh dong, danh gia cau tra loi va
 * goi y hoi tiep. Mobile khong hien phieu ho tro (bo qua action open_tickets).
 */
export default function AssistantScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const listRef = useRef(null)
  const [conversationId, setConversationId] = useState(openConversationId)
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(Boolean(openConversationId))
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [failed, setFailed] = useState(null)
  const [history, setHistory] = useState(null)
  // Tang moi lan doi hoi thoai (mo lich su / hoi thoai moi): ket qua cua request cu bi bo qua.
  const session = useRef(0)

  const open = useCallback(async (id) => {
    const current = ++session.current
    setLoading(true)
    setFailed(null)
    try {
      const page = await listConversationMessages(id)
      if (current !== session.current) return
      setConversationId(id)
      setMessages((page.messages || []).map(fromServer))
    } catch (failure) {
      if (current !== session.current) return
      // Hoi thoai khong con: bat dau hoi thoai moi.
      if (getApiError(failure).status !== 404) setFailed({ message: getApiError(failure).message })
      setConversationId(null)
      setMessages([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (openConversationId) open(openConversationId)
  }, [open])

  useEffect(() => {
    openConversationId = conversationId
  }, [conversationId])

  async function send(text) {
    const message = text.trim()
    if (!message || sending) return
    setSending(true)
    setFailed(null)
    setInput('')
    const pendingId = `local-${Date.now()}`
    const turn = session.current
    setMessages((current) => [...current, { id: pendingId, role: 'user', content: message }])
    try {
      const reply = await sendChatMessage({ message, conversationId })
      if (turn !== session.current) return
      if (reply.conversationId) setConversationId(reply.conversationId)
      setMessages((current) => [
        ...current,
        {
          id: reply.messageId || `reply-${pendingId}`,
          role: 'assistant',
          content: reply.reply,
          actions: reply.actions || [],
          products: reply.products || [],
          suggestions: reply.suggestions || [],
          saved: Boolean(reply.messageId),
        },
      ])
    } catch (failure) {
      if (turn !== session.current) return
      const problem = getApiError(failure)
      if (problem.code === 'CONVERSATION_NOT_FOUND') setConversationId(null)
      setMessages((current) => current.filter((item) => item.id !== pendingId))
      setFailed({
        message:
          problem.status === 503 || problem.status === 0 || problem.code === 'ECONNABORTED'
            ? 'Trợ lý đang bận. Vui lòng thử lại sau ít phút.'
            : problem.message,
        retry: message,
      })
    } finally {
      setSending(false)
    }
  }

  function note(text) {
    setMessages((current) => [
      ...current,
      { id: `note-${Date.now()}`, role: 'assistant', content: text },
    ])
  }

  function startNew() {
    session.current += 1
    setConversationId(null)
    setMessages([])
    setFailed(null)
  }

  async function showHistory() {
    setHistory({ loading: true, items: [] })
    try {
      setHistory({ loading: false, items: await listConversations() })
    } catch (failure) {
      setHistory({ loading: false, items: [], error: getApiError(failure).message })
    }
  }

  const last = messages[messages.length - 1]
  const followUps = messages.length
    ? last?.role === 'assistant'
      ? last.suggestions || []
      : []
    : SUGGESTIONS

  return (
    <Screen
      title="Trợ lý VMarket"
      subtitle="Trả lời tự động · có thể sai"
      back="/account"
      scroll={false}
      actions={
        <>
          <IconButton icon={History} label="Lịch sử hội thoại" onPress={showHistory} />
          <IconButton icon={SquarePen} label="Hội thoại mới" onPress={startNew} />
        </>
      }
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          ListHeaderComponent={
            <View style={[styles.bubble, styles.bot]}>
              <Text style={styles.botText}>{WELCOME}</Text>
            </View>
          }
          renderItem={({ item }) => <Message message={item} onNote={note} />}
          ListFooterComponent={
            <View style={styles.footer}>
              {loading || sending ? (
                <Loading label={sending ? 'Trợ lý đang trả lời…' : undefined} />
              ) : null}
              {failed ? (
                <View style={styles.failed}>
                  <Text style={styles.error}>{failed.message}</Text>
                  {failed.retry ? (
                    <Button
                      title="Thử lại"
                      variant="secondary"
                      size="sm"
                      onPress={() => send(failed.retry)}
                    />
                  ) : null}
                </View>
              ) : null}
            </View>
          }
        />
        {followUps.length && !sending ? (
          <ChipRow style={styles.chips}>
            {followUps.map((text) => (
              <Chip key={text} label={text} onPress={() => send(text)} />
            ))}
          </ChipRow>
        ) : null}
        <View style={[styles.inputBar, { paddingBottom: spacing(2) + insets.bottom }]}>
          <TextInput
            value={input}
            onChangeText={(value) => setInput(value.slice(0, CHAT_MESSAGE_MAX))}
            placeholder="Hỏi về đơn hàng, sản phẩm…"
            placeholderTextColor={colors.subtle}
            accessibilityLabel="Tin nhắn cho trợ lý"
            style={styles.input}
            multiline
            onSubmitEditing={() => send(input)}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Gửi"
            disabled={!input.trim() || sending}
            onPress={() => send(input)}
            style={[styles.send, (!input.trim() || sending) && styles.dim]}
          >
            <SendHorizontal size={20} color={colors.onPrimary} strokeWidth={2} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
      {history ? (
        <BottomSheet title="Lịch sử hội thoại" onClose={() => setHistory(null)}>
          {history.loading ? <Loading /> : null}
          {history.error ? <Text style={styles.error}>{history.error}</Text> : null}
          {!history.loading && !history.error && !history.items.length ? (
            <Text style={styles.meta}>Bạn chưa có cuộc trò chuyện nào.</Text>
          ) : null}
          {history.items.length ? (
            <ListGroup>
              {history.items.map((item) => (
                <ListRow
                  key={item.id}
                  title={item.title || 'Cuộc trò chuyện'}
                  subtitle={`${displayDate(item.updatedAt)} · ${item.messageCount || 0} tin nhắn`}
                  onPress={() => {
                    setHistory(null)
                    open(item.id)
                  }}
                />
              ))}
            </ListGroup>
          ) : null}
        </BottomSheet>
      ) : null}
    </Screen>
  )
}

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1 },
  list: { padding: spacing(4), gap: spacing(3) },
  message: { gap: spacing(2) },
  bubble: { maxWidth: '86%', padding: spacing(3), borderRadius: radius.lg, gap: spacing(2) },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.primary, borderBottomRightRadius: 4 },
  bot: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderBottomLeftRadius: 4,
  },
  mineText: { ...type.body, color: colors.onPrimary },
  botText: { ...type.body, color: colors.text },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) },
  products: { flexDirection: 'row', gap: spacing(3) },
  card: {
    width: 156,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  cardImage: { width: '100%', aspectRatio: 1, borderRadius: 0 },
  cardBody: { padding: spacing(2), gap: 2 },
  cardName: { ...type.body, color: colors.text, minHeight: 40 },
  cardPrice: { ...type.price, color: colors.price },
  cardAction: { paddingHorizontal: spacing(2), paddingBottom: spacing(2), gap: spacing(1) },
  feedback: { flexDirection: 'row', gap: spacing(1) },
  rate: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  footer: { gap: spacing(2) },
  failed: { gap: spacing(2), alignItems: 'flex-start' },
  chips: { marginHorizontal: 0, paddingVertical: spacing(2) },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing(2),
    paddingHorizontal: spacing(4),
    paddingTop: spacing(2),
    borderTopWidth: 1,
    borderTopColor: colors.outlineVariant,
    backgroundColor: colors.surface,
  },
  input: {
    ...type.body,
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    paddingHorizontal: spacing(4),
    paddingVertical: spacing(2.5),
    borderRadius: radius.xl,
    backgroundColor: colors.surfaceVariant,
    color: colors.text,
  },
  send: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  dim: { opacity: 0.45 },
  meta: { ...type.caption, color: colors.muted },
  error: { ...type.caption, color: colors.danger },
}))
