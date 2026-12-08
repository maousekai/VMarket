// Nut hanh dong tro ly VMarket tra ve (chatbot-service chat.py / orders.py `actions`).

/** Duong dan cua tung loai nut tro ly tra ve (chat.py / orders.py `actions`). */
export function actionTarget(action) {
  const order = action.orderId ? encodeURIComponent(action.orderId) : ''
  switch (action.type) {
    case 'open_order':
    case 'track_delivery':
      return `/profile/orders/${order}`
    case 'pay_order':
      return `/payment/${order}`
    case 'open_orders':
      return '/profile/orders'
    case 'open_tickets':
      return '/support-tickets'
    case 'view_product':
      return `/products/${encodeURIComponent(action.productId)}`
    case 'login':
      return '/login'
    default:
      return null
  }
}
