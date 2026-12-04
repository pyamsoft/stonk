import { Logger } from "../../bot/logger";
import { findQuotesForSymbols } from "./quote.ts";

export type StockReview = Record<string, string>;

export const performCompanyReview = async function (
  logger: Logger,
  symbolList: ReadonlyArray<string>,
): Promise<StockReview> {
  if (symbolList.length <= 0) {
    return {};
  }

  logger.log("Perform review: ", {
    symbolList,
  });

  return findQuotesForSymbols(symbolList).then(async (results) => {
    logger.log("stoink!: ", results)
    return results;
  });
};
