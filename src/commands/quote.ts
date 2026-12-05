/*
 * Copyright 2024 pyamsoft
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {
  FollowUp,
  MessageHandler,
  messageHandlerError,
  messageHandlerOutput,
} from "../bot/message/MessageHandler";
import { newLogger } from "../bot/logger";
import { BotConfig } from "../config";
import { SymbolCommand } from "./symbol";
import { findQuotesForSymbols } from "./work/quote";
import { lookupRecommendations } from "./work/recommend";
import { performCompanyReview, StockReview } from "./work/review";
import { parseMixedResultToSendableMessage } from "./parsers";

const TAG = "QuoteHandler";
const logger = newLogger(TAG);

type ExtendedSymbols = {
  recs: ReadonlyArray<string>;
  reviews: ReadonlyArray<string>;
};

const evaluateOption = function (
  justSymbol: string,
  options: readonly string[],
  set: Set<string>,
  option: string,
) {
  if (options.includes(option)) {
    set.add(justSymbol.trim());
  }
};

const parseExtendedSymbols = function (
  quoteSymbols: ReadonlyArray<string>,
): Readonly<ExtendedSymbols> {
  const recs = new Set<string>();
  const reviews = new Set<string>();

  for (const symbol of quoteSymbols) {
    const indexOfOptionsStart = symbol.indexOf(":");

    // Ignore "plain" symbols
    if (indexOfOptionsStart <= -1) {
      continue;
    }

    const justSymbol = symbol.substring(0, indexOfOptionsStart);
    const options = symbol.substring(indexOfOptionsStart + 1).split(",");
    evaluateOption(justSymbol, options, recs, "REC");
    evaluateOption(justSymbol, options, reviews, "REVIEW");
  }

  return {
    recs: [...recs],
    reviews: [...reviews],
  };
};

export const QuoteHandler: MessageHandler = {
  tag: TAG,

  handle: function (
    config: BotConfig,
    command: {
      currentCommand: SymbolCommand;
      oldCommand?: SymbolCommand;
    },
  ) {
    // Do not handle help
    const { currentCommand } = command;
    if (currentCommand.isHelpCommand) {
      return;
    }

    const { prefix } = config;
    const { symbols } = currentCommand;

    const quoteSymbols = symbols
      .filter((s) => {
        // Quote lookups start with the prefix only once, a double prefix is a lookup
        return s[0] === prefix && !!s[1] && s[1] !== prefix;
      })
      // Remove spaces
      .map((s) => s.trim())
      // Uppercase
      .map((s) => s.toUpperCase())
      // Remove PREFIX
      .map((s) => {
        let cleanSymbol = s;
        while (cleanSymbol.startsWith(prefix)) {
          cleanSymbol = cleanSymbol.substring(1);
        }
        return cleanSymbol;
      });

    // No quotes, don't handle
    if (quoteSymbols.length <= 0) {
      return;
    }

    // "Plain" symbols like $MSFT or $AAPL are handled here, but the presence of ":" means the
    // symbol is running in an extended option mode.
    //
    // Thus, it should be handled by an Extended handler
    //
    // Process as a set to de-dupe
    const extendedSymbols = parseExtendedSymbols(quoteSymbols);

    // A review already includes the quote, so $MSFT $MSFT:review is one MSFT output
    const plainSymbols = new Set(
      quoteSymbols.filter(
        (s) => !s.includes(":") && !extendedSymbols.reviews.includes(s),
      ),
    );

    const orderedSymbols = [
      ...new Set(quoteSymbols.map((s) => s.split(":")[0])),
    ];

    logger.log("Handle quote message", {
      command: currentCommand,
      rawSymbols: quoteSymbols,
      plainSymbols,
      extendedSymbols,
    });

    // Promise.all as we prepare for the future when we can handle multiple lookup types all at once
    return Promise.all([
      findQuotesForSymbols([...plainSymbols]),
      lookupRecommendations(extendedSymbols.recs),
      performCompanyReview(logger, config, extendedSymbols.reviews),
    ])
      .then(([quoteResults, recResults, reviewResults]) => {
        const combinedResults = {
          ...recResults,
          // Override with direct requests
          ...quoteResults,
          ...reviewResults.initial,
        };

        const parsed = parseMixedResultToSendableMessage(
          orderedSymbols,
          combinedResults,
        );

        const toMessages = (r: Record<string, StockReview>) =>
          parseMixedResultToSendableMessage(orderedSymbols, r);

        const followUps = reviewResults.followUps.map(
          (followUp): FollowUp =>
            (onProgress) =>
              followUp((r) => onProgress(toMessages(r))).then(toMessages),
        );

        return messageHandlerOutput(parsed, followUps);
      })
      .catch((e) => {
        logger.error(e, "Error getting quotes");
        return messageHandlerError(e, {
          ERROR: `${e.code} ${e.message} ${e.response?.data}`,
        });
      });
  },
};
