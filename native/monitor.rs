//! Numeric engine shared by the App and IDE. The host interns text per call.
//! No allocator, imports, filesystem, threads, clock, or persisted identifiers.
#![cfg_attr(not(test), no_std)]

#[cfg(not(test))]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

const TIMELINE: u32 = 1;
const FIRST_GREATER: u32 = 2;
const SETTLE: u32 = 3;
const ENRICH: u32 = 4;
const TIMESTAMPS: u32 = 5;
const INHERIT: u32 = 6;
const LIVE: u32 = 7;

// Reserve a single page for the stack and constants. Grow numeric scratch
// only as needed and never beyond the linker's hard limit of 64 data pages.
const PAGE: usize = 65536;
const WORDS: usize = 1 << 20;

fn table_words(op: u32, words: usize, n: usize, other: usize) -> Option<usize> {
    let step_count = words.checked_sub(3 * (n + other))?;
    let estimate = match op {
        SETTLE => n + step_count,
        TIMESTAMPS => 3 * other,
        _ => 3 * other + n + step_count,
    };
    Some(3 * (estimate * 2).max(8).next_power_of_two())
}

fn required(op: u32, words: usize, count: usize, other: usize) -> Option<usize> {
    if words > WORDS || count > WORDS - words || other > WORDS {
        return None;
    }
    let scratch = match op {
        TIMELINE if words == 4 * count => count,
        LIVE if words == 14 * other && count == 28 => 0,
        FIRST_GREATER if words == 2 * (count + other) => 0,
        SETTLE | ENRICH | INHERIT | TIMESTAMPS => table_words(op, words, count, other)?,
        _ => return None,
    };
    let total = words + count + scratch;
    (total <= WORDS).then_some(total)
}

#[cfg(target_arch = "wasm32")]
#[no_mangle]
pub extern "C" fn reserve(op: u32, words: usize, count: usize, other: usize) -> usize {
    use core::arch::wasm32::{memory_grow, memory_size};
    let Some(total) = required(op, words, count, other) else {
        return 0;
    };
    let pages = 1 + (total * 4).div_ceil(PAGE);
    let current = memory_size::<0>();
    if pages > current && memory_grow::<0>(pages - current) == usize::MAX {
        return 0;
    }
    PAGE
}

/// Synchronous, non-reentrant ABI. All lengths are in u32 words, and the
/// output follows the input. Never consume partial results after failure.
#[cfg(target_arch = "wasm32")]
#[no_mangle]
pub extern "C" fn run(op: u32, words: usize, count: usize, other: usize) -> bool {
    let Some(total) = required(op, words, count, other) else {
        return false;
    };
    if PAGE + total * 4 > core::arch::wasm32::memory_size::<0>() * PAGE {
        return false;
    }
    // SAFETY: the build checks the initial image fits exactly one page. All
    // subsequent pages belong to this single scratch allocation. The instance
    // is private, unshared and import-free, with no callbacks during this call.
    let arena = unsafe { core::slice::from_raw_parts_mut(PAGE as *mut u32, total) };
    evaluate(op, words, count, other, arena)
}

fn evaluate(op: u32, words: usize, count: usize, other: usize, arena: &mut [u32]) -> bool {
    let (input, remaining) = arena.split_at_mut(words);
    let (out, scratch) = remaining.split_at_mut(count);
    match op {
        TIMELINE if words == 4 * count && count <= scratch.len() => {
            timeline(input, out, &mut scratch[..count]);
            true
        }
        FIRST_GREATER if words == 2 * (count + other) => {
            first_greater(input, out, other);
            true
        }
        LIVE if words == 14 * other && count == 28 => {
            live(input, out);
            true
        }
        SETTLE | ENRICH | INHERIT | TIMESTAMPS => join(op, input, out, other, scratch).is_some(),
        _ => false,
    }
}

fn number(input: &[u32], i: usize) -> f64 {
    f64::from_bits((input[i] as u64) | ((input[i + 1] as u64) << 32))
}

// One pass over the active conversation for the App's live display.
// Preserve input order for all floating-point additions. A missing timestamp
// sorts before any date; on equal timestamps the last received row wins.
fn live(rows: &[u32], out: &mut [u32]) {
    let mut latest = -1.0;
    let mut seen = 0.0;
    let (mut ts, mut speed_ts, mut ttft_ts) =
        (f64::NEG_INFINITY, f64::NEG_INFINITY, f64::NEG_INFINITY);
    let (mut speed, mut ttft, mut ttft_sum, mut timed) = (0.0, 0.0, 0.0, 0.0);
    let (mut decoded, mut tokens, mut duration) = (0.0, 0.0, 0.0);
    let (mut measured, mut e2e_tokens, mut e2e_duration) = (0.0, 0.0, 0.0);
    let (mut fresh, mut read, mut create) = (0.0, 0.0, 0.0);
    for (i, row) in rows.chunks_exact(14).enumerate() {
        let time = number(row, 0);
        if time.is_nan() {
            continue;
        } // internal compaction
        let output = number(row, 2);
        let stream = number(row, 4);
        let wait = number(row, 6);
        seen += 1.0;
        if time >= ts {
            ts = time;
            latest = i as f64;
        }
        if wait > 0.0 {
            timed += 1.0;
            ttft_sum += wait;
            if time >= ttft_ts {
                ttft_ts = time;
                ttft = wait;
            }
        }
        if stream > 0.0 {
            decoded += 1.0;
            tokens += output;
            duration += stream;
            if time >= speed_ts {
                speed_ts = time;
                speed = output / stream;
            }
            if wait > 0.0 {
                measured += 1.0;
                e2e_tokens += output;
                e2e_duration += wait + stream;
            }
        }
        fresh += number(row, 8);
        read += number(row, 10);
        create += number(row, 12);
    }
    let result = [
        latest,
        seen,
        speed,
        decoded,
        tokens,
        duration,
        measured,
        e2e_tokens,
        e2e_duration,
        ttft,
        ttft_sum,
        timed,
        fresh + read + create,
        read,
    ];
    for (value, pair) in result.into_iter().zip(out.chunks_exact_mut(2)) {
        let bits = value.to_bits();
        pair[0] = bits as u32;
        pair[1] = (bits >> 32) as u32;
    }
}

// Stable bottom-up merge. Only a complete time/step/source tie needs the
// host's localeCompare. Keep JS's original order for its equal strings.
fn timeline(rows: &[u32], out: &mut [u32], temp: &mut [u32]) {
    let before = |i: u32, j: u32| {
        let (a, b) = (4 * i as usize, 4 * j as usize);
        let (x, y) = (number(rows, a), number(rows, b));
        if x != y {
            x < y
        } else {
            (rows[a + 2], rows[a + 3]) <= (rows[b + 2], rows[b + 3])
        }
    };
    for (i, slot) in out.iter_mut().enumerate() {
        *slot = i as u32;
    }
    let mut width = 1;
    let n = out.len();
    while width < n {
        let mut lo = 0;
        while lo + width < n {
            let mid = lo + width;
            let end = (mid + width).min(n);
            if !before(out[mid - 1], out[mid]) {
                temp[lo..mid].copy_from_slice(&out[lo..mid]);
                let (mut a, mut b, mut dest) = (lo, mid, lo);
                while a < mid {
                    if b == end || before(temp[a], out[b]) {
                        out[dest] = temp[a];
                        a += 1;
                    } else {
                        out[dest] = out[b];
                        b += 1;
                    }
                    dest += 1;
                }
            }
            lo = end;
        }
        width *= 2;
    }
}

// The first value greater than x is also the first prefix maximum greater
// than x. This works for out-of-order calls and retains the source index.
fn first_greater(input: &mut [u32], out: &mut [u32], n: usize) {
    for i in 1..n {
        let pos = i * 2;
        if number(input, pos - 2) > number(input, pos) {
            input.copy_within(pos - 2..pos, pos);
        }
    }
    for (i, dest) in out.iter_mut().enumerate() {
        let x = number(input, 2 * (n + i));
        let (mut lo, mut hi) = (0, n);
        while lo < hi {
            let mid = (lo + hi) / 2;
            if number(input, 2 * mid) <= x {
                lo = mid + 1;
            } else {
                hi = mid;
            }
        }
        *dest = if lo == n { u32::MAX } else { lo as u32 };
    }
}

// A row is [execution id, exact identity or timestamp id, step count, ...steps].
// All ids except an absent execution are positive and local to this batch.
const MANY: u32 = u32::MAX;
const QUERY: u32 = 1 << 31;

fn unique(a: u32, b: u32) -> u32 {
    if a == 0 || a == b {
        b
    } else if b == 0 {
        a
    } else {
        MANY
    }
}

struct Index<'a> {
    slots: &'a mut [u32],
    mask: usize,
}

impl<'a> Index<'a> {
    fn new(storage: &'a mut [u32]) -> Option<Self> {
        let size = storage.len() / 3;
        if !size.is_power_of_two() {
            return None;
        }
        let slots = storage;
        slots.fill(0);
        Some(Self {
            slots,
            mask: size - 1,
        })
    }

    // Compare both words. A bounded probe limit makes adversarial input a
    // fallback, never a false match or an infinite loop. Zero means empty.
    fn slot(&mut self, exec: u32, key: u32) -> Option<&mut u32> {
        let mut h = exec.wrapping_mul(0x9e3779b9) ^ key.wrapping_mul(0x85ebca6b);
        h = (h ^ (h >> 16)).wrapping_mul(0x7feb352d);
        let mut i = (h ^ (h >> 15)) as usize;
        for _ in 0..64 {
            let p = (i & self.mask) * 3;
            if self.slots[p + 2] == 0 {
                self.slots[p] = exec;
                self.slots[p + 1] = key;
            }
            if self.slots[p] == exec && self.slots[p + 1] == key {
                return Some(&mut self.slots[p + 2]);
            }
            i = i.wrapping_add(1);
        }
        None
    }

    fn add(&mut self, exec: u32, key: u32, id: u32) -> Option<()> {
        let dest = self.slot(exec, key)?;
        *dest = unique(*dest, id);
        Some(())
    }

    fn lookup(&mut self, exec: u32, steps: &[u32]) -> Option<u32> {
        let mut matched = 0;
        for &step in steps {
            matched = unique(matched, *self.slot(exec, step)?);
            if matched == MANY {
                break;
            }
        }
        Some(matched)
    }

    // Preserve the original first-overlap behavior. A bridge between two
    // established calls enriches the first one and never collapses the second.
    fn settle(&mut self, exec: u32, steps: &[u32]) -> Option<u32> {
        let mut earliest = MANY;
        for &step in steps {
            let slot = *self.slot(exec, step)?;
            if slot != 0 {
                earliest = earliest.min(slot);
            }
        }
        if earliest == MANY {
            let count = self.slot(exec, 0)?;
            *count += 1;
            earliest = *count;
        }
        for &step in steps {
            *self.slot(exec, step)? = earliest;
        }
        Some(earliest)
    }

    fn enrich(&mut self, exec: u32, exact: u32, steps: &[u32]) -> Option<u32> {
        let single = exec != 0 && *self.slot(exec | QUERY, 0)? == 1;
        let matched = *self.slot(MANY, exact)?;
        if matched != 0 {
            return Some(if !steps.is_empty() || single {
                matched
            } else {
                0
            });
        }
        if exec == 0 {
            return Some(0);
        }
        let overlap = self.lookup(exec, steps)?;
        if overlap != 0 {
            return Some(overlap);
        }
        if single && (steps.is_empty() || *self.slot(0, exec)? != 0) {
            return Some(*self.slot(exec, 0)?);
        }
        Some(0)
    }

    // Cache inheritance allows exact provisional keys and unique executions
    // with shifted steps. The host still decides the positional fallback.
    fn inherit(&mut self, exec: u32, exact: u32, steps: &[u32]) -> Option<u32> {
        let found = *self.slot(MANY, exact)?;
        if found != 0 && found != MANY {
            return Some(found);
        }
        if exec == 0 {
            return Some(0);
        }
        let candidate = *self.slot(exec, 0)?;
        if candidate != MANY && *self.slot(exec | QUERY, 0)? == 1 {
            return Some(candidate);
        }
        self.lookup(exec, steps)
    }

    fn time(&mut self, exec: u32, steps: &[u32]) -> Option<u32> {
        if exec == 0 {
            return self.lookup(MANY, steps);
        }
        let all = *self.slot(exec, 0)?;
        if all == 0 {
            self.lookup(0, steps)
        } else if steps.is_empty() {
            Some(all)
        } else {
            self.lookup(exec, steps)
        }
    }
}

fn row<'a>(data: &mut &'a [u32]) -> Option<(u32, u32, &'a [u32])> {
    let head = data.get(..3)?;
    let n = head[2] as usize;
    let (steps, rest) = data[3..].split_at_checked(n)?;
    *data = rest;
    if head[0] >= QUERY || steps.contains(&0) {
        return None;
    }
    Some((head[0], head[1], steps))
}

fn join(op: u32, mut input: &[u32], out: &mut [u32], other: usize, tmp: &mut [u32]) -> Option<()> {
    let n = out.len();
    let mut index = Index::new(tmp)?;
    for i in 0..other {
        let (exec, id, steps) = row(&mut input)?;
        if id == 0 || id == MANY {
            return None;
        }
        match op {
            TIMESTAMPS if steps.len() == 1 => {
                let step = steps[0];
                index.add(MANY, step, id)?;
                index.add(exec, step, id)?;
                if exec != 0 {
                    index.add(exec, 0, id)?;
                }
            }
            ENRICH | INHERIT => {
                let source = i as u32 + 1;
                index.add(MANY, id, source)?;
                if exec != 0 {
                    index.add(exec, 0, source)?;
                    if steps.is_empty() {
                        index.add(0, exec, source)?;
                    }
                    for &step in steps {
                        index.add(exec, step, source)?;
                    }
                }
            }
            _ => return None,
        }
    }
    if op == ENRICH || op == INHERIT {
        let mut scan = input;
        for _ in 0..n {
            let (exec, _, _) = row(&mut scan)?;
            if exec != 0 {
                *index.slot(exec | QUERY, 0)? += 1;
            }
        }
    }
    for dest in out {
        let (exec, id, steps) = row(&mut input)?;
        let result = match op {
            SETTLE if exec != 0 && !steps.is_empty() => index.settle(exec, steps)?,
            INHERIT if id != 0 => index.inherit(exec, id, steps)?,
            ENRICH if id != 0 => index.enrich(exec, id, steps)?,
            TIMESTAMPS => index.time(exec, steps)?,
            _ => return None,
        };
        *dest = if result == MANY { 0 } else { result };
    }
    input.is_empty().then_some(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn invoke(op: u32, input: &[u32], n: usize, other: usize) -> Option<Vec<u32>> {
        let len = input.len();
        let mut data = vec![0xcccccccc; required(op, len, n, other)?];
        data[..len].copy_from_slice(input);
        evaluate(op, len, n, other, &mut data).then(|| data[len..len + n].to_vec())
    }

    #[test]
    fn live_ignores_internal_rows_and_separates_speed_and_timing_evidence() {
        let values = [
            [f64::NEG_INFINITY, 3., 1., 0., 2., 1., 2.],
            [8., 20., 2., 0.5, 3., 0., 0.],
            [8., 1., 0., 1., 0., 4., 5.],
            [f64::NAN, 100., 100., 100., 100., 100., 100.],
        ];
        let words = values
            .into_iter()
            .flatten()
            .flat_map(|v| {
                let bits = v.to_bits();
                [bits as u32, (bits >> 32) as u32]
            })
            .collect::<Vec<_>>();
        assert!(invoke(LIVE, &words, 27, 4).is_none());
        let out = invoke(LIVE, &words, 28, 4).unwrap();
        let actual: Vec<_> = (0..14).map(|i| number(&out, 2 * i)).collect();
        assert_eq!(
            actual,
            [2., 3., 10., 2., 23., 3., 1., 20., 2.5, 1., 1.5, 2., 17., 5.]
        );
    }

    #[test]
    fn rejects_malformed_or_oversized_frames() {
        assert_eq!(PAGE * 64, WORDS * 4);
        assert_eq!(required(0, 0, 0, 0), None);
        assert_eq!(required(TIMELINE, WORDS, 1, 0), None);
        assert_eq!(required(SETTLE, 4 * 100000, 100000, 0), None);
        assert_eq!(invoke(SETTLE, &[1, 0, 4, 2], 1, 0), None);
        assert_eq!(invoke(SETTLE, &[0, 0, 1, 7], 1, 0), None);
        assert_eq!(invoke(SETTLE, &[1, 0, 1, 0], 1, 0), None);
        assert_eq!(invoke(ENRICH, &[QUERY, 1, 0], 1, 0), None);
    }

    #[test]
    fn only_the_first_overlapping_row_is_enriched() {
        let input = [
            1, 0, 1, 2, 1, 0, 2, 3, 4, 1, 0, 2, 3, 2, 1, 0, 1, 4, 2, 0, 1, 3, 1, 0, 1, 3,
        ];
        assert_eq!(invoke(SETTLE, &input, 6, 0).unwrap(), [1, 2, 1, 2, 1, 1]);
    }

    #[test]
    fn one_match_can_cover_multiple_steps_but_not_multiple_sources() {
        let input = [
            1, 1, 2, 2, 3, 1, 2, 1, 3, 2, 3, 0, 1, 1, 2, 2, 3, 1, 4, 2, 3, 2, 2, 5, 1, 9, 1, 5, 1,
            2,
        ];
        assert_eq!(invoke(ENRICH, &input, 4, 3).unwrap(), [1, 0, 3, 1]);
    }

    #[test]
    fn inheritance_has_different_stepless_and_shifted_rules() {
        let data = [
            1, 1, 1, 5, 0, 2, 0, 2, 3, 0, 1, 4, 1, 8, 0, 2, 0, 2, 3, 0, 2, 3, 0,
        ];
        assert_eq!(invoke(INHERIT, &data, 4, 3).unwrap(), [1, 2, 3, 3]);
        assert_eq!(invoke(ENRICH, &data, 4, 3).unwrap(), [0, 0, 0, 0]);
    }

    #[test]
    fn missing_ambiguous_and_unique_timestamps() {
        let input = [
            1, 1, 1, 8, 1, 2, 1, 9, 0, 3, 1, 4, 2, 2, 1, 8, 1, 0, 0, 1, 0, 1, 9, 3, 0, 1, 4, 0, 0,
            1, 8, 1, 0, 1, 4,
        ];
        assert_eq!(invoke(TIMESTAMPS, &input, 5, 4).unwrap(), [0, 2, 3, 0, 0]);
    }

    #[test]
    fn sorting_and_prefix_search_agree_with_scalar_oracles() {
        fn words(x: f64) -> [u32; 2] {
            let bits = x.to_bits();
            [bits as u32, (bits >> 32) as u32]
        }
        for n in 0..=150 {
            let keys: Vec<_> = (0..n)
                .map(|i| ((i * 123 % 17) as i32 - 8, i % 5, i % 3))
                .collect();
            let rows: Vec<_> = keys
                .iter()
                .flat_map(|&(v, a, b)| {
                    let [lo, hi] = words(v as f64);
                    [lo, hi, a, b]
                })
                .collect();
            let mut order: Vec<_> = (0..n).collect();
            order.sort_by_key(|&idx| keys[idx as usize]);
            assert_eq!(invoke(TIMELINE, &rows, n as usize, 0).unwrap(), order);
            let input: Vec<_> = keys
                .iter()
                .map(|r| r.0)
                .chain(-9..10)
                .flat_map(|v| words(v as f64))
                .collect();
            let expected: Vec<_> = (-9..10)
                .map(|q| {
                    keys.iter()
                        .position(|r| r.0 > q)
                        .map_or(u32::MAX, |i| i as u32)
                })
                .collect();
            assert_eq!(
                invoke(FIRST_GREATER, &input, 19, n as usize).unwrap(),
                expected
            );
        }
    }
}
