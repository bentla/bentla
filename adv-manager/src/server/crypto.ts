import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";
import { env } from "./env";

/** Une clé distincte par usage : un jeton de devis ne peut jamais servir de jeton de rendez-vous. */
const key = (purpose: string) => Buffer.from(hkdfSync("sha256", env().APP_SECRET, "adv-manager", purpose, 32));

export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key("secrets"), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return "v1." + Buffer.concat([iv, c.getAuthTag(), data]).toString("base64url");
}
export function decrypt(token: string): string {
  if (!token.startsWith("v1.")) throw new Error("Format de secret inconnu");
  const b = Buffer.from(token.slice(3), "base64url");
  const d = createDecipheriv("aes-256-gcm", key("secrets"), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return d.update(b.subarray(28), undefined, "utf8") + d.final("utf8");
}

export type LinkPurpose = "quote" | "visit" | "complete" | "unsubscribe" | "form" | "oauth";
const mac = (purpose: LinkPurpose, payload: string) => createHmac("sha256", key("link:" + purpose)).update(payload).digest("base64url");

export function signToken(purpose: LinkPurpose, subject: string, ttlSeconds: number): string {
  const payload = `${Buffer.from(subject).toString("base64url")}.${Math.floor(Date.now() / 1000 + ttlSeconds).toString(36)}`;
  return `${payload}.${mac(purpose, payload)}`;
}
export function verifyToken(purpose: LinkPurpose, token: string): string | null {
  const [s, exp, sig] = token.split(".");
  if (!s || !exp || !sig || !safeEqual(sig, mac(purpose, `${s}.${exp}`))) return null;
  return parseInt(exp, 36) * 1000 > Date.now() ? Buffer.from(s, "base64url").toString() : null;
}

export function safeEqual(a: string, b: string): boolean {
  const h = (x: string) => createHash("sha256").update(x).digest();
  return timingSafeEqual(h(a), h(b));
}
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const randomToken = () => randomBytes(32).toString("base64url");
export const hmacHex = (secret: string, body: string) => createHmac("sha256", secret).update(body).digest("hex");
/** Empreinte non réversible d'une adresse IP, utilisée uniquement pour limiter le débit. */
export const hashIp = (ip: string) => createHmac("sha256", key("ip")).update(ip).digest("hex").slice(0, 32);
