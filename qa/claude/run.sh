#!/usr/bin/env bash
# يشغّل اختبارات الجودة كلها (بيانات وهمية فقط، بلا مفاتيح ولا اتصال بقاعدة البيانات)
# الاختبارات المعلّمة TODO توثّق أخطاء موجودة في الكود ولا تُفشل التشغيل.
set -e
cd "$(dirname "$0")/../.."
[ -d public/bill-reader ] || node prepare-bills.mjs
node --experimental-strip-types --no-warnings --import ./qa/claude/tests/register.mjs --test qa/claude/tests/*.test.ts
