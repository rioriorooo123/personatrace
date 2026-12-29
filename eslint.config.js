'use strict';

module.exports = [
  {
    ignores: ['node_modules/**', '_site/**', 'playwright-report/**', 'test-results/**', 'server/data/**']
  },
  {
    files: ['**/*.js', '**/*.cjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: {
        window: 'readonly',
        document: 'readonly',
        navigator: 'readonly',
        location: 'readonly',
        indexedDB: 'readonly',
        crypto: 'readonly',
        fetch: 'readonly',
        caches: 'readonly',
        Worker: 'readonly',
        BroadcastChannel: 'readonly',
        AbortController: 'readonly',
        URL: 'readonly',
        Blob: 'readonly',
        TextEncoder: 'readonly',
        TextDecoder: 'readonly',
        btoa: 'readonly',
        atob: 'readonly',
        confirm: 'readonly',
        matchMedia: 'readonly',
        localStorage: 'readonly',
        sessionStorage: 'readonly',
        console: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        module: 'readonly',
        require: 'readonly',
        process: 'readonly',
        Buffer: 'readonly',
        Event: 'readonly',
        getComputedStyle: 'readonly',
        __dirname: 'readonly',
        globalThis: 'readonly',
        self: 'readonly',
        importScripts: 'readonly',
        PersonaTrace: 'readonly',
        PersonaTraceImport: 'readonly',
        PersonaTraceCrypto: 'readonly',
        PersonaTraceBackup: 'readonly',
        PersonaTraceStore: 'readonly',
        PersonaTraceSync: 'readonly',
        PersonaTraceSemantic: 'readonly',
        PersonaTraceApi: 'readonly'
      }
    },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
      'no-redeclare': 'error'
    }
  },
  {
    files: ['server/**/*.js'],
    languageOptions: {
      globals: {
        crypto: 'readonly',
        URL: 'readonly'
      }
    },
    rules: {
      'no-redeclare': 'off'
    }
  },
  {
    files: ['semantic-worker.js'],
    languageOptions: {
      sourceType: 'module',
      globals: {
        self: 'readonly',
        fetch: 'readonly',
        crypto: 'readonly',
        URL: 'readonly',
        Blob: 'readonly',
        btoa: 'readonly',
        import: 'readonly'
      }
    }
  }
];
