import { isMacPlatform } from "@t3tools/shared/keybindings";
import { isElectron } from "./env";

export function hasMacChatShortcuts() {
  return isElectron && isMacPlatform(navigator.platform);
}

const modifiers = { AltRight: "⌥", MetaRight: "⌘" };
const keys = { ArrowDown: "↓", Quote: "'" };

function rightShortcut(modifier: keyof typeof modifiers, code: keyof typeof keys) {
  return { modifier, code, label: `Right ${modifiers[modifier]}${keys[code]}` };
}

export const readAloudShortcut = rightShortcut("AltRight", "ArrowDown");
export const scrollToEndShortcut = rightShortcut("MetaRight", "Quote");
