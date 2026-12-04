// Relevant color slots from Windows Terminal defaults.json at 5f7dc283013152f89bfb76950515c33f45157ad7.
const darkProfiles = {
  Campbell: { background: "0c0c0c", brightWhite: "f2f2f2", yellow: "c19c00", cyan: "3a96dd" },
  "One Half Dark": {
    background: "282c34",
    brightWhite: "dcdfe4",
    yellow: "e5c07b",
    cyan: "56b6c2",
  },
  "Solarized Dark": {
    background: "002b36",
    brightWhite: "fdf6e3",
    yellow: "b58900",
    cyan: "2aa198",
    brightRed: "cb4b16",
    brightYellow: "657b83",
  },
  "Tango Dark": { background: "000000", brightWhite: "eeeeec", yellow: "c4a000", cyan: "06989a" },
};

const lightProfiles = {
  "One Half Light": {
    background: "fafafa",
    black: "383a42",
    brightBlack: "4f525d",
    brightWhite: "ffffff",
    blue: "0184bc",
    yellow: "c18301",
    cyan: "0997b3",
  },
  "Solarized Light": {
    background: "fdf6e3",
    black: "002b36",
    brightBlack: "073642",
    brightWhite: "fdf6e3",
    blue: "268bd2",
    yellow: "b58900",
    cyan: "2aa198",
  },
  "Tango Light": {
    background: "ffffff",
    black: "000000",
    brightBlack: "555753",
    brightWhite: "eeeeec",
    blue: "3465a4",
    yellow: "c4a000",
    cyan: "06989a",
  },
  "VSCode Light Modern": {
    background: "ffffff",
    black: "000000",
    brightBlack: "666666",
    brightWhite: "a5a5a5",
    blue: "0451a5",
    yellow: "949800",
    cyan: "0598bc",
  },
};

function luminance(hex) {
  const [red, green, blue] = [0, 2, 4].map((index) => {
    const channel = Number.parseInt(hex.slice(index, index + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(profile, foreground, background = "background") {
  const text = luminance(profile[foreground]);
  const fill = luminance(profile[background]);
  return (Math.max(text, fill) + 0.05) / (Math.min(text, fill) + 0.05);
}

export function checkContrast() {
  const dark = Object.values(darkProfiles);
  const light = Object.values(lightProfiles);
  const solarized = darkProfiles["Solarized Dark"];
  const formerBadge = light.map((profile) => contrast(profile, "blue", "brightWhite"));
  const results = {
    "Dark diagnostic minimum": Math.min(
      ...dark.flatMap((profile) =>
        ["brightWhite", "yellow", "cyan"].map((slot) => contrast(profile, slot)),
      ),
    ),
    "Light diagnostic minimum": Math.min(
      ...light.flatMap((profile) =>
        ["black", "brightBlack"].map((slot) => contrast(profile, slot)),
      ),
    ),
    "Former ANSI Light badge minimum": Math.min(
      ...light.map((profile) => contrast(profile, "black", "brightWhite")),
    ),
    "Former blue badge range": [Math.min(...formerBadge), Math.max(...formerBadge)],
    "Light standard yellow maximum": Math.max(
      ...light.map((profile) => contrast(profile, "yellow")),
    ),
    "Light standard cyan maximum": Math.max(...light.map((profile) => contrast(profile, "cyan"))),
    "Solarized Dark bright red": contrast(solarized, "brightRed"),
    "Solarized Dark yellow and bright yellow": [
      contrast(solarized, "yellow"),
      contrast(solarized, "brightYellow"),
    ],
  };
  for (const [label, result] of Object.entries(results)) {
    console.log(
      label +
        ": " +
        [result]
          .flat()
          .map((ratio) => ratio.toFixed(2) + ":1")
          .join(" / "),
    );
  }
}
