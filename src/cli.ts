import { parseArgs } from "node:util";
import { inspectJWT, decodeJWT } from "./index.js";
import fs from "fs";
import path from "path";

function pkgVersion(): string {
  try {
    return JSON.parse(fs.readFileSync(path.join(path.dirname(fs.realpathSync(process.argv[1])), "..", "package.json"), "utf-8")).version;
  } catch {
    return "0.0.0";
  }
}

const HELP = `Usage: jwt-term [options] [token]

High-fidelity inline terminal JWT inspector, decoder, signature verifier, and expiry countdown timer.

Arguments:
  token                  JWT token string or file path

Options:
  -v, --version          Output current version
  -h, --help             display help for command
  -s, --secret <secret>  Secret key for HMAC (HS256, HS384, HS512) verification
  -k, --key <path-or-pem>
                         Public key path or PEM string for RSA/ECDSA verification
  -c, --claim <claim>    Extract only a specific claim value (e.g. sub, email, roles)
  -j, --json             Output parsed token as JSON
  -w, --watch            Live watch & countdown mode`;

async function readStdin(): Promise<string> {
  return new Promise((resolve) => {
    let data = "";
    if (process.stdin.isTTY) {
      resolve("");
      return;
    }

    process.stdin.setEncoding("utf-8");
    process.stdin.on("data", (chunk) => {
      data += chunk;
    });
    process.stdin.on("end", () => {
      resolve(data.trim());
    });
    setTimeout(() => {
      if (!data) resolve("");
    }, 100);
  });
}

async function runWatchMode(rawToken: string, options: any) {
  const render = () => {
    console.clear();
    const output = inspectJWT(rawToken, options);
    console.log(output);
    console.log("\n\x1b[2mPress Ctrl+C to exit watch mode...\x1b[0m");
  };

  render();
  const timer = setInterval(render, 1000);
  process.on("SIGINT", () => {
    clearInterval(timer);
    process.exit(0);
  });
}

async function main() {
  let parsed: ReturnType<typeof parseArgs>;
  try {
    parsed = parseArgs({
      args: process.argv.slice(2),
      allowPositionals: true,
      options: {
        version: { type: "boolean", short: "v" },
        help: { type: "boolean", short: "h" },
        secret: { type: "string", short: "s" },
        key: { type: "string", short: "k" },
        claim: { type: "string", short: "c" },
        json: { type: "boolean", short: "j" },
        watch: { type: "boolean", short: "w" },
      },
    });
  } catch (err: any) {
    console.error(`error: ${err.message}`);
    console.error(`\n${HELP}`);
    process.exit(1);
  }
  const values: any = parsed!.values;
  const positionals = parsed!.positionals;

  if (values.version) {
    console.log(pkgVersion());
    return;
  }
  if (values.help) {
    console.log(HELP);
    return;
  }

  const tokenArg = positionals[0] as string | undefined;
  const options = { secret: values.secret, key: values.key, claim: values.claim, json: values.json, watch: values.watch };

  try {
    let rawToken = "";

    if (tokenArg) {
      if (fs.existsSync(tokenArg)) {
        rawToken = fs.readFileSync(tokenArg, "utf-8").trim();
      } else {
        rawToken = tokenArg.trim();
      }
    } else {
      rawToken = await readStdin();
    }

    if (!rawToken) {
      console.log(HELP);
      process.exit(1);
    }

    // Clean quotes or Bearer prefix
    rawToken = rawToken.replace(/^["']|["']$/g, "").replace(/^Bearer\s+/i, "");

    let publicKey = options.key;
    if (publicKey && fs.existsSync(publicKey)) {
      publicKey = fs.readFileSync(publicKey, "utf-8");
    }

    if (options.watch) {
      await runWatchMode(rawToken, {
        secret: options.secret,
        publicKey,
        claim: options.claim,
        json: options.json,
      });
      return;
    }

    const output = inspectJWT(rawToken, {
      secret: options.secret,
      publicKey,
      claim: options.claim,
      json: options.json,
    });

    console.log(output);
  } catch (err: any) {
    console.error(`\x1b[31mError: ${err.message || err}\x1b[0m`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
