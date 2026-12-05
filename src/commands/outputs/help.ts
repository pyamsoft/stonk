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

import packageJson from "../../../package.json" with { type: "json" };
import { BotConfig } from "../../config";
import { codeBlock } from "../../bot/discord/format";

export const outputHelpText = function (config: BotConfig): string {
  const { prefix } = config;

  const symbol = function (text: string): string {
    return `${prefix}${text}`;
  };

  const lookup = function (text: string): string {
    return `${prefix}${prefix}${text}`;
  };

  return codeBlock(`
Beep Boop. (${packageJson.version})

[COMMANDS]
${symbol("                       This help")}
${lookup("                      This help")}
${symbol("SYMBOL...              Price quote for <SYMBOL>")}
${lookup("QUERY...              Price quote for <QUERY>")}
${symbol("SYMBOL:rec...          Quotes for similar stocks for <SYMBOL>")}
${symbol("SYMBOL:review...       AI powered review of <SYMBOL>")}

[EXAMPLE]

${symbol("MSFT                   Gets price quote for MSFT")}
${symbol(`MSFT ${symbol("AAPL")}             Gets price quote for MSFT and AAPL`)}

${lookup("Apple                 Lookup symbol for 'Apple' and get price quote.")}
${lookup(
  `Apple ${lookup("Microsoft")}     Lookup symbol for 'Apple' and 'Microsoft' and
                        get respective price quote.`,
)}

${symbol("AMD:rec                Get recommended stocks similar to 'AMD'")}
${symbol("GOOGL:review           AI powered review of 'GOOGL'")}
`);
};
