"""Statistics shared by the benchmark report and gate. Standard library only.

A ratio is median(other) / median(Tavi), so values above 1 favor Tavi. Every
ratio carries a bootstrap interval. Samples taken inside one process share
its cache and scheduler state, so they are resampled as whole blocks.
"""
import random, statistics, sys

def summary(ns):
    """Median, fastest sample, p95 and spread (median absolute deviation / median)."""
    a = sorted(ns)
    mid = statistics.median(a)
    mad = statistics.median(abs(x - mid) for x in a)
    return dict(n=len(a), median=mid, min=a[0], p95=a[min(len(a) - 1, round(.95 * (len(a) - 1)))],
                spread=mad / mid if mid else 0)

def blocks(ns, size):
    return [ns[i:i + size] for i in range(0, len(ns), size)]

def resample(groups, rng):
    return [x for g in rng.choices(groups, k=len(groups)) for x in rng.choices(g, k=len(g))]

def ratio(other, tavi, block=1, draws=2000, seed=7907):
    """Point ratio with a 95% bootstrap interval: (ratio, low, high)."""
    rng = random.Random(seed)
    a, b = blocks(other, block), blocks(tavi, block)
    r = sorted(statistics.median(resample(a, rng)) / statistics.median(resample(b, rng)) for _ in range(draws))
    return statistics.median(other) / statistics.median(tavi), r[int(.025 * draws)], r[int(.975 * draws) - 1]

def verdict(low, high, target=1.0, strict=True):
    """PASS when the whole interval clears the target, MISS when none of it does."""
    if low > target or (low == target and not strict): return 'PASS'
    if high < target or (high == target and strict): return 'MISS'
    return 'INCONCLUSIVE'

def describe(low, high):
    return 'Tavi faster' if low > 1 else 'Tavi slower' if high < 1 else 'tie'

if __name__ == '__main__':
    rng = random.Random(1)
    fast = [rng.gauss(100, 3) for _ in range(60)]
    slow = [rng.gauss(200, 6) for _ in range(60)]
    same = [rng.gauss(100, 3) for _ in range(60)]
    point, low, high = ratio(slow, fast)
    assert 1.9 < low <= point <= high < 2.1, (point, low, high)
    assert verdict(low, high, 1.59) == 'PASS' and verdict(low, high, 3) == 'MISS'
    assert describe(*ratio(same, fast)[1:]) == 'tie'
    assert describe(*ratio(fast, slow)[1:]) == 'Tavi slower'
    assert verdict(*ratio(same, fast)[1:]) == 'INCONCLUSIVE'
    # One slow process must widen the interval instead of being averaged away.
    noisy = [100.0] * 18 + [300.0] * 9
    assert ratio(noisy, [100.0] * 27, block=9)[1:] == (1, 3)
    s = summary([1, 2, 3, 4, 100])
    assert s['median'] == 3 and s['min'] == 1 and s['p95'] == 100 and round(s['spread'], 3) == .333
    assert ratio(slow, fast) == ratio(slow, fast)
    print('PASS • ratio intervals, block resampling, verdicts, summaries')
    sys.exit(0)
