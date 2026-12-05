import { expect, test } from "bun:test";
import { fixedProfileTheme } from "../../../src/cli/doctor/iterm-profile";

function profile(name: string, value: number, options = "", colorSpace = "sRGB") {
  return `<dict>
    <key>Name</key><string>${name}</string>
    <key>Background Color</key><dict>
      <key>Color Space</key><string>${colorSpace}</string>
      <key>Red Component</key><real>${value}</real>
      <key>Green Component</key><real>${value}</real>
      <key>Blue Component</key><real>${value}</real>
    </dict>${options}
  </dict>`;
}

function preferences(profiles: string, settings = "") {
  return `<plist version="1.0">
    <dict>${settings}<key>New Bookmarks</key>
      <array>${profiles}</array>
    </dict>
  </plist>`;
}

test("selects the exact saved iTerm2 profile and uses sRGB at source precision", () => {
  const xml = preferences(profile("Name", 117 / 255) + profile(" Name ", 118 / 255));
  expect(fixedProfileTheme(xml, "Name")).toBe("dark");
  expect(fixedProfileTheme(xml, " Name ")).toBe("light");
  expect(fixedProfileTheme(xml, "missing")).toBeUndefined();
});

test("declines ambiguous profiles, unresolved variants and unsupported settings", () => {
  const light = profile("day", 1);
  for (const xml of [
    preferences(light + profile("day", 0)),
    preferences(profile("day", 0, "<key>Use Separate Colors for Light and Dark Mode</key><true/>")),
    preferences(profile("day", 1.5)),
    preferences(profile("day", 0.46, "", "Calibrated")),
    preferences(light, "<key>LoadPrefsFromCustomFolder</key><true/>"),
    preferences(light, "<key>DynamicProfilesPath</key><string>/custom</string>"),
  ])
    expect(fixedProfileTheme(xml, "day")).toBeUndefined();
});
