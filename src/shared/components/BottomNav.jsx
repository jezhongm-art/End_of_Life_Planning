import React from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { Icon } from './SvgIcons'

const ENJOY_PREFIXES = ['/wishes', '/memories', '/more']

export function BottomNav() {
  const location = useLocation()
  const { unreadFamilyCount } = useApp()
  const p = location.pathname

  const tabs = [
    { to: '/', label: 'ホーム', icon: 'home', stroke: true, active: p === '/' },
    {
      to: '/items',
      label: '準備',
      icon: 'clip',
      stroke: false,
      active: p.startsWith('/items') || p.startsWith('/survey')
    },
    {
      to: '/family',
      label: '家族',
      icon: 'people',
      stroke: false,
      active: p.startsWith('/family'),
      badge: unreadFamilyCount > 0 ? unreadFamilyCount : 0
    },
    {
      to: '/wishes',
      label: '楽しみ',
      icon: 'star',
      stroke: false,
      active: ENJOY_PREFIXES.some((prefix) => p.startsWith(prefix))
    }
  ]

  return (
    <nav className="bottomnav" aria-label="主なメニュー">
      {tabs.map((tab) => (
        <Link
          key={tab.to}
          to={tab.to}
          className={`navbtn ${tab.active ? 'on' : ''}`}
          aria-current={tab.active ? 'page' : undefined}
          aria-label={tab.badge ? `${tab.label}（新着${tab.badge}件）` : tab.label}
        >
          <span className="navbtn-ic-wrap">
            <Icon name={tab.icon} stroke={tab.stroke} />
            {tab.badge > 0 && (
              <span className="navbtn-badge" aria-hidden="true">
                {tab.badge > 9 ? '9+' : tab.badge}
              </span>
            )}
          </span>
          <span>{tab.label}</span>
        </Link>
      ))}
    </nav>
  )
}
