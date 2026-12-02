const routes = ["teams-meeting-nudges", "teams-evening"];

async function trigger(route, baseUrl, secret) {
  const response = await fetch(new URL(`/api/cron/${route}`, baseUrl), {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}` },
    redirect: "error",
    signal: AbortSignal.timeout(225_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);

  const { status, reason, sent, skipped, failed } = await response.json();
  console.info(route, { status, reason, sent, skipped, failed });
  if (failed > 0) throw new Error(`${failed} delivery failures`);
}

async function main() {
  const baseUrl =
    process.env.BETTER_AUTH_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim();
  const secret = process.env.CRON_SECRET?.trim();
  if (!baseUrl || !secret) {
    throw new Error("The application URL and CRON_SECRET are required.");
  }

  const results = await Promise.allSettled(
    routes.map((route) => trigger(route, baseUrl, secret)),
  );
  for (const [index, result] of results.entries()) {
    if (result.status === "rejected") {
      console.error(routes[index], result.reason.message);
      process.exitCode = 1;
    }
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
