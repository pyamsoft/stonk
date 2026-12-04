import { Logger } from "../../bot/logger";
import { findQuotesForSymbols } from "./quote.ts";

export type StockReview = {
  review: string | undefined;
  error: string | undefined;
};

export const performCompanyReview = async function (
  logger: Logger,
  symbolList: ReadonlyArray<string>,
): Promise<Record<string, StockReview>> {
  if (symbolList.length <= 0) {
    return {};
  }

  logger.log("Perform review: ", {
    symbolList,
  });

  return findQuotesForSymbols(symbolList).then(async (results) => {
    const reviews: Record<string, StockReview> = {};

    for (const [symbol, quote] of Object.entries(results)) {
      if (quote.error) {
        reviews[symbol] = {
          review: undefined,
          error: quote.error,
        };
      } else {
        reviews[symbol] = {
          error: undefined,
          review: `REVIEW: ${quote.quote}`,
        };
      }
    }
    return reviews;
  });
};
