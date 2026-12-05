import AdminOverviewPage from './AdminOverviewPage'
import AdminUsersPage from './AdminUsersPage'
import AdminShopsPage from './AdminShopsPage'
import AdminCategoriesPage from './AdminCategoriesPage'
import AdminProductsPage from './AdminProductsPage'
import AdminOrdersPage from './AdminOrdersPage'
import AdminDisputesPage from './AdminDisputesPage'
import AdminPaymentsPage from './AdminPaymentsPage'
import AdminReviewsPage from './AdminReviewsPage'
import AdminShippersPage from './AdminShippersPage'
import AdminSupportPage from './AdminSupportPage'

// Sidebar sections of the admin area, in the order of the Figma design. `Component` is the
// real page when it exists; sections without one render an empty placeholder.
const section = (path, label, icon, title, Component = null) => ({
  path,
  to: path ? `/admin/${path}` : '/admin',
  label,
  icon,
  title,
  Component,
})

export const adminSections = [
  section('', 'Tổng quan', 'overview', 'Tổng quan nền tảng', AdminOverviewPage),
  section('products', 'Kiểm duyệt sản phẩm', 'products', 'Kiểm duyệt sản phẩm', AdminProductsPage),
  section('reviews', 'Kiểm duyệt đánh giá', 'reviews', 'Kiểm duyệt đánh giá', AdminReviewsPage),
  section('orders', 'Giám sát đơn hàng', 'orders', 'Giám sát đơn hàng', AdminOrdersPage),
  section('shops', 'Phê duyệt gian hàng', 'shops', 'Duyệt gian hàng', AdminShopsPage),
  section('shippers', 'Điều phối Shipper', 'shippers', 'Điều phối Shipper', AdminShippersPage),
  section('disputes', 'Phân xử khiếu nại', 'disputes', 'Phân xử khiếu nại', AdminDisputesPage),
  section('support', 'Hỗ trợ & Trợ lý AI', 'support', 'Hỗ trợ & Trợ lý AI', AdminSupportPage),
  section('users', 'Quản lý người dùng', 'users', 'Quản lý người dùng toàn sàn', AdminUsersPage),
  section('categories', 'Quản lý danh mục', 'categories', 'Quản lý danh mục', AdminCategoriesPage),
  // "Báo cáo & Tài chính" và "Cài đặt hệ thống" tạm bỏ; trang hoàn tiền vẫn cần cho luồng hoàn
  // tiền thủ công nên giữ dưới tên riêng.
  section(
    'payments',
    'Thanh toán & hoàn tiền',
    'reports',
    'Thanh toán & hoàn tiền',
    AdminPaymentsPage,
  ),
]
