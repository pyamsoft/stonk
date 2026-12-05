import { Logger } from "../../bot/logger";
import { findQuotesForSymbols } from "./quote.ts";
import { createOpenCodeLLMProvider } from "../llm/opencode/client.ts";
import { BotConfig } from "../../config.ts";

export type StockReview = {
  review: string | undefined;
  error: string | undefined;
};

export const performCompanyReview = async function (
  logger: Logger,
  config: BotConfig,
  symbolList: ReadonlyArray<string>,
): Promise<Record<string, StockReview>> {
  if (symbolList.length <= 0) {
    return {};
  }

  logger.log("Perform review: ", {
    symbolList,
  });

  const provider = await createOpenCodeLLMProvider(logger, {
    scheme: config.llmScheme || "http",
    port: config.llmPort,
    hostname: config.llmHostname,
    password: config.llmPassword,
  });

  return findQuotesForSymbols(symbolList)
    .then(async (results) => {
      const reviews: Record<string, StockReview> = {};

      for (const [symbol, quote] of Object.entries(results)) {
        if (quote.error) {
          reviews[symbol] = {
            review: undefined,
            error: quote.error,
          };
        } else {
          // TODO(Peter): Send the quote immediately and a placeholder message
          //              Then later update with the review.
          const review = await provider.prompt(
            `You are a Stock Analysis Expert.

You are performing due diligence on the related stock ticker: ${symbol}
You are allowed to use the Internet to fetch live data.
No pricing quote is needed.

No pleasantries, get to the point.
Do not ask any follow up questions.
Max of 1000 characters.
`,
          );

          const reviewResponse = review ? `\n${review}` : "";

          reviews[symbol] = {
            error: undefined,
            review: quote.quote + reviewResponse,
          };
        }
      }
      return reviews;
    })
    .finally(() => {
      void provider.close();
    });
};
