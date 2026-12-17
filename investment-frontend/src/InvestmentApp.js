import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  AlertTitle,
  AppBar,
  Box,
  Button,
  CircularProgress,
  Container,
  CssBaseline,
  Tab,
  Tabs,
  ThemeProvider,
  Toolbar,
  Typography,
  createTheme,
} from '@mui/material';
import { equityClient } from './api/equityClient';
import { useEquitySnapshot } from './hooks/useEquitySnapshot';
import SessionStatus from './components/SessionStatus';
import OverviewTab from './components/OverviewTab';
import PortfolioTable from './components/PortfolioTable';
import HoldingEditor from './components/HoldingEditor';
import CsvImport from './components/CsvImport';
import WatchlistTable from './components/WatchlistTable';
import WatchlistEditor from './components/WatchlistEditor';
import SignalsTable from './components/SignalsTable';
import SymbolDetail from './components/SymbolDetail';
import ResearchTab from './components/ResearchTab';
import { buildHashString, parseHashState } from './utils/formatters';

const VALID_TABS = new Set(['overview', 'portfolio', 'watchlist', 'signals', 'research']);

const theme = createTheme({
  palette: {
    mode: 'light',
    primary: { main: '#1565c0' },
    background: { default: '#f6f8fb' },
  },
});

export default function InvestmentApp() {
  const initialHash = parseHashState();
  const [activeTab, setActiveTab] = useState(
    VALID_TABS.has(initialHash.tab) ? initialHash.tab : 'overview'
  );
  const [selectedSymbol, setSelectedSymbol] = useState(initialHash.symbol || '');
  const [selectedStrategy, setSelectedStrategy] = useState('');
  const [activeRunId, setActiveRunId] = useState(initialHash.run || '');
  const [strategies, setStrategies] = useState([]);
  const [deleteConfirmRequest, setDeleteConfirmRequest] = useState(null);
  const [mutationFeedback, setMutationFeedback] = useState(null);

  const snapshot = useEquitySnapshot();
  const { clearSensitiveState } = snapshot;

  const updateHash = useCallback((nextTab, nextSymbol = selectedSymbol, nextRun = activeRunId) => {
    const nextHash = buildHashString({
      tab: nextTab,
      symbol: nextTab === 'signals' ? nextSymbol : '',
      run: nextTab === 'research' ? nextRun : '',
    });
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
  }, [selectedSymbol, activeRunId]);

  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseHashState();
      if (VALID_TABS.has(parsed.tab)) setActiveTab(parsed.tab);
      if (parsed.symbol) setSelectedSymbol(parsed.symbol);
      if (parsed.run) setActiveRunId(parsed.run);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    equityClient
      .getStrategies(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setStrategies(res.data?.strategies || []);
        }
      })
      .catch((err) => {
        if (err?.isAuthError) {
          clearSensitiveState(err);
        }
      });
    return () => controller.abort();
  }, [clearSensitiveState]);

  const handleTabChange = (_, nextTab) => {
    setActiveTab(nextTab);
    updateHash(nextTab);
  };

  const handleInspectSymbol = (sym, stratName = '') => {
    const clean = String(sym || '').trim().toUpperCase();
    setSelectedSymbol(clean);
    setSelectedStrategy(stratName || '');
    setActiveTab('signals');
    updateHash('signals', clean, activeRunId);
  };

  const handleSelectRunId = (runId) => {
    setActiveRunId(runId);
    setActiveTab('research');
    updateHash('research', selectedSymbol, runId);
  };

  const handleDeleteAccount = async (symbol, brokerAccount) => {
    setMutationFeedback(null);
    try {
      await equityClient.deleteHolding(symbol, { brokerAccount });
      setMutationFeedback({
        severity: 'success',
        message: `Removed ${symbol} holding from ${brokerAccount}.`,
      });
      await snapshot.refresh();
    } catch (err) {
      if (err?.isAuthError) {
        clearSensitiveState(err);
        return;
      }
      setMutationFeedback({
        severity: err?.isAmbiguousMutation ? 'warning' : 'error',
        message: err?.message || 'Delete failed.',
      });
      if (err?.isAmbiguousMutation) await snapshot.refresh();
    }
  };

  const handleDeleteSymbol = async (holding) => {
    setMutationFeedback(null);
    try {
      await equityClient.deleteHolding(holding.symbol);
      setMutationFeedback({
        severity: 'success',
        message: `Removed ${holding.symbol} from portfolio.`,
      });
      await snapshot.refresh();
    } catch (err) {
      if (err?.isAuthError) {
        clearSensitiveState(err);
        return;
      }
      if (err?.status === 409 && err?.code === 'CONFIRMATION_REQUIRED') {
        setDeleteConfirmRequest({
          symbol: holding.symbol,
          accounts: err.details?.accounts || (holding.accounts || []).map((a) => a.broker_account),
        });
        return;
      }
      setMutationFeedback({
        severity: err?.isAmbiguousMutation ? 'warning' : 'error',
        message: err?.message || 'Delete failed.',
      });
      if (err?.isAmbiguousMutation) await snapshot.refresh();
    }
  };

  const handleDeleteWatchlist = async (symbol) => {
    setMutationFeedback(null);
    try {
      await equityClient.deleteWatchlistItem(symbol);
      setMutationFeedback({
        severity: 'success',
        message: `Removed ${symbol} from active watchlist.`,
      });
      await snapshot.refresh();
    } catch (err) {
      if (err?.isAuthError) {
        clearSensitiveState(err);
        return;
      }
      setMutationFeedback({
        severity: err?.isAmbiguousMutation ? 'warning' : 'error',
        message: err?.message || 'Failed to remove watchlist item.',
      });
      if (err?.isAmbiguousMutation) await snapshot.refresh();
    }
  };

  const portfolioSymbols = (snapshot.holdings || []).map((h) => h.symbol);
  const watchlistSymbols = (snapshot.watchlist || []).map((w) => w.symbol);

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <AppBar position="static">
        <Toolbar>
          <Typography variant="h6" sx={{ flexGrow: 1, fontWeight: 700 }}>
            Equity Research & Portfolio
          </Typography>
          <Typography variant="caption" sx={{ opacity: 0.9 }}>
            Private Owner Workspace · Research Only (No Live Orders)
          </Typography>
        </Toolbar>
      </AppBar>

      <Box sx={{ bgcolor: 'background.paper', borderBottom: 1, borderColor: 'divider' }}>
        <Container maxWidth="xl">
          <Tabs
            value={activeTab}
            onChange={handleTabChange}
            variant="scrollable"
            scrollButtons="auto"
          >
            <Tab label="Overview" value="overview" />
            <Tab label="Portfolio" value="portfolio" />
            <Tab label="Watchlist" value="watchlist" />
            <Tab label="Signals & History" value="signals" />
            <Tab label="Research (Backtest)" value="research" />
          </Tabs>
        </Container>
      </Box>

      <Container maxWidth="xl" sx={{ mt: 3, mb: 5 }}>
        {snapshot.authLost ? (
          <Alert
            severity="error"
            action={
              <Button color="inherit" size="small" onClick={() => window.location.reload()}>
                Re-authenticate
              </Button>
            }
          >
            <AlertTitle>Access Lost or Session Expired</AlertTitle>
            {snapshot.error?.message ||
              'Owner authentication is missing or expired. All portfolio data has been cleared from memory.'}
          </Alert>
        ) : snapshot.loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 320 }}>
            <Box sx={{ textAlign: 'center' }}>
              <CircularProgress size={48} />
              <Typography sx={{ mt: 2 }}>Loading private equity snapshot...</Typography>
            </Box>
          </Box>
        ) : snapshot.error && !snapshot.lastFetchedAt ? (
          <Alert
            severity="error"
            action={
              <Button color="inherit" size="small" onClick={snapshot.refresh}>
                Retry
              </Button>
            }
          >
            <AlertTitle>Unable to Load Dashboard</AlertTitle>
            {snapshot.error.message}
          </Alert>
        ) : (
          <>
            <SessionStatus
              pipeline={snapshot.pipeline}
              regime={snapshot.regime}
              portfolioSummary={snapshot.portfolioSummary}
              watchlist={snapshot.watchlist}
              snapshotTrust={snapshot.snapshotTrust}
              refreshing={snapshot.refreshing}
              lastFetchedAt={snapshot.lastFetchedAt}
              onRefresh={snapshot.refresh}
            />

            {mutationFeedback && (
              <Alert
                severity={mutationFeedback.severity}
                onClose={() => setMutationFeedback(null)}
                sx={{ mb: 2 }}
              >
                {mutationFeedback.message}
              </Alert>
            )}

            {activeTab === 'overview' && (
              <OverviewTab
                portfolioSummary={snapshot.portfolioSummary}
                holdings={snapshot.holdings}
                watchlist={snapshot.watchlist}
                signals={snapshot.signals}
                signalsBySymbol={snapshot.signalsBySymbol}
                regime={snapshot.regime}
                snapshotTrust={snapshot.snapshotTrust}
                onInspectSymbol={handleInspectSymbol}
              />
            )}

            {activeTab === 'portfolio' && (
              <>
                <HoldingEditor
                  onSaved={snapshot.refresh}
                  onDeletedAll={async (sym) => {
                    setMutationFeedback({
                      severity: 'success',
                      message: `Removed ${sym} across all broker accounts.`,
                    });
                    await snapshot.refresh();
                  }}
                  onAuthError={clearSensitiveState}
                  deleteConfirmRequest={deleteConfirmRequest}
                  onClearDeleteConfirm={() => setDeleteConfirmRequest(null)}
                />
                <CsvImport onImported={snapshot.refresh} onAuthError={clearSensitiveState} />
                <PortfolioTable
                  holdings={snapshot.holdings}
                  signalsBySymbol={snapshot.signalsBySymbol}
                  suppressActionable={snapshot.snapshotTrust.suppressActionable}
                  onInspectSymbol={handleInspectSymbol}
                  onDeleteAccount={handleDeleteAccount}
                  onDeleteSymbol={handleDeleteSymbol}
                />
              </>
            )}

            {activeTab === 'watchlist' && (
              <>
                <WatchlistEditor onSaved={snapshot.refresh} onAuthError={clearSensitiveState} />
                <WatchlistTable
                  items={snapshot.watchlist}
                  signalsBySymbol={snapshot.signalsBySymbol}
                  suppressActionable={snapshot.snapshotTrust.suppressActionable}
                  onInspectSymbol={handleInspectSymbol}
                  onDeleteItem={handleDeleteWatchlist}
                />
              </>
            )}

            {activeTab === 'signals' && (
              <>
                <SignalsTable
                  strategies={strategies}
                  suppressActionable={snapshot.snapshotTrust.suppressActionable}
                  onSelectSymbol={handleInspectSymbol}
                  onAuthError={clearSensitiveState}
                />
                <SymbolDetail
                  symbol={selectedSymbol}
                  initialStrategy={selectedStrategy}
                  strategies={strategies}
                  onChangeSymbol={(sym) => {
                    setSelectedSymbol(sym);
                    updateHash('signals', sym, activeRunId);
                  }}
                  onAuthError={clearSensitiveState}
                />
              </>
            )}

            {activeTab === 'research' && (
              <ResearchTab
                strategies={strategies}
                portfolioSymbols={portfolioSymbols}
                watchlistSymbols={watchlistSymbols}
                activeRunId={activeRunId}
                onSelectRunId={handleSelectRunId}
                onAuthError={clearSensitiveState}
              />
            )}
          </>
        )}
      </Container>
    </ThemeProvider>
  );
}
