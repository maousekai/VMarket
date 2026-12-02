import { useSyncExternalStore } from 'react'
import { getCart } from '../api/shopApi'

// So mon trong gio cho icon gio hang tren header (danh sach loi mobile, muc 6).
let count = 0
const listeners = new Set()

export function setCartCount(value) {
  const next = Math.max(0, Number(value) || 0)
  if (next === count) return
  count = next
  listeners.forEach((listener) => listener())
}

/** Doc lai tu cart-service (sau khi them / dat hang, khi app quay lai). Loi mang thi giu so cu. */
export async function refreshCartCount() {
  try {
    const cart = await getCart()
    setCartCount(cart?.totalQuantity)
  } catch {
    // giu so cu
  }
}

const subscribe = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const read = () => count

export function useCartCount() {
  return useSyncExternalStore(subscribe, read, read)
}
