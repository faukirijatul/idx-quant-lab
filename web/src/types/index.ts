export interface Settings {
  telegram_enabled: boolean
  mongo_enabled: boolean
  app_host: string
  app_port: number
  app_env: string
  backtest_enabled: boolean
  backtest_run_enabled: boolean
  live_mode: string
  universe_source: string
  universe_liquid_top: number
  universe_liquid_window: number
  live_capital: number
  live_top_n: number
  live_lookback: number
  live_trend_filter: number
  live_min_turnover_bn: number
  auto_scan_enabled: boolean
  auto_scan_hour: number
  auto_scan_minute: number
}

export interface Strategy {
  id: string
  name: string
  desc: string
  color?: string
  cagr: number
  sharpe: number
  max_dd: number
  final: number
  equity: [string, number][]
  drawdown: [string, number][]
  yearly: Record<string, number>
}

export interface RuleStep {
  title: string
  text: string
}

export interface Rule {
  icon: string
  title: string
  text: string
}

export interface Situation {
  tone: 'buy' | 'sell' | 'hold'
  when: string
  action: string
}

export interface RulesDocument {
  summary: string
  steps: RuleStep[]
  rules: Rule[]
  situations: Situation[]
}

export interface BacktestResult {
  strategies: Record<string, Strategy>
  meta: {
    generated?: string
    market?: string
    period?: string
    universe?: number
    universe_source?: string
    fee_buy_pct?: number
    fee_sell_pct?: number
    risk_free_pct?: number
    min_turnover_bn?: number
    params: StrategyParams
    rules: RulesDocument
    benchmark?: { name: string; level?: number }
    best?: string
    universe_list?: string[]
  }
  ranking: string[]
  detail: DetailDocument
}

export interface StrategyParams {
  top_n: number
  stop_loss_pct: number
  lookback: number
  skip_days: number
  near_high_pct: number
  trend_filter: number
  min_turnover_bn: number
  fee_buy_pct: number
  fee_sell_pct: number
  exec_lag_days: number
  months?: number
  weight_pct?: number
  keep_pct?: number
}

export interface DetailDocument {
  id: string
  capital: number
  trades: Trade[]
  rebalances: Rebalance[]
  open_positions: Position[]
  stats: Statistics
  example: Example
}

export interface Trade {
  exit_date: string
  entry_date: string
  ticker: string
  name: string
  months: number
  entry_price: number
  exit_price: number
  return_pct: number
  dividends: number
  div_yield_pct: number
  div_count: number
  pnl: number
  div_events?: { date: string; total: number }[]
}

export interface Rebalance {
  date: string
  holdings: string
  n_positions?: number
  value?: number
}

export interface Position {
  ticker: string
  lots: number
  avg_cost: number
}

export interface Statistics {
  total_trades: number
  avg_win_pct: number
  avg_loss_pct: number
  total_dividends: number
  avg_div_yield_pct: number
  capital: number
  final_value: number
  avg_months: number
  total_pnl: number
  win_rate: number
  best: { ticker: string; return_pct: number }
  worst: { ticker: string; return_pct: number }
}

export interface Example {
  weekday: string
  date: string
  universe_size: number
  eligible: number
  in_market: boolean
  trend_filter: number
  benchmark_name: string
  level: number
  sma: number
  sma200: number
  candidates: string[]
}
export interface LiveState {
  generated: string
  mode: string
  paper: boolean
  as_of: string
  next_rebalance: string
  days_to_rebalance: number
  capital: number
  effective_capital?: number
  benchmark: {
    name: string
    level: number
    sma200: number
    in_market: boolean
  }
  status: 'INVESTED' | 'CASH'
  rebalance_day: boolean
  reference_date: string
  candidates: Candidate[]
  target: TargetPosition[]
  holdings: HoldingRow[]
  total_pnl: number
  ticket: OrderTicket[]
  config: LiveConfig
  note: string
  rules: RulesDocument
  headline: string
  phase_text: string
  instructions: string[]
  exec_date: string
  last_trade?: {
    action: 'BUY' | 'SELL'
    ticker: string
    lots: number
    price: number
    fee_pct: number
    fee: number
    gross: number
    net: number
    avg_cost?: number
    realized_pnl?: number
    old_capital?: number
    new_capital?: number
  }
}

export interface Candidate {
  rank: number
  ticker: string
  name: string
  mom_pct: number
  price: number
  selected: boolean
}

export interface TargetPosition {
  ticker: string
  name: string
  weight_pct: number
  momentum_pct: number
  price: number
  lots: number
  value: number
  stop_price: number
}

export interface HoldingRow {
  ticker: string
  lots: number
  avg_cost: number
  price: number
  value: number
  pnl: number
  pnl_pct: number
  stop_price: number | null
  stop_hit: boolean
}

export interface OrderTicket {
  action: 'BUY' | 'SELL'
  ticker: string
  name: string
  lots: number
  price: number
  limit_price: number
  value: number
  fee: number
  reason: string
}

export interface LiveConfig {
  mode: string
  capital: number
  top_n: number
  lookback: number
  skip_days: number
  near_high_pct: number
  stop_loss_pct: number
  trend_filter: number
  min_turnover_bn: number
  fee_buy_pct: number
  fee_sell_pct: number
  paper: boolean
  broker_note: string
  holdings: Record<string, Holding>
}

export interface Holding {
  lots: number
  avg_cost: number
}

export interface ScanRequest {
  offline: boolean
  notify: boolean
}

export interface ConfigUpdate {
  mode?: string
  capital?: number
  top_n?: number
  lookback?: number
  skip_days?: number
  near_high_pct?: number
  stop_loss_pct?: number
  trend_filter?: number
  min_turnover_bn?: number
  fee_buy_pct?: number
  fee_sell_pct?: number
  paper?: boolean
}

export interface HoldingsUpdate {
  holdings: Record<string, Holding>
}

export interface TradeRequest {
  ticker: string
  lots: number
  price: number
  fee_pct?: number
}

export interface TelegramTestRequest {
  type: string
}
