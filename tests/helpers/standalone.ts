import * as http from 'node:http';
import { expect } from 'vitest';
import type { StandaloneServerHandle } from '../../src/app/sidecar-server';

export function httpRequest(
    baseUrl: string,
    method: string,
    reqPath: string,
    options: { headers?: Record<string, string>; body?: string } = {},
) {
    const headers = { ...options.headers };
    if (options.body !== undefined && !headers['Content-Length']) {
        headers['Content-Length'] = String(Buffer.byteLength(options.body));
    }
    return new Promise<{
        status: number;
        headers: http.IncomingHttpHeaders;
        text: string;
        buffer: Buffer;
        json: () => ReturnType<typeof JSON.parse>;
    }>((resolve, reject) => {
        const req = http.request(new URL(reqPath, baseUrl), { method, headers }, res => {
            const chunks: Buffer[] = [];
            res.on('data', chunk => chunks.push(chunk));
            res.on('error', reject);
            res.on('end', () => {
                const buffer = Buffer.concat(chunks);
                const text = buffer.toString('utf8');
                resolve({ status: res.statusCode ?? 0, headers: res.headers, buffer, text, json: () => JSON.parse(text) });
            });
        });
        req.on('error', reject);
        req.end(options.body);
    });
}

export async function pairStandaloneSession(handle: StandaloneServerHandle): Promise<{
    sessionToken: string;
    authHeaders: Record<string, string>;
}> {
    const pairRes = await httpRequest(handle.url, 'POST', '/api/auth/pair', {
        headers: { 'Content-Type': 'application/json', Origin: handle.url },
        body: JSON.stringify({ pairingCode: handle.bootstrapPairing!.code }),
    });
    expect(pairRes.status).toBe(200);
    const sessionToken = pairRes.json().sessionToken as string;
    return { sessionToken, authHeaders: { 'X-Monitor-Session': sessionToken, Origin: handle.url } };
}
