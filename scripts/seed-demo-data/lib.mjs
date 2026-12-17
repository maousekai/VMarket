// Ham dung chung cho seed.mjs va seed-flows.mjs: goi API qua gateway, tai khoan (tu dang nhap
// lai khi token sap het han), doc OTP tu log auth-service, sinh so ngau nhien co dinh.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const here = dirname(fileURLToPath(import.meta.url));
export const repoRoot = resolve(here, "../..");
export const dataset = JSON.parse(readFileSync(resolve(here, "dataset.json"), "utf8"));
export const API = (process.env.SEED_API_URL || "http://localhost:8080").replace(/\/$/, "");
export const CITY = "Đà Nẵng";
export const ADMIN_EMAIL = process.env.DEV_ADMIN_EMAIL || "admin@vmarket.local";
export const flags = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const [key, value] = arg.replace(/^--/, "").split("=");
    return [key, value ?? true];
  }),
);

/** Doc bien tu file KEY=value (bo qua dong comment); null neu khong co. */
export function envValue(file, key) {
  if (!existsSync(file)) return null;
  const line = readFileSync(file, "utf8")
    .split(/\r?\n/)
    .find((row) => row.startsWith(`${key}=`));
  return line ? line.slice(key.length + 1).trim() : null;
}

// Mot mat khau chung cho moi tai khoan demo (local dev).
export const PASSWORD =
  process.env.SEED_PASSWORD || envValue(resolve(here, ".env.test"), "DEMO_PASSWORD");

export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

// ---------- ngau nhien co dinh (chay lai ra cung du lieu) ----------
let seed = 20261209;
export const rand = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32;
export const pick = (list) => list[Math.floor(rand() * list.length)];
export const weighted = (pairs) => {
  let roll = rand() * pairs.reduce((sum, [, w]) => sum + w, 0);
  for (const [value, w] of pairs) if ((roll -= w) < 0) return value;
  return pairs.at(-1)[0];
};
export function hash(text) {
  let value = 2166136261;
  for (const char of text) value = Math.imul(value ^ char.codePointAt(0), 16777619) >>> 0;
  return value;
}

// ---------- HTTP ----------
export class ApiError extends Error {
  constructor(status, body, path) {
    super(`${status} ${body?.error?.code || ""} ${body?.error?.message || ""} (${path})`.trim());
    this.status = status;
    this.code = body?.error?.code;
  }
}
export class NotYet extends Error {}
export const isNotYet = (error) => error instanceof NotYet;

export const counters = { requests: 0 };

/** Goi gateway. `token` la chuoi hoac Account; `form` la FormData (upload). */
export async function api(method, path, { token, body, form, headers = {} } = {}) {
  // Nhieu endpoint ghi bat buoc Idempotency-Key; giu nguyen khoa qua cac lan thu lai.
  if (method !== "GET" && !headers["Idempotency-Key"]) headers = { ...headers, "Idempotency-Key": randomUUID() };
  for (let attempt = 1; ; attempt++) {
    counters.requests++;
    const bearer = token instanceof Account ? await token.token() : token;
    const response = await fetch(API + path, {
      method,
      headers: {
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
        ...headers,
      },
      body: form ?? (body ? JSON.stringify(body) : undefined),
    });
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      // vd trang HTML 502 cua proxy: giu status de xu ly ben duoi
    }
    // Gateway gioi han request/phut moi IP: cho het cua so roi goi lai.
    if (response.status === 429 && attempt < 30) {
      const wait = Number(response.headers.get("Retry-After") || 10);
      if (attempt === 1) console.log(`  … rate limit, chờ ${wait}s`);
      await sleep(wait * 1000);
      continue;
    }
    if ((response.status === 502 || response.status === 503) && attempt < 6) {
      await sleep(2000 * attempt);
      continue;
    }
    if (response.status === 401 && token instanceof Account && attempt === 1) {
      token.expire(); // token het han giua chung: dang nhap lai mot lan
      continue;
    }
    if (!response.ok) throw new ApiError(response.status, data, `${method} ${path}`);
    return data;
  }
}

/** Lap lai `attempt` khi `when(error)` dung (thuong la su kien bat dong bo chua toi). */
export async function until(attempt, { tries = 20, delay = 1500, when = isNotYet } = {}) {
  for (let i = 1; ; i++) {
    try {
      return await attempt();
    } catch (error) {
      if (i >= tries || !when(error)) throw error;
      await sleep(delay);
    }
  }
}

/** Danh sach tu API co the la mang hoac trang ({content}). */
export const rows = (page) => (Array.isArray(page) ? page : page?.content ?? []);

export function requireLocal() {
  const host = new URL(API).hostname;
  if (!["localhost", "127.0.0.1", "::1"].includes(host) && !flags["allow-remote"]) {
    throw new Error(`Từ chối seed vào ${API}: chỉ dành cho môi trường local (thêm --allow-remote nếu chắc chắn).`);
  }
  if (!PASSWORD) {
    throw new Error("Thiếu mật khẩu demo: đặt SEED_PASSWORD hoặc DEMO_PASSWORD trong scripts/seed-demo-data/.env.test");
  }
}

// ---------- ma xac thuc trong log auth-service (AUTH_EMAIL_PROVIDER=log) ----------
function codeFromAuthLogs(email, pattern) {
  const logs = execFileSync("docker", ["compose", "logs", "--since", "15m", "auth-service"], {
    cwd: repoRoot,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  for (const entry of logs.split(`[DEV EMAIL] to=${email} | subject=`).slice(1).reverse()) {
    const match = entry.match(pattern);
    if (match) return match[1];
  }
  throw new NotYet("code not in log yet");
}
const fromLogs = (email, pattern) => until(async () => codeFromAuthLogs(email, pattern));

// ---------- tai khoan ----------
const TOKEN_TTL_MS = 10 * 60 * 1000; // access token song 15 phut; lam moi som

export class Account {
  constructor(email, password = PASSWORD) {
    this.email = email;
    this.password = password;
    this.session = null;
    this.at = 0;
  }

  expire() {
    this.at = 0;
  }

  /** Access token con han; tai khoan chua xac thuc email thi xac thuc bang OTP doc tu log. */
  async token() {
    if (this.session && Date.now() - this.at < TOKEN_TTL_MS) return this.session.accessToken;
    let s = await api("POST", "/api/auth/login", {
      body: { email: this.email, password: this.password },
    });
    if (s.status === "PENDING") {
      await api("POST", "/api/auth/otp/request", { body: { email: this.email } });
      const otp = await fromLogs(this.email, /Mã xác thực email của bạn là:\s*(\d{6})/);
      s = await api("POST", "/api/auth/otp/verify", { body: { email: this.email, otp } });
    }
    this.session = s;
    this.at = Date.now();
    return s.accessToken;
  }

  get roles() {
    return this.session?.roles ?? [];
  }

  /** userId = claim sub cua JWT. */
  async id() {
    const payload = (await this.token()).split(".")[1];
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")).sub;
  }
}

/** Dang ky neu chua co. verify=false: de tai khoan o trang thai chua xac thuc email. */
export async function ensureAccount(email, username, { verify = true } = {}) {
  const account = new Account(email);
  try {
    await api("POST", "/api/auth/register", {
      body: { email, username: username.slice(0, 50), password: PASSWORD },
    });
  } catch (error) {
    if (error.status !== 409) throw error;
    // da ton tai: kiem tra dung mat khau demo
    try {
      await api("POST", "/api/auth/login", { body: { email, password: PASSWORD } });
    } catch (loginError) {
      if (loginError.code === "INVALID_CREDENTIALS")
        throw new Error(`${email} đã tồn tại với mật khẩu khác mật khẩu demo`);
      throw loginError;
    }
  }
  if (verify) await account.token();
  return account;
}

/** Admin dev (DevAdminSeeder). Mat khau khac mat khau demo thi dat lai qua luong quen mat khau that. */
export async function adminAccount() {
  for (const password of [process.env.DEV_ADMIN_PASSWORD, PASSWORD].filter(Boolean)) {
    const admin = new Account(ADMIN_EMAIL, password);
    try {
      await admin.token();
      if (!admin.roles.includes("ADMIN")) throw new Error(`${ADMIN_EMAIL} không có quyền ADMIN`);
      return admin;
    } catch (error) {
      if (error.code !== "INVALID_CREDENTIALS") throw error;
    }
  }
  console.log(`  ~ đặt lại mật khẩu ${ADMIN_EMAIL} về mật khẩu demo (luồng quên mật khẩu)`);
  await api("POST", "/api/auth/password/forgot", { body: { email: ADMIN_EMAIL } });
  const code = await fromLogs(ADMIN_EMAIL, /Mã đặt lại mật khẩu của bạn là:\s*(\d{6})/);
  await api("POST", "/api/auth/password/reset", {
    body: { email: ADMIN_EMAIL, code, newPassword: PASSWORD },
  });
  const admin = new Account(ADMIN_EMAIL);
  await admin.token();
  return admin;
}

export const sellerEmail = (shopKey) => `seller.${shopKey}@seed.vmarket.test`;
