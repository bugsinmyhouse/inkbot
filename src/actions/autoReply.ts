import { container } from "@sapphire/framework";
import type { Message } from "discord.js";
import { and, asc, eq, sql } from "drizzle-orm";

import db from "~database";
import {
	autoReactions,
	autoReplies,
	autoReplyBlacklist,
} from "~database/schema";
import { downloadImage, extractImageLinks } from "~utils/imageLinks";
import { findKeywordMatches } from "~utils/keywords";

export const listAutoReplies = (guildId: string) => {
	return db.query.autoReplies.findMany({
		where: { guildId },
		orderBy: { keyword: "asc" },
	});
};

// a new auto-reply gets the default cooldown and chance if they're undefined,
// an existing one keeps its own
export const setAutoReply = (
	guildId: string,
	keyword: string,
	reply: string,
	cooldown?: number,
	chance?: number,
) => {
	return db
		.insert(autoReplies)
		.values({ guildId, keyword, reply, cooldown, chance })
		.onConflictDoUpdate({
			target: [autoReplies.guildId, autoReplies.keyword],
			set: { reply, cooldown, chance },
		});
};

export const triggerAutoReply = (guildId: string, keyword: string) => {
	return db
		.update(autoReplies)
		.set({ latest: new Date() })
		.where(
			and(eq(autoReplies.guildId, guildId), eq(autoReplies.keyword, keyword)),
		)
		.returning()
		.all();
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
	cooldown: number,
	chance: number,
) => {
	return db
		.insert(autoReactions)
		.values({ guildId, keyword, emoji, cooldown, chance })
		.onConflictDoNothing()
		.returning();
};

export const triggerAutoReaction = (
	guildId: string,
	keyword: string,
	emoji: string,
) => {
	return db
		.update(autoReactions)
		.set({ latest: new Date() })
		.where(
			and(
				eq(autoReactions.guildId, guildId),
				eq(autoReactions.keyword, keyword),
				eq(autoReactions.emoji, emoji),
			),
		)
		.returning()
		.all();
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

const filterValid = (auto: {
	latest: Date | null;
	cooldown: number;
	chance: number;
}) => {
	const cooldownValid =
		Date.now() - +(auto.latest ?? 0) >= auto.cooldown * 1e3 * 60;
	const chanceValid = Math.random() * 100 <= auto.chance;

	return cooldownValid && chanceValid;
};

const replyWithImages = async (message: Message<true>, reply: string) => {
	const { text, imageLinks } = extractImageLinks(reply);
	if (!imageLinks.length) return message.reply(reply);

	try {
		const files = await Promise.all(imageLinks.map(downloadImage));

		return await message.reply({ content: text, files });
	} catch (error) {
		container.logger.error("auto-reply image upload failed", error);

		return message.reply(reply);
	}
};

const sendAutoReply = async (message: Message<true>) => {
	const autoReplies = (await listAutoReplies(message.guildId)).filter(
		filterValid,
	);
	const matches = findKeywordMatches(message.content, autoReplies);

	const [longestMatch] = matches.toSorted(
		(a, b) => b.keyword.length - a.keyword.length,
	);
	if (!longestMatch) return;

	triggerAutoReply(longestMatch.guildId, longestMatch.keyword);
	await replyWithImages(message, longestMatch.reply);
};

const sendAutoReactions = async (message: Message<true>) => {
	const autoReactions = (await listAutoReactions(message.guildId)).filter(
		filterValid,
	);
	const matches = findKeywordMatches(message.content, autoReactions);

	for (const match of matches) {
		triggerAutoReaction(match.guildId, match.keyword, match.emoji);
		await message
			.react(match.emoji)
			.catch((error) => container.logger.error("auto-react failed", error));
	}
};

export const handleAutoReply = async (message: Message) => {
	if (!message.inGuild()) return;
	if (await isAutoReplyBlacklisted(message)) return;

	await Promise.all([sendAutoReply(message), sendAutoReactions(message)]);
};
