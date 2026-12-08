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

import { lookupApi } from "../../yahoo/lookup";
import { StockQuote } from "./quote";

export const lookupSymbolForName = function (
  queryList: ReadonlyArray<string>,
  process: (
    symbols: ReadonlyArray<string>,
  ) => Promise<Record<string, StockQuote>>,
): Promise<Record<string, StockQuote>> {
  const apiList = queryList.map((q) => lookupApi(q));
  return Promise.all(apiList).then((results) => {
    const errors: Record<string, string> = {};
    const symbols: string[] = [];
    for (const res of results) {
      if (!!res.symbol && !!res.symbol.trim()) {
        symbols.push(res.symbol.toUpperCase());
      } else if (res.error) {
        errors[res.query] = res.error;
      } else {
        errors[res.query] = `Unable to lookup ticker: ${res.query}`;
      }
    }

    return process(symbols).then((quotes) => {
      for (const key of Object.keys(errors)) {
        const err = errors[key];
        if (err) {
          quotes[key] = {
            quote: undefined,
            error: err,
          };
        }
      }

      return quotes;
    });
  });
};
