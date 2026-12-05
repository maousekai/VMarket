import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import AdminIcon from '../components/AdminIcons'
import ShopLogo from '../components/ShopLogo'
import { getApiError } from '../services/api/apiClient'
import { getAdminPlatformStats, listAdminOrders, listAdminReturns } from '../services/api/orderApi'
import { getAdminShop, getShopCounts, searchAdminShops } from '../services/api/shopApi'
import { toCsv } from '../utils/csv'
import { formatDate, formatDateTime } from '../utils/formatDate'
import { ORDER_STATUS_LABELS, shortOrderId } from '../utils/order'
import {
  formatCompactCurrency,
  formatCurrency,
  formatPercent,
  formatShortDate,
  percentChange,
} from '../utils/shop'
import '../components/adminOverview.css'

const RANGES = [
  ['today', 'Hôm nay', 'hôm qua'],
  ['7d', '7 ngày', 'tuần trước'],
  ['30d', '30 ngày', '30 ngày trước'],
]
const DISPUTE_SLA_MS = 48 * 60 * 60 * 1000

// Thứ tự và màu của biểu đồ trạng thái đơn, gần với mockup.
const STATUS_SLICES = [
  ['COMPLETED', '#15803d'],
  ['DELIVERED', '#22c55e'],
  ['SHIPPED', '#7c3aed'],
  ['PROCESSING', '#d97706'],
  ['PENDING', '#0284c7'],
  ['WAITING_PAYMENT', '#6b7280'],
  ['CANCELLED', '#dc2626'],
  ['DELIVERY_FAILED', '#f97316'],
  ['RETURNED_TO_SELLER', '#9a3412'],
]
const STATUS_LABELS = {
  ...ORDER_STATUS_LABELS,
  DELIVERY_FAILED: 'Giao thất bại, đang hoàn',
}

const toNumber = (value) => Number(value) || 0

function formatRelative(value, now = Date.now()) {
  const minutes = Math.max(0, Math.round((now - new Date(value).getTime()) / 60000))
  if (minutes < 1) return 'Vừa xong'
  if (minutes < 60) return `${minutes} phút trước`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} giờ trước`
  const days = Math.round(hours / 24)
  return days < 7 ? `${days} ngày trước` : formatDate(value)
}

function Change({ value, label }) {
  if (value === null || value === undefined) {
    // Ky truoc bang 0 nen khong tinh duoc %: noi ro thay vi "Moi" mo ho.
    return (
      <span className="overview-change overview-change--flat">
        Chưa có số liệu {label} để so sánh
      </span>
    )
  }
  const tone = value > 0 ? 'up' : value < 0 ? 'down' : 'flat'
  return (
    <span className={`overview-change overview-change--${tone}`}>
      {value > 0 ? '↗ +' : value < 0 ? '↘ ' : ''}
      {formatPercent(value)} <small>so với {label}</small>
    </span>
  )
}

function KpiCard({ label, icon, tone, children, footer }) {
  return (
    <article className={`overview-kpi overview-kpi--${tone}`}>
      <div className="overview-kpi__head">
        <span>{label}</span>
        <span className="overview-kpi__icon" aria-hidden="true">
          <AdminIcon name={icon} size={20} />
        </span>
      </div>
      <strong className="overview-kpi__value">{children}</strong>
      <div className="overview-kpi__footer">{footer}</div>
    </article>
  )
}

function TrendChart({ daily }) {
  const [active, setActive] = useState(null)
  const width = 640
  const height = 260
  const pad = { top: 16, right: 44, bottom: 32, left: 72 }
  const innerWidth = width - pad.left - pad.right
  const innerHeight = height - pad.top - pad.bottom
  const maxGmv = Math.max(1, ...daily.map((point) => toNumber(point.gmv)))
  // Truc so don chia 4 vach: lam tron len boi cua 4 de vach nao cung la so nguyen khac nhau
  // (truoc day max = 2 cho ra nhan lap "0, 1, 1, 2, 2").
  const maxOrders =
    Math.ceil(Math.max(1, ...daily.map((point) => toNumber(point.completedOrders))) / 4) * 4
  const step = daily.length > 1 ? innerWidth / (daily.length - 1) : 0
  const x = (index) => pad.left + (daily.length > 1 ? index * step : innerWidth / 2)
  const yGmv = (value) => pad.top + innerHeight - (toNumber(value) / maxGmv) * innerHeight
  const yOrders = (value) => pad.top + innerHeight - (toNumber(value) / maxOrders) * innerHeight
  const gmvLine = daily.map((point, index) => `${x(index)},${yGmv(point.gmv)}`).join(' ')
  const orderLine = daily
    .map((point, index) => `${x(index)},${yOrders(point.completedOrders)}`)
    .join(' ')
  const area = daily.length
    ? `M ${x(0)} ${pad.top + innerHeight} L ${daily
        .map((point, index) => `${x(index)} ${yGmv(point.gmv)}`)
        .join(' L ')} L ${x(daily.length - 1)} ${pad.top + innerHeight} Z`
    : ''
  const labels = daily.length
    ? [0, 7, 14, 21, daily.length - 1].filter((i) => i < daily.length)
    : []
  const point = active === null ? null : daily[active]

  return (
    <div className="overview-trend">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Doanh thu GMV và số đơn hoàn tất theo ngày trong 30 ngày gần nhất"
        onMouseLeave={() => setActive(null)}
      >
        <defs>
          <linearGradient id="overview-trend-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#0670ce" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#0670ce" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
          const y = pad.top + innerHeight - tick * innerHeight
          return (
            <g key={tick}>
              <line x1={pad.left} x2={width - pad.right} y1={y} y2={y} className="overview-grid" />
              <text x={pad.left - 8} y={y + 4} textAnchor="end" className="overview-tick">
                {formatCompactCurrency(maxGmv * tick)}
              </text>
              <text x={width - pad.right + 8} y={y + 4} className="overview-tick">
                {Math.round(maxOrders * tick)}
              </text>
            </g>
          )
        })}
        {area && <path d={area} fill="url(#overview-trend-fill)" />}
        <polyline points={gmvLine} className="overview-trend__gmv" />
        <polyline points={orderLine} className="overview-trend__orders" />
        {point && (
          <g>
            <line
              x1={x(active)}
              x2={x(active)}
              y1={pad.top}
              y2={pad.top + innerHeight}
              className="overview-trend__cursor"
            />
            <circle cx={x(active)} cy={yGmv(point.gmv)} r="5" className="overview-trend__dot" />
          </g>
        )}
        {labels.map((index) => (
          <text
            key={index}
            x={x(index)}
            y={height - 8}
            textAnchor={index === 0 ? 'start' : index === daily.length - 1 ? 'end' : 'middle'}
            className="overview-tick"
          >
            {index === daily.length - 1 ? 'Hôm nay' : formatShortDate(daily[index].date)}
          </text>
        ))}
        {daily.map((day, index) => (
          <rect
            key={day.date}
            x={x(index) - step / 2}
            y={pad.top}
            width={Math.max(step, 1)}
            height={innerHeight}
            fill="transparent"
            onMouseEnter={() => setActive(index)}
          >
            <title>
              {formatDate(day.date)}: {formatCurrency(day.gmv)} · {day.completedOrders} đơn hoàn tất
            </title>
          </rect>
        ))}
      </svg>
      {point && (
        <div
          className="overview-tooltip"
          style={{ left: `${(x(active) / width) * 100}%` }}
          aria-hidden="true"
        >
          <span>{formatDate(point.date)}</span>
          <dl>
            <dt>Doanh thu:</dt>
            <dd>{formatCurrency(point.gmv)}</dd>
            <dt>Đơn hoàn tất:</dt>
            <dd>{point.completedOrders} đơn</dd>
          </dl>
        </div>
      )}
    </div>
  )
}

function StatusDonut({ byStatus, total }) {
  const counts = Object.fromEntries(byStatus.map((row) => [row.status, toNumber(row.count)]))
  const slices = STATUS_SLICES.map(([status, color]) => ({
    status,
    color,
    count: counts[status] || 0,
  }))
  const radius = 70
  const circumference = 2 * Math.PI * radius
  let offset = 0

  return (
    <div className="overview-donut">
      <div className="overview-donut__chart">
        <svg viewBox="0 0 180 180" role="img" aria-label={`Tổng ${total} đơn theo trạng thái`}>
          <circle cx="90" cy="90" r={radius} className="overview-donut__track" />
          {total > 0 &&
            slices
              .filter((slice) => slice.count > 0)
              .map((slice) => {
                const length = (slice.count / total) * circumference
                const element = (
                  <circle
                    key={slice.status}
                    cx="90"
                    cy="90"
                    r={radius}
                    stroke={slice.color}
                    strokeDasharray={`${length} ${circumference - length}`}
                    strokeDashoffset={-offset}
                    className="overview-donut__slice"
                  />
                )
                offset += length
                return element
              })}
        </svg>
        <div className="overview-donut__center">
          <strong>{total.toLocaleString('vi-VN')}</strong>
          <span>Tổng số đơn</span>
        </div>
      </div>
      <ul className="overview-legend">
        {slices
          .filter((slice) => slice.count > 0 || ['COMPLETED', 'DELIVERED'].includes(slice.status))
          .map((slice) => (
            <li key={slice.status}>
              <span className="overview-legend__dot" style={{ background: slice.color }} />
              <span>{STATUS_LABELS[slice.status] || slice.status}</span>
              <strong>{slice.count.toLocaleString('vi-VN')}</strong>
              <small>({total ? formatPercent((slice.count / total) * 100) : '0%'})</small>
            </li>
          ))}
      </ul>
    </div>
  )
}

function TopShops({ shops, details }) {
  if (shops.length === 0) {
    return <p className="overview-empty">Chưa có doanh thu trong khoảng thời gian này.</p>
  }
  const maxShare = Math.max(...shops.map((shop) => shop.share), 0.0001)
  return (
    <ol className="overview-top">
      {shops.map((shop, index) => {
        const detail = details[shop.shopId]
        return (
          <li key={shop.shopId}>
            <div className="overview-top__row">
              <span className="overview-top__rank">{index + 1}</span>
              <ShopLogo shop={detail || { name: '?' }} />
              <div className="overview-top__name">
                <strong>{detail?.name || shop.shopId}</strong>
                <small>
                  {[detail?.district || detail?.province, `${shop.completedOrders} đơn hoàn tất`]
                    .filter(Boolean)
                    .join(' • ')}
                </small>
              </div>
              <div className="overview-top__value">
                <strong>{formatCurrency(shop.gmv)}</strong>
                <small>{formatPercent(shop.share * 100)} tỷ trọng</small>
              </div>
            </div>
            <div className="overview-top__bar" aria-hidden="true">
              <span style={{ width: `${(shop.share / maxShare) * 100}%` }} />
            </div>
          </li>
        )
      })}
    </ol>
  )
}

async function loadActivity() {
  const [shops, disputes, orders] = await Promise.allSettled([
    searchAdminShops({ status: 'PENDING', size: 3 }),
    listAdminReturns({ status: 'DISPUTED', size: 3 }),
    listAdminOrders({ size: 3 }),
  ])
  const items = []
  if (shops.status === 'fulfilled') {
    for (const shop of shops.value.items) {
      items.push({
        id: `shop-${shop.id}`,
        kind: 'shop',
        at: shop.updatedAt || shop.createdAt,
        title: 'Gian hàng mới nộp hồ sơ',
        body: `${shop.name} vừa gửi hồ sơ, chờ admin duyệt.`,
        link: ['/admin/shops', 'Xem hồ sơ'],
      })
    }
  }
  if (disputes.status === 'fulfilled') {
    for (const item of disputes.value.content) {
      items.push({
        id: `dispute-${item.id}`,
        kind: 'dispute',
        at: item.updatedAt || item.createdAt,
        title: 'Khiếu nại mới',
        body: `Đơn ${shortOrderId(item.orderId)}: ${item.reason}`,
        link: ['/admin/disputes', 'Phân xử ngay'],
        overdue: Date.now() - new Date(item.updatedAt || item.createdAt) > DISPUTE_SLA_MS,
      })
    }
  }
  if (orders.status === 'fulfilled') {
    for (const order of orders.value.content) {
      items.push({
        id: `order-${order.id}`,
        kind: 'order',
        at: order.createdAt,
        title: 'Đơn hàng mới',
        body: `Đơn ${shortOrderId(order.id)} giá trị ${formatCurrency(order.totalAmount)} · ${
          STATUS_LABELS[order.status] || order.status
        }.`,
      })
    }
  }
  if (items.length === 0 && [shops, disputes, orders].every((r) => r.status === 'rejected')) {
    throw shops.reason
  }
  return items.sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 5)
}

const activityIcons = { shop: 'shops', dispute: 'disputes', order: 'orders' }

function downloadReport(range, stats, shopCounts, details) {
  const label = RANGES.find(([value]) => value === range)?.[1] || range
  const rows = [
    ['Báo cáo tổng quan VMarket', label],
    // Gio Viet Nam thay vi chuoi UTC tho.
    ['Từ', formatDateTime(stats.from), 'Đến', formatDateTime(stats.to)],
    [],
    ['Chỉ số', 'Kỳ này', 'Kỳ trước'],
    ['GMV', stats.current.gmv, stats.previous.gmv],
    ['Đơn hàng', stats.current.orders, stats.previous.orders],
    ['Đơn hoàn tất', stats.current.completedOrders, stats.previous.completedOrders],
    ['Gian hàng hoạt động', shopCounts?.active ?? ''],
    ['Gian hàng chờ duyệt', shopCounts?.pending ?? ''],
    ['Khiếu nại đang mở', stats.disputes.open],
    ['Khiếu nại quá hạn 48h', stats.disputes.overdue],
    [],
    ['Trạng thái', 'Số đơn'],
    ...stats.byStatus.map((row) => [STATUS_LABELS[row.status] || row.status, row.count]),
    [],
    // Bang theo ngay luon la 30 ngay gan nhat (giong bieu do), khong phu thuoc ky da chon.
    ['Xu hướng 30 ngày gần nhất'],
    ['Ngày', 'GMV', 'Đơn hoàn tất'],
    ...stats.daily.map((row) => [row.date, row.gmv, row.completedOrders]),
    [],
    ['Gian hàng', 'GMV', 'Số đơn', 'Đơn hoàn tất', 'Tỷ trọng'],
    ...stats.topShops.map((row) => [
      details[row.shopId]?.name || row.shopId,
      row.gmv,
      row.orders,
      row.completedOrders,
      row.share,
    ]),
  ]
  // Tên shop do seller tự đặt: escape để Excel không chạy công thức khi admin mở file.
  const csv = toCsv(rows)
  const bom = '﻿'
  const url = URL.createObjectURL(new Blob([bom + csv], { type: 'text/csv;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `vmarket-tong-quan-${range}.csv`
  anchor.click()
  URL.revokeObjectURL(url)
}

export default function AdminOverviewPage() {
  const [range, setRange] = useState('7d')
  const [reload, setReload] = useState(0)
  const [state, setState] = useState({ status: 'loading', stats: null, error: '' })
  const [shopCounts, setShopCounts] = useState(null)
  const [details, setDetails] = useState({})
  const [activity, setActivity] = useState({ status: 'loading', items: [] })

  useEffect(() => {
    let current = true
    getAdminPlatformStats(range)
      .then((stats) => current && setState({ status: 'ready', stats, error: '' }))
      .catch(
        (failure) =>
          // Không giữ số liệu cũ khi lỗi: chúng thuộc một khoảng thời gian khác.
          current &&
          setState({ status: 'error', stats: null, error: getApiError(failure).message }),
      )
    return () => {
      current = false
    }
  }, [range, reload])

  // Đánh dấu đang tải ngay khi đổi kỳ hoặc thử lại, để không xuất / đọc nhầm số liệu kỳ cũ.
  const load = (nextRange) => {
    setState((previous) => ({ ...previous, status: 'loading', error: '' }))
    if (nextRange === range) setReload((value) => value + 1)
    else setRange(nextRange)
  }

  useEffect(() => {
    let current = true
    getShopCounts()
      .then((counts) => current && setShopCounts(counts))
      .catch(() => current && setShopCounts(null))
    return () => {
      current = false
    }
  }, [reload])

  // Tên, logo, quận của top gian hàng chỉ để hiển thị; thiếu thì rơi về mã gian hàng.
  const topShopIds = useMemo(
    () => (state.stats?.topShops || []).map((shop) => shop.shopId),
    [state.stats],
  )
  useEffect(() => {
    let current = true
    const missing = topShopIds.filter((id) => !(id in details))
    if (missing.length === 0) return undefined
    Promise.allSettled(missing.map((id) => getAdminShop(id))).then((results) => {
      if (!current) return
      setDetails((previous) => {
        const next = { ...previous }
        missing.forEach((id, index) => {
          next[id] = results[index].status === 'fulfilled' ? results[index].value : null
        })
        return next
      })
    })
    return () => {
      current = false
    }
  }, [topShopIds, details])

  const refreshActivity = useCallback(() => {
    setActivity((previous) => ({ ...previous, status: 'loading' }))
    loadActivity()
      .then((items) => setActivity({ status: 'ready', items }))
      .catch(() => setActivity({ status: 'error', items: [] }))
  }, [])
  useEffect(() => {
    refreshActivity()
  }, [refreshActivity])

  const stats = state.stats
  const loading = state.status === 'loading'
  // Nhãn theo kỳ của số liệu đang hiển thị, không theo nút vừa bấm.
  const rangeInfo = RANGES.find(([value]) => value === (stats?.range ?? range)) || RANGES[1]
  const previousLabel = rangeInfo[2]
  const disputes = stats?.disputes

  return (
    <section className="admin-overview" aria-labelledby="admin-overview-heading">
      <header className="overview-header">
        <div>
          <h1 id="admin-overview-heading">Tổng quan nền tảng</h1>
          <p>Giám sát chỉ số bán lẻ và vận hành toàn sàn theo thời gian thực.</p>
        </div>
        <div className="overview-header__actions">
          <div className="overview-range" role="group" aria-label="Khoảng thời gian">
            {RANGES.map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={range === value}
                onClick={() => value !== range && load(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="overview-export"
            disabled={!stats || loading}
            onClick={() => downloadReport(stats.range, stats, shopCounts, details)}
          >
            ⤓ Xuất báo cáo
          </button>
        </div>
      </header>

      {state.status === 'error' && (
        <div className="overview-error" role="alert">
          <span>{state.error}</span>
          <button type="button" onClick={() => load(range)}>
            Thử lại
          </button>
        </div>
      )}
      {loading && (
        <p className="overview-loading" role="status">
          Đang tải số liệu…
        </p>
      )}

      {stats && (
        <div
          className={`overview-body${loading ? ' overview-body--stale' : ''}`}
          aria-busy={loading}
        >
          <div className="overview-kpis">
            <KpiCard
              label="Tổng doanh thu GMV"
              icon="reports"
              tone="blue"
              footer={
                <Change
                  value={percentChange(stats.current.gmv, stats.previous.gmv)}
                  label={previousLabel}
                />
              }
            >
              {formatCurrency(stats.current.gmv)}
            </KpiCard>
            <KpiCard
              label="Đơn hàng toàn sàn"
              icon="products"
              tone="orange"
              footer={
                <Change
                  value={percentChange(stats.current.orders, stats.previous.orders)}
                  label={previousLabel}
                />
              }
            >
              {stats.current.orders.toLocaleString('vi-VN')} <small>đơn</small>
            </KpiCard>
            <KpiCard
              label="Gian hàng hoạt động"
              icon="shops"
              tone="indigo"
              footer={
                <>
                  <span>Tổng {shopCounts?.total ?? '—'} hồ sơ</span>
                  <Link className="overview-pill overview-pill--warn" to="/admin/shops">
                    {shopCounts?.pending ?? '—'} chờ duyệt →
                  </Link>
                </>
              }
            >
              {shopCounts ? shopCounts.active.toLocaleString('vi-VN') : '—'} <small>shop</small>
            </KpiCard>
            <KpiCard
              label="Khiếu nại đang mở"
              icon="disputes"
              tone="amber"
              footer={
                <>
                  <span>
                    Tỉ lệ xử lý{' '}
                    {disputes.resolutionRate === null
                      ? '—'
                      : formatPercent(disputes.resolutionRate * 100)}
                  </span>
                  <Link
                    className={`overview-pill${disputes.overdue ? ' overview-pill--danger' : ''}`}
                    to="/admin/disputes"
                  >
                    {disputes.overdue} quá hạn 48h
                  </Link>
                </>
              }
            >
              <span className="overview-kpi__alert">{disputes.open}</span> <small>vụ</small>
            </KpiCard>
          </div>

          <div className="overview-grid-2">
            <article className="overview-card">
              <div className="overview-card__head">
                <div>
                  <h2>Xu hướng doanh thu 30 ngày</h2>
                  <p>Đối chiếu doanh thu GMV và số đơn hoàn tất theo ngày tạo đơn</p>
                </div>
                <ul className="overview-trend-legend">
                  <li>
                    <span className="overview-trend-legend__gmv" /> Doanh thu (₫)
                  </li>
                  <li>
                    <span className="overview-trend-legend__orders" /> Đơn hoàn tất
                  </li>
                </ul>
              </div>
              <TrendChart daily={stats.daily} />
            </article>
            <article className="overview-card">
              <div className="overview-card__head">
                <div>
                  <h2>Trạng thái đơn hàng</h2>
                  <p>
                    {stats.current.orders.toLocaleString('vi-VN')} đơn ·{' '}
                    {rangeInfo[1].toLowerCase()}
                  </p>
                </div>
              </div>
              <StatusDonut byStatus={stats.byStatus} total={stats.current.orders} />
            </article>
          </div>

          <div className="overview-grid-2 overview-grid-2--even">
            <article className="overview-card">
              <div className="overview-card__head">
                <div>
                  <h2>Top 5 gian hàng theo doanh thu</h2>
                  <p>Xếp hạng theo GMV {rangeInfo[1].toLowerCase()}</p>
                </div>
                <Link className="overview-link" to="/admin/shops">
                  Xem tất cả →
                </Link>
              </div>
              <TopShops shops={stats.topShops} details={details} />
            </article>
            <article className="overview-card">
              <div className="overview-card__head">
                <div>
                  <h2>Hoạt động gần đây</h2>
                  <p>Hồ sơ gian hàng, khiếu nại và đơn hàng mới nhất</p>
                </div>
                <button
                  type="button"
                  className="overview-refresh"
                  aria-label="Làm mới hoạt động"
                  onClick={refreshActivity}
                  disabled={activity.status === 'loading'}
                >
                  ↻
                </button>
              </div>
              {activity.status === 'error' && (
                <p className="overview-empty">Không tải được hoạt động gần đây.</p>
              )}
              {activity.status === 'ready' && activity.items.length === 0 && (
                <p className="overview-empty">Chưa có hoạt động nào.</p>
              )}
              <ul className="overview-activity">
                {activity.items.map((item) => (
                  <li key={item.id} className={`overview-activity__item--${item.kind}`}>
                    <span className="overview-activity__icon" aria-hidden="true">
                      <AdminIcon name={activityIcons[item.kind]} size={15} />
                    </span>
                    <div>
                      <div className="overview-activity__head">
                        <strong>{item.title}</strong>
                        <time dateTime={item.at}>{formatRelative(item.at)}</time>
                      </div>
                      <p>{item.body}</p>
                      {(item.overdue || item.link) && (
                        <div className="overview-activity__meta">
                          {item.overdue && <span className="overview-tag">Quá hạn 48h</span>}
                          {item.link && <Link to={item.link[0]}>{item.link[1]} →</Link>}
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </article>
          </div>
        </div>
      )}

      <nav className="overview-quick" aria-label="Thao tác nhanh">
        <span className="overview-quick__title">⚡ Thao tác nhanh điều phối sàn</span>
        <div>
          <Link to="/admin/shops">
            <AdminIcon name="shops" size={16} /> Duyệt gian hàng
          </Link>
          <Link to="/admin/disputes">
            <AdminIcon name="disputes" size={16} /> Xử lý khiếu nại
          </Link>
          <Link to="/admin/shippers">
            <AdminIcon name="shippers" size={16} /> Phân công Shipper
          </Link>
          <Link to="/admin/users">
            <AdminIcon name="users" size={16} /> Xem người dùng
          </Link>
        </div>
      </nav>
    </section>
  )
}
