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

import { recommendApi } from "../../yahoo/recommend";
import { findQuotesForSymbols } from "./quote";
import { bold } from "../../bot/discord/format";

export type StockRecommendation = {
  recommendation: string | undefined;
  error: string | undefined;
};

export const lookupRecommendations = async function (
  symbolList: ReadonlyArray<string>,
): Promise<Record<string, StockRecommendation>> {
  if (symbolList.length <= 0) {
    return {};
  }

  return recommendApi(symbolList).then(async (results) => {
    const errors: Record<string, string> = {};
    const symbolResolvers = [];
    for (const res of results.data) {
      if (res.recommendations.length > 0) {
        symbolResolvers.push(
          findQuotesForSymbols(res.recommendations).then((results) => {
            // Pair the recs with the symbol
            return {
              symbol: res.symbol,
              recs: results,
            };
          }),
        );
      } else if (res.error) {
        errors[res.symbol] = res.error;
      } else {
        errors[res.symbol] = `Unable to get recommendation: ${res.symbol}`;
      }
    }

    return Promise.all(symbolResolvers).then((results) => {
      const quotes: Record<string, StockRecommendation> = {};

      // For lookup
      for (const pairing of results) {
        // The symbol found these recs
        const { symbol, recs } = pairing;
        for (const recSymbol of Object.keys(recs)) {
          // For rec symbol, attach OG, like MSFT found rec AAPL
          const quote = recs[recSymbol];
          if (quote.error) {
            quotes[recSymbol] = {
              recommendation: undefined,
              error: quote.error,
            };
          } else {
            const messageSymbol = `${bold(symbol)} recommends similar ticker =>`;
            quotes[recSymbol] = {
              error: undefined,
              recommendation: `${messageSymbol}${quote.quote}`,
            };
          }
        }
      }

      // Then, for any lookup errors, replace the text with the error text
      for (const key of Object.keys(errors)) {
        quotes[key] = {
          recommendation: undefined,
          error: errors[key],
        };
      }

      return quotes;
    });
  });
};
