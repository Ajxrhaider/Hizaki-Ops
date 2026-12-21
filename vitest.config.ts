/** Reference projects under Samples are not part of the Hizaki Ops test suite. */
import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['tests/**/*.test.ts'] } });
