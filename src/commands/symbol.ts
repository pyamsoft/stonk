/*
 * Copyright 2026 pyamsoft
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at:
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { BotConfig } from "../config";

const NUMBER_REGEX = /\d/;

export const SYMBOL_OPTION_REC = "REC";
export const SYMBOL_OPTION_REVIEW = "REVIEW";
const SYMBOL_OPTIONS = [SYMBOL_OPTION_REC, SYMBOL_OPTION_REVIEW];

export const stripPrefix = function (prefix: string, s: string): string {
  let clean = s;
  while (prefix && clean.startsWith(prefix)) {
    clean = clean.substring(prefix.length);
  }
  return clean;
};

// Quotes start with the prefix only once, a double prefix is a lookup
export const isQuoteToken = function (prefix: string, s: string): boolean {
  const rest = s.substring(prefix.length);
  return s.startsWith(prefix) && !!rest && !rest.startsWith(prefix);
};

export const isLookupToken = function (prefix: string, s: string): boolean {
  const doubled = `${prefix}${prefix}`;
  const rest = s.substring(doubled.length);
  return s.startsWith(doubled) && !!rest && !rest.startsWith(prefix);
};

const hasInvalidOptions = function (s: string): boolean {
  const indexOfOptionsStart = s.indexOf(":");
  if (indexOfOptionsStart <= -1) {
    return false;
  }

  return s
    .substring(indexOfOptionsStart + 1)
    .split(",")
    .some((o) => !SYMBOL_OPTIONS.includes(o.trim().toUpperCase()));
};

export interface SymbolCommand {
  isHelpCommand: boolean;
  symbols: ReadonlyArray<string>;
  ignore: boolean;
  ignoreReason: string;
}

const stringContentToArray = function (
  config: BotConfig,
  sliceOut: number,
  content: string,
): Omit<SymbolCommand, "ignore" | "ignoreReason"> {
  const { prefix } = config;
  // This is just the prefix
  if (content.split(prefix).every((s) => s === "")) {
    return {
      isHelpCommand: true,
      symbols: [],
    };
  }

  // Here we separate our "command" name, and our "arguments" for the command.
  // e.g. if we have the message "+say Is this the real life?" , we'll get the following:
  // symbol = say
  // args = ["Is", "this", "the", "real", "life?"]
  const args = content.slice(sliceOut).trim().split(/\s+/g);
  const symbol = args.shift();

  // This is just plain ${prefix}, this is no longer a valid command
  if (symbol === prefix) {
    return {
      isHelpCommand: true,
      symbols: [],
    };
  }

  return {
    isHelpCommand: false,
    symbols: [...(symbol ? [symbol] : []), ...args],
  };
};

export const stringContentToSymbolList = function (
  config: BotConfig,
  content: string,
): SymbolCommand {
  const { prefix } = config;

  const { isHelpCommand, symbols } = stringContentToArray(config, 0, content);

  const filteredSymbols = symbols
    // Must start with the prefix and be more than just the prefix string
    .filter((s) => s.startsWith(prefix) && s.length > prefix.length)
    // A symbol cannot be numbers
    .filter((s) => !NUMBER_REGEX.test(stripPrefix(prefix, s).split(":")[0]));

  if (filteredSymbols.some(hasInvalidOptions)) {
    return {
      ignore: false,
      ignoreReason: "",
      isHelpCommand: true,
      symbols: [],
    };
  }

  // Messages like "$7" or "$100 bucks" mention money, not symbols like $msft or $vti
  const hasNoSymbols = !isHelpCommand && filteredSymbols.length <= 0;

  return {
    ignore: hasNoSymbols,
    ignoreReason: hasNoSymbols ? "No symbols." : "",
    isHelpCommand,
    symbols: filteredSymbols,
  };
};
