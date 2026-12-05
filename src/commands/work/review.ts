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

import { Logger } from "../../bot/logger";
import { findQuotesForSymbols } from "./quote";
import { createOpenCodeLLMProvider } from "../llm/opencode/client";
import { BotConfig } from "../../config";
import { italic } from "../../bot/discord/format";
import { FollowUp } from "../../bot/message/MessageHandler";
import { LLMProvider } from "../llm/provider/provider";

export type StockReview = {
  review: string | undefined;
  error: string | undefined;
};

export type CompanyReviews = {
  initial: Record<string, StockReview>;
  followUps: ReadonlyArray<FollowUp>;
};

const reviewPrompt = function (symbol: string): string {
  return `You are a Stock Analysis Expert.

You are performing due diligence on the related stock ticker: ${symbol}
You are allowed to use the Internet to fetch live data.
No pricing quote is needed.

No pleasantries, get to the point.
Do not ask any follow up questions.
Max of 1000 characters.
`;
};

export const performCompanyReview = async function (
  logger: Logger,
  config: BotConfig,
  symbolList: ReadonlyArray<string>,
): Promise<CompanyReviews> {
  if (symbolList.length <= 0) {
    return { initial: {}, followUps: [] };
  }

  logger.log("Perform review: ", {
    symbolList,
  });

  const quotes = await findQuotesForSymbols(symbolList);

  const initial: Record<string, StockReview> = {};
  const reviewable: [string, string][] = [];
  for (const [symbol, quote] of Object.entries(quotes)) {
    if (quote.error || !quote.quote) {
      initial[symbol] = {
        review: undefined,
        error: quote.error,
      };
    } else {
      initial[symbol] = {
        error: undefined,
        review: `${quote.quote}\n${italic("Review pending...")}`,
      };
      reviewable.push([symbol, quote.quote]);
    }
  }

  if (reviewable.length <= 0) {
    return { initial, followUps: [] };
  }

  let provider: Promise<LLMProvider> | undefined = undefined;
  let queue: Promise<unknown> = Promise.resolve();
  let remaining = reviewable.length;

  // Reviews share one OpenCode session, so they run one after another
  const enqueue = function <T>(work: (llm: LLMProvider) => Promise<T>) {
    if (config.llmDisable) {
      logger.warn("LLM usage disabled");
    } else {
      if (!provider) {
        provider = createOpenCodeLLMProvider(logger, {
          scheme: config.llmScheme === "https" ? "https" : "http",
          port: config.llmPort,
          hostname: config.llmHostname,
          password: config.llmPassword,
        });
      }
    }

    const opened = provider;
    const result = queue
      .then(() => opened)
      .then((llm) => {
        if (!llm) {
          // No LLM available
          return undefined;
        }

        return work(llm);
      });
    queue = result
      .catch((e) => {
        logger.error(e, "Error during LLM processing queue");

        // Swallow and continue
        return undefined;
      })
      .finally(() => {
        remaining -= 1;
        if (remaining <= 0 && opened) {
          opened
            .then((llm) => llm.close())
            .catch((e) => logger.error(e, "Failed closing LLM provider"));
        }
      });
    return result;
  };

  const followUps = reviewable.map(([symbol, quoteText]): FollowUp => {
    return {
      handle: (onProgress) =>
        enqueue((llm) => {
          const opencodePrompt = reviewPrompt(symbol);

          return llm.prompt(opencodePrompt, {
            onText: (fullText) => {
              onProgress({
                [symbol]: `${quoteText}\n${fullText}\n${italic("Review in progress...")}`,
              });
            },
          });
        })
          .then((review) => {
            return {
              [symbol]: `${quoteText}\n${review || italic("Review unavailable.")}`,
            };
          })
          .catch((e) => {
            logger.error(e, "Review failed", { symbol });
            return {
              [symbol]: `${quoteText}\n${italic("Review unavailable.")}`,
            };
          }),
    };
  });

  return { initial, followUps };
};
