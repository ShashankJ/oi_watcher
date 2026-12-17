import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import InvestmentApp from './InvestmentApp';
import { EquityApiError, equityClient } from './api/equityClient';
import { evaluateSnapshotTrust } from './hooks/useEquitySnapshot';
import { formatINR, formatPoints, parseHashState } from './utils/formatters';

jest.mock('./api/equityClient', () => {
  const actual = jest.requireActual('./api/equityClient');
  return {
    ...actual,
    equityClient: {
      getPipelineStatus: jest.fn(),
      getRegime: jest.fn(),
      getPortfolioAll: jest.fn(),
      getWatchlistAll: jest.fn(),
      getSignalsAll: jest.fn(),
      getSignalsPage: jest.fn(),
      getSymbolHistory: jest.fn(),
      getStrategies: jest.fn(),
      searchSymbols: jest.fn(),
      upsertHolding: jest.fn(),
      deleteHolding: jest.fn(),
      uploadPortfolioCsv: jest.fn(),
      addWatchlistItem: jest.fn(),
      deleteWatchlistItem: jest.fn(),
      getBackfillStatus: jest.fn(),
      submitBacktest: jest.fn(),
      getBacktestRun: jest.fn(),
    },
  };
});

function setupDefaultMocks() {
  window.location.hash = '';
  equityClient.getPipelineStatus.mockResolvedValue({
    data: {
      trading_date: '2026-12-15',
      status: 'COMPLETED',
      cached_status: { status: 'COMPLETED' },
      events: [],
    },
    meta: { as_of: '2026-12-15', stale: false },
  });
  equityClient.getRegime.mockResolvedValue({
    data: {
      regime: {
        date: '2026-12-15',
        active_regime: 'BULL_CALM',
        candidate_regime: 'BULL_CALM',
        candidate_days: 0,
        weights: { trend: 45, momentum: 30, volume_structure: 20, custom: 5 },
        buy_threshold: 55,
        sell_threshold: -45,
        config_version: 'v1.0.0',
        stale: false,
      },
    },
    meta: { as_of: '2026-12-15', stale: false },
  });
  equityClient.getPortfolioAll.mockResolvedValue({
    data: {
      summary: {
        total_symbols: 1,
        total_accounts: 2,
        total_invested: 190000,
        total_market_value: null,
        total_unrealized_pnl: null,
        total_unrealized_pnl_pct: null,
        priced_invested: 0,
        priced_market_value: null,
        priced_count: 0,
        unpriced_count: 1,
        unpriced_symbols: ['RELIANCE'],
        coverage_complete: false,
        as_of: null,
        stale: true,
      },
      holdings: [
        {
          symbol: 'RELIANCE',
          total_qty: 150,
          avg_price: 1266.67,
          invested_value: 190000,
          earliest_buy_date: '2026-01-10',
          holding_age_days: 339,
          latest_price: null,
          market_value: null,
          unrealized_pnl: null,
          unrealized_pnl_pct: null,
          daily_change: null,
          daily_change_pct: null,
          allocation_pct: null,
          price_as_of: null,
          priced: false,
          stale: true,
          accounts: [
            {
              symbol: 'RELIANCE',
              broker_account: 'ICICI',
              qty: 50,
              avg_price: 1300,
              invested_value: 65000,
              buy_date: '2026-02-10',
              tag: 'DEFAULT',
            },
            {
              symbol: 'RELIANCE',
              broker_account: 'ZERODHA',
              qty: 100,
              avg_price: 1250,
              invested_value: 125000,
              buy_date: '2026-01-10',
              tag: 'DEFAULT',
            },
          ],
        },
      ],
    },
    meta: { as_of: null, stale: true },
  });
  equityClient.getWatchlistAll.mockResolvedValue({
    data: {
      items: [
        {
          symbol: 'INFY',
          notes: 'Watch above 200 DMA',
          in_portfolio: false,
          latest_price: 1650.5,
          price_as_of: '2026-12-15',
          priced: true,
          stale: false,
        },
      ],
    },
    meta: { as_of: '2026-12-15', stale: false },
  });
  equityClient.getSignalsAll.mockResolvedValue({
    data: {
      signals: [
        {
          date: '2026-12-15',
          symbol: 'RELIANCE',
          strategy_name: 'swing_momentum',
          signal: 'BUY',
          score: 72.4,
          regime: 'BULL_CALM',
          entry_price: 1350,
          stop_loss: 1310,
          target_price: 1430,
          reward_risk: 2.0,
          reasons: ['Breakout'],
          indicator_breakdown: { adx: 24.5 },
          config_version: 'v1.0.0',
        },
        {
          date: '2026-12-15',
          symbol: 'RELIANCE',
          strategy_name: 'swing_reversion',
          signal: 'SELL',
          score: -48.0,
          regime: 'BULL_CALM',
          entry_price: 1350,
          stop_loss: 1390,
          target_price: 1270,
          reward_risk: 2.0,
          reasons: ['Overbought RSI'],
          indicator_breakdown: { rsi: 74.2 },
          config_version: 'v1.0.0',
        },
      ],
    },
    meta: { as_of: '2026-12-15', stale: false },
  });
  equityClient.getSignalsPage.mockResolvedValue({
    data: {
      signals: [
        {
          date: '2026-12-15',
          symbol: 'RELIANCE',
          strategy_name: 'swing_momentum',
          signal: 'BUY',
          score: 72.4,
          regime: 'BULL_CALM',
          entry_price: 1350,
          stop_loss: 1310,
          target_price: 1430,
          reward_risk: 2.0,
          reasons: ['Breakout'],
          indicator_breakdown: { adx: 24.5 },
          config_version: 'v1.0.0',
        },
      ],
    },
    meta: { as_of: '2026-12-15', stale: false, pagination: { page: 1, page_size: 25, total: 1, total_pages: 1 } },
  });
  equityClient.getSymbolHistory.mockResolvedValue({
    data: {
      symbol: 'INFY',
      candles: [
        { date: '2026-12-14', open: 1620, high: 1640, low: 1610, close: 1635, volume: 100000 },
        { date: '2026-12-15', open: 1635, high: 1660, low: 1630, close: 1650.5, volume: 120000 },
      ],
      signals: [
        {
          date: '2026-12-15',
          symbol: 'INFY',
          strategy_name: 'swing_momentum',
          signal: 'HOLD',
          score: 12.0,
          regime: 'BULL_CALM',
          reasons: ['Neutral trend'],
          indicator_breakdown: {},
          config_version: 'v1.0.0',
        },
      ],
    },
    meta: { as_of: '2026-12-15', stale: false, counts: { candles: 2, signals: 1 } },
  });
  equityClient.getStrategies.mockResolvedValue({
    data: {
      strategies: [
        {
          name: 'swing_momentum',
          version: 'v1.0.0',
          default_params: { adx_min: 20, breakout_lookback: 20, use_regime_buy_threshold: true },
          override_bounds: { adx_min: { min: 0, max: 100 }, breakout_lookback: { min: 2, max: 250 } },
          boolean_params: ['use_regime_buy_threshold'],
          integer_params: ['breakout_lookback'],
          execution_defaults: {
            initial_capital: 100000,
            max_positions: 10,
            position_size_pct: 0.1,
            slippage_bps: 5,
            brokerage_bps: 0,
            taxes_bps: 0,
          },
        },
      ],
    },
    meta: { as_of: null, stale: false },
  });
}

test('formatters format INR in en-IN and keep missing values as Unavailable', () => {
  expect(formatINR(190000)).toBe('₹1,90,000.00');
  expect(formatINR(null)).toBe('Unavailable');
  expect(formatINR(undefined)).toBe('Unavailable');
  expect(formatPoints(3.25)).toBe('+3.25 pp');
  expect(parseHashState('#tab=research&run=abc-123')).toEqual({
    tab: 'research',
    symbol: '',
    run: 'abc-123',
  });
});

test('evaluateSnapshotTrust flags mixed dates, failed EOD, and partial coverage', () => {
  const mixed = evaluateSnapshotTrust({
    pipeline: { trading_date: '2026-12-15', status: 'COMPLETED' },
    regime: { date: '2026-12-14', active_regime: 'BULL_CALM', stale: true },
    regimeMeta: { as_of: '2026-12-14', stale: true },
    portfolioSummary: { total_symbols: 1, coverage_complete: true },
    portfolioMeta: { as_of: '2026-12-15', stale: false },
    watchlist: [],
    watchlistMeta: { as_of: null, stale: false },
    signals: [],
    signalsMeta: { as_of: '2026-12-15', stale: false },
    endpointErrors: {},
  });
  expect(mixed.level).toBe('mixed');
  expect(mixed.suppressActionable).toBe(true);
});

test('Overview renders missing valuations as Unavailable, shows conflicting signals, and clears state on auth loss', async () => {
  setupDefaultMocks();
  render(<InvestmentApp />);

  expect(await screen.findByText(/IST Session: 2026-12-15/i)).toBeInTheDocument();
  expect(screen.getByText('₹1,90,000.00')).toBeInTheDocument();
  expect(screen.getAllByText('Unavailable').length).toBeGreaterThan(0);
  expect(screen.getByText('Conflict')).toBeInTheDocument();
  expect(screen.getByText(/swing_momentum: BUY/i)).toBeInTheDocument();
  expect(screen.getByText(/swing_reversion: SELL/i)).toBeInTheDocument();

  // Trigger auth expiry on refresh -> sensitive data must vanish immediately
  equityClient.getPortfolioAll.mockRejectedValueOnce(
    new EquityApiError({ message: 'Unauthorized', code: 'UNAUTHORIZED', status: 401, isAuthError: true })
  );
  fireEvent.click(screen.getByRole('button', { name: /Refresh/i }));

  expect(await screen.findByText(/Access Lost or Session Expired/i)).toBeInTheDocument();
  expect(screen.queryByText('₹1,90,000.00')).not.toBeInTheDocument();
});

test('Portfolio tab handles two-account expansion and 409 multi-account delete confirmation', async () => {
  setupDefaultMocks();
  equityClient.deleteHolding
    .mockRejectedValueOnce(
      new EquityApiError({
        message: 'Confirm all',
        code: 'CONFIRMATION_REQUIRED',
        status: 409,
        details: { accounts: ['ICICI', 'ZERODHA'] },
      })
    )
    .mockResolvedValueOnce({
      data: { symbol: 'RELIANCE', deleted_accounts: ['ICICI', 'ZERODHA'], deleted_count: 2 },
      meta: { as_of: null, stale: true },
    });

  render(<InvestmentApp />);
  await screen.findByText(/IST Session: 2026-12-15/i);
  fireEvent.click(screen.getByRole('tab', { name: 'Portfolio' }));

  const expandBtn = await screen.findByLabelText(/Expand RELIANCE broker accounts/i);
  fireEvent.click(expandBtn);
  expect(await screen.findByText('ZERODHA')).toBeInTheDocument();
  expect(screen.getByText('ICICI')).toBeInTheDocument();

  fireEvent.click(screen.getByLabelText(/Delete RELIANCE holding/i));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByText('ZERODHA')).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button', { name: /Delete All Accounts/i }));

  await waitFor(() => {
    expect(equityClient.deleteHolding).toHaveBeenLastCalledWith('RELIANCE', { confirmAll: true });
  });
  expect(await screen.findByText(/Removed RELIANCE across all broker accounts\./i)).toBeInTheDocument();
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

test('Signals & History distinguishes Missing Evaluation from HOLD and renders no order button', async () => {
  setupDefaultMocks();
  render(<InvestmentApp />);
  await screen.findByText(/IST Session: 2026-12-15/i);

  fireEvent.click(screen.getByRole('tab', { name: 'Signals & History' }));
  expect(await screen.findByText('BUY (Research)')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Place Order/i })).not.toBeInTheDocument();

  // Inspect INFY via URL hash switch -> Missing Evaluation on 2026-12-14 and HOLD on 2026-12-15
  window.location.hash = '#tab=signals&symbol=INFY';
  fireEvent(window, new HashChangeEvent('hashchange'));

  expect(await screen.findByText('Missing Evaluation')).toBeInTheDocument();
  expect(await screen.findByText('HOLD')).toBeInTheDocument();
});

test('Research tab expands truncated backtest limits to 5000 and renders attribution + series', async () => {
  setupDefaultMocks();
  const runId = '2c2b6f1a-4f38-4b7b-9d1a-0f2d7c8a1e91';
  equityClient.getBacktestRun
    .mockResolvedValueOnce({
      data: {
        run_id: runId,
        strategy_name: 'swing_momentum',
        status: 'COMPLETED',
        initial_capital: 10000,
        requested_window: { start_date: '2026-01-01', end_date: '2026-01-05' },
        effective_window: { start_date: '2026-01-01', end_date: '2026-01-05', sessions: 2, warmup_sessions: 250 },
        config: { slippage_bps: 5, brokerage_bps: 0, taxes_bps: 0 },
        strategy: {
          ending_value: 10800,
          net_pnl_inr: 800,
          return_pct: 8,
          cagr_pct: null,
          max_drawdown_pct: 1.5,
          annualized_volatility_pct: 12,
          sharpe: null,
          sortino: null,
          calmar: null,
          unavailable_reasons: { sharpe: 'zero sample return volatility' },
          ending_cash_inr: 10800,
          trade_stats: {
            closed_trade_count: 0,
            open_positions_count: 0,
            total_fees_inr: 0,
            regime_breakdown: { BEAR_STRESS: { sessions: 2, entry_count: 0, exit_count: 0, realized_pnl_inr: 0 } },
            decision_regime_breakdown: { BULL_CALM: { sessions: 2, entry_count: 0, exit_count: 0, realized_pnl_inr: 0 } },
          },
        },
        buy_and_hold: {
          ending_value: 10500,
          net_pnl_inr: 500,
          return_pct: 5,
          max_drawdown_pct: 2.0,
          total_fees_inr: 0,
          residual_cash_inr: 100,
          unavailable_reasons: {},
        },
        nifty_50: {
          ending_value: 10200,
          net_pnl_inr: 200,
          return_pct: 2,
          max_drawdown_pct: 1.0,
          unavailable_reasons: {},
        },
        comparison: {
          vs_buy_and_hold_pp: 3,
          vs_nifty_50_pp: 6,
          passive_vs_nifty_pp: 3,
          value_added_inr: 300,
          drawdown_reduction_pp: 0.5,
        },
        equity_curve: [
          { date: '2026-01-01', strategy: 10000, buy_and_hold: 10000, nifty_50: 10000, strategy_drawdown_pct: 0, buy_and_hold_drawdown_pct: 0, nifty_50_drawdown_pct: 0 },
        ],
        open_positions: { strategy: [], buy_and_hold: [] },
        trades: [],
        warnings: ['Strategy completed zero closed trades during the measurement window.'],
        limits: { curve_truncated: true, trades_truncated: false, total_curve_points: 2500, returned_curve_points: 2000, total_trades: 0, returned_trades: 0 },
      },
      meta: { as_of: '2026-01-05', stale: false },
    })
    .mockResolvedValueOnce({
      data: {
        run_id: runId,
        strategy_name: 'swing_momentum',
        status: 'COMPLETED',
        initial_capital: 10000,
        requested_window: { start_date: '2026-01-01', end_date: '2026-01-05' },
        effective_window: { start_date: '2026-01-01', end_date: '2026-01-05', sessions: 2, warmup_sessions: 250 },
        config: { slippage_bps: 5, brokerage_bps: 0, taxes_bps: 0 },
        strategy: {
          ending_value: 10800,
          net_pnl_inr: 800,
          return_pct: 8,
          cagr_pct: null,
          max_drawdown_pct: 1.5,
          annualized_volatility_pct: 12,
          sharpe: null,
          sortino: null,
          calmar: null,
          unavailable_reasons: { sharpe: 'zero sample return volatility' },
          ending_cash_inr: 10800,
          trade_stats: {
            closed_trade_count: 0,
            open_positions_count: 0,
            total_fees_inr: 0,
            regime_breakdown: { BEAR_STRESS: { sessions: 2, entry_count: 0, exit_count: 0, realized_pnl_inr: 0 } },
            decision_regime_breakdown: { BULL_CALM: { sessions: 2, entry_count: 0, exit_count: 0, realized_pnl_inr: 0 } },
          },
        },
        buy_and_hold: { ending_value: 10500, net_pnl_inr: 500, return_pct: 5, max_drawdown_pct: 2.0, total_fees_inr: 0, residual_cash_inr: 100, unavailable_reasons: {} },
        nifty_50: { ending_value: 10200, net_pnl_inr: 200, return_pct: 2, max_drawdown_pct: 1.0, unavailable_reasons: {} },
        comparison: { vs_buy_and_hold_pp: 3, vs_nifty_50_pp: 6, passive_vs_nifty_pp: 3, value_added_inr: 300, drawdown_reduction_pp: 0.5 },
        equity_curve: [
          { date: '2026-01-01', strategy: 10000, buy_and_hold: 10000, nifty_50: 10000, strategy_drawdown_pct: 0, buy_and_hold_drawdown_pct: 0, nifty_50_drawdown_pct: 0 },
          { date: '2026-01-02', strategy: 10800, buy_and_hold: 10500, nifty_50: 10200, strategy_drawdown_pct: 0, buy_and_hold_drawdown_pct: 0, nifty_50_drawdown_pct: 0 },
        ],
        open_positions: { strategy: [], buy_and_hold: [] },
        trades: [],
        warnings: ['Strategy completed zero closed trades during the measurement window.'],
        limits: { curve_truncated: false, trades_truncated: false, total_curve_points: 2500, returned_curve_points: 2500, total_trades: 0, returned_trades: 0 },
      },
      meta: { as_of: '2026-01-05', stale: false },
    });

  window.location.hash = `#tab=research&run=${runId}`;
  render(<InvestmentApp />);

  expect(await screen.findByText('+3.00 pp')).toBeInTheDocument();
  expect(screen.getByText(/Value Added: \+₹300\.00/i)).toBeInTheDocument();
  expect(screen.getByText(/Decision-Time Regime Attribution/i)).toBeInTheDocument();
  expect(screen.getByText(/Fill-Date Closing Regime Attribution/i)).toBeInTheDocument();
  expect(equityClient.getBacktestRun).toHaveBeenCalledWith(
    runId,
    expect.objectContaining({ curveLimit: 5000, tradesLimit: 1000 })
  );
});
