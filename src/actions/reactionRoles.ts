import { and, eq } from "drizzle-orm";
import { container } from "@sapphire/framework";
import type {
	MessageReaction,
	PartialMessageReaction,
	PartialUser,
	User,
} from "discord.js";

import db from "~database";
import { reactionRoles } from "~database/schema";

export const listReactionRoles = (guildId: string) => {
	return db.query.reactionRoles.findMany({ where: { guildId } });
};

export const setReactionRole = (
	guildId: string,
	channelId: string,
	messageId: string,
	emoji: string,
	roleId: string,
) => {
	return db
		.insert(reactionRoles)
		.values({ guildId, channelId, messageId, emoji, roleId })
		.onConflictDoUpdate({
			target: [reactionRoles.messageId, reactionRoles.emoji],
			set: { channelId, roleId },
		});
};

export const removeReactionRole = (
	guildId: string,
	messageId: string,
	emoji: string,
) => {
	return db
		.delete(reactionRoles)
		.where(
			and(
				eq(reactionRoles.guildId, guildId),
				eq(reactionRoles.messageId, messageId),
				eq(reactionRoles.emoji, emoji),
			),
		)
		.returning();
};

export const handleReactionRole = async (
	reaction: MessageReaction | PartialMessageReaction,
	user: User | PartialUser,
	added: boolean,
) => {
	const { guild } = reaction.message;
	if (!guild) return;

	const emoji = reaction.emoji.id ?? reaction.emoji.name;
	if (!emoji) return;

	const config = await db.query.reactionRoles.findFirst({
		where: { messageId: reaction.message.id, emoji },
	});
	if (!config) return;

	try {
		const member = await guild.members.fetch(user.id);
		if (member.user.bot) return;

		if (added) await member.roles.add(config.roleId, "reaction role");
		else await member.roles.remove(config.roleId, "reaction role");
	} catch (error) {
		// member left / role deleted / role moved above the bot's role
		container.logger.error("reaction role update failed", error);
	}
};
