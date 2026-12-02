export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.TOROB_WEBHOOK_TOKEN) {
    const { startTorobWorker } = await import("./lib/torob-worker");
    startTorobWorker(process.env.TOROB_WEBHOOK_TOKEN);
  }
}
