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
  if (content.split("").every((s) => s === prefix)) {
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
    .filter((s) => s.indexOf(prefix) === 0 && s.length > 1)
    .filter((s) => {
      // Has options, split up first then check symbol
      if (s.indexOf(":") > 0) {
        const splitUp = s.split(":");
        if (splitUp.length <= 0) {
          return false;
        }

        // A symbol cannot be numbers
        const symbol = s.split(":")[0];
        return !NUMBER_REGEX.test(symbol);
      } else {
        return !NUMBER_REGEX.test(s);
      }
    });

  if (filteredSymbols.some(hasInvalidOptions)) {
    return {
      ignore: false,
      ignoreReason: "",
      isHelpCommand: true,
      symbols: [],
    };
  }

  let ignore = false;
  let ignoreReason = "";

  if (!isHelpCommand) {
    // We saw a raw Money value like $7 or $100
    // We don't want to trigger in this case, we are expecting
    // things like $msft or $vti instead
    const isSymbolsAllMoney = symbols.every((s) => {
      // Must start with the prefix and be more than just the prefix string
      if (s.indexOf(prefix) === 0 && s.length > 1) {
        // Has options, split up first then check symbol
        if (s.indexOf(":") > 0) {
          const splitUp = s.split(":");
          if (splitUp.length <= 0) {
            return false;
          }

          // A symbol cannot be numbers
          const symbol = s.split(":")[0];
          return NUMBER_REGEX.test(symbol);
        } else {
          return NUMBER_REGEX.test(s);
        }
      }

      return false;
    });

    if (isSymbolsAllMoney) {
      ignore = true;
      ignoreReason = "Symbols all money.";
    }
  }

  return {
    ignore,
    ignoreReason,
    isHelpCommand: isHelpCommand || filteredSymbols.length < 0,
    symbols: filteredSymbols,
  };
};
