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
  followUps: ReadonlyArray<FollowUp<Record<string, StockReview>>>;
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
  const enqueue = function <T>(work: (p: LLMProvider) => Promise<T>) {
    if (!provider) {
      provider = createOpenCodeLLMProvider(logger, {
        scheme: config.llmScheme === "https" ? "https" : "http",
        port: config.llmPort,
        hostname: config.llmHostname,
        password: config.llmPassword,
      });
    }

    const opened = provider;
    const result = queue.then(() => opened).then(work);
    queue = result
      .catch(() => undefined)
      .finally(() => {
        remaining -= 1;
        if (remaining <= 0) {
          opened
            .then((p) => p.close())
            .catch((e) => logger.error(e, "Failed closing LLM provider"));
        }
      });
    return result;
  };

  const followUps = reviewable.map(
    ([symbol, quoteText]): FollowUp<Record<string, StockReview>> =>
      (onProgress) =>
        enqueue((p) =>
          p.prompt(reviewPrompt(symbol), (text) =>
            onProgress({
              [symbol]: {
                error: undefined,
                review: `${quoteText}\n${text}\n${italic("Review in progress...")}`,
              },
            }),
          ),
        )
          .then((review) => ({
            [symbol]: {
              error: undefined,
              review: `${quoteText}\n${review || italic("Review unavailable.")}`,
            },
          }))
          .catch((e) => {
            logger.error(e, "Review failed", { symbol });
            return {
              [symbol]: {
                error: undefined,
                review: `${quoteText}\n${italic("Review unavailable.")}`,
              },
            };
          }),
  );

  return { initial, followUps };
};
