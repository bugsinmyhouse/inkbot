import { Events, Listener } from "@sapphire/framework";
import type {
	MessageReaction,
	PartialMessageReaction,
	PartialUser,
	User,
} from "discord.js";

import { handleReactionRole } from "~actions/reactionRoles";

export class ReactionRoleRemoveListener extends Listener<
	typeof Events.MessageReactionRemove
> {
	public constructor(
		context: Listener.LoaderContext,
		options: Listener.Options,
	) {
		super(context, { ...options, event: Events.MessageReactionRemove });
	}

	public run(
		reaction: MessageReaction | PartialMessageReaction,
		user: User | PartialUser,
	) {
		return handleReactionRole(reaction, user, false);
	}
}
