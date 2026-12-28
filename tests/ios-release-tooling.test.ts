import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { load } from "js-yaml";
import { expect, it } from "vitest";

type Step = { name?: string; run?: string; env?: Record<string, string> };
const composite = load(
  readFileSync(new URL("../.github/actions/ios-testflight-upload/action.yml", import.meta.url), "utf8"),
) as { runs: { steps: Step[] } };
const reusable = load(
  readFileSync(new URL("../.github/workflows/ios-nightly-build.yml", import.meta.url), "utf8"),
) as { jobs: Record<string, { steps?: Step[] }> };

const runnerStubs = `
brew() {
  case "$*" in
    'list --versions openssl@3') return 0 ;;
    '--prefix openssl@3') echo /test/openssl ;;
    *) return 99 ;;
  esac
}
uname() { printf '%s\\n' "$TEST_ARCH"; }
`;

const ascFallbackStubs = `${runnerStubs}
curl() {
  printf '%s\\n' "$*"
  case "$*" in
    *github.com/tddworks/asc-cli/releases/download/*) return 22 ;;
    *api.github.com/repos/tddworks/asc-cli/releases/assets/*)
      printf '#!/bin/bash\\necho unexpectedly executed\\n' > "\${!#}" ;;
    *) return 99 ;;
  esac
}
`;

const sentryUrl = "https://downloads.sentry-cdn.com/sentry-cli/3.8.2/sentry-cli-Darwin-universal";
const sentrySha256 = "2d1b118fa46960ba5e8e0cca9a6e197366905776a0ddc5a89c7d05a3908b77db";
const sentryFixture = "#!/bin/bash\nprintf 'Sentry fixture %s\\n' \"$1\"\n";
const fixtureSha256 = createHash("sha256").update(sentryFixture).digest("hex");

const sentryStubs = `${runnerStubs}
if [ "$TEST_PREINSTALLED" = "true" ]; then
  sentry-cli() { echo 'Unexpected preinstalled Sentry CLI invocation'; return 99; }
fi
curl() {
  case "$*" in
    *github.com/tddworks/asc-cli/releases/download/*)
      printf '#!/bin/bash\\nexit 0\\n' > "\${!#}" ;;
    *downloads.sentry-cdn.com/*)
      printf '%s\\n' "$*"
      printf '%s' "$TEST_SENTRY_FIXTURE" > "\${!#}" ;;
    *) return 99 ;;
  esac
}
shasum() {
  read -r checksum file
  # Stub the unrelated ASC CLI check and verify the Sentry CLI fixture with real SHA-256.
  if [ "$file" = "$RUNNER_TEMP/asccli" ]; then
    return 0
  fi
  printf '%s  %s\\n' "$checksum" "$file" | command shasum "$@"
}
`;

for (const [lane, steps] of [
  ["composite", composite.runs.steps],
  ["reusable", Object.values(reusable.jobs).flatMap((job) => job.steps ?? [])],
] as const) {
  it.each([["arm64", 478751700], ["x86_64", 478751702]])(
    `${lane} falls back for %s and rejects a corrupt asset`,
    (arch, assetId) => {
      const step = steps.find((candidate) => candidate.name === "Install release tooling");
      expect(step?.run).toBeTypeOf("string");
      const temp = mkdtempSync(join(tmpdir(), "morpheus-asccli-"));
      try {
        const result = spawnSync("bash", ["-c", ascFallbackStubs + step!.run], {
          encoding: "utf8",
          env: {
            PATH: process.env.PATH, ASCCLI_VERSION: step?.env?.ASCCLI_VERSION,
            INSTALL_SENTRY_CLI: "false", TEST_ARCH: arch, RUNNER_TEMP: temp,
            GITHUB_PATH: join(temp, "path"), GITHUB_ENV: join(temp, "env"),
          },
        });
        expect(result.error).toBeUndefined();
        expect(result.stdout).toContain(`/releases/download/v0.18.2/asc_v0.18.2_macOS_${arch}`);
        expect(result.stdout).toContain(`--header Accept: application/octet-stream https://api.github.com/repos/tddworks/asc-cli/releases/assets/${assetId} --output`);
        expect(result.stdout).toContain("asccli: FAILED");
        expect(result.stdout).not.toContain("unexpectedly executed");
        expect(result.status).toBe(1);
      } finally {
        rmSync(temp, { recursive: true, force: true });
      }
    },
  );

  it.each([
    { scenario: "installs a verified Sentry CLI", enabled: "true", preinstalled: "false", status: 0, installs: true },
    { scenario: "rejects a corrupt Sentry CLI", enabled: "true", preinstalled: "false", status: 1, installs: false },
    { scenario: "skips Sentry CLI when disabled", enabled: "false", preinstalled: "false", status: 0, installs: false },
    { scenario: "skips Sentry CLI when already available", enabled: "true", preinstalled: "true", status: 0, installs: false },
  ])(
    `${lane} $scenario`,
    ({ enabled, preinstalled, status, installs }) => {
      const step = steps.find((candidate) => candidate.name === "Install release tooling");
      const script = step!.run!;
      expect(script).toContain(sentrySha256);

      const temp = mkdtempSync(join(tmpdir(), "morpheus-sentry-cli-"));
      try {
        const githubPath = join(temp, "path");
        const githubEnv = join(temp, "env");
        // Use a local fixture digest on the success path so CI needs no upstream download.
        const run = installs ? script.replace(sentrySha256, fixtureSha256) : script;
        const result = spawnSync("/bin/bash", ["-c", sentryStubs + run], {
          encoding: "utf8",
          env: {
            PATH: "/usr/bin:/bin", ASCCLI_VERSION: step?.env?.ASCCLI_VERSION,
            INSTALL_SENTRY_CLI: enabled, TEST_PREINSTALLED: preinstalled, TEST_ARCH: "arm64",
            TEST_SENTRY_FIXTURE: sentryFixture, RUNNER_TEMP: temp,
            GITHUB_PATH: githubPath, GITHUB_ENV: githubEnv,
          },
        });
        expect(result.error).toBeUndefined();
        expect(result.status, result.stderr).toBe(status);
        const sentryFiles = readdirSync(temp).filter((file) => file.startsWith("sentry-cli"));
        if (installs) {
          expect(result.stdout).toContain(sentryUrl);
          expect(result.stdout).toContain("Sentry fixture --version");
          expect(sentryFiles).toEqual(["sentry-cli"]);
          expect(readFileSync(join(temp, "sentry-cli"), "utf8")).toBe(sentryFixture);
          expect(statSync(join(temp, "sentry-cli")).mode & 0o777).toBe(0o755);
        } else if (status === 1) {
          expect(result.stdout).toContain(sentryUrl);
          expect(result.stdout).toContain(": FAILED");
          expect(result.stdout).not.toContain("Sentry fixture --version");
          expect(sentryFiles).toEqual([expect.stringMatching(/^sentry-cli\./)]);
          expect(sentryFiles.map((file) => statSync(join(temp, file)).mode & 0o111)).toEqual([0]);
          expect(readdirSync(temp)).not.toContain("path");
        } else {
          expect(result.stdout).toBe("");
          expect(sentryFiles).toEqual([]);
        }
        if (status === 0) {
          expect(readFileSync(githubPath, "utf8")).toBe(temp + "\n");
          expect(readFileSync(githubEnv, "utf8")).toBe("OPENSSL_BINARY=/test/openssl/bin/openssl\n");
        }
      } finally {
        rmSync(temp, { recursive: true, force: true });
      }
    },
  );
}

it("imports modern and Apple-compatible PKCS#12 identities only with their password", () => {
  const script = readFileSync(
    new URL("../.github/actions/ios-testflight-upload/upload-testflight.sh", import.meta.url), "utf8",
  );
  const start = script.indexOf('"$OPENSSL_BINARY" pkcs12');
  const end = script.indexOf('"$OPENSSL_BINARY" pkcs12', start + 1);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  const directory = mkdtempSync(join(tmpdir(), "signing-import-"));
  try {
    const result = spawnSync("bash", ["-eu", "-c", `
      umask 077
      if [[ "$(uname)" == Darwin ]]; then
        if [[ -z "\${OPENSSL_BINARY:-}" ]]; then
          OPENSSL_BINARY="$(brew --prefix openssl@3)/bin/openssl"
          if [[ ! -x "$OPENSSL_BINARY" ]]; then OPENSSL_BINARY="$(brew --prefix openssl)/bin/openssl"; fi
        fi
      else
        OPENSSL_BINARY=openssl
      fi
      SIGNING_CERTIFICATE_PATH=fixture.p12
      SIGNING_IDENTITY_PEM_PATH=decoded.pem
      "$OPENSSL_BINARY" req -x509 -newkey rsa:2048 -nodes -subj /CN=Fixture -days 1 -keyout key -out cert
      "$OPENSSL_BINARY" x509 -in cert -outform DER -out expected
      "$OPENSSL_BINARY" pkey -in key -pubout -out public
      read_identity() {
        ${script.slice(start, end)}
      }
      for format in default legacy; do
        set --
        if [[ "$format" == legacy ]]; then set -- -legacy; fi
        "$OPENSSL_BINARY" pkcs12 -export "$@" -in cert -inkey key -out fixture.p12 -passout pass:fixture
        export IOS_DISTRIBUTION_P12_PASSWORD=incorrect
        if read_identity; then exit 20; fi
        export IOS_DISTRIBUTION_P12_PASSWORD=fixture
        read_identity
        "$OPENSSL_BINARY" x509 -in decoded.pem -outform DER -out actual
        "$OPENSSL_BINARY" pkey -in decoded.pem -pubout -out recovered
        cmp expected actual
        cmp public recovered
        rm decoded.pem
      done
    `], { cwd: directory, encoding: "utf8" });
    expect(result.status, result.stderr).toBe(0);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
