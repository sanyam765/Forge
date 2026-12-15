const crypto = require("crypto");
const Task = require("../models/task.model");

function parsePullRequestUrl(rawUrl) {
  const clean = String(rawUrl || "").trim();
  const match = clean.match(
    /^https?:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/pull\/(\d+)(?:\/.*)?$/i
  );
  if (!match) return null;
  return {
    owner: match[1],
    repo: match[2],
    prNumber: Number(match[3]),
    url: `https://github.com/${match[1]}/${match[2]}/pull/${match[3]}`,
  };
}

function buildGithubAppJwt() {
  const appId = process.env.GITHUB_APP_ID;
  const privateKey = process.env.GITHUB_APP_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!appId || !privateKey) return null;

  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({ iat: now - 30, exp: now + 540, iss: appId })
  ).toString("base64url");
  const signingInput = `${header}.${payload}`;
  const sig = crypto.sign("RSA-SHA256", Buffer.from(signingInput), privateKey).toString("base64url");
  return `${signingInput}.${sig}`;
}

async function fetchGithubPrAndChecks({ owner, repo, prNumber }) {
  const token = process.env.GITHUB_TOKEN || process.env.GITHUB_ACCESS_TOKEN;
  if (!token) {
    return null;
  }

  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "Forge-Collab-App",
    Authorization: `Bearer ${token}`,
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const prRes = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/pulls/${prNumber}`,
      { headers, signal: controller.signal }
    );
    if (!prRes.ok) return null;
    const pr = await prRes.json();
    const headSha = pr.head?.sha || "";
    let ciStatus = "PENDING";
    let checkName = "";
    let ciRunUrl = "";

    if (headSha) {
      const checksRes = await fetch(
        `https://api.github.com/repos/${owner}/${repo}/commits/${headSha}/check-runs`,
        { headers, signal: controller.signal }
      );
      if (checksRes.ok) {
        const checksData = await checksRes.json();
        const runs = Array.isArray(checksData.check_runs) ? checksData.check_runs : [];
        if (runs.length > 0) {
          const failed = runs.find((r) =>
            ["failure", "timed_out", "cancelled", "action_required"].includes(r.conclusion)
          );
          const allPassed = runs.every((r) => r.status === "completed" && r.conclusion === "success");
          ciStatus = failed ? "FAILED" : allPassed ? "PASSED" : "PENDING";
          checkName = runs[0].name || "";
          ciRunUrl = runs[0].html_url || "";
        }
      }
    }

    return {
      title: pr.title || "",
      commitSha: headSha,
      authorLogin: pr.user?.login || "",
      ciStatus,
      checkName,
      ciRunUrl,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function verifyGithubWebhookSignature(rawBodyBuffer, signatureHeader) {
  const secret = process.env.GITHUB_WEBHOOK_SECRET;
  if (!secret || !signatureHeader || !rawBodyBuffer) return false;

  const expected =
    "sha256=" + crypto.createHmac("sha256", secret).update(rawBodyBuffer).digest("hex");
  const expectedBuf = Buffer.from(expected, "utf8");
  const actualBuf = Buffer.from(String(signatureHeader), "utf8");
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

async function processGithubWebhookEvent(eventName, payload) {
  if (eventName === "check_run" && payload?.check_run) {
    const run = payload.check_run;
    const sha = run.head_sha;
    if (!sha) return { updated: 0 };

    const status =
      run.conclusion === "success"
        ? "PASSED"
        : ["failure", "timed_out", "cancelled", "action_required"].includes(run.conclusion)
        ? "FAILED"
        : "PENDING";

    const res = await Task.updateMany(
      { "prLink.commitSha": sha },
      {
        $set: {
          "prLink.ciStatus": status,
          testResult: {
            status,
            summary: `${run.name || "CI Check"}: ${run.conclusion || run.status || status}`,
            ciRunUrl: run.html_url || "",
            checkName: run.name || "",
          },
        },
      }
    );
    return { updated: res.modifiedCount || 0, status };
  }

  if (eventName === "pull_request" && payload?.pull_request) {
    const pr = payload.pull_request;
    const sha = pr.head?.sha;
    if (!pr.html_url || !sha) return { updated: 0 };
    const res = await Task.updateMany(
      { "prLink.url": pr.html_url },
      {
        $set: {
          "prLink.commitSha": sha,
          "prLink.title": pr.title || "",
        },
      }
    );
    return { updated: res.modifiedCount || 0 };
  }

  return { updated: 0 };
}

module.exports = {
  parsePullRequestUrl,
  buildGithubAppJwt,
  fetchGithubPrAndChecks,
  verifyGithubWebhookSignature,
  processGithubWebhookEvent,
};
