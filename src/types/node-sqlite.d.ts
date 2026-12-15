declare module 'node:sqlite' {
    type SQLInputValue = string | number | bigint | null | NodeJS.ArrayBufferView;

    export class DatabaseSync {
        constructor(filename: string, options?: { readOnly?: boolean });
        prepare(sql: string): {
            all(...params: SQLInputValue[]): Record<string, unknown>[];
            run(...params: SQLInputValue[]): { changes: number | bigint; lastInsertRowid: number | bigint };
        };
        exec(sql: string): void;
        close(): void;
    }
}
