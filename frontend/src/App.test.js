import { render, screen } from '@testing-library/react';
import App from './App';

test('renders app bar title and action buttons', () => {
  render(<App />);
  const titleElement = screen.getByText(/Trillionaires \(S&A\) Formula/i);
  expect(titleElement).toBeInTheDocument();

  const tokenButton = screen.getByRole('button', { name: /set token/i });
  expect(tokenButton).toBeInTheDocument();

  const bellButton = screen.getByRole('button', { name: /notifications/i });
  expect(bellButton).toBeInTheDocument();
});
