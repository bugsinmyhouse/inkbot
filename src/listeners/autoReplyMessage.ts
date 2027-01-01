import { Events, Listener } from "@sapphire/framework";
import type { Message } from "discord.js";

import { handleAutoReply } from "~actions/autoReply";

export class AutoReplyMessageListener extends Listener<
	typeof Events.NonPrefixedMessage
> {
	public constructor(
		context: Listener.LoaderContext,
		options: Listener.Options,
	) {
		super(context, { ...options, event: Events.NonPrefixedMessage });
	}

	public run(message: Message) {
		return handleAutoReply(message);
	}
}
