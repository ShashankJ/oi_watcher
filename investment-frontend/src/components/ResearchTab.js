import React from 'react';
import { Box } from '@mui/material';
import BacktestForm from './BacktestForm';
import BacktestResult from './BacktestResult';

export default function ResearchTab({
  strategies,
  portfolioSymbols,
  watchlistSymbols,
  activeRunId,
  onSelectRunId,
  onAuthError,
}) {
  return (
    <Box>
      <BacktestForm
        strategies={strategies}
        portfolioSymbols={portfolioSymbols}
        watchlistSymbols={watchlistSymbols}
        onSubmitted={(data) => onSelectRunId(data.run_id)}
        onSelectFailedRun={(failedRunId) => onSelectRunId(failedRunId)}
        onAuthError={onAuthError}
      />
      <BacktestResult
        runId={activeRunId}
        onLookupRunId={(nextRunId) => onSelectRunId(nextRunId)}
        onAuthError={onAuthError}
      />
    </Box>
  );
}
