import { DurableObject } from 'cloudflare:workers';
import type { QuotaSnapshot, UrlKitErrorCode, WorkerEnv } from './types';

export interface SqlCursorLike {
  toArray(): Record<string, unknown>[];
}

export interface SqlExecutor {
  exec(query: string, ...bindings: unknown[]): SqlCursorLike;
}

export interface QuotaDefaults {
  dailyLimit: number;
  userLimit: number;
  maxConcurrent: number;
  freeTrialLimit?: number;
  freeIp30dLimit?: number;
  proDailyLimit?: number;
  ipRpmLimit?: number;
  domainRpmLimit?: number;
  leaseTtlMs?: number;
  idempotencyTtlMs?: number;
}

export interface ReserveInput {
  idempotencyKey: string;
  identityHash: string;
  clientIpHash: string;
  authKind?: 'free' | 'invite' | 'pro';
  domain: string;
  nowMs?: number;
  defaults: QuotaDefaults;
}

export type ReserveResult =
  | {
      ok: true;
      replayed: false;
      quota: QuotaSnapshot;
    }
  | {
      ok: true;
      replayed: true;
      statusCode: number;
      responseJson: string;
    }
  | {
      ok: false;
      code: Extract<
        UrlKitErrorCode,
        | 'service_disabled'
        | 'daily_quota_exceeded'
        | 'quota_exceeded'
        | 'rate_limited'
        | 'concurrency_limited'
        | 'idempotency_conflict'
        | 'in_progress'
      >;
      httpStatus: 409 | 429 | 503;
      error: string;
      quota?: QuotaSnapshot;
    };

export interface CompleteInput {
  idempotencyKey: string;
  identityHash: string;
  status: 'completed' | 'failed';
  statusCode: number;
  responseJson: string;
  nowMs?: number;
}

export interface LedgerConfigPatch {
  enabled?: boolean;
  dailyLimit?: number;
  userLimit?: number;
  freeTrialLimit?: number;
  freeIp30dLimit?: number;
  proDailyLimit?: number;
  maxConcurrent?: number;
  trialExpiresAtMs?: number | null;
}

const DEFAULT_IP_RPM = 10;
const DEFAULT_DOMAIN_RPM = 15;
const DEFAULT_FREE_TRIAL_LIMIT = 3;
const DEFAULT_FREE_IP_30D_LIMIT = 5;
const DEFAULT_PRO_DAILY_LIMIT = 20;
const FREE_IP_WINDOW_MS = 30 * 86_400_000;
const DEFAULT_LEASE_TTL_MS = 35_000;
const DEFAULT_IDEMPOTENCY_TTL_MS = 5 * 60_000;

function utcDayKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function minuteBucket(nowMs: number): number {
  return Math.floor(nowMs / 60_000);
}

export class QuotaLedger {
  constructor(
    private readonly sql: SqlExecutor,
    private readonly runInTransaction: <T>(fn: () => T) => T = fn => fn()
  ) {
    this.initSchema();
  }

  private initSchema() {
    const statements = [
      `CREATE TABLE IF NOT EXISTS kv_config (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS daily_usage (
        day TEXT PRIMARY KEY,
        count INTEGER NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS user_usage (
        identity_hash TEXT PRIMARY KEY,
        count INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS user_daily_usage (
        identity_hash TEXT NOT NULL,
        day TEXT NOT NULL,
        count INTEGER NOT NULL,
        PRIMARY KEY (identity_hash, day)
      )`,
      `CREATE TABLE IF NOT EXISTS free_ip_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ip_hash TEXT NOT NULL,
        created_at INTEGER NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_free_ip_events_ip_time ON free_ip_events(ip_hash, created_at)`,
      `CREATE TABLE IF NOT EXISTS rate_windows (
        bucket_key TEXT PRIMARY KEY,
        window_minute INTEGER NOT NULL,
        count INTEGER NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS active_leases (
        idempotency_key TEXT PRIMARY KEY,
        identity_hash TEXT NOT NULL,
        expires_at INTEGER NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS idempotency_records (
        idempotency_key TEXT PRIMARY KEY,
        identity_hash TEXT NOT NULL,
        status TEXT NOT NULL,
        status_code INTEGER NOT NULL,
        response_json TEXT NOT NULL,
        expires_at INTEGER NOT NULL
      )`,
    ];
    for (const stmt of statements) {
      this.sql.exec(stmt);
    }
  }

  private getConfigMap(): Map<string, string> {
    const rows = this.sql.exec('SELECT key, value FROM kv_config').toArray();
    const map = new Map<string, string>();
    for (const row of rows) {
      map.set(String(row.key), String(row.value));
    }
    return map;
  }

  private readNumberConfig(map: Map<string, string>, key: string, fallback: number): number {
    const raw = map.get(key);
    if (raw === undefined) return fallback;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
  }

  private pruneExpired(nowMs: number, currentMinute: number) {
    this.sql.exec('DELETE FROM active_leases WHERE expires_at <= ?', nowMs);
    this.sql.exec('DELETE FROM idempotency_records WHERE expires_at <= ?', nowMs);
    this.sql.exec('DELETE FROM rate_windows WHERE window_minute < ?', currentMinute - 2);
    this.sql.exec('DELETE FROM free_ip_events WHERE created_at <= ?', nowMs - FREE_IP_WINDOW_MS);
    this.sql.exec('DELETE FROM user_daily_usage WHERE day < ?', utcDayKey(nowMs - 7 * 86_400_000));
  }

  private resolveTier(input: ReserveInput): 'free' | 'invite' | 'pro' {
    if (input.authKind === 'pro' || input.authKind === 'free' || input.authKind === 'invite') {
      return input.authKind;
    }
    if (input.identityHash.startsWith('pro:')) return 'pro';
    if (input.identityHash.startsWith('free:')) return 'free';
    return 'invite';
  }

  private readQuotaState(
    day: string,
    nowMs: number,
    input: ReserveInput,
    limits: {
      dailyLimit: number;
      userLimit: number;
      freeTrialLimit: number;
      freeIp30dLimit: number;
      proDailyLimit: number;
    }
  ): {
    tier: 'free' | 'invite' | 'pro';
    cookieUsed: number;
    ip30dUsed: number;
    tierUsed: number;
    tierLimit: number;
    snapshot: QuotaSnapshot;
    exhausted: boolean;
  } {
    const tier = this.resolveTier(input);
    const dailyRow = this.sql.exec('SELECT count FROM daily_usage WHERE day = ?', day).toArray()[0];
    const dailyUsed = Number(dailyRow?.count ?? 0);

    if (tier === 'pro') {
      const proRow = this.sql
        .exec('SELECT count FROM user_daily_usage WHERE identity_hash = ? AND day = ?', input.identityHash, day)
        .toArray()[0];
      const used = Number(proRow?.count ?? 0);
      const remaining = Math.max(0, limits.proDailyLimit - used);
      return {
        tier,
        cookieUsed: used,
        ip30dUsed: 0,
        tierUsed: used,
        tierLimit: limits.proDailyLimit,
        exhausted: used >= limits.proDailyLimit,
        snapshot: {
          userUsed: used,
          userLimit: limits.proDailyLimit,
          userRemaining: remaining,
          dailyUsed,
          dailyLimit: limits.dailyLimit,
          tier: 'pro',
          period: 'daily',
        },
      };
    }

    if (tier === 'free') {
      const userRow = this.sql.exec('SELECT count FROM user_usage WHERE identity_hash = ?', input.identityHash).toArray()[0];
      const cookieUsed = Number(userRow?.count ?? 0);
      const ipRow = this.sql
        .exec(
          'SELECT COUNT(*) AS n FROM free_ip_events WHERE ip_hash = ? AND created_at > ?',
          input.clientIpHash,
          nowMs - FREE_IP_WINDOW_MS
        )
        .toArray()[0];
      const ip30dUsed = Number(ipRow?.n ?? 0);
      const remaining = Math.max(
        0,
        Math.min(limits.freeTrialLimit - cookieUsed, limits.freeIp30dLimit - ip30dUsed)
      );
      return {
        tier,
        cookieUsed,
        ip30dUsed,
        tierUsed: cookieUsed,
        tierLimit: limits.freeTrialLimit,
        exhausted: cookieUsed >= limits.freeTrialLimit || ip30dUsed >= limits.freeIp30dLimit,
        snapshot: {
          userUsed: Math.min(limits.freeTrialLimit, limits.freeTrialLimit - remaining),
          userLimit: limits.freeTrialLimit,
          userRemaining: remaining,
          dailyUsed,
          dailyLimit: limits.dailyLimit,
          tier: 'free',
          period: 'total',
        },
      };
    }

    const userRow = this.sql.exec('SELECT count FROM user_usage WHERE identity_hash = ?', input.identityHash).toArray()[0];
    const userUsed = Number(userRow?.count ?? 0);
    return {
      tier: 'invite',
      cookieUsed: userUsed,
      ip30dUsed: 0,
      tierUsed: userUsed,
      tierLimit: limits.userLimit,
      exhausted: userUsed >= limits.userLimit,
      snapshot: {
        userUsed,
        userLimit: limits.userLimit,
        userRemaining: Math.max(0, limits.userLimit - userUsed),
        dailyUsed,
        dailyLimit: limits.dailyLimit,
        tier: 'invite',
        period: 'total',
      },
    };
  }

  reserve(input: ReserveInput): ReserveResult {
    const nowMs = input.nowMs ?? Date.now();
    const day = utcDayKey(nowMs);
    const minute = minuteBucket(nowMs);
    const leaseTtlMs = input.defaults.leaseTtlMs ?? DEFAULT_LEASE_TTL_MS;
    const idempotencyTtlMs = input.defaults.idempotencyTtlMs ?? DEFAULT_IDEMPOTENCY_TTL_MS;

    return this.runInTransaction(() => {
      this.pruneExpired(nowMs, minute);

      const cfg = this.getConfigMap();
      const dailyLimit = this.readNumberConfig(cfg, 'daily_limit', input.defaults.dailyLimit);
      const userLimit = this.readNumberConfig(cfg, 'user_limit', input.defaults.userLimit);
      const freeTrialLimit = this.readNumberConfig(
        cfg,
        'free_trial_limit',
        input.defaults.freeTrialLimit ?? DEFAULT_FREE_TRIAL_LIMIT
      );
      const freeIp30dLimit = this.readNumberConfig(
        cfg,
        'free_ip_30d_limit',
        input.defaults.freeIp30dLimit ?? DEFAULT_FREE_IP_30D_LIMIT
      );
      const proDailyLimit = this.readNumberConfig(
        cfg,
        'pro_daily_limit',
        input.defaults.proDailyLimit ?? DEFAULT_PRO_DAILY_LIMIT
      );
      const maxConcurrent = Math.max(1, this.readNumberConfig(cfg, 'max_concurrent', input.defaults.maxConcurrent));

      // 1. Idempotency check (same key must belong to same caller identity)
      const existing = this.sql
        .exec(
          'SELECT identity_hash, status, status_code, response_json FROM idempotency_records WHERE idempotency_key = ?',
          input.idempotencyKey
        )
        .toArray()[0];

      if (existing) {
        if (String(existing.identity_hash) !== input.identityHash) {
          return {
            ok: false,
            code: 'idempotency_conflict',
            httpStatus: 409,
            error: 'Idempotency key belongs to another request context.',
          };
        }
        if (String(existing.status) === 'in_progress') {
          return {
            ok: false,
            code: 'in_progress',
            httpStatus: 409,
            error: 'A capture for this request is already in progress.',
          };
        }
        return {
          ok: true,
          replayed: true,
          statusCode: Number(existing.status_code) || 200,
          responseJson: String(existing.response_json || '{}'),
        };
      }

      // 2. Kill switch & trial deadline check
      if (cfg.get('enabled') === '0') {
        return {
          ok: false,
          code: 'service_disabled',
          httpStatus: 503,
          error: 'URL preview capture is currently paused. You can continue uploading local screenshots.',
        };
      }
      const trialExpiresRaw = cfg.get('trial_expires_at_ms');
      if (trialExpiresRaw !== undefined) {
        const trialExpiresMs = Number(trialExpiresRaw);
        if (Number.isFinite(trialExpiresMs) && nowMs >= trialExpiresMs) {
          return {
            ok: false,
            code: 'service_disabled',
            httpStatus: 503,
            error: 'Controlled preview window has ended. Local screenshot editing remains available.',
          };
        }
      }

      const state = this.readQuotaState(day, nowMs, input, {
        dailyLimit,
        userLimit,
        freeTrialLimit,
        freeIp30dLimit,
        proDailyLimit,
      });
      const snapshot = state.snapshot;

      // 3. Global daily cap check
      if (snapshot.dailyUsed >= dailyLimit) {
        return {
          ok: false,
          code: 'daily_quota_exceeded',
          httpStatus: 429,
          error: 'Daily AI capture capacity is full. Please upload a local screenshot instead.',
          quota: snapshot,
        };
      }

      // 4. Tiered per-user / IP quota check
      if (state.exhausted) {
        const quotaMsg =
          state.tier === 'pro'
            ? `Daily Pro quota (${proDailyLimit} AI captures/day) reached. Resets at 00:00 UTC — local editing and export remain unlimited.`
            : state.tier === 'free'
              ? `All ${freeTrialLimit} free AI captures have been used. Upgrade to Pro for ${proDailyLimit} daily AI captures with no verification.`
              : `All ${userLimit} trial captures for this invite code have been used. Local editing and export remain unlimited.`;
        return {
          ok: false,
          code: 'quota_exceeded',
          httpStatus: 429,
          error: quotaMsg,
          quota: snapshot,
        };
      }

      // 5. Independent IP & target domain rate windows
      const ipKey = `ip:${input.clientIpHash}:${minute}`;
      const domKey = `dom:${input.domain}:${minute}`;
      const ipCount = Number(this.sql.exec('SELECT count FROM rate_windows WHERE bucket_key = ?', ipKey).toArray()[0]?.count ?? 0);
      const domCount = Number(this.sql.exec('SELECT count FROM rate_windows WHERE bucket_key = ?', domKey).toArray()[0]?.count ?? 0);
      const ipRpmLimit = input.defaults.ipRpmLimit ?? DEFAULT_IP_RPM;
      const domainRpmLimit = input.defaults.domainRpmLimit ?? DEFAULT_DOMAIN_RPM;

      if (ipCount >= ipRpmLimit || domCount >= domainRpmLimit) {
        return {
          ok: false,
          code: 'rate_limited',
          httpStatus: 429,
          error: 'Too many capture attempts in one minute. Wait a moment or upload a local screenshot.',
          quota: snapshot,
        };
      }

      // 6. Global active concurrency limit
      const activeCount = Number(this.sql.exec('SELECT COUNT(*) AS n FROM active_leases').toArray()[0]?.n ?? 0);
      if (activeCount >= maxConcurrent) {
        return {
          ok: false,
          code: 'concurrency_limited',
          httpStatus: 429,
          error: 'Another capture is finishing right now. Please retry in a few seconds.',
          quota: snapshot,
        };
      }

      // 7. Atomic pre-deduction BEFORE any upstream call
      this.sql.exec(
        'INSERT INTO daily_usage (day, count) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET count = count + 1',
        day
      );
      if (state.tier === 'pro') {
        this.sql.exec(
          'INSERT INTO user_daily_usage (identity_hash, day, count) VALUES (?, ?, 1) ON CONFLICT(identity_hash, day) DO UPDATE SET count = count + 1',
          input.identityHash,
          day
        );
      } else {
        this.sql.exec(
          'INSERT INTO user_usage (identity_hash, count, updated_at) VALUES (?, 1, ?) ON CONFLICT(identity_hash) DO UPDATE SET count = count + 1, updated_at = excluded.updated_at',
          input.identityHash,
          nowMs
        );
        if (state.tier === 'free') {
          this.sql.exec(
            'INSERT INTO free_ip_events (ip_hash, created_at) VALUES (?, ?)',
            input.clientIpHash,
            nowMs
          );
        }
      }
      this.sql.exec(
        'INSERT INTO rate_windows (bucket_key, window_minute, count) VALUES (?, ?, 1) ON CONFLICT(bucket_key) DO UPDATE SET count = count + 1',
        ipKey,
        minute
      );
      this.sql.exec(
        'INSERT INTO rate_windows (bucket_key, window_minute, count) VALUES (?, ?, 1) ON CONFLICT(bucket_key) DO UPDATE SET count = count + 1',
        domKey,
        minute
      );
      this.sql.exec(
        'INSERT INTO active_leases (idempotency_key, identity_hash, expires_at) VALUES (?, ?, ?)',
        input.idempotencyKey,
        input.identityHash,
        nowMs + leaseTtlMs
      );
      this.sql.exec(
        'INSERT INTO idempotency_records (idempotency_key, identity_hash, status, status_code, response_json, expires_at) VALUES (?, ?, ?, 0, ?, ?)',
        input.idempotencyKey,
        input.identityHash,
        'in_progress',
        '{}',
        nowMs + idempotencyTtlMs
      );

      let nextSnapshot: QuotaSnapshot;
      if (state.tier === 'pro') {
        const nextUsed = state.tierUsed + 1;
        nextSnapshot = {
          userUsed: nextUsed,
          userLimit: proDailyLimit,
          userRemaining: Math.max(0, proDailyLimit - nextUsed),
          dailyUsed: snapshot.dailyUsed + 1,
          dailyLimit,
          tier: 'pro',
          period: 'daily',
        };
      } else if (state.tier === 'free') {
        const nextRemaining = Math.max(
          0,
          Math.min(freeTrialLimit - (state.cookieUsed + 1), freeIp30dLimit - (state.ip30dUsed + 1))
        );
        nextSnapshot = {
          userUsed: Math.min(freeTrialLimit, freeTrialLimit - nextRemaining),
          userLimit: freeTrialLimit,
          userRemaining: nextRemaining,
          dailyUsed: snapshot.dailyUsed + 1,
          dailyLimit,
          tier: 'free',
          period: 'total',
        };
      } else {
        const nextUsed = state.tierUsed + 1;
        nextSnapshot = {
          userUsed: nextUsed,
          userLimit,
          userRemaining: Math.max(0, userLimit - nextUsed),
          dailyUsed: snapshot.dailyUsed + 1,
          dailyLimit,
          tier: 'invite',
          period: 'total',
        };
      }
      return { ok: true, replayed: false, quota: nextSnapshot };
    });
  }

  complete(input: CompleteInput): void {
    const nowMs = input.nowMs ?? Date.now();
    this.runInTransaction(() => {
      this.sql.exec('DELETE FROM active_leases WHERE idempotency_key = ?', input.idempotencyKey);
      this.sql.exec(
        `UPDATE idempotency_records
         SET status = ?, status_code = ?, response_json = ?, expires_at = ?
         WHERE idempotency_key = ? AND identity_hash = ?`,
        input.status,
        input.statusCode,
        input.responseJson,
        nowMs + DEFAULT_IDEMPOTENCY_TTL_MS,
        input.idempotencyKey,
        input.identityHash
      );
    });
  }

  updateConfig(patch: LedgerConfigPatch): void {
    this.runInTransaction(() => {
      const setOrDelete = (key: string, value: string | null) => {
        if (value === null) this.sql.exec('DELETE FROM kv_config WHERE key = ?', key);
        else this.sql.exec('INSERT INTO kv_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
      };
      if (patch.enabled !== undefined) setOrDelete('enabled', patch.enabled ? '1' : '0');
      if (patch.dailyLimit !== undefined) setOrDelete('daily_limit', String(Math.max(0, Math.floor(patch.dailyLimit))));
      if (patch.userLimit !== undefined) setOrDelete('user_limit', String(Math.max(0, Math.floor(patch.userLimit))));
      if (patch.freeTrialLimit !== undefined) setOrDelete('free_trial_limit', String(Math.max(0, Math.floor(patch.freeTrialLimit))));
      if (patch.freeIp30dLimit !== undefined) setOrDelete('free_ip_30d_limit', String(Math.max(0, Math.floor(patch.freeIp30dLimit))));
      if (patch.proDailyLimit !== undefined) setOrDelete('pro_daily_limit', String(Math.max(0, Math.floor(patch.proDailyLimit))));
      if (patch.maxConcurrent !== undefined) setOrDelete('max_concurrent', String(Math.max(1, Math.floor(patch.maxConcurrent))));
      if (patch.trialExpiresAtMs !== undefined) {
        setOrDelete('trial_expires_at_ms', patch.trialExpiresAtMs === null ? null : String(patch.trialExpiresAtMs));
      }
    });
  }

  getStatus(nowMs = Date.now(), defaults?: Partial<QuotaDefaults>) {
    return this.runInTransaction(() => {
      this.pruneExpired(nowMs, minuteBucket(nowMs));
      const cfg = this.getConfigMap();
      const day = utcDayKey(nowMs);
      const dailyUsed = Number(this.sql.exec('SELECT count FROM daily_usage WHERE day = ?', day).toArray()[0]?.count ?? 0);
      const activeLeases = Number(this.sql.exec('SELECT COUNT(*) AS n FROM active_leases').toArray()[0]?.n ?? 0);
      const totalIdentities = Number(this.sql.exec('SELECT COUNT(*) AS n FROM user_usage').toArray()[0]?.n ?? 0);
      return {
        enabled: cfg.get('enabled') !== '0',
        day,
        dailyUsed,
        dailyLimit: this.readNumberConfig(cfg, 'daily_limit', defaults?.dailyLimit ?? 50),
        userLimit: this.readNumberConfig(cfg, 'user_limit', defaults?.userLimit ?? 3),
        freeTrialLimit: this.readNumberConfig(cfg, 'free_trial_limit', defaults?.freeTrialLimit ?? DEFAULT_FREE_TRIAL_LIMIT),
        freeIp30dLimit: this.readNumberConfig(cfg, 'free_ip_30d_limit', defaults?.freeIp30dLimit ?? DEFAULT_FREE_IP_30D_LIMIT),
        proDailyLimit: this.readNumberConfig(cfg, 'pro_daily_limit', defaults?.proDailyLimit ?? DEFAULT_PRO_DAILY_LIMIT),
        maxConcurrent: this.readNumberConfig(cfg, 'max_concurrent', defaults?.maxConcurrent ?? 2),
        activeLeases,
        totalIdentities,
      };
    });
  }
}

export class UrlKitQuotaDO extends DurableObject {
  private readonly ledger: QuotaLedger;

  constructor(ctx: DurableObjectState, env: WorkerEnv) {
    super(ctx, env);
    this.ledger = new QuotaLedger(
      this.ctx.storage.sql,
      fn => this.ctx.storage.transactionSync(fn)
    );
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname === '/reserve') {
      const body = (await request.json()) as ReserveInput;
      const result = this.ledger.reserve(body);
      return Response.json(result, { status: 200 });
    }
    if (request.method === 'POST' && url.pathname === '/complete') {
      const body = (await request.json()) as CompleteInput;
      this.ledger.complete(body);
      return Response.json({ ok: true }, { status: 200 });
    }
    if (request.method === 'POST' && url.pathname === '/admin/config') {
      const body = (await request.json()) as LedgerConfigPatch;
      this.ledger.updateConfig(body);
      return Response.json({ ok: true, status: this.ledger.getStatus() }, { status: 200 });
    }
    if (request.method === 'GET' && url.pathname === '/admin/status') {
      return Response.json(this.ledger.getStatus(), { status: 200 });
    }
    return Response.json({ ok: false, error: 'Not found' }, { status: 404 });
  }
}
