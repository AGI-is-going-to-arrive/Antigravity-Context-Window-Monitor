import { afterEach, expect } from 'vitest';

declare module 'vitest' {
    interface TaskMeta {
        assertionCalls?: number;
    }
}

// Vitest enforces requireAssertions at the end of the test body. Record the
// public counters separately from static checks for incomplete expect chains.
afterEach(context => {
    const local = context.expect.getState().assertionCalls;
    context.task.meta.assertionCalls = context.task.concurrent ? local : local + expect.getState().assertionCalls;
});
