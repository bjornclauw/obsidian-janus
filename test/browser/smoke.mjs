// Quick lifecycle smoke check. The full matrix lives in run.mjs.
process.env.VARIANTS ||= "atomic";
process.env.ONLY ||= "resize,menuOpenDuringSave,stateDuringSave";
await import("./run.mjs");
