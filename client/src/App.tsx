import React from 'react';
import { RouterProvider } from 'react-router-dom';
import { ThemeProvider } from './app/providers/ThemeProvider';
import { AuthProvider } from './app/providers/AuthProvider';
import { UnsavedChangesProvider } from './app/providers/UnsavedChangesProvider';
import { appRouter } from './app/router/AppRouter';

const App: React.FC = () => (
  <ThemeProvider>
    <AuthProvider>
      <UnsavedChangesProvider>
        <RouterProvider router={appRouter} />
      </UnsavedChangesProvider>
    </AuthProvider>
  </ThemeProvider>
);

export default App;
