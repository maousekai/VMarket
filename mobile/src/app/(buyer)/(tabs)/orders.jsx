import OrdersScreen from '../../../buyer/OrdersScreen'
import { signedInOnly } from '../../../buyer/guest'

export default signedInOnly(
  OrdersScreen,
  'Đơn hàng',
  'Đăng nhập để xem đơn đã đặt, theo dõi giao hàng và đánh giá sản phẩm.',
)
