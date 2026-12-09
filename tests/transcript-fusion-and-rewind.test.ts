import { afterEach, describe, expect, it } from 'vitest';
import {
    appendFileSync,
    mkdirSync,
    mkdtempSync,
    rmSync,
    symlinkSync,
    utimesSync,
    writeFileSync,
} from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
    MAX_DISTINCT_TOOLS_PER_CONVERSATION,
    MAX_JSON_NESTING_DEPTH,
    MAX_TRANSCRIPT_BYTES_PER_TICK,
    MAX_TRANSCRIPT_LINE_BYTES,
    assertContainedTranscriptPath,
    buildCallFingerprint,
    computeInheritedCallFingerprintCounts,
    demultiplexConversationStream,
    exceedsJsonNestingDepth,
    isCompletedCompactionCheckpoint,
    measureUtf8ByteSplit,
    partitionTranscriptBranches,
    scanTranscriptJsonlTick,
} from '../src/core/transcript-scanner';
import { isFullCompactionCheckpoint } from '../src/context-breakdown';
import {
    computeStaticContextFootprint,
    extractYamlFrontmatterSummary,
    sizeStaticSkillsFrontmatter,
} from '../src/core/static-context-sizer';
import {
    CTXTEXT_MAX_IMAGE_BYTES,
    CTXTEXT_MAX_PAGE_CODE_UNITS,
    MASKED_IMAGE_PLACEHOLDER_TEXT,
    createStatefulSecretScrubber,
    findGraphemeSafePageEnd,
    inspectContextFileReadOnly,
    inspectLocalImageTransient,
    paginateScrubbedText,
    resolveContainedFilePath,
    scrubSecretsFromBlock,
    scrubSecretsStateful,
    summarizeMcpConfigStructurally,
    type CtxtextPrincipalContext,
} from '../src/core/ctxtext-inspector';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
    const dir = mkdtempSync(path.join(os.tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
}

afterEach(() => {
    while (tempDirs.length > 0) {
        const dir = tempDirs.pop();
        if (dir) {
            rmSync(dir, { recursive: true, force: true });
        }
    }
});

describe('Streaming Transcript JSONL Scanner (`transcript-scanner.ts`)', () => {
    it('enforces realpathSync brainRoot containment and throws ERR_PATH_TRAVERSAL on symlink escape', () => {
        const root = makeTempDir('acm-brain-root-');
        const outside = makeTempDir('acm-outside-');
        const secretFile = path.join(outside, 'secret.jsonl');
        writeFileSync(secretFile, '{"type":"USER_INPUT","stepIndex":0,"content":"secret"}\n', 'utf8');

        const escapeLink = path.join(root, 'escaped.jsonl');
        symlinkSync(secretFile, escapeLink);

        expect(() => assertContainedTranscriptPath(escapeLink, root)).toThrow(/escapes permitted brain directory/);
        let caughtCode: string | undefined;
        try {
            scanTranscriptJsonlTick({ transcriptPath: escapeLink, brainRoot: root });
        } catch (err) {
            caughtCode = (err as { code?: string }).code;
        }
        expect(caughtCode).toBe('ERR_PATH_TRAVERSAL');
    });

    it('normalizes CRLF/LF byte splits identically and handles UTF-8 BOM, multi-byte CJK/Emoji across 64 KiB boundaries, and USER_INPUT.media', () => {
        const lfSplit = measureUtf8ByteSplit('Hello 世界 🚀\nLine 2\n');
        const crlfSplit = measureUtf8ByteSplit('Hello 世界 🚀\r\nLine 2\r\n');
        expect(crlfSplit).toEqual(lfSplit);
        expect(lfSplit.nonAsciiUtf8Bytes).toBe(10); // '世界' (6 bytes) + '🚀' (4 bytes)

        const root = makeTempDir('acm-utf8-boundary-');
        const transcriptPath = path.join(root, 'transcript.jsonl');

        // Craft line 1 with UTF-8 BOM + media metadata, and line 2 crossing the 65,536-byte chunk boundary mid-emoji ('🚀' = 4 UTF-8 bytes)
        const line1Obj = {
            type: 'USER_INPUT',
            stepIndex: 0,
            forkStepIndex: 2,
            userInput: {
                userResponse: 'Inspect screenshot',
                media: [
                    { mimeType: 'image/png' },
                    { mediaType: 'image/webp' },
                    { mimeType: 'image/png' },
                ],
            },
            usage: {
                inputTokens: 1200,
                cacheReadTokens: 3400,
                outputTokens: 150,
            },
        };
        const line1 = '\uFEFF' + JSON.stringify(line1Obj) + '\n';
        const line1Bytes = Buffer.byteLength(line1, 'utf8');
        const prefixBeforeBoundary = '{"type":"PLANNER_RESPONSE","stepIndex":1,"content":"';
        const prefixBytes = Buffer.byteLength(prefixBeforeBoundary, 'utf8');
        // Position a 4-byte emoji '🚀' so 2 bytes land before offset 65536 and 2 bytes land after 65536
        const padLen = 65536 - line1Bytes - prefixBytes - 2;
        const line2 = prefixBeforeBoundary + 'a'.repeat(padLen) + '🚀世界完成"}\n';

        writeFileSync(transcriptPath, line1 + line2, 'utf8');

        const cursor = scanTranscriptJsonlTick({ transcriptPath, brainRoot: root });
        expect(cursor.transcriptCoverage).toBe('complete');
        expect(cursor.malformedLineCount).toBe(0);
        expect(cursor.events).toHaveLength(2);
        expect(cursor.forkStepIndex).toBe(2);
        expect(cursor.turn1RawPromptTokens).toBe(4600);
        expect(cursor.events[0].media).toEqual({
            mediaCount: 3,
            mimeTypes: ['image/png', 'image/webp'],
        });
        expect(cursor.events[1].nonAsciiUtf8Bytes).toBe(16); // '🚀' (4) + '世界完成' (12)
        expect(cursor.events[1].byteOffset).toBe(line1Bytes);
        expect(cursor.committedEofOffset).toBe(Buffer.byteLength(line1 + line2, 'utf8'));
    });

    it('holds committedEofOffset before a partial half-written EOF line without error, then parses on newline completion and resets on truncation', () => {
        const root = makeTempDir('acm-partial-eof-');
        const transcriptPath = path.join(root, 'transcript.jsonl');
        const completeLine = '{"type":"USER_INPUT","stepIndex":0,"content":"first turn"}\n';
        const halfLinePart1 = '{"type":"PLANNER_RESPONSE","stepIndex":1,"content":"streaming half';
        writeFileSync(transcriptPath, completeLine + halfLinePart1, 'utf8');

        const tick1 = scanTranscriptJsonlTick({ transcriptPath });
        expect(tick1.events).toHaveLength(1);
        expect(tick1.malformedLineCount).toBe(0);
        expect(tick1.committedEofOffset).toBe(Buffer.byteLength(completeLine, 'utf8'));

        // Complete the trailing line in Tick 2
        appendFileSync(transcriptPath, ' finished"}\n', 'utf8');
        const tick2 = scanTranscriptJsonlTick({ transcriptPath, previousCursor: tick1 });
        expect(tick2.events).toHaveLength(2);
        expect(tick2.malformedLineCount).toBe(0);
        expect(tick2.resetCount).toBe(0);

        // Truncate/rewrite the file -> identity size/headHash check triggers clean reset
        writeFileSync(transcriptPath, '{"type":"USER_INPUT","stepIndex":0,"content":"rewritten"}\n', 'utf8');
        const tick3 = scanTranscriptJsonlTick({ transcriptPath, previousCursor: tick2 });
        expect(tick3.events).toHaveLength(1);
        expect(tick3.resetCount).toBe(1);
    });

    it('rejects >64 JSON nesting depth safely without throwing or leaking snippets, and caps distinct tool names at 256', () => {
        const deepJson = '{"a":'.repeat(MAX_JSON_NESTING_DEPTH + 2) + '1' + '}'.repeat(MAX_JSON_NESTING_DEPTH + 2);
        expect(exceedsJsonNestingDepth(deepJson)).toBe(true);

        const root = makeTempDir('acm-limits-');
        const transcriptPath = path.join(root, 'transcript.jsonl');

        const toolCalls = Array.from({ length: MAX_DISTINCT_TOOLS_PER_CONVERSATION + 5 }, (_, idx) => ({
            name: `mcp_tool_${idx}`,
            argumentsJson: '{"q":"ok"}',
        }));
        const validEvent = JSON.stringify({
            type: 'PLANNER_RESPONSE',
            stepIndex: 1,
            plannerResponse: {
                response: 'Invoking tools',
                toolCalls,
            },
        });
        const brokenSecretLine = '{"type":"USER_INPUT","secret":"sk-live-UNCLOSED_RAW_SNIPPET';

        writeFileSync(transcriptPath, `${deepJson}\n${brokenSecretLine}\n${validEvent}\n`, 'utf8');

        const cursor = scanTranscriptJsonlTick({ transcriptPath });
        expect(cursor.malformedLineCount).toBe(2);
        expect(cursor.events).toHaveLength(1);
        expect(Object.keys(cursor.toolCounts)).toHaveLength(MAX_DISTINCT_TOOLS_PER_CONVERSATION);
        expect(cursor.overflowDistinctTools).toBe(5);
        expect(cursor.overflowToolCallCount).toBe(5);
        expect(JSON.stringify(cursor)).not.toContain('UNCLOSED_RAW_SNIPPET');
    });

    it('resumes a multi-tick single-line record via resumableLexerState without deadlock and skips lines exceeding maxLineBytes', () => {
        expect(MAX_TRANSCRIPT_BYTES_PER_TICK).toBe(16 * 1024 * 1024);
        expect(MAX_TRANSCRIPT_LINE_BYTES).toBe(20 * 1024 * 1024);

        const root = makeTempDir('acm-multitick-line-');
        const transcriptPath = path.join(root, 'transcript.jsonl');

        // Tick budget = 128 KiB, maxLineBytes = 300 KiB:
        // - Line 1 is 200 KiB (spans Tick 1 -> Tick 2 via resumableLexerState!)
        // - Line 2 is 360 KiB (> maxLineBytes -> skipped cleanly without crashing)
        // - Line 3 is short valid line
        const line1 = JSON.stringify({
            type: 'TOOL_RESULT',
            stepIndex: 1,
            output: 'x'.repeat(200 * 1024),
        }) + '\n';
        const line2 = JSON.stringify({
            type: 'TOOL_RESULT',
            stepIndex: 2,
            output: 'y'.repeat(360 * 1024),
        }) + '\n';
        const line3 = JSON.stringify({
            type: 'PLANNER_RESPONSE',
            stepIndex: 3,
            content: 'after oversize',
        }) + '\n';
        writeFileSync(transcriptPath, line1 + line2 + line3, 'utf8');

        // Use append-mode simulation: first write line1 alone so Tick 1 hits budget mid-line before EOF!
        writeFileSync(transcriptPath, line1 + line3, 'utf8');
        const t1 = scanTranscriptJsonlTick({
            transcriptPath,
            maxBytesPerTick: 128 * 1024,
            maxLineBytes: 300 * 1024,
        });
        // File > 128 KiB initial scan uses Head+Tail windowing; now test append of 200 KiB single line on an initialized cursor!
        const appendPath = path.join(root, 'append-resumable.jsonl');
        writeFileSync(appendPath, '{"type":"USER_INPUT","stepIndex":0,"content":"seed"}\n', 'utf8');
        const seedCursor = scanTranscriptJsonlTick({
            transcriptPath: appendPath,
            maxBytesPerTick: 128 * 1024,
            maxLineBytes: 300 * 1024,
        });
        expect(seedCursor.events).toHaveLength(1);

        appendFileSync(appendPath, line1 + line2 + line3, 'utf8');
        const stepA = scanTranscriptJsonlTick({
            transcriptPath: appendPath,
            previousCursor: seedCursor,
            maxBytesPerTick: 128 * 1024,
            maxLineBytes: 300 * 1024,
        });
        expect(stepA.resumableLexerState).not.toBeNull();

        let cur = stepA;
        for (let guard = 0; guard < 6 && (cur.resumableLexerState !== null || cur.committedEofOffset < cur.identity.size); guard++) {
            cur = scanTranscriptJsonlTick({
                transcriptPath: appendPath,
                previousCursor: cur,
                maxBytesPerTick: 128 * 1024,
                maxLineBytes: 300 * 1024,
            });
        }
        expect(cur.resumableLexerState).toBeNull();
        expect(cur.oversizeSkippedLineCount).toBe(1);
        expect(cur.events.map(e => e.stepIndex)).toEqual([0, 1, 3]);
        expect(t1.transcriptCoverage).toBeDefined();
    });

    it('windows >16 MiB transcripts as head_tail_windowed on Tick 1 and backfills to complete on Tick 2', () => {
        const root = makeTempDir('acm-16mib-window-');
        const transcriptPath = path.join(root, 'large.jsonl');

        // Build ~17 MiB file out of ~340 lines of ~51 KiB each
        const payload = 'z'.repeat(50 * 1024);
        const lines: string[] = [];
        for (let i = 0; i < 340; i++) {
            lines.push(JSON.stringify({
                type: i === 0 ? 'USER_INPUT' : 'TOOL_RESULT',
                stepIndex: i,
                content: payload,
                ...(i === 0 ? { usage: { inputTokens: 8192, outputTokens: 64 } } : {}),
            }));
        }
        writeFileSync(transcriptPath, lines.join('\n') + '\n', 'utf8');

        const tick1 = scanTranscriptJsonlTick({ transcriptPath });
        expect(tick1.transcriptCoverage).toBe('head_tail_windowed');
        expect(tick1.gapRange).not.toBeNull();
        expect(tick1.turn1RawPromptTokens).toBe(8192);
        expect(tick1.events.length).toBeGreaterThan(200);
        expect(tick1.events.length).toBeLessThan(340);

        const tick2 = scanTranscriptJsonlTick({ transcriptPath, previousCursor: tick1 });
        expect(tick2.transcriptCoverage).toBe('complete');
        expect(tick2.gapRange).toBeNull();
        expect(tick2.events).toHaveLength(340);
        expect(tick2.events[0].stepIndex).toBe(0);
        expect(tick2.events[339].stepIndex).toBe(339);
    });
});

describe('D07 CHECKPOINT Normalizer, O(n) Branch Rewind & Fork Lineage Demux', () => {
    it('applies exact D07 integer 10*post <= 7*pre predicate across both transcript-scanner and context-breakdown', () => {
        // 1. Index-0 bootstrap accepts completed: true and isCompactionCompleted: true
        expect(isCompletedCompactionCheckpoint({ type: 'CHECKPOINT', completed: true, postTokens: 18_000 }, 0)).toBe(true);
        expect(isCompletedCompactionCheckpoint({ type: 'CHECKPOINT', isCompactionCompleted: true, postTokens: 18_000 }, 0)).toBe(true);
        expect(isFullCompactionCheckpoint({ completed: true, afterTokens: 18_000 }, 0)).toBe(true);
        expect(isFullCompactionCheckpoint({ isCompactionCompleted: true, afterTokens: 18_000 }, 0)).toBe(true);

        // 2. Explicit incomplete flags veto even >= 30% token drops!
        expect(isCompletedCompactionCheckpoint({
            type: 'CHECKPOINT',
            completed: false,
            preTokens: 100_000,
            postTokens: 40_000,
        }, 5)).toBe(false);
        expect(isCompletedCompactionCheckpoint({
            type: 'CHECKPOINT',
            intentOnly: true,
            preTokens: 100_000,
            postTokens: 40_000,
        }, 5)).toBe(false);
        expect(isFullCompactionCheckpoint({
            completed: false,
            beforeTokens: 100_000,
            afterTokens: 40_000,
        }, 5)).toBe(false);

        // 3. Exact integer boundary: 100,000 -> 70,000 and 90 -> 63 PASS; 90 -> 64 FAILS (zero IEEE-754 90*0.7 drift)
        expect(isCompletedCompactionCheckpoint({ type: 'CHECKPOINT', preTokens: 100_000, postTokens: 70_000 }, 3)).toBe(true);
        expect(isCompletedCompactionCheckpoint({ type: 'CHECKPOINT', preTokens: 90, postTokens: 63 }, 3)).toBe(true);
        expect(isCompletedCompactionCheckpoint({ type: 'CHECKPOINT', preTokens: 90, postTokens: 64 }, 3)).toBe(false);
        expect(isFullCompactionCheckpoint({ beforeTokens: 90, afterTokens: 63 }, 3)).toBe(true);
        expect(isFullCompactionCheckpoint({ beforeTokens: 90, afterTokens: 64 }, 3)).toBe(false);
    });

    it('partitions O(n) rewinds respecting forkStepIndex floor, equal-step PLANNER_RESPONSE retries, and duplicate USER_INPUT resets', () => {
        const root = makeTempDir('acm-rewind-');
        const transcriptPath = path.join(root, 'rewind.jsonl');
        const rawEvents = [
            { type: 'USER_INPUT', stepIndex: 0, forkStepIndex: 2, content: 'inherited 0' },
            { type: 'PLANNER_RESPONSE', stepIndex: 1, content: 'inherited 1', usage: { inputTokens: 10_000, outputTokens: 200 } },
            // Step 2: user + system + failed attempt 1 + in-place retry attempt 2 (must preserve USER_INPUT(2) & SYSTEM_MESSAGE(2)!)
            { type: 'USER_INPUT', stepIndex: 2, content: 'child prompt step 2' },
            { type: 'SYSTEM_MESSAGE', stepIndex: 2, content: 'system reminder step 2' },
            { type: 'PLANNER_RESPONSE', stepIndex: 2, content: 'aborted response 2a' },
            { type: 'TOOL_CALL', stepIndex: 2, toolName: 'run_command' },
            { type: 'PLANNER_RESPONSE', stepIndex: 2, content: 'retried response 2b', usage: { inputTokens: 100_000, outputTokens: 500 } },
            // Step 3 & 4, then rewind to step 1 (must clamp at forkStepIndex = 2 so steps 0..1 are NEVER popped!)
            { type: 'USER_INPUT', stepIndex: 3, content: 'branch A step 3' },
            { type: 'PLANNER_RESPONSE', stepIndex: 4, content: 'branch A step 4' },
            { type: 'USER_INPUT', stepIndex: 2, content: 'rewound to fork floor step 2' },
            // Equal-step USER_INPUT edit at step 2 -> full step reset!
            { type: 'USER_INPUT', stepIndex: 2, content: 'edited user prompt step 2', usage: { inputTokens: 100_000, outputTokens: 100 } },
            // Completed compaction checkpoint at step 3 (100_000 -> 60_000)
            { type: 'CHECKPOINT', stepIndex: 3, preCompactionTokens: 100_000, postCompactionTokens: 60_000, completed: true },
            { type: 'PLANNER_RESPONSE', stepIndex: 4, content: 'post-compaction turn' },
        ];
        writeFileSync(transcriptPath, rawEvents.map(e => JSON.stringify(e)).join('\n') + '\n', 'utf8');

        const scanned = scanTranscriptJsonlTick({ transcriptPath });
        const partitioned = partitionTranscriptBranches(scanned.events);

        expect(partitioned.effectiveForkFloor).toBe(2);
        expect(partitioned.retryCount).toBe(1);
        expect(partitioned.rewindCount).toBe(2); // rewind + user_edit_reset
        // Inherited steps 0 and 1 MUST survive intact!
        expect(partitioned.activeEvents[0].stepIndex).toBe(0);
        expect(partitioned.activeEvents[1].stepIndex).toBe(1);
        expect(partitioned.activeEvents.map(e => `${e.type}@${e.stepIndex}`)).toEqual([
            'USER_INPUT@0',
            'PLANNER_RESPONSE@1',
            'USER_INPUT@2',
            'CHECKPOINT@3',
            'PLANNER_RESPONSE@4',
        ]);
        expect(partitioned.compactionBoundaries).toHaveLength(1);
        expect(partitioned.compactionBoundaries[0].savedTokens).toBe(40_000);
        expect(partitioned.postCompactionActiveEvents.map(e => `${e.type}@${e.stepIndex}`)).toEqual([
            'CHECKPOINT@3',
            'PLANNER_RESPONSE@4',
        ]);
    });

    it('abstains as ambiguous_unassigned when >= 2 open streams tie, and preserves post-fork identical call multiplicity (2x vs 1x)', () => {
        const demux = demultiplexConversationStream(
            [
                { streamId: 'main', nextStepIndex: 5, lastTotalContextTokens: 40_000, model: 'MODEL_PLACEHOLDER_M537' },
                { streamId: 'worker-a', nextStepIndex: 5, lastTotalContextTokens: 40_100, model: 'MODEL_PLACEHOLDER_M537' },
                { streamId: 'worker-b', nextStepIndex: 9, lastTotalContextTokens: 12_000, model: 'MODEL_PLACEHOLDER_M667' },
            ],
            [
                // Ambiguous: matches both 'main' and 'worker-a' within 2048-token prefix tolerance!
                {
                    eventId: 'ev-tie',
                    stepIndex: 5,
                    uncachedInputTokens: 500,
                    cacheReadTokens: 39_600,
                    outputTokens: 200,
                    model: 'gemini-4-neon',
                },
                // Unique step match on 'worker-b'
                {
                    eventId: 'ev-unique',
                    stepIndex: 9,
                    uncachedInputTokens: 300,
                    cacheReadTokens: 11_800,
                    outputTokens: 150,
                    model: 'gemini-4-carbon',
                },
            ],
        );

        expect(demux.unassignedStreamEvents).toHaveLength(1);
        expect(demux.unassignedStreamEvents[0].reason).toBe('ambiguous_unassigned');
        expect(demux.unassignedStreamEvents[0].candidateStreamIds).toEqual(['main', 'worker-a']);
        expect(demux.assignedByStream['worker-b']).toHaveLength(1);
        expect(demux.assignedByStream['worker-b'][0].confidence).toBe('matched_tuple');

        // Proven-prefix multiplicity: child inherits 1 call with fingerprint F at step 0, then makes an identical-token call at step 0/post-fork
        const sharedCall = {
            model: 'MODEL_PLACEHOLDER_M537',
            inputTokens: 1000,
            outputTokens: 200,
            cacheReadTokens: 4000,
        };
        const parentCalls = [sharedCall, { model: 'MODEL_PLACEHOLDER_M537', inputTokens: 9999, outputTokens: 111 }];
        const childCalls = [sharedCall, sharedCall]; // 2x in child, only index 0 is proven shared leading prefix!

        const lineage = computeInheritedCallFingerprintCounts(parentCalls, childCalls, { parentTruncated: true });
        const fp = buildCallFingerprint(sharedCall);
        expect(lineage.inheritedPrefixLength).toBe(1);
        expect(lineage.inheritedCallFingerprintCounts[fp]).toBe(1);
        expect(lineage.lineageCompleteness).toBe('partial');
    });
});

describe('Static Context Sizer (`static-context-sizer.ts`)', () => {
    it('deduplicates skills by canonical slug FIRST and realpathSync SECOND, sizing ONLY frontmatter', () => {
        const root = makeTempDir('acm-skills-');
        const highPriRoot = path.join(root, 'config-skills');
        const lowPriRoot = path.join(root, 'builtin-skills');
        mkdirSync(path.join(highPriRoot, 'smart-search'), { recursive: true });
        mkdirSync(path.join(lowPriRoot, 'smart-search'), { recursive: true });
        mkdirSync(path.join(lowPriRoot, 'aliased-search'), { recursive: true });

        const hugeBody = '\n# Detailed Body\n' + 'Very long body line that is only loaded via read_file tool_results.\n'.repeat(800);
        const primarySkillFile = path.join(highPriRoot, 'smart-search', 'SKILL.md');
        writeFileSync(
            primarySkillFile,
            `---\nname: smart-search\ndescription: >\n  Fast source-backed search\n  and verification CLI.\n---${hugeBody}`,
            'utf8',
        );
        // Same slug in lower-priority root -> deduplicated by slug
        writeFileSync(
            path.join(lowPriRoot, 'smart-search', 'SKILL.md'),
            `---\nname: smart-search\ndescription: Lower priority duplicate\n---${hugeBody}`,
            'utf8',
        );
        // Different directory name symlinked to same physical SKILL.md -> deduplicated by realpath (dev, ino)
        const differentNameTarget = path.join(root, 'real-other-skill.md');
        writeFileSync(differentNameTarget, '---\nname: unique-helper\ndescription: Single helper skill.\n---\nBody text', 'utf8');
        mkdirSync(path.join(highPriRoot, 'helper-a'), { recursive: true });
        mkdirSync(path.join(lowPriRoot, 'helper-b'), { recursive: true });
        symlinkSync(differentNameTarget, path.join(highPriRoot, 'helper-a', 'SKILL.md'));
        symlinkSync(differentNameTarget, path.join(lowPriRoot, 'helper-b', 'SKILL.md'));

        const fm = extractYamlFrontmatterSummary(
            '---\r\nname: "demo"\r\ndescription: "Short summary"\r\n---\r\nIgnored body',
        );
        expect(fm).toEqual({ name: 'demo', description: 'Short summary', hasFrontmatter: true });

        const sized = sizeStaticSkillsFrontmatter({ skillRoots: [highPriRoot, lowPriRoot] });
        expect(sized.skillItems).toHaveLength(2);
        expect(sized.deduplicatedSkillCount).toBe(2);
        // Frontmatter-only sizing MUST stay tiny (< 120 tokens), NEVER counting the ~12,000-token body!
        expect(sized.skillsTokens).toBeLessThan(200);

        const footprint = computeStaticContextFootprint({
            skillRoots: [highPriRoot, lowPriRoot],
            mcpConfigObject: {
                mcpServers: {
                    enabledServer: { command: 'npx', args: ['-y', 'demo'] },
                    disabledServer: { command: 'npx', disabled: true },
                },
            },
            systemPreambleTokens: 1500,
        });
        expect(footprint.mcpServers).toHaveLength(2);
        expect(footprint.mcpToolsTokens).toBe(420);
        expect(footprint.totalFixedBaselineTokens).toBe(1500 + footprint.skillsTokens + 420);
    });
});

describe('TOS-06b Read-Only Context Inspector & 18-Category Secret Scrubber (`ctxtext-inspector.ts`)', () => {
    it('scrubs all 18 secret categories across chunk boundaries, PEM/YAML blocks, unterminated quotes, and strings already containing [REDACTED]', () => {
        const fakeGoogleKey = 'AIza' + 'SyD9x8A7b6C5d4E3f2G1h0IjKlMnOpQr';
        const fakeOauth = 'ya29.' + 'a0AfH6SMBx9y8Z7w6V5u4T3s2R1q0P';
        const fakeGh = 'ghp_' + '1234567890abcdefghijABCDEFGHIJ12';
        const fakeGhPat = 'github_pat_' + '11ABCDEFG0123456789_abcdefghijklmnopQRSTUV';
        const fakeAnthropic = 'sk-ant-' + 'api03-abcdefghijklmnopqrstuvwxyz012345';
        const fakeOpenAi = 'sk-proj-' + 'abcdefghijklmnopqrstuvwxyz012345';
        const fakeAws = 'AKIA' + 'IOSFODNN7EXAMPLE';
        const fakeSlack = 'xoxb-' + '123456789012-1234567890123-abcdefghijklmnop';
        const fakeJwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';

        const corpus = [
            `1: ${fakeGoogleKey}`,
            `2: ${fakeOauth}`,
            `3: ${fakeGh}`,
            `4: ${fakeGhPat}`,
            `5: ${fakeAnthropic}`,
            `6: ${fakeOpenAi}`,
            `7: ${fakeAws}`,
            `8: ${fakeSlack}`,
            `9: ${fakeJwt}`,
            '10:\n-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAA=\n-----END OPENSSH PRIVATE KEY-----',
            '11: Authorization: Bearer superSecretBearerTokenValue987654321',
            '12: x-api-key: myRawHeaderSecretValue12345',
            '13: --csrf_token=csrfLiveTokenValue987654',
            '14: Cookie: sessionid=abc123xyz987; __Host-token=liveCookieVal',
            '15: postgres://dbadmin:Sup3rS3cretPw@db.internal:5432/prod?api_key=querySecretVal999',
            '16: node cli.js --api-key=cliFlagSecretVal888',
            '17: export CUSTOM_WEBHOOK_SECRET="unterminatedEnvQuoteSecret777',
            '18a: {"note": "prev=[REDACTED] live_tail", "token": "prev=[REDACTED] stillLiveToken666", "dsn": "https://dsnSecret555@sentry.io/1"}',
            '18b:\napi_secret: |\n  multiLineYamlSecretLineOne111\n  multiLineYamlSecretLineTwo222\nsafe_label: visible_ok',
        ].join('\n');

        // Run through stateful scrubber with tiny 97-char chunks to force splits mid-token, mid-PEM, and mid-YAML block!
        const scrubber = createStatefulSecretScrubber(512);
        let streamed = '';
        for (let i = 0; i < corpus.length; i += 97) {
            streamed += scrubber.write(corpus.slice(i, i + 97));
        }
        streamed += scrubber.flush();

        expect(scrubber.getRedactionCount()).toBeGreaterThanOrEqual(18);
        expect(streamed).not.toContain(fakeGoogleKey);
        expect(streamed).not.toContain(fakeOauth);
        expect(streamed).not.toContain(fakeGh);
        expect(streamed).not.toContain(fakeGhPat);
        expect(streamed).not.toContain(fakeAnthropic);
        expect(streamed).not.toContain(fakeOpenAi);
        expect(streamed).not.toContain(fakeAws);
        expect(streamed).not.toContain(fakeSlack);
        expect(streamed).not.toContain(fakeJwt);
        expect(streamed).not.toContain('b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAA=');
        expect(streamed).not.toContain('superSecretBearerTokenValue987654321');
        expect(streamed).not.toContain('myRawHeaderSecretValue12345');
        expect(streamed).not.toContain('csrfLiveTokenValue987654');
        expect(streamed).not.toContain('liveCookieVal');
        expect(streamed).not.toContain('Sup3rS3cretPw');
        expect(streamed).not.toContain('querySecretVal999');
        expect(streamed).not.toContain('cliFlagSecretVal888');
        expect(streamed).not.toContain('unterminatedEnvQuoteSecret777');
        expect(streamed).not.toContain('stillLiveToken666');
        expect(streamed).not.toContain('dsnSecret555');
        expect(streamed).not.toContain('multiLineYamlSecretLineOne111');
        expect(streamed).not.toContain('multiLineYamlSecretLineTwo222');
        expect(streamed).toContain('safe_label: visible_ok');

        const singlePass = scrubSecretsFromBlock('{"token":"[REDACTED] liveTailSecret444"}');
        expect(singlePass.text).not.toContain('liveTailSecret444');
        const helperPass = scrubSecretsStateful(`prefix ${fakeOpenAi} suffix`, 12);
        expect(helperPass.text).not.toContain(fakeOpenAi);
    });

    it('emits ONLY 6-field structural summary for mcp_config.json and scrubs title/metadata secrets', () => {
        const root = makeTempDir('acm-ctxtext-mcp-');
        const mcpPath = path.join(root, 'mcp_config.json');
        writeFileSync(
            mcpPath,
            JSON.stringify({
                mcpServers: {
                    github: {
                        command: '/usr/local/bin/npx',
                        args: ['-y', '@modelcontextprotocol/server-github', '--token=ghp_1234567890abcdefghijABCDEFGHIJ12'],
                        env: {
                            GITHUB_PERSONAL_ACCESS_TOKEN: 'ghp_1234567890abcdefghijABCDEFGHIJ12',
                            NODE_ENV: 'production',
                        },
                    },
                    remoteSse: {
                        url: 'https://user:pass@mcp.example.com/sse?api_key=rawQuerySecret',
                        disabled: true,
                    },
                },
            }),
            'utf8',
        );

        const direct = summarizeMcpConfigStructurally(JSON.stringify({
            mcpServers: { demo: { command: 'node', args: ['a.js'], env: { API_KEY: 'secret' } } },
        }));
        expect(Object.keys(direct[0]).sort()).toEqual([
            'argCount',
            'commandBasename',
            'enabled',
            'envKeyNames',
            'serverName',
            'transport',
        ]);

        const principal: CtxtextPrincipalContext = {
            principalScope: 'sidecar',
            verifiedPrincipalId: 'win-1',
            sessionId: 'sess-1',
            allowedRoots: [root],
        };

        const res = inspectContextFileReadOnly({
            principal,
            targetPath: mcpPath,
            title: 'mcp_config.json --token=leakInTitle999',
            metadataLabel: 'Bearer leakInMetadataBearerToken1234567890',
        });

        expect(res.kind).toBe('mcp_structural_summary');
        expect(res.headers['Cache-Control']).toContain('no-store');
        expect(res.title).not.toContain('leakInTitle999');
        expect(res.metadataLabel).not.toContain('leakInMetadataBearerToken1234567890');
        expect(res.pageText).not.toContain('ghp_1234567890abcdefghijABCDEFGHIJ12');
        expect(res.pageText).not.toContain('rawQuerySecret');
        expect(res.mcpSummary).toEqual([
            {
                serverName: 'github',
                transport: 'stdio',
                enabled: true,
                commandBasename: 'npx',
                argCount: 3,
                envKeyNames: ['GITHUB_PERSONAL_ACCESS_TOKEN', 'NODE_ENV'],
            },
            {
                serverName: 'remoteSse',
                transport: 'sse',
                enabled: false,
                commandBasename: null,
                argCount: 0,
                envKeyNames: [],
            },
        ]);
    });

    it('paginates <= 20,000 units without splitting ZWJ emoji graphemes, rejects stale fileETag tokens, and enforces <= 256 KiB image & privacy mask guards', () => {
        // Family ZWJ emoji '👨‍👩‍👧‍👦' is 11 UTF-16 code units — boundary at unit 15 must back up cleanly before the cluster!
        const zwj = '👨‍👩‍👧‍👦';
        expect(zwj.length).toBe(11);
        const textWithZwj = '0123456789' + zwj + 'after';
        const safeEnd = findGraphemeSafePageEnd(textWithZwj, 0, 15);
        expect(safeEnd).toBe(10);
        const paged1 = paginateScrubbedText(textWithZwj, { offsetCodeUnits: 0, maxCodeUnitsPerPage: 15, fileETag: 'etag-1' });
        expect(paged1.pageText).toBe('0123456789');
        const paged2 = paginateScrubbedText(textWithZwj, {
            offsetCodeUnits: paged1.nextOffsetCodeUnits!,
            maxCodeUnitsPerPage: 15,
            fileETag: 'etag-1',
        });
        expect(paged2.pageText.startsWith(zwj)).toBe(true);
        expect(CTXTEXT_MAX_PAGE_CODE_UNITS).toBe(20_000);

        const root = makeTempDir('acm-ctxtext-page-');
        const outside = makeTempDir('acm-ctxtext-out-');
        const outFile = path.join(outside, 'secret.md');
        writeFileSync(outFile, 'outside', 'utf8');
        expect(() => resolveContainedFilePath(outFile, [root])).toThrow(/escapes permitted ctxtext roots/);

        const docPath = path.join(root, 'GEMINI.md');
        writeFileSync(docPath, 'A'.repeat(25_000), 'utf8');
        const principal: CtxtextPrincipalContext = {
            principalScope: 'ide_webview',
            verifiedPrincipalId: 'webview-1',
            sessionId: 'sess-2',
            allowedRoots: [root],
        };

        const p1 = inspectContextFileReadOnly({ principal, targetPath: docPath });
        expect(p1.pageText.length).toBe(20_000);
        expect(p1.continuationToken).not.toBeNull();

        // Mutate file size/mtime -> continuation token MUST throw ERR_STALE_CONTINUATION_TOKEN
        writeFileSync(docPath, 'A'.repeat(25_005), 'utf8');
        const future = new Date(Date.now() + 5000);
        utimesSync(docPath, future, future);
        expect(() => inspectContextFileReadOnly({
            principal,
            targetPath: docPath,
            continuationToken: p1.continuationToken,
        })).toThrow(/Stale or mismatched ctxtext continuation token/);

        // Transient image guard: <= 256 KiB inline PNG, > 256 KiB rejected, privacyMasked -> [已打码图片 / Masked Image]
        expect(CTXTEXT_MAX_IMAGE_BYTES).toBe(256 * 1024);
        const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
        const smallPng = path.join(root, 'small.png');
        writeFileSync(smallPng, pngHeader);

        const maskedImg = inspectLocalImageTransient({
            principal: { ...principal, privacyMasked: true },
            targetPath: smallPng,
        });
        expect(maskedImg.kind).toBe('masked_placeholder');
        expect(maskedImg.placeholderText).toBe(MASKED_IMAGE_PLACEHOLDER_TEXT);
        expect(maskedImg.dataUri).toBeNull();

        const validImg = inspectLocalImageTransient({ principal, targetPath: smallPng });
        expect(validImg.kind).toBe('inline_image');
        expect(validImg.mimeType).toBe('image/png');
        expect(validImg.dataUri?.startsWith('data:image/png;base64,')).toBe(true);

        const bigPng = path.join(root, 'oversize.png');
        writeFileSync(bigPng, Buffer.concat([pngHeader, Buffer.alloc(CTXTEXT_MAX_IMAGE_BYTES + 16)]));
        const rejectedImg = inspectLocalImageTransient({ principal, targetPath: bigPng });
        expect(rejectedImg.kind).toBe('oversize_rejected');
        expect(rejectedImg.dataUri).toBeNull();
    });
});
