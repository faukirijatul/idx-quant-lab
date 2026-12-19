type View = 'backtest' | 'live'

const Tabs = ({
  views,
  active,
  onViewChange,
  backtestEnabled,
}: {
  views: View[]
  active: View
  onViewChange: (v: View) => void
  backtestEnabled: boolean
}) => {
  return (
    <div
      className="bg-canvas border-line flex items-center gap-1 rounded-full border p-1"
      id="tabs"
    >
      {backtestEnabled && views.includes('backtest') && (
        <button
          type="button"
          data-view="backtest"
          className={`tab ${active === 'backtest' ? 'on' : ''}`}
          onClick={() => onViewChange('backtest')}
        >
          Backtest
        </button>
      )}
      {views.includes('live') && (
        <button
          type="button"
          data-view="live"
          className={`tab ${active === 'live' ? 'on' : ''}`}
          onClick={() => onViewChange('live')}
        >
          Live
        </button>
      )}
    </div>
  )
}

export default Tabs
