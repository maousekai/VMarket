import { AccountScreen } from '../../../buyer/AccountScreens'
import { signedInOnly } from '../../../buyer/guest'

export default signedInOnly(
  AccountScreen,
  'Tài khoản',
  'Đăng nhập để quản lý hồ sơ, sổ địa chỉ, thông báo và hỏi Trợ lý VMarket.',
)
