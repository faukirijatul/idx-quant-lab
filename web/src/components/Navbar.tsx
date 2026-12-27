interface NavbarProps {
  activeView: 'backtest' | 'live'
  backtestEnabled: boolean
  onTabChange: (view: 'backtest' | 'live') => void
  userEmail?: string | null
  onLogout?: () => void
}

const Navbar = ({ activeView, backtestEnabled, onTabChange, userEmail = null, onLogout }: NavbarProps) => {
  return (
    <nav className="border-line sticky top-0 z-50 border-b bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:gap-4 sm:px-6">
        <div className="flex items-center gap-3 font-semibold">
          <span className="bg-brand grid h-7 w-7 place-items-center rounded-lg">
            <span className="h-3 w-3 rounded-[3px] bg-white" />
          </span>
          <span className="text-ink text-[15px] whitespace-nowrap sm:text-base">IDX Quant Lab</span>
        </div>

        <div
          className="bg-canvas border-line flex items-center gap-1 rounded-full border p-1"
          id="tabs"
        >
          <button
            type="button"
            data-view="live"
            className={`tab ${activeView === 'live' ? 'on' : ''}`}
            onClick={() => onTabChange('live')}
          >
            Live
          </button>
          {backtestEnabled && (
            <button
              type="button"
              data-view="backtest"
              className={`tab ${activeView === 'backtest' ? 'on' : ''}`}
              onClick={() => onTabChange('backtest')}
            >
              Backtest
            </button>
          )}
        </div>

        <div className="text-faint hidden min-w-[150px] text-right text-xs sm:block" id="navinfo">
          {activeView === 'backtest' ? 'Backtest 2015–2026' : 'Live · semi-manual'}
          {userEmail && (
            <div className="text-sm text-muted mt-1">{userEmail}</div>
          )}
        </div>

        {onLogout && (
          <button
            type="button"
            onClick={onLogout}
            className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-brand-dark hover:border-brand cursor-pointer"
          >
            Keluar
          </button>
        )}
      </div>
    </nav>
  )
}

export default Navbar
