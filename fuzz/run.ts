/**
 * Fuzz targets for the SDK input validators (#1187).
 *
 * Invariants: the result-returning validators never throw, and the
 * `*OrThrow` / `parse*` variants only ever throw `Error` instances.
 *
 * Usage: `npm run fuzz` or `npm run fuzz:ci`. Environment:
 *   FUZZ_TIME         total seconds, shared across targets (default 60)
 *   FUZZ_SEED         PRNG seed, to reproduce a run
 *   FUZZ_SEED_CORPUS  directory of extra seed inputs, one string per file
 *   FUZZ_CRASH_DIR    where failing inputs are written (default fuzz/crashes)
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { inspect } from "node:util";
import {
  isStellarAddress,
  resetAddressValidationStats,
  validateAddress,
  validateAddressOrThrow,
} from "../src/validators/addressValidator.js";
import {
  parseToStroops,
  resetAmountValidationStats,
  validateAmount,
  validateAmountOrThrow,
} from "../src/validators/amountValidator.js";
import {
  parseDeadline,
  resetDeadlineValidationStats,
  validateDeadline,
  validateDeadlineOrThrow,
} from "../src/validators/deadlineValidator.js";

const argv = process.argv.slice(2);
const flag = (name: string): number | undefined => {
  const i = argv.indexOf(name);
  return i === -1 ? undefined : Number(argv[i + 1]);
};

const iterations = flag("--iterations") ?? (argv.includes("--ci") ? 5000 : undefined);
const totalSeconds = Number(process.env.FUZZ_TIME ?? 60);
const seed = Number(process.env.FUZZ_SEED ?? Date.now()) >>> 0;
const crashDir = process.env.FUZZ_CRASH_DIR ?? "fuzz/crashes";
const corpusDir = process.env.FUZZ_SEED_CORPUS;

const corpus: string[] = [
  "",
  " ",
  "0",
  "-1",
  "1.0000000",
  "0.00000001",
  "1e400",
  "9223372036854775808",
  "NaN",
  "Infinity",
  "2030-01-01T00:00:00Z",
  "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
  "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM",
  "MAAAAAAAAAAAAAB7BQ2L7E5NBWMXDUCMZSIPOBKRDSBYVLMXGSSKF6YNPIB7Y77ITLVL6",
];
if (corpusDir && existsSync(corpusDir)) {
  for (const file of readdirSync(corpusDir)) {
    corpus.push(readFileSync(join(corpusDir, file), "utf8"));
  }
}

let state = seed;
const random = (): number => {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return state / 0x100000000;
};
const int = (max: number): number => Math.floor(random() * max);
const pick = <T>(items: readonly T[]): T => items[int(items.length)] as T;

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567abcxyz0189 .,-+_:/eTZ\t\n\u0000\uFFFD\u{1F600}";
const randomString = (): string =>
  Array.from({ length: int(80) }, () => pick(Array.from(ALPHABET))).join("");

/** A seed string with a few random edits, to get past the cheap format checks. */
const mutate = (input: string): string => {
  let out = input;
  for (let n = int(3) + 1; n > 0; n--) {
    const at = int(out.length + 1);
    out = out.slice(0, at) + pick(["", randomString().slice(0, 3)]) + out.slice(at + int(2));
  }
  return out;
};

const SPECIALS: readonly unknown[] = [
  null,
  undefined,
  true,
  false,
  0,
  -0,
  -1,
  1.5,
  NaN,
  Infinity,
  -Infinity,
  Number.MAX_SAFE_INTEGER,
  Number.MAX_VALUE,
  Number.MIN_VALUE,
  0n,
  -1n,
  2n ** 63n,
  {},
  [],
  [1],
  new Date(0),
  new Date(NaN),
];

const randomInput = (): unknown => {
  switch (int(6)) {
    case 0:
      return pick(SPECIALS);
    case 1:
      return randomString();
    case 2:
      return (random() - 0.5) * 10 ** int(25);
    case 3:
      return BigInt(int(1_000_000_000)) * BigInt(int(1_000_000_000)) - BigInt(int(1000));
    case 4:
      return pick(corpus);
    default:
      return mutate(pick(corpus));
  }
};

/** Runs a throwing API; only `Error` instances are an acceptable failure. */
const mayThrowError = (fn: () => unknown): void => {
  try {
    fn();
  } catch (err) {
    if (!(err instanceof Error)) throw err;
    if (err instanceof TypeError || err instanceof RangeError || err instanceof SyntaxError) {
      throw err; // an unhandled runtime fault, not a validation error
    }
  }
};

const targets: Record<string, (input: unknown) => void> = {
  address(input) {
    validateAddress(input);
    isStellarAddress(input);
    mayThrowError(() => validateAddressOrThrow(input));
  },
  amount(input) {
    validateAmount(input);
    mayThrowError(() => validateAmountOrThrow(input));
    mayThrowError(() => parseToStroops(input));
  },
  deadline(input) {
    validateDeadline(input);
    mayThrowError(() => validateDeadlineOrThrow(input));
    mayThrowError(() => parseDeadline(input));
  },
};

/** The validators record every call; clear that history so memory stays flat. */
const resetStats = (): void => {
  resetAddressValidationStats();
  resetAmountValidationStats();
  resetDeadlineValidationStats();
};

const msPerTarget = (totalSeconds * 1000) / Object.keys(targets).length;
let failed = false;

for (const [name, target] of Object.entries(targets)) {
  const end = Date.now() + msPerTarget;
  let runs = 0;
  while (iterations === undefined ? Date.now() < end : runs < iterations) {
    const input = randomInput();
    runs++;
    try {
      target(input);
    } catch (err) {
      failed = true;
      const report = `target: ${name}\nseed: ${seed}\nrun: ${runs}\ninput: ${inspect(input)}\nerror: ${inspect(err)}\n`;
      mkdirSync(crashDir, { recursive: true });
      writeFileSync(join(crashDir, `${name}-${seed}.txt`), report);
      console.error(report);
      break;
    }
    if (runs % 1000 === 0) resetStats();
  }
  console.log(`${name}: ${runs} inputs`);
}

console.log(`seed ${seed}: ${failed ? "FAILED" : "ok"}`);
process.exitCode = failed ? 1 : 0;
