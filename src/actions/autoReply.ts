import { container } from "@sapphire/framework";
import type { Message } from "discord.js";
import { and, asc, eq, sql } from "drizzle-orm";

import db from "~database";
import {
	autoReactions,
	autoReplies,
	autoReplyBlacklist,
} from "~database/schema";
import { findKeywordMatches } from "~utils/keywords";

export const listAutoReplies = (guildId: string) => {
	return db.query.autoReplies.findMany({
		where: { guildId },
		orderBy: { keyword: "asc" },
	});
};

export const setAutoReply = (
	guildId: string,
	keyword: string,
	reply: string,
) => {
	return db
		.insert(autoReplies)
		.values({ guildId, keyword, reply })
		.onConflictDoUpdate({
			target: [autoReplies.guildId, autoReplies.keyword],
			set: { reply },
		});
};

export const removeAutoReply = (guildId: string, keyword: string) => {
	return db
		.delete(autoReplies)
		.where(
			and(eq(autoReplies.guildId, guildId), eq(autoReplies.keyword, keyword)),
		)
		.returning();
};

export const listAutoReactions = (guildId: string) => {
	return db.query.autoReactions.findMany({
		where: { guildId },
		orderBy: (table) => [asc(table.keyword), sql`rowid`],
	});
};

export const addAutoReaction = (
	guildId: string,
	keyword: string,
	emoji: string,
) => {
	return db
		.insert(autoReactions)
		.values({ guildId, keyword, emoji })
		.onConflictDoNothing()
		.returning();
};

// removes all of the keyword's reactions if there's no emoji
export const removeAutoReactions = (
	guildId: string,
	keyword: string,
	emoji?: string,
) => {
	return db
		.delete(autoReactions)
		.where(
			and(
				eq(autoReactions.guildId, guildId),
				eq(autoReactions.keyword, keyword),
				emoji ? eq(autoReactions.emoji, emoji) : undefined,
			),
		)
		.returning();
};

export const listAutoReplyBlacklist = (guildId: string) => {
	return db.query.autoReplyBlacklist.findMany({ where: { guildId } });
};

export const blacklistAutoReplyChannel = (
	guildId: string,
	channelId: string,
) => {
	return db
		.insert(autoReplyBlacklist)
		.values({ guildId, channelId })
		.onConflictDoNothing()
		.returning();
};

export const unblacklistAutoReplyChannel = (
	guildId: string,
	channelId: string,
) => {
	return db
		.delete(autoReplyBlacklist)
		.where(
			and(
				eq(autoReplyBlacklist.guildId, guildId),
				eq(autoReplyBlacklist.channelId, channelId),
			),
		)
		.returning();
};

const isAutoReplyBlacklisted = async ({ channel }: Message<true>) => {
	const blacklist = await listAutoReplyBlacklist(channel.guildId);

	return blacklist.some(
		({ channelId }) =>
			channelId === channel.id ||
			(channel.isThread() && channelId === channel.parentId),
	);
};

const sendAutoReply = async (message: Message<true>) => {
	const autoReplies = await listAutoReplies(message.guildId);
	const matches = findKeywordMatches(message.content, autoReplies);

	const [longestMatch] = matches.toSorted(
		(a, b) => b.keyword.length - a.keyword.length,
	);
	if (!longestMatch) return;

	await message.reply(longestMatch.reply);
};

const sendAutoReactions = async (message: Message<true>) => {
	const autoReactions = await listAutoReactions(message.guildId);
	const matches = findKeywordMatches(message.content, autoReactions);

	for (const { emoji } of matches) {
		await message
			.react(emoji)
			.catch((error) => container.logger.error("auto-react failed", error));
	}
};

export const handleAutoReply = async (message: Message) => {
	if (!message.inGuild()) return;
	if (await isAutoReplyBlacklisted(message)) return;

	await Promise.all([sendAutoReply(message), sendAutoReactions(message)]);
};
