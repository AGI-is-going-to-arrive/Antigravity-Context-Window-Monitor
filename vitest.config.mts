import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const vscodeMockPath = fileURLToPath(new URL('./__mocks__/vscode.ts', import.meta.url));

export default defineConfig({
    test: {
        name: 'unit',
        allowOnly: false,
        expect: { requireAssertions: true },
        setupFiles: ['./tests/helpers/assertion-evidence.ts'],
        includeTaskLocation: true,
        include: ['tests/*.test.ts'],
        testTimeout: 20_000,
        hookTimeout: 15_000,
        exclude: [
            'tests/integration/**',
            'tests/e2e/**',
            'out/**',
            'out-tsc/**',
            'dist/**',
            'dist-stage/**',
            'node_modules/**',
        ],
    },
    resolve: {
        alias: {
            vscode: vscodeMockPath,
        },
    },
});
