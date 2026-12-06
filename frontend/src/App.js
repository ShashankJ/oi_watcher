import React, { useState } from 'react';
import { CssBaseline, AppBar, Toolbar, Typography, Button, Box } from '@mui/material';
import Dashboard from './Dashboard';
import TokenDialog from './components/TokenDialog';
import NotificationCenter from './components/NotificationCenter';
import { NotificationProvider } from './context/NotificationContext';

function AppContent() {
  const [tokenDialogOpen, setTokenDialogOpen] = useState(false);

  return (
    <div className="App">
      <CssBaseline />
      <AppBar position="static">
        <Toolbar>
          <Typography variant="h6" component="div" sx={{ flexGrow: 1 }}>
            Trillionaires (S&A) Formula
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'center' }}>
            <NotificationCenter />
            <Button
              color="inherit"
              onClick={() => setTokenDialogOpen(true)}
              variant="outlined"
              sx={{ borderColor: 'white' }}
            >
              Set Token
            </Button>
          </Box>
        </Toolbar>
      </AppBar>
      <main>
        <Dashboard />
      </main>
      <TokenDialog
        open={tokenDialogOpen}
        onClose={() => setTokenDialogOpen(false)}
      />
    </div>
  );
}

function App() {
  return (
    <NotificationProvider>
      <AppContent />
    </NotificationProvider>
  );
}

export default App;
