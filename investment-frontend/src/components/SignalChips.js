import React from 'react';
import { Chip, Stack, Tooltip, Typography } from '@mui/material';
import { formatNum } from '../utils/formatters';

function getSignalColor(signal, suppressActionable) {
  if (suppressActionable) return 'default';
  if (signal === 'BUY') return 'success';
  if (signal === 'SELL') return 'error';
  if (signal === 'HOLD') return 'warning';
  return 'default';
}

export default function SignalChips({ signals = [], suppressActionable = false, onSelectSymbol }) {
  if (!signals || signals.length === 0) {
    return (
      <Typography variant="caption" color="text.secondary">
        No evaluation (missing/insufficient history or unconfirmed regime)
      </Typography>
    );
  }

  const distinctActions = new Set(signals.map((s) => s.signal));
  const hasConflict = distinctActions.has('BUY') && distinctActions.has('SELL');

  return (
    <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap alignItems="center">
      {hasConflict && (
        <Chip size="small" color="warning" variant="outlined" label="Conflict" />
      )}
      {signals.map((sig) => {
        const label = `${sig.strategy_name}: ${sig.signal} (${formatNum(sig.score, 1)})`;
        const tooltip = [
          `Date: ${sig.date || 'N/A'}`,
          `Regime: ${sig.regime || 'N/A'}`,
          sig.entry_price != null ? `Entry: ${formatNum(sig.entry_price, 2)}` : null,
          sig.stop_loss != null ? `Stop: ${formatNum(sig.stop_loss, 2)}` : null,
          sig.target_price != null ? `Target: ${formatNum(sig.target_price, 2)}` : null,
        ]
          .filter(Boolean)
          .join(' | ');
        return (
          <Tooltip key={`${sig.symbol}-${sig.strategy_name}`} title={tooltip}>
            <Chip
              size="small"
              label={label}
              color={getSignalColor(sig.signal, suppressActionable)}
              variant={suppressActionable ? 'outlined' : 'filled'}
              onClick={onSelectSymbol ? () => onSelectSymbol(sig.symbol, sig.strategy_name) : undefined}
            />
          </Tooltip>
        );
      })}
    </Stack>
  );
}
