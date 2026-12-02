import { useRef, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { router } from 'expo-router'
import { getApiError } from '../api/client'
import { CHAT_HANDOFF_MESSAGE, sendChatMessage } from '../api/shopApi'
import { Body, Button, Card, Caption, Field, Notice, Screen } from '../components/ui'
import { makeStyles, radius, spacing, type } from '../theme'
import BuyerNav from './BuyerNav'

const MAX_MESSAGE = 1000

/** Nguon tra loi (frame 3.57): san pham trong catalog mo duoc chi tiet. */
function Sources({ sources }) {
  const styles = useStyles()
  if (!sources?.length) return null
  return (
    <View style={styles.sources}>
      <Caption>Nguồn trả lời</Caption>
      {sources.map((source) =>
        source.source === 'catalog' && source.docId ? (
          <Pressable
            key={source.id || source.docId}
            accessibilityRole="link"
            onPress={() => router.push({ pathname: '/product/[id]', params: { id: source.docId } })}
          >
            <Text style={styles.link}>{source.title}</Text>
          </Pressable>
        ) : (
          <Text key={source.id || source.title} style={styles.sourceText}>
            {source.title}
          </Text>
        ),
      )}
    </View>
  )
}

/**
 * Tro ly VMarket (UC-09, frame 3.9 va 3.57-3.61): hoi dap qua chatbot-service, nguon tra loi,
 * chuyen nhan vien ho tro (tao phieu).
 */
export default function AssistantScreen() {
  const styles = useStyles()
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const conversation = useRef(null)
  const scroller = useRef(null)

  async function send(text) {
    const message = text.trim()
    if (!message || busy) return
    setBusy(true)
    setError('')
    setDraft('')
    setMessages((previous) => [...previous, { id: `me-${Date.now()}`, mine: true, text: message }])
    try {
      const reply = await sendChatMessage({ message, conversationId: conversation.current })
      conversation.current = reply?.conversationId || conversation.current
      setMessages((previous) => [
        ...previous,
        {
          id: reply?.messageId || `bot-${Date.now()}`,
          text: reply?.reply || '',
          sources: reply?.sources || [],
          handoff: reply?.handoff || null,
        },
      ])
    } catch (failure) {
      setError(getApiError(failure).message)
    } finally {
      setBusy(false)
      setTimeout(() => scroller.current?.scrollToEnd?.({ animated: true }), 50)
    }
  }

  const last = messages[messages.length - 1]
  return (
    <Screen title="Trợ lý VMarket" ref={scroller} footer={<BuyerNav active="home" />}>
      {!messages.length ? (
        <Card title="Hỏi trợ lý VMarket">
          <Body>Hỏi về sản phẩm, đơn hàng, giao hàng hoặc đổi trả. Trợ lý trả lời kèm nguồn.</Body>
        </Card>
      ) : null}
      {messages.map((item) => (
        <View key={item.id} style={[styles.bubble, item.mine ? styles.mine : styles.bot]}>
          <Text style={[styles.text, item.mine && styles.mineText]}>{item.text}</Text>
          {!item.mine ? <Sources sources={item.sources} /> : null}
          {item.handoff?.ticketId ? (
            <Text
              style={styles.sourceText}
            >{`Đã gửi yêu cầu · mã phiếu #${item.handoff.ticketId}`}</Text>
          ) : null}
        </View>
      ))}
      {busy ? <Caption>Trợ lý đang trả lời…</Caption> : null}
      {error ? (
        <Card title="Trợ lý chưa trả lời được">
          <Body>{error}</Body>
        </Card>
      ) : null}
      {last?.handoff?.suggested && !last.handoff.ticketId ? (
        <Button
          title="Liên hệ hỗ trợ"
          variant="secondary"
          disabled={busy}
          onPress={() => send(CHAT_HANDOFF_MESSAGE)}
        />
      ) : null}
      <Field
        placeholder="Nhập câu hỏi…"
        value={draft}
        maxLength={MAX_MESSAGE}
        multiline
        onChangeText={setDraft}
      />
      {draft.length > MAX_MESSAGE - 50 ? (
        <Notice tone="warning">{`Tối đa ${MAX_MESSAGE} ký tự.`}</Notice>
      ) : null}
      <Button title="Gửi" loading={busy} disabled={!draft.trim()} onPress={() => send(draft)} />
    </Screen>
  )
}

const useStyles = makeStyles((colors) => ({
  bubble: { maxWidth: '88%', padding: spacing(3), borderRadius: radius.md, gap: spacing(2) },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.primary },
  bot: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  text: { ...type.body, color: colors.text },
  mineText: { color: colors.onPrimary },
  sources: { gap: spacing(1) },
  link: { ...type.label, color: colors.primaryText },
  sourceText: { ...type.caption, color: colors.muted },
}))
