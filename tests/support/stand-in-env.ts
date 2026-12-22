import { generateKeyPairSync, randomBytes } from "node:crypto";
export const STAND_IN = "http://127.0.0.1:54330", BUILT_API = "http://127.0.0.1:8700";
/** What the website is built with to use the stand-in. */
export const standInSite = (base: string, api = BUILT_API) => ({ NEXT_PUBLIC_BASE_PATH: base, NEXT_PUBLIC_API_URL: api, NEXT_PUBLIC_GOOGLE_CLIENT_ID: "stand-in-app", NEXT_PUBLIC_GOOGLE_STAND_IN: STAND_IN });
/** Settings that point a backend at the stand-in. They replace everything in .env.local, so no real service can be reached. */
export function standInEnv() {
  const key = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
  const backend = (sitePort: number, port: number, sheet: string) => ({
    GOOGLE_STAND_IN: STAND_IN, APP_URL: `http://localhost:${sitePort}`, BACKEND_PORT: String(port), GOOGLE_CLIENT_ID: "stand-in-app", SESSION_SECRET: randomBytes(32).toString("hex"),
    GOOGLE_SERVICE_ACCOUNT: JSON.stringify({ client_email: "app@stand-in.test", private_key: key.privateKey }), GOOGLE_SHEET_URL: `https://docs.google.com/spreadsheets/d/${sheet}/edit#gid=355974980`,
    MANAGER_EMAIL: "arjun@demo.test", MANAGER_NAME: "Arjun Mehta", LIVE_SHEET_APPROVED: "", REQUESTS_PER_MINUTE: "5000",
  });
  return { publicKey: key.publicKey, backend };
}
