import { useEffect, useState } from 'react'
import { Alert } from 'react-native'
import { getApiError } from '../api/client'
import { acceptAssignment, declineAssignment, serverNow, shortOrderId } from '../api/deliveryApi'

/** Dong ho theo gio server, nhay moi giay khi con loi moi dang dem nguoc. */
export function useNow(active) {
  const [now, setNow] = useState(serverNow)
  useEffect(() => {
    if (!active) return undefined
    setNow(serverNow())
    const timer = setInterval(() => setNow(serverNow()), 1000)
    return () => clearInterval(timer)
  }, [active])
  return now
}

/** "04:12" thoi gian con lai de nhan don; null khi da het han hoac khong co han. */
export function offerCountdown(assignment, now) {
  const expires = Date.parse(assignment?.offerExpiresAt)
  if (!Number.isFinite(expires) || expires <= now) return null
  const seconds = Math.ceil((expires - now) / 1000)
  const pad = (value) => String(value).padStart(2, '0')
  return `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`
}

/**
 * Nhan / tu choi loi moi. onAccepted(chuyen da nhan); onGone() khi don khong con la cua shipper
 * (da tu choi, het han, da chuyen cho nguoi khac) de tai lai danh sach.
 */
export function useOfferActions(assignment, { onAccepted, onGone }) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  async function accept() {
    setBusy('accept')
    setError('')
    try {
      onAccepted(await acceptAssignment(assignment.id, assignment.version))
    } catch (failure) {
      const apiError = getApiError(failure)
      setError(apiError.message)
      if (['OFFER_EXPIRED', 'OFFER_NOT_PENDING', 'STALE_DELIVERY'].includes(apiError.code)) onGone()
    } finally {
      setBusy('')
    }
  }

  async function sendDecline() {
    setBusy('decline')
    setError('')
    try {
      await declineAssignment(assignment.id, assignment.version)
      onGone()
    } catch (failure) {
      setError(getApiError(failure).message)
    } finally {
      setBusy('')
    }
  }

  function decline() {
    Alert.alert(
      `Từ chối đơn ${shortOrderId(assignment.orderId)}?`,
      'Đơn sẽ chuyển cho shipper khác và không quay lại với bạn.',
      [
        { text: 'Giữ lại', style: 'cancel' },
        { text: 'Từ chối', style: 'destructive', onPress: sendDecline },
      ],
    )
  }

  return { accept, decline, busy, error }
}
