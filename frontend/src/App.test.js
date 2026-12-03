import { render, screen } from '@testing-library/react';
import App from './App';

jest.mock('react-router-dom', () => ({
  Routes: ({ children }) => children,
  Route: () => null,
  useNavigate: () => jest.fn(),
  useLocation: () => ({ pathname: '/' })
}), { virtual: true });
jest.mock('./pages/Dashboard', () => () => null);
jest.mock('./pages/DataOverviewPage', () => () => null);
jest.mock('./pages/VisualizationPage', () => () => null);
jest.mock('./pages/SavedDataPage', () => () => null);
jest.mock('./pages/CleaningPage', () => () => null);
jest.mock('./pages/SettingsPage', () => () => null);
jest.mock('./pages/RecentlyOpenedPage', () => () => null);
jest.mock('./pages/IntegrationsPage', () => () => null);

test('requires the configured API key before showing the app', () => {
  sessionStorage.clear();
  render(<App />);
  expect(screen.getByRole('heading', { name: /connect to datasphere/i })).toBeTruthy();
  expect(screen.getByRole('button', { name: /connect/i })).toBeTruthy();
});
