import assert from "node:assert/strict";
import { test } from "node:test";
import {
  aggregateDailyUsage,
  bucketMinRemainingPercent,
  compareQuotaNumbers,
  extraQuotaBuckets,
  formatCount,
  minRemainingQuotaPercent,
  nextQuotaReset,
  normalizeDailyUsage,
  quotaLevel,
  quotaUsageUpdatedAt,
  recentDailySeries,
  recommendSwitchAccount,
  remainingQuotaPercent,
  summaryQuotaBucket,
  recentTokenUsage,
  summarizeAccountPool,
  summarizeQuotas,
  summarizeUsageFreshness,
  yesterdayTokenUsage,
} from "../src/quotaView.ts";

const day = (offset) => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
};

const quota = (overrides = {}) => ({
  profileId: "profile-1",
  accountId: "account-1",
  label: "Test account",
  primary: { usedPercent: 20, windowMinutes: 300, resetsAt: null },
  secondary: null,
  buckets: [],
  resetCredits: { availableCount: 2, expiresAt: [] },
  planType: "pro",
  officialUsage: {
    lifetimeTokens: 100,
    peakDailyTokens: 100,
    longestRunningTurnSec: null,
    currentStreakDays: null,
    longestStreakDays: null,
    dailyUsageBuckets: [
      { startDate: day(0), tokens: 10 },
      { startDate: day(-6), tokens: 20 },
      { startDate: day(-7), tokens: 30 },
      { startDate: day(-29), tokens: 40 },
      { startDate: day(-30), tokens: 50 },
    ],
  },
  source: "appServer",
  success: true,
  error: null,
  queriedAt: 100,
  ...overrides,
});

test("account summary prefers the core quota and preserves model-specific identity", () => {
  const model = {
    id: "spark",
    name: "Spark",
    primary: { usedPercent: 95, windowMinutes: 60, resetsAt: null },
    secondary: null,
  };
  const core = {
    id: "codex",
    name: null,
    primary: quota().primary,
    secondary: null,
  };
  assert.equal(summaryQuotaBucket(quota({ buckets: [model, core] })), core);
  assert.equal(summaryQuotaBucket(quota({ buckets: [model] })), model);
  assert.deepEqual(summaryQuotaBucket(quota())?.primary, quota().primary);
});

test("account summary distinguishes missing or failed quotas from confirmed zero", () => {
  assert.equal(summaryQuotaBucket(null), null);
  assert.equal(summaryQuotaBucket(quota({ success: false })), null);
  assert.equal(summaryQuotaBucket(quota({ primary: null })), null);
  assert.equal(remainingQuotaPercent(null), null);
  assert.equal(remainingQuotaPercent({ usedPercent: NaN }), null);
  assert.equal(remainingQuotaPercent({ usedPercent: Infinity }), null);
  assert.equal(remainingQuotaPercent({ usedPercent: 100 }), 0);
  assert.equal(remainingQuotaPercent({ usedPercent: 130 }), 0);
  assert.equal(remainingQuotaPercent({ usedPercent: -2 }), 100);
  assert.equal(remainingQuotaPercent({ usedPercent: 36.25 }), 63.8);
});

test("recent usage includes UTC boundaries and excludes future/invalid buckets", () => {
  const buckets = [
    ...quota().officialUsage.dailyUsageBuckets,
    { startDate: day(1), tokens: 100 },
    { startDate: "2026-02-30", tokens: 100 },
    { startDate: day(-1), tokens: NaN },
    { startDate: day(-2), tokens: -100 },
  ];
  assert.equal(recentTokenUsage(buckets, 7).tokens, 30);
  assert.equal(recentTokenUsage(buckets, 30).tokens, 100);
  assert.equal(recentTokenUsage([], 7), null);
});

test("summary sums known accounts without treating missing usage as zero", () => {
  const result = summarizeQuotas([
    quota(),
    quota({
      accountId: "account-2",
      profileId: "profile-2",
      officialUsage: null,
      resetCredits: null,
    }),
    quota({ accountId: "failed", success: false }),
  ]);
  assert.equal(result.successful, 2);
  assert.deepEqual(result.sevenDays, { tokens: 30, count: 1 });
  assert.deepEqual(result.thirtyDays, { tokens: 100, count: 1 });
  assert.equal(result.credits, 2);
  assert.equal(result.creditAccounts, 1);
});

test("summary deduplicates subscription accounts and takes the latest successful result", () => {
  const original = quota();
  const newer = quota({
    profileId: "duplicate",
    queriedAt: 200,
    resetCredits: { availableCount: 3, expiresAt: [] },
  });
  const failed = quota({ profileId: "failed", queriedAt: 300, success: false });
  const result = summarizeQuotas([newer, original, failed]);
  assert.equal(result.successful, 1);
  assert.equal(result.credits, 3);
  assert.equal(result.sevenDays.tokens, 30);
});

test("Token freshness reports partial failures independently of quota success", () => {
  const cached = quota({
    queriedAt: 500,
    usageUpdatedAt: 100,
    usageWarning: "appServerUnavailable",
    source: "compatibility",
  });
  const missing = quota({
    accountId: "missing",
    officialUsage: null,
    usageUpdatedAt: null,
    usageWarning: "usageUnavailable",
  });
  assert.deepEqual(summarizeUsageFreshness([cached, missing]), {
    warningAccounts: 2,
    cachedAccounts: 1,
    oldestCachedAt: 100,
    hasUnknownCacheTime: false,
  });
  assert.equal(summarizeQuotas([cached, missing]).sevenDays.tokens, 30);
  assert.equal(quotaUsageUpdatedAt(cached), 100);
  assert.equal(quotaUsageUpdatedAt(missing), null);
});

test("Token freshness follows account deduplication and clears after recovery", () => {
  const old = quota({
    usageUpdatedAt: 50,
    usageWarning: "appServerTimeout",
  });
  const recovered = quota({ profileId: "new", queriedAt: 200 });
  assert.deepEqual(summarizeUsageFreshness([old, recovered]), {
    warningAccounts: 0,
    cachedAccounts: 0,
    oldestCachedAt: null,
    hasUnknownCacheTime: false,
  });
  const duplicate = { ...old, profileId: "duplicate", queriedAt: 300 };
  assert.equal(summarizeUsageFreshness([old, duplicate]).warningAccounts, 1);
});

test("Token cache timestamps never inherit a newer fallback query time", () => {
  const legacy = quota({ queriedAt: 100 });
  const unknown = quota({
    queriedAt: 500,
    usageUpdatedAt: null,
    usageWarning: "appServerFailed",
  });
  const known = quota({
    accountId: "known",
    queriedAt: 600,
    usageUpdatedAt: 200,
    usageWarning: "appServerTimeout",
  });
  assert.equal(quotaUsageUpdatedAt(legacy), 100);
  assert.equal(quotaUsageUpdatedAt(unknown), null);
  assert.equal(
    quotaUsageUpdatedAt({ ...unknown, usageUpdatedAt: undefined }),
    null,
  );
  assert.deepEqual(summarizeUsageFreshness([unknown, known]), {
    warningAccounts: 2,
    cachedAccounts: 2,
    oldestCachedAt: 200,
    hasUnknownCacheTime: true,
  });
});

test("unknown totals differ from confirmed zero usage and credits", () => {
  const missing = summarizeQuotas([
    quota({ officialUsage: null, resetCredits: null }),
  ]);
  assert.deepEqual(missing.sevenDays, { tokens: null, count: 0 });
  assert.equal(missing.credits, null);
  const zero = quota();
  zero.officialUsage.dailyUsageBuckets = [{ startDate: day(0), tokens: 0 }];
  zero.resetCredits.availableCount = 0;
  assert.deepEqual(summarizeQuotas([zero]).sevenDays, { tokens: 0, count: 1 });
  assert.equal(summarizeQuotas([zero]).credits, 0);
  assert.equal(summarizeQuotas([]).successful, 0);
});

test("sorts missing values last in either direction, preserving ties", () => {
  const values = [null, 40, 0, 80, null];
  assert.deepEqual(
    [...values].sort((a, b) => compareQuotaNumbers(a, b)),
    [0, 40, 80, null, null],
  );
  assert.deepEqual(
    [...values].sort((a, b) => compareQuotaNumbers(a, b, true)),
    [80, 40, 0, null, null],
  );
  assert.equal(compareQuotaNumbers(null, null), 0);
  assert.equal(compareQuotaNumbers(4, 4), 0);
});

test("recovery and health consider model-specific windows", () => {
  const now = Math.floor(Date.now() / 1000);
  const value = quota({
    buckets: [
      {
        id: "model",
        name: "Model quota",
        primary: { usedPercent: 95, windowMinutes: 300, resetsAt: now - 60 },
        secondary: {
          usedPercent: 10,
          windowMinutes: 10080,
          resetsAt: now + 600,
        },
      },
    ],
  });
  assert.equal(nextQuotaReset(value), now + 600);
  assert.equal(quotaLevel(value), "tight");
  assert.equal(nextQuotaReset({ ...value, success: false }), null);
  assert.equal(nextQuotaReset(null), null);
  assert.equal(nextQuotaReset(quota()), null);
});

test("compact totals preserve Chinese units and distinguish unknown values", () => {
  assert.equal(formatCount(29_100_000, "zh-CN"), "0.29亿");
  assert.equal(formatCount(1_900_000_000, "zh-CN"), "19亿");
  assert.equal(formatCount(12_000, "zh-CN"), "1.2万");
  assert.equal(formatCount(null, "zh-CN"), "—");
  assert.equal(formatCount(0, "zh-CN"), "0");
});

test("daily activity sums accounts by date and preserves recorded zero days", () => {
  const first = quota();
  first.officialUsage.dailyUsageBuckets = [
    { startDate: day(-1), tokens: 20 },
    { startDate: day(0), tokens: 0 },
  ];
  const second = quota({ accountId: "account-2" });
  second.officialUsage.dailyUsageBuckets = [
    { startDate: day(-2), tokens: 10 },
    { startDate: day(-1), tokens: 30 },
  ];
  assert.deepEqual(aggregateDailyUsage([first, second]), {
    accountCount: 2,
    buckets: [
      { startDate: day(-2), tokens: 10 },
      { startDate: day(-1), tokens: 50 },
      { startDate: day(0), tokens: 0 },
    ],
  });
  assert.equal(first.officialUsage.dailyUsageBuckets[0].tokens, 20);
});

test("daily activity deduplicates profiles and days and skips failed or invalid data", () => {
  const newest = quota({ queriedAt: 200, profileId: "newest" });
  newest.officialUsage.dailyUsageBuckets = [
    { startDate: day(0), tokens: 10 },
    { startDate: day(0), tokens: 20 },
    { startDate: day(-1), tokens: -5 },
    { startDate: "invalid", tokens: 100 },
    { startDate: day(-2), tokens: Infinity },
  ];
  const result = aggregateDailyUsage([
    newest,
    quota(),
    quota({ accountId: "failed", success: false }),
    quota({ accountId: "missing", officialUsage: null }),
  ]);
  assert.deepEqual(result, {
    accountCount: 1,
    buckets: [
      { startDate: day(-1), tokens: 0 },
      { startDate: day(0), tokens: 20 },
    ],
  });
  assert.deepEqual(aggregateDailyUsage([]), { accountCount: 0, buckets: [] });
  assert.deepEqual(aggregateDailyUsage([quota({ officialUsage: null })]), {
    accountCount: 0,
    buckets: [],
  });
});

test("recent totals and activity use the same daily normalization", () => {
  const account = quota();
  const buckets = [
    { startDate: day(0), tokens: 10 },
    { startDate: day(0), tokens: 20 },
    { startDate: day(0), tokens: NaN },
    { startDate: day(-1), tokens: -5 },
    { startDate: "2026-02-30", tokens: 999 },
  ];
  account.officialUsage.dailyUsageBuckets = buckets;
  assert.deepEqual(
    [...normalizeDailyUsage(buckets)],
    [
      [day(0), 20],
      [day(-1), 0],
    ],
  );
  const activity = aggregateDailyUsage([account]);
  const total = activity.buckets.reduce(
    (sum, bucket) => sum + bucket.tokens,
    0,
  );
  assert.equal(total, 20);
  assert.equal(recentTokenUsage(buckets, 7).tokens, total);
  assert.equal(recentTokenUsage(buckets, 30).tokens, total);
  assert.equal(summarizeQuotas([account]).sevenDays.tokens, total);
});

test("extra quota buckets exclude the main codex bucket and compute min remaining", () => {
  const core = {
    id: "codex",
    name: null,
    primary: { usedPercent: 35, windowMinutes: 300, resetsAt: null },
    secondary: { usedPercent: 60, windowMinutes: 10080, resetsAt: null },
  };
  const spark = {
    id: "codex_spark",
    name: "GPT-5.3-Codex-Spark",
    primary: { usedPercent: 12, windowMinutes: 300, resetsAt: null },
    secondary: { usedPercent: 25, windowMinutes: 10080, resetsAt: null },
  };
  const empty = { id: "empty", name: "Empty", primary: null, secondary: null };
  const sample = quota({ buckets: [core, spark, empty] });
  const extras = extraQuotaBuckets(sample);
  assert.equal(extras.length, 1);
  assert.equal(extras[0].id, "codex_spark");
  assert.equal(bucketMinRemainingPercent(spark), 75);
  assert.equal(minRemainingQuotaPercent(sample), 40);
  assert.deepEqual(extraQuotaBuckets(quota({ success: false })), []);
});

test("recent daily series returns ordered window, falls back to UTC yesterday when today is missing or zero", () => {
  const withToday = recentDailySeries(
    [
      { startDate: day(-6), tokens: 15 },
      { startDate: day(0), tokens: 42 },
    ],
    7,
  );
  assert.equal(withToday?.length, 7);
  assert.equal(withToday?.[0].date, day(-6));
  assert.equal(withToday?.[0].tokens, 15);
  assert.equal(withToday?.[3].tokens, 0);
  assert.equal(withToday?.[6].date, day(0));
  assert.equal(withToday?.[6].tokens, 42);

  const withoutToday = recentDailySeries(
    [
      { startDate: day(-7), tokens: 12 },
      { startDate: day(-1), tokens: 88 },
    ],
    7,
  );
  assert.equal(withoutToday?.length, 7);
  assert.equal(withoutToday?.[0].date, day(-7));
  assert.equal(withoutToday?.[0].tokens, 12);
  assert.equal(withoutToday?.[6].date, day(-1));
  assert.equal(withoutToday?.[6].tokens, 88);

  const withZeroToday = recentDailySeries(
    [
      { startDate: day(-1), tokens: 64 },
      { startDate: day(0), tokens: 0 },
    ],
    7,
  );
  assert.equal(withZeroToday?.[6].date, day(-1));
  assert.equal(withZeroToday?.[6].tokens, 64);

  assert.equal(recentDailySeries([], 7), null);
});

test("yesterday token usage reads full UTC yesterday and distinguishes empty data", () => {
  assert.equal(
    yesterdayTokenUsage([
      { startDate: day(-1), tokens: 1234 },
      { startDate: day(0), tokens: 56 },
    ])?.tokens,
    1234,
  );
  assert.equal(
    yesterdayTokenUsage([{ startDate: day(-3), tokens: 500 }])?.tokens,
    0,
  );
  assert.equal(yesterdayTokenUsage([]), null);
});

test("account pool summary and switch recommendation reflect health and tighter thresholds", () => {
  const now = Math.floor(Date.now() / 1000);
  const accounts = [
    {
      id: "profile-1",
      label: "Primary",
      accountId: "account-1",
      email: "a@example.com",
      createdAt: 1,
      updatedAt: 1,
      active: true,
    },
    {
      id: "profile-2",
      label: "Backup",
      accountId: "account-2",
      email: "b@example.com",
      createdAt: 1,
      updatedAt: 1,
      active: false,
    },
  ];
  const healthyQuotas = [
    quota({
      profileId: "profile-1",
      accountId: "account-1",
      primary: { usedPercent: 20, windowMinutes: 300, resetsAt: null },
      resetCredits: { availableCount: 1, expiresAt: [now + 3600] },
      officialUsage: {
        ...quota().officialUsage,
        dailyUsageBuckets: [
          { startDate: day(-1), tokens: 15 },
          { startDate: day(0), tokens: 10 },
        ],
      },
    }),
    quota({
      profileId: "profile-2",
      accountId: "account-2",
      primary: { usedPercent: 10, windowMinutes: 300, resetsAt: null },
      resetCredits: { availableCount: 2, expiresAt: [now + 1800] },
      officialUsage: {
        ...quota().officialUsage,
        dailyUsageBuckets: [{ startDate: day(-1), tokens: 25 }],
      },
    }),
  ];
  const pool = summarizeAccountPool(accounts, healthyQuotas);
  assert.equal(pool.totalAccounts, 2);
  assert.equal(pool.healthyCount, 2);
  assert.equal(pool.yesterday.tokens, 40);
  assert.equal(pool.credits, 3);
  assert.equal(pool.earliestCreditExpiry, now + 1800);
  assert.equal(recommendSwitchAccount(accounts, healthyQuotas), null);

  const tightQuotas = [
    quota({
      profileId: "profile-1",
      accountId: "account-1",
      primary: { usedPercent: 85, windowMinutes: 300, resetsAt: null },
    }),
    quota({
      profileId: "profile-2",
      accountId: "account-2",
      primary: { usedPercent: 12, windowMinutes: 300, resetsAt: null },
      planType: "plus",
    }),
  ];
  const recommendation = recommendSwitchAccount(accounts, tightQuotas);
  assert.equal(recommendation?.account.id, "profile-2");
  assert.equal(recommendation?.remaining, 88);
  assert.equal(recommendation?.planType, "plus");
});
