import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';

jest.mock('./context/AuthContext', () => ({
  AuthProvider: ({ children }) => children,
  useAuth: () => ({ user: null, loading: true }),
}));

test('shows a session check state instead of a blank page while auth initializes', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  window.history.pushState({}, '', '/dashboard');

  const container = document.createElement('div');
  const root = createRoot(container);

  await act(async () => {
    root.render(<App />);
  });

  expect(container.querySelector('[role="status"]')?.textContent).toContain('Checking your session...');

  await act(async () => {
    root.unmount();
  });
});
