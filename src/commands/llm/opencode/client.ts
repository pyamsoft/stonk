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

import { tmpdir } from "node:os";

import {
  OpenCode,
  SessionExecutionFailed,
  SessionExecutionInterrupted,
  SessionExecutionStarted,
  SessionExecutionSucceeded,
  SessionTextDelta,
  V2EventServerConnected,
} from "@opencode/client/promise";

import { Logger } from "../../../bot/logger";
import { LLMProvider } from "../provider/provider";
import { LLMProviderOptions } from "../provider/options";
import { newNoOpLLMProvider, validateClientOptions } from "../provider/client";

type LLMEventListenerType =
  | SessionExecutionFailed
  | SessionExecutionSucceeded
  | SessionExecutionStarted
  | SessionExecutionInterrupted
  | SessionTextDelta;

type LLMEventListeners = AsyncIterable<
  LLMEventListenerType | V2EventServerConnected
>;

type EventuallyPromise<T> = { eventually: Promise<T> };

export const createOpenCodeLLMProvider = async function (
  logger: Logger,
  options: LLMProviderOptions,
): Promise<LLMProvider> {
  const { scheme, hostname, password, port } = options;
  if (!validateClientOptions(logger, options)) {
    return newNoOpLLMProvider(logger);
  }

  logger.log(
    `Connect opencode server running on ${scheme}://${hostname}:${port}`,
  );
  const opencode = OpenCode.make({
    baseUrl: `${scheme}://${hostname}:${port}`,
    headers: {
      Authorization: `Basic ${Buffer.from(`opencode:${password}`).toString("base64")}`,
    },
  });

  const session = await opencode.session.create({
    location: { directory: tmpdir() },
    model: {
      providerID: "opencode",
      // TODO some way to "Rotate" through models so that we can avoid free limits :)
      id: "deepseek-v4.1-flash-free",
    },
  });

  const eventListenerCompleted = async function (
    events: LLMEventListeners,
    onConnected: () => void,
    onText: ((fullText: string, delta: string) => void) | undefined,
  ) {
    // A new assistant message replaces earlier ones, which only narrate tool use
    let assistantMessageID = "";
    const textParts = new Map<number, string>();

    for await (const event of events) {
      if (event.type === "server.connected") {
        onConnected();
        continue;
      }

      if (event.data.sessionID !== session.id) {
        continue;
      }

      switch (event.type) {
        case "session.execution.succeeded":
          logger.log("OpenCode session success: ", event.data.sessionID);
          return;
        case "session.execution.failed":
          throw new Error(
            `${event.data.error.type}: [${event.data.sessionID}] ${event.data.error.message}`,
          );
        case "session.execution.interrupted":
          throw new Error(
            `OpenCode API Interrupted [${event.data.sessionID}] ${event.data.reason}`,
          );
        case "session.execution.started":
          logger.log("OpenCode session started: ", event.data.sessionID);
          break;
        case "session.text.delta": {
          if (!onText) {
            break;
          }

          const { assistantMessageID: id, ordinal, delta } = event.data;
          if (id !== assistantMessageID) {
            assistantMessageID = id;
            textParts.clear();
          }

          const knownTextUpUntilNow = textParts.get(ordinal) || "";
          textParts.set(ordinal, knownTextUpUntilNow + delta);

          const fullText = [...textParts.entries()]
            .sort(([a], [b]) => a - b)
            .map(([, text]) => text)
            .join("");

          onText(fullText, delta);
          break;
        }
      }
    }

    throw new Error("OpenCode event stream closed before completion");
  };

  const controllers = new Set<AbortController>();

  const sendPrompt = async function (
    prompt: string,
    abortController: AbortController,
    eventListener: LLMEventListeners,
    onText: ((fullText: string, delta: string) => void) | undefined,
  ) {
    // Watch events BEFORE PROMPTING
    const eventually = await new Promise<EventuallyPromise<void>>(
      (resolve, reject) => {
        const completed = eventListenerCompleted(
          eventListener,
          () => {
            logger.log("Connected to OpenCode");
            resolve({ eventually: completed });
          },
          onText,
        );
        completed.then(() => resolve({ eventually: completed }), reject);
      },
    );

    try {
      await opencode.session.prompt({
        sessionID: session.id,
        text: prompt,
      });

      // Await prompt response
      await eventually.eventually;
    } finally {
      abortController.abort();
    }
  };

  const readMostRecentResponse = async function (): Promise<string> {
    const messages = await opencode.session.context({
      sessionID: session.id,
    });

    const reply = messages.findLast((m) => m.type === "assistant");
    let replyText: string | undefined;
    if (reply) {
      replyText = reply.content
        .map((c) => (c.type === "text" ? c.text : ""))
        .join("");
    }

    return replyText || "";
  };

  return Object.freeze({
    close: async function () {
      controllers.forEach((c) => c.abort("LLMProvider Closed"));
      controllers.clear();
    },

    prompt: async function (
      prompt: string,
      callbacks?: {
        onText?: (fullText: string, delta: string) => void;
      },
    ): Promise<string> {
      const { onText } = callbacks || {};

      const abortController = new AbortController();
      controllers.add(abortController);

      const types: LLMEventListenerType["type"][] = [
        "session.execution.failed",
        "session.execution.interrupted",
        "session.execution.started",
        "session.execution.succeeded",
      ];
      if (onText) {
        types.push("session.text.delta");
      }
      const eventListener = opencode.event.subscribe({
        types,
        signal: abortController.signal,
      });

      try {
        await sendPrompt(prompt, abortController, eventListener, onText);
        return await readMostRecentResponse();
      } catch (e) {
        logger.error(e, "Error getting review from LLMProvider", { prompt });
        return "";
      } finally {
        controllers.delete(abortController);
      }
    },
  } satisfies LLMProvider);
};
