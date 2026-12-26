// Use a dedicated local catalogue so existing cases and review decisions stay intact.
process.env.BIS_PREVIEW = "1";
await import("./dev.mjs");
