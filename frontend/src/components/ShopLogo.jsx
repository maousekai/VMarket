import { imageUrlOrEmpty } from '../utils/shop'
import './shopLogo.css'

// Logo gian hàng; chưa có ảnh thì hiện chữ cái đầu của tên.
export default function ShopLogo({ shop, large = false }) {
  const className = `admin-shop-logo${large ? ' admin-shop-logo--large' : ''}`
  const logo = imageUrlOrEmpty(shop?.logoUrl)
  if (logo) return <img src={logo} alt="" className={className} />
  return (
    <span className={className} aria-hidden="true">
      {shop?.name?.trim().charAt(0).toLocaleUpperCase('vi') || '?'}
    </span>
  )
}
