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

import { BotConfig } from "../../config";
import { Message, PartialMessage } from "discord.js";
import {
  FollowUp,
  KeyedMessageHandler,
  MessageHandlerOutput,
} from "./MessageHandler";
import { newLogger } from "../logger";
import { MessageCache } from "./MessageCache";
import {
  logMsg,
  Msg,
  msgFromMessage,
  SendChannel,
  sendChannelFromMessage,
} from "./Msg";
import { stringContentToSymbolList } from "../../commands/symbol";
import { MessageEventType } from "../model/MessageEventType";
import { validateMessage } from "./validate";
import {
  createCommunicationMessage,
  createCommunicationResult,
  sendMessage,
  updateMessages,
} from "./communicate";

const logger = newLogger("messages");

// Discord rate limits message edits, so progress is batched
const FOLLOW_UP_PROGRESS_INTERVAL_MS = 2_000;

const runFollowUp = function (
  followUp: FollowUp,
  receivedMessageId: string,
  sendChannel: SendChannel,
  env: {
    cache: MessageCache;
  },
): Promise<ReadonlyArray<Msg>> {
  let lastEditAt = 0;
  let editing: Promise<unknown> = Promise.resolve();

  return followUp
    .handle((progress) => {
      const now = Date.now();
      if (now - lastEditAt < FOLLOW_UP_PROGRESS_INTERVAL_MS) {
        return;
      }

      lastEditAt = now;
      editing = editing
        .then(() =>
          updateMessages(receivedMessageId, sendChannel, progress, env),
        )
        .catch((e) => {
          logger.error(e, "Failed follow up progress update");
        });
    })
    .then((final) =>
      editing.then(() =>
        updateMessages(receivedMessageId, sendChannel, final, env),
      ),
    );
};

const sendMessageAfterParsing = function (
  results: ReadonlyArray<MessageHandlerOutput>,
  message: Msg,
  sendChannel: SendChannel,
  env: {
    handlers: ReadonlyArray<KeyedMessageHandler>;
    cache: MessageCache;
  },
) {
  // None of our handlers have done this, if we continue, behavior is undefined
  if (results.length <= 0) {
    logger.warn("No results, unhandled message: ", logMsg(message));
    return;
  }

  const combinedOutputs: Record<string, string> = {};
  const followUps: FollowUp[] = [];
  for (const res of results) {
    // Any help outputs immediately stop the message sending
    if (!!res.helpOutput && !!res.helpOutput.trim()) {
      sendMessage(
        message.id,
        sendChannel,
        createCommunicationMessage(res.helpOutput),
        env,
      ).then((responded) => {
        logger.log("Responded with help text", !!responded);
      });
      return;
    } else {
      for (const key of Object.keys(res.messages)) {
        combinedOutputs[key] = res.messages[key];
      }
      followUps.push(...res.followUps);
    }
  }

  // Otherwise we've collected all of our output, so spit it out into a single message
  sendMessage(
    message.id,
    sendChannel,
    createCommunicationResult(combinedOutputs),
    env,
  ).then((responded) => {
    logger.log(
      "Responded with combined output for keys: ",
      Object.keys(combinedOutputs),
      !!responded,
    );

    for (const followUp of followUps) {
      runFollowUp(followUp, message.id, sendChannel, env)
        .then((updated) => {
          logger.log(
            "Updated messages with follow up output: ",
            updated.length,
          );
        })
        .catch((e) => {
          logger.error(e, "Failed follow up update", logMsg(message));
        });
    }
  });
};

export const handleBotMessage = function (
  config: BotConfig,
  eventType: MessageEventType,
  message: Message | PartialMessage,
  optionalOldMessage: Message | PartialMessage | undefined,
  env: {
    handlers: ReadonlyArray<KeyedMessageHandler>;
    cache: MessageCache;
  },
) {
  if (message.partial || optionalOldMessage?.partial) {
    logger.warn("Message not cached, drop it: ", {
      id: message.id,
      eventType,
    });
    return;
  }

  // Embed unfurls and pins also fire updates without changing the text
  if (optionalOldMessage && optionalOldMessage.content === message.content) {
    logger.log("Message content unchanged, ignore update: ", message.id);
    return;
  }

  const msg = msgFromMessage(message);
  if (!validateMessage(config, msg)) {
    return;
  }

  const oldMsg = optionalOldMessage
    ? msgFromMessage(optionalOldMessage)
    : undefined;

  const sendChannel = sendChannelFromMessage(message);
  const current = stringContentToSymbolList(config, msg.content);
  const old = oldMsg
    ? stringContentToSymbolList(config, oldMsg.content)
    : undefined;

  if (current.ignore) {
    logger.log("Current command is ignored: ", {
      command: current,
      eventType,
      message,
    });
    return;
  }

  const work = [];
  const { handlers } = env;
  for (const item of handlers) {
    // If it was removed, skip it
    if (!item) {
      continue;
    }

    const { handler, id, type } = item;
    if (type === eventType) {
      const output = handler.handle(config, {
        currentCommand: current,
        oldCommand: old,
      });
      if (output) {
        logger.log("Pass message to handler: ", {
          id,
          type,
          name: handler.tag,
        });
        work.push(output);
      }
    }
  }

  Promise.all(work)
    .then((results) => sendMessageAfterParsing(results, msg, sendChannel, env))
    .catch((e) => {
      logger.error(e, "Error handling message: ", logMsg(msg));
    });
};
