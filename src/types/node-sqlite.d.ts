declare module 'node:sqlite' {
    export class DatabaseSync {
        constructor(filename: string, options: { readOnly: boolean });
        prepare(sql: string): { all(...params: (string | number)[]): Record<string, unknown>[] };
        exec(sql: string): void;
        close(): void;
    }
}
