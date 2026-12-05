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
