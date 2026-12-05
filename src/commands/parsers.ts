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

import { StockQuote } from "./work/quote";
import { StockRecommendation } from "./work/recommend";
import { StockReview } from "./work/review";

export const parseMixedResultToSendableMessage = function (
  symbols: readonly string[],
  results: Record<string, StockQuote | StockRecommendation | StockReview>,
): Record<string, string> {
  // Order by input order when possible
  const used = new Set<string>();
  const allResults: Record<string, string> = {};

  const pushResult = function (symbol: string, result: string) {
    allResults[symbol] = result;
    used.add(symbol);
  };

  const trackResult = function (symbol: string) {
    const result = results[symbol];
    if (!result) {
      return;
    }

    if (result.error) {
      pushResult(symbol, result.error);
      return;
    }

    const maybeQuote = result as StockQuote;
    if (maybeQuote.quote) {
      pushResult(symbol, maybeQuote.quote);
      return;
    }

    const maybeRec = result as StockRecommendation;
    if (maybeRec.recommendation) {
      pushResult(symbol, maybeRec.recommendation);
      return;
    }

    const maybeReview = result as StockReview;
    if (maybeReview.review) {
      pushResult(symbol, maybeReview.review);
      return;
    }
  };

  // Once to use everything in order
  for (const symbol of symbols) {
    trackResult(symbol);
  }

  // Again to add any "unused"
  for (const symbol of Object.keys(results)) {
    if (!used.has(symbol)) {
      trackResult(symbol);
    }
  }

  return allResults;
};
