// Loaded only in the disposable built-CLI check. Forward each write to the real
// terminal so the menu, color depth and stream eligibility behave normally.
const { appendFileSync } = require("node:fs");
for (const stream of [process.stdout, process.stderr]) {
  const write = stream.write.bind(stream);
  stream.write = (chunk, ...args) => {
    appendFileSync(process.env.GHOSTTY_SPIKE_OUTPUT, chunk);
    return write(chunk, ...args);
  };
}
