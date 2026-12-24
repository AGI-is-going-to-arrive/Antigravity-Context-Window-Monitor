// Pure timing policy shared by the host, persistence and the browser ledger.
export const MIN_STREAM_SECONDS = 0.05;
export const MIN_OUTPUT_TOKENS_FOR_SPEED = 2;

export const BUFFERED_DECODE_MIN_OUTPUT_TOKENS = 16;
export const BUFFERED_DECODE_HIGH_TPS = 1000;
export const BUFFERED_DECODE_HIGH_TTFT_RATIO = 3;
export const BUFFERED_DECODE_MODERATE_TPS = 600;
export const BUFFERED_DECODE_MODERATE_TTFT_RATIO = 5;

/**
 * A high apparent rate together with a long wait relative to streaming can
 * indicate that the stream measured only a final flush. This is a heuristic,
 * not proof of buffering. Never infer a missing phase or alter the raw timings.
 */
export function isBufferedTtftDecodeSample(
    outputTokens: number | null | undefined,
    streamingSeconds: number | null | undefined,
    ttftSeconds: number | null | undefined,
): boolean {
    if (typeof outputTokens !== 'number' || !Number.isFinite(outputTokens) || outputTokens < BUFFERED_DECODE_MIN_OUTPUT_TOKENS
        || typeof streamingSeconds !== 'number' || !Number.isFinite(streamingSeconds) || streamingSeconds <= 0
        || typeof ttftSeconds !== 'number' || !Number.isFinite(ttftSeconds) || ttftSeconds <= 0) {
        return false;
    }
    const rate = outputTokens / streamingSeconds;
    const ratio = ttftSeconds / streamingSeconds;
    return (rate >= BUFFERED_DECODE_HIGH_TPS && ratio >= BUFFERED_DECODE_HIGH_TTFT_RATIO)
        || (rate >= BUFFERED_DECODE_MODERATE_TPS && ratio >= BUFFERED_DECODE_MODERATE_TTFT_RATIO);
}

/** Hard gate for decode-only aggregates. TTFT is optional for decode. */
export function isValidDecodeSpeedSample(
    outputTokens: number,
    streamingSeconds: number | null | undefined,
    ttftSeconds?: number | null,
): streamingSeconds is number {
    return typeof streamingSeconds === 'number' && Number.isFinite(streamingSeconds)
        && streamingSeconds >= MIN_STREAM_SECONDS
        && Number.isFinite(outputTokens) && outputTokens >= MIN_OUTPUT_TOKENS_FOR_SPEED
        && Number.isFinite(outputTokens / streamingSeconds)
        && !isBufferedTtftDecodeSample(outputTokens, streamingSeconds, ttftSeconds);
}
