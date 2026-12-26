// العملة المقترحة لحدث أو بيت جديد: عملة دولة صاحب الحساب إن كانت مدعومة، وإلا الريال السعودي
import type { CurrencyCode } from "../types/budget.ts";
import { homeCountry } from "./phone.ts";

const EURO = ["49", "33", "34", "39", "31", "43", "32", "353", "351", "358", "30", "352", "356", "357", "421", "386", "372", "371", "370", "385", "377", "376", "378", "383", "382"];
const BY_CODE: Record<string, CurrencyCode> = {
  "971": "AED", "965": "KWD", "974": "QAR", "973": "BHD", "968": "OMR", "20": "EGP", "90": "TRY", "44": "GBP", "41": "CHF", "423": "CHF", "1": "USD", "593": "USD", "503": "USD",
  "61": "AUD", "91": "INR", "60": "MYR", "62": "IDR", "63": "PHP", "81": "JPY", "86": "CNY", "66": "THB", "65": "SGD", "852": "HKD", "82": "KRW", "27": "ZAR",
};

export const homeCurrency = (code: string = homeCountry()): CurrencyCode => BY_CODE[code] ?? (EURO.includes(code) ? "EUR" : "SAR");
