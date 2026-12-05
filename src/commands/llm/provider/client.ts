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

import { Logger } from "../../../bot/logger";
import { LLMProvider } from "./provider";
import { LLMProviderOptions } from "./options";

export const newNoOpLLMProvider = function (logger: Logger): LLMProvider {
  return Object.freeze({
    close: async function () {},
    prompt: async function (prompt: string) {
      logger.log("Discard no-op prompt: ", prompt);
      return "";
    },
  } satisfies LLMProvider);
};

export const validateClientOptions = function (
  logger: Logger,
  options: LLMProviderOptions,
): boolean {
  const { scheme, hostname, password, port } = options;
  if (port <= 1024 || port > 65535) {
    logger.warn(`Invalid port ${port}. Must be >1024 and <65535`);
    return false;
  }

  if (scheme !== "http" && scheme !== "https") {
    logger.warn(`Invalid scheme ${scheme}. Must be http or https`);
    return false;
  }

  if (!hostname.trim()) {
    logger.warn(`Empty hostname ${hostname}`);
    return false;
  }

  if (!password.trim()) {
    logger.warn(`Empty hostname ${password}`);
    return false;
  }

  return true;
};
