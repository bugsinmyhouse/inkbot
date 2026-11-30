import { Events, Listener } from "@sapphire/framework";
import type { MessageReaction, PartialMessageReaction } from "discord.js";

import { queueStarboardUpdate } from "~actions/starboard";

export class StarboardReactionRemoveListener extends Listener<
	typeof Events.MessageReactionRemove
> {
	public constructor(
		context: Listener.LoaderContext,
		options: Listener.Options,
	) {
		super(context, { ...options, event: Events.MessageReactionRemove });
	}

	public run(reaction: MessageReaction | PartialMessageReaction) {
		queueStarboardUpdate(reaction);
	}
}
