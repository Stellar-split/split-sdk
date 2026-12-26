import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
    // Co-located SDK suites under src/__tests__ are opted in individually;
    // the other legacy suites in that directory do not pass yet.
    include: [
      'test/**/*.test.{ts,tsx}',
      'tests/**/*.test.{ts,tsx}',
      'src/__tests__/sdkTimeouts.test.ts',
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules/',
        'test/',
        'tests/',
        'dist/',
        '**/*.d.ts',
        '**/*.config.*',
        '**/mockData.ts',
      ],
    },
  },
  resolve: {
    extensions: ['.ts', '.tsx', '.js', '.jsx'],
  },
});
