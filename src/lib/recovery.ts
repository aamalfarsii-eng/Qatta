import { normalizePhone } from "./phone.ts";
import { saudiMobile } from "./otp.ts";

// Only suggest a sign-in method. Never initiate a request or look up an account.
export function recoveryRoute(input: string, country: string, sms: boolean, local: boolean) {
  if (local) return { kind: "local", phone: "" };
  if (!sms) return { kind: "unavailable", phone: "" };
  const normalized = normalizePhone(input, country);
  if (normalized ? !normalized.startsWith("+966") : country !== "966")
    return { kind: "international", phone: "" };
  return { kind: "sms", phone: normalized ? saudiMobile(normalized) ?? "" : "" };
}
