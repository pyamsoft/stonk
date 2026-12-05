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
import { SymbolCommand } from "../../commands/symbol";

export interface KeyedMessageHandler {
  id: string;
  type: "messageCreate" | "messageUpdate";
  handler: MessageHandler;
}

export interface FollowUp {
  handle: (
    onProgress: (update: Record<string, string>) => void,
  ) => Promise<Record<string, string>>;
}

export interface MessageHandlerOutput {
  objectType: "MessageHandlerOutput";
  helpOutput: string;
  messages: Record<string, string>;
  error: Error | undefined;

  followUps: ReadonlyArray<FollowUp>;
}

export const messageHandlerOutput = function (
  messages: Record<string, string>,
  followUps: ReadonlyArray<FollowUp> = [],
): MessageHandlerOutput {
  return {
    objectType: "MessageHandlerOutput",
    helpOutput: "",
    error: undefined,
    messages,
    followUps,
  };
};

export const messageHandlerError = function (
  error: Error,
  messages: Record<string, string>,
): MessageHandlerOutput {
  return {
    objectType: "MessageHandlerOutput",
    helpOutput: "",
    messages,
    followUps: [],
    error,
  };
};

export const messageHandlerHelpText = function (
  message: string,
): MessageHandlerOutput {
  return {
    objectType: "MessageHandlerOutput",
    helpOutput: message,
    error: undefined,
    messages: {},
    followUps: [],
  };
};

export interface MessageHandler {
  tag: string;

  handle: (
    config: BotConfig,
    command: {
      currentCommand: SymbolCommand;
      oldCommand?: SymbolCommand;
    },
  ) => Promise<MessageHandlerOutput> | undefined;
}
