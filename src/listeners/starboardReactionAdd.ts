import { Events, Listener } from "@sapphire/framework";
import type { MessageReaction, PartialMessageReaction } from "discord.js";

import { queueStarboardUpdate } from "~actions/starboard";

export class StarboardReactionAddListener extends Listener<
	typeof Events.MessageReactionAdd
> {
	public constructor(
		context: Listener.LoaderContext,
		options: Listener.Options,
	) {
		super(context, { ...options, event: Events.MessageReactionAdd });
	}

	public run(reaction: MessageReaction | PartialMessageReaction) {
		queueStarboardUpdate(reaction);
	}
}
